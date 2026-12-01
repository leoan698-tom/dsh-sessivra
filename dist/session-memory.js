import { randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { defineDomain } from '@deepseek-ai/dsh-storage-domain';
import { z } from 'zod';
import { managedBySuperagent } from './session-ownership.js';
import { persistWithContentionRetry } from './storage-write.js';
import { memoryEntry, memoryRecord } from './session-memory-contract.js';
const legacySpec = defineDomain({
    name: 'dsh_sessivra_session_memory', version: 1, layout: 'per-record',
    tables: { sessions: { valueSchema: memoryRecord } },
});
const librarySpec = defineDomain({
    name: 'dsh_sessivra_memory_library', version: 1, layout: 'per-record',
    tables: {
        sessions: { valueSchema: z.object({ entries: z.array(memoryEntry), removed: z.array(z.string().uuid()), primary: z.string().uuid().optional() }).strict() },
        usage: { valueSchema: z.object({ at: z.number().int().nonnegative() }).strict() },
    },
});
const eligible = (header) => !header.parentSession && !managedBySuperagent(header);
const memorySource = (event) => {
    if (event?.type === 'user/message' && event.data.source.kind === 'sessivra-session-memory')
        return event.data.source;
};
const isNativeReply = (event) => {
    if (event.type !== 'assistant/message')
        return false;
    const { source } = event.data.message;
    return !('provider' in source) || source.provider !== 'sessivra-cli';
};
function history(events, turns) {
    const requested = new Set(turns);
    const snapshots = {};
    const used = new Map();
    const visible = new Map();
    for (const event of events) {
        const op = event.surfaceOp;
        if (op && typeof op === 'object') {
            for (const seq of visible.keys())
                if (op.startSeq <= seq && seq <= op.endSeq)
                    visible.delete(seq);
        }
        const memory = memorySource(event)?.memory;
        if (op && memory)
            visible.set(Number(event.seq), memory);
        if (isNativeReply(event)) {
            if (requested.has(event.data.turn) && event.data.message.content.some(block => block.type === 'text' && block.text.trim())) {
                if (visible.size)
                    snapshots[event.data.turn] = [...visible.values()];
                else
                    delete snapshots[event.data.turn];
            }
            for (const item of visible.values())
                used.set(item.id, event.time);
        }
    }
    return { snapshots, used };
}
export async function installSessionMemory(ctx) {
    const legacy = await ctx.storageDomain.open(legacySpec);
    const domain = await ctx.storageDomain.open(librarySpec).catch(async (error) => { await legacy.close(); throw error; });
    const old = legacy.table('sessions');
    const table = domain.table('sessions');
    const usage = domain.table('usage');
    const bucket = (id) => {
        const current = table.get(id);
        if (current)
            return current;
        const previous = old.get(id);
        const entries = previous ? [{ ...previous, enabled: true, source: 'legacy' }] : [];
        return { entries, removed: [], primary: previous?.id };
    };
    const originIds = () => new Set([...old.keys(), ...table.keys()]);
    const workspaces = () => ctx.get('workspaceRegistry')?.list() ?? [];
    const workspaceFor = (id, projects = workspaces()) => {
        const matches = projects.filter(project => project.sessionIds.some(sessionId => sessionId === id));
        return matches.length === 1 ? matches[0] : undefined;
    };
    const scopeOf = (owner, entry) => entry.scope ?? { kind: 'session', sessionId: owner };
    const identity = (scope) => scope.kind === 'project' ? `project:${scope.workspaceId}` : `session:${scope.sessionId}`;
    const scopedEntries = (scopes) => [...originIds()].flatMap(owner => bucket(owner).entries.filter(entry => scopes.has(identity(scopeOf(owner, entry)))).map(entry => ({ owner, entry })));
    const applicable = (id) => {
        const scopes = new Set([`session:${id}`]);
        const project = workspaceFor(id);
        if (project)
            scopes.add(`project:${project.id}`);
        return scopedEntries(scopes);
    };
    const checkLimit = (scope, except) => {
        if (scopedEntries(new Set([identity(scope)])).filter(({ entry }) => entry.enabled && entry.id !== except).length >= 12) {
            throw new Error('MEMORY_ACTIVE_LIMIT');
        }
    };
    let writes = Promise.resolve();
    function enqueue(work) {
        const saved = writes.then(work);
        writes = saved.catch(() => { });
        return saved;
    }
    ctx.effect(() => async () => { await writes; await domain.close(); await legacy.close(); });
    const pinned = new WeakMap();
    ctx.on('agent/pre-step', async ({ agent, turn, signal }, next) => {
        const decision = await next();
        const session = agent.session;
        if (decision.kind === 'reject' || !decision.messages.length)
            return decision;
        let active = pinned.get(session);
        if (active?.turn !== turn) {
            const entries = eligible(session.header) ? applicable(session.id).map(row => row.entry).filter(entry => entry.enabled) : [];
            active = { turn, entries };
            pinned.set(session, active);
        }
        const prior = session.surface.nodes.flatMap(seq => {
            const event = session.eventAt(seq);
            const memory = memorySource(event)?.memory;
            return memory ? [{ seq, memory, appended: event?.surfaceOp === 'append' }] : [];
        });
        const expected = new Map(active.entries.map(entry => [entry.id, entry.revision]));
        const kept = new Set();
        // Clear retired snapshots from the request while keeping the durable events for old reply cards.
        signal.throwIfAborted();
        for (const { seq, memory, appended } of prior) {
            if (appended && expected.get(memory.id) === memory.revision && !kept.has(memory.id)) {
                kept.add(memory.id);
                continue;
            }
            session.append('user/message', createUserMessage({
                source: { kind: 'sessivra-session-memory-cleared', form: 'notice' },
                content: [{ type: 'text', text: 'An older session memory entry no longer applies.' }],
            }), { surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq }, sourceEventSeqs: [seq] });
        }
        const additions = active.entries.filter(entry => !kept.has(entry.id));
        if (!additions.length)
            return decision;
        const messages = additions.map(({ id, revision, text, updatedAt }) => createUserMessage({
            source: { kind: 'sessivra-session-memory', form: 'snapshot', memory: { id, revision, text, updatedAt } },
            content: [{ type: 'text', text: 'Current user-confirmed memory for this conversation. Use these values for any facts they update, including facts mentioned in earlier replies. The current user request and tool permissions still apply.\n' + text }],
        }));
        return { ...decision, messages: [...messages, ...decision.messages] };
    });
    ctx.on('session/event', (session, event) => {
        if (!isNativeReply(event) || !eligible(session.header))
            return;
        const ids = new Set(session.surface.nodes.flatMap(seq => {
            const item = memorySource(session.eventAt(seq))?.memory;
            return item ? [item.id] : [];
        }));
        if (!ids.size)
            return;
        void enqueue(async () => {
            for (const id of ids) {
                if ((usage.get(id)?.at ?? 0) < event.time) {
                    await persistWithContentionRetry(() => usage.put(id, { at: event.time }));
                }
            }
        }).catch(error => ctx.logger.warn('Could not update memory usage', error));
    });
    const sessionView = async (id, includeEvents) => {
        const live = ctx.agents.get(id)?.session;
        if (live)
            return { header: live.header, events: includeEvents ? live.snapshotEvents() : [] };
        const observation = await ctx.get('sessionQuery')?.observeSession(id, { projectionMode: 'none' });
        if (!observation)
            throw new Error('SESSION_UNAVAILABLE');
        try {
            return { header: observation.header, events: includeEvents ? observation.events : [] };
        }
        finally {
            observation[Symbol.dispose]();
        }
    };
    const checkedView = async (id, includeEvents) => {
        const found = await sessionView(id, includeEvents);
        if (found.header.id !== id || !eligible(found.header))
            throw new Error('SESSION_MEMORY_UNAVAILABLE');
        return found;
    };
    const checkExisting = async (id) => {
        // Keep orphaned entries manageable by the owner when the original session is gone.
        const found = ctx.agents.get(id)?.session.header
            ?? (await ctx.get('sessionPersistence')?.stat(id))?.header;
        if (found && (found.id !== id || !eligible(found)))
            throw new Error('SESSION_MEMORY_UNAVAILABLE');
    };
    const persist = (id, value) => persistWithContentionRetry(() => table.put(id, value));
    const publicRecord = ({ id, revision, text, updatedAt }) => ({ id, revision, text, updatedAt });
    async function checkedScope(owner, before, requested) {
        if (!requested || identity(before) === identity(requested))
            return before;
        if (requested.kind === 'project') {
            if (before.kind !== 'session' || workspaceFor(before.sessionId)?.id !== requested.workspaceId)
                throw new Error('MEMORY_SCOPE_UNAVAILABLE');
            await checkedView(before.sessionId, false);
            if (workspaceFor(before.sessionId)?.id !== requested.workspaceId)
                throw new Error('MEMORY_SCOPE_UNAVAILABLE');
        }
        else {
            await checkedView(requested.sessionId, false);
            const workspaceId = before.kind === 'project' ? before.workspaceId : workspaceFor(before.sessionId)?.id;
            const canReturnToOrigin = requested.sessionId === owner && (!workspaceId || !workspaces().some(project => project.id === workspaceId));
            if (!canReturnToOrigin && (!workspaceId || workspaceFor(requested.sessionId)?.id !== workspaceId)) {
                throw new Error('MEMORY_SCOPE_UNAVAILABLE');
            }
        }
        return requested;
    }
    function save(id, input, useFirst = false) {
        return enqueue(async () => {
            const record = bucket(id);
            const entryId = useFirst ? record.primary : input.id;
            const current = record.entries.find(entry => entry.id === entryId);
            if ((current?.revision ?? 0) !== input.revision || (entryId && !current))
                throw new Error('MEMORY_VERSION_CONFLICT');
            if (current)
                await checkExisting(id);
            const before = current ? scopeOf(id, current) : { kind: 'session', sessionId: id };
            const scope = await checkedScope(id, before, input.scope);
            const changedScope = identity(before) !== identity(scope);
            if (current?.text === input.text && !changedScope)
                return current;
            if (current) {
                if (current.enabled && changedScope)
                    checkLimit(scope, current.id);
                const updated = { ...current, text: input.text, revision: current.revision + 1, updatedAt: Date.now(), ...(changedScope ? { scope } : {}) };
                await persist(id, { ...record, entries: record.entries.map(entry => entry.id === updated.id ? updated : entry) });
                return updated;
            }
            const { events } = await checkedView(id, input.turn !== undefined);
            const event = events.findLast(event => event.type === 'assistant/message' && event.data.turn === input.turn);
            if (input.turn !== undefined && event?.type !== 'assistant/message')
                throw new Error('MEMORY_ORIGIN_UNAVAILABLE');
            checkLimit(scope);
            const created = { id: randomUUID(), revision: 1, text: input.text, updatedAt: Date.now(), enabled: true, source: event ? 'reply' : 'library',
                ...(changedScope ? { scope } : {}),
                ...(event?.type === 'assistant/message' ? { origin: { seq: Number(event.seq), messageId: event.data.message.id, turn: event.data.turn } } : {}) };
            await persist(id, { ...record, primary: record.primary ?? created.id, entries: [...record.entries, created] });
            return created;
        });
    }
    return {
        projectFor: (id) => workspaceFor(id)?.id,
        activeFor: (id, includeDisabled = false) => {
            const live = ctx.agents.get(id)?.session.header;
            if (live && !eligible(live))
                return [];
            const entries = applicable(id).map(row => row.entry);
            return includeDisabled ? entries : entries.filter(entry => entry.enabled);
        },
        async read(id, turns) {
            const { events } = await checkedView(id, turns.length > 0);
            const record = bucket(id);
            const { snapshots } = history(events, turns);
            const first = record.entries.find(entry => entry.id === record.primary);
            const applicableRecords = applicable(id);
            return { current: first ? publicRecord(first) : null, records: applicableRecords.map(row => row.entry),
                owners: Object.fromEntries(applicableRecords.map(row => [row.entry.id, row.owner])), snapshots,
                turns: Object.fromEntries(Object.entries(snapshots).flatMap(([turn, values]) => {
                    const value = values.find(item => item.id === record.primary);
                    return value ? [[turn, value]] : [];
                })) };
        },
        async save(id, input) {
            return publicRecord(await save(id, input, true));
        },
        saveEntry: save,
        change(id, input) {
            return enqueue(async () => {
                const record = bucket(id);
                const current = record.entries.find(entry => entry.id === input.id);
                if (!current || current.revision !== input.revision)
                    throw new Error('MEMORY_VERSION_CONFLICT');
                await checkExisting(id);
                if (input.action === 'delete') {
                    await persist(id, { ...record, entries: record.entries.filter(entry => entry.id !== current.id), removed: [...record.removed, current.id] });
                    return null;
                }
                const enabled = input.action === 'restore';
                if (enabled === current.enabled)
                    return current;
                if (enabled)
                    checkLimit(scopeOf(id, current), current.id);
                const updated = { ...current, enabled, revision: current.revision + 1, updatedAt: Date.now() };
                await persist(id, { ...record, entries: record.entries.map(entry => entry.id === updated.id ? updated : entry) });
                return updated;
            });
        },
        async list() {
            await writes;
            const result = [];
            const projects = workspaces();
            const views = new Map();
            const describe = (id) => {
                let view = views.get(id);
                if (!view) {
                    view = sessionView(id, true).catch(() => undefined);
                    views.set(id, view);
                }
                return view;
            };
            const title = (id, view) => {
                const event = view?.events.findLast(item => item.type === 'session/title');
                return event?.type === 'session/title' ? event.data.title || id : id;
            };
            for (const id of originIds()) {
                const record = bucket(id);
                if (!record.entries.length)
                    continue;
                const session = await describe(id);
                if (session && !eligible(session.header))
                    continue;
                const sessionTitle = title(id, session);
                const { used } = history(session?.events ?? [], []);
                for (const entry of record.entries) {
                    const scope = scopeOf(id, entry);
                    const target = scope.kind === 'session' ? await describe(scope.sessionId) : undefined;
                    const matched = scope.kind === 'project' ? projects.find(item => item.id === scope.workspaceId) : workspaceFor(scope.sessionId, projects);
                    const shareProject = matched ? { id: matched.id, label: matched.title } : null;
                    const cwd = target?.header.cwd;
                    const project = shareProject ?? (scope.kind === 'project' ? { id: scope.workspaceId, label: '项目已移除' }
                        : cwd ? { id: cwd, label: basename(cwd) || cwd } : null);
                    result.push({ ...entry, scope, sessionId: id, sessionTitle, project, shareProject,
                        scopeSessionTitle: scope.kind === 'session' ? title(scope.sessionId, target) : null,
                        lastUsedAt: Math.max(used.get(entry.id) ?? 0, usage.get(entry.id)?.at ?? 0) || null });
                }
            }
            return result.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
        },
    };
}
