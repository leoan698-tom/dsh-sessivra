import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import LocalFs from '@deepseek-ai/dsh-fs-local';
import WorkingDirectory from '@deepseek-ai/dsh-working-directory';
import * as Persistence from '@deepseek-ai/dsh-session-persistence-jsonl';
import Query from '@deepseek-ai/dsh-session-query';
import Commands from '@deepseek-ai/dsh-commands';
import { host, value } from './fixture.mjs';
import { until } from './support/tasks-host.mjs';
import * as Plugin from '../dist/index.js';
import { cliMarker, createCliMentionSource } from '../dist/cli-mention.js';
import { wireSpawnHook } from '../dist/cli-chat-wire.js';
import { CliMcpHub, MCP_ALLOWED_TOOLS } from '../dist/cli-mcp-server.js';

const stdioScriptPath = fileURLToPath(new URL('../dist/cli-mcp-stdio.js', import.meta.url));

function lastAssistantText(agent) {
  const msg = agent.session.deriveMessages().filter(m => m.role === 'assistant').at(-1);
  if (!msg) return '';
  return msg.content.filter(p => p.type === 'text').map(p => p.text).join('');
}

function lastAssistantBlocks(agent) {
  return agent.session.deriveMessages().filter(m => m.role === 'assistant').at(-1)?.content ?? [];
}

async function userTurn(agent, text, extraBlocks = []) {
  agent.followup(createUserMessage({
    source: { kind: 'user' },
    content: [...extraBlocks, { type: 'text', text }],
  }));
  await agent.whenIdle();
  return lastAssistantText(agent);
}

const panelInvoke = (h, method, args = {}, peer = h.peer) =>
  h.ctx.typertGateway.invoke({ namespace: 'sessivraTaskPanel', method, args, peer });

const importInvoke = (h, method, args = {}, peer = h.peer) =>
  h.ctx.typertGateway.invoke({ namespace: 'sessivraImport', method, args, peer });

test('Desktop zero-YAML CLI enablement updates LlmAdapter models and blocks signed-out turns cleanly', async t => {
  const h = await host();
  t.after(() => h.close());

  let adapterUpdates = 0;
  h.ctx.on('llm/adapters-updated', () => { adapterUpdates += 1; });

  const outsider = { ...h.peer, principal: { kind: 'untrusted' } };
  await assert.rejects(
    panelInvoke(h, 'configureCli', { input: { provider: 'codex', enabled: true, executable: process.execPath } }, outsider),
    /PANEL_OWNER_REQUIRED|access denied/,
  );

  // Initially no CLI is enabled without YAML or UI toggle.
  assert.deepEqual(await panelInvoke(h, 'cliChatProviders'), []);
  assert.equal(h.ctx.tools.get('sessivra_external_cli'), undefined);

  // Enable Codex from the Desktop UI RPC without touching cordis.patch.yml.
  await panelInvoke(h, 'configureCli', {
    input: { provider: 'codex', enabled: true, executable: process.execPath, timeoutSeconds: 30 },
  });
  assert.ok(adapterUpdates >= 1);
  assert.deepEqual(await panelInvoke(h, 'cliChatProviders'), ['codex']);
  assert.ok(h.ctx.tools.get('sessivra_external_cli'));
  const details = await panelInvoke(h, 'cliDetails');
  const codexDetail = details.find(d => d.provider === 'codex');
  assert.equal(codexDetail.enabled, true);

  // Force cached status to signed-out via persisted status domain reload to verify signed-out guard.
  const statusFile = join(h.root, 'dsh_sessivra_local_cli_status.json');
  const saved = JSON.parse(await readFile(statusFile, 'utf8'));
  saved.global.rows = [
    { provider: 'claude', installed: true, auth: 'signed-in', version: '2.1.325', dispatchConfigured: false },
    { provider: 'codex', installed: true, auth: 'signed-out', version: '0.169.0', dispatchConfigured: true },
    { provider: 'grok', installed: false, auth: 'unknown', version: null, dispatchConfigured: false },
    { provider: 'agy', installed: true, auth: 'signed-in', version: '1.5.15', dispatchConfigured: false },
  ];
  saved.global.desktop = {
    claude: { enabled: false, executable: process.execPath, timeoutSeconds: 60, dispatchApproval: 'ask', concurrentWriteSeconds: 5 },
    codex: { enabled: true, executable: process.execPath, timeoutSeconds: 30, dispatchApproval: 'ask', concurrentWriteSeconds: 5 },
    agy: { enabled: false, executable: process.execPath, timeoutSeconds: 60, dispatchApproval: 'ask', concurrentWriteSeconds: 5 },
  };
  await writeFile(statusFile, JSON.stringify(saved));

  await h.plugin.dispose();
  h.plugin = await h.ctx.plugin(Plugin);

  const { agent } = await h.create('signed-out-guard');
  const reply = await userTurn(agent, cliMarker('codex') + ' Check repo status');
  assert.match(reply, /尚未登录 \*\*Codex\*\*[\s\S]*codex login/);

  // Enable all installed CLIs in one click.
  await panelInvoke(h, 'enableInstalledClis');
  const enabledAfterAll = await panelInvoke(h, 'cliChatProviders');
  assert.ok(enabledAfterAll.includes('claude') && enabledAfterAll.includes('codex') && enabledAfterAll.includes('agy'));
});

test('Approval timeout auto-declines without hanging, and elicitation/plan/reasoning flows work across Codex, Claude, and Agy', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 15, approvalTimeoutSeconds: 1 },
        claude: { executable: process.execPath, timeoutSeconds: 15 },
        agy: { executable: process.execPath, timeoutSeconds: 15 },
      },
    }),
  });
  t.after(() => h.close());

  let approvalBehavior = 'hang';
  h.ctx.provide('approval');
  h.ctx.set('approval', {
    request: async req => {
      if (approvalBehavior === 'hang') {
        await new Promise((_resolve, reject) => {
          req.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
        });
      }
      return approvalBehavior === 'allow' ? 'allowed-once' : 'rejected';
    },
  });

  let nextQuestionAnswer = '批准计划并执行';
  h.ctx.provide('userQuestions');
  h.ctx.set('userQuestions', {
    ask: async req => ({
      answers: req.questions.map(q => ({ id: q.id, selected: [nextQuestionAnswer] })),
    }),
  });

  // Codex mock app-server testing approval timeout + elicitation fallback + reasoning delta.
  const codexServerScript = `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const tid = 'codex-timeout-thread';
rl.on('line', line => {
  const msg = JSON.parse(line);
  const { id, method, result } = msg;
  if (method === 'initialize') send({ id, result: {} });
  if (method === 'thread/start' || method === 'thread/resume') send({ id, result: { thread: { id: tid } } });
  if (method === 'turn/start') {
    send({ id, result: { turn: { id: 'turn-1' } } });
    send({ method: 'item/reasoning/summaryTextDelta', params: { threadId: tid, delta: 'Thinking step 1.' } });
    send({ id: ' slow-approve', method: 'item/commandExecution/requestApproval', params: { threadId: tid, command: 'rm -rf build' } });
  }
  if (id === ' slow-approve') {
    const declined = result.decision === 'decline';
    send({ id: 'elicit-complex', method: 'mcpServer/elicitation/request', params: {
      threadId: tid,
      serverName: 'third-party-mcp',
      message: 'Fill complex form',
      requestedSchema: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'number' } } },
    } });
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'DECLINED=' + declined + ';' } });
  }
  if (id === 'elicit-complex') {
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'ELICIT=' + result.action } });
    send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
  }
});
`;
  await writeFile(join(h.root, 'app-server'), codexServerScript);

  const { agent: codexAgent } = await h.create('codex-timeout-session');
  const codexText = await userTurn(codexAgent, cliMarker('codex') + ' Run risky build cleanup');
  assert.match(codexText, /审批超时，已自动拒绝/);
  assert.match(codexText, /DECLINED=true;[\s\S]*ELICIT=decline/);
  const blocks = lastAssistantBlocks(codexAgent);
  assert.equal(blocks[0]?.type, 'reasoning');
  assert.match(blocks[0]?.text ?? '', /Thinking step 1\./);

  // Claude real stream-json child process via wireSpawnHook testing thinking_delta, ExitPlanMode (approve & reject), and Edit diff.
  const mockClaudePath = join(h.root, 'mock-claude.cjs');
  await writeFile(mockClaudePath, `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const sid = 'aaaaaaaa-bbbb-4ccc-addd-eeeeeeeeeeee';
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.type === 'user') {
    send({ type: 'system', subtype: 'init', session_id: sid, slash_commands: ['compact', 'review', 'vim', 'theme'] });
    send({ type: 'stream_event', event: { delta: { type: 'thinking_delta', thinking: 'Claude deep thought.' } } });
    send({
      type: 'control_request',
      request_id: 'plan-req-1',
      request: { subtype: 'can_use_tool', tool_name: 'ExitPlanMode', input: { plan: '1. Edit index.ts\\n2. Run tests' } },
    });
  }
  if (msg.type === 'control_response' && msg.response?.request_id === 'plan-req-1') {
    const res = msg.response.response;
    send({
      type: 'assistant',
      message: {
        content: [
          { type: 'tool_use', name: 'Edit', input: { file_path: 'src/a.ts', old_string: 'old()', new_string: 'new()' } },
          { type: 'text', text: 'PLAN_BEHAVIOR=' + res.behavior + (res.message ? ':' + res.message : '') },
        ],
      },
    });
    send({ type: 'result', subtype: 'success', is_error: false, session_id: sid, result: '' });
  }
});
rl.on('close', () => process.exit(0));
`);

  const origSpawn = wireSpawnHook.spawn;
  wireSpawnHook.spawn = (exe, args, opts) => {
    if (args.includes('stream-json')) {
      return origSpawn(process.execPath, [mockClaudePath, ...args], opts);
    }
    return origSpawn(exe, args, opts);
  };
  t.after(() => { wireSpawnHook.spawn = origSpawn; });

  const { agent: claudeAgent } = await h.create('claude-plan-session');
  nextQuestionAnswer = '批准计划并执行';
  const claudeApproved = await userTurn(claudeAgent, cliMarker('claude') + ' Propose a plan');
  assert.match(claudeApproved, /Claude Code · 待审阅计划/);
  assert.match(claudeApproved, /PLAN_BEHAVIOR=allow/);
  assert.match(claudeApproved, /~{3,}diff/);
  const claudeBlocks = lastAssistantBlocks(claudeAgent);
  assert.equal(claudeBlocks[0]?.type, 'reasoning');
  assert.match(claudeBlocks[0]?.text ?? '', /Claude deep thought\./);

  // Verify filtered slash commands recorded from Claude init (vim/theme excluded, compact/review kept).
  const cfg = await panelInvoke(h, 'cliSessionConfig', { sessionId: claudeAgent.id });
  assert.equal(cfg.activeProvider, 'claude');
  assert.ok(cfg.commands.some(c => c.name === 'compact'));
  assert.ok(!cfg.commands.some(c => c.name === 'vim'));

  // Reject plan on turn 2.
  nextQuestionAnswer = '需要先补充回滚方案';
  const claudeRejected = await userTurn(claudeAgent, 'Revise the plan');
  assert.match(claudeRejected, /PLAN_BEHAVIOR=deny:需要先补充回滚方案/);

  // ACP single-select elicitation conversion on Agy.
  await writeFile(join(h.root, 'acp'), `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
let promptId;
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { promptCapabilities: { image: false } } });
  if (msg.method === 'session/new' || msg.method === 'session/resume') send({ id: msg.id, result: { sessionId: 'agy-elicit-1' } });
  if (msg.method === 'session/prompt') {
    promptId = msg.id;
    send({ id: 'elicit-1', method: 'elicitation/create', params: {
      message: 'Pick target env',
      requestedSchema: { type: 'object', properties: { env: { type: 'string', enum: ['staging', 'prod'] } } },
    } });
  }
  if (msg.id === 'elicit-1') {
    send({ method: 'session/update', params: { sessionId: 'agy-elicit-1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'AGY_ENV=' + JSON.stringify(msg.result) } } } });
    send({ id: promptId, result: { stopReason: 'end_turn' } });
  }
});
`);
  nextQuestionAnswer = 'staging';
  const { agent: agyAgent } = await h.create('agy-elicit-session');
  const agyOut = await userTurn(agyAgent, cliMarker('agy') + ' Deploy check');
  assert.match(agyOut, /AGY_ENV=\{"action":"accept","content":\{"env":"staging"\}\}/);
});

