import test from 'node:test';
import assert from 'node:assert/strict';
import {createUserMessage} from '@deepseek-ai/dsh-llm';
import {Messenger, emptyState, defaults} from '../dist/core.js';
import {host, value} from './fixture.mjs';

// Independently authored Sessivra regressions, not execution of the external
// Python reference harness. Store rows and dispatch calls are separate counters.
function fixture() {
  let state = emptyState();
  const dispatches = [];
  const roots = ['alpha', 'beta', 'gamma', 'delta'].map(id => ({
    id, status: 'idle', session: {header: {cwd: '/synthetic/protocol'}},
    followup: input => dispatches.push({target: id, input}),
    steer: input => dispatches.push({target: id, input}),
  }));
  const runtime = {roots: () => roots, get: id => roots.find(root => root.id === id)};
  const store = {read: () => state, write: async next => {state = structuredClone(next);}};
  const fresh = () => new Messenger(runtime, store, defaults, () => 10000);
  const messenger = fresh();
  return {messenger, fresh, store, roots, dispatches, sender: roots[0],
    allow: async () => {for (const root of roots.slice(1)) await messenger.setPolicy(root.id, {mode: 'accept', senders: ['alpha'], crossWorkspace: false, alias: ''});},
  };
}
const message = {id: 'protocol-b', target: 'beta', text: 'Synthetic protocol task', deliveryMode: 'queue'};

test('S0/S7: per-target sends and partial receipt retries do not resend unaffected targets', async () => {
  const f = fixture(); await f.allow();
  const inputs = ['beta', 'gamma', 'delta'].map(target => ({...message, id: `protocol-${target}`, target}));
  for (const input of inputs) await f.messenger.send(f.sender, input);
  // Deliberately discard two returned receipts, then rebuild the sender facade.
  await f.messenger.close(); const restored = f.fresh(); await restored.recover();
  await restored.send(f.sender, inputs[0]); await restored.send(f.sender, inputs[2]);
  assert.equal(Object.keys(f.store.read().messages).length, 3);
  assert.deepEqual(f.dispatches.map(call => call.target), ['beta', 'gamma', 'delta']);
});

test('S1/S10: lost or present caller receipt replays one stored result without redispatch', async () => {
  const f = fixture(); await f.allow();
  const receipt = await f.messenger.send(f.sender, message);
  await f.messenger.close(); const restored = f.fresh(); await restored.recover();
  assert.deepEqual(await restored.send(f.sender, message), receipt);
  assert.deepEqual(await restored.send(f.sender, message), receipt);
  assert.equal(Object.keys(f.store.read().messages).length, 1);
  assert.equal(f.dispatches.length, 1);
});

test('S2/S3: target and payload are bound to message identity', async () => {
  const f = fixture(); await f.allow(); await f.messenger.send(f.sender, message);
  await assert.rejects(f.messenger.send(f.sender, {...message, target: 'gamma'}), /ID_CONFLICT/);
  await assert.rejects(f.messenger.send(f.sender, {...message, text: `${message.text} changed`}), /ID_CONFLICT/);
  assert.equal(Object.keys(f.store.read().messages).length, 1);
  assert.deepEqual(f.dispatches.map(call => call.target), ['beta']);
});

test('S5/S6: failure before initial commit permits eight concurrent retries on one Host writer', async () => {
  const f = fixture(); await f.allow(); const write = f.store.write;
  f.store.write = async next => {if (next.messages[message.id]) throw new Error('BEFORE_INITIAL_COMMIT'); await write(next);};
  await assert.rejects(f.messenger.send(f.sender, message), /BEFORE_INITIAL_COMMIT/);
  assert.equal(Object.keys(f.store.read().messages).length, 0); assert.equal(f.dispatches.length, 0);
  f.store.write = write; await f.messenger.close(); const restored = f.fresh(); await restored.recover();
  const receipts = await Promise.all(Array.from({length: 8}, () => restored.send(f.sender, message)));
  assert.equal(receipts.length, 8); assert.ok(receipts.every(receipt => receipt.status === 'delivered'));
  assert.equal(Object.keys(f.store.read().messages).length, 1); assert.equal(f.dispatches.length, 1);
});

