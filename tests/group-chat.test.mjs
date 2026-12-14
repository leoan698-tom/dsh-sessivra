import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import RemoteAccess from '@deepseek-ai/dsh-api-remote-access';
import { host } from './fixture.mjs';
import { until } from './support/tasks-host.mjs';
import * as Plugin from '../dist/index.js';
import { LocalCli } from '../dist/local-cli.js';
import { cliChatTurn } from '../dist/cli-chat-wire.js';
import { groupMessagePreview, parseGroupMentions } from '../dist/group-chat-contract.js';
import { GroupChatPanel } from '../dist/group-chat-panel.js';

test('group message previews strip Markdown and preserve snake_case', () => {
  assert.equal(groupMessagePreview({ status: 'completed', content: '**共识**：保留 `dsh_sessivra` 字段' }),
    '共识：保留 dsh_sessivra 字段');
});

const names = ['codex', 'codex-pro', 'Claude', 'Claude 架构师', 'Claude Code'];
const parse = text => parseGroupMentions(text, names.map((nickname, i) => ({ id: String(i), nickname })));

test('broadcast mentions respect word boundaries and ignore email addresses', () => {
  for (const token of ['@全体成员', '@全体', '@all']) {
    assert.deepEqual(parse('请 ' + token + '，发言'), { mentionAll: true, memberIds: [] });
  }
  assert.deepEqual(parse('dev@all.com'), { mentionAll: false, memberIds: [] });
});

test('mentions take the longest nickname, support brackets and preserve unique encounter order', () => {
  assert.deepEqual(parse('@codex-pro @codex @codex-pro'), { mentionAll: false, memberIds: ['1', '0'] });
  assert.deepEqual(parse('@[Claude 架构师]、@Claude Code'), { mentionAll: false, memberIds: ['3', '4'] });
});

const providers = ['claude', 'codex', 'grok', 'agy'];
const seat = (nickname, extra = {}) => ({ nickname, backend: 'cli', provider: 'codex', ...extra });
const replies = room => room.messages.filter(m => m.senderKind === 'member');

async function setup(t, respond = ({ bridge }) => bridge.write('收到')) {
  const calls = [];
  t.mock.method(cliChatTurn, 'codex', async (_exe, cwd, previous, prompt, bridge, signal, options) => {
    const name = /你是：([^。]+)/.exec(prompt)?.[1];
    const call = { name, cwd, previous, prompt, bridge, signal, options };
    calls.push(call);
    await bridge.session(previous ?? 'session-' + name);
    await respond(call);
  });
  const h = await host(undefined, Plugin);
  t.after(() => h.close());
  const panel = (method, args = {}) => h.ctx.typertGateway.invoke({
    namespace: 'sessivraTaskPanel', method, args, peer: h.peer,
  });
  const invoke = (method, input, peer = h.peer) => h.ctx.typertGateway.invoke({
    namespace: 'sessivraGroupChat', method, peer,
    args: method === 'catalog' ? { query: input ?? {} } : input === undefined ? {} : { input },
  });
  const configure = (provider, enabled) => panel('configureCli', {
    input: { provider, enabled, executable: process.execPath, timeoutSeconds: 30 },
  });
  const create = (initialMembers, policy = {}) => invoke('createRoom', {
    name: '研讨群', initialMembers, policy: { workspaceCwd: h.root, freeDiscussionRounds: 0, ...policy },
  });
  const get = roomId => invoke('getRoom', { roomId });
  async function idle(roomId) {
    let room;
    await until(async () => {
      room = await get(roomId);
      return room.activeRun === null;
    }, 'group run did not finish');
    for (const m of replies(room)) assert.notEqual(m.status, 'failed', m.error);
    return room;
  }
  async function send(roomId, content, authorizeWrite = false) {
    await invoke('sendMessage', { roomId, content, authorizeWrite });
    return idle(roomId);
  }
  await configure('codex', true);
  return { h, calls, invoke, configure, create, get, send, idle,
    runtime: async () => (await panel('cliRoutingView')).runtime };
}

