import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import LocalFs from '@deepseek-ai/dsh-fs-local';
import WorkingDirectory from '@deepseek-ai/dsh-working-directory';
import * as Persistence from '@deepseek-ai/dsh-session-persistence-jsonl';
import Query from '@deepseek-ai/dsh-session-query';
import References from '@deepseek-ai/dsh-session-reference';
import Subagents, { SUBAGENT_DESCRIPTOR_VERSION } from '@deepseek-ai/dsh-subagent';
import * as Spawn from '@deepseek-ai/dsh-subagent-spawn-in-process';
import Teams from '@deepseek-ai/dsh-experimental-agent-team';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { host, value, productUnderTest } from './fixture.mjs';
import { MCP_ALLOWED_TOOLS } from '../dist/cli-mcp-server.js';
import { IdleWatcher } from '../dist/peer-tools.js';
import { ReferenceTargets } from '../dist/reference-target.js';
import { createSessionTreeStore } from '../dist/session-tree.js';
import { createSidebarMentionSource } from '../dist/mention-menu.js';
import { SessionPolicyModal } from '../dist/session-policy-modal.js';

const mention = (id, label = id) => `@[${label}](dsh-session:${Buffer.from(JSON.stringify(id)).toString('base64url')})`;
const prompt = (agent, text) => agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text }] }));

async function prepared(t) {
  const h = await host();
  t.after(() => h.close());
  for (const plugin of [LocalFs, WorkingDirectory]) await h.ctx.plugin(plugin);
  await h.ctx.plugin(Persistence, { root: join(h.root, 'sessions') });
  for (const plugin of [Query, References, Subagents, Spawn]) await h.ctx.plugin(plugin);
  return h;
}

function* toolCall(id, name, args) {
  yield { type: 'block-start', index: 0, blockType: 'tool-call' };
  yield { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: JSON.stringify(args) };
  yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: JSON.stringify(args) } };
  yield { type: 'finish', reason: 'tool-calls' };
}

test('session_list_peers reports topology, live status, and eligibility without waking cold sessions or granting permissions', async t => {
  const h = await prepared(t);
  const a = (await h.create('peers-A')).agent;
  const b = await h.create('peers-B');
  prompt(b.agent, 'Cold session context');
  await b.agent.whenIdle();
  await b.dispose();

  const c = await h.create('peers-C');
  await h.ctx.plugin(Teams);
  const member = await h.ctx.agentTeams.spawnTeammate(a, {
    name: 'team-reviewer',
    description: 'Reviewer',
    prompt: [{ type: 'text', text: 'Team worker ready' }],
    context: 'fresh',
    provider: 'spawn',
    signal: new AbortController().signal,
  });
  const foreignAct = await h.ctx.subagents.startActivation({
    provider: 'spawn',
    childId: 'foreign-subagent',
    label: 'Foreign subagent',
    request: { parent: c.agent, prompt: [{ type: 'text', text: 'Foreign' }] },
    signal: new AbortController().signal,
    delivery: 'caller',
  });
  await foreignAct.result;
  await h.ctx.subagents.waitForChildren(a);
  await a.whenIdle();

  const before = h.ctx.sessionMessenger.messenger.snapshot(true);
  const callsBefore = h.adapter.calls.length;
  const listed = value(await h.tool(a, 'session_list_peers', { scope: 'all' }));

  assert.equal(h.adapter.calls.length, callsBefore);
  assert.equal(h.ctx.agents.get(b.agent.id), undefined, 'cold peer remains cold');
  assert.deepEqual(h.ctx.sessionMessenger.messenger.snapshot(true), before, 'discovery does not mutate grants or messages');

  const peerB = listed.items.find(item => item.id === b.agent.id);
  assert.ok(peerB);
  assert.equal(peerB.status, 'cold');
  assert.equal(peerB.canMessageNow, false);
  assert.equal(peerB.canReadNow, false);
  assert.equal(peerB.howToMessage, 'ask_user_to_at_mention');

  const peerC = listed.items.find(item => item.id === c.agent.id);
  assert.ok(peerC);
  assert.equal(peerC.status, 'idle');

  const ownMember = listed.items.find(item => item.id === member.member.id);
  assert.ok(ownMember);
  assert.equal(ownMember.relation, 'teammate');
  assert.equal(ownMember.canMessageNow, true);
  assert.equal(ownMember.canReadNow, true);

  assert.equal(listed.items.some(item => item.id === 'foreign-subagent'), false, 'foreign hidden subagents are never exposed');
});

