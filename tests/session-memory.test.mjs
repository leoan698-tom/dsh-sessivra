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
  const hasText = (message, text) => message.content.some(block => block.type === 'text' && block.text.includes(text));
  const memoryMessages = request => request.messages.filter(message => message.source.kind === 'sessivra-session-memory');
  const ask = async (target, turn) => {
    await target.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: '项目代号是什么？' }] }));
    await until(() => target.session.snapshotEvents().some(e => e.type === 'turn/end' && e.data.turn === turn), 'DSH did not end the turn');
    return h.adapter.calls.at(-1);
  };
  const v1 = await save(0, '项目代号是 Cedar-17。');
  assert.equal(v1.revision, 1);
  h.adapter.script = async function* () {
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text: 'Cedar-17' };
    yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Cedar-17' } };
    yield { type: 'finish', reason: 'stop' };
  };
  const first = await ask(agent, 1);
  assert.match(JSON.stringify(first.messages), /Cedar-17/);
  h.adapter.script = undefined;
  const v2 = await save(1, '项目代号是 Birch-42。');
  assert.equal(v2.revision, 2);
  assert.equal(v2.id, v1.id);
  await assert.rejects(save(1, 'stale'), /MEMORY_VERSION_CONFLICT/);
  const second = await ask(agent, 2);
  assert.deepEqual(memoryMessages(second).map(message => message.source.memory.revision), [2]);
  const oldReply = second.messages.findIndex(message => message.role === 'assistant' && hasText(message, 'Cedar-17'));
  const newMemory = second.messages.indexOf(memoryMessages(second)[0]);
  const newQuestion = second.messages.findLastIndex(message => message.source.kind === 'user' && hasText(message, '项目代号是什么？'));
  assert.ok(oldReply >= 0 && oldReply < newMemory && newMemory < newQuestion, 'current memory must follow the historical answer and precede the current question');
  assert.deepEqual((await read(id, [1, 2])).turns, { 1: v1, 2: v2 });

  // A transcript from the old build can already contain the latest revision as a positional replacement.
  const node = agent.session.snapshotEvents().findLast(event => event.type === 'user/message' && event.data.source.kind === 'sessivra-session-memory');
  agent.session.append('user/message', createUserMessage({ source: node.data.source, content: node.data.content }), {
    surfaceOp: { op: 'replace', startSeq: node.seq, endSeq: node.seq },
    sourceEventSeqs: [node.seq],
  });
  const upgraded = await ask(agent, 3);
  assert.deepEqual(memoryMessages(upgraded).map(message => message.source.memory.revision), [2]);
  const relocated = upgraded.messages.indexOf(memoryMessages(upgraded)[0]);
  assert.ok(relocated > upgraded.messages.findLastIndex(message => message.role === 'assistant'));
  assert.deepEqual((await read(id, [1, 2, 3])).turns, { 1: v1, 2: v2, 3: v2 });

  const other = await h.create(randomUUID());
  assert.doesNotMatch(JSON.stringify((await ask(other.agent, 1)).messages), /Cedar-17|Birch-42/);
  assert.equal((await read(other.agent.id)).current, null);
  const seed = agent.session.snapshotEvents();
  const fork = await h.ctx.agents.create({ sessionId: randomUUID(), seed, inheritedEventCount: seed.length,
    meta: { cwd: root, parentSession: id, isSeeded: true }, agentOptions: { provider: 'synthetic-free', model: 'fixture' } });
  assert.deepEqual(memoryMessages(await ask(fork.agent, 4)), []);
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