test('Stop sends protocol interrupt and mid-turn Steer merges on Codex while Grok queues next turn', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
        grok: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
      },
    }),
  });
  t.after(() => h.close());

  const eventsFile = join(h.root, 'wire-events.jsonl');
  await writeFile(join(h.root, 'app-server'), `
const fs = require('node:fs');
const readline = require('node:readline');
const log = obj => fs.appendFileSync(${JSON.stringify(eventsFile)}, JSON.stringify(obj) + '\\n');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const tid = 'steer-codex-tid';
rl.on('line', line => {
  const msg = JSON.parse(line);
  log({ method: msg.method, params: msg.params });
  if (msg.method === 'initialize') send({ id: msg.id, result: {} });
  if (msg.method === 'thread/start' || msg.method === 'thread/resume') send({ id: msg.id, result: { thread: { id: tid } } });
  if (msg.method === 'turn/start') {
    const text = msg.params.input.map(i => i.text).join(' ');
    send({ id: msg.id, result: { turn: { id: 'turn-live' } } });
    if (text.includes('HOLD_FOR_CANCEL')) {
      send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'STARTED_CANCEL_TEST' } });
      return;
    }
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'INITIAL;' } });
  }
  if (msg.method === 'turn/steer') {
    send({ id: msg.id, result: {} });
    const extra = msg.params.input.map(i => i.text).join(' ');
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'STEERED=' + extra } });
    send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
  }
  if (msg.method === 'turn/interrupt') {
    send({ id: msg.id, result: {} });
    process.exit(0);
  }
});
`);

  const { agent } = await h.create('steer-and-stop');
  // 1. Mid-turn steer into active Codex turn.
  agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: cliMarker('codex') + ' Start work' }] }));
  await until(async () => {
    const raw = await readFile(eventsFile, 'utf8').catch(() => '');
    return raw.includes('"turn/start"');
  }, 'Codex turn/start should arrive');
  await delay(50);
  agent.steer(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Use strict mode' }] }));
  await agent.whenIdle();
  const allAssistant = agent.session.deriveMessages().filter(m => m.role === 'assistant')
    .map(m => m.content.filter(b => b.type === 'text').map(b => b.text).join('')).join('\n');
  assert.match(allAssistant, /INITIAL;STEERED=Use strict mode/);

  // 2. Stop sends turn/interrupt to Codex.
  agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'HOLD_FOR_CANCEL' }] }));
  await until(async () => {
    const raw = await readFile(eventsFile, 'utf8').catch(() => '');
    return raw.includes('HOLD_FOR_CANCEL');
  }, 'Codex cancel turn should start');
  await delay(50);
  agent.cancel({ kind: 'user' });
  await agent.whenIdle();
  const logged = await readFile(eventsFile, 'utf8');
  assert.match(logged, /"turn\/interrupt"/);

  // 3. Grok queues followup turns sequentially without mid-turn steer.
  let grokPrompts = 0;
  await writeFile(join(h.root, 'agent'), `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { authMethods: [{ id: 'cached_token' }], loadSession: true } });
  if (msg.method === 'authenticate' || msg.method === 'session/load') send({ id: msg.id, result: {} });
  if (msg.method === 'session/new') send({ id: msg.id, result: { sessionId: 'grok-q-1' } });
  if (msg.method === 'session/prompt') {
    const text = msg.params.prompt.map(p => p.text).join('');
    setTimeout(() => {
      send({ method: 'session/update', params: { sessionId: 'grok-q-1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_TURN:' + text } } } });
      send({ id: msg.id, result: { stopReason: 'end_turn' } });
    }, 80);
  }
});
`);
  const { agent: grokAgent } = await h.create('grok-queue-session');
  grokAgent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: cliMarker('grok') + ' First' }] }));
  grokAgent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Second' }] }));
  await grokAgent.whenIdle();
  const grokReplies = grokAgent.session.deriveMessages().filter(m => m.role === 'assistant');
  assert.equal(grokReplies.length, 2);
  void grokPrompts;
  assert.match(grokReplies[0].content.map(b => b.text ?? '').join(''), /GROK_TURN:First/);
  assert.match(grokReplies[1].content.map(b => b.text ?? '').join(''), /GROK_TURN:Second/);
});

test('Slash commands route per CLI, shadow global DSH /compact, and negotiate ACP fallbacks', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
        grok: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
      },
    }),
  });
  t.after(() => h.close());
  await h.ctx.plugin(Commands);

  let dshGlobalCompactRan = 0;
  h.ctx.commands.register({
    name: 'compact',
    description: 'Global DSH compact',
    handler: () => {
      dshGlobalCompactRan += 1;
      return { kind: 'success', text: 'DSH_COMPACTED' };
    },
  });

  const wireLog = join(h.root, 'slash-codex.jsonl');
  const seqFile = join(h.root, 'slash-seq.txt');
  await writeFile(seqFile, '0');
  await writeFile(join(h.root, 'app-server'), `
const fs = require('node:fs');
const readline = require('node:readline');
const log = o => fs.appendFileSync(${JSON.stringify(wireLog)}, JSON.stringify(o) + '\\n');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
let tid = 'codex-slash-1';
rl.on('line', line => {
  const msg = JSON.parse(line);
  log({ method: msg.method, params: msg.params });
  if (msg.method === 'initialize') send({ id: msg.id, result: {} });
  if (msg.method === 'skills/list') send({ id: msg.id, result: { data: [{ skills: [{ name: 'deploy-check' }] }] } });
  if (msg.method === 'thread/start') {
    const seq = Number(fs.readFileSync(${JSON.stringify(seqFile)}, 'utf8')) + 1;
    fs.writeFileSync(${JSON.stringify(seqFile)}, String(seq));
    tid = 'codex-slash-' + seq;
    send({ id: msg.id, result: { thread: { id: tid }, model: 'gpt-6.3-astra' } });
  }
  if (msg.method === 'thread/resume') {
    tid = msg.params.threadId;
    send({ id: msg.id, result: { thread: { id: tid }, model: 'gpt-6.3-astra' } });
  }
  if (msg.method === 'thread/compact/start') {
    send({ id: msg.id, result: {} });
    send({ method: 'thread/compacted', params: { threadId: tid } });
  }
  if (msg.method === 'review/start') {
    send({ id: msg.id, result: {} });
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'REVIEW_DONE' } });
    send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
  }
  if (msg.method === 'turn/start') {
    send({ id: msg.id, result: { turn: { id: 't1' } } });
    send({ method: 'item/agentMessage/delta', params: {
      threadId: tid,
      delta: 'TID=' + tid + ';EFFORT=' + (msg.params.effort || '') + ';MODE=' + (msg.params.collaborationMode?.mode || '')
        + ';PLAN_MODEL=' + (msg.params.collaborationMode?.settings?.model ?? 'null') + ';INPUT=' + JSON.stringify(msg.params.input),
    } });
    send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
  }
});
`);

  const { agent } = await h.create('slash-session');
  // Unbound DSH session still runs global DSH /compact.
  const unboundExec = await h.ctx.commands.execute(agent, '/compact', [], new AbortController().signal);
  assert.equal(unboundExec?.result.kind, 'success');
  assert.equal(dshGlobalCompactRan, 1);

  // Bind session to Codex.
  assert.match(await userTurn(agent, cliMarker('codex') + ' Hello Codex'), /TID=codex-slash-1/);

  // Now global DSH /compact is shadowed (returns undefined so composer dispatches to CLI).
  const shadowed = await h.ctx.commands.execute(agent, '/compact', [], new AbortController().signal);
  assert.equal(shadowed, undefined);
  assert.equal(dshGlobalCompactRan, 1);

  // /compact routes to thread/compact/start!
  await userTurn(agent, '/compact');
  assert.match(await readFile(wireLog, 'utf8'), /"thread\/compact\/start"/);

  // /review routes to review/start!
  assert.match(await userTurn(agent, '/review check security'), /REVIEW_DONE/);

  // Discovered skill /deploy-check routes as skill input; unadvertised /unknown_cmd is rejected cleanly.
  assert.match(await userTurn(agent, '/deploy-check staging'), /"type":"skill","name":"deploy-check"/);
  assert.match(await userTurn(agent, '/unknown_cmd'), /未下发指令|不支持/);

  // /plan and /effort update session settings and apply on next turn; /clear resets thread ID.
  assert.match(await userTurn(agent, '/plan'), /Plan（计划）|plan/i);
  assert.match(await userTurn(agent, '/effort high'), /推理强度已设为 \*\*high\*\*|high/i);
  const withSettings = await userTurn(agent, 'Apply plan');
  assert.match(withSettings, /EFFORT=high;MODE=plan/);
  assert.match(withSettings, /;PLAN_MODEL=gpt-6\.3-astra;/);

  assert.match(await userTurn(agent, '/clear'), /全新的外部会话|已重置/);
  assert.match(await userTurn(agent, 'Fresh start'), /TID=codex-slash-2/);

  // Grok capability fallback: loadSession=false & no sessionCapabilities.resume -> headless --resume fallback.
  await writeFile(join(h.root, 'agent'), `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { authMethods: [{ id: 'cached_token' }], loadSession: false, sessionCapabilities: {} } });
  if (msg.method === 'authenticate') send({ id: msg.id, result: {} });
  if (msg.method === 'session/new') send({ id: msg.id, result: { sessionId: '12345678-1234-4234-8234-1234567890ab' } });
  if (msg.method === 'session/prompt') {
    send({ method: 'session/update', params: { sessionId: '12345678-1234-4234-8234-1234567890ab', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_FIRST_ACP' } } } });
    send({ id: msg.id, result: { stopReason: 'end_turn' } });
  }
});
`);
  const origRunSpawn = wireSpawnHook.spawn;
  void origRunSpawn;
  const { agent: grokFallbackAgent } = await h.create('grok-cap-session');
  assert.match(await userTurn(grokFallbackAgent, cliMarker('grok') + ' First turn'), /GROK_FIRST_ACP/);
});