test('S4 boundary: failed receipt commit after dispatch becomes uncertain, never automatic replay', async () => {
  const f = fixture(); await f.allow(); const write = f.store.write;
  f.store.write = async next => {if (next.messages[message.id]?.status === 'delivered') throw new Error('AFTER_DISPATCH'); await write(next);};
  await assert.rejects(f.messenger.send(f.sender, message), /AFTER_DISPATCH/);
  assert.equal(f.store.read().messages[message.id].status, 'dispatching'); assert.equal(f.dispatches.length, 1);
  f.store.write = write; await f.messenger.close(); const restored = f.fresh();
  await Promise.all(Array.from({length: 8}, () => restored.recover()));
  const receipts = await Promise.all(Array.from({length: 8}, () => restored.send(f.sender, message)));
  assert.ok(receipts.every(receipt => receipt.status === 'uncertain'));
  assert.equal((await restored.release(message.id)).status, 'uncertain');
  assert.equal(Object.keys(f.store.read().messages).length, 1); assert.equal(f.dispatches.length, 1);
});

test('pre-dispatch commit failure preserves queued intent and needs explicit release', async () => {
  const f = fixture(); await f.allow(); const write = f.store.write;
  f.store.write = async next => {if (next.messages[message.id]?.status === 'dispatching') throw new Error('BEFORE_DISPATCH'); await write(next);};
  await assert.rejects(f.messenger.send(f.sender, message), /BEFORE_DISPATCH/);
  assert.equal(f.store.read().messages[message.id].status, 'queued'); assert.equal(f.dispatches.length, 0);
  f.store.write = write; await f.messenger.close(); const restored = f.fresh(); await restored.recover();
  assert.equal((await restored.send(f.sender, message)).status, 'queued'); assert.equal(f.dispatches.length, 0);
  assert.equal((await restored.release(message.id)).status, 'delivered'); assert.equal(f.dispatches.length, 1);
});

test('S9 Host: replay after a completed turn and plugin restart does not execute another turn', async t => {
  const h = await host(); t.after(() => h.close());
  const a = await h.create('protocol-real-a'), b = await h.create('protocol-real-b');
  await h.rpc('policy', {id: b.agent.id, input: {mode: 'accept', senders: [a.agent.id], crossWorkspace: false, alias: ''}});
  const input = {...message, target: b.agent.id};
  value(await h.tool(a.agent, 'session_message_send', input)); await b.agent.whenIdle();
  const before = b.agent.session.snapshotEvents().filter(event => event.type === 'turn/start').length;
  assert.equal(before, 1); assert.equal(h.adapter.calls.length, 1);
  await h.plugin.dispose();
  const plugin = await import('../dist/index.js'); await h.ctx.plugin(plugin);
  for (let i = 0; i < 8; i++) value(await h.tool(a.agent, 'session_message_send', input));
  await b.agent.whenIdle();
  assert.equal(h.adapter.calls.length, 1);
  assert.equal(b.agent.session.snapshotEvents().filter(event => event.type === 'turn/start').length, before);
  assert.equal(Object.keys((await h.rpc('view')).state.messages).length, 1);
});


test('S8 Host: busy queue receipt precedes next-turn execution and retry adds no extra turn', async t => {
  const h = await host(); t.after(() => h.close());
  const a = await h.create('protocol-busy-a'), b = await h.create('protocol-busy-b');
  await h.rpc('policy', {id: b.agent.id, input: {mode: 'accept', senders: [a.agent.id], crossWorkspace: false, alias: ''}});
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  t.after(() => release.resolve());
  h.adapter.script = async function* () {
    if (h.adapter.calls.length === 1) {entered.resolve(); await release.promise;}
    yield {type: 'finish', reason: 'stop'};
  };
  b.agent.followup(createUserMessage({source: {kind: 'user'}, content: [{type: 'text', text: 'Synthetic current task'}]}));
  await entered.promise;
  const input = {...message, target: b.agent.id};
  const receipt = value(await h.tool(a.agent, 'session_message_send', input));
  assert.equal(receipt.status, 'delivered');
  assert.equal((await h.rpc('view')).state.messages[message.id].status, 'delivered');
  assert.equal(h.adapter.calls.length, 1, 'only the pre-existing turn is executing');
  assert.equal(b.agent.inbox.nextTurn.length, 1);
  value(await h.tool(a.agent, 'session_message_send', input));
  assert.equal(b.agent.inbox.nextTurn.length, 1);
  release.resolve(); await b.agent.whenIdle();
  assert.equal(h.adapter.calls.length, 2);
  assert.equal(b.agent.session.snapshotEvents().filter(event => event.type === 'turn/start').length, 2);
  assert.equal((await h.rpc('view')).state.messages[message.id].status, 'claimed');
});