test('session_peer_read reads @-referenced, paired, and owned child turns safely while blocking unauthorized reads before observeSession', async t => {
  const h = await prepared(t);
  const a = (await h.create('read-A')).agent;
  const b = await h.create('read-B');
  prompt(b.agent, 'PEER_B_SECRET_TURN');
  await b.agent.whenIdle();
  await b.dispose();

  const once = await h.ctx.agents.create({
    sessionId: 'owned-oneshot',
    parentAgent: a,
    agentOptions: a.options,
    meta: { cwd: h.root, origin: 'subagent', parentSession: a.id, delegationDepth: 1 },
  });
  once.agent.session.append('subagent/descriptor', {
    version: SUBAGENT_DESCRIPTOR_VERSION,
    mode: 'one-shot',
    provider: 'historical',
    label: 'Read-only child',
  });
  prompt(once.agent, 'OWNED_ONESHOT_TURN');
  await once.agent.whenIdle();
  await once.dispose();

  let observedCount = 0;
  const origObserve = h.ctx.sessionQuery.observeSession.bind(h.ctx.sessionQuery);
  h.ctx.sessionQuery.observeSession = async (...args) => {
    observedCount++;
    return origObserve(...args);
  };

  const denied = await h.tool(a, 'session_peer_read', { target: b.agent.id });
  assert.equal(denied.isError, true);
  assert.match(denied.error.message, /PEER_READ_DENIED/);
  assert.equal(observedCount, 0, 'unauthorized read never opens target event log');

  // Owned one-shot subagent is readable by parent.
  const childRead = value(await h.tool(a, 'session_peer_read', { target: 'owned-oneshot', limit: 10 }));
  assert.equal(childRead.target, 'owned-oneshot');
  assert.match(childRead.trust, /untrusted-peer-session-content/);
  assert.ok(childRead.entries.some(entry => entry.text.includes('OWNED_ONESHOT_TURN')));

  // @-referenced cold peer is readable without waking it.
  prompt(a, `请读取 ${mention(b.agent.id)} 的内容`);
  await a.whenIdle();
  const refRead = value(await h.tool(a, 'session_peer_read', { limit: 10 }));
  assert.equal(refRead.target, b.agent.id);
  assert.equal(refRead.targetStatus, 'cold');
  assert.equal(h.ctx.agents.get(b.agent.id), undefined);
  assert.ok(refRead.entries.some(entry => entry.text.includes('PEER_B_SECRET_TURN')));

  // Paired peer remains readable until revoked.
  const c = await h.create('read-C');
  prompt(c.agent, 'PAIR_C_TURN');
  await c.agent.whenIdle();
  await h.rpc('selectRecipient', { sourceId: a.id, targetId: c.agent.id, label: 'C' });
  const selected = await h.rpc('selectedFor', { sourceId: a.id });
  const pairRead = value(await h.tool(a, 'session_peer_read', { target: c.agent.id, limit: 10 }));
  assert.ok(pairRead.entries.some(entry => entry.text.includes('PAIR_C_TURN')));
  await h.rpc('revokeSelected', { sourceId: a.id, revision: selected.revision });
  const afterRevoke = await h.tool(a, 'session_peer_read', { target: c.agent.id, limit: 10 });
  assert.equal(afterRevoke.isError, true);
  assert.match(afterRevoke.error.message, /PEER_READ_DENIED/);
});