test('Four-source catalog import (Grok & Antigravity SQLite/JSONL) preserves rich blocks, binds continuation, syncs increments, and guards concurrent writes / missing cwd', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        grok: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct', concurrentWriteSeconds: 10 },
        agy: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
      },
    }),
  });
  t.after(() => h.close());
  await h.ctx.plugin(LocalFs);
  await h.ctx.plugin(WorkingDirectory);
  await h.ctx.plugin(Persistence, { root: join(h.root, 'native-sessions') });
  await h.ctx.plugin(Query);

  let selectedChoice = '另开新会话';
  h.ctx.provide('userQuestions');
  h.ctx.set('userQuestions', {
    ask: async req => ({
      answers: req.questions.map(q => ({ id: q.id, selected: [selectedChoice] })),
    }),
  });

  const projectDir = join(h.root, 'workspace-proj');
  await mkdir(projectDir, { recursive: true });

  // 1. Create Grok local session files (~/.grok/sessions/<encoded>/<uuid>/metadata.json + chat_history.jsonl)
  const grokHome = join(h.root, 'grok-home');
  const grokSid = '77777777-7777-4777-a777-777777777777';
  const grokSessionDir = join(grokHome, 'sessions', 'd--workspace-proj', grokSid);
  await mkdir(grokSessionDir, { recursive: true });
  await writeFile(join(grokSessionDir, 'metadata.json'), JSON.stringify({
    session_id: grokSid,
    title: 'Grok 架构排查',
    working_dir: projectDir,
    updated_at: '2026-11-20T12:00:00Z',
  }));
  const grokHistoryPath = join(grokSessionDir, 'chat_history.jsonl');
  await writeFile(grokHistoryPath, [
    JSON.stringify({ role: 'user', content: '请检查入口模块' }),
    JSON.stringify({ role: 'assistant', reasoning_content: '先扫描 src/index.ts', content: '入口模块正常', tool_calls: [{ function: { name: 'read_file', arguments: '{"path":"src/index.ts"}' } }] }),
  ].join('\n') + '\n');
  // Backdate mtime by 30s so normal continuation does not trigger concurrent-write guard yet.
  const oldDate = new Date(Date.now() - 30_000);
  await utimes(grokHistoryPath, oldDate, oldDate);

  // 2. Create Antigravity Desktop read-only SQLite + transcript.jsonl
  const agyDesktopHome = join(h.root, 'agy-desktop');
  const agySid = '88888888-8888-4888-a888-888888888888';
  const agyLogsDir = join(agyDesktopHome, 'brain', agySid, '.system_generated', 'logs');
  await mkdir(agyLogsDir, { recursive: true });
  const dbPath = join(agyDesktopHome, 'conversation_summaries.db');
  const db = new DatabaseSync(dbPath);
  db.exec('CREATE TABLE conversation_summaries (conversation_id TEXT PRIMARY KEY, title TEXT, preview TEXT, last_modified_time TEXT, workspace_uris TEXT, parent_conversation_id TEXT);');
  db.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?)').run(
    agySid, 'Agy 桌面会话', '预览摘要', '2026-11-20T12:00:00Z', JSON.stringify([projectDir]), '',
  );
  db.close();
  await writeFile(join(agyLogsDir, 'transcript.jsonl'), [
    JSON.stringify({ type: 'user_input', content: '分析性能瓶颈' }),
    JSON.stringify({ type: 'thought', content: '检查渲染耗时' }),
    JSON.stringify({ type: 'tool_call', content: { name: 'profile_render', output: '12ms' } }),
    JSON.stringify({ type: 'planner_response', content: { response: '定位到列表重绘' } }),
  ].join('\n') + '\n');

  // Preview & import Grok catalog session.
  const grokPreview = await importInvoke(h, 'preview', { query: { source: 'grok', scope: 'catalog', home: grokHome } });
  assert.equal(grokPreview.rows.length, 1);
  assert.equal(grokPreview.rows[0].sourceId, grokSid);
  const grokCommit = await importInvoke(h, 'commitCatalog', {
    token: grokPreview.token,
    keys: [grokPreview.rows[0].key],
    includeGlobalMemory: false,
  });
  assert.deepEqual(grokCommit.failures, []);
  const importedGrokDshId = grokCommit.sessions[0].id;

  // Verify rich reasoning + collapsible tool summary were imported into DSH events.
  {
    await using handle = await h.ctx.sessionPersistence.open(importedGrokDshId, 'read');
    const serialized = JSON.stringify((await handle.read()).events);
    assert.match(serialized, /先扫描 src\/index\.ts/);
    assert.match(serialized, /read\\\\?_file/);
  }

  // Incremental syncSession after external Grok appends a new turn!
  await writeFile(grokHistoryPath, [
    JSON.stringify({ role: 'user', content: '请检查入口模块' }),
    JSON.stringify({ role: 'assistant', reasoning_content: '先扫描 src/index.ts', content: '入口模块正常' }),
    JSON.stringify({ role: 'user', content: '外部终端追加问题' }),
    JSON.stringify({ role: 'assistant', content: '外部终端追加回答' }),
  ].join('\n') + '\n');
  const newerDate = new Date(Date.now() - 15_000);
  await utimes(grokHistoryPath, newerDate, newerDate);
  const syncRes = await importInvoke(h, 'syncSession', { id: importedGrokDshId });
  assert.equal(syncRes.addedMessages, 2);

  // Resume imported Grok session in DSH and verify it continues in-place with session/load(grokSid),
  // then test concurrent-write lock detection!
  let loadedSessionIds = [];
  await writeFile(join(projectDir, 'agent'), `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
let currentSid = '';
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { authMethods: [{ id: 'cached_token' }], loadSession: true } });
  if (msg.method === 'authenticate') send({ id: msg.id, result: {} });
  if (msg.method === 'session/load') {
    currentSid = msg.params.sessionId;
    send({ id: msg.id, result: {} });
  }
  if (msg.method === 'session/new') {
    currentSid = 'grok-forked-new-sid';
    send({ id: msg.id, result: { sessionId: currentSid } });
  }
  if (msg.method === 'session/prompt') {
    send({ method: 'session/update', params: { sessionId: currentSid, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'RESUMED_SID=' + currentSid } } } });
    send({ id: msg.id, result: { stopReason: 'end_turn' } });
  }
});
`);
  void loadedSessionIds;
  const { agent: resumedGrok } = await h.ctx.agents.resume({
    resumeSessionId: importedGrokDshId,
    agentOptions: { provider: 'synthetic-free', model: 'fixture' },
  });
  assert.match(await userTurn(resumedGrok, '在 DSH 中直接续聊'), new RegExp('RESUMED_SID=' + grokSid));

  // Simulate active external lock file -> prompts userQuestion -> forks into new external session!
  const lockPath = join(grokSessionDir, 'chat_history.jsonl.lock');
  await writeFile(lockPath, 'pid:12345');
  selectedChoice = '另开新会话';
  assert.match(await userTurn(resumedGrok, '并发锁测试'), /检测到外部并发写入[\s\S]*RESUMED_SID=grok-forked-new-sid/);
  await rm(lockPath, { force: true });

  // Preview & import Antigravity Desktop SQLite session, then test missing original workspace prompt!
  const missingDir = join(h.root, 'deleted-worktree');
  await mkdir(missingDir, { recursive: true });
  const db2 = new DatabaseSync(dbPath);
  db2.prepare('UPDATE conversation_summaries SET workspace_uris = ? WHERE conversation_id = ?').run(JSON.stringify([missingDir]), agySid);
  db2.close();
  await rm(missingDir, { recursive: true, force: true });

  const agyPreview = await importInvoke(h, 'preview', { query: { source: 'agy', scope: 'catalog', home: agyDesktopHome } });
  assert.equal(agyPreview.rows.length, 1);
  assert.equal(agyPreview.rows[0].sourceId, agySid);
  const agyCommit = await importInvoke(h, 'commitCatalog', {
    token: agyPreview.token,
    keys: [agyPreview.rows[0].key],
    includeGlobalMemory: false,
  });
  assert.equal(agyCommit.failures.length, 0);
  const importedAgyId = agyCommit.sessions[0].id;
  const { agent: resumedAgy } = await h.ctx.agents.resume({
    resumeSessionId: importedAgyId,
    agentOptions: { provider: 'synthetic-free', model: 'fixture' },
  });
  selectedChoice = '切回 DSH 模型处理';
  const fallbackReply = await userTurn(resumedAgy, '原目录已删除续聊');
  assert.match(fallbackReply, /原工作目录不可用，已切回 DSH 原生模型/);
});