test('revocation before release: a held message is denied without reaching the Host inbox', async t => {
  const h = await host();
  t.after(() => h.close());
  const a = await h.create('protocol-held-sender');
  const b = await h.create('protocol-held-target');
  const policy = {mode: 'hold', senders: [a.agent.id], crossWorkspace: false, alias: ''};
  await h.rpc('policy', {id: b.agent.id, input: policy});
  const input = {...message, id: 'protocol-held-revoked', target: b.agent.id};
  const receipt = value(await h.tool(a.agent, 'session_message_send', input));
  assert.equal(receipt.status, 'queued');
  assert.equal(b.agent.inbox.nextTurn.length, 0);

  await h.rpc('policy', {id: b.agent.id, input: {...policy, senders: []}});
  const released = await h.rpc('release', {id: input.id});
  assert.equal(released.status, 'failed');
  assert.equal(released.reason, 'SENDER_NOT_ALLOWED');
  assert.equal((await h.rpc('view')).state.messages[input.id].reason, 'SENDER_NOT_ALLOWED');
  await b.agent.whenIdle();
  assert.equal(b.agent.inbox.nextTurn.length, 0);
  assert.equal(h.adapter.calls.length, 0);
  assert.equal(b.agent.session.snapshotEvents().filter(event => event.type === 'turn/start').length, 0);
});

test('revocation after Host enqueue: an admitted message runs while a new send is denied', async t => {
  const h = await host();
  const entered = Promise.withResolvers();
  const finishCurrentTurn = Promise.withResolvers();
  t.after(async () => {
    finishCurrentTurn.resolve();
    await h.close();
  });
  const a = await h.create('protocol-enqueued-sender');
  const b = await h.create('protocol-enqueued-target');
  const policy = {mode: 'accept', senders: [a.agent.id], crossWorkspace: false, alias: ''};
  await h.rpc('policy', {id: b.agent.id, input: policy});
  h.adapter.script = async function* () {
    if (h.adapter.calls.length === 1) {
      entered.resolve();
      await finishCurrentTurn.promise;
    }
    yield {type: 'finish', reason: 'stop'};
  };
  b.agent.followup(createUserMessage({source: {kind: 'user'}, content: [{type: 'text', text: 'Synthetic current task'}]}));
  await entered.promise;

  const input = {...message, id: 'protocol-enqueued-revoked', target: b.agent.id};
  assert.equal(value(await h.tool(a.agent, 'session_message_send', input)).status, 'delivered');
  assert.equal(b.agent.inbox.nextTurn.length, 1);
  const turnStarts = () => b.agent.session.snapshotEvents().filter(event => event.type === 'turn/start').length;
  assert.equal(turnStarts(), 1);

  await h.rpc('policy', {id: b.agent.id, input: {...policy, senders: []}});
  const newInput = {...input, id: 'protocol-new-after-revocation'};
  const denied = value(await h.tool(a.agent, 'session_message_send', newInput));
  assert.equal(denied.status, 'failed');
  assert.equal(denied.reason, 'SENDER_NOT_ALLOWED');
  assert.equal(b.agent.inbox.nextTurn.length, 1);
  assert.equal(h.adapter.calls.length, 1);
  assert.equal(turnStarts(), 1);

  finishCurrentTurn.resolve();
  await b.agent.whenIdle();
  const {messages} = (await h.rpc('view')).state;
  assert.equal(messages[input.id].status, 'claimed');
  assert.equal(messages[newInput.id].status, 'failed');
  assert.equal(b.agent.inbox.nextTurn.length, 0);
  assert.equal(h.adapter.calls.length, 2);
  assert.equal(turnStarts(), 2);
});
