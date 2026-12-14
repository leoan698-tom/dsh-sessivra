import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { taskHost, until } from './support/tasks-host.mjs';
import { value } from './fixture.mjs';

test('project memory follows durable workspace membership and preserves receipts after narrowing', async t => {
  const h = await taskHost(t);
  const a = (await h.create(randomUUID())).agent;
  const b = (await h.create(randomUUID())).agent;
  const c = (await h.create(randomUUID())).agent;
  const north = { id: 'workspace-north', title: 'North', sessionIds: [a.id, b.id] };
  const south = { id: 'workspace-south', title: 'South', sessionIds: [c.id] };
  h.ctx.provide('workspaceRegistry', { list: () => [north, south] });
  const rpc = (method, args = {}) => h.ctx.typertGateway.invoke({
    namespace: 'sessivraTaskPanel', method, args, peer: h.peer,
  });
  const save = input => rpc('saveMemoryEntry', { sessionId: a.id, input });
  const change = (entry, action) => rpc('changeMemoryState', {
    sessionId: a.id, input: { id: entry.id, revision: entry.revision, action },
  });
  const read = (agent, turns) => rpc('sessionMemory', { sessionId: agent.id, turns });
  const ask = async (agent, turn) => {
    await agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: '项目代号是什么？' }] }));
    await until(() => agent.session.snapshotEvents().some(event => event.type === 'turn/end' && event.data.turn === turn), 'DSH did not end the turn');
    const messages = h.adapter.calls.at(-1).messages;
    const memories = messages.filter(message => message.source.kind === 'sessivra-session-memory');
    assert.ok(memories.every(memory => messages.indexOf(memory) < messages.findLastIndex(message => message.source.kind === 'user')));
    return memories.map(message => message.source.memory.revision);
  };

  const v1 = await save({ revision: 0, text: '项目代号是 Spruce-826。' });
  const publish = workspaceId => save({ id: v1.id, revision: v1.revision, text: v1.text, scope: { kind: 'project', workspaceId } });
  await assert.rejects(publish(south.id), /MEMORY_SCOPE_UNAVAILABLE/);
  assert.deepEqual(await ask(b, 1), []);
  const v2 = await publish(north.id);
  assert.equal(v2.id, v1.id);
  north.title = 'North renamed';
  assert.deepEqual(await ask(a, 1), [2]);
  assert.deepEqual(await ask(b, 2), [2]);
  assert.deepEqual(await ask(c, 1), []);
  const bView = await read(b, [2]);
  assert.equal(bView.owners[v2.id], a.id);
  assert.equal(bView.snapshots[2][0].revision, 2);
  assert.equal((await rpc('listSessionMemories'))[0].project.label, north.title);
  assert.ok((await rpc('listSessionMemories'))[0].lastUsedAt);
  const edited = await save({ id: v2.id, revision: v2.revision, text: '项目代号是 Maple-514。' });
  assert.deepEqual(await ask(b, 3), [3]);
  await assert.rejects(save({ id: v2.id, revision: v2.revision, text: v2.text, scope: { kind: 'session', sessionId: a.id } }), /MEMORY_VERSION_CONFLICT/);
  await assert.rejects(save({ id: edited.id, revision: edited.revision, text: edited.text, scope: { kind: 'session', sessionId: c.id } }), /MEMORY_SCOPE_UNAVAILABLE/);
  north.sessionIds = [b.id];
  south.sessionIds.push(a.id);
  await assert.rejects(save({ id: edited.id, revision: edited.revision, text: edited.text, scope: { kind: 'session', sessionId: a.id } }), /MEMORY_SCOPE_UNAVAILABLE/);
  north.sessionIds.unshift(a.id);
  south.sessionIds.pop();

  const narrowed = await save({ id: edited.id, revision: edited.revision, text: edited.text, scope: { kind: 'session', sessionId: a.id } });
  assert.deepEqual(await ask(b, 4), []);
  assert.deepEqual(await ask(a, 2), [4]);
  const sharedAgain = await save({ id: narrowed.id, revision: narrowed.revision, text: narrowed.text, scope: { kind: 'project', workspaceId: north.id } });
  assert.deepEqual(await ask(b, 5), [5]);
  const disabled = await change(sharedAgain, 'disable');
  assert.deepEqual(await ask(b, 6), []);
  const enabled = await change(disabled, 'restore');
  assert.deepEqual(await ask(b, 7), [7]);
  await change(enabled, 'delete');
  assert.deepEqual(await ask(b, 8), []);
  const retained = await read(b, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(Object.fromEntries(Object.entries(retained.snapshots).map(([turn, [value]]) => [turn, value.revision])),
    { 2: 2, 3: 3, 5: 5, 7: 7 });
  assert.deepEqual(retained.records, []);
  const direct = await save({ revision: 0, text: '这条仅交给 B。', scope: { kind: 'session', sessionId: b.id } });
  assert.deepEqual(await ask(a, 3), []);
  assert.deepEqual(await ask(b, 9), [direct.revision]);
  assert.equal((await read(b, [9])).owners[direct.id], a.id);
});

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
  assert.deepEqual(restored.current, v2);
  assert.deepEqual(restored.turns, { 1: v1, 2: v2 });
  assert.deepEqual(restored.snapshots, { 1: [v1], 2: [v2] });
  console.log('SESSION_MEMORY_TURN_V1_V2_PASS');
});

