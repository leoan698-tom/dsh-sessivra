import { createHash, randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { defineDomain } from '@deepseek-ai/dsh-storage-domain';
import { z } from 'zod';
import { managedBySuperagent } from './session-ownership.js';
import { persistWithContentionRetry } from './storage-write.js';
import { deriveMemoryTitle, validateMemoryContent } from './memory-guard.js';
import { MEMORY_ACTIVE_LIMIT, MEMORY_INLINE_BUDGET_CHARS, MEMORY_INLINE_ENTRY_MAX_CHARS, MEMORY_INLINE_MAX_COUNT, memoryEntry, memoryMaxLength, memoryProposal, memoryRecord, } from './session-memory-contract.js';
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
const proposalsSpec = defineDomain({
    name: 'dsh_sessivra_memory_proposals', version: 1, tables: {},
    global: { schema: z.object({ proposals: z.array(memoryProposal) }).strict(), initial: { proposals: [] } },
});
const MAX_STORED_PROPOSALS = 128;
const canonical = (value) => value.normalize('NFKC').trim().toLocaleLowerCase('en-US').replace(/\s+/g, ' ');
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
const sameArray = (left, right) => {
    const a = left ?? [];
    const b = right ?? [];
    return a.length === b.length && a.every((item, index) => item === b[index]);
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
    const proposalsDomain = await ctx.storageDomain.open(proposalsSpec).catch(async (error) => {
        await domain.close();
        await legacy.close();
        throw error;
    });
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
        if (scopedEntries(new Set([identity(scope)])).filter(({ entry }) => entry.enabled && entry.id !== except).length >= MEMORY_ACTIVE_LIMIT) {
            throw new Error('MEMORY_ACTIVE_LIMIT');
        }
    };
    let writes = Promise.resolve();
    function enqueue(work) {
        const saved = writes.then(work);
        writes = saved.catch(() => { });
        return saved;
    }
    ctx.effect(() => async () => {
        await writes;
        await proposalsDomain.close();
        await domain.close();
        await legacy.close();
    });
    const pinned = new WeakMap();
    const displayPlan = (entries) => {
        const fresh = entries.filter(entry => !entry.stale);
        const planned = new Map();
        let inlineCount = 0;
        let inlineChars = 0;
        for (const entry of fresh) {
            const canInline = !entry.scopePaths?.length
                && entry.text.length <= MEMORY_INLINE_ENTRY_MAX_CHARS
                && inlineCount < MEMORY_INLINE_MAX_COUNT
                && inlineChars + entry.text.length <= MEMORY_INLINE_BUDGET_CHARS;
            if (canInline) {
                planned.set(entry.id, 'inline');
                inlineCount += 1;
                inlineChars += entry.text.length;
            }
            else {
                planned.set(entry.id, 'index');
            }
        }
        return { fresh, planned };
    };
    ctx.inject(['systemPrompt'], c => {
        c.effect(() => c.systemPrompt.context({
            name: 'sessivra-memory-stale',
            order: 132,
            required: false,
            interpolate: false,
            text: ({ agent }) => {
                if (!agent || !eligible(agent.session.header))
                    return '';
                const staleEntries = applicable(agent.id).map(row => row.entry).filter(entry => entry.enabled && entry.stale);
                if (!staleEntries.length)
                    return '';
                const lines = staleEntries.slice(0, 12).map(entry => `- [${entry.id}] ${deriveMemoryTitle(entry)}: ${entry.stale.reason}`);
                return [
                    'Sessivra memory entries flagged as STALE (do NOT treat these as current facts without confirming with the user or reading session_memory_read):',
                    ...lines,
                ].join('\n');
            },
        }));
    });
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
        const { fresh, planned } = displayPlan(active.entries);
        const prior = session.surface.nodes.flatMap(seq => {
            const event = session.eventAt(seq);
            const src = memorySource(event);
            return src ? [{ seq, memory: src.memory, display: src.display ?? 'inline', appended: event?.surfaceOp === 'append' }] : [];
        });
        const expected = new Map(fresh.map(entry => [entry.id, { revision: entry.revision, display: planned.get(entry.id) ?? 'inline' }]));
        const kept = new Set();
        // Clear retired snapshots from the request while keeping the durable events for old reply cards.
        signal.throwIfAborted();
        for (const { seq, memory, display, appended } of prior) {
            const target = expected.get(memory.id);
            if (appended && target && target.revision === memory.revision && target.display === display && !kept.has(memory.id)) {
                kept.add(memory.id);
                continue;
            }
            session.append('user/message', createUserMessage({
                source: { kind: 'sessivra-session-memory-cleared', form: 'notice' },
                content: [{ type: 'text', text: 'An older session memory entry no longer applies.' }],
            }), { surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq }, sourceEventSeqs: [seq] });
        }
        const additions = fresh.filter(entry => !kept.has(entry.id));
        if (!additions.length)
            return decision;
        const messages = additions.map(entry => {
            const { id, revision, text, updatedAt } = entry;
            const mode = planned.get(id) ?? 'inline';
            if (mode === 'index') {
                const title = deriveMemoryTitle(entry);
                const kindLabel = entry.kind ?? 'memory';
                const pathsInfo = entry.scopePaths?.length ? ` | paths: ${entry.scopePaths.join(', ')}` : '';
                return createUserMessage({
                    source: { kind: 'sessivra-session-memory', form: 'snapshot', memory: { id, revision, text, updatedAt }, display: 'index' },
                    content: [{
                            type: 'text',
                            text: `Active user-confirmed memory index entry [id=${id} | ${kindLabel}${pathsInfo}]: ${title} (+ full details: call tool session_memory_read with {"id":"${id}"} when relevant. Current user request and tool permissions still apply.)`,
                        }],
                });
            }
            const kindPrefix = entry.kind ? `[${entry.kind}] ` : '';
            return createUserMessage({
                source: { kind: 'sessivra-session-memory', form: 'snapshot', memory: { id, revision, text, updatedAt }, display: 'inline' },
                content: [{ type: 'text', text: 'Current user-confirmed memory for this conversation. Use these values for any facts they update, including facts mentioned in earlier replies. The current user request and tool permissions still apply.\n' + kindPrefix + text }],
            });
        });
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
    const persistProposals = (proposals) => persistWithContentionRetry(() => proposalsDomain.global.set({ proposals }));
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
            const validated = validateMemoryContent({
                text: input.text,
                title: input.title || undefined,
                scopePaths: input.scopePaths,
            });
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
            if (current) {
                const nextKind = input.kind ?? current.kind;
                const nextTitle = input.title === '' ? undefined : (validated.title ?? current.title);
                const nextPaths = input.scopePaths === undefined ? current.scopePaths : (validated.scopePaths?.length ? validated.scopePaths : undefined);
                const sameKind = nextKind === current.kind;
                const sameTitle = nextTitle === current.title;
                const samePaths = sameArray(nextPaths, current.scopePaths);
                if (current.text === validated.text && !changedScope && sameKind && sameTitle && samePaths && (!input.clearStale || !current.stale)) {
                    return current;
                }
                if (current.enabled && changedScope)
                    checkLimit(scope, current.id);
                const { stale: _oldStale, kind: _oldKind, title: _oldTitle, scopePaths: _oldPaths, ...restCurrent } = current;
                void _oldStale;
                void _oldKind;
                void _oldTitle;
                void _oldPaths;
                const updated = {
                    ...restCurrent,
                    text: validated.text,
                    revision: current.revision + 1,
                    updatedAt: Date.now(),
                    ...(changedScope ? { scope } : current.scope ? { scope: current.scope } : {}),
                    ...(nextKind ? { kind: nextKind } : {}),
                    ...(nextTitle ? { title: nextTitle } : {}),
                    ...(nextPaths ? { scopePaths: nextPaths } : {}),
                };
                await persist(id, { ...record, entries: record.entries.map(entry => entry.id === updated.id ? updated : entry) });
                return updated;
            }
            const { events } = await checkedView(id, input.turn !== undefined);
            const event = events.findLast(item => item.type === 'assistant/message' && item.data.turn === input.turn);
            if (input.turn !== undefined && event?.type !== 'assistant/message')
                throw new Error('MEMORY_ORIGIN_UNAVAILABLE');
            checkLimit(scope);
            const created = {
                id: randomUUID(),
                revision: 1,
                text: validated.text,
                updatedAt: Date.now(),
                enabled: true,
                source: event ? 'reply' : 'library',
                ...(changedScope ? { scope } : {}),
                ...(event?.type === 'assistant/message' ? { origin: { seq: Number(event.seq), messageId: event.data.message.id, turn: event.data.turn } } : {}),
                ...(input.kind ? { kind: input.kind } : {}),
                ...(validated.title ? { title: validated.title } : {}),
                ...(validated.scopePaths?.length ? { scopePaths: validated.scopePaths } : {}),
            };
            await persist(id, { ...record, primary: record.primary ?? created.id, entries: [...record.entries, created] });
            return created;
        });
    }
    async function resolveEligibleTargetSession(callerSessionId) {
        const view = await sessionView(callerSessionId, false);
        if (managedBySuperagent(view.header))
            throw new Error('SESSION_MEMORY_UNAVAILABLE');
        const targetId = view.header.parentSession || callerSessionId;
        await checkedView(targetId, false);
        return targetId;
    }
    async function propose(callerSessionId, input) {
        const validated = validateMemoryContent({
            text: input.text,
            title: input.title || undefined,
            scopePaths: input.scopePaths,
        });
        const targetId = await resolveEligibleTargetSession(callerSessionId);
        const title = deriveMemoryTitle({ title: validated.title, text: validated.text }, 120);
        const fingerprint = createHash('sha256')
            .update(JSON.stringify([
            targetId,
            input.kind,
            canonical(title),
            canonical(validated.text),
            input.decisionAnchor?.questionId ?? '',
            input.decisionAnchor?.version ?? 0,
        ]))
            .digest('hex');
        return enqueue(async () => {
            const now = Date.now();
            let proposals = [...proposalsDomain.global.get().proposals];
            const existing = proposals.find(item => item.fingerprint === fingerprint);
            if (existing) {
                if (existing.status === 'dismissed')
                    return { status: 'dismissed_previously', proposal: existing };
                return { status: 'duplicate', proposal: existing };
            }
            if (input.proposedBy === 'agent') {
                const recentCount = proposals.filter(item => item.sessionId === targetId
                    && item.proposedBy === 'agent'
                    && ((input.turn !== undefined && item.turn === input.turn) || now - item.createdAt < 45_000)).length;
                if (recentCount >= 2)
                    throw new Error('MEMORY_PROPOSAL_RATE_LIMITED');
            }
            if (input.decisionAnchor) {
                const anchor = input.decisionAnchor;
                proposals = proposals.map(item => item.status === 'pending' && item.decisionAnchor?.questionId === anchor.questionId && item.decisionAnchor.version < anchor.version
                    ? { ...item, status: 'dismissed', decidedAt: now }
                    : item);
            }
            const project = workspaceFor(targetId);
            const suggestedScope = input.suggestedScope === 'project' && project ? 'project' : 'session';
            const created = {
                id: randomUUID(),
                sessionId: targetId,
                ...(project ? { workspaceId: project.id } : {}),
                suggestedScope,
                kind: input.kind,
                title,
                text: validated.text,
                ...(validated.scopePaths?.length ? { scopePaths: validated.scopePaths } : {}),
                ...(input.rationale?.trim() ? { rationale: input.rationale.trim().slice(0, 400) } : {}),
                proposedBy: input.proposedBy,
                ...(input.turn !== undefined ? { turn: input.turn } : {}),
                ...(input.decisionAnchor ? { decisionAnchor: input.decisionAnchor } : {}),
                fingerprint,
                status: 'pending',
                createdAt: now,
            };
            proposals.push(created);
            while (proposals.length > MAX_STORED_PROPOSALS) {
                const oldDecidedIdx = proposals.findIndex(item => item.status !== 'pending');
                if (oldDecidedIdx !== -1)
                    proposals.splice(oldDecidedIdx, 1);
                else
                    proposals.shift();
            }
            await persistProposals(proposals);
            return { status: 'created', proposal: created };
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
        async readForAgent(callerSessionId, entryId) {
            const view = await sessionView(callerSessionId, false);
            if (managedBySuperagent(view.header))
                throw new Error('SESSION_MEMORY_UNAVAILABLE');
            const match = applicable(callerSessionId).map(row => row.entry).find(entry => entry.id === entryId);
            if (!match)
                throw new Error('MEMORY_NOT_FOUND');
            if (match.enabled) {
                const now = Date.now();
                void enqueue(async () => {
                    if ((usage.get(match.id)?.at ?? 0) < now) {
                        await persistWithContentionRetry(() => usage.put(match.id, { at: now }));
                    }
                }).catch(error => ctx.logger.warn('Could not update memory usage', error));
            }
            return match;
        },
        propose,
        async read(id, turns) {
            const { events } = await checkedView(id, turns.length > 0);
            const record = bucket(id);
            const { snapshots } = history(events, turns);
            const first = record.entries.find(entry => entry.id === record.primary);
            const applicableRecords = applicable(id);
            const proposals = proposalsDomain.global.get().proposals.filter(item => item.sessionId === id && item.status === 'pending');
            return {
                current: first ? publicRecord(first) : null,
                records: applicableRecords.map(row => row.entry),
                owners: Object.fromEntries(applicableRecords.map(row => [row.entry.id, row.owner])),
                snapshots,
                turns: Object.fromEntries(Object.entries(snapshots).flatMap(([turn, values]) => {
                    const value = values.find(item => item.id === record.primary);
                    return value ? [[turn, value]] : [];
                })),
                ...(proposals.length ? { proposals } : {}),
            };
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
                if (input.action === 'mark_fresh') {
                    if (!current.stale)
                        return current;
                    const { stale: _stale, ...rest } = current;
                    void _stale;
                    const updated = { ...rest, revision: current.revision + 1, updatedAt: Date.now() };
                    await persist(id, { ...record, entries: record.entries.map(entry => entry.id === updated.id ? updated : entry) });
                    return updated;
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
                    result.push({
                        ...entry,
                        scope,
                        sessionId: id,
                        sessionTitle,
                        project,
                        shareProject,
                        scopeSessionTitle: scope.kind === 'session' ? title(scope.sessionId, target) : null,
                        lastUsedAt: Math.max(used.get(entry.id) ?? 0, usage.get(entry.id)?.at ?? 0) || null,
                    });
                }
            }
            return result.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
        },
        async listProposals() {
            await writes;
            const projects = workspaces();
            const pending = proposalsDomain.global.get().proposals.filter(item => item.status === 'pending');
            const views = new Map();
            const describe = (id) => {
                let view = views.get(id);
                if (!view) {
                    view = sessionView(id, true).catch(() => undefined);
                    views.set(id, view);
                }
                return view;
            };
            const result = [];
            for (const item of pending) {
                const session = await describe(item.sessionId);
                if (session && !eligible(session.header))
                    continue;
                const titleEvent = session?.events.findLast(ev => ev.type === 'session/title');
                const sessionTitle = titleEvent?.type === 'session/title' ? titleEvent.data.title || item.sessionId : item.sessionId;
                const matched = workspaceFor(item.sessionId, projects);
                const shareProject = matched ? { id: matched.id, label: matched.title } : null;
                const cwd = session?.header.cwd;
                const project = shareProject ?? (cwd ? { id: cwd, label: basename(cwd) || cwd } : null);
                result.push({ ...item, sessionTitle, project, shareProject });
            }
            return result.sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
        },
        decideProposal(input) {
            return enqueue(async () => {
                const proposals = [...proposalsDomain.global.get().proposals];
                const index = proposals.findIndex(item => item.id === input.proposalId);
                const current = index >= 0 ? proposals[index] : undefined;
                if (!current || current.status !== 'pending')
                    throw new Error('MEMORY_PROPOSAL_NOT_FOUND');
                const now = Date.now();
                if (input.action === 'dismiss') {
                    const updated = { ...current, status: 'dismissed', decidedAt: now };
                    proposals[index] = updated;
                    await persistProposals(proposals);
                    return { proposal: updated, entry: null };
                }
                const validated = validateMemoryContent({
                    text: input.text ?? current.text,
                    title: input.title === '' ? undefined : (input.title ?? current.title),
                    scopePaths: input.scopePaths ?? current.scopePaths,
                });
                const requestedScope = input.scope
                    ?? (current.suggestedScope === 'project' && current.workspaceId
                        ? { kind: 'project', workspaceId: current.workspaceId }
                        : { kind: 'session', sessionId: current.sessionId });
                const before = { kind: 'session', sessionId: current.sessionId };
                const scope = await checkedScope(current.sessionId, before, requestedScope);
                await checkExisting(current.sessionId);
                checkLimit(scope);
                const record = bucket(current.sessionId);
                const created = {
                    id: randomUUID(),
                    revision: 1,
                    text: validated.text,
                    updatedAt: now,
                    enabled: true,
                    source: 'proposal',
                    ...(identity(scope) !== identity(before) ? { scope } : {}),
                    kind: input.kind ?? current.kind,
                    title: validated.title ?? current.title,
                    ...(validated.scopePaths?.length ? { scopePaths: validated.scopePaths } : {}),
                    ...(current.decisionAnchor ? { decisionAnchor: current.decisionAnchor } : {}),
                };
                await persist(current.sessionId, {
                    ...record,
                    primary: record.primary ?? created.id,
                    entries: [...record.entries, created],
                });
                const accepted = {
                    ...current,
                    status: 'accepted',
                    decidedAt: now,
                    acceptedEntryId: created.id,
                };
                proposals[index] = accepted;
                await persistProposals(proposals);
                return { proposal: accepted, entry: created };
            });
        },
        async onTaskDecision(info) {
            const mergedSet = new Set([info.questionId, ...info.mergedQuestionIds]);
            const canonicalTopic = canonical(info.topic);
            await enqueue(async () => {
                const now = Date.now();
                for (const ownerId of originIds()) {
                    const record = bucket(ownerId);
                    let dirty = false;
                    const nextEntries = record.entries.map(entry => {
                        const anchor = entry.decisionAnchor;
                        if (!anchor)
                            return entry;
                        const matchesQuestion = mergedSet.has(anchor.questionId)
                            || (anchor.scopeId === info.scopeId && canonical(anchor.topic) === canonicalTopic);
                        if (!matchesQuestion || anchor.version >= info.version)
                            return entry;
                        dirty = true;
                        return {
                            ...entry,
                            revision: entry.revision + 1,
                            updatedAt: now,
                            stale: {
                                reason: `关联业务裁决「${info.topic.slice(0, 80)}」已更新至 v${info.version}（最新：${info.answer.slice(0, 80)}）`,
                                at: now,
                                supersededByVersion: info.version,
                            },
                        };
                    });
                    if (dirty) {
                        await persist(ownerId, { ...record, entries: nextEntries });
                    }
                }
            });
            await propose(info.coordinatorId, {
                kind: 'decision',
                title: info.topic.slice(0, 120),
                text: `【${info.topic}】（适用条件：${info.context}）\n裁决：${info.answer}`.slice(0, memoryMaxLength),
                suggestedScope: 'session',
                rationale: `受管任务业务裁决（${info.authority === 'user' ? '用户决定' : '协调者决定'} · v${info.version}）`,
                proposedBy: 'task-decision',
                decisionAnchor: {
                    scopeId: info.scopeId,
                    questionId: info.questionId,
                    topic: info.topic,
                    version: info.version,
                    ...(info.taskId ? { taskId: info.taskId } : {}),
                },
            }).catch(() => { });
        },
    };
}