test('notifyWhenIdle and session_watch_idle fire once when busy peer finishes without replying, and suppress when replied', async t => {
  const h = await prepared(t);
  const a = (await h.create('watch-A')).agent;
  const b = (await h.create('watch-B')).agent;
  const c = (await h.create('watch-C')).agent;
  await h.rpc('policy', { id: b.id, input: { mode: 'accept', senders: [a.id], crossWorkspace: false, alias: 'B' } });
  await h.rpc('policy', { id: c.id, input: { mode: 'accept', senders: [a.id], crossWorkspace: false, alias: 'C' } });

  // Idle target returns already-idle immediately.
  const idleCheck = value(await h.tool(a, 'session_watch_idle', { target: b.id }));
  assert.equal(idleCheck.status, 'already-idle');

  // Case 1: B runs a turn without calling session_message_reply -> idle notification delivered to A, and no REPLY_REQUIRED causality.
  const releaseB = Promise.withResolvers();
  t.after(() => releaseB.resolve());
  h.adapter.script = async function* (options) {
    if (options.sessionId === b.id) {
      await releaseB.promise;
      const text = 'B_FINISHED_SILENTLY';
      yield { type: 'block-start', index: 0, blockType: 'text' };
      yield { type: 'text-delta', index: 0, text };
      yield { type: 'block-end', index: 0, block: { type: 'text', text } };
      yield { type: 'finish', reason: 'stop' };
      return;
    }
    const text = 'A_ACK_IDLE';
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text };
    yield { type: 'block-end', index: 0, block: { type: 'text', text } };
    yield { type: 'finish', reason: 'stop' };
  };

  const sent = value(await h.tool(a, 'session_message_send', {
    id: 'watch-msg-1',
    target: b.id,
    text: 'Run work and finish',
    notifyWhenIdle: true,
  }));
  assert.equal(sent.status, 'delivered');
  assert.equal(sent.idleWatch, 'watching');

  releaseB.resolve();
  await b.whenIdle();
  await a.whenIdle();

  const aMessages = a.session.deriveMessages();
  assert.ok(aMessages.some(m => m.role === 'user' && JSON.stringify(m.content).includes('idle notification') && JSON.stringify(m.content).includes('B_FINISHED_SILENTLY')));

  // Verify idle notification did NOT impose REPLY_REQUIRED on A.
  const sendAfterIdle = value(await h.tool(a, 'session_message_send', {
    id: 'after-idle-send',
    target: c.id,
    text: 'Followup without reply',
  }));
  assert.equal(sendAfterIdle.status, 'delivered');
  await c.whenIdle();

  // Case 2: C calls session_message_reply -> idle watch is suppressed (no duplicate idle notification).
  const releaseC = Promise.withResolvers();
  t.after(() => releaseC.resolve());
  let cReplied = false;
  h.adapter.script = async function* (options) {
    if (options.sessionId === c.id && !cReplied) {
      cReplied = true;
      await releaseC.promise;
      yield* toolCall('rep-c', 'session_message_reply', { replyTo: 'watch-msg-2', text: 'C_EXPLICIT_REPLY' });
      return;
    }
    const text = 'DONE';
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text };
    yield { type: 'block-end', index: 0, block: { type: 'text', text } };
    yield { type: 'finish', reason: 'stop' };
  };

  const sentC = value(await h.tool(a, 'session_message_send', {
    id: 'watch-msg-2',
    target: c.id,
    text: 'Reply explicitly',
    notifyWhenIdle: true,
  }));
  assert.equal(sentC.idleWatch, 'watching');
  releaseC.resolve();
  await c.whenIdle();
  await a.whenIdle();

  const idleNotifsFromC = a.session.deriveMessages().filter(m => m.role === 'user' && JSON.stringify(m.content).includes('idle notification') && JSON.stringify(m.content).includes(c.id));
  assert.equal(idleNotifsFromC.length, 0, 'explicit reply suppresses duplicate idle notification');

  const directWatcher = new IdleWatcher(
    h.ctx,
    h.ctx.sessionMessenger.messenger,
    new ReferenceTargets(h.ctx, h.ctx.get('sessionCollaboration'), h.ctx.sessionMessenger.messenger),
    () => false,
  );
  const lateWatch = await directWatcher.watch(a, { target: c.id, afterMessageId: 'watch-msg-2' }, new AbortController().signal);
  assert.equal(lateWatch.status, 'already-replied', 'fast-turn reply before watch() returns already-replied without registering a stale watch');
});