test('memory library migrates one old entry and manages multiple versions without changing historical receipts', async t => {
  const id = randomUUID();
  const root = await mkdtemp(join(tmpdir(), 'sessivra-library-'));
  const directory = join(root, 'dsh_sessivra_session_memory', 'sessions');
  await mkdir(directory, { recursive: true });
  const old = { id: randomUUID(), revision: 4, text: '旧版内容 Cedar-17', updatedAt: 1 };
  await writeFile(join(directory, id + '.json'), JSON.stringify({ version: 1, record: old }));
  let h = await taskHost(undefined, root);
  t.after(async () => { await h?.close(); await rm(root, { recursive: true, force: true }); });
  const { agent } = await h.create(id);
  const rpc = (method, args = {}, peer = h.peer) => h.ctx.typertGateway.invoke({ namespace: 'sessivraTaskPanel', method, args, peer });
  const list = () => rpc('listSessionMemories');
  const save = input => rpc('saveMemoryEntry', { sessionId: id, input });
  const state = (item, action) => rpc('changeMemoryState', { sessionId: id, input: { id: item.id, revision: item.revision, action } });
  const ask = async turn => {
    await agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: '请核对会话记忆。' }] }));
    await until(() => agent.session.snapshotEvents().some(event => event.type === 'turn/end' && event.data.turn === turn), 'DSH did not end the turn');
    return h.adapter.calls.at(-1).messages.filter(message => message.source.kind === 'sessivra-session-memory').map(message => message.source.memory.text);
  };
  const [migrated] = await list();
  assert.equal(migrated.id, old.id);
  assert.equal(migrated.revision, 4);
  assert.equal(migrated.source, 'legacy');
  assert.equal(migrated.lastUsedAt, null);
  assert.deepEqual(await ask(1), [old.text]);
  const fromReply = await save({ revision: 0, turn: 1, text: '第二条 Quartz-28' });
  assert.equal(fromReply.source, 'reply');
  assert.equal(fromReply.origin.turn, 1);
  const fromLibrary = await save({ revision: 0, text: '第三条 Maple-19' });
  assert.equal(fromLibrary.source, 'library');
  const edited = await save({ id: old.id, revision: 4, text: '新内容 Birch-42' });
  await assert.rejects(save({ id: old.id, revision: 4, text: '过期草稿' }), /MEMORY_VERSION_CONFLICT/);
  assert.deepEqual(await ask(2), [edited.text, fromReply.text, fromLibrary.text]);
  const disabled = await state(fromReply, 'disable');
  assert.deepEqual(await ask(3), [edited.text, fromLibrary.text]);
  await state(disabled, 'restore');
  assert.deepEqual(await ask(4), [edited.text, fromLibrary.text, fromReply.text]);
  assert.equal(await state(edited, 'delete'), null);
  await assert.rejects(rpc('saveSessionMemory', { sessionId: id, input: { revision: 1, text: '不能改到下一条' } }), /MEMORY_VERSION_CONFLICT/);
  assert.deepEqual(await ask(5), [fromLibrary.text, fromReply.text]);
  const view = await rpc('sessionMemory', { sessionId: id, turns: [1, 2, 3, 4, 5] });
  assert.deepEqual(view.snapshots[1], [old]);
  assert.deepEqual(view.snapshots[2].map(item => item.text), [edited.text, fromReply.text, fromLibrary.text]);
  assert.ok((await list()).every(item => item.lastUsedAt > 0 && item.id !== old.id));
  await assert.rejects(rpc('listSessionMemories', {}, { ...h.peer, principal: { kind: 'guest' } }), /OWNER_REQUIRED|access denied/i);
  await h.ctx.sessions.flush(agent.session);
  await h.close();
  h = undefined;
  h = await taskHost(undefined, root);
  assert.deepEqual((await list()).map(item => item.id).sort(), [fromReply.id, fromLibrary.id].sort());
  assert.deepEqual((await rpc('sessionMemory', { sessionId: id, turns: [1] })).snapshots[1], [old]);
  console.log('MEMORY_LIBRARY_ROUND_TRIP_PASS');
});