test('the group service enforces ownership even when gateway access is granted', async t => {
  const { h, invoke } = await setup(t);
  const peer = { ...h.peer, principal: { kind: 'untrusted' } };
  await assert.rejects(invoke('listRooms', undefined, peer), /access denied/);
  // Exercise the service guard separately from the gateway's default denial.
  t.mock.method(RemoteAccess.prototype, 'decide', () => ({ kind: 'allow' }));
  await assert.rejects(invoke('createRoom', { name: '越权' }, peer), /GROUP_CHAT_OWNER_REQUIRED/);
  assert.deepEqual(await invoke('listRooms'), []);
});

test('catalog joins probed CLI models and host adapter models and bootstraps ready defaults', async t => {
  // Keep real LocalCli configuration, cache, enablement and model registration.
  // Only the machine-dependent probe is replaced.
  t.mock.method(LocalCli.prototype, 'detect', async function (provider) {
    this.recordCapabilities(provider, { models: [{ id: provider + '-model', name: provider + ' Pro' }] });
    return { provider, installed: true, auth: 'signed-in', version: '1', dispatchConfigured: false };
  });
  const { h, invoke, configure } = await setup(t);
  h.adapter.listModels = async provider => [{ provider, id: 'fixture', name: '宿主模型' }];
  for (const provider of providers) await configure(provider, false);
  const catalog = await invoke('catalog', { refresh: true });
  assert.equal(catalog.canEnableInstalledClis, true);
  for (const provider of providers) {
    const options = catalog.options.filter(o => o.backend === 'cli' && o.provider === provider);
    assert.ok(options.some(o => !o.model && o.status === 'not-enabled'));
    assert.ok(options.some(o => o.model === provider + '-model' && o.modelLabel === provider + ' Pro'));
  }
  const hosted = catalog.options.filter(o => o.backend === 'host-llm');
  assert.deepEqual(hosted.map(o => [o.provider, o.model, o.status]), [['synthetic-free', 'fixture', 'ready']]);
  const enabled = await invoke('enableClis');
  assert.equal(enabled.canEnableInstalledClis, false);
  assert.equal(enabled.options.length, catalog.options.length);
  assert.ok(enabled.options.every(o => o.status === 'ready'));
  const room = await invoke('createRoom', { name: '订阅群', quickBootstrap: true });
  const cli = room.members.filter(m => m.backend === 'cli');
  assert.deepEqual(cli.map(m => m.provider).sort(), [...providers].sort());
  assert.ok(cli.every(m => !m.model && !m.muted));
  assert.deepEqual(room.members.filter(m => m.backend === 'host-llm').map(m => [m.provider, m.model]),
    [['synthetic-free', 'fixture']]);
});

test('room governance isolates histories and dispatches by nickname, default trigger and mute state', async t => {
  const { create, invoke, calls, send, get } = await setup(t);
  const { id: roomId, members } = await create([
    seat('甲', { roleTitle: '架构师', persona: '先列依赖' }),
    seat('乙', { roleTitle: '评审员', persona: '检查边界' }),
  ], { defaultTrigger: 'mentioned-only' });
  const other = await create([seat('丙')]);
  await invoke('updateRoom', { roomId, name: '设计群', announcement: '只谈接口', pinned: true });
  assert.deepEqual((await invoke('listRooms')).map(r => r.id), [roomId, other.id]);
  assert.equal((await get(roomId)).name, '设计群');
  assert.equal(replies(await send(roomId, '记录背景')).length, 0);
  assert.deepEqual(replies(await send(roomId, '@甲 点名')).map(m => m.senderId), [members[0].id]);
  assert.match(calls[0].prompt, /群公告：只谈接口/);
  assert.match(calls[0].prompt, /你是：甲。职责：架构师。角色设定：先列依赖/);
  await send(roomId, '@全体 请评审');
  assert.deepEqual(calls.slice(1).map(c => c.name).sort(), ['甲', '乙'].sort());
  assert.match(calls.find(c => c.name === '乙').prompt, /你是：乙。职责：评审员。角色设定：检查边界/);
  await invoke('updateRoom', { roomId, policy: { defaultTrigger: 'all-active' } });
  await send(roomId, '都说说');
  assert.deepEqual(calls.slice(3).map(c => c.name).sort(), ['甲', '乙'].sort());
  await invoke('updateMember', { roomId, memberId: members[1].id, muted: true });
  await send(roomId, '@全体 再来');
  const muted = await send(roomId, '@乙 请回应');
  assert.deepEqual(calls.slice(5).map(c => c.name), ['甲']);
  assert.equal(muted.messages.at(-1).senderKind, 'system');
  assert.match(muted.messages.at(-1).content, /乙.*禁言/);
  assert.deepEqual((await get(other.id)).messages, []);
  await send(other.id, '保留此记录');
  await invoke('clearMessages', { roomId });
  assert.deepEqual((await get(roomId)).messages, []);
  assert.equal((await get(other.id)).messages[0].content, '保留此记录');
  assert.equal((await invoke('deleteRoom', { roomId })).deleted, true);
  assert.deepEqual((await invoke('listRooms')).map(r => r.id), [other.id]);
  await assert.rejects(get(roomId), /GROUP_ROOM_NOT_FOUND/);
});