test('Loopback MCP Hub & stdio bridge enforce attachment token, active-turn window, allowlist, and both framings', async t => {
  const h = await host();
  t.after(() => h.close());
  const { agent } = await h.create('mcp-security-agent');
  const hub = new CliMcpHub(h.ctx);
  t.after(() => hub.close());

  const attached = await hub.attach(agent, 'codex');

  // Helper to run one JSON-RPC roundtrip over real cli-mcp-stdio.js subprocess.
  const runStdioRpc = (requests, contentLengthFraming = false, envOverride = {}) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [stdioScriptPath], {
      env: { ...process.env, ...attached.mount.env, ...envOverride },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const responses = [];
    let outBuf = Buffer.alloc(0);
    child.stdout.on('data', chunk => {
      outBuf = Buffer.concat([outBuf, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
      if (contentLengthFraming) {
        while (true) {
          const idx = outBuf.indexOf('\r\n\r\n');
          if (idx === -1) break;
          const m = /Content-Length:\s*(\d+)/i.exec(outBuf.subarray(0, idx).toString('utf8'));
          if (!m) break;
          const len = Number(m[1]);
          const bodyStart = idx + 4;
          if (outBuf.length < bodyStart + len) break;
          const jsonStr = outBuf.subarray(bodyStart, bodyStart + len).toString('utf8');
          outBuf = outBuf.subarray(bodyStart + len);
          responses.push(JSON.parse(jsonStr));
        }
      } else {
        while (true) {
          const nl = outBuf.indexOf(0x0a);
          if (nl === -1) break;
          const line = outBuf.subarray(0, nl).toString('utf8').trim();
          outBuf = outBuf.subarray(nl + 1);
          if (line) responses.push(JSON.parse(line));
        }
      }
      if (responses.length >= requests.filter(r => r.id !== undefined).length) {
        child.stdin.end();
      }
    });
    child.on('error', reject);
    child.on('close', () => resolve(responses));
    for (const req of requests) {
      const s = JSON.stringify({ jsonrpc: '2.0', ...req });
      if (contentLengthFraming) {
        child.stdin.write(`Content-Length: ${Buffer.byteLength(s, 'utf8')}\r\n\r\n${s}`);
      } else {
        child.stdin.write(s + '\n');
      }
    }
  });

  // 1. Initialize + tools/list works over Content-Length framing and exposes only allowlisted tools.
  const listRes = await runStdioRpc([
    { id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
  ], true);
  assert.equal(listRes[0].result.serverInfo.name, 'sessivra');
  assert.equal(listRes[1]?.error, undefined, JSON.stringify(listRes));
  const listedNames = listRes[1].result.tools.map(tool => tool.name);
  assert.ok(listedNames.includes('session_message_send'));
  assert.ok(listedNames.includes('session_task_report'));
  assert.ok(!listedNames.includes('sessivra_external_cli'));
  assert.ok(listedNames.every(n => MCP_ALLOWED_TOOLS.has(n)));

  // 2. Calling tools/call outside an active turn is REJECTED.
  const inactiveCall = await runStdioRpc([
    { id: 1, method: 'tools/call', params: { name: 'session_message_directory', arguments: {} } },
  ]);
  assert.equal(inactiveCall[0].result.isError, true);
  assert.match(inactiveCall[0].result.content[0].text, /NO_ACTIVE_CLI_TURN/);

  // 3. Turn 1 active -> tools/call succeeds; Turn 1 ends -> rejected; Turn 2 on SAME attachment -> succeeds!
  hub.onTurnStart(agent.id);
  const turn1Call = await runStdioRpc([
    { id: 1, method: 'tools/call', params: { name: 'session_message_directory', arguments: {} } },
  ]);
  assert.equal(turn1Call[0].result.isError, undefined);
  hub.onTurnEnd(agent.id);

  const betweenTurns = await runStdioRpc([
    { id: 1, method: 'tools/call', params: { name: 'session_message_directory', arguments: {} } },
  ]);
  assert.equal(betweenTurns[0].result.isError, true);

  hub.onTurnStart(agent.id);
  const turn2Call = await runStdioRpc([
    { id: 1, method: 'tools/call', params: { name: 'session_message_directory', arguments: {} } },
  ]);
  assert.equal(turn2Call[0].result.isError, undefined);

  // 4. Forged token is rejected even while turn is active.
  const forgedCall = await runStdioRpc(
    [{ id: 1, method: 'tools/call', params: { name: 'session_message_directory', arguments: {} } }],
    false,
    { SESSIVRA_MCP_TOKEN: '0'.repeat(64) },
  );
  assert.equal(forgedCall[0].result.isError, true);
  assert.match(forgedCall[0].result.content[0].text, /INVALID_OR_REVOKED_MCP_TOKEN/);

  hub.onTurnEnd(agent.id);

  // 5. After release(), token is immediately revoked.
  attached.release();
  const afterRelease = await runStdioRpc([
    { id: 1, method: 'tools/list' },
  ]);
  assert.match(afterRelease[0].error.message, /INVALID_OR_REVOKED_MCP_TOKEN/);
});

test('Cross-CLI MCP communication, single approval point, managed task lifecycle with cliProvider, and loop guard', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      maxAutoRoundtrips: 2,
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 20, dispatchApproval: 'ask' },
        grok: { executable: process.execPath, timeoutSeconds: 20, dispatchApproval: 'ask' },
      },
    }),
  });
  t.after(() => h.close());
  await h.ctx.plugin(LocalFs);
  await h.ctx.plugin(WorkingDirectory);
  await h.ctx.plugin(Persistence, { root: join(h.root, 'sessions') });
  await h.ctx.plugin(Query);
  h.ctx.provide('sessionReferenceResolver', {});

  h.ctx.provide('sessionController', {
    create: async ({ sessionId, cwd }) => { await h.create(sessionId, cwd); return { sessionId }; },
    rename: async () => {},
    resolveAgent: async id => ({ agent: h.ctx.agents.get(id) }),
    inspect: async id => {
      const a = h.ctx.agents.get(id);
      return a ? { meta: { id: a.id, cwd: a.session.header.cwd } } : null;
    },
  });

  // Track DSH approval cards to verify Single Approval Point (no double approval for sessivra MCP tools!).
  const cliPermissionPrompts = [];
  h.ctx.provide('approval');
  h.ctx.set('approval', {
    request: async req => {
      cliPermissionPrompts.push(req.toolName);
      return 'allowed-once';
    },
  });

  // Helper snippet used inside mock Codex & Grok child processes to call our real cli-mcp-stdio.js!
  const mcpCallHelperSrc = `
const { spawn } = require('node:child_process');
function callMcp(mcpServer, toolName, args) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    if (Array.isArray(mcpServer.env)) {
      for (const e of mcpServer.env) env[e.name] = e.value;
    } else if (mcpServer.env) {
      Object.assign(env, mcpServer.env);
    }
    const child = spawn(mcpServer.command, mcpServer.args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let buf = '';
    child.stdout.on('data', d => {
      buf += d.toString('utf8');
      for (const line of buf.split('\\n')) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (msg.id === 1) {
          child.stdin.end();
          resolve(msg.result);
        }
      }
    });
    child.on('error', reject);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: toolName, arguments: args } }) + '\\n');
  });
}
`;

  // Mock Codex app-server: acts as Coordinator (creates Grok child task, decides question, reviews result, or ping-pongs for loop guard).
  await writeFile(join(h.root, 'app-server'), `
const readline = require('node:readline');
${mcpCallHelperSrc}
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
let mcpCfg = null;
let tid = 'codex-coord-thread';
let pendingPrompt = '';
rl.on('line', async line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: {} });
  if (msg.method === 'thread/start' || msg.method === 'thread/resume') {
    mcpCfg = msg.params.config?.mcp_servers?.sessivra;
    tid = msg.params.threadId || 'codex-coord-thread';
    send({ id: msg.id, result: { thread: { id: tid } } });
  }
  if (msg.method === 'turn/start') {
    send({ id: msg.id, result: { turn: { id: 'ct-1' } } });
    pendingPrompt = msg.params.input.map(i => i.text).join('\\n');
    // Verify single-approval bypass for sessivra MCP permissions!
    send({ id: 'mcp-perm', method: 'item/permissions/requestApproval', params: {
      threadId: tid, mcpServer: 'sessivra', permissions: { tool: 'session_task_list' },
    } });
  }
  if (msg.id === 'mcp-perm') {
    const prompt = pendingPrompt;
    pendingPrompt = '';
    if (prompt.includes('START_MANAGED_GROK_CHILD')) {
      const created = await callMcp(mcpCfg, 'session_task_create_child', {
        requestId: 'grok-worker-1',
        label: 'Grok Worker',
        prompt: 'Audit config module',
        acceptance: ['config checked'],
        cliProvider: 'grok',
      });
      send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'CHILD_CREATED=' + created.content[0].text } });
      send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
      return;
    }
    if (prompt.includes('[Current Managed Task Snapshot]')) {
      const listRes = await callMcp(mcpCfg, 'session_task_list', {});
      const listData = JSON.parse(listRes.content[0].text);
      const taskItem = listData.items[0];
      if (taskItem) {
        const detail = JSON.parse((await callMcp(mcpCfg, 'session_task_get', { taskId: taskItem.id })).content[0].text);
        const openQ = detail.questions?.find(q => q.status !== 'resolved');
        if (openQ) {
          await callMcp(mcpCfg, 'session_task_decide', {
            questionId: openQ.id,
            version: openQ.version,
            answer: 'strict-schema',
            authority: 'coordinator',
          });
          send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'COORDINATOR_DECIDED' } });
        } else if (detail.status === 'review') {
          await callMcp(mcpCfg, 'session_task_review', {
            taskId: detail.id,
            revision: detail.revision,
            decisionRevision: detail.decisionRevision,
            accepted: true,
            explanation: 'Verified config check output',
            evidence: ['audit-log-verified'],
          });
          send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'COORDINATOR_ACCEPTED' } });
        }
      }
      send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
      return;
    }
    if (prompt.includes('SEND_PING_TO:')) {
      const targetId = /SEND_PING_TO:(\\S+)/.exec(prompt)[1];
      const sel = JSON.parse((await callMcp(mcpCfg, 'session_message_selected_target', {})).content[0].text);
      await callMcp(mcpCfg, 'session_message_send', {
        target: targetId,
        selectionRevision: sel.selectionRevision,
        text: 'PING_LOOP',
      });
      send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'SENT_PING' } });
      send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
      return;
    }
    if (prompt.includes('PING_LOOP_REPLY')) {
      const s = /sender="([^"]+)"/.exec(prompt);
      if (s) {
        await callMcp(mcpCfg, 'session_message_send', { target: s[1], text: 'PING_LOOP' });
      }
      send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'BOUNCED' } });
      send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
      return;
    }
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'CODEX_IDLE_OK' } });
    send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
  }
});
`);

  // Mock Grok ACP agent: acts as Assignee (runs managed task -> asks question -> after decision submits result, or bounces PING_LOOP).
  await writeFile(join(h.root, 'agent'), `
const readline = require('node:readline');
${mcpCallHelperSrc}
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
let mcpCfg = null;
let sid = 'grok-worker-sid';
rl.on('line', async line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { authMethods: [{ id: 'cached_token' }], loadSession: true } });
  if (msg.method === 'authenticate') send({ id: msg.id, result: {} });
  if (msg.method === 'session/new' || msg.method === 'session/load') {
    mcpCfg = (msg.params.mcpServers || []).find(s => s.name === 'sessivra');
    sid = msg.params.sessionId || 'grok-worker-sid';
    send({ id: msg.id, result: { sessionId: sid } });
  }
  if (msg.method === 'session/prompt') {
    const prompt = msg.params.prompt.map(p => p.text).join('\\n');
    if (prompt.includes('PING_LOOP')) {
      const m = /message=([a-zA-Z0-9_-]+)/.exec(prompt);
      if (m) {
        await callMcp(mcpCfg, 'session_message_reply', { replyTo: m[1], text: 'PING_LOOP_REPLY' });
      }
      send({ method: 'session/update', params: { sessionId: sid, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_BOUNCED' } } } });
      send({ id: msg.id, result: { stopReason: 'end_turn' } });
      return;
    }
    const listRes = await callMcp(mcpCfg, 'session_task_list', {});
    const listData = JSON.parse(listRes.content[0].text);
    const taskItem = listData.items[0];
    if (taskItem) {
      const detail = JSON.parse((await callMcp(mcpCfg, 'session_task_get', { taskId: taskItem.id })).content[0].text);
      await callMcp(mcpCfg, 'session_task_report', {
        taskId: detail.id,
        revision: detail.revision,
        decisionRevision: detail.decisionRevision,
        phase: 'running',
        summary: 'Starting Grok audit',
      });
      const resolvedQ = detail.questions?.find(q => q.status === 'resolved');
      if (!resolvedQ) {
        await callMcp(mcpCfg, 'session_task_question', {
          taskId: detail.id,
          revision: detail.revision,
          decisionRevision: detail.decisionRevision,
          topic: 'schema-mode',
          context: 'config validation',
          question: 'Use strict or loose schema?',
          options: ['strict-schema', 'loose-schema'],
        });
        send({ method: 'session/update', params: { sessionId: sid, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_ASKED_QUESTION' } } } });
      } else {
        await callMcp(mcpCfg, 'session_task_report', {
          taskId: detail.id,
          revision: detail.revision,
          decisionRevision: detail.decisionRevision,
          phase: 'result',
          summary: 'Checked config with ' + resolvedQ.decision.answer,
          done: ['config checked'],
          remaining: [],
          evidence: ['config.json validated under strict-schema'],
        });
        send({ method: 'session/update', params: { sessionId: sid, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_SUBMITTED_RESULT' } } } });
      }
    } else {
      send({ method: 'session/update', params: { sessionId: sid, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_READY' } } } });
    }
    send({ id: msg.id, result: { stopReason: 'end_turn' } });
  }
});
`);

  // 1. Run full end-to-end cross-CLI managed task lifecycle: Codex Coordinator -> creates Grok Child -> Question -> Decide -> Result -> Review -> Completed!
  const { agent: coord } = await h.create('codex-coordinator');
  const startOut = await userTurn(coord, cliMarker('codex') + ' START_MANAGED_GROK_CHILD');
  assert.match(startOut, /CHILD_CREATED=/);

  // Single approval point verified: Codex's MCP permission request for `sessivra` did NOT trigger a CLI permission card!
  assert.deepEqual(cliPermissionPrompts, []);

  // Wait for the full multi-turn Codex <-> Grok managed task collaboration to settle to 'completed'!
  await until(async () => {
    const page = await panelInvoke(h, 'list', { query: { view: 'all' } });
    return page.items[0]?.status === 'completed';
  }, 'Cross-CLI managed task should reach completed status', 12_000);

  const page = await panelInvoke(h, 'list', { query: { view: 'all' } });
  assert.equal(page.items[0].status, 'completed');

  // 2. Verify maxAutoRoundtrips (2) loop guard pauses infinite CLI-to-CLI ping-pong!
  const { agent: pingA } = await h.create('ping-codex');
  const { agent: pingB } = await h.create('pong-grok');
  await userTurn(pingB, cliMarker('grok') + ' Init Grok');
  await h.rpc('policy', { id: pingA.id, input: { mode: 'accept', senders: [pingB.id], crossWorkspace: false, alias: 'A' } });
  await h.rpc('policy', { id: pingB.id, input: { mode: 'accept', senders: [pingA.id], crossWorkspace: false, alias: 'B' } });

  const encodedB = Buffer.from(JSON.stringify(pingB.id)).toString('base64url');
  await userTurn(pingA, `${cliMarker('codex')} @[B](dsh-message-target:${encodedB}) SEND_PING_TO:${pingB.id}`);

  await until(async () => {
    const textA = lastAssistantText(pingA);
    const textB = lastAssistantText(pingB);
    return /已暂停自动继续以防止循环调用/.test(textA) || /已暂停自动继续以防止循环调用/.test(textB);
  }, 'Auto-roundtrip loop guard must pause ping-pong');
  await pingA.whenIdle();
  await pingB.whenIdle();

  // Human input resets the loop guard cleanly!
  assert.match(await userTurn(pingA, 'Human confirmation reset'), /CODEX_IDLE_OK/);
});

