import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { taskHost, until } from './support/tasks-host.mjs';

test('an owner edits one session memory and the next request uses its new revision', async t => {
  const root = await mkdtemp(join(tmpdir(), 'sessivra-memory-'));
  let h = await taskHost(undefined, root);
  let reopened;
  t.after(async () => {
    await reopened?.close();
    await h?.close();
    await rm(root, { recursive: true, force: true });
  });
  const id = randomUUID();
  const { agent } = await h.create(id);
  const namespace = 'sessivraTaskPanel';
  const rpc = (method, args, peer = h.peer) => h.ctx.typertGateway.invoke({ namespace, method, args, peer });
  const read = (sessionId, turns = []) => rpc('sessionMemory', { sessionId, turns });
  const save = (revision, text) => rpc('saveSessionMemory', { sessionId: id, input: { revision, text } });
  const ask = async (target, turn) => {
    await target.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: '项目代号是什么？' }] }));
    await until(() => target.session.snapshotEvents().some(e => e.type === 'turn/end' && e.data.turn === turn), 'DSH did not end the turn');
    return h.adapter.calls.at(-1);
  };
  const v1 = await save(0, '项目代号是 Cedar-17。');
  assert.equal(v1.revision, 1);
  const first = await ask(agent, 1);
  assert.match(JSON.stringify(first.messages), /Cedar-17/);
  const v2 = await save(1, '项目代号是 Birch-42。');
  assert.equal(v2.revision, 2);
  assert.equal(v2.id, v1.id);
  await assert.rejects(save(1, 'stale'), /MEMORY_VERSION_CONFLICT/);
  const second = await ask(agent, 2);
  assert.match(JSON.stringify(second.messages), /Birch-42/);
  assert.doesNotMatch(JSON.stringify(second.messages), /Cedar-17/);
  assert.deepEqual((await read(id, [1, 2])).turns, { 1: v1, 2: v2 });

  const other = await h.create(randomUUID());
  assert.doesNotMatch(JSON.stringify((await ask(other.agent, 1)).messages), /Cedar-17|Birch-42/);
  assert.equal((await read(other.agent.id)).current, null);
  const seed = agent.session.snapshotEvents();
  const fork = await h.ctx.agents.create({ sessionId: randomUUID(), seed, inheritedEventCount: seed.length,
    meta: { cwd: root, parentSession: id, isSeeded: true }, agentOptions: { provider: 'synthetic-free', model: 'fixture' } });
  assert.doesNotMatch(JSON.stringify((await ask(fork.agent, 3)).messages), /Cedar-17|Birch-42/);
  await assert.rejects(rpc('saveSessionMemory', { sessionId: id, input: { revision: 2, text: 'unauthorized' } },
    { ...h.peer, principal: { kind: 'guest' } }), /OWNER_REQUIRED|access denied/i);

  await h.ctx.sessions.flush(agent.session);
  await h.close();
  h = undefined;
  reopened = await taskHost(undefined, root);
  const restored = await reopened.ctx.typertGateway.invoke({ namespace, method: 'sessionMemory',
    args: { sessionId: id, turns: [1, 2] }, peer: reopened.peer });
  assert.deepEqual(restored, { current: v2, turns: { 1: v1, 2: v2 } });
  console.log('SESSION_MEMORY_TURN_V1_V2_PASS');
});