test('recall sends a warm tombstone, omits cold history and respects the chosen summarizer', async t => {
  const { create, invoke, calls, send, idle } = await setup(t);
  const { id: roomId, members } = await create([seat('甲'), seat('乙')]);
  const original = (await send(roomId, '@甲 撤回前的唯一文本')).messages[0];
  const recalled = await invoke('recallMessage', { roomId, messageId: original.id });
  assert.equal(recalled.messages[0].status, 'recalled');
  await send(roomId, '@甲 继续');
  assert.equal(calls[1].previous, 'session-甲');
  assert.ok(calls[1].prompt.includes('[已撤回消息 seq=#' + original.seq + '：'));
  await invoke('summarize', { roomId, memberId: members[1].id, focus: '剩余风险' });
  const summary = (await idle(roomId)).messages.at(-1);
  assert.deepEqual([summary.roundKind, summary.senderId, summary.status], ['summary', members[1].id, 'completed']);
  assert.match(calls[2].prompt, /重点：剩余风险/);
  assert.match(calls[2].prompt, /@甲 继续/);
  for (const call of calls.slice(1)) assert.doesNotMatch(call.prompt, /撤回前的唯一文本/);
});

test('only membership changes after creation add system messages', async t => {
  const { create, invoke } = await setup(t);
  const { id: roomId, messages } = await create([seat('甲')]);
  assert.deepEqual(messages, []);
  const joined = await invoke('addMember', { roomId, ...seat('乙', { roleTitle: '评审员' }) });
  const removed = await invoke('removeMember', { roomId, memberId: joined.members.at(-1).id });
  assert.deepEqual(removed.messages.map(m => [m.senderKind, m.content]), [
    ['system', '群主邀请「乙（评审员）」加入了群聊'],
    ['system', '群主将「乙」移出了群聊'],
  ]);
});

test('room preview follows reasoning-only streaming and recall', async t => {
  const { create, invoke, get } = await setup(t, async ({ bridge, signal }) => {
    bridge.reasoning('分析问题');
    if (!signal.aborted) await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
  });
  const { id: roomId } = await create([seat('甲')]);
  await invoke('sendMessage', { roomId, content: '@甲 请分析' });
  await until(async () => (await get(roomId)).messages.at(-1)?.reasoning, 'reasoning never started');
  const preview = async () => (await invoke('listRooms'))[0].lastMessagePreview.text;
  assert.equal(await preview(), '思考中…');
  const last = (await get(roomId)).messages.at(-1);
  await invoke('recallMessage', { roomId, messageId: last.id });
  assert.equal(await preview(), '消息已撤回');
});

test('failed partial replies stay visible but are excluded from peer and summary prompts', async t => {
  const { create, invoke, get, calls } = await setup(t, ({ name, bridge }) => {
    if (name === '甲') {
      bridge.write('失败的半截内容');
      throw new Error('模拟中断');
    }
    bridge.write('正常回复');
  });
  const { id: roomId, members } = await create([seat('甲'), seat('乙'), seat('丙')]);
  const wait = () => until(async () => !(await get(roomId)).activeRun, 'group run did not finish');
  await invoke('sendMessage', { roomId, content: '@甲 初始问题' });
  await wait();
  const failed = replies(await get(roomId))[0];
  assert.equal(failed.status, 'failed');
  assert.equal(failed.content, '失败的半截内容');
  await invoke('sendMessage', { roomId, content: '@乙 继续' });
  await wait();
  await invoke('summarize', { roomId, memberId: members[2].id });
  await wait();
  assert.deepEqual(calls.map(c => c.name), ['甲', '乙', '丙']);
  for (const { prompt } of calls.slice(1)) {
    assert.match(prompt, /初始问题/);
    assert.doesNotMatch(prompt, /失败的半截内容/);
  }
  assert.match(calls[2].prompt, /正常回复/);
});