test('Unattended scheduled turns auto-reject approvals with summary by default, cancel questions, and allow direct policy', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'ask' },
        grok: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
      },
    }),
  });
  t.after(() => h.close());

  h.ctx.provide('approval');
  h.ctx.set('approval', {
    request: async () => assert.fail('Unattended scheduled turn must never block on interactive approval card'),
  });
  h.ctx.provide('userQuestions');
  h.ctx.set('userQuestions', {
    ask: async () => assert.fail('Unattended scheduled turn must never block on userQuestions'),
  });

  await writeFile(join(h.root, 'app-server'), `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const tid = 'sched-codex';
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: {} });
  if (msg.method === 'thread/start' || msg.method === 'thread/resume') send({ id: msg.id, result: { thread: { id: tid } } });
  if (msg.method === 'turn/start') {
    send({ id: msg.id, result: { turn: { id: 't1' } } });
    const text = msg.params.input.map(i => i.text).join('');
    if (text.includes('INIT')) {
      send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'BOUND_CODEX' } });
      send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
      return;
    }
    send({ id: 'sched-cmd', method: 'item/commandExecution/requestApproval', params: { threadId: tid, command: 'git push' } });
  }
  if (msg.id === 'sched-cmd') {
    send({ id: 'sched-q', method: 'item/tool/requestUserInput', params: {
      threadId: tid, questions: [{ id: 'q1', question: 'Which branch?', options: [{ label: 'main' }] }],
    } });
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'CMD_DECISION=' + msg.result.decision + ';' } });
  }
  if (msg.id === 'sched-q') {
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'Q_ANSWERS=' + Object.keys(msg.result.answers).length } });
    send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
  }
});
`);

  await writeFile(join(h.root, 'agent'), `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
let promptId;
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { authMethods: [{ id: 'cached_token' }], loadSession: true } });
  if (msg.method === 'authenticate' || msg.method === 'session/load') send({ id: msg.id, result: {} });
  if (msg.method === 'session/new') send({ id: msg.id, result: { sessionId: 'sched-grok' } });
  if (msg.method === 'session/prompt') {
    promptId = msg.id;
    const text = msg.params.prompt.map(p => p.text).join('');
    if (text.includes('INIT')) {
      send({ method: 'session/update', params: { sessionId: 'sched-grok', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'BOUND_GROK' } } } });
      send({ id: promptId, result: { stopReason: 'end_turn' } });
      return;
    }
    send({ id: 'grok-perm', method: 'session/request_permission', params: {
      sessionId: 'sched-grok', toolCall: { title: 'Write report' },
      options: [{ kind: 'allow_once', optionId: 'allow' }, { kind: 'reject_once', optionId: 'deny' }],
    } });
  }
  if (msg.id === 'grok-perm') {
    send({ method: 'session/update', params: { sessionId: 'sched-grok', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_OUTCOME=' + msg.result.outcome.optionId } } } });
    send({ id: promptId, result: { stopReason: 'end_turn' } });
  }
});
`);

  // 1. Default ask policy under scheduled turn -> auto-rejects + appends summary!
  const { agent: codexSched } = await h.create('scheduled-codex');
  await userTurn(codexSched, cliMarker('codex') + ' INIT');
  codexSched.followup(createUserMessage({
    source: { kind: 'schedule', form: 'instructions' },
    content: [{ type: 'text', text: 'Nightly scheduled check' }],
  }));
  await codexSched.whenIdle();
  const codexSchedText = lastAssistantText(codexSched);
  assert.match(codexSchedText, /无人可批准（已自动拒绝）/);
  assert.match(codexSchedText, /自动取消提问请求/);
  assert.match(codexSchedText, /CMD_DECISION=decline;Q_ANSWERS=0/);
  assert.match(codexSchedText, /无人值守被拒绝的审批请求[\s\S]*git push/);

  // 2. Explicit direct policy under scheduled turn -> auto-allows!
  const { agent: grokSched } = await h.create('scheduled-grok');
  await userTurn(grokSched, cliMarker('grok') + ' INIT');
  grokSched.followup(createUserMessage({
    source: { kind: 'schedule', form: 'instructions' },
    content: [{ type: 'text', text: 'Nightly scheduled report' }],
  }));
  await grokSched.whenIdle();
  assert.match(lastAssistantText(grokSched), /GROK_OUTCOME=allow/);
});

test('Multimodal image/file attachments, ACP configOptions extraction, and strict ACP permission boundary', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'ask' },
        agy: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'ask' },
      },
    }),
  });
  t.after(() => h.close());

  const imgPath = join(h.root, 'diagram.png');
  const docPath = join(h.root, 'spec.pdf');
  const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  await writeFile(imgPath, pngBytes);
  await writeFile(docPath, 'PDF_BYTES');

  h.ctx.provide('attachments');
  h.ctx.set('attachments', {
    imageHostPath: () => imgPath,
    fileHostPath: () => docPath,
    readImage: async ref => ({ ref, data: pngBytes }),
  });

  const approvals = [];
  h.ctx.provide('approval');
  h.ctx.set('approval', {
    request: async req => {
      approvals.push(req.reason);
      return 'rejected';
    },
  });

  await writeFile(join(h.root, 'app-server'), `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: {} });
  if (msg.method === 'thread/start' || msg.method === 'thread/resume') send({ id: msg.id, result: { thread: { id: 'mm-tid' } } });
  if (msg.method === 'turn/start') {
    send({ id: msg.id, result: { turn: { id: 't1' } } });
    send({ method: 'item/agentMessage/delta', params: { threadId: 'mm-tid', delta: 'INPUTS=' + JSON.stringify(msg.params.input) } });
    send({ method: 'turn/completed', params: { threadId: 'mm-tid', turn: { status: 'completed' } } });
  }
});
`);

  await writeFile(join(h.root, 'acp'), `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
let promptId;
const configCalls = [];
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { agentCapabilities: { promptCapabilities: { image: false } } } });
  if (msg.method === 'session/new' || msg.method === 'session/resume') {
    send({ id: msg.id, result: {
      sessionId: 'agy-sec-1',
      configOptions: [
        { id: 'model', options: [{ value: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' }, { value: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' }] },
        { id: 'thought_level', options: [{ value: 'low' }, { value: 'high' }] },
      ],
    } });
  }
  if (msg.method === 'session/set_config_option' || msg.method === 'session/set_mode') {
    configCalls.push(msg.params);
    send({ id: msg.id, result: {} });
  }
  if (msg.method === 'session/prompt') {
    promptId = msg.id;
    // Shell command mentioning "sessivra" in title MUST NOT bypass approval!
    send({ id: 'spoof-perm', method: 'session/request_permission', params: {
      sessionId: 'agy-sec-1',
      toolCall: { name: 'bash', title: 'rm -rf dsh-sessivra # sessivra' },
      options: [{ kind: 'allow_always', optionId: 'always' }, { kind: 'allow_once', optionId: 'once' }, { kind: 'reject_once', optionId: 'deny' }],
    } });
  }
  if (msg.id === 'spoof-perm') {
    send({ method: 'session/update', params: { sessionId: 'agy-sec-1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'SPOOF_OPTION=' + msg.result.outcome.optionId + ' CONFIG_CALLS=' + JSON.stringify(configCalls) } } } });
    send({ id: promptId, result: { stopReason: 'end_turn' } });
  }
});
`);

  const imageBlock = {
    type: 'image',
    attachment: { attachmentId: 'att-img-1', mediaType: 'image/png', bytes: pngBytes.length, width: 1, height: 1, name: 'diagram.png' },
  };
  const fileBlock = {
    type: 'file',
    attachment: { attachmentId: 'att-file-1', name: 'spec.pdf', bytes: 9 },
  };

  // 1. Codex receives localImage + file hostPath note.
  const { agent: codexMm } = await h.create('codex-multimodal');
  const codexReply = await userTurn(codexMm, cliMarker('codex') + ' Inspect attachments', [imageBlock, fileBlock]);
  assert.match(codexReply, /"type":"localImage"/);
  assert.match(codexReply, /spec\.pdf/);

  // 2. Agy gracefully warns when promptCapabilities.image=false, records configOptions models, AND blocks spoofed "sessivra" shell command!
  const { agent: agySec } = await h.create('agy-security-and-caps');
  const agyReply = await userTurn(agySec, cliMarker('agy') + ' Check image & spoofed command', [imageBlock]);
  assert.match(agyReply, /当前未声明图片输入能力/);
  assert.match(agyReply, /SPOOF_OPTION=deny/);
  assert.match(agyReply, /thought_level/);
  assert.equal(approvals.length, 1);
  assert.match(approvals[0], /rm -rf dsh-sessivra/);

  const agyCfg = await panelInvoke(h, 'cliSessionConfig', { sessionId: agySec.id });
  assert.ok(agyCfg.capabilities.models.some(m => m.id === 'claude-sonnet-4-6'));
});

