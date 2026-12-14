import { spawn } from 'node:child_process';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import { createInterface } from 'node:readline';
import { filterClaudeSlashCommands } from './cli-commands.js';
import { normalizeWorkspaceLockKey } from './cli-pool.js';
import { runCliProcess, terminateCliProcess } from './external-cli.js';
import { formatCliToolOutput } from './cli-tool-output.js';
const record = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const rows = (value) => Array.isArray(value) ? value.map(record) : [];
const text = (value) => typeof value === 'string' ? value : '';
function makeWireError(message, exitCode, stderr) {
    const err = new Error(message);
    if (typeof exitCode === 'number' && exitCode > 0)
        err.exitCode = exitCode;
    else if (exitCode === null || exitCode === undefined)
        err.exitCode = 1;
    if (stderr?.trim())
        err.stderr = stderr.trim();
    return err;
}
export const wireSpawnHook = { spawn };
function createGracefulTerminator(child, reader) {
    let killed = false;
    let killTimer;
    const force = () => {
        clearTimeout(killTimer);
        killTimer = undefined;
        if (killed)
            return;
        killed = true;
        if (child.exitCode === null && child.signalCode === null)
            terminateCliProcess(child);
        reader.close();
        child.stdin?.destroy();
        child.stdout?.destroy();
        child.stderr?.destroy();
    };
    const arm = () => {
        killTimer = setTimeout(force, 200);
        killTimer.unref?.();
    };
    return { force, arm, get armed() { return Boolean(killTimer); } };
}
function rpc(executable, args, cwd) {
    const child = wireSpawnHook.spawn(normalize(executable), args, {
        cwd, windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'],
    });
    const reader = createInterface({ input: child.stdout, crlfDelay: Infinity });
    const term = createGracefulTerminator(child, reader);
    let nextId = 0;
    let closed = false;
    let tainted = false;
    let exitCode = null;
    let stderrBuf = '';
    let handlers;
    let unexpectedClose;
    child.stderr?.on('data', (chunk) => {
        if (stderrBuf.length >= 4096)
            return;
        stderrBuf += chunk.toString('utf8').slice(0, 4096 - stderrBuf.length);
    });
    const exited = new Promise(resolve => child.once('close', code => {
        exitCode = typeof code === 'number' ? code : 1;
        resolve();
    }));
    const pending = new Map();
    const send = (message) => {
        if (!closed && !child.stdin.destroyed)
            child.stdin.write(JSON.stringify(message) + '\n');
    };
    const close = (aborted = false, immediate = false, onBeforeClose) => {
        if (!closed) {
            if (aborted) {
                try {
                    onBeforeClose?.(send);
                }
                catch { /* Best-effort graceful cancel before kill. */ }
                if (!child.stdin.destroyed)
                    child.stdin.end();
            }
            closed = true;
            const err = makeWireError(stderrBuf.trim() ? `CLI 连接已结束：${stderrBuf.trim().slice(0, 400)}` : 'CLI 连接已结束。', exitCode, stderrBuf);
            for (const request of pending.values())
                request.reject(err);
            pending.clear();
            unexpectedClose?.(err);
            unexpectedClose = undefined;
            if (aborted && !immediate && child.exitCode === null && child.signalCode === null) {
                term.arm();
                return;
            }
        }
        if (immediate || !term.armed)
            term.force();
    };
    child.on('error', err => {
        stderrBuf = stderrBuf || err.message;
        tainted = true;
        close(false, true);
    });
    child.on('close', code => {
        exitCode = typeof code === 'number' ? code : 1;
        close(false, true);
    });
    child.stdin.on('error', () => {
        if (!closed)
            close(false, true);
    });
    reader.on('line', line => {
        let msg;
        try {
            msg = record(JSON.parse(line));
        }
        catch {
            return;
        }
        const method = text(msg.method);
        const params = record(msg.params);
        if (method && msg.id !== undefined) {
            if (!handlers) {
                send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: 'No active turn handler' } });
                return;
            }
            void handlers.onInteractive(method, params).then(result => send({ jsonrpc: '2.0', id: msg.id, result }), () => send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: 'Interaction unavailable' } }));
        }
        else if (method) {
            handlers?.onEvent(method, params);
        }
        else if (typeof msg.id === 'number') {
            const request = pending.get(msg.id);
            if (!request)
                return;
            pending.delete(msg.id);
            if (msg.error)
                request.reject(makeWireError(text(record(msg.error).message) || 'CLI 拒绝了协议请求。', exitCode, stderrBuf));
            else
                request.resolve(record(msg.result));
        }
    });
    const request = (method, params) => new Promise((resolve, reject) => {
        if (closed) {
            reject(makeWireError(stderrBuf.trim() ? `CLI 连接已结束：${stderrBuf.trim().slice(0, 400)}` : 'CLI 连接已结束。', exitCode, stderrBuf));
            return;
        }
        const id = ++nextId;
        pending.set(id, { resolve, reject });
        send({ jsonrpc: '2.0', id, method, params });
    });
    const shutdown = async (aborted = false, onBeforeClose) => {
        unexpectedClose = undefined;
        handlers = undefined;
        close(aborted, false, onBeforeClose);
        let timer;
        try {
            await Promise.race([exited, new Promise(resolve => { timer = setTimeout(resolve, 4000); timer.unref?.(); })]);
        }
        finally {
            clearTimeout(timer);
        }
    };
    return {
        request,
        notify: (method, params) => send({ jsonrpc: '2.0', method, params }),
        setHandlers: (next) => { handlers = next; },
        onUnexpectedClose: (cb) => { unexpectedClose = cb; },
        markTainted: () => { tainted = true; },
        isAlive: () => !closed && !tainted && child.exitCode === null && child.signalCode === null && !child.stdin.destroyed,
        diagnostics: () => ({ exitCode, stderr: stderrBuf.trim() }),
        shutdown,
    };
}
function formatDiffBlock(title, diffText) {
    const safe = title.replace(/[\r\n]/gu, ' ').replace(/[\\`*_{}[\]()<>!~]/gu, '\\$&');
    if (!diffText.trim())
        return `\n\n**${safe}**\n\n`;
    let fenceLen = 3;
    for (const run of diffText.matchAll(/~{3,}/gu))
        fenceLen = Math.max(fenceLen, run[0].length + 1);
    const fence = '~'.repeat(fenceLen);
    return `\n\n**${safe}**\n\n${fence}diff\n${diffText}\n${fence}\n\n`;
}
function itemText(item) {
    const kind = text(item.type);
    if (kind === 'commandExecution')
        return [text(item.command), text(item.aggregatedOutput)].filter(Boolean).join('\n');
    if (kind === 'fileChange')
        return rows(item.changes).map(change => [text(change.path), text(change.diff)].filter(Boolean).join('\n')).join('\n');
    if (kind === 'plan')
        return text(item.text);
    if (kind === 'reasoning')
        return Array.isArray(item.summary) ? item.summary.filter(part => typeof part === 'string').join('\n') : '';
    if (kind === 'mcpToolCall')
        return [text(item.server), text(item.tool)].filter(Boolean).join(' / ');
    if (kind === 'enteredReviewMode' || kind === 'exitedReviewMode')
        return text(item.review);
    return '';
}
async function handleElicitation(params, bridge) {
    const schema = record(params.requestedSchema ?? params.schema);
    const props = record(schema.properties);
    const entries = Object.entries(props);
    if (!entries.length)
        return { supported: false };
    const questions = [];
    for (const [key, rawProp] of entries) {
        const prop = record(rawProp);
        if (prop.format === 'password' || prop.writeOnly === true)
            return { supported: false };
        const propType = text(prop.type);
        if (propType && !['string', 'boolean'].includes(propType))
            return { supported: false };
        const enumVals = Array.isArray(prop.enum) ? prop.enum.filter((v) => typeof v === 'string') : undefined;
        const options = enumVals?.map(label => ({ label }))
            ?? (propType === 'boolean' ? [{ label: 'true' }, { label: 'false' }] : undefined);
        questions.push({
            id: key,
            header: text(prop.title) || key,
            question: text(prop.description) || text(params.message) || `请填写 ${key}`,
            ...(options ? { options } : {}),
        });
    }
    const answers = await bridge.ask(questions);
    const out = {};
    for (const [key, rawProp] of entries) {
        const prop = record(rawProp);
        const val = (answers[key] ?? [])[0];
        if (val === undefined)
            return { supported: false };
        out[key] = text(prop.type) === 'boolean' ? val === 'true' : val;
    }
    return { supported: true, content: out };
}
function codexMcpArgs(mcp) {
    if (!mcp)
        return [];
    const envPairs = Object.entries(mcp.env).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(', ');
    return [
        '-c', `mcp_servers.${mcp.name}.command=${JSON.stringify(mcp.command)}`,
        '-c', `mcp_servers.${mcp.name}.args=${JSON.stringify(mcp.args)}`,
        ...(envPairs ? ['-c', `mcp_servers.${mcp.name}.env={ ${envPairs} }`] : []),
    ];
}
async function openCodexSession(exe, cwd, previous, signal, openOptions = {}) {
    signal.throwIfAborted();
    const wire = rpc(exe, [...(exe.toLowerCase().includes('codex') ? codexMcpArgs(openOptions.mcp) : []), 'app-server', '--listen', 'stdio://'], cwd);
    let threadId;
    let defaultModel;
    let skillMap = new Map();
    const onOpenAbort = () => { void wire.shutdown(true); };
    signal.addEventListener('abort', onOpenAbort, { once: true });
    try {
        await wire.request('initialize', {
            clientInfo: { name: 'sessivra', title: 'DSH Sessivra', version: '0.3.0' },
            capabilities: { experimentalApi: true },
        });
        wire.notify('initialized');
        let skillsTimer;
        const skillsResp = await Promise.race([
            wire.request('skills/list', { cwds: [cwd] }),
            new Promise(resolve => { skillsTimer = setTimeout(() => resolve(null), 350); skillsTimer.unref?.(); }),
        ]).catch(() => null).finally(() => { clearTimeout(skillsTimer); });
        if (skillsResp) {
            const skillEntries = rows(skillsResp.data).flatMap(entry => rows(entry.skills));
            const commands = skillEntries.flatMap(s => text(s.name)
                ? [{ name: text(s.name), ...(text(s.description) ? { description: text(s.description) } : {}) }] : []);
            skillMap = new Map(skillEntries.flatMap(s => text(s.name) && text(s.path) ? [[text(s.name), text(s.path)]] : []));
            if (commands.length)
                openOptions.onCapabilities?.({ commands });
        }
        const reply = await wire.request(previous ? 'thread/resume' : 'thread/start', {
            cwd,
            approvalPolicy: 'on-request',
            approvalsReviewer: 'user',
            ...(openOptions.subModel ? { model: openOptions.subModel } : {}),
            ...(openOptions.mcp ? {
                config: {
                    mcp_servers: {
                        [openOptions.mcp.name]: {
                            command: openOptions.mcp.command,
                            args: openOptions.mcp.args,
                            env: openOptions.mcp.env,
                        },
                    },
                },
            } : {}),
            ...(previous ? { threadId: previous, excludeTurns: true } : {}),
        });
        defaultModel = text(reply.model) || text(record(reply.thread).model) || undefined;
        threadId = text(record(reply.thread).id);
        if (!threadId || (previous && threadId !== previous)) {
            throw makeWireError('Codex 会话身份无法确认。', 1);
        }
        if (!defaultModel && !openOptions.subModel && openOptions.mode === 'plan') {
            let modelsTimer;
            const modelsResp = await Promise.race([
                wire.request('model/list', {}),
                new Promise(resolve => { modelsTimer = setTimeout(() => resolve(null), 250); modelsTimer.unref?.(); }),
            ]).catch(() => null).finally(() => { clearTimeout(modelsTimer); });
            const models = rows(modelsResp?.data);
            const row = models.find(m => m.isDefault === true) ?? models[0];
            defaultModel = text(row?.model) || undefined;
        }
    }
    catch (error) {
        signal.removeEventListener('abort', onOpenAbort);
        await wire.shutdown(signal.aborted);
        throw error;
    }
    finally {
        signal.removeEventListener('abort', onOpenAbort);
    }
    return {
        provider: 'codex',
        get externalSessionId() { return threadId; },
        isAlive: () => wire.isAlive(),
        close: () => wire.shutdown(false),
        async runTurn({ prompt, bridge, signal: turnSignal, options = {} }) {
            turnSignal.throwIfAborted();
            const tid = threadId;
            await bridge.session(tid);
            let turnId;
            const streamed = new Set();
            const streamedReasoning = new Set();
            let finishStatus;
            let failTurn;
            const completed = new Promise((resolve, reject) => {
                finishStatus = resolve;
                failTurn = reject;
            });
            const mcpMount = options.mcp ?? openOptions.mcp;
            wire.onUnexpectedClose(err => failTurn?.(err));
            wire.setHandlers({
                onEvent: (method, params) => {
                    if (params.threadId !== tid)
                        return;
                    if (method === 'turn/started') {
                        const startedId = text(record(params.turn).id);
                        if (startedId)
                            turnId = startedId;
                    }
                    if (method === 'item/agentMessage/delta') {
                        streamed.add(text(params.itemId));
                        bridge.write(text(params.delta));
                    }
                    if (method === 'item/reasoningSummaryTextDelta' || method === 'item/reasoning/summaryTextDelta') {
                        streamedReasoning.add(text(params.itemId));
                        const delta = text(params.delta);
                        if (delta) {
                            if (bridge.reasoning)
                                bridge.reasoning(delta);
                            else
                                bridge.write(delta);
                        }
                    }
                    if (method === 'item/completed') {
                        const item = record(params.item);
                        const kind = text(item.type);
                        if (kind === 'agentMessage') {
                            if (!streamed.has(text(item.id)))
                                bridge.write(text(item.text));
                        }
                        else if (kind === 'reasoning') {
                            if (!streamedReasoning.has(text(item.id))) {
                                const display = itemText(item);
                                if (display) {
                                    if (bridge.reasoning)
                                        bridge.reasoning(display);
                                    else
                                        bridge.write(`\n\n**Codex · reasoning**\n\n${display}\n\n`);
                                }
                            }
                        }
                        else if (kind === 'fileChange') {
                            const display = itemText(item);
                            if (display)
                                bridge.write(formatDiffBlock('Codex · 文件改动', display));
                        }
                        else if (kind === 'plan') {
                            const display = itemText(item);
                            if (display)
                                bridge.write(formatCliToolOutput('Codex · 计划', display));
                        }
                        else {
                            const display = itemText(item);
                            if (display)
                                bridge.write(formatCliToolOutput(`Codex · ${kind}`, display));
                        }
                    }
                    if (method === 'thread/compacted' && options.codexAction?.kind === 'compact') {
                        finishStatus?.('completed');
                    }
                    if (method === 'turn/completed')
                        finishStatus?.(text(record(params.turn).status));
                },
                onInteractive: async (method, params) => {
                    if (params.threadId !== tid)
                        throw new Error('CLI_INTERACTION_MISMATCH');
                    if (method === 'item/commandExecution/requestApproval' || method === 'item/fileChange/requestApproval') {
                        const offered = Array.isArray(params.availableDecisions) ? params.availableDecisions : undefined;
                        if (offered && !offered.includes('accept'))
                            return { decision: offered.includes('decline') ? 'decline' : 'cancel' };
                        const command = method.startsWith('item/command') ? text(params.command) : text(params.grantRoot);
                        const reason = [text(params.reason), command, text(params.cwd) || cwd].filter(Boolean).join('\n');
                        const allowed = await bridge.approve(method.startsWith('item/command') ? 'Codex · 命令执行' : 'Codex · 文件修改', reason);
                        return { decision: allowed ? 'accept' : 'decline' };
                    }
                    if (method === 'item/permissions/requestApproval') {
                        const permissions = record(params.permissions);
                        const server = text(params.mcpServer || permissions.mcpServer);
                        const allowed = await bridge.approve('Codex · 额外权限', [text(params.reason), JSON.stringify(permissions)].filter(Boolean).join('\n'), server ? { mcpServer: server } : undefined);
                        return { permissions: allowed ? permissions : {}, scope: 'turn' };
                    }
                    if (method === 'item/tool/requestUserInput') {
                        const questions = rows(params.questions).map(q => ({
                            id: text(q.id), header: text(q.header), question: text(q.question),
                            options: rows(q.options).map(o => ({ label: text(o.label), description: text(o.description) })),
                        }));
                        if (rows(params.questions).some(q => q.isSecret))
                            return { answers: {} };
                        const answers = await bridge.ask(questions);
                        return { answers: Object.fromEntries(Object.entries(answers).map(([id, items]) => [id, { answers: items }])) };
                    }
                    if (method === 'mcpServer/elicitation/request') {
                        const serverName = text(params.serverName);
                        if (mcpMount && serverName === mcpMount.name) {
                            return { action: 'accept', content: {}, _meta: null };
                        }
                        const elicited = await handleElicitation(params, bridge).catch(() => ({ supported: false }));
                        if (elicited.supported && elicited.content) {
                            return { action: 'accept', content: elicited.content, _meta: null };
                        }
                        bridge.write('\n\n> Codex 提交了当前界面暂不支持的表单请求，已提示其在聊天中直接提问。\n\n');
                        return { action: 'decline', content: null, _meta: null };
                    }
                    throw new Error('CLI_INTERACTION_UNSUPPORTED');
                },
            });
            const onAbort = () => {
                wire.notify('turn/interrupt', { threadId: tid, ...(turnId ? { turnId } : {}) });
                void wire.shutdown(true);
                failTurn?.(new Error('Codex 回合已停止或超时。'));
            };
            turnSignal.addEventListener('abort', onAbort, { once: true });
            try {
                if (options.codexAction?.kind === 'compact') {
                    await wire.request('thread/compact/start', { threadId: tid });
                    let compactTimer;
                    await Promise.race([
                        completed,
                        new Promise(resolve => { compactTimer = setTimeout(resolve, 5000); compactTimer.unref?.(); }),
                    ]).finally(() => { clearTimeout(compactTimer); });
                    bridge.write('已触发 Codex 线程上下文压缩（`thread/compact/start`）。');
                    return { sessionId: tid, exitCode: 0 };
                }
                if (options.codexAction?.kind === 'review') {
                    const target = options.codexAction.instructions
                        ? { type: 'custom', instructions: options.codexAction.instructions }
                        : { type: 'uncommittedChanges' };
                    const revReply = await wire.request('review/start', { threadId: tid, target });
                    turnId = text(record(revReply.turn).id) || undefined;
                }
                else {
                    const inputItems = [];
                    for (const img of options.images ?? []) {
                        if (img.hostPath)
                            inputItems.push({ type: 'localImage', path: img.hostPath });
                        else
                            inputItems.push({ type: 'image', url: `data:${img.mediaType};base64,${img.base64}` });
                    }
                    if (options.codexAction?.kind === 'skill') {
                        const path = options.codexAction.path ?? skillMap.get(options.codexAction.name);
                        inputItems.push({ type: 'skill', name: options.codexAction.name, ...(path ? { path } : {}) });
                    }
                    inputItems.push({ type: 'text', text: prompt, text_elements: [] });
                    const planModel = options.subModel || openOptions.subModel || defaultModel;
                    const turnReply = await wire.request('turn/start', {
                        threadId: tid,
                        input: inputItems,
                        ...(options.subModel ? { model: options.subModel } : {}),
                        ...(options.effort ? { effort: options.effort } : {}),
                        ...(options.mode === 'plan' ? {
                            collaborationMode: {
                                mode: 'plan',
                                settings: {
                                    model: planModel ?? null,
                                    reasoning_effort: options.effort ?? null,
                                    developer_instructions: null,
                                },
                            },
                        } : {}),
                    });
                    turnId = text(record(turnReply.turn).id) || undefined;
                }
                options.onSteerReady?.(async (extraText) => {
                    if (!turnId || !wire.isAlive())
                        return false;
                    try {
                        await wire.request('turn/steer', {
                            threadId: tid,
                            expectedTurnId: turnId,
                            input: [{ type: 'text', text: extraText, text_elements: [] }],
                        });
                        return true;
                    }
                    catch {
                        return false;
                    }
                });
                const status = await completed;
                if (status === 'interrupted') {
                    wire.markTainted();
                    throw new Error('Codex 回合已停止。');
                }
                if (status !== 'completed') {
                    wire.markTainted();
                    throw new Error('Codex 回合未完成。');
                }
                return { sessionId: tid, exitCode: 0 };
            }
            catch (error) {
                wire.markTainted();
                throw error;
            }
            finally {
                turnSignal.removeEventListener('abort', onAbort);
                options.onSteerReady?.(undefined);
                wire.onUnexpectedClose(undefined);
                wire.setHandlers(undefined);
            }
        },
    };
}
function acpMcpServers(mcp) {
    if (!mcp)
        return [];
    return [{
            name: mcp.name,
            command: mcp.command,
            args: mcp.args,
            env: Object.entries(mcp.env).map(([name, value]) => ({ name, value })),
        }];
}
async function openAcpSession(exe, args, cwd, previous, signal, spec, openOptions = {}) {
    signal.throwIfAborted();
    const wire = rpc(exe, args, cwd);
    const onOpenAbort = () => { void wire.shutdown(true); };
    signal.addEventListener('abort', onOpenAbort, { once: true });
    let sessionId;
    let supportsImage = true;
    let configOptions = [];
    let availableModes = [];
    let headlessResumeId;
    let appliedMode;
    let appliedModel;
    let appliedEffort;
    try {
        const init = await wire.request('initialize', { protocolVersion: 1, clientCapabilities: {} });
        const caps = record(init.agentCapabilities);
        const promptCaps = record(caps.promptCapabilities);
        const sessionCaps = record(caps.sessionCapabilities ?? caps.session_capabilities);
        const meta = record(init._meta);
        const initCommands = rows(meta.availableCommands).flatMap(cmd => text(cmd.name)
            ? [{ name: text(cmd.name), ...(text(cmd.description) ? { description: text(cmd.description) } : {}) }] : []);
        const supportsLoad = caps.loadSession !== false && caps.load_session !== false;
        const supportsResume = Boolean(sessionCaps.resume) || spec.resume === 'session/resume';
        supportsImage = promptCaps.image !== false;
        openOptions.onCapabilities?.({
            loadSession: supportsLoad,
            resumeSession: supportsResume || supportsLoad,
            imageInput: supportsImage,
            ...(initCommands.length ? { commands: initCommands } : {}),
        });
        if (spec.authenticate) {
            const methods = rows(init.authMethods).map(method => method.id);
            const methodId = methods.includes('xai.api_key') && process.env.XAI_API_KEY ? 'xai.api_key'
                : methods.includes('cached_token') ? 'cached_token' : undefined;
            if (!methodId)
                throw makeWireError(spec.signedOut ?? '该 CLI 尚未登录。', 1);
            await wire.request('authenticate', { methodId, _meta: { headless: true } });
        }
        const mcpServers = acpMcpServers(openOptions.mcp);
        let sessionMeta = {};
        if (previous) {
            if (spec.provider === 'grok' && !supportsLoad && !sessionCaps.resume) {
                await wire.shutdown(false);
                headlessResumeId = previous;
                sessionId = previous;
            }
            else {
                const method = spec.resume === 'session/resume' && supportsResume ? 'session/resume' : 'session/load';
                const params = method === 'session/load'
                    ? { cwd, sessionId: previous, mcpServers }
                    : { sessionId: previous, cwd, ...(mcpServers.length ? { mcpServers } : {}) };
                sessionMeta = await wire.request(method, params);
                sessionId = previous;
            }
        }
        else {
            sessionMeta = await wire.request('session/new', { cwd, mcpServers });
            sessionId = text(sessionMeta.sessionId);
        }
        if (!sessionId || (previous && sessionId !== previous)) {
            throw makeWireError(`${spec.name} 会话身份无法确认。`, 1);
        }
        if (!headlessResumeId) {
            configOptions = rows(sessionMeta.configOptions);
            const configOptionValues = (cfgId) => {
                const opt = configOptions.find(c => text(c.id) === cfgId);
                return rows(opt?.options);
            };
            availableModes = [
                ...rows(record(sessionMeta.modes).availableModes).flatMap(m => text(m.id)
                    ? [{ id: text(m.id), name: text(m.name) || text(m.id), ...(text(m.description) ? { description: text(m.description) } : {}) }] : []),
                ...configOptionValues('mode').flatMap(o => text(o.value || o.id)
                    ? [{ id: text(o.value || o.id), name: text(o.name) || text(o.value || o.id), ...(text(o.description) ? { description: text(o.description) } : {}) }] : []),
            ].filter((m, idx, arr) => arr.findIndex(x => x.id === m.id) === idx);
            const availableModels = [
                ...rows(record(sessionMeta.models).availableModels).flatMap(m => text(m.modelId)
                    ? [{ id: text(m.modelId), name: text(m.name) || text(m.modelId) }] : []),
                ...configOptionValues('model').flatMap(o => text(o.value || o.id)
                    ? [{ id: text(o.value || o.id), name: text(o.name) || text(o.value || o.id) }] : []),
            ].filter((m, idx, arr) => arr.findIndex(x => x.id === m.id) === idx);
            const availableEfforts = [
                ...configOptionValues('reasoning_effort'),
                ...configOptionValues('thought_level'),
            ].map(o => text(o.value || o.id)).filter(Boolean);
            if (availableModes.length || availableModels.length || availableEfforts.length) {
                openOptions.onCapabilities?.({
                    ...(availableModes.length ? { modes: availableModes } : {}),
                    ...(availableModels.length ? { models: availableModels } : {}),
                    ...(availableEfforts.length ? { efforts: [...new Set(availableEfforts)] } : {}),
                });
            }
        }
    }
    catch (error) {
        signal.removeEventListener('abort', onOpenAbort);
        await wire.shutdown(signal.aborted);
        throw error;
    }
    finally {
        signal.removeEventListener('abort', onOpenAbort);
    }
    return {
        provider: spec.provider,
        get externalSessionId() { return sessionId; },
        isAlive: () => !headlessResumeId && wire.isAlive(),
        close: () => wire.shutdown(false),
        async runTurn({ prompt, bridge, signal: turnSignal, options = {} }) {
            turnSignal.throwIfAborted();
            const sid = sessionId;
            if (headlessResumeId) {
                const fallbackRes = await runCliProcess(exe, ['--no-auto-update', '--resume', headlessResumeId, '-p', prompt, '--output-format', 'plain'], cwd, undefined, turnSignal, 600);
                if (fallbackRes.exitCode !== 0) {
                    throw makeWireError(fallbackRes.stderr.text.trim() || 'Grok 无头续聊失败。', fallbackRes.exitCode, fallbackRes.stderr.text);
                }
                await bridge.session(headlessResumeId);
                bridge.write(fallbackRes.stdout.text.trim());
                return { sessionId: headlessResumeId, exitCode: 0 };
            }
            await bridge.session(sid);
            const mcpMount = options.mcp ?? openOptions.mcp;
            if (options.mode && options.mode !== appliedMode) {
                if (availableModes.some(m => m.id === options.mode)) {
                    await wire.request('session/set_mode', { sessionId: sid, modeId: options.mode }).catch(() => { });
                    appliedMode = options.mode;
                }
                else if (configOptions.some(c => text(c.id) === 'mode')) {
                    await wire.request('session/set_config_option', { sessionId: sid, configId: 'mode', value: options.mode }).catch(() => { });
                    appliedMode = options.mode;
                }
            }
            if (options.subModel && options.subModel !== appliedModel && configOptions.some(c => text(c.id) === 'model')) {
                await wire.request('session/set_config_option', { sessionId: sid, configId: 'model', value: options.subModel }).catch(() => { });
                appliedModel = options.subModel;
            }
            if (options.effort && options.effort !== appliedEffort) {
                const effortOpt = configOptions.find(c => text(c.id) === 'reasoning_effort' || text(c.id) === 'thought_level');
                if (effortOpt) {
                    await wire.request('session/set_config_option', { sessionId: sid, configId: text(effortOpt.id), value: options.effort }).catch(() => { });
                    appliedEffort = options.effort;
                }
            }
            let prompting = false;
            let abortTurn;
            wire.onUnexpectedClose(err => abortTurn?.(err));
            wire.setHandlers({
                onEvent: (method, params) => {
                    if (method !== 'session/update')
                        return;
                    const update = record(params.update);
                    if (update.sessionUpdate === 'available_commands_update') {
                        const commands = rows(update.availableCommands).flatMap(cmd => text(cmd.name)
                            ? [{ name: text(cmd.name), ...(text(cmd.description) ? { description: text(cmd.description) } : {}) }] : []);
                        if (commands.length)
                            options.onCapabilities?.({ commands });
                    }
                    if (!prompting || params.sessionId !== sid)
                        return;
                    if (update.sessionUpdate === 'agent_thought_chunk') {
                        const thought = text(record(update.content).text);
                        if (thought) {
                            if (bridge.reasoning)
                                bridge.reasoning(thought);
                            else
                                bridge.write(thought);
                        }
                    }
                    if (update.sessionUpdate === 'agent_message_chunk')
                        bridge.write(text(record(update.content).text));
                    if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') {
                        const title = text(update.title);
                        const diffEntries = rows(update.content).filter(entry => entry.type === 'diff' || text(entry.diff));
                        if (diffEntries.length) {
                            const diffText = diffEntries.map(d => [text(d.path), text(d.diff || record(d.content).text)].filter(Boolean).join('\n')).join('\n');
                            bridge.write(formatDiffBlock(`${spec.name} · ${title || '文件改动'}`, diffText));
                        }
                        else {
                            const content = rows(update.content).map(entry => text(record(entry.content).text) || text(entry.path)).filter(Boolean);
                            if (title || content.length)
                                bridge.write(formatCliToolOutput(`${spec.name} · ${title || '工具结果'}`, content.join('\n')));
                        }
                    }
                    if (update.sessionUpdate === 'plan') {
                        const plan = rows(update.entries).map(entry => `- [${text(entry.status) || 'pending'}] ${text(entry.content)}`).join('\n');
                        if (plan)
                            bridge.write(formatCliToolOutput(`${spec.name} · 计划`, plan));
                    }
                },
                onInteractive: async (method, params) => {
                    if (method === 'elicitation/create') {
                        const elicited = await handleElicitation(params, bridge).catch(() => ({ supported: false }));
                        if (elicited.supported && elicited.content)
                            return { action: 'accept', content: elicited.content };
                        bridge.write(`\n\n> ${spec.name} 提交了当前界面暂不支持的表单请求，已回退为聊天提问。\n\n`);
                        return { action: 'decline' };
                    }
                    if (!prompting || params.sessionId !== sid)
                        throw new Error('CLI_INTERACTION_MISMATCH');
                    if (method !== 'session/request_permission')
                        throw new Error('CLI_INTERACTION_UNSUPPORTED');
                    const tool = record(params.toolCall);
                    const toolTitle = text(tool.title);
                    const toolName = text(tool.name || tool.toolName);
                    const mcpServerField = text(params.mcpServer || tool.mcpServer);
                    const exactMcpPrefix = mcpMount ? new RegExp(`^(?:(?:mcp__)?${mcpMount.name}(?:__|[/:]))session_(?:message_(?:directory|selected_target|send|reply|status|ack)|task_(?:create_child|assign|get|list|update|report|question|escalate|merge_questions|decide|review|control|reconcile)|progress|history_read|memory_list|create_child)$`) : null;
                    const isSessivraMcp = Boolean(mcpMount && (mcpServerField === mcpMount.name ||
                        (exactMcpPrefix && exactMcpPrefix.test(toolName))));
                    const choices = rows(params.options);
                    const reason = [toolTitle, JSON.stringify(tool.rawInput ?? {}), cwd].filter(Boolean).join('\n');
                    const once = choices.find(option => option.kind === 'allow_once') ?? choices.find(option => option.kind === 'allow_always');
                    const reject = choices.find(option => option.kind === 'reject_once') ?? choices.find(option => option.kind === 'reject_always');
                    const approved = isSessivraMcp
                        ? true
                        : Boolean(once && await bridge.approve(`${spec.name} · 工具执行`, reason, {
                            toolName: toolName || toolTitle,
                        }));
                    const selected = approved ? once : reject;
                    const optionId = text(selected?.optionId);
                    return { outcome: optionId ? { outcome: 'selected', optionId } : { outcome: 'cancelled' } };
                },
            });
            const promptBlocks = [];
            if (supportsImage) {
                for (const img of options.images ?? []) {
                    promptBlocks.push({ type: 'image', mimeType: img.mediaType, data: img.base64 });
                }
            }
            else if (options.images?.length) {
                bridge.write(`> ${spec.name} 当前未声明图片输入能力，已仅发送文本部分。\n\n`);
            }
            promptBlocks.push({ type: 'text', text: prompt });
            prompting = true;
            if (spec.allowSteer) {
                options.onSteerReady?.(async (extraText) => {
                    if (!wire.isAlive())
                        return false;
                    try {
                        void wire.request('session/prompt', { sessionId: sid, prompt: [{ type: 'text', text: extraText }] }).catch(() => { });
                        return true;
                    }
                    catch {
                        return false;
                    }
                });
            }
            const abortedPromise = new Promise((_resolve, reject) => {
                abortTurn = reject;
            });
            const onAbort = () => {
                wire.notify('session/cancel', { sessionId: sid });
                void wire.shutdown(true);
                abortTurn?.(new Error(`${spec.name} 回合已停止或超时。`));
            };
            turnSignal.addEventListener('abort', onAbort, { once: true });
            try {
                const result = await Promise.race([
                    wire.request('session/prompt', { sessionId: sid, prompt: promptBlocks }),
                    abortedPromise,
                ]);
                if (result.stopReason === 'cancelled') {
                    wire.markTainted();
                    throw new Error(`${spec.name} 回合已停止。`);
                }
                if (result.stopReason !== 'end_turn') {
                    wire.markTainted();
                    throw new Error(`${spec.name} 回合未完成。`);
                }
                return { sessionId: sid, exitCode: 0 };
            }
            catch (error) {
                wire.markTainted();
                throw error;
            }
            finally {
                prompting = false;
                turnSignal.removeEventListener('abort', onAbort);
                options.onSteerReady?.(undefined);
                wire.onUnexpectedClose(undefined);
                wire.setHandlers(undefined);
            }
        },
    };
}
function grokArgsFor(exe, options = {}) {
    return [
        ...(exe.toLowerCase().includes('grok') ? ['--no-auto-update'] : []),
        ...(options.subModel && exe.toLowerCase().includes('grok') ? ['-m', options.subModel] : []),
        ...(options.effort && exe.toLowerCase().includes('grok') ? ['--reasoning-effort', options.effort] : []),
        'agent', '--no-leader', 'stdio',
    ];
}
function openGrokSession(exe, cwd, previous, signal, options = {}) {
    return openAcpSession(exe, grokArgsFor(exe, options), cwd, previous, signal, {
        name: 'Grok',
        provider: 'grok',
        resume: 'session/load',
        authenticate: true,
        signedOut: 'Grok Build 尚未登录。',
        allowSteer: false,
    }, options);
}
function openAgySession(exe, cwd, previous, signal, options = {}) {
    return openAcpSession(exe, ['acp', '--stdio'], cwd, previous, signal, {
        name: 'Antigravity',
        provider: 'agy',
        resume: 'session/resume',
        allowSteer: false,
    }, options);
}
async function openClaudeSession(exe, cwd, previous, signal, openOptions = {}) {
    signal.throwIfAborted();
    let mcpDir;
    let mcpFile;
    const cleanupMcp = async () => {
        if (mcpFile)
            await unlink(mcpFile).catch(() => { });
        if (mcpDir)
            await rmdir(mcpDir).catch(() => { });
        mcpFile = undefined;
        mcpDir = undefined;
    };
    try {
        const extraArgs = [];
        if (openOptions.subModel)
            extraArgs.push('--model', openOptions.subModel);
        if (openOptions.effort)
            extraArgs.push('--effort', openOptions.effort);
        if (openOptions.mode && openOptions.mode !== 'default')
            extraArgs.push('--permission-mode', openOptions.mode);
        if (openOptions.mcp) {
            mcpDir = await mkdtemp(join(tmpdir(), 'sessivra-claude-mcp-'));
            mcpFile = join(mcpDir, 'mcp.json');
            await writeFile(mcpFile, JSON.stringify({
                mcpServers: {
                    [openOptions.mcp.name]: {
                        command: openOptions.mcp.command,
                        args: openOptions.mcp.args,
                        env: openOptions.mcp.env,
                    },
                },
            }), { encoding: 'utf8', mode: 0o600 });
            extraArgs.push('--mcp-config', mcpFile, '--allowedTools', `mcp__${openOptions.mcp.name}__*`);
        }
        const args = [
            '--print', '--verbose', '--input-format', 'stream-json', '--output-format', 'stream-json',
            '--include-partial-messages', '--permission-prompts', 'host',
            ...extraArgs,
            ...(previous ? ['--resume', previous] : []),
        ];
        const child = wireSpawnHook.spawn(normalize(exe), args, {
            cwd, windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'],
        });
        const reader = createInterface({ input: child.stdout, crlfDelay: Infinity });
        const term = createGracefulTerminator(child, reader);
        let closed = false;
        let tainted = false;
        let exitCode = null;
        let stderrBuf = '';
        let sessionId = previous;
        let chain = Promise.resolve();
        child.stderr?.on('data', (chunk) => {
            if (stderrBuf.length >= 4096)
                return;
            stderrBuf += chunk.toString('utf8').slice(0, 4096 - stderrBuf.length);
        });
        const exited = new Promise(resolve => child.once('close', code => {
            exitCode = typeof code === 'number' ? code : 1;
            resolve();
        }));
        let activeTurn;
        const send = (message) => {
            if (!closed && !child.stdin.destroyed)
                child.stdin.write(JSON.stringify(message) + '\n');
        };
        const closeProcess = (aborted = false, immediate = false) => {
            if (!closed) {
                if (aborted) {
                    send({ type: 'control_request', request_id: 'sessivra-interrupt', request: { subtype: 'interrupt' } });
                    if (!child.stdin.destroyed)
                        child.stdin.end();
                }
                closed = true;
                if (aborted && !immediate && child.exitCode === null && child.signalCode === null) {
                    term.arm();
                    return;
                }
            }
            if (immediate || !term.armed)
                term.force();
        };
        const failActive = (msg) => {
            if (!activeTurn || activeTurn.settled)
                return;
            activeTurn.finish(makeWireError(msg, exitCode, stderrBuf));
        };
        child.on('error', err => {
            stderrBuf = stderrBuf || err.message;
            tainted = true;
            closeProcess(false, true);
            failActive('Claude 连接失败。');
        });
        child.on('close', code => {
            exitCode = typeof code === 'number' ? code : 1;
            closeProcess(false, true);
            failActive(activeTurn?.failure || (stderrBuf.trim() ? `Claude 连接已结束：${stderrBuf.trim().slice(0, 400)}` : 'Claude 连接已结束。'));
        });
        child.stdin.on('error', () => {
            if (!closed)
                closeProcess(false, true);
        });
        const remember = async (id, bridge) => {
            if (!id || (previous && id !== previous) || (sessionId && id !== sessionId)) {
                if (activeTurn)
                    activeTurn.failure = 'Claude 会话身份无法确认。';
                return;
            }
            sessionId = id;
            if (bridge)
                await bridge.session(id);
        };
        reader.on('line', line => {
            let msg;
            try {
                msg = record(JSON.parse(line));
            }
            catch {
                return;
            }
            const kind = text(msg.type);
            chain = chain.then(async () => {
                const turn = activeTurn;
                if (!turn || turn.settled)
                    return;
                const { bridge, options } = turn;
                const mcpMount = options.mcp ?? openOptions.mcp;
                if (kind === 'system' && msg.subtype === 'init') {
                    await remember(text(msg.session_id), bridge);
                    if (Array.isArray(msg.slash_commands)) {
                        const cmds = filterClaudeSlashCommands(msg.slash_commands.filter((c) => typeof c === 'string'));
                        if (cmds.length)
                            options.onCapabilities?.({ commands: cmds });
                    }
                }
                if (kind === 'stream_event') {
                    const delta = record(record(msg.event).delta);
                    if (delta.type === 'thinking_delta' && text(delta.thinking)) {
                        if (bridge.reasoning)
                            bridge.reasoning(text(delta.thinking));
                    }
                    if (delta.type === 'text_delta' && text(delta.text)) {
                        turn.wrote = true;
                        bridge.write(text(delta.text));
                    }
                }
                if (kind === 'assistant') {
                    for (const block of rows(record(msg.message).content)) {
                        if (block.type === 'text' && text(block.text) && !turn.wrote) {
                            turn.wrote = true;
                            bridge.write(text(block.text));
                        }
                        if (block.type === 'tool_use') {
                            const toolName = text(block.name) || '工具';
                            const inputObj = record(block.input);
                            if ((toolName === 'Edit' || toolName === 'MultiEdit') && (text(inputObj.old_string) || text(inputObj.new_string))) {
                                const diff = `--- ${text(inputObj.file_path)}\n+++ ${text(inputObj.file_path)}\n-${text(inputObj.old_string)}\n+${text(inputObj.new_string)}`;
                                bridge.write(formatDiffBlock(`Claude Code · ${toolName}`, diff));
                            }
                            else {
                                const input = JSON.stringify(block.input ?? {});
                                bridge.write(formatCliToolOutput(`Claude Code · ${toolName}`, input === '{}' ? '' : input));
                            }
                        }
                    }
                }
                if (kind === 'result') {
                    const id = text(msg.session_id);
                    if (id)
                        await remember(id, bridge);
                    if (!turn.wrote && text(msg.result))
                        bridge.write(text(msg.result));
                    if (msg.is_error === true || msg.subtype === 'error')
                        turn.failure = text(msg.result) || 'Claude 回合未完成。';
                    turn.finish(turn.failure ? makeWireError(turn.failure, exitCode, stderrBuf) : undefined);
                }
                if (kind === 'control_request') {
                    const request = record(msg.request);
                    const requestId = text(msg.request_id);
                    if (request.subtype !== 'can_use_tool') {
                        send({ type: 'control_response', response: { subtype: 'error', request_id: requestId, error: 'Unsupported control request' } });
                        return;
                    }
                    const tool = text(request.tool_name);
                    const input = record(request.input);
                    let response;
                    if (mcpMount && tool.startsWith(`mcp__${mcpMount.name}__`)) {
                        response = { behavior: 'allow', updatedInput: input };
                    }
                    else if (tool === 'AskUserQuestion') {
                        const questions = rows(input.questions).map((question, index) => ({
                            id: String(index), header: text(question.header), question: text(question.question),
                            options: rows(question.options).map(option => ({ label: text(option.label), description: text(option.description) })),
                        }));
                        const answers = await bridge.ask(questions);
                        const mapped = Object.fromEntries(questions.flatMap(question => {
                            const answer = (answers[question.id] ?? []).filter(Boolean).join(', ');
                            return answer ? [[question.question, answer]] : [];
                        }));
                        response = Object.keys(mapped).length
                            ? { behavior: 'allow', updatedInput: { ...input, answers: mapped } }
                            : { behavior: 'deny', message: '未回答' };
                    }
                    else if (tool === 'ExitPlanMode') {
                        const planBody = text(input.plan);
                        if (planBody)
                            bridge.write(`\n\n**Claude Code · 待审阅计划**\n\n${planBody}\n\n`);
                        const answers = await bridge.ask([{
                                id: 'plan',
                                header: '计划审阅',
                                question: '请确认是否批准当前实施计划：',
                                options: [
                                    { label: '批准计划并执行', description: '退出计划模式并按计划开始执行' },
                                    { label: '拒绝计划', description: '停止执行或在自由输入中填写修改意见' },
                                ],
                            }]);
                        const picked = (answers.plan ?? [])[0] ?? '';
                        response = picked === '批准计划并执行'
                            ? { behavior: 'allow', updatedInput: input }
                            : { behavior: 'deny', message: picked && picked !== '拒绝计划' ? picked : '用户未批准该计划，请根据反馈调整。' };
                    }
                    else {
                        const allowed = await bridge.approve(`Claude Code · ${tool || '工具'}`, [tool, JSON.stringify(input), cwd].filter(Boolean).join('\n'), { toolName: tool });
                        response = allowed ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: '未授权' };
                    }
                    send({ type: 'control_response', response: { subtype: 'success', request_id: requestId, response } });
                }
            }).catch(error => {
                const turn = activeTurn;
                if (turn && !turn.settled) {
                    turn.failure = error instanceof Error ? error.message : 'Claude 连接失败。';
                    turn.finish(makeWireError(turn.failure, exitCode, stderrBuf));
                }
            });
        });
        const shutdownSession = async () => {
            closeProcess(false);
            let exitTimer;
            try {
                await Promise.race([
                    exited,
                    new Promise(resolve => { exitTimer = setTimeout(resolve, 1500); exitTimer.unref?.(); }),
                ]);
            }
            finally {
                clearTimeout(exitTimer);
                await cleanupMcp();
            }
        };
        return {
            provider: 'claude',
            get externalSessionId() { return sessionId; },
            isAlive: () => !closed && !tainted && child.exitCode === null && child.signalCode === null && !child.stdin.destroyed,
            close: shutdownSession,
            async runTurn({ prompt, bridge, signal: turnSignal, options = {} }) {
                turnSignal.throwIfAborted();
                if (closed || tainted || child.exitCode !== null || child.stdin.destroyed) {
                    throw makeWireError('Claude 常驻连接已关闭。', exitCode, stderrBuf);
                }
                let resolveCompleted;
                let rejectCompleted;
                const completed = new Promise((resolve, reject) => {
                    resolveCompleted = resolve;
                    rejectCompleted = reject;
                });
                const turnState = {
                    bridge,
                    options,
                    wrote: false,
                    failure: '',
                    settled: false,
                    finish: error => {
                        if (turnState.settled)
                            return;
                        turnState.settled = true;
                        if (error)
                            rejectCompleted?.(error);
                        else
                            resolveCompleted?.();
                    },
                };
                activeTurn = turnState;
                const onAbort = () => {
                    tainted = true;
                    closeProcess(true, false);
                    turnState.finish(new Error('Claude 回合已停止或超时。'));
                };
                turnSignal.addEventListener('abort', onAbort, { once: true });
                try {
                    const contentBlocks = [];
                    for (const img of options.images ?? []) {
                        contentBlocks.push({
                            type: 'image',
                            source: { type: 'base64', media_type: img.mediaType, data: img.base64 },
                        });
                    }
                    contentBlocks.push({ type: 'text', text: prompt });
                    send({
                        type: 'user',
                        session_id: sessionId ?? previous ?? '',
                        parent_tool_use_id: null,
                        message: { role: 'user', content: contentBlocks },
                    });
                    options.onSteerReady?.(async (extraText) => {
                        if (closed || turnState.settled)
                            return false;
                        send({
                            type: 'user',
                            session_id: sessionId ?? previous ?? '',
                            parent_tool_use_id: null,
                            message: { role: 'user', content: [{ type: 'text', text: extraText }] },
                        });
                        return true;
                    });
                    await completed;
                    if (!sessionId) {
                        tainted = true;
                        throw makeWireError('Claude 会话身份无法确认。', 1);
                    }
                    return { sessionId, exitCode: 0 };
                }
                catch (error) {
                    tainted = true;
                    throw error;
                }
                finally {
                    turnSignal.removeEventListener('abort', onAbort);
                    options.onSteerReady?.(undefined);
                    if (activeTurn === turnState)
                        activeTurn = undefined;
                }
            },
        };
    }
    catch (error) {
        await cleanupMcp();
        throw error;
    }
}
async function runOneShot(open, input) {
    const session = await open();
    try {
        await session.runTurn(input);
    }
    finally {
        await session.close();
    }
}
const defaultCodex = (exe, cwd, previous, prompt, bridge, signal, options = {}) => runOneShot(() => openCodexSession(exe, cwd, previous, signal, options), { prompt, bridge, signal, options });
const defaultGrok = (exe, cwd, previous, prompt, bridge, signal, options = {}) => runOneShot(() => openGrokSession(exe, cwd, previous, signal, options), { prompt, bridge, signal, options });
const defaultAgy = (exe, cwd, previous, prompt, bridge, signal, options = {}) => runOneShot(() => openAgySession(exe, cwd, previous, signal, options), { prompt, bridge, signal, options });
const defaultClaude = (exe, cwd, previous, prompt, bridge, signal, options = {}) => runOneShot(() => openClaudeSession(exe, cwd, previous, signal, options), { prompt, bridge, signal, options });
const defaultHandlers = {
    claude: defaultClaude,
    codex: defaultCodex,
    grok: defaultGrok,
    agy: defaultAgy,
};
const sessionOpeners = {
    claude: openClaudeSession,
    codex: openCodexSession,
    grok: openGrokSession,
    agy: openAgySession,
};
export const cliChatTurn = { ...defaultHandlers };
function startupFingerprint(provider, exe, cwd, options) {
    const startupFlags = provider === 'grok'
        ? [options?.subModel ?? '', options?.effort ?? '']
        : provider === 'claude'
            ? [options?.subModel ?? '', options?.effort ?? '', options?.mode ?? '']
            : provider === 'codex'
                ? [options?.subModel ?? '', options?.mode ?? '']
                : [];
    return JSON.stringify({
        exe: normalize(exe),
        cwd: normalizeWorkspaceLockKey(cwd),
        startupFlags,
    });
}
/**
 * Maintains warm persistent protocol sessions keyed by `[dshSessionId, provider]`
 * to avoid cold spawn + handshake overhead on consecutive turns.
 */
export function createCliConnectionPool(config = {}) {
    const idleTtlMs = config.idleTtlMs ?? 10 * 60_000;
    const maxEntries = config.maxEntries ?? 16;
    const entries = new Map();
    const disposeEntry = async (entry) => {
        clearTimeout(entry.idleTimer);
        entry.idleTimer = undefined;
        if (entries.get(entry.key) === entry)
            entries.delete(entry.key);
        try {
            await entry.session.close();
        }
        finally {
            entry.onDispose?.();
        }
    };
    const evictIdleOverflow = async () => {
        while (entries.size >= maxEntries) {
            let oldest;
            for (const candidate of entries.values()) {
                if (candidate.busy)
                    continue;
                if (!oldest || candidate.lastUsedAt < oldest.lastUsedAt)
                    oldest = candidate;
            }
            if (!oldest)
                break;
            await disposeEntry(oldest);
        }
    };
    const scheduleIdle = (entry) => {
        clearTimeout(entry.idleTimer);
        if (idleTtlMs <= 0)
            return;
        entry.idleTimer = setTimeout(() => {
            if (!entry.busy)
                void disposeEntry(entry);
        }, idleTtlMs);
        entry.idleTimer.unref?.();
    };
    return {
        async runTurn(input) {
            const options = input.options ?? {};
            // Preserve test monkeypatches on cliChatTurn[provider] as direct one-shot execution.
            if (cliChatTurn[input.provider] !== defaultHandlers[input.provider]) {
                const attached = await input.acquireMcp?.();
                let capturedId = input.previous;
                const wrappedBridge = {
                    ...input.bridge,
                    session: async (id) => { capturedId = id; await input.bridge.session(id); },
                };
                try {
                    await cliChatTurn[input.provider](input.exe, input.cwd, input.previous, input.prompt, wrappedBridge, input.signal, { ...options, mcp: attached?.mount ?? options.mcp });
                    return { ...(capturedId ? { sessionId: capturedId } : {}), pooled: false, exitCode: 0 };
                }
                finally {
                    attached?.release();
                }
            }
            const key = `${input.dshSessionId}:${input.provider}`;
            const fp = startupFingerprint(input.provider, input.exe, input.cwd, options);
            const existing = entries.get(key);
            const reusable = existing
                && !existing.busy
                && existing.session.isAlive()
                && existing.fingerprint === fp
                && (!input.previous || existing.session.externalSessionId === input.previous);
            let entry;
            let pooled = false;
            if (reusable) {
                entry = existing;
                pooled = true;
                clearTimeout(entry.idleTimer);
                entry.idleTimer = undefined;
            }
            else {
                if (existing && !existing.busy)
                    await disposeEntry(existing);
                await evictIdleOverflow();
                const attached = await input.acquireMcp?.();
                let session;
                try {
                    session = await sessionOpeners[input.provider](input.exe, input.cwd, input.previous, input.signal, { ...options, mcp: attached?.mount ?? options.mcp });
                }
                catch (error) {
                    attached?.release();
                    throw error;
                }
                entry = {
                    key,
                    dshSessionId: input.dshSessionId,
                    provider: input.provider,
                    cwd: input.cwd,
                    fingerprint: fp,
                    session,
                    onDispose: attached?.release,
                    turnsServed: 0,
                    lastUsedAt: Date.now(),
                    busy: false,
                };
                entries.set(key, entry);
            }
            entry.busy = true;
            try {
                const result = await entry.session.runTurn({
                    prompt: input.prompt,
                    bridge: input.bridge,
                    signal: input.signal,
                    options,
                });
                entry.turnsServed += 1;
                entry.lastUsedAt = Date.now();
                if (!entry.session.isAlive() || input.signal.aborted) {
                    await disposeEntry(entry);
                }
                else {
                    entry.busy = false;
                    scheduleIdle(entry);
                }
                return { sessionId: result.sessionId, pooled, exitCode: result.exitCode };
            }
            catch (error) {
                await disposeEntry(entry);
                throw error;
            }
        },
        async evict(dshSessionId, provider) {
            const targets = [];
            for (const entry of entries.values()) {
                if (entry.dshSessionId !== dshSessionId)
                    continue;
                if (provider && entry.provider !== provider)
                    continue;
                targets.push(entry);
            }
            for (const entry of targets)
                await disposeEntry(entry);
        },
        snapshots() {
            const now = Date.now();
            const out = [];
            for (const entry of entries.values()) {
                if (!entry.session.isAlive())
                    continue;
                out.push({
                    key: entry.key,
                    sessionId: entry.dshSessionId,
                    provider: entry.provider,
                    ...(entry.session.externalSessionId ? { externalSessionId: entry.session.externalSessionId } : {}),
                    cwd: entry.cwd,
                    turnsServed: entry.turnsServed,
                    idleMs: entry.busy ? 0 : Math.max(0, now - entry.lastUsedAt),
                });
            }
            return out;
        },
        async closeAll() {
            const all = [...entries.values()];
            for (const entry of all)
                await disposeEntry(entry);
        },
    };
}
