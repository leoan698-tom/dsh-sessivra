import { spawn } from 'node:child_process';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import { createInterface } from 'node:readline';
import { filterClaudeSlashCommands } from './cli-commands.js';
import { runCliProcess, terminateCliProcess } from './external-cli.js';
import { formatCliToolOutput } from './cli-tool-output.js';
const record = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const rows = (value) => Array.isArray(value) ? value.map(record) : [];
const text = (value) => typeof value === 'string' ? value : '';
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
    };
    const arm = () => {
        killTimer = setTimeout(force, 200);
        killTimer.unref?.();
    };
    return { force, arm, get armed() { return Boolean(killTimer); } };
}
function rpc(executable, args, cwd, signal, event, interactive, onBeforeClose) {
    signal.throwIfAborted();
    const child = wireSpawnHook.spawn(normalize(executable), args, {
        cwd, windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'ignore'],
    });
    const reader = createInterface({ input: child.stdout, crlfDelay: Infinity });
    const term = createGracefulTerminator(child, reader);
    let nextId = 0;
    let closed = false;
    const exited = new Promise(resolve => child.once('close', () => resolve()));
    const pending = new Map();
    const send = (message) => {
        if (!closed && !child.stdin.destroyed)
            child.stdin.write(JSON.stringify(message) + '\n');
    };
    const close = (aborted = false, immediate = false) => {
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
            for (const request of pending.values())
                request.reject(new Error('CLI 连接已结束。'));
            pending.clear();
            signal.removeEventListener('abort', onAbort);
            if (aborted && !immediate && child.exitCode === null && child.signalCode === null) {
                term.arm();
                return;
            }
        }
        if (immediate || !term.armed)
            term.force();
    };
    const onAbort = () => close(true, false);
    child.on('error', () => close(false, true));
    child.on('close', () => close(false, true));
    child.stdin.on('error', () => { if (!closed)
        close(false, true); });
    signal.addEventListener('abort', onAbort, { once: true });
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
            void interactive(method, params).then(result => send({ jsonrpc: '2.0', id: msg.id, result }), () => send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: 'Interaction unavailable' } }));
        }
        else if (method) {
            event(method, params);
        }
        else if (typeof msg.id === 'number') {
            const request = pending.get(msg.id);
            if (!request)
                return;
            pending.delete(msg.id);
            if (msg.error)
                request.reject(new Error(text(record(msg.error).message) || 'CLI 拒绝了协议请求。'));
            else
                request.resolve(record(msg.result));
        }
    });
    const request = (method, params) => new Promise((resolve, reject) => {
        if (closed) {
            reject(new Error('CLI 连接已结束。'));
            return;
        }
        const id = ++nextId;
        pending.set(id, { resolve, reject });
        send({ jsonrpc: '2.0', id, method, params });
    });
    const shutdown = async () => {
        close(false);
        let timer;
        try {
            await Promise.race([exited, new Promise(resolve => { timer = setTimeout(resolve, 4000); })]);
        }
        finally {
            clearTimeout(timer);
        }
    };
    return { request, notify: (method, params) => send({ jsonrpc: '2.0', method, params }), shutdown };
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
async function codex(exe, cwd, previous, prompt, bridge, signal, options = {}) {
    let threadId;
    let turnId;
    let finish = () => { };
    const completed = new Promise(resolve => { finish = resolve; });
    const streamed = new Set();
    const streamedReasoning = new Set();
    let skillMap = new Map();
    const wire = rpc(exe, [...(exe.toLowerCase().includes('codex') ? codexMcpArgs(options.mcp) : []), 'app-server', '--listen', 'stdio://'], cwd, signal, (method, params) => {
        if (params.threadId !== threadId || !threadId)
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
            finish('completed');
        }
        if (method === 'turn/completed')
            finish(text(record(params.turn).status));
    }, async (method, params) => {
        if (!threadId || params.threadId !== threadId)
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
            if (options.mcp && serverName === options.mcp.name) {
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
    }, send => {
        if (threadId) {
            send({ jsonrpc: '2.0', id: 999_999, method: 'turn/interrupt', params: { threadId, ...(turnId ? { turnId } : {}) } });
        }
    });
    try {
        await wire.request('initialize', {
            clientInfo: { name: 'sessivra', title: 'DSH Sessivra', version: '0.3.0' },
            capabilities: { experimentalApi: true },
        });
        wire.notify('initialized');
        let skillsTimer;
        const skillsResp = await Promise.race([
            wire.request('skills/list', { cwds: [cwd] }),
            new Promise(resolve => { skillsTimer = setTimeout(() => resolve(null), 350); }),
        ]).catch(() => null).finally(() => { clearTimeout(skillsTimer); });
        if (skillsResp) {
            const skillEntries = rows(skillsResp.data).flatMap(entry => rows(entry.skills));
            const commands = skillEntries.flatMap(s => text(s.name)
                ? [{ name: text(s.name), ...(text(s.description) ? { description: text(s.description) } : {}) }] : []);
            skillMap = new Map(skillEntries.flatMap(s => text(s.name) && text(s.path) ? [[text(s.name), text(s.path)]] : []));
            if (commands.length)
                options.onCapabilities?.({ commands });
        }
        const reply = await wire.request(previous ? 'thread/resume' : 'thread/start', {
            cwd,
            approvalPolicy: 'on-request',
            approvalsReviewer: 'user',
            ...(options.subModel ? { model: options.subModel } : {}),
            ...(options.mcp ? {
                config: {
                    mcp_servers: {
                        [options.mcp.name]: {
                            command: options.mcp.command,
                            args: options.mcp.args,
                            env: options.mcp.env,
                        },
                    },
                },
            } : {}),
            ...(previous ? { threadId: previous, excludeTurns: true } : {}),
        });
        threadId = text(record(reply.thread).id);
        if (!threadId || (previous && threadId !== previous))
            throw new Error('Codex 会话身份无法确认。');
        await bridge.session(threadId);
        if (options.codexAction?.kind === 'compact') {
            await wire.request('thread/compact/start', { threadId });
            let compactTimer;
            await Promise.race([
                completed,
                new Promise(resolve => { compactTimer = setTimeout(resolve, 5000); }),
            ]).finally(() => { clearTimeout(compactTimer); });
            bridge.write('已触发 Codex 线程上下文压缩（`thread/compact/start`）。');
            return;
        }
        if (options.codexAction?.kind === 'review') {
            const target = options.codexAction.instructions
                ? { type: 'custom', instructions: options.codexAction.instructions }
                : { type: 'uncommittedChanges' };
            const revReply = await wire.request('review/start', { threadId, target });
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
            const turnReply = await wire.request('turn/start', {
                threadId,
                input: inputItems,
                ...(options.subModel ? { model: options.subModel } : {}),
                ...(options.effort ? { effort: options.effort } : {}),
                ...(options.mode === 'plan' ? {
                    collaborationMode: {
                        mode: 'plan',
                        settings: {
                            model: options.subModel ?? null,
                            reasoning_effort: options.effort ?? null,
                            developer_instructions: null,
                        },
                    },
                } : {}),
            });
            turnId = text(record(turnReply.turn).id) || undefined;
        }
        options.onSteerReady?.(async (extraText) => {
            if (!threadId || !turnId)
                return false;
            try {
                await wire.request('turn/steer', {
                    threadId,
                    expectedTurnId: turnId,
                    input: [{ type: 'text', text: extraText, text_elements: [] }],
                });
                return true;
            }
            catch {
                return false;
            }
        });
        const status = await new Promise((resolve, reject) => {
            const aborted = () => reject(new Error('Codex 回合已停止或超时。'));
            if (signal.aborted) {
                aborted();
                return;
            }
            signal.addEventListener('abort', aborted, { once: true });
            void completed.then(value => { signal.removeEventListener('abort', aborted); resolve(value); });
        });
        if (status === 'interrupted')
            throw new Error('Codex 回合已停止。');
        if (status !== 'completed')
            throw new Error('Codex 回合未完成。');
    }
    finally {
        options.onSteerReady?.(undefined);
        await wire.shutdown();
    }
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
async function acp(exe, args, cwd, previous, prompt, bridge, signal, spec, options = {}) {
    let sessionId;
    let prompting = false;
    const wire = rpc(exe, args, cwd, signal, (method, params) => {
        if (method === 'session/update') {
            const update = record(params.update);
            if (update.sessionUpdate === 'available_commands_update') {
                const commands = rows(update.availableCommands).flatMap(cmd => text(cmd.name)
                    ? [{ name: text(cmd.name), ...(text(cmd.description) ? { description: text(cmd.description) } : {}) }] : []);
                if (commands.length)
                    options.onCapabilities?.({ commands });
            }
            if (!prompting || params.sessionId !== sessionId)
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
        }
    }, async (method, params) => {
        if (method === 'elicitation/create') {
            const elicited = await handleElicitation(params, bridge).catch(() => ({ supported: false }));
            if (elicited.supported && elicited.content)
                return { action: 'accept', content: elicited.content };
            bridge.write(`\n\n> ${spec.name} 提交了当前界面暂不支持的表单请求，已回退为聊天提问。\n\n`);
            return { action: 'decline' };
        }
        if (!prompting || params.sessionId !== sessionId)
            throw new Error('CLI_INTERACTION_MISMATCH');
        if (method !== 'session/request_permission')
            throw new Error('CLI_INTERACTION_UNSUPPORTED');
        const tool = record(params.toolCall);
        const toolTitle = text(tool.title);
        const toolName = text(tool.name || tool.toolName);
        const mcpServerField = text(params.mcpServer || tool.mcpServer);
        const exactMcpPrefix = options.mcp ? new RegExp(`^(?:(?:mcp__)?${options.mcp.name}(?:__|[/:]))session_(?:message_(?:directory|selected_target|send|reply|status|ack)|task_(?:create_child|assign|get|list|update|report|question|escalate|merge_questions|decide|review|control|reconcile)|progress|history_read|memory_list|create_child)$`) : null;
        const isSessivraMcp = Boolean(options.mcp && (mcpServerField === options.mcp.name ||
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
    }, send => {
        if (sessionId)
            send({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId } });
    });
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
        const supportsImage = promptCaps.image !== false;
        options.onCapabilities?.({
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
                throw new Error(spec.signedOut ?? '该 CLI 尚未登录。');
            await wire.request('authenticate', { methodId, _meta: { headless: true } });
        }
        const mcpServers = acpMcpServers(options.mcp);
        let sessionMeta = {};
        if (previous) {
            // Capability negotiation fallback: if Grok lacks loadSession & resume, fall back to headless --resume.
            if (spec.provider === 'grok' && !supportsLoad && !sessionCaps.resume) {
                await wire.shutdown();
                const fallbackRes = await runCliProcess(exe, ['--no-auto-update', '--resume', previous, '-p', prompt, '--output-format', 'plain'], cwd, undefined, signal, 600);
                if (fallbackRes.exitCode !== 0)
                    throw new Error(fallbackRes.stderr.text.trim() || 'Grok 无头续聊失败。');
                await bridge.session(previous);
                bridge.write(fallbackRes.stdout.text.trim());
                return;
            }
            const method = spec.resume === 'session/resume' && supportsResume ? 'session/resume' : 'session/load';
            const params = method === 'session/load'
                ? { cwd, sessionId: previous, mcpServers }
                : { sessionId: previous, cwd, ...(mcpServers.length ? { mcpServers } : {}) };
            sessionMeta = await wire.request(method, params);
            sessionId = previous;
        }
        else {
            sessionMeta = await wire.request('session/new', { cwd, mcpServers });
            sessionId = text(sessionMeta.sessionId);
        }
        if (!sessionId || (previous && sessionId !== previous))
            throw new Error(`${spec.name} 会话身份无法确认。`);
        await bridge.session(sessionId);
        // Record discovered modes/models/efforts from session setup response & configOptions.
        const configOptions = rows(sessionMeta.configOptions);
        const configOptionValues = (cfgId) => {
            const opt = configOptions.find(c => text(c.id) === cfgId);
            return rows(opt?.options);
        };
        const availableModes = [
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
            options.onCapabilities?.({
                ...(availableModes.length ? { modes: availableModes } : {}),
                ...(availableModels.length ? { models: availableModels } : {}),
                ...(availableEfforts.length ? { efforts: [...new Set(availableEfforts)] } : {}),
            });
        }
        // Apply session-scoped mode / model / effort via ACP config methods when supported.
        if (options.mode) {
            if (availableModes.some(m => m.id === options.mode)) {
                await wire.request('session/set_mode', { sessionId, modeId: options.mode }).catch(() => { });
            }
            else if (configOptions.some(c => text(c.id) === 'mode')) {
                await wire.request('session/set_config_option', { sessionId, configId: 'mode', value: options.mode }).catch(() => { });
            }
        }
        if (options.subModel && configOptions.some(c => text(c.id) === 'model')) {
            await wire.request('session/set_config_option', { sessionId, configId: 'model', value: options.subModel }).catch(() => { });
        }
        if (options.effort) {
            const effortOpt = configOptions.find(c => text(c.id) === 'reasoning_effort' || text(c.id) === 'thought_level');
            if (effortOpt) {
                await wire.request('session/set_config_option', { sessionId, configId: text(effortOpt.id), value: options.effort }).catch(() => { });
            }
        }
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
                if (!sessionId)
                    return false;
                try {
                    void wire.request('session/prompt', { sessionId, prompt: [{ type: 'text', text: extraText }] }).catch(() => { });
                    return true;
                }
                catch {
                    return false;
                }
            });
        }
        const result = await wire.request('session/prompt', { sessionId, prompt: promptBlocks });
        if (result.stopReason === 'cancelled')
            throw new Error(`${spec.name} 回合已停止。`);
        if (result.stopReason !== 'end_turn')
            throw new Error(`${spec.name} 回合未完成。`);
    }
    finally {
        options.onSteerReady?.(undefined);
        await wire.shutdown();
    }
}
function grok(exe, cwd, previous, prompt, bridge, signal, options = {}) {
    const grokArgs = [
        ...(exe.toLowerCase().includes('grok') ? ['--no-auto-update'] : []),
        ...(options.subModel && exe.toLowerCase().includes('grok') ? ['-m', options.subModel] : []),
        ...(options.effort && exe.toLowerCase().includes('grok') ? ['--reasoning-effort', options.effort] : []),
        'agent', '--no-leader', 'stdio',
    ];
    return acp(exe, grokArgs, cwd, previous, prompt, bridge, signal, {
        name: 'Grok',
        provider: 'grok',
        resume: 'session/load',
        authenticate: true,
        signedOut: 'Grok Build 尚未登录。',
        allowSteer: false,
    }, options);
}
function agy(exe, cwd, previous, prompt, bridge, signal, options = {}) {
    return acp(exe, ['acp', '--stdio'], cwd, previous, prompt, bridge, signal, {
        name: 'Antigravity',
        provider: 'agy',
        resume: 'session/resume',
        allowSteer: false,
    }, options);
}
async function claude(exe, cwd, previous, prompt, bridge, signal, options = {}) {
    signal.throwIfAborted();
    let mcpDir;
    let mcpFile;
    try {
        const extraArgs = [];
        if (options.subModel)
            extraArgs.push('--model', options.subModel);
        if (options.effort)
            extraArgs.push('--effort', options.effort);
        if (options.mode && options.mode !== 'default')
            extraArgs.push('--permission-mode', options.mode);
        if (options.mcp) {
            mcpDir = await mkdtemp(join(tmpdir(), 'sessivra-claude-mcp-'));
            mcpFile = join(mcpDir, 'mcp.json');
            await writeFile(mcpFile, JSON.stringify({
                mcpServers: {
                    [options.mcp.name]: {
                        command: options.mcp.command,
                        args: options.mcp.args,
                        env: options.mcp.env,
                    },
                },
            }), { encoding: 'utf8', mode: 0o600 });
            extraArgs.push('--mcp-config', mcpFile, '--allowedTools', `mcp__${options.mcp.name}__*`);
        }
        const args = [
            '--print', '--verbose', '--input-format', 'stream-json', '--output-format', 'stream-json',
            '--include-partial-messages', '--permission-prompts', 'host',
            ...extraArgs,
            ...(previous ? ['--resume', previous] : []),
        ];
        const child = wireSpawnHook.spawn(normalize(exe), args, {
            cwd, windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'ignore'],
        });
        const exited = new Promise(resolve => child.once('close', () => resolve()));
        const reader = createInterface({ input: child.stdout, crlfDelay: Infinity });
        const term = createGracefulTerminator(child, reader);
        let closed = false;
        let wrote = false;
        let sessionId = previous;
        let failure = '';
        let chain = Promise.resolve();
        let settled = false;
        let finish = () => { };
        const completed = new Promise((resolve, reject) => {
            finish = error => {
                if (settled)
                    return;
                settled = true;
                if (error)
                    reject(error);
                else
                    resolve();
            };
        });
        const send = (message) => {
            if (!closed && !child.stdin.destroyed)
                child.stdin.write(JSON.stringify(message) + '\n');
        };
        const close = (aborted = false, immediate = false) => {
            if (!closed) {
                if (aborted) {
                    send({ type: 'control_request', request_id: 'sessivra-interrupt', request: { subtype: 'interrupt' } });
                    if (!child.stdin.destroyed)
                        child.stdin.end();
                }
                closed = true;
                signal.removeEventListener('abort', onAbort);
                if (aborted && !immediate && child.exitCode === null && child.signalCode === null) {
                    term.arm();
                    return;
                }
            }
            if (immediate || !term.armed)
                term.force();
        };
        const onAbort = () => {
            close(true, false);
            finish(new Error('Claude 回合已停止或超时。'));
        };
        child.stdin.on('error', () => { if (!closed)
            close(false, true); });
        const remember = async (id) => {
            if (!id || (previous && id !== previous)) {
                failure = 'Claude 会话身份无法确认。';
                return;
            }
            sessionId = id;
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
                if (kind === 'system' && msg.subtype === 'init') {
                    await remember(text(msg.session_id));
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
                        wrote = true;
                        bridge.write(text(delta.text));
                    }
                }
                if (kind === 'assistant') {
                    for (const block of rows(record(msg.message).content)) {
                        if (block.type === 'text' && text(block.text) && !wrote) {
                            wrote = true;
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
                        await remember(id);
                    if (!wrote && text(msg.result))
                        bridge.write(text(msg.result));
                    if (msg.is_error === true || msg.subtype === 'error')
                        failure = text(msg.result) || 'Claude 回合未完成。';
                    finish(failure ? new Error(failure) : undefined);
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
                    if (options.mcp && tool.startsWith(`mcp__${options.mcp.name}__`)) {
                        // Single approval point: Sessivra MCP tools enforce consent inside DSH Host.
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
            }).catch(error => { failure = error instanceof Error ? error.message : 'Claude 连接失败。'; finish(new Error(failure)); });
        });
        child.on('error', () => { close(false, true); finish(new Error('Claude 连接失败。')); });
        child.on('close', () => { close(false, true); if (!settled)
            finish(new Error(failure || 'Claude 连接已结束。')); });
        signal.addEventListener('abort', onAbort, { once: true });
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
                session_id: previous ?? '',
                parent_tool_use_id: null,
                message: { role: 'user', content: contentBlocks },
            });
            options.onSteerReady?.(async (extraText) => {
                if (closed)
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
            if (!sessionId)
                throw new Error('Claude 会话身份无法确认。');
        }
        finally {
            options.onSteerReady?.(undefined);
            close(false);
            let exitTimer;
            await Promise.race([
                exited,
                new Promise(resolve => { exitTimer = setTimeout(resolve, 1500); }),
            ]).finally(() => { clearTimeout(exitTimer); });
        }
    }
    finally {
        if (mcpFile)
            await unlink(mcpFile).catch(() => { });
        if (mcpDir)
            await rmdir(mcpDir).catch(() => { });
    }
}
export const cliChatTurn = { claude, codex, grok, agy };