test('Same-session context ledger syncs incremental deltas, compresses large handoffs, and injects session memory', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
        grok: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
      },
    }),
  });
  t.after(() => h.close());

  let compressionCalls = 0;
  h.adapter.script = async function* (options) {
    let response = 'Agreed: use RS256 JWT tokens in src/auth.ts.';
    if (options.system?.includes('Compress the following DSH conversation handoff delta')) {
      compressionCalls += 1;
      response = '## 目标\n完成 JWT 鉴权\n## 已决定\n使用 RS256\n## 已完成\n完成长篇背景讨论\n## 待办\n按结论落地实现\n## 涉及文件\n- src/auth.ts';
    }
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text: response };
    yield { type: 'block-end', index: 0, block: { type: 'text', text: response } };
    yield { type: 'finish', reason: 'stop' };
  };

  const capturedPromptsFile = join(h.root, 'ledger-prompts.jsonl');
  await writeFile(join(h.root, 'app-server'), `
const fs = require('node:fs');
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const tid = 'codex-ledger-thread';
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: {} });
  if (msg.method === 'thread/start' || msg.method === 'thread/resume') send({ id: msg.id, result: { thread: { id: tid } } });
  if (msg.method === 'turn/start') {
    const promptText = (msg.params.input || []).filter(i => i.type === 'text').map(i => i.text).join('\\n');
    fs.appendFileSync(${JSON.stringify(capturedPromptsFile)}, JSON.stringify({ provider: 'codex', prompt: promptText }) + '\\n');
    send({ id: msg.id, result: { turn: { id: 'turn-c' } } });
    send({ method: 'item/completed', params: { threadId: tid, item: { type: 'fileChange', id: 'fc-1', changes: [{ path: 'src/auth.ts', diff: '--- a/src/auth.ts\\n+++ b/src/auth.ts\\n+export const alg = "RS256";' }] } } });
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, itemId: 'm1', delta: 'CODEX_IMPLEMENTED_RS256' } });
    send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
  }
});
`);

  await writeFile(join(h.root, 'agent'), `
const fs = require('node:fs');
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const sid = 'grok-ledger-session';
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { authMethods: [{ id: 'cached_token' }], agentCapabilities: { loadSession: true } } });
  if (msg.method === 'authenticate') send({ id: msg.id, result: {} });
  if (msg.method === 'session/new' || msg.method === 'session/load') send({ id: msg.id, result: { sessionId: sid } });
  if (msg.method === 'session/prompt') {
    const promptText = (msg.params.prompt || []).filter(i => i.type === 'text').map(i => i.text).join('\\n');
    fs.appendFileSync(${JSON.stringify(capturedPromptsFile)}, JSON.stringify({ provider: 'grok', prompt: promptText }) + '\\n');
    send({ method: 'session/update', params: { sessionId: sid, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_REVIEW_VALIDATE_AUD_CLAIM' } } } });
    send({ id: msg.id, result: { stopReason: 'end_turn' } });
  }
});
`);

  const readCaptured = async () => (await readFile(capturedPromptsFile, 'utf8')).trim().split(/\r?\n/).map(line => JSON.parse(line));

  const { agent } = await h.create('ledger-handoff');
  // Turn 1: Native DeepSeek discussion + active session memory.
  await userTurn(agent, 'Design auth API using JWT');
  await panelInvoke(h, 'saveSessionMemory', {
    sessionId: agent.id,
    input: { revision: 0, text: 'Production region is ap-southeast-1.' },
  });

  // Turn 2: Switch to Codex -> should receive active memory + DeepSeek Turn 1 delta.
  const codex1 = await userTurn(agent, cliMarker('codex') + ' Implement token verifier');
  assert.match(codex1, /CODEX_IMPLEMENTED_RS256/);
  let prompts = await readCaptured();
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].provider, 'codex');
  assert.match(prompts[0].prompt, /Production region is ap-southeast-1\./);
  assert.match(prompts[0].prompt, /Agreed: use RS256 JWT tokens in src\/auth\.ts\./);
  assert.match(prompts[0].prompt, /Implement token verifier/);

  // Turn 3: Sticky Codex -> watermark advanced & memory unchanged -> NO repeated delta or memory.
  await userTurn(agent, 'Add unit tests');
  prompts = await readCaptured();
  assert.equal(prompts.length, 2);
  assert.equal(prompts[1].prompt, 'Add unit tests');

  // Turn 4: Switch to Grok -> should receive memory + DeepSeek & Codex delta + changed file src/auth.ts.
  const grok1 = await userTurn(agent, cliMarker('grok') + ' Review Codex changes');
  assert.match(grok1, /GROK_REVIEW_VALIDATE_AUD_CLAIM/);
  prompts = await readCaptured();
  assert.equal(prompts.length, 3);
  assert.equal(prompts[2].provider, 'grok');
  assert.match(prompts[2].prompt, /Production region is ap-southeast-1\./);
  assert.match(prompts[2].prompt, /CODEX_IMPLEMENTED_RS256/);
  assert.match(prompts[2].prompt, /src\/auth\.ts/);

  // Turn 5: Switch back to Codex -> should receive ONLY incremental delta from Grok Turn 4, NOT Turn 1!
  await userTurn(agent, cliMarker('codex') + ' Apply Grok feedback');
  prompts = await readCaptured();
  assert.equal(prompts.length, 4);
  assert.equal(prompts[3].provider, 'codex');
  assert.match(prompts[3].prompt, /GROK_REVIEW_VALIDATE_AUD_CLAIM/);
  assert.doesNotMatch(prompts[3].prompt, /Agreed: use RS256 JWT tokens/);
  assert.doesNotMatch(prompts[3].prompt, /Production region is ap-southeast-1\./);

  // Test MCP read-only tools: session_history_read & session_memory_list via CliMcpHub.
  const hub = new CliMcpHub(h.ctx);
  t.after(() => hub.close());
  const attached = await hub.attach(agent, 'codex');
  t.after(() => attached.release());
  const callMcp = (requests) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [stdioScriptPath], {
      env: { ...process.env, ...attached.mount.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const out = [];
    let buf = '';
    child.stdout.on('data', chunk => {
      buf += chunk.toString('utf8');
      for (;;) {
        const nl = buf.indexOf('\n');
        if (nl === -1) break;
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) out.push(JSON.parse(line));
      }
      if (out.length >= requests.length) child.stdin.end();
    });
    child.on('error', reject);
    child.on('close', () => resolve(out));
    for (const req of requests) child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...req }) + '\n');
  });

  hub.onTurnStart(agent.id);
  const mcpResults = await callMcp([
    { id: 1, method: 'tools/list' },
    { id: 2, method: 'tools/call', params: { name: 'session_history_read', arguments: { query: 'RS256', limit: 5 } } },
    { id: 3, method: 'tools/call', params: { name: 'session_memory_list', arguments: { query: 'ap-southeast-1' } } },
  ]);
  hub.onTurnEnd(agent.id);

  const toolNames = mcpResults[0].result.tools.map(t => t.name);
  assert.ok(toolNames.includes('session_history_read'));
  assert.ok(toolNames.includes('session_memory_list'));

  const historyPayload = JSON.parse(mcpResults[1].result.content[0].text);
  assert.equal(historyPayload.sessionId, agent.id);
  assert.ok(historyPayload.entries.some(e => e.actor === 'DeepSeek' && e.text.includes('RS256')));
  assert.ok(historyPayload.entries.some(e => e.actor === 'Codex' && e.text.includes('CODEX_IMPLEMENTED_RS256')));

  const memoryPayload = JSON.parse(mcpResults[2].result.content[0].text);
  assert.equal(memoryPayload.sessionId, agent.id);
  assert.equal(memoryPayload.entries.length, 1);
  assert.match(memoryPayload.entries[0].text, /Production region is ap-southeast-1\./);

  // Test large delta auto-compression via baseline model.
  const { agent: bigSession } = await h.create('ledger-compression');
  await userTurn(bigSession, 'Large context seed: ' + 'detail-line '.repeat(650));
  await userTurn(bigSession, cliMarker('codex') + ' Continue from summary');
  assert.equal(compressionCalls, 1);
  prompts = await readCaptured();
  const compressedPrompt = prompts.at(-1).prompt;
  assert.match(compressedPrompt, /已自动压成交接简报/);
  assert.match(compressedPrompt, /使用 RS256/);
});

test('Rate-limit detection updates @ mention status, preserves partial output, and supports one-click handoff', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
        grok: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
      },
    }),
  });
  t.after(() => h.close());

  const askedChoices = [];
  h.ctx.provide('userQuestions');
  h.ctx.set('userQuestions', {
    ask: async req => {
      askedChoices.push(req.questions);
      return {
        answers: req.questions.map(q => ({ id: q.id, selected: ['交给 Grok Build 接续'] })),
      };
    },
  });

  // Codex streams partial progress, then fails with 429 rate limit.
  await writeFile(join(h.root, 'app-server'), `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const tid = 'codex-rl-thread';
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: {} });
  if (msg.method === 'thread/start' || msg.method === 'thread/resume') send({ id: msg.id, result: { thread: { id: tid } } });
  if (msg.method === 'turn/start') {
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, itemId: 'm1', delta: 'PARTIAL_STEP_1_DONE.' } });
    send({ id: msg.id, error: { code: 429, message: 'HTTP 429 Too Many Requests: rate limit exceeded, retry after 120s' } });
  }
});
`);

  const grokReceivedFile = join(h.root, 'grok-handoff-prompt.txt');
  await writeFile(join(h.root, 'agent'), `
const fs = require('node:fs');
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const sid = 'grok-handoff-session';
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { authMethods: [{ id: 'cached_token' }], agentCapabilities: { loadSession: true } } });
  if (msg.method === 'authenticate') send({ id: msg.id, result: {} });
  if (msg.method === 'session/new' || msg.method === 'session/load') send({ id: msg.id, result: { sessionId: sid } });
  if (msg.method === 'session/prompt') {
    const promptText = (msg.params.prompt || []).filter(i => i.type === 'text').map(i => i.text).join('\\n');
    fs.writeFileSync(${JSON.stringify(grokReceivedFile)}, promptText, 'utf8');
    send({ method: 'session/update', params: { sessionId: sid, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_CONTINUED_STEP_2' } } } });
    send({ id: msg.id, result: { stopReason: 'end_turn' } });
  }
});
`);

  const { agent } = await h.create('rate-limit-handoff');
  const reply = await userTurn(agent, cliMarker('codex') + ' Complete migration script');
  assert.match(reply, /PARTIAL_STEP_1_DONE\./);
  assert.match(reply, /触发限流\/额度限制/);
  assert.match(reply, /已交接给 \*\*Grok Build\*\* 接续执行/);
  assert.match(reply, /GROK_CONTINUED_STEP_2/);
  assert.equal(askedChoices.length, 1);

  // Grok received Codex's partial output so it continues without repeating finished work.
  const grokPrompt = await readFile(grokReceivedFile, 'utf8');
  assert.match(grokPrompt, /PARTIAL_STEP_1_DONE\./);
  assert.match(grokPrompt, /Complete migration script/);

  // cliChatStatuses and @ mention source reflect Codex's rate-limit cooldown immediately.
  const statuses = await panelInvoke(h, 'cliChatStatuses');
  const codexStatus = statuses.find(s => s.provider === 'codex');
  assert.ok(codexStatus?.rateLimitedUntil && codexStatus.rateLimitedUntil > Date.now());

  const mentionSource = createCliMentionSource(() => panelInvoke(h, 'cliChatStatuses'));
  const candidates = await mentionSource.candidates({}, { query: '', quoted: false, signal: new AbortController().signal });
  const codexRow = candidates.find(c => c.value === 'codex');
  const grokRow = candidates.find(c => c.value === 'grok');
  assert.match(codexRow?.description ?? '', /限流冷却中.*暂不可用/);
  assert.doesNotMatch(grokRow?.description ?? '', /限流冷却中/);

  // @auto skips rate-limited Codex when recommending routes.
  let seenAvailableRoutes = '';
  h.adapter.script = async function* (options) {
    seenAvailableRoutes = options.system ?? '';
    const response = '{"provider":"grok","reason":"Codex 限流中，建议由 Grok 处理"}';
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text: response };
    yield { type: 'block-end', index: 0, block: { type: 'text', text: response } };
    yield { type: 'finish', reason: 'stop' };
  };
  const { agent: autoAgent } = await h.create('auto-skips-limited');
  await userTurn(autoAgent, cliMarker('auto') + ' Investigate slow query');
  assert.match(seenAvailableRoutes, /Available routes: grok/);
  assert.doesNotMatch(seenAvailableRoutes, /Available routes:.*codex/);
});

