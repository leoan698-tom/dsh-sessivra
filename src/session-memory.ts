import { randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import type { Session, SessionEvent, SessionHeader, SessionId } from '@deepseek-ai/dsh-session';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { defineDomain } from '@deepseek-ai/dsh-storage-domain';
import { z } from 'zod';
import { managedBySuperagent } from './session-ownership.js';
import { persistWithContentionRetry } from './storage-write.js';
import { memoryEntry, memoryRecord, type MemoryEdit, type MemoryEntry, type MemoryEntryEdit, type MemoryRecord,
  type MemoryLibraryEntry, type MemoryStateChange, type MemoryView } from './session-memory-contract.js';

const legacySpec = defineDomain({
  name: 'dsh_sessivra_session_memory', version: 1, layout: 'per-record',
  tables: { sessions: { valueSchema: memoryRecord } },
});
const librarySpec = defineDomain({
  name: 'dsh_sessivra_memory_library', version: 1, layout: 'per-record',
  tables: { sessions: { valueSchema: z.object({ entries: z.array(memoryEntry), removed: z.array(z.string().uuid()), primary: z.string().uuid().optional() }).strict() } },
});

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'sessivra-session-memory': { kind: 'sessivra-session-memory'; form: 'snapshot'; memory: MemoryRecord };
    'sessivra-session-memory-cleared': { kind: 'sessivra-session-memory-cleared'; form: 'notice' };
  }
}

const eligible = (header: SessionHeader) => !header.parentSession && !managedBySuperagent(header);
const memorySource = (event?: SessionEvent) => {
  if (event?.type === 'user/message' && event.data.source.kind === 'sessivra-session-memory') return event.data.source;
};

function history(events: readonly SessionEvent[], ids: Set<string>, turns: number[]) {
  const requested = new Set(turns);
  const snapshots: MemoryView['snapshots'] = {};
  const used = new Map<string, number>();
  const visible = new Map<number, MemoryRecord>();
  for (const event of events) {
    const op = event.surfaceOp;
    if (op && typeof op === 'object') {
      for (const seq of visible.keys()) if (op.startSeq <= seq && seq <= op.endSeq) visible.delete(seq);
    }
    const memory = memorySource(event)?.memory;
    if (op && memory && ids.has(memory.id)) visible.set(Number(event.seq), memory);
    if (event.type === 'assistant/message') {
      if (requested.has(event.data.turn) && event.data.message.content.some(block => block.type === 'text' && block.text.trim())) {
        if (visible.size) snapshots[event.data.turn] = [...visible.values()];
        else delete snapshots[event.data.turn];
      }
      for (const item of visible.values()) used.set(item.id, event.time);
    }
  }
  return { snapshots, used };
}

