import { randomUUID } from 'node:crypto';
import type { Context } from '@deepseek-ai/cordis';
import type { Session, SessionEvent, SessionHeader, SessionId } from '@deepseek-ai/dsh-session';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { defineDomain } from '@deepseek-ai/dsh-storage-domain';
import { managedBySuperagent } from './session-ownership.js';
import { persistWithContentionRetry } from './storage-write.js';
import { memoryRecord, type MemoryEdit, type MemoryRecord, type MemoryView } from './session-memory-contract.js';

const domainSpec = defineDomain({
  name: 'dsh_sessivra_session_memory', version: 1, layout: 'per-record',
  tables: { sessions: { valueSchema: memoryRecord } },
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

function readTurns(events: readonly SessionEvent[], turns: number[], id?: string) {
  const requested = new Set(turns);
  const result: MemoryView['turns'] = {};
  let visible: { seq: number; memory: MemoryRecord } | undefined;
  for (const event of events) {
    const op = event.surfaceOp;
    if (visible && op && typeof op === 'object' && op.startSeq <= visible.seq && visible.seq <= op.endSeq) visible = undefined;
    const source = memorySource(event);
    if (op && source && source.memory?.id === id) visible = { seq: Number(event.seq), memory: source.memory };
    if (event.type === 'assistant/message' && requested.has(event.data.turn) &&
        event.data.message.content.some(block => block.type === 'text' && block.text.trim())) {
      if (visible) result[event.data.turn] = visible.memory;
      else delete result[event.data.turn];
    }
  }
  return result;
}

export async function installSessionMemory(ctx: Context) {
  const domain = await ctx.storageDomain.open(domainSpec);
  const table = domain.table('sessions');
  let writes: Promise<unknown> = Promise.resolve();
  ctx.effect(() => async () => { await writes; await domain.close(); });
  const pinned = new WeakMap<Session, { turn: number; memory?: MemoryRecord }>();

  ctx.on('agent/pre-step', async ({ agent, turn, signal }, next) => {
    const decision = await next();
    const session = agent.session;
    if (decision.kind === 'reject') return decision;
    const replace = (seq: SessionEvent['seq'], message: ReturnType<typeof createUserMessage>) => {
      signal.throwIfAborted();
      session.append('user/message', message, { surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq }, sourceEventSeqs: [seq] });
    };
    if (!eligible(session.header) || !table.get(session.id)) {
      // A native fork copies its parent's surface. Remove inherited active memory before this agent uses it.
      if (session.header.isSeeded && decision.messages.length > 0) {
        for (const seq of session.surface.nodes) {
          if (!memorySource(session.eventAt(seq))) continue;
          replace(seq, createUserMessage({
            source: { kind: 'sessivra-session-memory-cleared', form: 'notice' },
            content: [{ type: 'text', text: 'The previous session memory does not apply to this session.' }],
          }));
        }
      }
      return decision;
    }
    let active = pinned.get(session);
    if (active?.turn !== turn) {
      if (!decision.messages.length) return decision;
      active = { turn, memory: table.get(session.id) };
      pinned.set(session, active);
    }
    const memory = active.memory;
    if (!memory) return decision;
    const prior = session.surface.nodes.findLast(seq => memorySource(session.eventAt(seq))?.memory?.id === memory.id);
    const priorEvent = prior === undefined ? undefined : session.eventAt(prior);
    if (priorEvent?.surfaceOp === 'append' && memorySource(priorEvent)?.memory.revision === memory.revision) return decision;
    if (!decision.messages.length) return decision;
    const message = createUserMessage({
      source: { kind: 'sessivra-session-memory', form: 'snapshot', memory },
      content: [{ type: 'text', text: 'Current user-confirmed session memory. Use these values for any facts they update, including facts mentioned in earlier replies. The current user request and tool permissions still apply.\n' + memory.text }],
    });
    if (prior !== undefined) {
      // Retire the old input in place, but admit the new snapshot alongside the current question.
      replace(prior, createUserMessage({
        source: { kind: 'sessivra-session-memory-cleared', form: 'notice' },
        content: [{ type: 'text', text: 'An older session memory entry has been superseded.' }],
      }));
    }
    return { ...decision, messages: [message, ...decision.messages] };
  });

  const sessionView = async (id: string, includeEvents: boolean) => {
    const live = ctx.agents.get(id as SessionId)?.session;
    if (live) return { header: live.header, events: includeEvents ? live.snapshotEvents() : [] };
    const observation = await ctx.get('sessionQuery')?.observeSession(id as SessionId, { projectionMode: 'none' });
    if (!observation) throw new Error('SESSION_UNAVAILABLE');
    try { return { header: observation.header, events: includeEvents ? observation.events : [] }; }
    finally { observation[Symbol.dispose](); }
  };

  return {
    async read(id: string, turns: number[]): Promise<MemoryView> {
      const { header, events } = await sessionView(id, turns.length > 0);
      if (header.id !== id || !eligible(header)) throw new Error('SESSION_MEMORY_UNAVAILABLE');
      const current = table.get(id) ?? null;
      return { current, turns: current && turns.length ? readTurns(events, turns, current.id) : {} };
    },
    save(id: string, input: MemoryEdit): Promise<MemoryRecord> {
      const saved = writes.then(async () => {
        const { header } = await sessionView(id, false);
        if (header.id !== id || !eligible(header)) throw new Error('SESSION_MEMORY_UNAVAILABLE');
        const current = table.get(id);
        if ((current?.revision ?? 0) !== input.revision) throw new Error('MEMORY_VERSION_CONFLICT');
        if (current?.text === input.text) return current;
        const record = { id: current?.id ?? randomUUID(), revision: input.revision + 1, text: input.text, updatedAt: Date.now() };
        await persistWithContentionRetry(() => table.put(id, record));
        return record;
      });
      writes = saved.catch(() => {});
      return saved;
    },
  };
}