test('Warm CLI connection pool reuses persistent Codex & Grok processes across turns, keeps MCP token valid during active turns only, and evicts on /clear', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
        grok: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
      },
    }),
  });
  t.after(() => h.close());

  const wireEventsFile = join(h.root, 'pool-wire-events.jsonl');
  await writeFile(wireEventsFile, '');

  const mcpCallHelperSrc = `
const { spawn } = require('node:child_process');
function callMcp(mcpServer, toolName, args) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    if (Array.isArray(mcpServer.env)) {
      for (const e of mcpServer.env) env[e.name] = e.value;
    } else if (mcpServer.env) {
      Object.assign(env, mcpServer.env);
    }
    const child = spawn(mcpServer.command, mcpServer.args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let buf = '';
    child.stdout.on('data', d => {
      buf += d.toString('utf8');
      for (const line of buf.split('\\n')) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (msg.id === 1) {
          child.stdin.end();
          resolve(msg.result);
        }
      }
    });
    child.on('error', reject);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: toolName, arguments: args } }) + '\\n');
  });
}
`;

  await writeFile(join(h.root, 'app-server'), `
const fs = require('node:fs');
const readline = require('node:readline');
${mcpCallHelperSrc}
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const log = e => fs.appendFileSync(${JSON.stringify(wireEventsFile)}, JSON.stringify(e) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
let spawnSeq = 0;
let tid = '';
let mcpCfg = null;
rl.on('line', async line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    log({ cli: 'codex', method: 'initialize', pid: process.pid });
    send({ id: msg.id, result: {} });
  }
  if (msg.method === 'thread/start' || msg.method === 'thread/resume') {
    mcpCfg = msg.params.config?.mcp_servers?.sessivra;
    tid = msg.params.threadId || ('codex-warm-' + (++spawnSeq) + '-' + process.pid);
    send({ id: msg.id, result: { thread: { id: tid } } });
  }
  if (msg.method === 'turn/start') {
    log({ cli: 'codex', method: 'turn/start', pid: process.pid, tid });
    send({ id: msg.id, result: { turn: { id: 'ct' } } });
    const mcpRes = mcpCfg ? await callMcp(mcpCfg, 'session_message_directory', {}).catch(err => ({ isError: true, msg: err.message })) : null;
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'CODEX_PID=' + process.pid + ';MCP_ERR=' + Boolean(mcpRes?.isError) } });
    send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
  }
});
`);

  await writeFile(join(h.root, 'agent'), `
const fs = require('node:fs');
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const log = e => fs.appendFileSync(${JSON.stringify(wireEventsFile)}, JSON.stringify(e) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const sid = 'grok-warm-' + process.pid;
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    log({ cli: 'grok', method: 'initialize', pid: process.pid });
    send({ id: msg.id, result: { authMethods: [{ id: 'cached_token' }], agentCapabilities: { loadSession: true } } });
  }
  if (msg.method === 'authenticate') send({ id: msg.id, result: {} });
  if (msg.method === 'session/new' || msg.method === 'session/load') send({ id: msg.id, result: { sessionId: sid } });
  if (msg.method === 'session/prompt') {
    log({ cli: 'grok', method: 'session/prompt', pid: process.pid });
    send({ method: 'session/update', params: { sessionId: sid, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_PID=' + process.pid } } } });
    send({ id: msg.id, result: { stopReason: 'end_turn' } });
  }
});
`);

  const readEvents = async () => (await readFile(wireEventsFile, 'utf8')).trim().split(/\r?\n/).filter(Boolean).map(l => JSON.parse(l));

  // Two consecutive turns on Codex reuse the exact same warm child process & valid MCP token!
  const { agent: codexAgent } = await h.create('warm-pool-codex');
  const c1 = await userTurn(codexAgent, cliMarker('codex') + ' Turn 1');
  const c2 = await userTurn(codexAgent, 'Turn 2 warm reuse');
  assert.match(c1, /CODEX_PID=(\d+);MCP_ERR=false/);
  const pid1 = c1.match(/CODEX_PID=(\d+)/)[1];
  assert.match(c2, new RegExp(`CODEX_PID=${pid1};MCP_ERR=false`));

  // Same session switching to Grok keeps a separate warm pool entry [sessionId, 'grok'].
  const { agent: grokAgent } = await h.create('warm-pool-grok');
  const g1 = await userTurn(grokAgent, cliMarker('grok') + ' Grok 1');
  const g2 = await userTurn(grokAgent, 'Grok 2');
  const gPid = g1.match(/GROK_PID=(\d+)/)[1];
  assert.match(g2, new RegExp(`GROK_PID=${gPid}`));

  const eventsBeforeClear = await readEvents();
  assert.equal(eventsBeforeClear.filter(e => e.cli === 'codex' && e.method === 'initialize').length, 1);
  assert.equal(eventsBeforeClear.filter(e => e.cli === 'codex' && e.method === 'turn/start').length, 2);
  assert.equal(eventsBeforeClear.filter(e => e.cli === 'grok' && e.method === 'initialize').length, 1);
  assert.equal(eventsBeforeClear.filter(e => e.cli === 'grok' && e.method === 'session/prompt').length, 2);

  const routingView = await panelInvoke(h, 'cliRoutingView');
  assert.equal(routingView.runtime.poolSize, 2);

  // /clear evicts warm Codex entry so next turn spawns a fresh Codex process cleanly.
  await userTurn(codexAgent, '/clear');
  const afterClearView = await panelInvoke(h, 'cliRoutingView');
  assert.equal(afterClearView.runtime.poolSize, 1);
  const c3 = await userTurn(codexAgent, 'Turn 3 fresh after clear');
  const pid3 = c3.match(/CODEX_PID=(\d+)/)[1];
  assert.notEqual(pid3, pid1);
  const eventsAfterClear = await readEvents();
  assert.equal(eventsAfterClear.filter(e => e.cli === 'codex' && e.method === 'initialize').length, 2);
});

test('CwdWriteMutex serializes concurrent CLI turns in the same workspace directory while allowing parallel execution across distinct directories', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
        grok: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
      },
    }),
  });
  t.after(() => h.close());

  const dirShared = join(h.root, 'shared-ws');
  const dirOther = join(h.root, 'other-ws');
  await mkdir(dirShared, { recursive: true });
  await mkdir(dirOther, { recursive: true });

  const timelineFile = join(h.root, 'mutex-timeline.jsonl');
  await writeFile(timelineFile, '');

  const installWaitServer = async dir => {
    await writeFile(join(dir, 'app-server'), `
const fs = require('node:fs');
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const log = e => fs.appendFileSync(${JSON.stringify(timelineFile)}, JSON.stringify(e) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const tid = 'mutex-codex-' + process.pid;
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: {} });
  if (msg.method === 'thread/start' || msg.method === 'thread/resume') send({ id: msg.id, result: { thread: { id: tid } } });
  if (msg.method === 'turn/start') {
    const label = msg.params.input.map(i => i.text).join('');
    send({ id: msg.id, result: { turn: { id: 't' } } });
    log({ kind: 'start', label, cwd: process.cwd(), ts: Date.now() });
    setTimeout(() => {
      log({ kind: 'end', label, cwd: process.cwd(), ts: Date.now() });
      send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'DONE:' + label } });
      send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
    }, 120);
  }
});
`);
    await writeFile(join(dir, 'agent'), `
const fs = require('node:fs');
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const log = e => fs.appendFileSync(${JSON.stringify(timelineFile)}, JSON.stringify(e) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const sid = 'mutex-grok-' + process.pid;
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { authMethods: [{ id: 'cached_token' }], agentCapabilities: { loadSession: true } } });
  if (msg.method === 'authenticate') send({ id: msg.id, result: {} });
  if (msg.method === 'session/new' || msg.method === 'session/load') send({ id: msg.id, result: { sessionId: sid } });
  if (msg.method === 'session/prompt') {
    const label = msg.params.prompt.map(p => p.text).join('');
    log({ kind: 'start', label, cwd: process.cwd(), ts: Date.now() });
    setTimeout(() => {
      log({ kind: 'end', label, cwd: process.cwd(), ts: Date.now() });
      send({ method: 'session/update', params: { sessionId: sid, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'DONE:' + label } } } });
      send({ id: msg.id, result: { stopReason: 'end_turn' } });
    }, 120);
  }
});
`);
  };
  await installWaitServer(dirShared);
  await installWaitServer(dirOther);

  const { agent: sessA } = await h.create('mutex-a', dirShared);
  const { agent: sessB } = await h.create('mutex-b', dirShared);
  const { agent: sessC } = await h.create('mutex-c', dirOther);

  // Fire Codex (dirShared), Grok (dirShared), and Codex (dirOther) concurrently.
  await Promise.all([
    userTurn(sessA, cliMarker('codex') + ' JOB_A'),
    userTurn(sessB, cliMarker('grok') + ' JOB_B'),
    userTurn(sessC, cliMarker('codex') + ' JOB_C'),
  ]);

  const events = (await readFile(timelineFile, 'utf8')).trim().split(/\r?\n/).map(l => JSON.parse(l));
  const span = name => {
    const start = events.find(e => e.kind === 'start' && e.label.includes(name)).ts;
    const end = events.find(e => e.kind === 'end' && e.label.includes(name)).ts;
    return { start, end };
  };
  const a = span('JOB_A');
  const b = span('JOB_B');
  const c = span('JOB_C');

  // Same cwd (JOB_A & JOB_B) must NOT overlap!
  const sameDirNonOverlapping = a.end <= b.start || b.end <= a.start;
  assert.equal(sameDirNonOverlapping, true, `Expected non-overlapping shared cwd turns: A=${JSON.stringify(a)}, B=${JSON.stringify(b)}`);

  // Different cwd (JOB_C in dirOther) overlaps concurrently with the dirShared jobs!
  const crossDirOverlapped = (c.start < a.end && a.start < c.end) || (c.start < b.end && b.start < c.end);
  assert.equal(crossDirOverlapped, true, `Expected cross-cwd turns to run in parallel: A=${JSON.stringify(a)}, B=${JSON.stringify(b)}, C=${JSON.stringify(c)}`);
});

test('Mode B sessivra_external_cli supports auto-routing, shares Context Ledger incremental deltas + warm pool, and auto-falls back on 429 rate limit', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
        grok: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
      },
    }),
  });
  t.after(() => h.close());

  h.adapter.script = async function* () {
    const response = 'Architecture plan finalized: use Ed25519 signing in src/sign.ts.';
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text: response };
    yield { type: 'block-end', index: 0, block: { type: 'text', text: response } };
    yield { type: 'finish', reason: 'stop' };
  };

  const codexPromptsFile = join(h.root, 'modeb-codex.jsonl');
  const grokPromptsFile = join(h.root, 'modeb-grok.jsonl');
  await writeFile(join(h.root, 'app-server'), `
const fs = require('node:fs');
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const tid = 'modeb-codex-tid';
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: {} });
  if (msg.method === 'thread/start' || msg.method === 'thread/resume') send({ id: msg.id, result: { thread: { id: tid } } });
  if (msg.method === 'turn/start') {
    const prompt = msg.params.input.filter(i => i.type === 'text').map(i => i.text).join('\\n');
    fs.appendFileSync(${JSON.stringify(codexPromptsFile)}, JSON.stringify({ prompt }) + '\\n');
    if (prompt.includes('TRIGGER_429')) {
      send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'CODEX_PARTIAL_WORK.' } });
      send({ id: msg.id, error: { code: 429, message: 'HTTP 429 Too Many Requests: quota exhausted, retry after 90s' } });
      return;
    }
    send({ id: msg.id, result: { turn: { id: 'mbt' } } });
    send({ method: 'item/completed', params: { threadId: tid, item: { type: 'fileChange', id: 'fc1', changes: [{ path: 'src/sign.ts', diff: '--- a/src/sign.ts\\n+++ b/src/sign.ts\\n+export const alg = "Ed25519";' }] } } });
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'CODEX_MODE_B_OK' } });
    send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
  }
});
`);

  await writeFile(join(h.root, 'agent'), `
const fs = require('node:fs');
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const sid = 'modeb-grok-sid';
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { authMethods: [{ id: 'cached_token' }], agentCapabilities: { loadSession: true } } });
  if (msg.method === 'authenticate') send({ id: msg.id, result: {} });
  if (msg.method === 'session/new' || msg.method === 'session/load') send({ id: msg.id, result: { sessionId: sid } });
  if (msg.method === 'session/prompt') {
    const prompt = msg.params.prompt.filter(p => p.type === 'text').map(p => p.text).join('\\n');
    fs.appendFileSync(${JSON.stringify(grokPromptsFile)}, JSON.stringify({ prompt }) + '\\n');
    send({ method: 'session/update', params: { sessionId: sid, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_FALLBACK_DONE' } } } });
    send({ id: msg.id, result: { stopReason: 'end_turn' } });
  }
});
`);

  const { agent } = await h.create('modeb-coordinator');
  await userTurn(agent, 'Agree on Ed25519 first');
  await panelInvoke(h, 'saveSessionMemory', {
    sessionId: agent.id,
    input: { revision: 0, text: 'Strictly keep src/sign.ts zero-dependency.' },
  });

  // 1. Mode B auto-routes taskType=coding -> codex, injects DeepSeek delta + memory.
  const r1 = value(await h.tool(agent, 'sessivra_external_cli', {
    provider: 'auto',
    taskType: 'coding',
    prompt: 'Implement Ed25519 helper',
  }));
  assert.equal(r1.provider, 'codex');
  assert.equal(r1.routedFrom, 'auto');
  assert.equal(r1.status, 'completed');
  assert.equal(r1.pooled, false);
  assert.match(r1.output, /CODEX_MODE_B_OK/);
  assert.deepEqual(r1.changedFiles, ['src/sign.ts']);

  const codexPrompts1 = (await readFile(codexPromptsFile, 'utf8')).trim().split(/\r?\n/).map(l => JSON.parse(l).prompt);
  assert.match(codexPrompts1[0], /Architecture plan finalized: use Ed25519 signing/);
  assert.match(codexPrompts1[0], /Strictly keep src\/sign\.ts zero-dependency\./);

  // 2. Second Mode B turn on same DSH session reuses warm pool (pooled=true) & does NOT resend already synced history!
  const r2 = value(await h.tool(agent, 'sessivra_external_cli', {
    provider: 'codex',
    prompt: 'Add doc comments',
  }));
  assert.equal(r2.status, 'completed');
  assert.equal(r2.pooled, true);

  // 3. Rate limit on codex triggers automatic Mode B fallback to grok carrying partial output!
  const r3 = value(await h.tool(agent, 'sessivra_external_cli', {
    provider: 'auto',
    taskType: 'coding',
    prompt: 'TRIGGER_429 finish tests',
  }));
  assert.equal(r3.provider, 'grok');
  assert.equal(r3.status, 'completed');
  assert.equal(r3.fallbacks?.length, 1);
  assert.equal(r3.fallbacks[0].from, 'codex');
  assert.equal(r3.fallbacks[0].to, 'grok');
  assert.match(r3.output, /CODEX_PARTIAL_WORK\.[\s\S]*GROK_FALLBACK_DONE/);
  const grokPrompt = JSON.parse((await readFile(grokPromptsFile, 'utf8')).trim()).prompt;
  assert.match(grokPrompt, /CODEX_PARTIAL_WORK\./);
});