test('only manual discussion reports when every member passes', async t => {
  const { create, send, invoke, idle, calls } = await setup(t, ({ prompt, bridge }) =>
    bridge.write(prompt.includes('当前是群内自由讨论') ? '[PASS]' : '初步意见'));
  const { id: roomId } = await create([seat('甲'), seat('乙')], { freeDiscussionRounds: 1 });
  const automatic = await send(roomId, '@全体成员 评议');
  assert.equal(calls.length, 4);
  assert.deepEqual(automatic.messages.map(m => m.content), ['@全体成员 评议', '初步意见', '初步意见']);
  await invoke('continueDiscussion', { roomId, rounds: 1 });
  const manual = await idle(roomId);
  assert.equal(calls.length, 6);
  assert.deepEqual(manual.messages.slice(automatic.messages.length).map(m => [m.senderKind, m.status, m.content]),
    [['system', 'completed', '本轮自由评议结束，未禁言成员均无补充意见']]);
});

test('all peers passing ends a two-round discussion without bubbles, then one manual wave runs', async t => {
  let manual = false;
  let extend = false;
  const { create, calls, send, invoke, idle } = await setup(t, ({ prompt, bridge, name }) => {
    if (!prompt.includes('当前是群内自由讨论')) return bridge.write('建议增加校验');
    if (manual) return bridge.write('补充边界条件');
    if (extend && name === '甲') return bridge.write('补充一条建议');
    bridge.reasoning('没有新增意见');
    for (const part of ['[', 'PA', 'SS', ']']) bridge.write(part);
  });
  const { id: roomId } = await create([seat('甲'), seat('乙'), seat('丙')], { freeDiscussionRounds: 2 });
  const first = await send(roomId, '@甲 请提案');
  assert.deepEqual(calls.map(c => c.name), ['甲']);
  assert.deepEqual(first.messages.map(m => m.content), ['@甲 请提案', '建议增加校验']);
  const namesOf = wave => wave.map(c => c.name).sort();
  const all = ['甲', '乙', '丙'].sort();
  await send(roomId, '@甲 @乙 讨论');
  assert.deepEqual(namesOf(calls.slice(1, 3)), ['甲', '乙'].sort());
  assert.deepEqual(namesOf(calls.slice(3)), ['甲', '乙'].sort());
  const broadcast = await send(roomId, '@全体成员 评审');
  assert.deepEqual(namesOf(calls.slice(5, 8)), all);
  assert.deepEqual(namesOf(calls.slice(8)), all);
  for (const { prompt } of calls.slice(8)) {
    assert.match(prompt, /自由讨论第 1\/2 轮/);
    assert.match(prompt, /建议增加校验/);
  }
  assert.equal(broadcast.messages.filter(m => m.roundKind === 'discussion').length, 0);
  extend = true;
  const extended = await send(roomId, '@全体成员 再议');
  const second = calls.filter(c => c.prompt.includes('自由讨论第 2/2 轮'));
  assert.deepEqual(namesOf(second), ['乙', '丙'].sort());
  assert.deepEqual(extended.messages.filter(m => m.roundKind === 'discussion').map(m => m.content), ['补充一条建议']);
  manual = true;
  const before = calls.length;
  await invoke('continueDiscussion', { roomId, rounds: 1 });
  const next = await idle(roomId);
  assert.deepEqual(namesOf(calls.slice(before)), all);
  const wave = next.messages.slice(extended.messages.length);
  assert.deepEqual(wave.map(m => m.senderName).sort(), ['甲', '乙', '丙'].sort());
  assert.ok(wave.every(m => m.roundKind === 'discussion' && m.roundNumber === 1 && m.content === '补充边界条件'));
});

