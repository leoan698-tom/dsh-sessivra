import { spawn } from 'node:child_process';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, normalize, relative, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { terminateCliProcess } from './external-cli.js';
import { findCli } from './local-cli.js';
const maxTranscriptBytes = 64 * 1024 * 1024;
const loadSqlite = () => import('node:sqlite').catch(() => ({ DatabaseSync: undefined }));
const rec = (v) => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const str = (v) => typeof v === 'string' ? v : '';
const arr = (v) => Array.isArray(v) ? v.map(rec) : [];
const uuidPattern = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const within = (root, path) => {
    const rel = relative(root, path);
    return !rel || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep));
};
export const importProtocolHooks = {};
async function rpcExchange(exe, args, steps, onNotification, timeoutMs = 7000) {
    const signal = AbortSignal.timeout(timeoutMs);
    const child = spawn(normalize(exe), args, {
        cwd: homedir(), windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'ignore'],
    });
    const reader = createInterface({ input: child.stdout, crlfDelay: Infinity });
    const pending = new Map();
    reader.on('line', line => {
        let msg;
        try {
            msg = rec(JSON.parse(line));
        }
        catch {
            return;
        }
        if (typeof msg.id === 'number' && pending.has(msg.id)) {
            pending.get(msg.id)(msg);
            pending.delete(msg.id);
        }
        else if (typeof msg.method === 'string') {
            onNotification?.(msg.method, rec(msg.params));
        }
    });
    const abort = () => {
        for (const resolve of pending.values())
            resolve({ error: { message: 'timeout' } });
        pending.clear();
    };
    child.on('error', abort);
    child.once('close', abort);
    child.stdin.on('error', () => { });
    signal.addEventListener('abort', abort, { once: true });
    const results = {};
    try {
        let nextId = 0;
        for (const step of steps) {
            if (signal.aborted || child.exitCode !== null || child.stdin.destroyed)
                break;
            if (step.notify) {
                child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: step.method, params: step.params }) + '\n');
                continue;
            }
            const id = ++nextId;
            const key = results[step.method] ? `${step.method}#${id}` : step.method;
            results[key] = await new Promise(resolve => {
                pending.set(id, resolve);
                if (child.exitCode !== null || child.stdin.destroyed) {
                    pending.delete(id);
                    resolve({ error: { message: 'closed' } });
                    return;
                }
                child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method: step.method, params: step.params }) + '\n');
            });
        }
    }
    finally {
        signal.removeEventListener('abort', abort);
        reader.close();
        child.stdin.destroy();
        child.stdout.destroy();
        terminateCliProcess(child);
    }
    return results;
}
export async function listProtocolSessions(source, signal = AbortSignal.timeout(7000)) {
    if (importProtocolHooks.override?.listSessions) {
        return importProtocolHooks.override.listSessions(source, signal);
    }
    if (source === 'claude')
        return null;
    const exe = await findCli(source);
    if (!exe)
        return null;
    try {
        if (source === 'codex') {
            const res = await rpcExchange(exe, ['app-server', '--listen', 'stdio://'], [
                { method: 'initialize', params: { clientInfo: { name: 'sessivra', title: 'DSH Sessivra', version: '0.3.0' }, capabilities: { experimentalApi: true } } },
                { method: 'initialized', params: {}, notify: true },
                { method: 'thread/list', params: { limit: 100 } },
                { method: 'thread/list', params: { limit: 100, archived: true } },
            ]);
            const active = arr(rec(res['thread/list']?.result).data);
            const archived = arr(rec(res['thread/list#3']?.result).data);
            const out = [];
            for (const item of [...active, ...archived]) {
                const id = str(item.id || item.sessionId).toLowerCase();
                if (!uuidPattern.test(id))
                    continue;
                const updatedRaw = item.updatedAt ?? item.recencyAt ?? item.createdAt;
                const updated = typeof updatedRaw === 'number'
                    ? (updatedRaw < 1e12 ? updatedRaw * 1000 : updatedRaw)
                    : Date.parse(str(updatedRaw)) || Date.now();
                const parent = str(item.forkedFromId || item.parentThreadId).toLowerCase();
                out.push({
                    sourceId: id,
                    title: (str(item.name) || str(item.preview) || `Codex · ${id}`).replace(/\s+/g, ' ').trim().slice(0, 160),
                    cwd: str(item.cwd),
                    updated,
                    ...(uuidPattern.test(parent) && parent !== id ? { parentSourceId: parent } : {}),
                });
            }
            return out;
        }
        const args = source === 'grok' ? ['--no-auto-update', 'agent', '--no-leader', 'stdio'] : ['acp', '--stdio'];
        const steps = [
            { method: 'initialize', params: { protocolVersion: 1, clientCapabilities: {} } },
            ...(source === 'grok' ? [{ method: 'authenticate', params: { methodId: 'cached_token', _meta: { headless: true } } }] : []),
            { method: 'session/list', params: {} },
        ];
        const res = await rpcExchange(exe, args, steps);
        const initCaps = rec(rec(res.initialize?.result).agentCapabilities);
        const sessionCaps = rec(initCaps.sessionCapabilities ?? initCaps.session_capabilities);
        if (!sessionCaps.list && !Array.isArray(rec(res['session/list']?.result).sessions))
            return null;
        const sessions = arr(rec(res['session/list']?.result).sessions);
        return sessions.flatMap(item => {
            const id = str(item.sessionId).toLowerCase();
            if (!id)
                return [];
            const updated = Date.parse(str(item.updatedAt)) || Date.now();
            return [{
                    sourceId: id,
                    title: (str(item.title) || `${source === 'grok' ? 'Grok' : 'Antigravity'} · ${id}`).replace(/\s+/g, ' ').trim().slice(0, 160),
                    cwd: str(item.cwd),
                    updated,
                }];
        });
    }
    catch {
        return null;
    }
}
export async function loadProtocolTranscript(source, sessionId, cwd) {
    if (importProtocolHooks.override?.loadSession) {
        return importProtocolHooks.override.loadSession(source, sessionId, cwd, AbortSignal.timeout(8000));
    }
    if (source === 'claude')
        return null;
    const exe = await findCli(source);
    if (!exe)
        return null;
    try {
        if (source === 'codex') {
            const res = await rpcExchange(exe, ['app-server', '--listen', 'stdio://'], [
                { method: 'initialize', params: { clientInfo: { name: 'sessivra', title: 'DSH Sessivra', version: '0.3.0' }, capabilities: { experimentalApi: true } } },
                { method: 'initialized', params: {}, notify: true },
                { method: 'thread/read', params: { threadId: sessionId, includeTurns: true } },
            ]);
            const thread = rec(rec(res['thread/read']?.result).thread);
            const turns = arr(thread.turns);
            if (!turns.length)
                return null;
            const messages = [];
            for (const turn of turns) {
                const items = arr(turn.items);
                let assistantText = '';
                let reasoning = '';
                const activities = [];
                for (const item of items) {
                    const kind = str(item.type);
                    if (kind === 'userMessage') {
                        const text = arr(item.content).map(c => str(c.text)).filter(Boolean).join('\n').trim();
                        if (text)
                            messages.push({ role: 'user', text, time: '' });
                    }
                    else if (kind === 'agentMessage') {
                        assistantText += (assistantText ? '\n\n' : '') + str(item.text);
                    }
                    else if (kind === 'reasoning') {
                        const sum = Array.isArray(item.summary) ? item.summary.filter(s => typeof s === 'string').join('\n') : str(item.text);
                        if (sum)
                            reasoning += (reasoning ? '\n' : '') + sum;
                    }
                    else if (kind === 'commandExecution' || kind === 'fileChange' || kind === 'mcpToolCall') {
                        const out = kind === 'commandExecution'
                            ? [str(item.command), str(item.aggregatedOutput)].filter(Boolean).join('\n')
                            : kind === 'fileChange'
                                ? arr(item.changes).map(c => [str(c.path), str(c.diff)].filter(Boolean).join('\n')).join('\n')
                                : [str(item.server), str(item.tool)].filter(Boolean).join(' / ');
                        activities.push({ title: `Codex · ${kind}`, output: out.slice(0, 8000) });
                    }
                }
                if (assistantText.trim() || activities.length) {
                    messages.push({
                        role: 'assistant',
                        text: assistantText.trim() || '（已执行工具操作）',
                        time: '',
                        ...(reasoning ? { reasoning } : {}),
                        ...(activities.length ? { activities } : {}),
                    });
                }
            }
            return messages.length ? messages : null;
        }
        const updates = [];
        const args = source === 'grok' ? ['--no-auto-update', 'agent', '--no-leader', 'stdio'] : ['acp', '--stdio'];
        const targetCwd = cwd && isAbsolute(cwd) ? cwd : homedir();
        const res = await rpcExchange(exe, args, [
            { method: 'initialize', params: { protocolVersion: 1, clientCapabilities: {} } },
            ...(source === 'grok' ? [{ method: 'authenticate', params: { methodId: 'cached_token', _meta: { headless: true } } }] : []),
            { method: 'session/load', params: { sessionId, cwd: targetCwd, mcpServers: [] } },
        ], (method, params) => {
            if (method === 'session/update' && str(params.sessionId) === sessionId)
                updates.push(rec(params.update));
        }, 9000);
        const initCaps = rec(rec(res.initialize?.result).agentCapabilities);
        if (!initCaps.loadSession && !initCaps.load_session)
            return null;
        if (res['session/load']?.error || !updates.length)
            return null;
        return foldAcpUpdates(source === 'grok' ? 'Grok' : 'Antigravity', updates);
    }
    catch {
        return null;
    }
}
export function foldAcpUpdates(label, updates) {
    const messages = [];
    let userBuf = '';
    let assistantBuf = '';
    let reasoningBuf = '';
    let activities = [];
    const flushAssistant = () => {
        if (!assistantBuf.trim() && !activities.length)
            return;
        messages.push({
            role: 'assistant',
            text: assistantBuf.trim() || '（已执行工具操作）',
            time: '',
            ...(reasoningBuf.trim() ? { reasoning: reasoningBuf.trim() } : {}),
            ...(activities.length ? { activities } : {}),
        });
        assistantBuf = '';
        reasoningBuf = '';
        activities = [];
    };
    const flushUser = () => {
        if (!userBuf.trim())
            return;
        messages.push({ role: 'user', text: userBuf.trim(), time: '' });
        userBuf = '';
    };
    for (const update of updates) {
        const kind = str(update.sessionUpdate);
        if (kind === 'user_message_chunk') {
            flushAssistant();
            userBuf += str(rec(update.content).text);
        }
        else if (kind === 'agent_thought_chunk') {
            flushUser();
            reasoningBuf += str(rec(update.content).text);
        }
        else if (kind === 'agent_message_chunk') {
            flushUser();
            assistantBuf += str(rec(update.content).text);
        }
        else if (kind === 'tool_call' || kind === 'tool_call_update') {
            flushUser();
            const title = str(update.title) || '工具调用';
            const content = arr(update.content).map(e => str(rec(e.content).text) || str(e.path)).filter(Boolean).join('\n');
            activities.push({ title: `${label} · ${title}`, output: content.slice(0, 8000) });
        }
    }
    flushUser();
    flushAssistant();
    return messages;
}
async function listMarkdown(dir, maxDepth = 3) {
    if (maxDepth < 0)
        return [];
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    const out = [];
    for (const entry of entries) {
        if (entry.isSymbolicLink())
            continue;
        const full = join(dir, entry.name);
        if (entry.isFile() && /\.md$/i.test(entry.name))
            out.push(full);
        else if (entry.isDirectory())
            out.push(...await listMarkdown(full, maxDepth - 1));
    }
    return out.sort();
}
export async function grokGlobalMemoryPaths(root) {
    return listMarkdown(join(root, 'memory-v2', 'global'), 2);
}
export async function scanGrokFiles(root, query) {
    const warnings = [];
    const sessionsRoot = query.scope === 'directory' && query.target
        ? ((await lstat(join(query.target, 'sessions')).catch(() => null))?.isDirectory() ? join(query.target, 'sessions') : query.target)
        : join(root, 'sessions');
    const oneId = query.scope === 'session' && query.target && uuidPattern.test(query.target) ? query.target.toLowerCase() : undefined;
    const sessionDirs = [];
    if (query.scope === 'session' && query.target && !oneId) {
        const targetStat = await lstat(query.target);
        const dir = targetStat.isDirectory() ? query.target : dirname(query.target);
        sessionDirs.push({ dir, fallbackCwd: '' });
    }
    else {
        const top = await readdir(sessionsRoot, { withFileTypes: true }).catch(() => []);
        for (const encodedDir of top) {
            if (!encodedDir.isDirectory() || encodedDir.isSymbolicLink())
                continue;
            let decoded = '';
            try {
                decoded = decodeURIComponent(encodedDir.name);
            }
            catch {
                decoded = '';
            }
            const parentPath = join(sessionsRoot, encodedDir.name);
            if (uuidPattern.test(encodedDir.name)) {
                sessionDirs.push({ dir: parentPath, fallbackCwd: '' });
                continue;
            }
            const children = await readdir(parentPath, { withFileTypes: true }).catch(() => []);
            for (const child of children) {
                if (!child.isDirectory() || child.isSymbolicLink())
                    continue;
                if (oneId && child.name.toLowerCase() !== oneId)
                    continue;
                sessionDirs.push({ dir: join(parentPath, child.name), fallbackCwd: isAbsolute(decoded) ? decoded : '' });
            }
        }
    }
    const workspaceMemory = query.includeAutomaticMemory !== false
        ? await listMarkdown(join(root, 'memory-v2', 'workspaces'), 3)
        : [];
    const globalMemory = query.includeGlobalMemory ? await grokGlobalMemoryPaths(root) : [];
    const discovered = [];
    let incompatible = 0;
    for (const { dir, fallbackCwd } of sessionDirs) {
        const historyFile = join(dir, 'chat_history.jsonl');
        const summaryFile = join(dir, 'summary.json');
        const histStat = await lstat(historyFile).catch(() => null);
        if (!histStat?.isFile())
            continue;
        let summary = {};
        const sumRaw = await readFile(summaryFile, 'utf8').catch(() => '')
            || await readFile(join(dir, 'metadata.json'), 'utf8').catch(() => '');
        if (sumRaw) {
            try {
                summary = rec(JSON.parse(sumRaw));
            }
            catch {
                incompatible++;
                continue;
            }
        }
        const info = rec(summary.info);
        const id = (str(info.id || summary.session_id) || basename(dir)).toLowerCase();
        if (!uuidPattern.test(id)) {
            incompatible++;
            continue;
        }
        if (oneId && id !== oneId)
            continue;
        if (typeof summary.chat_format_version === 'number' && summary.chat_format_version > 5) {
            incompatible++;
            continue;
        }
        const cwd = str(info.cwd || summary.working_dir) || fallbackCwd;
        if (query.scope === 'project' && query.target && (!cwd || !isAbsolute(cwd) || !within(query.target, cwd)))
            continue;
        const rawTitle = str(summary.generated_title) || str(summary.title) || str(summary.session_summary);
        const updated = Math.max(Date.parse(str(summary.updated_at || summary.last_active_at)) || 0, histStat.mtimeMs);
        const timestamp = str(summary.created_at || summary.updated_at) || new Date(histStat.mtimeMs).toISOString();
        const title = rawTitle ? rawTitle.replace(/\s+/g, ' ').trim().slice(0, 160) : `Grok · ${id}`;
        discovered.push({
            sourceId: id,
            path: historyFile,
            size: histStat.size,
            updated,
            title,
            cwd,
            timestamp,
            memoryPaths: [...new Set([...workspaceMemory, ...globalMemory])],
        });
    }
    if (incompatible && !discovered.length) {
        throw new Error('Grok 会话原档格式不兼容。');
    }
    if (incompatible)
        warnings.push(`${incompatible} 条 Grok 会话记录格式不兼容，已跳过。`);
    return { sessions: discovered, warnings };
}
const knownGrokTypes = new Set([
    'system', 'user', 'assistant', 'reasoning', 'tool_call', 'tool_result', 'function_call', 'function_call_output',
]);
export function parseGrokHistory(rawText) {
    const lines = rawText.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (!lines.length)
        return { messages: [], damaged: 0 };
    const messages = [];
    let damaged = 0;
    let recognized = 0;
    let reasoningBuf = '';
    let activities = [];
    for (const line of lines) {
        let row;
        try {
            row = rec(JSON.parse(line.replace(/^\uFEFF/, '')));
        }
        catch {
            damaged++;
            continue;
        }
        const kind = str(row.type || row.role);
        if (!knownGrokTypes.has(kind))
            continue;
        recognized++;
        if (kind === 'system')
            continue;
        if (kind === 'user') {
            if (row.synthetic_reason)
                continue;
            const content = typeof row.content === 'string' ? row.content
                : Array.isArray(row.content) ? arr(row.content).map(c => str(c.text)).filter(Boolean).join('\n') : '';
            if (content.trim())
                messages.push({ role: 'user', text: content.trim(), time: str(row.timestamp) });
        }
        else if (kind === 'reasoning') {
            const sum = Array.isArray(row.summary)
                ? row.summary.map(s => typeof s === 'string' ? s : str(rec(s).text)).filter(Boolean).join('\n')
                : str(row.summary || row.content);
            if (sum.trim())
                reasoningBuf += (reasoningBuf ? '\n' : '') + sum.trim();
        }
        else if (kind === 'tool_call' || kind === 'function_call') {
            const name = str(row.name || row.tool_name) || '工具';
            const args = typeof row.arguments === 'string' ? row.arguments : JSON.stringify(row.input ?? row.arguments ?? {});
            activities.push({ title: `Grok · ${name}`, output: args === '{}' ? '' : args.slice(0, 6000) });
        }
        else if (kind === 'tool_result' || kind === 'function_call_output') {
            const out = typeof row.output === 'string' ? row.output : str(row.content);
            if (out && activities.length) {
                const last = activities[activities.length - 1];
                last.output = [last.output, out.slice(0, 6000)].filter(Boolean).join('\n');
            }
        }
        else if (kind === 'assistant') {
            const inlineReasoning = str(row.reasoning_content || row.thinking);
            if (inlineReasoning.trim())
                reasoningBuf += (reasoningBuf ? '\n' : '') + inlineReasoning.trim();
            if (Array.isArray(row.tool_calls)) {
                for (const tc of arr(row.tool_calls)) {
                    const fn = rec(tc.function);
                    const name = str(fn.name || tc.name) || '工具';
                    const args = typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments ?? tc.input ?? {});
                    activities.push({ title: `Grok · ${name}`, output: args === '{}' ? '' : args.slice(0, 6000) });
                }
            }
            const content = typeof row.content === 'string' ? row.content
                : Array.isArray(row.content) ? arr(row.content).map(c => str(c.text)).filter(Boolean).join('\n') : '';
            if (content.trim() || activities.length) {
                messages.push({
                    role: 'assistant',
                    text: content.trim() || '（已执行工具操作）',
                    time: str(row.timestamp),
                    ...(reasoningBuf ? { reasoning: reasoningBuf } : {}),
                    ...(activities.length ? { activities } : {}),
                });
                reasoningBuf = '';
                activities = [];
            }
        }
    }
    if (!recognized && lines.length > 0)
        throw new Error('Grok 会话原档格式不兼容。');
    return { messages, damaged };
}
function parseWorkspaceUri(raw) {
    try {
        const parsed = JSON.parse(raw);
        const first = Array.isArray(parsed) && typeof parsed[0] === 'string' ? parsed[0] : '';
        if (first.startsWith('file://'))
            return fileURLToPath(first);
        if (isAbsolute(first))
            return first;
    }
    catch { /* Ignore non-JSON workspace field. */ }
    return '';
}
export async function scanAgySources(root, query, includeDesktop) {
    const warnings = [];
    const oneId = query.scope === 'session' && query.target && uuidPattern.test(query.target) ? query.target.toLowerCase() : undefined;
    const byId = new Map();
    // 1. Single explicit transcript.jsonl or .db file
    if (query.scope === 'session' && query.target && !oneId) {
        const st = await lstat(query.target);
        if (!st.isFile())
            throw new Error('请选择 Antigravity 会话文件或输入完整会话 ID。');
        const guessedId = basename(query.target, '.db').toLowerCase();
        const id = uuidPattern.test(guessedId) ? guessedId
            : basename(dirname(dirname(dirname(query.target)))).toLowerCase();
        if (!uuidPattern.test(id))
            throw new Error('无法从文件名识别 Antigravity 会话 ID。');
        return {
            sessions: [{
                    sourceId: id, path: query.target, size: st.size, updated: st.mtimeMs,
                    title: `Antigravity · ${id}`, cwd: '', timestamp: new Date(st.mtimeMs).toISOString(),
                }],
            warnings,
        };
    }
    // 2. Protocol-first ACP session/list when scanning default catalog
    if (query.scope === 'catalog' && !query.home) {
        const live = await listProtocolSessions('agy');
        for (const row of live ?? []) {
            const id = row.sourceId.toLowerCase();
            if (!uuidPattern.test(id))
                continue;
            const dbCandidate = join(root, 'conversations', `${id}.db`);
            const st = await lstat(dbCandidate).catch(() => null);
            const summaryDb = join(root, 'conversation_summaries.db');
            const fallbackSt = !st ? await lstat(summaryDb).catch(() => null) : null;
            const chosenPath = st?.isFile() ? dbCandidate : fallbackSt?.isFile() ? summaryDb : '';
            const chosenSize = st?.size ?? fallbackSt?.size ?? 0;
            if (!chosenPath)
                continue;
            byId.set(id, {
                sourceId: id,
                path: chosenPath,
                size: chosenSize,
                updated: row.updated,
                title: row.title,
                cwd: row.cwd,
                timestamp: new Date(row.updated).toISOString(),
            });
        }
    }
    // 3. SQLite conversation_summaries.db fallback + Desktop Antigravity merge
    const roots = [
        query.scope === 'directory' && query.target ? query.target : root,
        ...(includeDesktop && !query.home ? [join(homedir(), '.gemini', 'antigravity')] : []),
    ];
    let schemaChecked = false;
    let validDbCount = 0;
    for (const dataRoot of [...new Set(roots)]) {
        const summaryPath = join(dataRoot, 'conversation_summaries.db');
        const sumStat = await lstat(summaryPath).catch(() => null);
        if (!sumStat?.isFile())
            continue;
        schemaChecked = true;
        const { DatabaseSync } = await loadSqlite();
        if (!DatabaseSync)
            continue;
        const db = new DatabaseSync(summaryPath, { readOnly: true });
        try {
            const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='conversation_summaries'").get();
            if (!table)
                continue;
            validDbCount++;
            const rows = db.prepare('SELECT conversation_id, title, preview, last_modified_time, workspace_uris, parent_conversation_id FROM conversation_summaries ORDER BY last_modified_time DESC LIMIT 600').all();
            for (const row of rows) {
                const id = str(row.conversation_id).toLowerCase();
                if (!uuidPattern.test(id))
                    continue;
                if (oneId && id !== oneId)
                    continue;
                const cwd = parseWorkspaceUri(str(row.workspace_uris));
                if (query.scope === 'project' && query.target && (!cwd || !isAbsolute(cwd) || !within(query.target, cwd)))
                    continue;
                const updated = Date.parse(str(row.last_modified_time)) || sumStat.mtimeMs;
                if ((byId.get(id)?.updated ?? -1) >= updated)
                    continue;
                const transcriptPath = join(dataRoot, 'brain', id, '.system_generated', 'logs', 'transcript.jsonl');
                const convDbPath = join(dataRoot, 'conversations', `${id}.db`);
                const tStat = await lstat(transcriptPath).catch(() => null);
                const cStat = !tStat ? await lstat(convDbPath).catch(() => null) : null;
                const filePath = tStat?.isFile() ? transcriptPath : cStat?.isFile() ? convDbPath : summaryPath;
                const fileSize = tStat?.size ?? cStat?.size ?? sumStat.size;
                const label = (str(row.title) || str(row.preview) || `Antigravity · ${id}`).replace(/\s+/g, ' ').trim().slice(0, 160);
                const parent = str(row.parent_conversation_id).toLowerCase();
                byId.set(id, {
                    sourceId: id,
                    path: filePath,
                    size: fileSize,
                    updated,
                    title: label,
                    cwd,
                    timestamp: str(row.last_modified_time) || new Date(updated).toISOString(),
                    ...(uuidPattern.test(parent) && parent !== id ? { parentSourceId: parent } : {}),
                });
            }
        }
        finally {
            db.close();
        }
    }
    if (schemaChecked && validDbCount === 0 && !byId.size) {
        throw new Error('Antigravity 会话存储格式不兼容。');
    }
    return { sessions: [...byId.values()], warnings };
}
export async function readAgyMessages(sessionId, filePath, cwd) {
    // 1. Try protocol session/load first when not pointing directly at a plain transcript.jsonl
    if (!/\.jsonl$/i.test(filePath)) {
        const protocolMessages = await loadProtocolTranscript('agy', sessionId, cwd);
        if (protocolMessages?.length) {
            const serialized = Buffer.from(protocolMessages.map(m => JSON.stringify(m)).join('\n') + '\n', 'utf8');
            return { raw: serialized, messages: protocolMessages, damaged: 0 };
        }
    }
    // 2. Try transcript.jsonl if available
    const possibleTranscripts = /\.jsonl$/i.test(filePath)
        ? [filePath]
        : [
            join(dirname(dirname(filePath)), 'brain', sessionId, '.system_generated', 'logs', 'transcript.jsonl'),
            join(dirname(filePath), 'brain', sessionId, '.system_generated', 'logs', 'transcript.jsonl'),
            join(homedir(), '.gemini', 'antigravity', 'brain', sessionId, '.system_generated', 'logs', 'transcript.jsonl'),
            join(homedir(), '.gemini', 'antigravity-cli', 'brain', sessionId, '.system_generated', 'logs', 'transcript.jsonl'),
        ];
    for (const candidate of possibleTranscripts) {
        const st = await lstat(candidate).catch(() => null);
        if (!st?.isFile())
            continue;
        if (st.size > maxTranscriptBytes)
            throw new Error('Antigravity 原档超过 64 MiB 上限。');
        const raw = await readFile(candidate);
        const parsed = parseAgyTranscriptJsonl(raw.toString('utf8'));
        if (parsed.messages.length)
            return { raw, messages: parsed.messages, damaged: parsed.damaged };
    }
    // 3. Fallback: read user_body / agent_body from conversations_fts in conversation_summaries.db
    const summaryCandidates = [
        /conversation_summaries\.db$/i.test(filePath) ? filePath : join(dirname(dirname(filePath)), 'conversation_summaries.db'),
        join(homedir(), '.gemini', 'antigravity-cli', 'conversation_summaries.db'),
        join(homedir(), '.gemini', 'antigravity', 'conversation_summaries.db'),
    ];
    const { DatabaseSync } = await loadSqlite();
    if (DatabaseSync)
        for (const sumPath of [...new Set(summaryCandidates)]) {
            const st = await lstat(sumPath).catch(() => null);
            if (!st?.isFile())
                continue;
            const db = new DatabaseSync(sumPath, { readOnly: true });
            try {
                const hasFts = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='conversations_fts'").get();
                if (!hasFts)
                    continue;
                const chunks = db.prepare('SELECT chunk_index, user_body, agent_body, last_modified_time FROM conversations_fts WHERE conversation_id = ? AND chunk_index >= 0 ORDER BY chunk_index ASC').all(sessionId);
                const messages = [];
                for (const chunk of chunks) {
                    const u = str(chunk.user_body).trim();
                    const a = str(chunk.agent_body).trim();
                    const time = str(chunk.last_modified_time);
                    if (u)
                        messages.push({ role: 'user', text: u, time });
                    if (a)
                        messages.push({ role: 'assistant', text: a, time });
                }
                if (messages.length) {
                    const raw = Buffer.from(messages.map(m => JSON.stringify(m)).join('\n') + '\n', 'utf8');
                    return { raw, messages, damaged: 0 };
                }
            }
            finally {
                db.close();
            }
        }
    throw new Error('原始文件中没有可续聊的用户或助手正文。');
}
export function parseAgyTranscriptJsonl(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
    const messages = [];
    let damaged = 0;
    let activities = [];
    let reasoning = '';
    for (const line of lines) {
        let row;
        try {
            row = rec(JSON.parse(line.replace(/^\uFEFF/, '')));
        }
        catch {
            damaged++;
            continue;
        }
        const kind = str(row.type || row.role).toUpperCase();
        const content = rec(row.content);
        const time = str(row.created_at || row.timestamp);
        if (kind === 'USER' || kind === 'USER_INPUT') {
            const body = typeof row.text === 'string' ? row.text
                : typeof row.content === 'string' ? row.content
                    : str(content.text || content.user_request || content.query);
            const cleaned = body.replace(/^<USER_REQUEST>\s*|\s*<\/USER_REQUEST>$/gi, '').trim();
            if (cleaned)
                messages.push({ role: 'user', text: cleaned, time });
        }
        else if (kind.includes('THOUGHT') || kind === 'REASONING') {
            const body = typeof row.content === 'string' ? row.content : str(content.thought || content.text);
            if (body.trim())
                reasoning += (reasoning ? '\n' : '') + body.trim();
        }
        else if (kind.includes('TOOL') || kind === 'RUN_COMMAND') {
            const toolName = str(content.tool_name || content.name || row.type) || '工具';
            const out = str(content.output || content.summary || JSON.stringify(content)).slice(0, 6000);
            activities.push({ title: `Antigravity · ${toolName}`, output: out });
        }
        else if (kind === 'ASSISTANT' || kind === 'PLANNER_RESPONSE' || kind === 'AGENT_OUTPUT' || str(row.role) === 'assistant') {
            const body = typeof row.text === 'string' ? row.text
                : typeof row.content === 'string' ? row.content
                    : str(content.response || content.text || content.message);
            if (body.trim()) {
                messages.push({
                    role: 'assistant',
                    text: body.trim(),
                    time,
                    ...(reasoning ? { reasoning } : {}),
                    ...(activities.length ? { activities } : {}),
                });
                reasoning = '';
                activities = [];
            }
        }
    }
    return { messages, damaged };
}