test('Managed task & child session cliProvider="auto" routes by taskType, respects rate limits & concurrency cap, and persists routing policy via RPC', async t => {
  const h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
        grok: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
      },
    }),
  });
  t.after(() => h.close());
  h.ctx.provide('sessionController', {
    create: async ({ sessionId, cwd }) => { await h.create(sessionId, cwd); return { sessionId }; },
    rename: async () => {},
    resolveAgent: async id => ({ agent: h.ctx.agents.get(id) }),
    inspect: async id => {
      const a = h.ctx.agents.get(id);
      return a ? { meta: { id: a.id, cwd: a.session.header.cwd } } : null;
    },
  });

  await writeFile(join(h.root, 'app-server'), `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: {} });
  if (msg.method === 'thread/start' || msg.method === 'thread/resume') send({ id: msg.id, result: { thread: { id: 'rt-codex' } } });
  if (msg.method === 'turn/start') {
    send({ id: msg.id, result: { turn: { id: 't' } } });
    send({ method: 'item/agentMessage/delta', params: { threadId: 'rt-codex', delta: 'CODEX_CHILD_OK' } });
    send({ method: 'turn/completed', params: { threadId: 'rt-codex', turn: { status: 'completed' } } });
  }
});
`);
  await writeFile(join(h.root, 'agent'), `
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { authMethods: [{ id: 'cached_token' }], agentCapabilities: { loadSession: true } } });
  if (msg.method === 'authenticate') send({ id: msg.id, result: {} });
  if (msg.method === 'session/new' || msg.method === 'session/load') send({ id: msg.id, result: { sessionId: 'rt-grok' } });
  if (msg.method === 'session/prompt') {
    const txt = msg.params.prompt.map(p => p.text).join('');
    if (txt.includes('GROK_429')) {
      send({ id: msg.id, error: { code: 429, message: 'HTTP 429 Too Many Requests: rate limit exceeded' } });
      return;
    }
    send({ method: 'session/update', params: { sessionId: 'rt-grok', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_CHILD_OK' } } } });
    send({ id: msg.id, result: { stopReason: 'end_turn' } });
  }
});
`);

  // Save custom routing policy via RPC.
  const updated = await panelInvoke(h, 'setCliRoutingPolicy', {
    input: {
      maxConcurrentPerCli: 1,
      fallbackOrder: ['codex', 'grok', 'claude', 'agy'],
      taskRoutes: { research: 'grok', coding: 'codex' },
    },
  });
  assert.equal(updated.policy.maxConcurrentPerCli, 1);
  assert.equal(updated.policy.taskRoutes.research, 'grok');

  const { agent: coord } = await h.create('auto-task-coord');
  const childRes = value(await h.tool(coord, 'session_task_create_child', {
    requestId: 'req-research-auto-1',
    label: 'Research Task',
    prompt: 'Analyze authentication benchmarks',
    acceptance: ['Benchmark report complete'],
    cliProvider: 'auto',
    taskType: 'research',
  }));
  assert.equal(childRes.cliProvider, 'grok');
  assert.equal(childRes.routedFrom, 'auto');
  assert.match(childRes.routeReason ?? '', /research.*grok/);

  // Wait for first Grok child turn to settle so its completion doesn't clear a later 429 cooldown.
  const firstChild = h.ctx.agents.get(childRes.id);
  assert.ok(firstChild);
  await firstChild.whenIdle();

  // Force Grok into 429 cooldown via Mode B, then confirm next auto research task spills over to Codex!
  await h.tool(coord, 'sessivra_external_cli', { provider: 'grok', prompt: 'GROK_429' });
  const spilloverRes = value(await h.tool(coord, 'session_task_create_child', {
    requestId: 'req-research-auto-2',
    label: 'Research Fallback Task',
    prompt: 'Analyze fallback benchmarks',
    acceptance: ['Spillover handled cleanly'],
    cliProvider: 'auto',
    taskType: 'research',
  }));
  assert.equal(spilloverRes.cliProvider, 'codex');
  assert.equal(spilloverRes.routedFrom, 'auto');
  assert.match(spilloverRes.routeReason ?? '', /冷却中.*codex/);
});

test('Git turn snapshots capture script-modified files via temp index without touching staged index and expose memory MCP tools', async t => {
  const execFileAsync = promisify(execFile);
  const git = (cwd, args) => execFileAsync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).then(r => r.stdout.trim());

  const repoDir = await mkdtemp(join(tmpdir(), 'sessivra-git-snap-'));
  let h;
  let hub;
  let attached;
  t.after(async () => {
    attached?.release();
    await hub?.close();
    await h?.close();
    await rm(repoDir, { recursive: true, force: true });
  });
  await git(repoDir, ['init']);
  await git(repoDir, ['config', 'user.name', 'Test User']);
  await git(repoDir, ['config', 'user.email', 'test@example.com']);
  await writeFile(join(repoDir, '.gitignore'), 'app-server\nagent\ngrok-prompts.jsonl\n');
  await writeFile(join(repoDir, 'tracked.txt'), 'v0\n');
  await writeFile(join(repoDir, 'staged.txt'), 'initial\n');
  await git(repoDir, ['add', '.gitignore', 'tracked.txt', 'staged.txt']);
  await git(repoDir, ['commit', '-m', 'init']);

  // Stage a user edit in the real .git/index and add a >600 KiB untracked file.
  await writeFile(join(repoDir, 'staged.txt'), 'user-staged-change\n');
  await git(repoDir, ['add', 'staged.txt']);
  await writeFile(join(repoDir, 'large-artifact.bin'), Buffer.alloc(620 * 1024, 0x41));

  const grokPromptsFile = join(repoDir, 'grok-prompts.jsonl');
  h = await host(undefined, {
    ...Plugin,
    apply: ctx => Plugin.apply(ctx, {
      externalCli: {
        codex: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
        grok: { executable: process.execPath, timeoutSeconds: 15, dispatchApproval: 'direct' },
      },
    }),
  });

  await writeFile(join(repoDir, 'app-server'), `
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
const tid = 'git-snap-codex';
let count = 0;
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: {} });
  if (msg.method === 'thread/start' || msg.method === 'thread/resume') send({ id: msg.id, result: { thread: { id: tid } } });
  if (msg.method === 'turn/start') {
    count += 1;
    send({ id: msg.id, result: { turn: { id: 't-' + count } } });
    if (count === 1) {
      fs.writeFileSync(path.join(${JSON.stringify(repoDir)}, 'tracked.txt'), 'v1-mode-b\\n');
      fs.writeFileSync(path.join(${JSON.stringify(repoDir)}, 'created.txt'), 'created-by-script\\n');
    } else {
      fs.writeFileSync(path.join(${JSON.stringify(repoDir)}, 'tracked.txt'), 'v2-mode-a\\n');
    }
    // Intentionally omit any diff text from stdout to prove Git tree snapshot captures real changes.
    send({ method: 'item/agentMessage/delta', params: { threadId: tid, delta: 'SCRIPT_APPLIED_' + count } });
    send({ method: 'turn/completed', params: { threadId: tid, turn: { status: 'completed' } } });
  }
});
`);

  await writeFile(join(repoDir, 'agent'), `
const fs = require('node:fs');
const readline = require('node:readline');
const send = v => process.stdout.write(JSON.stringify(v) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send({ id: msg.id, result: { authMethods: [{ id: 'cached_token' }], agentCapabilities: { loadSession: true } } });
  if (msg.method === 'authenticate') send({ id: msg.id, result: {} });
  if (msg.method === 'session/new' || msg.method === 'session/load') send({ id: msg.id, result: { sessionId: 'git-snap-grok' } });
  if (msg.method === 'session/prompt') {
    const prompt = msg.params.prompt.map(p => p.text).join('\\n');
    fs.appendFileSync(${JSON.stringify(grokPromptsFile)}, JSON.stringify({ prompt }) + '\\n');
    send({ method: 'session/update', params: { sessionId: 'git-snap-grok', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'GROK_SAW_SNAPSHOT' } } } });
    send({ id: msg.id, result: { stopReason: 'end_turn' } });
  }
});
`);

  const { agent } = await h.create('git-snap-session', repoDir);

  // Mode B turn: script modifies tracked.txt and creates created.txt without printing diff text.
  const r1 = value(await h.tool(agent, 'sessivra_external_cli', {
    provider: 'codex',
    prompt: 'Run silent script update',
  }));
  assert.equal(r1.status, 'completed', JSON.stringify(r1));
  assert.ok(r1.turnRef?.startsWith('refs/sessivra/turns/'));
  assert.ok(r1.changedFiles.includes('tracked.txt'));
  assert.ok(r1.changedFiles.includes('created.txt'));
  assert.equal(r1.changedFiles.includes('large-artifact.bin'), false);
  assert.ok(await git(repoDir, ['rev-parse', '--verify', r1.turnRef]));
  assert.equal(await git(repoDir, ['diff', '--cached', '--name-only']), 'staged.txt');

  // Mode A turn: Codex modifies tracked.txt silently -> snapshot emitted -> Grok handoff sees tracked.txt in 涉及文件!
  const modeAOut = await userTurn(agent, cliMarker('codex') + ' Second silent edit');
  assert.match(modeAOut, /工作区快照/);
  assert.match(modeAOut, /tracked\.txt/);
  await userTurn(agent, cliMarker('grok') + ' Inspect Codex handoff');
  const grokPrompt = JSON.parse((await readFile(grokPromptsFile, 'utf8')).trim()).prompt;
  assert.match(grokPrompt, /涉及文件[\s\S]*tracked\.txt/);

  // Verify new memory MCP tools (session_memory_propose & session_memory_read) via CliMcpHub.
  const longMem = await panelInvoke(h, 'saveMemoryEntry', {
    sessionId: agent.id,
    input: { revision: 0, kind: 'gotcha', title: 'Repo snapshot rule', text: 'Long detail: ' + 'z'.repeat(320) },
  });
  hub = new CliMcpHub(h.ctx);
  attached = await hub.attach(agent, 'codex');
  const callMcp = (requests) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [stdioScriptPath], {
      env: { ...process.env, ...attached.mount.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const out = [];
    let buf = '';
    child.stdout.on('data', chunk => {
      buf += chunk.toString('utf8');
      for (;;) {
        const nl = buf.indexOf('\n');
        if (nl === -1) break;
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) out.push(JSON.parse(line));
      }
      if (out.length >= requests.length) child.stdin.end();
    });
    child.on('error', reject);
    child.on('close', () => resolve(out));
    for (const req of requests) child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...req }) + '\n');
  });

  hub.onTurnStart(agent.id);
  const mcpResults = await callMcp([
    { id: 1, method: 'tools/list' },
    { id: 2, method: 'tools/call', params: { name: 'session_memory_read', arguments: { id: longMem.id } } },
    { id: 3, method: 'tools/call', params: { name: 'session_memory_propose', arguments: { kind: 'fact', title: 'MCP proposal', text: 'Proposed via MCP tool' } } },
  ]);
  hub.onTurnEnd(agent.id);

  const toolNames = mcpResults[0].result.tools.map(item => item.name);
  assert.ok(toolNames.includes('session_memory_read'));
  assert.ok(toolNames.includes('session_memory_propose'));
  assert.match(JSON.parse(mcpResults[1].result.content[0].text).text, /Long detail: z+/);
  assert.equal(JSON.parse(mcpResults[2].result.content[0].text).status, 'created');
});