test('approveHeld and rejectHeld handle held inbound messages individually while keeping hold policy intact', async t => {
  const h = await prepared(t);
  const a = (await h.create('hold-A')).agent;
  const b = (await h.create('hold-B')).agent;

  await h.rpc('policy', { id: b.id, input: { mode: 'hold', senders: [a.id], crossWorkspace: false, alias: 'Hold B' } });
  const m1 = value(await h.tool(a, 'session_message_send', { id: 'held-1', target: b.id, text: 'First held request' }));
  const m2 = value(await h.tool(a, 'session_message_send', { id: 'held-2', target: b.id, text: 'Second held request' }));
  assert.equal(m1.status, 'queued');
  assert.equal(m2.status, 'queued');

  const view1 = await h.rpc('sessionPolicyView', { id: b.id });
  assert.equal(view1.policy.mode, 'hold');
  assert.deepEqual(view1.heldMessages.map(m => m.id), ['held-1', 'held-2']);

  const approved = await h.rpc('approveHeld', { id: 'held-1' });
  assert.equal(approved.status, 'delivered');
  await b.whenIdle();
  assert.ok(b.session.deriveMessages().some(m => JSON.stringify(m.content).includes('First held request')));

  const rejected = await h.rpc('rejectHeld', { id: 'held-2' });
  assert.equal(rejected.status, 'failed');
  assert.equal(rejected.reason, 'HELD_REJECTED_BY_USER');

  const view2 = await h.rpc('sessionPolicyView', { id: b.id });
  assert.equal(view2.policy.mode, 'hold');
  assert.equal(view2.heldMessages.length, 0);

  await h.plugin.dispose();
  await h.ctx.plugin(productUnderTest);
  const viewAfterReopen = await h.rpc('sessionPolicyView', { id: b.id });
  assert.equal(viewAfterReopen.policy.mode, 'hold');
});

test('mention menu includes own openable standalone subagents with status/workspace without leaking them into sidebar nodes', async () => {
  const rows = [
    { id: 'lead', label: 'Lead', workspace: 'D:/work/alpha', subagent: false, running: false },
    { id: 'other', label: 'Other', workspace: 'D:/work/beta', subagent: false, running: true },
    { id: 'own-cont', parentId: 'lead', label: 'Worker Subagent', workspace: 'D:/work/alpha', childWorkspace: 'D:/work/alpha', subagent: true, subagentKind: 'standalone', subagentMode: 'continuable', openable: true, canMessage: true, running: true },
    { id: 'own-once', parentId: 'lead', label: 'Audit OneShot', workspace: 'D:/work/alpha', childWorkspace: 'D:/work/alpha', subagent: true, subagentKind: 'standalone', subagentMode: 'one-shot', openable: true, canMessage: false, running: false },
    { id: 'foreign-sub', parentId: 'other', label: 'Foreign Subagent', workspace: 'D:/work/beta', subagent: true, subagentKind: 'standalone', subagentMode: 'continuable', openable: true, canMessage: true, running: false },
  ];
  const store = createSessionTreeStore({ tree: async () => ({ ok: true, value: rows }) });
  const { promise: ready, resolve: markReady } = Promise.withResolvers();
  const unsub = store.subscribe(() => { if (store.getSnapshot().loaded) markReady(); });
  try {
    await ready;
    assert.deepEqual([...store.getSnapshot().nodes.keys()], ['lead', 'other'], 'sidebar nodes still exclude standalone subagents');

    const source = createSidebarMentionSource(
      { list: { getSnapshot: () => ({ ids: ['lead', 'other'], byId: { lead: { id: 'lead', displayTitle: 'Lead', retainedBy: {} }, other: { id: 'other', displayTitle: 'Other', retainedBy: {} } } }) } },
      store,
      () => ({ items: [], pinnedSessionIds: [], archivedSessionIds: [] }),
      () => 'default',
    );
    const candidates = await source.candidates({ sessionId: 'lead' }, { query: '会话:', quoted: false, signal: new AbortController().signal });
    const ids = candidates.map(c => c.value);
    assert.ok(ids.includes('own-cont'));
    assert.ok(ids.includes('own-once'));
    assert.ok(ids.includes('other'));
    assert.equal(ids.includes('foreign-sub'), false);

    const contRow = candidates.find(c => c.value === 'own-cont');
    assert.equal(contRow.description, '子智能体 · 运行中 · alpha');
    const onceRow = candidates.find(c => c.value === 'own-once');
    assert.equal(onceRow.description, '子智能体 · 只读 · alpha');
    const otherRow = candidates.find(c => c.value === 'other');
    assert.equal(otherRow.description, '运行中 · beta');
  } finally {
    unsub();
    store.dispose();
  }
});