async function streamUntilStopped({ bridge, name, signal }) {
  bridge.write('部分回答-' + name);
  if (!signal.aborted) await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
  bridge.write('迟到的续写');
}

test('a new owner turn interrupts the current run and ignores late stream output', async t => {
  const { create, invoke, get, send, calls } = await setup(t, call =>
    call.prompt.includes('新问题') ? call.bridge.write('新回答') : streamUntilStopped(call));
  const { id: roomId } = await create([seat('甲')]);
  await invoke('sendMessage', { roomId, content: '旧问题' });
  await until(async () => replies(await get(roomId))[0]?.status === 'streaming', 'first stream never started');
  const room = await send(roomId, '新问题');
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(calls.length, 2);
  assert.deepEqual(room.messages.map(m => [m.content, m.status]), [
    ['旧问题', 'completed'], ['部分回答-甲', 'stopped'], ['新问题', 'completed'], ['新回答', 'completed'],
  ]);
});

test('member stop leaves its peer streaming and room stop preserves both partial answers', async t => {
  const { create, invoke, get, calls, runtime } = await setup(t, streamUntilStopped);
  const { id: roomId, members: [a, b] } = await create([seat('甲'), seat('乙')]);
  await invoke('sendMessage', { roomId, content: '各自作答' });
  await until(async () => replies(await get(roomId)).filter(m => m.status === 'streaming').length === 2,
    'both streams must start before stopping');
  const one = await invoke('stop', { roomId, memberId: a.id });
  assert.deepEqual(one.activeRun.activeMemberIds, [b.id]);
  assert.equal(calls.find(c => c.name === '甲').signal.aborted, true);
  assert.equal(calls.find(c => c.name === '乙').signal.aborted, false);
  assert.equal(replies(one).find(m => m.senderId === a.id).status, 'stopped');
  assert.equal(replies(one).find(m => m.senderId === b.id).status, 'streaming');
  await invoke('stop', { roomId });
  await until(async () => (await runtime()).activeByProvider.codex === 0, 'CLI streams did not drain');
  assert.ok(calls.every(c => c.signal.aborted));
  const stopped = await get(roomId);
  assert.equal(stopped.activeRun, null);
  assert.equal(replies(stopped).length, 2);
  for (const m of replies(stopped)) {
    assert.equal(m.status, 'stopped');
    assert.equal(m.content, '部分回答-' + m.senderName);
  }
});

test('read-only seats overlap in the same workspace without a write lock or Bash approval', async t => {
  const gate = Promise.withResolvers();
  const { create, invoke, idle, calls, runtime } = await setup(t, async call => {
    call.approved = await call.bridge.approve('Bash', 'rm');
    await gate.promise;
    call.bridge.write('只读完成');
  });
  const { id: roomId } = await create([seat('甲'), seat('乙')]);
  try {
    await invoke('sendMessage', { roomId, content: '并行检查' });
    await until(() => calls.filter(c => c.approved !== undefined).length === 2, 'read-only turns serialized');
    const stats = await runtime();
    assert.equal(stats.activeByProvider.codex, 2);
    assert.deepEqual(stats.cwdLocks, []);
    assert.equal(calls[0].cwd, calls[1].cwd);
    for (const c of calls) {
      assert.equal(c.options.mode, 'plan');
      assert.equal(c.approved, false);
    }
  } finally {
    gate.resolve();
  }
  const room = await idle(roomId);
  assert.equal(replies(room).length, 2);
  assert.ok(replies(room).every(m => !m.writeAuthorized && m.status === 'completed'));
});

