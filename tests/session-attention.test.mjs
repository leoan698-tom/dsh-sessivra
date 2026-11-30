import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM, VirtualConsole } from 'jsdom';
import { createSessionAttention, SessionAttention } from '../dist/session-attention.js';
import { TaskPanel } from '../dist/task-panel.js';

function statusFixture() {
  let snapshot = new Map();
  let notify;
  const attention = createSessionAttention();
  const dispose = attention.connect({
    getSnapshot: () => snapshot,
    subscribe(listener) { notify = listener; return () => { notify = undefined; }; },
  });
  return {
    attention,
    dispose,
    set(...rows) {
      snapshot = new Map(rows.map(([sessionId, kind, key]) => [sessionId, {
        pendingInteraction: kind ? { sessionId, kind, key } : undefined,
      }]));
      notify?.();
    },
  };
}

test('retains the oldest observation, ignores ordinary running, and replaces or removes settled requests', t => {
  t.mock.method(Date, 'now', () => time);
  let time = 1000;
  const { attention, dispose, set } = statusFixture();
  set(['b', 'approval', 'old'], ['idle']);
  const [old] = attention.getSnapshot();
  time = 2000;
  set(['a', 'question', 'q'], ['b', 'approval', 'old']);
  assert.deepEqual(attention.getSnapshot().map(wait => wait.sessionId), ['b', 'a']);
  assert.equal(attention.getSnapshot()[0], old);
  const unchanged = attention.getSnapshot();
  set(['b', 'approval', 'old'], ['a', 'question', 'q'], ['idle']);
  assert.equal(attention.getSnapshot(), unchanged);
  time = 3000;
  set(['b', 'plan-review', 'new'], ['a', 'question', 'q']);
  assert.deepEqual(attention.getSnapshot().map(wait => [wait.key, wait.since]), [['q', 2000], ['new', 3000]]);
  attention.open(old, 'b', () => assert.fail('a stale row must not open a session'));
  dispose();
  assert.deepEqual(attention.getSnapshot(), []);
});

test('task inbox shows waits from folded branches, opens exact native cards, and removes answered items', async () => {
  const virtualConsole = new VirtualConsole();
  // The existing panel stylesheet uses CSS nesting, which JSDOM cannot parse.
  virtualConsole.on('jsdomError', error => { if (error.type !== 'css parsing') throw error; });
  const dom = new JSDOM('<div id="app"></div><div id="conversation"></div>', { virtualConsole });
  const previous = { window: globalThis.window, document: globalThis.document, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
  dom.window.HTMLElement.prototype.getClientRects = () => [{}];
  dom.window.HTMLElement.prototype.scrollIntoView = function () { this.dataset.scrolled = 'true'; };
  const { attention, dispose, set } = statusFixture();
  const root = createRoot(document.querySelector('#app'));
  const parent = { id: 'lead', label: '主会话', subagent: false, children: [] };
  const child = { id: 'child', label: '折叠子会话', subagent: false, parentId: 'lead', children: [] };
  const team = { id: 'team', label: '队员', subagent: true, openable: true, subagentMode: 'continuable', parentId: 'lead', children: [] };
  const snapshot = {
    nodes: new Map([['lead', parent], ['child', child], ['team', team]]),
    parents: new Map([['child', 'lead'], ['team', 'lead']]),
    aliases: new Map([['team', '执行队员']]),
    hiddenSessions: new Set(['hidden']), expansion: new Map([['lead', false]]),
  };
  const tree = { subscribe: () => () => {}, getSnapshot: () => snapshot };
  const useSessions = selector => selector({ byId: { lead: { displayTitle: '主会话' } } });
  const targets = [];
  const attrs = { approval: 'data-approval-key', question: 'data-question-key', 'plan-review': 'data-plan-review-key' };
  const select = target => {
    targets.push(target);
    const sessionId = typeof target === 'string' ? target : target.childSessionId;
    const wait = attention.getSnapshot().find(row => row.sessionId === sessionId);
    document.querySelector('#conversation').innerHTML = `<div data-sessivra-pane><div data-conversation-session="${sessionId}"><div ${attrs[wait.kind]}="${wait.key}"></div></div></div>
      <div data-conversation-session="${sessionId}"><div ${attrs[wait.kind]}="wrong"></div>
      <div ${attrs[wait.kind]}="${wait.key}">${wait.kind === 'question' ? '<textarea></textarea>' : '<button>原生处理</button>'}</div></div>`;
  };
  const ok = value => ({ ok: true, value });
  const api = { participants: async () => ok([]), list: async () => ok({ items: [], attention: [], total: 0 }) };
  const click = async button => act(async () => button.click());
  const rows = () => [...document.querySelectorAll('[aria-label="会话等待"] button')];
  try {
    set(['child', 'approval', 'a'], ['team', 'question', 'q'], ['hidden', 'approval', 'h'], ['lead', 'plan-review', 'p']);
    await act(async () => root.render(React.createElement(TaskPanel, {
      api, open: () => {}, renderMarkdown: text => text,
      sessionAttention: React.createElement(SessionAttention, { attention, tree, useSessions, select }),
    })));
    assert.equal(rows().length, 3);
    assert.match(document.querySelector('[aria-label="会话等待"]').textContent, /折叠子会话.*主会话.*等待工具授权/);
    for (const [label, key, attribute] of [['等待工具授权','a','data-approval-key'], ['等待回答','q','data-question-key'], ['等待方案确认','p','data-plan-review-key']]) {
      await click(rows().find(row => row.textContent.includes(label)));
      const exact = document.querySelector(`[data-scrolled][${attribute}="${key}"]`);
      assert.ok(exact, 'the exact request is scrolled into view');
      assert.equal(exact.closest('[data-sessivra-pane]'), null);
      assert.ok(exact.contains(document.activeElement));
    }
    assert.deepEqual(targets, ['child', { childSessionId: 'team', parentSessionId: 'lead', mode: 'continuable' }, 'lead']);
    await act(async () => set(['lead', 'plan-review', 'p']));
    assert.equal(rows().length, 1);
    await act(async () => set());
    assert.equal(rows().length, 0);
  } finally {
    await act(async () => root.unmount());
    dispose();
    dom.window.close();
    Object.assign(globalThis, previous);
  }
});