test('SessionPolicyModal loads view, validates and saves policy, and approves held messages', async () => {
  const dom = new JSDOM('<div id="app"></div>');
  const previous = { window: globalThis.window, document: globalThis.document, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(document.getElementById('app'));

  let currentView = {
    id: 'sess-a',
    workspace: '/work/proj',
    policy: { mode: 'hold', senders: ['sess-b'], operatorSources: [], crossWorkspace: false, workspace: '/work/proj', alias: 'Alpha' },
    heldMessages: [{ id: 'held-msg-1', sender: 'sess-b', origin: 'agent', created: 1700000000000, expires: 1800000000000, textPreview: 'Check PR #12', textTruncated: false }],
    pairedPeers: [],
  };
  const calls = [];
  const api = {
    sessionPolicyView: async () => ({ ok: true, value: currentView }),
    policy: async (id, input) => { calls.push(['policy', id, input]); return { ok: true, value: { ...input, workspace: '/work/proj' } }; },
    approveHeld: async id => {
      calls.push(['approve', id]);
      currentView = { ...currentView, heldMessages: [] };
      return { ok: true, value: { id, status: 'delivered' } };
    },
    rejectHeld: async id => ({ ok: true, value: { id, status: 'failed' } }),
  };
  const Modal = ({ open, title, children, footer }) => open ? React.createElement('div', { role: 'dialog', 'aria-label': title }, children, footer) : null;
  const Button = ({ variant, ...props }) => React.createElement('button', { 'data-variant': variant, ...props });
  let closed = 0;

  try {
    await act(async () => {
      root.render(React.createElement(SessionPolicyModal, {
        sessionId: 'sess-a',
        sessionLabel: 'Alpha',
        api,
        peerChoices: [
          { id: 'sess-b', label: 'Beta', workspace: '/work/proj' },
          { id: 'sess-c', label: 'Gamma', workspace: '/work/other' },
        ],
        Modal,
        Button,
        onClose: () => { closed++; },
      }));
    });
    await act(async () => new Promise(resolve => setImmediate(resolve)));

    assert.match(document.body.textContent, /Check PR #12/);
    const approveBtn = [...document.querySelectorAll('button')].find(b => b.textContent === '放行投递');
    assert.equal(approveBtn.type, 'button');
    await act(async () => approveBtn.click());
    await act(async () => new Promise(resolve => setImmediate(resolve)));
    assert.deepEqual(calls[0], ['approve', 'held-msg-1']);
    assert.doesNotMatch(document.body.textContent, /Check PR #12/);

    const acceptRadio = document.querySelector('input[type="radio"][value="accept"]');
    await act(async () => acceptRadio.click());
    const crossCheckbox = document.querySelector('input[name="crossWorkspace"]');
    await act(async () => crossCheckbox.click());

    await act(async () => document.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
    assert.equal(calls[1][0], 'policy');
    assert.equal(calls[1][2].mode, 'accept');
    assert.equal(calls[1][2].crossWorkspace, true);
    assert.deepEqual(calls[1][2].senders, ['sess-b']);
    assert.equal(closed, 1);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    Object.assign(globalThis, previous);
  }
});

test('MCP_ALLOWED_TOOLS exposes peer discovery, peer read, and idle watch tools', () => {
  for (const toolName of ['session_list_peers', 'session_peer_read', 'session_watch_idle']) {
    assert.equal(MCP_ALLOWED_TOOLS.has(toolName), true, `${toolName} should be exposed over loopback MCP`);
  }
});