test('explicitly authorized writers queue on the workspace mutex and one-turn access expires', async t => {
  const gate = Promise.withResolvers();
  const events = [];
  const { create, invoke, idle, calls, runtime, send } = await setup(t, async call => {
    events.push('start-' + call.name);
    call.approved = await call.bridge.approve('Bash', 'echo ok');
    await gate.promise;
    call.bridge.write(call.approved ? '+++ b/src/' + call.name + '.ts\n' : '只读');
    events.push('end-' + call.name);
  });
  const { id: roomId } = await create([seat('甲', { allowWorkspaceWrite: true }), seat('乙')]);
  try {
    await invoke('sendMessage', { roomId, content: '@甲 @乙 各改一处', authorizeWrite: true });
    await until(async () => calls.length > 0 && (await runtime()).cwdLocks.some(lock => lock.waiters === 1),
      'expected one active writer and a second waiting on the same workspace');
    assert.equal(calls.length, 1);
  } finally {
    gate.resolve();
  }
  const room = await idle(roomId);
  assert.equal(room.messages[0].writeAuthorized, true);
  assert.equal(calls.length, 2);
  assert.deepEqual(events, calls.flatMap(c => ['start-' + c.name, 'end-' + c.name]));
  assert.equal(calls[0].cwd, calls[1].cwd);
  for (const c of calls) {
    assert.equal(c.options.mode, undefined);
    assert.equal(c.approved, true);
    const message = replies(room).find(m => m.senderName === c.name);
    assert.equal(message.writeAuthorized, true);
    assert.deepEqual(message.changedFiles, ['src/' + c.name + '.ts']);
  }
  assert.deepEqual((await runtime()).cwdLocks, []);
  await send(roomId, '@乙 再检查');
  assert.equal(calls[2].options.mode, 'plan');
  assert.equal(calls[2].approved, false);
  await send(roomId, '@甲 继续修改');
  assert.equal(calls[3].options.mode, undefined);
  assert.equal(calls[3].approved, true);
});