export async function installSessionMemory(ctx: Context) {
  const legacy = await ctx.storageDomain.open(legacySpec);
  const domain = await ctx.storageDomain.open(librarySpec).catch(async error => { await legacy.close(); throw error; });
  const old = legacy.table('sessions');
  const table = domain.table('sessions');
  const bucket = (id: string) => {
    const current = table.get(id);
    if (current) return current;
    const previous = old.get(id);
    const entries: MemoryEntry[] = previous ? [{ ...previous, enabled: true, source: 'legacy' }] : [];
    return { entries, removed: [], primary: previous?.id };
  };
  const idsOf = (record: ReturnType<typeof bucket>) => new Set([...record.entries.map(entry => entry.id), ...record.removed]);
  let writes: Promise<unknown> = Promise.resolve();
  function enqueue<T>(work: () => Promise<T>) {
    const saved = writes.then(work);
    writes = saved.catch(() => {});
    return saved;
  }
  ctx.effect(() => async () => { await writes; await domain.close(); await legacy.close(); });
  const pinned = new WeakMap<Session, { turn: number; entries: MemoryEntry[] }>();

  ctx.on('agent/pre-step', async ({ agent, turn, signal }, next) => {
    const decision = await next();
    const session = agent.session;
    if (decision.kind === 'reject' || !decision.messages.length) return decision;
    let active = pinned.get(session);
    if (active?.turn !== turn) {
      const entries = eligible(session.header) ? bucket(session.id).entries.filter(entry => entry.enabled) : [];
      active = { turn, entries };
      pinned.set(session, active);
    }
    const prior = session.surface.nodes.flatMap(seq => {
      const event = session.eventAt(seq);
      const memory = memorySource(event)?.memory;
      return memory ? [{ seq, memory, appended: event?.surfaceOp === 'append' }] : [];
    });
    const expected = new Map(active.entries.map(entry => [entry.id, entry.revision]));
    const kept = new Set<string>();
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
    if (!additions.length) return decision;
    const messages = additions.map(({ id, revision, text, updatedAt }) => createUserMessage({
      source: { kind: 'sessivra-session-memory', form: 'snapshot', memory: { id, revision, text, updatedAt } },
      content: [{ type: 'text', text: 'Current user-confirmed session memory. Use these values for any facts they update, including facts mentioned in earlier replies. The current user request and tool permissions still apply.\n' + text }],
    }));
    return { ...decision, messages: [...messages, ...decision.messages] };
  });

  const sessionView = async (id: string, includeEvents: boolean) => {
    const live = ctx.agents.get(id as SessionId)?.session;
    if (live) return { header: live.header, events: includeEvents ? live.snapshotEvents() : [] };
    const observation = await ctx.get('sessionQuery')?.observeSession(id as SessionId, { projectionMode: 'none' });
    if (!observation) throw new Error('SESSION_UNAVAILABLE');
    try { return { header: observation.header, events: includeEvents ? observation.events : [] }; }
    finally { observation[Symbol.dispose](); }
  };

  const checkedView = async (id: string, includeEvents: boolean) => {
    const found = await sessionView(id, includeEvents);
    if (found.header.id !== id || !eligible(found.header)) throw new Error('SESSION_MEMORY_UNAVAILABLE');
    return found;
  };
  const checkExisting = async (id: string) => {
    // Keep orphaned entries manageable by the owner when the original session is gone.
    const found = ctx.agents.get(id as SessionId)?.session.header
      ?? (await ctx.get('sessionPersistence')?.stat(id as SessionId))?.header;
    if (found && (found.id !== id || !eligible(found))) throw new Error('SESSION_MEMORY_UNAVAILABLE');
  };
  const persist = (id: string, value: ReturnType<typeof bucket>) => persistWithContentionRetry(() => table.put(id, value));
  const publicRecord = ({ id, revision, text, updatedAt }: MemoryEntry): MemoryRecord => ({ id, revision, text, updatedAt });
  function save(id: string, input: MemoryEntryEdit, useFirst = false) {
    return enqueue(async () => {
      const record = bucket(id);
      const entryId = useFirst ? record.primary : input.id;
      const current = record.entries.find(entry => entry.id === entryId);
      if ((current?.revision ?? 0) !== input.revision || (entryId && !current)) throw new Error('MEMORY_VERSION_CONFLICT');
      if (current) await checkExisting(id);
      if (current?.text === input.text) return current;
      if (current) {
        const updated = { ...current, text: input.text, revision: current.revision + 1, updatedAt: Date.now() };
        await persist(id, { ...record, entries: record.entries.map(entry => entry.id === updated.id ? updated : entry) });
        return updated;
      }
      const { events } = await checkedView(id, input.turn !== undefined);
      const event = events.findLast(event => event.type === 'assistant/message' && event.data.turn === input.turn);
      if (input.turn !== undefined && event?.type !== 'assistant/message') throw new Error('MEMORY_ORIGIN_UNAVAILABLE');
      if (record.entries.filter(entry => entry.enabled).length >= 12) throw new Error('MEMORY_ACTIVE_LIMIT');
      const created: MemoryEntry = { id: randomUUID(), revision: 1, text: input.text, updatedAt: Date.now(), enabled: true, source: event ? 'reply' : 'library',
        ...(event?.type === 'assistant/message' ? { origin: { seq: Number(event.seq), messageId: event.data.message.id, turn: event.data.turn } } : {}) };
      await persist(id, { ...record, primary: record.primary ?? created.id, entries: [...record.entries, created] });
      return created;
    });
  }

  return {
    async read(id: string, turns: number[]): Promise<MemoryView> {
      const { events } = await checkedView(id, turns.length > 0);
      const record = bucket(id);
      const { snapshots } = history(events, idsOf(record), turns);
      const first = record.entries.find(entry => entry.id === record.primary);
      return { current: first ? publicRecord(first) : null, records: record.entries, snapshots,
        turns: Object.fromEntries(Object.entries(snapshots).flatMap(([turn, values]) => {
          const value = values.find(item => item.id === record.primary);
          return value ? [[turn, value]] : [];
        })) };
    },
    async save(id: string, input: MemoryEdit): Promise<MemoryRecord> {
      return publicRecord(await save(id, input, true));
    },
    saveEntry: save,
    change(id: string, input: MemoryStateChange): Promise<MemoryEntry | null> {
      return enqueue(async () => {
        const record = bucket(id);
        const current = record.entries.find(entry => entry.id === input.id);
        if (!current || current.revision !== input.revision) throw new Error('MEMORY_VERSION_CONFLICT');
        await checkExisting(id);
        if (input.action === 'delete') {
          await persist(id, { ...record, entries: record.entries.filter(entry => entry.id !== current.id), removed: [...record.removed, current.id] });
          return null;
        }
        const enabled = input.action === 'restore';
        if (enabled === current.enabled) return current;
        if (enabled && record.entries.filter(entry => entry.enabled).length >= 12) throw new Error('MEMORY_ACTIVE_LIMIT');
        const updated = { ...current, enabled, revision: current.revision + 1, updatedAt: Date.now() };
        await persist(id, { ...record, entries: record.entries.map(entry => entry.id === updated.id ? updated : entry) });
        return updated;
      });
    },
    async list(): Promise<MemoryLibraryEntry[]> {
      const result: MemoryLibraryEntry[] = [];
      const registry = ctx.get('workspaceRegistry');
      const projects = registry?.list() ?? [];
      for (const id of new Set([...old.keys(), ...table.keys()])) {
        const record = bucket(id);
        if (!record.entries.length) continue;
        const session = await sessionView(id, true).catch(() => undefined);
        if (session && !eligible(session.header)) continue;
        const cwd = session?.header.cwd;
        const matched = projects.find(item => item.sessionIds.some(sessionId => sessionId === id))
          ?? (cwd && registry ? await registry.resolveByPath(cwd).catch(() => undefined) : undefined);
        const project = matched ? { id: matched.id, label: matched.title } : cwd ? { id: cwd, label: basename(cwd) || cwd } : null;
        const event = session?.events.findLast(event => event.type === 'session/title');
        const sessionTitle = event?.type === 'session/title' ? event.data.title || id : id;
        const { used } = history(session?.events ?? [], idsOf(record), []);
        for (const entry of record.entries) result.push({ ...entry, sessionId: id, sessionTitle, project, lastUsedAt: used.get(entry.id) ?? null });
      }
      return result.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
    },
  };
}