test('progressive disclosure breaks the 12-entry cap and serves full bodies via session_memory_read', async t => {
  const h = await taskHost(t);
  const { agent } = await h.create(randomUUID());
  const { agent: other } = await h.create(randomUUID());
  const rpc = (method, args = {}) => h.ctx.typertGateway.invoke({
    namespace: 'sessivraTaskPanel', method, args, peer: h.peer,
  });

  // Create 15 enabled entries (previously capped at 12): 3 short rules + 12 long/path-scoped entries.
  const created = [];
  for (let i = 0; i < 3; i++) {
    created.push(await rpc('saveMemoryEntry', {
      sessionId: agent.id,
      input: { revision: 0, kind: 'preference', text: `Short preference #${i}: use vitest.` },
    }));
  }
  for (let i = 0; i < 12; i++) {
    created.push(await rpc('saveMemoryEntry', {
      sessionId: agent.id,
      input: {
        revision: 0,
        kind: 'gotcha',
        title: `Long gotcha #${i}`,
        scopePaths: [i % 2 === 0 ? 'src/cli-chat.ts' : 'docs/other.md'],
        text: `Gotcha detail #${i}: ` + 'context-payload-'.repeat(25),
      },
    }));
  }
  assert.equal(created.length, 15);

  await agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Check memory injection.' }] }));
  await until(() => agent.session.snapshotEvents().some(e => e.type === 'turn/end' && e.data.turn === 1), 'DSH did not end turn 1');

  const memoryMsgs = h.adapter.calls.at(-1).messages.filter(m => m.source.kind === 'sessivra-session-memory');
  assert.equal(memoryMsgs.length, 15);
  const inlineMsgs = memoryMsgs.filter(m => m.source.display === 'inline');
  const indexMsgs = memoryMsgs.filter(m => m.source.display === 'index');
  assert.equal(inlineMsgs.length, 3);
  assert.equal(indexMsgs.length, 12);
  assert.match(indexMsgs[0].content[0].text, /session_memory_read/);
  assert.doesNotMatch(indexMsgs[0].content[0].text, /context-payload-context-payload-/);

  const listed = value(await h.tool(agent, 'session_memory_list', { kind: 'gotcha', path: 'src/cli-chat.ts', compact: true }));
  assert.equal(listed.entries.length, 6);
  assert.equal(listed.entries[0].hasDetails, true);

  const full = value(await h.tool(agent, 'session_memory_read', { id: created[3].id }));
  assert.equal(full.id, created[3].id);
  assert.match(full.text, /Gotcha detail #0:/);
  assert.match(full.text, /context-payload-/);

  const crossSession = await h.tool(other, 'session_memory_read', { id: created[3].id });
  assert.equal(crossSession.isError, true);
});

test('memory proposals stay uninjected until confirmed and auto-stale when linked task decision changes', async t => {
  const h = await taskHost(t);
  const { agent: coord } = await h.create(randomUUID());
  const rpc = (method, args = {}) => h.ctx.typertGateway.invoke({
    namespace: 'sessivraTaskPanel', method, args, peer: h.peer,
  });

  // Start Turn 1 so proposal turn rate-limiting can be tested deterministically.
  await coord.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Initial message' }] }));
  await until(() => coord.session.snapshotEvents().some(e => e.type === 'turn/end' && e.data.turn === 1), 'Turn 1 did not end');

  // Secrets are rejected by proposal tool.
  const secretAttempt = await h.tool(coord, 'session_memory_propose', {
    kind: 'gotcha',
    text: 'Do not leak sk-proj-abcdefghijklmnopqrstuvwxyz123456',
  });
  assert.equal(secretAttempt.isError, true);

  // Agent proposes two memories; neither enters active injection until confirmed.
  const p1 = value(await h.tool(coord, 'session_memory_propose', {
    kind: 'gotcha',
    title: 'Windows lock retry',
    text: 'Always retry EBUSY file locks on Windows.',
    scopePaths: ['src/storage-write.ts'],
    rationale: 'Observed lock contention during tests',
  }));
  assert.equal(p1.status, 'created');
  const p2 = value(await h.tool(coord, 'session_memory_propose', {
    kind: 'fact',
    title: 'Temporary dismiss test',
    text: 'Candidate to dismiss.',
  }));
  assert.equal(p2.status, 'created');
  const rateLimited = await h.tool(coord, 'session_memory_propose', {
    kind: 'fact',
    text: 'Third proposal in same turn should fail.',
  });
  assert.equal(rateLimited.isError, true);

  // Confirm pending proposals do NOT inject before approval.
  await coord.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Turn 2 check' }] }));
  await until(() => coord.session.snapshotEvents().some(e => e.type === 'turn/end' && e.data.turn === 2), 'Turn 2 did not end');
  assert.equal(h.adapter.calls.at(-1).messages.filter(m => m.source.kind === 'sessivra-session-memory').length, 0);

  // Dismiss p2 -> re-proposing same fingerprint reports dismissed_previously.
  await rpc('decideMemoryProposal', { input: { proposalId: p2.proposal.id, action: 'dismiss' } });
  const reproposed = value(await h.tool(coord, 'session_memory_propose', {
    kind: 'fact',
    title: 'Temporary dismiss test',
    text: 'Candidate to dismiss.',
  }));
  assert.equal(reproposed.status, 'dismissed_previously');

  // Managed task decision v1 creates a decision proposal; accepting activates it; v2 marks it stale!
  const childRes = value(await h.tool(coord, 'session_task_create_child', {
    requestId: 'mem-link-child',
    label: 'Worker',
    prompt: 'Wait for DB decision',
    acceptance: ['Done'],
    requiredQuestions: [{
      topic: 'database-engine',
      context: 'service-v1',
      question: 'Which DB?',
      options: ['PostgreSQL', 'SQLite'],
    }],
  }));
  const taskView = value(await h.tool(coord, 'session_task_get', { taskId: childRes.taskId }));
  const q = taskView.questions[0];
  await coord.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Use SQLite for v1.' }] }));
  await coord.whenIdle();
  const userMsg1 = coord.session.deriveMessages().findLast(m => m.role === 'user' && m.source.kind === 'user');
  value(await h.tool(coord, 'session_task_decide', {
    questionId: q.id,
    version: 1,
    answer: 'SQLite',
    authority: 'user',
    userMessageId: userMsg1.id,
    userQuote: 'Use SQLite for v1.',
  }));

  await until(async () => (await rpc('listMemoryProposals')).some(p => p.decisionAnchor?.questionId === q.id), 'Decision proposal was not created');
  const proposals = await rpc('listMemoryProposals');
  const decisionProp = proposals.find(p => p.decisionAnchor?.questionId === q.id);
  const accepted = await rpc('decideMemoryProposal', { input: { proposalId: decisionProp.id, action: 'accept' } });
  assert.equal(accepted.entry.decisionAnchor.version, 1);

  // Turn with active decision v1 memory.
  await coord.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Check active decision memory' }] }));
  await coord.whenIdle();
  const activeWithV1 = h.adapter.calls.at(-1).messages.filter(m => m.source.kind === 'sessivra-session-memory');
  assert.equal(activeWithV1.length, 1);
  assert.match(activeWithV1[0].content[0].text, /SQLite/);

  // Update the managed task decision to v2 -> linked memory becomes stale!
  await coord.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Switch to PostgreSQL for v2.' }] }));
  await coord.whenIdle();
  const userMsg2 = coord.session.deriveMessages().findLast(m => m.role === 'user' && m.source.kind === 'user');
  value(await h.tool(coord, 'session_task_decide', {
    questionId: q.id,
    version: 1,
    answer: 'PostgreSQL',
    authority: 'user',
    userMessageId: userMsg2.id,
    userQuote: 'Switch to PostgreSQL for v2.',
  }));

  await until(async () => (await rpc('listSessionMemories')).some(e => e.id === accepted.entry.id && e.stale), 'Linked memory was not marked stale');
  const staleList = await rpc('listSessionMemories');
  const staleEntry = staleList.find(e => e.id === accepted.entry.id);
  assert.equal(staleEntry.stale.supersededByVersion, 2);

  // Stale memory is retired from authoritative inline injection and surfaced in runtime-context stale notice.
  await coord.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Turn after decision v2' }] }));
  await coord.whenIdle();
  const lastCall = h.adapter.calls.at(-1);
  assert.equal(lastCall.messages.filter(m => m.source.kind === 'sessivra-session-memory').length, 0);
  const staleCtx = lastCall.messages.findLast(m => m.source?.kind === 'runtime-context' && m.source.sections?.some(s => s.name === 'sessivra-memory-stale'));
  assert.ok(staleCtx);
  assert.match(staleCtx.source.sections.find(s => s.name === 'sessivra-memory-stale').text, /flagged as STALE/);

  // Mark fresh clears stale and restores injection.
  const refreshed = await rpc('changeMemoryState', {
    sessionId: coord.id,
    input: { id: staleEntry.id, revision: staleEntry.revision, action: 'mark_fresh' },
  });
  assert.equal(refreshed.stale, undefined);
  await coord.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Turn after mark_fresh' }] }));
  await coord.whenIdle();
  assert.equal(h.adapter.calls.at(-1).messages.filter(m => m.source.kind === 'sessivra-session-memory').length, 1);
});