test('GroupChatPanel bootstraps, mentions, guards IME Enter and handles stop, recall and mute', async () => {
  const dom = new JSDOM('<div id="app"></div>', { pretendToBeVisual: true });
  const { window } = dom;
  const { document } = window;
  const globals = {
    window, document, FormData: window.FormData, navigator: window.navigator, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
  };
  const saved = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const calls = [];
  const roomId = 'room';
  const memberId = 'member';
  const member = seat('小码', { id: memberId, muted: false, allowWorkspaceWrite: false, avatarTone: 'blue' });
  let room;
  const ok = value => ({ ok: true, value });
  const api = {
    catalog: async function (query) {
      assert.equal(arguments.length, 1, 'Cordis client-api descriptors with optional params still require 1 argument');
      assert.deepEqual(query, {});
      return ok({ options: [
        { key: 'a', providerLabel: 'Claude', modelLabel: 'A', status: 'signed-out', statusNote: '请登录', efforts: [] },
        { key: 'b', providerLabel: 'Codex', modelLabel: 'B', status: 'rate-limited', efforts: [] },
        { key: 'c', providerLabel: 'Codex', modelLabel: 'C', status: 'ready', efforts: [] },
      ], canEnableInstalledClis: false });
    },
    listRooms: async () => ok(room ? [{ ...room, memberCount: room.members.length, workspaceCwd: null }] : []),
    getRoom: async () => ok(room),
    async createRoom(input) {
      calls.push(['create', input]);
      room = {
        id: roomId, name: input.name, announcement: '', members: [member], messages: [],
        policy: { defaultTrigger: 'all-active', freeDiscussionRounds: 0, workspaceCwd: null },
        activeRun: null, pinned: false, revision: 1, updatedAt: 1, createdAt: 1,
      };
      return ok(room);
    },
    async sendMessage(input) {
      calls.push(['send', input]);
      room = {
        ...room,
        messages: [{ id: 'msg', seq: 1, senderKind: 'owner', senderId: 'owner', senderName: '群主',
          content: input.content, status: 'completed', mentions: [memberId], createdAt: 1, updatedAt: 1 },
          { id: 'answer', seq: 2, senderKind: 'member', senderId: memberId, senderName: member.nickname,
            content: '', reasoning: '分析', status: 'streaming', mentions: [], createdAt: 2, updatedAt: 2 }],
        activeRun: { runId: 'run', phase: 'direct', round: 0, maxRounds: 0,
          activeMemberNames: [member.nickname], activeMemberIds: [memberId], startedAt: 1 },
      };
      return ok(room);
    },
    async stop(input) {
      calls.push(['stop', input]);
      room = { ...room, activeRun: null, messages: [room.messages[0], { ...room.messages[1], status: 'stopped' }] };
      return ok(room);
    },
    async summarize(input) {
      const failed = !calls.some(([method]) => method === 'summarize');
      calls.push(['summarize', input]);
      const seq = room.messages.length + 1;
      room = { ...room, messages: [...room.messages, { id: 'summary-' + seq, seq, senderKind: 'member',
        senderId: input.memberId, senderName: member.nickname, content: failed ? '' : '总结完成',
        roundKind: 'summary', status: failed ? 'failed' : 'completed' }] };
      return ok(room);
    },
    async updateRoom(input) {
      calls.push(['settings', input]);
      room = { ...room, pinned: input.pinned, policy: { ...room.policy, ...input.policy }, revision: room.revision + 1 };
      return ok(room);
    },
    async removeMember(input) {
      calls.push(['remove', input]);
      room = { ...room, members: room.members.filter(m => m.id !== input.memberId) };
      return ok(room);
    },
    async clearMessages(input) {
      calls.push(['clear', input]);
      room = { ...room, messages: [] };
      return ok(room);
    },
    async recallMessage(input) {
      calls.push(['recall', input]);
      room = { ...room, messages: [{ ...room.messages[0], status: 'recalled' }] };
      return ok(room);
    },
    async updateMember(input) {
      calls.push(['update', input]);
      room = { ...room, members: [{ ...member, muted: input.muted }] };
      return ok(room);
    },
  };
  const button = label => {
    const el = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === label);
    assert.ok(el, 'missing button ' + label);
    return el;
  };
  const click = label => act(async () => { button(label).click(); });
  let root;
  try {
    for (const [key, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
    const { createRoot } = await import('react-dom/client');
    root = createRoot(document.getElementById('app'));
    await act(async () => { root.render(React.createElement(GroupChatPanel, { api })); });
    await click('一键拉起本机已订阅模型建群');
    assert.deepEqual(calls, [['create', { name: '多模型研讨群', quickBootstrap: true }]]);
    assert.equal(document.querySelector('.gc-header h2').textContent, '多模型研讨群');
    const composer = document.querySelector('textarea.gc-composer-input');
    assert.ok(composer);
    await click('@小码');
    assert.equal(composer.value, '@小码 ');
    const enter = overrides => act(async () => {
      composer.dispatchEvent(new window.KeyboardEvent('keydown', {
        key: 'Enter', code: 'Enter', bubbles: true, cancelable: true,
        isComposing: false, keyCode: 13, ...overrides,
      }));
    });
    for (const guard of [{ isComposing: true }, { keyCode: 229 }, { shiftKey: true }]) {
      await enter(guard);
      assert.equal(calls.length, 1, JSON.stringify(guard));
      assert.equal(composer.value, '@小码 ');
    }
    await enter({});
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1], ['send', { roomId, content: '@小码', replyToMessageId: undefined, authorizeWrite: false }]);
    assert.equal(composer.value, '');
    assert.equal(document.querySelector('.gc-msg-owner .gc-meta-owner .gc-tag').textContent, '群主');
    const stream = document.querySelector('.gc-msg-member[data-status="streaming"]');
    assert.equal(stream.querySelector('.gc-actions .gc-danger').textContent, '停止此成员');
    assert.equal(window.getComputedStyle(stream.querySelector('.gc-actions')).opacity, '1');
    assert.match(document.body.textContent, /小码：思考中…/);
    await click('一键全群喊停');
    assert.deepEqual(calls.at(-1), ['stop', { roomId }]);
    assert.equal(document.querySelector('.gc-progress'), null);
    assert.equal(button('发送').previousElementSibling, button('继续自由评议 1 轮'));
    const trigger = document.querySelector('button[aria-haspopup="menu"]');
    await act(async () => { trigger.click(); });
    const menu = document.querySelector('[role="menu"]');
    assert.equal(menu.getAttribute('aria-label'), '选择总结成员');
    assert.equal(calls.some(([method]) => method === 'summarize'), false);
    await act(async () => { menu.querySelector('[role="menuitem"]').click(); });
    assert.deepEqual(calls.at(-1), ['summarize', { roomId, memberId }]);
    assert.equal(document.querySelector('[role="menu"]'), null);
    assert.ok(button('继续自由评议 1 轮'));
    const actions = document.querySelector('[data-status="failed"] .gc-actions');
    assert.equal(window.getComputedStyle(actions).opacity, '1');
    assert.doesNotMatch(actions.textContent, /@Ta 追问/);
    await click('重试总结');
    assert.deepEqual(calls.filter(([method]) => method === 'summarize').map(([, input]) => input),
      [{ roomId, memberId }, { roomId, memberId }]);
    assert.match(document.body.textContent, /总结完成/);
    assert.doesNotMatch(document.body.textContent, /继续自由评议 1 轮/);
    await click('撤回');
    assert.deepEqual(calls.at(-1), ['recall', { roomId, messageId: 'msg' }]);
    assert.match(document.body.textContent, /群主 的消息已撤回/);
    assert.match(document.body.textContent, /群主：消息已撤回/);
    await click('群管理');
    await click('+ 拉入订阅模型');
    const select = document.querySelector('dialog select[required]');
    assert.deepEqual([...select.querySelectorAll('optgroup')].map(g => g.label), ['Codex', 'Claude']);
    assert.deepEqual([...select.options].map(o => o.textContent), ['B · 限流冷却', 'C · 已就绪', 'A · 未登录']);
    assert.equal(select.value, 'c');
    await act(async () => {
      select.value = 'a';
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    assert.equal(document.querySelector('dialog .gc-warn[role="status"]').textContent,
      '当前模型状态为「未登录」（请登录），拉入后暂无法发言。');
    await click('关闭');
    for (const muted of [true, false]) {
      await click('禁言');
      assert.deepEqual(calls.at(-1), ['update', { roomId, memberId, muted }]);
      assert.equal(button('禁言').getAttribute('aria-pressed'), String(muted));
      assert.equal(button('禁言').classList.contains('gc-muted-toggle'), muted);
      assert.equal(document.querySelector('.gc-card[data-muted="true"] .gc-muted-badge')?.textContent, muted ? '已禁言' : undefined);
    }
    await click('点名总结');
    assert.match(document.body.textContent, /总结完成/);
    assert.doesNotMatch(document.body.textContent, /继续自由评议 1 轮/);
    const pinned = document.querySelector('input[name="pinned"]');
    assert.equal(pinned.parentElement.textContent, '置顶此群聊');
    await act(async () => { pinned.click(); });
    await click('保存群设置');
    assert.equal(calls.at(-1)[0], 'settings');
    assert.equal(calls.at(-1)[1].pinned, true);
    assert.equal(document.querySelector('input[name="pinned"]').checked, true);
    await click('删除本群');
    assert.ok(button('确认删除'));
    await click('取消');
    const before = calls.length;
    await click('移出');
    assert.equal(calls.length, before);
    await click('确认移出');
    assert.deepEqual(calls.at(-1), ['remove', { roomId, memberId }]);
    assert.equal(document.querySelector('.gc-card'), null);
    await click('清空记录');
    assert.equal(calls.length, before + 1);
    await click('确认清空');
    assert.deepEqual(calls.at(-1), ['clear', { roomId }]);
    assert.equal(document.querySelector('.gc-stream article'), null);

    await click('+ 新建群聊');
    assert.deepEqual([...document.querySelectorAll('dialog .gc-group > strong.gc-group-title')].map(el => el.textContent), ['Codex', 'Claude']);
    const signedOut = document.querySelector('dialog .gc-group input[name="model"][value="a"]');
    assert.equal(document.querySelector('dialog .gc-warn'), null);
    await act(async () => { signedOut.click(); });
    const warn = document.querySelector('dialog .gc-warn[role="status"]');
    assert.equal(warn.textContent, '已勾选未就绪模型，入群后需先登录或启用才能发言。');
    assert.equal(document.querySelector('dialog fieldset').contains(warn), false);
    await click('关闭');
    await click('+ 新建群聊');
    assert.equal(document.querySelector('dialog input[name="model"]:checked'), null);
    await click('关闭');
  } finally {
    try {
      if (root) await act(async () => { root.unmount(); });
    } finally {
      window.close();
      for (const [key, descriptor] of saved) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
    }
  }
});
