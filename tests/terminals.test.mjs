import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer as createTcpServer } from 'node:net';
import { PassThrough } from 'node:stream';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React, { act } from 'react';
import { JSDOM, VirtualConsole } from 'jsdom';
import { Context } from '@deepseek-ai/cordis';
import * as Storage from '@deepseek-ai/dsh-storage';
import * as Json from '@deepseek-ai/dsh-storage-json';
import * as Domain from '@deepseek-ai/dsh-storage-domain';
import { host, value } from './fixture.mjs';
import { evaluateTerminalCommand, splitCompoundCommands } from '../dist/terminal-policy.js';
import { TerminalBuffer } from '../dist/terminal-buffer.js';
import { TerminalVault } from '../dist/terminal-vault.js';
import { formatSshProbeError, resolveDraftSecrets, TerminalManager, WAITING_INPUT_RE, wrapCommandWithSentinels } from '../dist/terminal-engine.js';
import { REMOTE_MUX_BOOTSTRAP } from '../dist/terminal-ops.js';
import { MCP_ALLOWED_TOOLS } from '../dist/cli-mcp-server.js';
import { createTerminalStore } from '../dist/terminal-store.js';
import { TerminalHostsPage } from '../dist/terminal-hosts-page.js';
import { TerminalWorkbench } from '../dist/terminal-workbench.js';
import { TerminalHeaderTrigger } from '../dist/terminal-header-trigger.js';
import { terminalStyles } from '../dist/terminal-styles.js';
import { registerTerminalPrimitives } from '../dist/terminal-ui-primitives.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('terminalStyles uses pure DSH --dsw-* tokens with zero hardcoded hex or rgb palette literals', () => {
  assert.equal(/#[0-9a-fA-F]{3,8}/.test(terminalStyles), false, 'must not hardcode hex colors');
  assert.equal(/\brgba?\(/i.test(terminalStyles), false, 'must not hardcode rgb/rgba colors');
  assert.ok(terminalStyles.includes('var(--dsw-alias-bg-base)'));
  assert.ok(terminalStyles.includes('var(--dsw-alias-button-primary-fill)'));
  assert.ok(terminalStyles.includes('var(--dsw-font-family)'));
  assert.ok(terminalStyles.includes('var(--ds-font-family-code)'));
  assert.ok(terminalStyles.includes('corner-shape: round'));
});

test('security policy evaluates all 4 tiers and blocks compound/subshell allowlist bypasses', () => {
  const split = splitCompoundCommands('git pull && rm -rf / ; echo "a && b"');
  assert.deepEqual(split.parts, ['git pull', 'rm -rf /', 'echo "a && b"']);
  assert.equal(split.hasSubshellOrRedirect, false);

  assert.equal(evaluateTerminalCommand('rm -rf /', { level: 'unrestricted', allowlist: [] }).decision, 'allow');
  assert.equal(evaluateTerminalCommand('ls -la', { level: 'confirm-all', allowlist: [] }).decision, 'ask');

  const guardPolicy = {
    level: 'guard-destructive',
    allowlist: [{ id: 'r1', pattern: 'git pull', match: 'prefix' }],
  };
  assert.equal(evaluateTerminalCommand('npm run build', guardPolicy).decision, 'allow');
  assert.equal(evaluateTerminalCommand('rm -rf /var/www', guardPolicy).decision, 'ask');
  assert.equal(evaluateTerminalCommand('git pull && rm -rf /', guardPolicy).decision, 'ask');
  assert.equal(evaluateTerminalCommand('DROP TABLE users;', guardPolicy).decision, 'ask');

  const allowlistPolicy = {
    level: 'allowlist-only',
    allowlist: [
      { id: 'r1', pattern: 'git pull', match: 'prefix' },
      { id: 'r2', pattern: 'npm run build', match: 'exact' },
    ],
  };
  assert.equal(evaluateTerminalCommand('git pull origin main', allowlistPolicy).decision, 'allow');
  assert.equal(evaluateTerminalCommand('git pull && npm run build', allowlistPolicy).decision, 'allow');
  assert.equal(evaluateTerminalCommand('npm run build --watch', allowlistPolicy).decision, 'ask');
  assert.equal(evaluateTerminalCommand('git pull $(whoami)', allowlistPolicy).decision, 'ask');
  assert.equal(evaluateTerminalCommand('git pull > /tmp/out', allowlistPolicy).decision, 'ask');
  assert.equal(evaluateTerminalCommand('curl http://example.com', allowlistPolicy).decision, 'ask');
});

test('TerminalBuffer compacts carriage-return progress bars, parses SGR spans, and strips sentinels', () => {
  const buf = new TerminalBuffer();
  const seen = [];
  buf.setSentinelHandler((match, line) => seen.push({ match, line }));

  buf.append('__SV_BEGIN_cmd_1__\n');
  buf.append('\x1b[32mDownloading:\x1b[0m 10%\r\x1b[32mDownloading:\x1b[0m 100%\n');
  buf.append('\x1b[31mError line\x1b[0m\n');
  buf.append('__SV_END_cmd_1__:0:/srv/app\n');

  assert.equal(seen.length, 2);
  assert.deepEqual(seen[0].match, { kind: 'start', commandId: 'cmd_1' });
  assert.deepEqual(seen[1].match, { kind: 'done', commandId: 'cmd_1', exitCode: 0, cwd: '/srv/app' });

  const page = buf.readLatest(50);
  const nonEmpty = page.lines.filter(l => l.text.length > 0);
  assert.equal(nonEmpty.length, 2);
  assert.equal(nonEmpty[0].text, 'Downloading: 100%');
  assert.equal(nonEmpty[0].spans[0].fg, 'green');
  assert.equal(nonEmpty[1].text, 'Error line');
  assert.equal(nonEmpty[1].spans[0].fg, 'red');

  // Interactive CMD sentinel wrapper echo lines are stripped while keeping prompt intact
  const interactive = new TerminalBuffer();
  interactive.append(
    'D:\\Project>@echo. & @echo __SV_BEGIN^_cmd-2__\r\n\r\n__SV_BEGIN_cmd-2__\r\nclean_output\r\nD:\\Project>@echo. & @echo __SV_END^_cmd-2__:0:D:\\Project\r\n\r\n__SV_END_cmd-2__:0:D:\\Project\r\nD:\\Project>',
  );
  const summary = interactive.summarizeForModel(1, 0);
  assert.equal(summary.text.includes('__SV_'), false);
  assert.ok(summary.text.includes('clean_output'));
  assert.ok(summary.text.includes('D:\\Project>'));

  // Windows ConPTY VT100 cursor-positioning sequences (\x1b[row;colH) put each prompt on its own line
  const conpty = new TerminalBuffer();
  conpty.append('\x1b[2J\x1b[HMicrosoft Windows [Version 10]\r\n(c) Microsoft.\r\n\r\n\x1b[4;1HD:\\Project\\yuanjulin_pc>');
  conpty.append('\x1b[5;1HD:\\Project\\yuanjulin_pc>');
  conpty.append('\x1b[6;1HD:\\Project\\yuanjulin_pc>');
  const conptyLines = conpty.readLatest(20).lines.map(l => l.text);
  const promptRows = conptyLines.filter(t => t === 'D:\\Project\\yuanjulin_pc>');
  assert.equal(promptRows.length, 3, `expected 3 separate prompt lines, got: ${JSON.stringify(conptyLines)}`);
  assert.equal(conptyLines.some(t => t.includes('pc>D:')), false);
});

test('TerminalVault encrypts secrets at rest, preserves/clears properly, and redeems one-time askpass tickets', async t => {
  const env = await host();
  t.after(() => env.close());

  const created = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'upsertProfile',
    args: {
      input: {
        name: 'prod-api',
        kind: 'ssh',
        shellDialect: 'bash',
        host: '10.0.0.8',
        port: 22,
        username: 'deploy',
        authType: 'password',
        securityPolicy: { level: 'allowlist-only', allowlist: [] },
        secrets: { password: 'super-secret-password' },
      },
    },
    peer: env.peer,
  });
  assert.equal(created.profile.hasPassword, true);
  assert.equal('password' in created.profile, false);

  const listed = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'listProfiles',
    args: { input: {} },
    peer: env.peer,
  });
  const found = listed.profiles.find(p => p.id === created.profile.id);
  assert.ok(found);
  assert.equal(found.hasPassword, true);
  assert.equal(JSON.stringify(listed).includes('super-secret-password'), false);

  // undefined preserves secret
  const updated = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'upsertProfile',
    args: {
      input: {
        id: created.profile.id,
        name: 'prod-api-renamed',
        kind: 'ssh',
        shellDialect: 'bash',
        host: '10.0.0.8',
        port: 22,
        username: 'deploy',
        authType: 'password',
      },
    },
    peer: env.peer,
  });
  assert.equal(updated.profile.hasPassword, true);

  // null clears secret
  const cleared = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'upsertProfile',
    args: {
      input: {
        id: created.profile.id,
        name: 'prod-api-renamed',
        kind: 'ssh',
        shellDialect: 'bash',
        host: '10.0.0.8',
        port: 22,
        username: 'deploy',
        authType: 'password',
        secrets: { password: null },
      },
    },
    peer: env.peer,
  });
  assert.equal(cleared.profile.hasPassword, false);

  // Standalone askpass loopback test on an isolated storage context
  const vaultRoot = await mkdtemp(join(await realpath(tmpdir()), 'dshsm-vault-'));
  const vaultCtx = new Context();
  await vaultCtx.plugin(Storage.default);
  await vaultCtx.plugin(Json, { root: vaultRoot });
  await vaultCtx.plugin(Domain, { backend: 'json' });
  const vault = await TerminalVault.open(vaultCtx);
  t.after(async () => {
    await vault.close();
    await vaultCtx.fiber.dispose();
    await rm(vaultRoot, { recursive: true, force: true });
  });
  const ticket = await vault.issueAskpassEnv({ password: 'one-time-password' });
  t.after(() => ticket.revoke());
  const askpassScript = await readFile(ticket.env.SSH_ASKPASS, 'utf8');
  assert.match(askpassScript, /ELECTRON_RUN_AS_NODE=1/);
  const firstRes = await fetch(ticket.env.SESSIVRA_ASKPASS_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-sessivra-askpass-token': ticket.env.SESSIVRA_ASKPASS_TOKEN,
    },
    body: JSON.stringify({ prompt: "deploy@10.0.0.8's password:" }),
  });
  assert.equal(firstRes.status, 200);
  const firstJson = await firstRes.json();
  assert.equal(firstJson.secret, 'one-time-password');

  // Replay fails
  const secondRes = await fetch(ticket.env.SESSIVRA_ASKPASS_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-sessivra-askpass-token': ticket.env.SESSIVRA_ASKPASS_TOKEN,
    },
    body: JSON.stringify({ prompt: "deploy@10.0.0.8's password:" }),
  });
  assert.equal(secondRes.status, 404);
});

test('Agent terminal tools execute real commands, monitor long tasks, enforce allowlist approval, and honor 3-state locks', { timeout: 25000 }, async t => {
  for (const name of [
    'sessivra_term_profiles',
    'sessivra_term_open',
    'sessivra_term_exec',
    'sessivra_term_wait',
    'sessivra_term_read',
    'sessivra_term_control',
  ]) {
    assert.ok(MCP_ALLOWED_TOOLS.has(name), `${name} must be in MCP_ALLOWED_TOOLS`);
  }

  const env = await host();
  t.after(() => env.close());
  const a = await env.create('session-term-A');

  const profList = value(await env.tool(a.agent, 'sessivra_term_profiles', {}));
  assert.ok(profList.profiles.length >= 1);

  const customProfile = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'upsertProfile',
    args: {
      input: {
        name: '测试受控节点',
        kind: 'local-shell',
        shellDialect: process.platform === 'win32' ? 'cmd' : 'bash',
        securityPolicy: {
          level: 'allowlist-only',
          allowlist: [{ id: 'a1', pattern: 'echo', match: 'prefix' }],
        },
      },
    },
    peer: env.peer,
  });

  const opened = value(await env.tool(a.agent, 'sessivra_term_open', {
    profileId: customProfile.profile.id,
  }));
  assert.equal(opened.state, 'running');
  assert.equal(opened.controlMode, 'shared');

  const gatewayRaw = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'readRawOutput',
    args: { input: { termSessionId: opened.termSessionId, afterSeq: 0 } },
    peer: env.peer,
  });
  assert.equal(gatewayRaw.session.termSessionId, opened.termSessionId);

  // 1. Allowlisted command runs cleanly with exitCode 0
  const echoRes = value(await env.tool(a.agent, 'sessivra_term_exec', {
    termSessionId: opened.termSessionId,
    command: 'echo SESSIVRA_OK_123',
    waitMs: 8000,
  }));
  assert.equal(echoRes.status, 'completed');
  assert.equal(echoRes.exitCode, 0);
  assert.ok(echoRes.output.includes('SESSIVRA_OK_123'));

  // 2. Non-allowlisted command pauses for approval, then allow-and-whitelist persists rule
  const pendingCmd = process.platform === 'win32'
    ? 'node -e "console.log(40+2)"'
    : 'node -e "console.log(40+2)"';
  const execPromise = env.tool(a.agent, 'sessivra_term_exec', {
    termSessionId: opened.termSessionId,
    command: pendingCmd,
    waitMs: 8000,
  });

  let approval;
  for (let i = 0; i < 40; i++) {
    const listed = await env.ctx.typertGateway.invoke({
      namespace: 'sessivraTerminals',
      method: 'listSessions',
      args: {},
      peer: env.peer,
    });
    if (listed.approvals.length > 0) {
      approval = listed.approvals[0];
      break;
    }
    await sleep(30);
  }
  assert.ok(approval, 'expected pending approval for non-allowlisted command');
  assert.equal(approval.command, pendingCmd);

  const decided = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'decideApproval',
    args: {
      input: {
        approvalId: approval.id,
        decision: 'allow-and-whitelist',
        allowRule: { pattern: 'node -e', match: 'prefix', note: 'Node 表达式' },
      },
    },
    peer: env.peer,
  });
  assert.equal(decided.resolved, true);
  assert.ok(decided.profile.securityPolicy.allowlist.some(r => r.pattern === 'node -e'));

  const nodeRes = value(await execPromise);
  assert.equal(nodeRes.status, 'completed');
  assert.equal(nodeRes.exitCode, 0);
  assert.ok(nodeRes.output.includes('42'));

  // 3. Long-running command returns status="running" first, then completes via sessivra_term_wait
  const longCmd = 'node -e "setTimeout(() => console.log(\'DONE_ASYNC\'), 600)"';
  const runningRes = value(await env.tool(a.agent, 'sessivra_term_exec', {
    termSessionId: opened.termSessionId,
    command: longCmd,
    waitMs: 180,
  }));
  assert.equal(runningRes.status, 'running');
  assert.ok(runningRes.guidance);

  const waitedRes = value(await env.tool(a.agent, 'sessivra_term_wait', {
    termSessionId: opened.termSessionId,
    commandId: runningRes.commandId,
    waitMs: 6000,
  }));
  assert.equal(waitedRes.status, 'completed');
  assert.equal(waitedRes.exitCode, 0);
  assert.ok(waitedRes.output.includes('DONE_ASYNC'));

  // 4. User-locked mode blocks Agent exec until returned to shared
  await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'setControlMode',
    args: { input: { termSessionId: opened.termSessionId, mode: 'user-locked' } },
    peer: env.peer,
  });
  const lockedAttempt = await env.tool(a.agent, 'sessivra_term_exec', {
    termSessionId: opened.termSessionId,
    command: 'echo SHOULD_BE_BLOCKED',
  });
  assert.equal(lockedAttempt.isError, true);

  await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'setControlMode',
    args: { input: { termSessionId: opened.termSessionId, mode: 'shared' } },
    peer: env.peer,
  });

  // 5. User runs command in shared mode, then Agent reads screen and sees it
  await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'runUserCommand',
    args: { input: { termSessionId: opened.termSessionId, command: 'echo USER_RAN_THIS' } },
    peer: env.peer,
  });
  await sleep(300);
  const readRes = value(await env.tool(a.agent, 'sessivra_term_read', {
    termSessionId: opened.termSessionId,
    limit: 50,
  }));
  assert.ok(readRes.text.includes('USER_RAN_THIS'));

  // 6. Interrupting an active agent command sets controlMode to user-locked
  const veryLong = 'node -e "setTimeout(() => console.log(\'NEVER\'), 8000)"';
  const slowStart = value(await env.tool(a.agent, 'sessivra_term_exec', {
    termSessionId: opened.termSessionId,
    command: veryLong,
    waitMs: 150,
  }));
  assert.equal(slowStart.status, 'running');

  const interrupted = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'interruptSession',
    args: { input: { termSessionId: opened.termSessionId } },
    peer: env.peer,
  });
  assert.equal(interrupted.session.controlMode, 'user-locked');

  const closed = value(await env.tool(a.agent, 'sessivra_term_control', {
    termSessionId: opened.termSessionId,
    action: 'close',
  }));
  assert.equal(closed.closed, true);
});

test('TerminalHostsPage and TerminalWorkbench render in JSDOM with policy editing and approval actions', async () => {
  const virtualConsole = new VirtualConsole();
  virtualConsole.sendTo(console, { omitJSDOMErrors: true });
  const dom = new JSDOM('<div id="app"></div>', { virtualConsole });
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const calls = [];
  const sampleProfile = {
    id: 'ssh-prod',
    name: '生产 API 服务器',
    group: '远程服务器',
    kind: 'ssh',
    shellDialect: 'bash',
    elevated: false,
    host: '10.0.0.10',
    port: 22,
    username: 'deploy',
    authType: 'password',
    securityPolicy: { level: 'allowlist-only', allowlist: [{ id: 'r1', pattern: 'git pull', match: 'prefix' }] },
    hasPassword: true,
    hasPrivateKeyContent: false,
    hasPassphrase: false,
    createdAt: 1,
    updatedAt: 1,
  };
  const sampleSession = {
    termSessionId: 'term-1',
    profileId: 'ssh-prod',
    profileName: '生产 API 服务器',
    kind: 'ssh',
    shellDialect: 'bash',
    elevated: false,
    title: '生产 API 服务器',
    cwd: '/srv/app',
    state: 'running',
    controlMode: 'agent-busy',
    lastExitCode: null,
    revision: 1,
    totalLines: 1,
    securityPolicy: sampleProfile.securityPolicy,
    createdAt: 1,
    updatedAt: 1,
  };
  const sampleApproval = {
    id: 'appr-1',
    termSessionId: 'term-1',
    profileId: 'ssh-prod',
    profileName: '生产 API 服务器',
    command: 'docker compose up -d',
    reason: '严格白名单未命中',
    suggestedPattern: 'docker compose',
    createdAt: 1,
  };

  const openCalls = [];
  const mockApi = {
    listProfiles: async () => ({ ok: true, value: { profiles: [sampleProfile] } }),
    upsertProfile: async raw => { calls.push(['upsertProfile', raw]); return { ok: true, value: { profile: sampleProfile } }; },
    deleteProfile: async () => ({ ok: true, value: { deleted: true } }),
    testConnection: async () => ({ ok: true, value: { ok: true, latencyMs: 12, message: 'SSH 连接成功' } }),
    addAllowRule: async () => ({ ok: true, value: { profile: sampleProfile } }),
    removeAllowRule: async () => ({ ok: true, value: { profile: sampleProfile } }),
    listSessions: async () => ({ ok: true, value: { sessions: [sampleSession], approvals: [sampleApproval], controlModes: ['shared', 'agent-busy', 'user-locked'] } }),
    openSession: async raw => { openCalls.push(raw); return { ok: true, value: { session: sampleSession } }; },
    readScreen: async () => ({ ok: true, value: { session: sampleSession, revision: 1, totalLines: 1, fromLine: 1, lines: [{ lineNumber: 1, text: 'D:\\workspace\\demo>', spans: [{ text: 'D:\\workspace\\demo>' }] }] } }),
    writeInput: async () => ({ ok: true, value: { ok: true } }),
    runUserCommand: async raw => { calls.push(['runUserCommand', raw]); return { ok: true, value: { ok: true } }; },
    setControlMode: async () => ({ ok: true, value: { session: sampleSession } }),
    interruptSession: async () => ({ ok: true, value: { session: { ...sampleSession, controlMode: 'user-locked' } } }),
    resizeSession: async () => ({ ok: true, value: { ok: true } }),
    closeSession: async () => ({ ok: true, value: { closed: true } }),
    decideApproval: async raw => { calls.push(['decideApproval', raw]); return { ok: true, value: { resolved: true } }; },
  };

  const store = createTerminalStore(mockApi);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app'));
  try {
    await act(async () => {
      root.render(React.createElement(TerminalHostsPage, {
        store,
        onOpenWorkbench: () => calls.push(['openWorkbench']),
      }));
    });
    assert.ok(dom.window.document.body.textContent.includes('生产 API 服务器'));
    assert.ok(dom.window.document.body.textContent.includes('严格白名单'));
    assert.ok(dom.window.document.body.textContent.includes('已加密存密'));

    const configBtn = [...dom.window.document.querySelectorAll('button')].find(b => b.textContent.includes('策略与配置'));
    assert.ok(configBtn);
    await act(async () => {
      configBtn.click();
    });
    assert.ok(dom.window.document.querySelector('.sessivra-term-modal-dialog'));
    assert.ok(dom.window.document.querySelector('.sessivra-term-modal-head'));
    assert.ok(dom.window.document.querySelector('.sessivra-term-modal-body'));
    assert.ok(dom.window.document.querySelector('.sessivra-term-modal-foot'));
    assert.ok(dom.window.document.querySelector('.sessivra-term-policy-grid'));
    assert.ok(dom.window.document.querySelector('.sessivra-term-grid-2col'));
    assert.ok(dom.window.document.querySelector('#term-name[data-modal-autofocus]'));

    const modalText = dom.window.document.querySelector('.sessivra-term-modal-dialog').textContent;
    assert.equal(modalText.includes('Shell 方言'), false);
    for (const label of ['名称', '连接类型', '主机', '端口', '用户名', '认证方法']) {
      assert.ok(modalText.includes(label), `modal should include label: ${label}`);
    }
    const advBtn = dom.window.document.querySelector('.sessivra-term-adv-toggle');
    assert.ok(advBtn);
    assert.equal(dom.window.document.querySelector('#term-cwd'), null);
    assert.equal(dom.window.document.querySelector('#term-jump'), null);
    await act(async () => {
      advBtn.click();
    });
    assert.ok(dom.window.document.querySelector('#term-cwd'));
    assert.ok(dom.window.document.querySelector('#term-jump'));
    assert.ok(dom.window.document.querySelector('.sessivra-term-modal-dialog').textContent.includes('默认路径'));
    assert.ok(dom.window.document.querySelector('.sessivra-term-modal-dialog').textContent.includes('代理 / 跳板机'));

    const capturedNativeProps = [];
    registerTerminalPrimitives({
      Modal: props => {
        capturedNativeProps.push(props);
        return React.createElement('div', {
          role: 'dialog',
          className: props.className,
          'data-headless': String(Boolean(props.headless)),
        }, props.children);
      },
    });
    await act(async () => {
      root.render(React.createElement(TerminalHostsPage, {
        store,
        onOpenWorkbench: () => calls.push(['openWorkbench']),
      }));
    });
    assert.equal(capturedNativeProps.length > 0, true);
    assert.equal(capturedNativeProps.at(-1).headless, true);
    assert.equal(capturedNativeProps.at(-1).className, 'sessivra-term-modal-dialog');
    assert.equal('closeLabel' in capturedNativeProps.at(-1), false);
    registerTerminalPrimitives({});

    await act(async () => {
      root.render(React.createElement(TerminalWorkbench, {
        store,
        style: { width: 420, height: 500 },
        showSwitcherBar: true,
        onSwitchToDocs: () => calls.push(['switchToDocs']),
        onOpenHostManager: () => calls.push(['openHostManager']),
      }));
    });
    assert.ok(dom.window.document.body.textContent.includes('docker compose up -d'));
    assert.equal(dom.window.document.querySelector('.sessivra-term-cmdbar'), null);
    assert.equal(dom.window.document.querySelector('.sessivra-term-footer'), null);
    assert.ok(dom.window.document.querySelector('.sessivra-term-icon-btn[aria-label="新建终端"]'));
    assert.ok(dom.window.document.querySelector('.sessivra-term-icon-btn[aria-label="终端与远程主机管理"]'));
    assert.ok(dom.window.document.querySelector('.sessivra-term-icon-btn[aria-label="全屏"]'));
    assert.ok(dom.window.document.querySelector('.sessivra-term-icon-btn[aria-label="收起终端"]'));
    assert.ok(dom.window.document.querySelector('.sessivra-term-icon-btn[aria-label="切换到协作文档"]'));
    const whitelistBtn = [...dom.window.document.querySelectorAll('button')].find(b => b.textContent.includes('批准并加白名单'));
    assert.ok(whitelistBtn);
    await act(async () => {
      whitelistBtn.click();
    });
    assert.ok(calls.some(([name, arg]) => name === 'decideApproval' && arg.decision === 'allow-and-whitelist'));

    // Render TerminalHeaderTrigger: pure icon button (no "终端" text) that auto-opens default session at session cwd
    let emptySessions = true;
    const triggerApi = {
      ...mockApi,
      listSessions: async () => ({
        ok: true,
        value: {
          sessions: emptySessions ? [] : [{ ...sampleSession, controlMode: 'shared' }],
          approvals: [],
          controlModes: ['shared', 'agent-busy', 'user-locked'],
        },
      }),
      openSession: async raw => {
        openCalls.push(raw);
        emptySessions = false;
        return { ok: true, value: { session: { ...sampleSession, controlMode: 'shared' } } };
      },
      readScreen: async () => ({
        ok: true,
        value: {
          session: { ...sampleSession, controlMode: 'shared' },
          revision: 2,
          totalLines: 1,
          fromLine: 1,
          lines: [{ lineNumber: 1, text: 'D:\\workspace\\demo>', spans: [{ text: 'D:\\workspace\\demo>' }] }],
        },
      }),
    };
    const triggerStore = createTerminalStore(triggerApi);
    try {
      await act(async () => {
        root.render(React.createElement(TerminalHeaderTrigger, {
          sessionId: 'sess-proj-1',
          useSessions: sel => sel({
            byId: { 'sess-proj-1': { cwd: 'D:\\workspace\\demo', projectionValues: { workingDirectory: 'D:\\workspace\\demo' } } },
            projectionsBySession: {},
          }),
          termStore: triggerStore,
        }));
      });
      const triggerBtn = dom.window.document.querySelector('[data-sessivra-term-trigger="true"]');
      assert.ok(triggerBtn);
      assert.equal(triggerBtn.textContent.trim(), '');
      assert.equal(triggerBtn.getAttribute('aria-label'), '打开终端');
      await act(async () => {
        triggerBtn.click();
        await sleep(30);
      });
      assert.ok(openCalls.some(c => c.cwd === 'D:\\workspace\\demo' && c.sessionId === 'sess-proj-1' && !c.profileId));

      await act(async () => {
        root.render(React.createElement(TerminalWorkbench, {
          store: triggerStore,
          style: { width: 420, height: 500 },
          onOpenHostManager: () => calls.push(['openHostManager']),
        }));
      });
      const inlineInput = dom.window.document.querySelector('[aria-label="终端命令输入"]');
      assert.ok(inlineInput, 'shared terminal should render hidden input for prompt typing');
      const activeLine = dom.window.document.querySelector('.sessivra-term-active-line');
      assert.ok(activeLine.querySelector('.sessivra-term-cursor'), 'inline block cursor should render in active prompt line');
      assert.ok(activeLine.textContent.includes('D:\\workspace\\demo>'));
      assert.ok(dom.window.document.querySelector('.sessivra-term-icon-btn[aria-label*="人工独占"]'));
      await act(async () => {
        inlineInput.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      assert.ok(calls.some(([name, arg]) => name === 'runUserCommand' && arg.termSessionId === sampleSession.termSessionId));
    } finally {
      triggerStore.dispose();
    }
  } finally {
    registerTerminalPrimitives({});
    store.dispose();
    await act(async () => root.unmount());
    dom.window.close();
    Object.assign(globalThis, previous);
  }
});

test('interactive Enter and command execution render separate prompt lines in TerminalWorkbench over real host', { timeout: 20000 }, async t => {
  const env = await host();
  t.after(() => env.close());

  const profilesRes = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'listProfiles',
    args: { input: {} },
    peer: env.peer,
  });
  const cmdProfile = profilesRes.profiles.find(p => p.id === 'builtin-local-cmd');
  if (cmdProfile) {
    assert.deepEqual(cmdProfile.args, [], 'builtin-local-cmd must not pass /Q');
  }

  const rpcApi = {
    listProfiles: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'listProfiles', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    upsertProfile: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'upsertProfile', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    deleteProfile: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'deleteProfile', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    testConnection: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'testConnection', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    addAllowRule: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'addAllowRule', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    removeAllowRule: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'removeAllowRule', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    listSessions: () => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'listSessions', args: {}, peer: env.peer }).then(value => ({ ok: true, value })),
    openSession: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'openSession', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    readScreen: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'readScreen', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    writeInput: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'writeInput', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    runUserCommand: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'runUserCommand', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    setControlMode: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'setControlMode', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    interruptSession: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'interruptSession', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    resizeSession: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'resizeSession', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    closeSession: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'closeSession', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
    decideApproval: input => env.ctx.typertGateway.invoke({ namespace: 'sessivraTerminals', method: 'decideApproval', args: { input }, peer: env.peer }).then(value => ({ ok: true, value })),
  };

  const virtualConsole = new VirtualConsole();
  virtualConsole.sendTo(console, { omitJSDOMErrors: true });
  const dom = new JSDOM('<div id="app"></div>', { virtualConsole });
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const store = createTerminalStore(rpcApi);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app'));
  try {
    await act(async () => {
      await store.openSession(undefined, env.root, false);
      root.render(React.createElement(TerminalWorkbench, {
        store,
        style: { width: 480, height: 500 },
        onOpenHostManager: () => {},
      }));
      await sleep(150);
    });

    const inputEl = dom.window.document.querySelector('[aria-label="终端命令输入"]');
    const viewport = dom.window.document.querySelector('.sessivra-term-viewport');
    assert.ok(inputEl);
    assert.ok(viewport);

    // 1. Pressing Enter twice on textarea + once on viewport creates separate prompt lines
    for (const target of [inputEl, inputEl, viewport]) {
      await act(async () => {
        target.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await sleep(120);
      });
    }

    const lineTextsAfterEnters = [...viewport.querySelectorAll('.sessivra-term-line')].map(el => el.textContent || '');
    const promptLines = process.platform === 'win32'
      ? lineTextsAfterEnters.filter(text => text.trim().endsWith('>'))
      : lineTextsAfterEnters;
    assert.ok(lineTextsAfterEnters.length >= 4, `expected multiple rendered lines after Enters, got: ${JSON.stringify(lineTextsAfterEnters)}`);
    if (process.platform === 'win32') {
      assert.ok(promptLines.length >= 3, `expected >= 3 separate prompt lines, got: ${JSON.stringify(lineTextsAfterEnters)}`);
    }

    // 2. Typing echo HELLO_CMD_LINE and pressing Enter executes and renders output
    await act(async () => {
      for (const ch of 'echo HELLO_CMD_LINE') {
        viewport.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: ch, bubbles: true }));
      }
      inputEl.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await sleep(200);
    });

    assert.ok(viewport.textContent.includes('HELLO_CMD_LINE'));
  } finally {
    store.dispose();
    await act(async () => root.unmount());
    dom.window.close();
    Object.assign(globalThis, previous);
  }
});

test('TerminalManager integrates with DSH SubprocessTerminalHandle PTY contract, DA1/DSR replies, and interactive keys', { timeout: 15000 }, async t => {
  const rootDir = await mkdtemp(join(await realpath(tmpdir()), 'dshsm-pty-'));
  const ctx = new Context();
  await ctx.plugin(Storage.default);
  await ctx.plugin(Json, { root: rootDir });
  await ctx.plugin(Domain, { backend: 'json' });

  const written = [];
  const resizes = [];
  let terminated = false;
  let resolveDone;
  const done = new Promise(r => { resolveDone = r; });
  const output = new PassThrough();
  let lineBuf = '';
  let da1Replied = false;
  let currentLine = 4;

  const mockSubprocess = {
    async spawnTerminal(spec) {
      assert.equal(spec.terminalType, 'xterm-256color');
      assert.equal(typeof spec.graceMs, 'number');
      setTimeout(() => {
        output.write(Buffer.from('\x1b[c\x1b[?1004h\x1b[?9001h', 'utf8'));
      }, 15);
      return {
        pid: 42424,
        output,
        done,
        async write(data) {
          written.push(data);
          if (!da1Replied && data.includes('\x1b[?1;2c')) {
            da1Replied = true;
            output.write(Buffer.from('Microsoft Windows\r\n\r\n\x1b[4;1HD:\\demo>', 'utf8'));
            return;
          }
          if (!da1Replied) return;
          for (const ch of data) {
            if (ch === '\x7f' || ch === '\b') {
              if (lineBuf.length > 0) {
                lineBuf = lineBuf.slice(0, -1);
                output.write(Buffer.from('\x1b[D \x1b[D', 'utf8'));
              }
            } else if (ch === '\r') {
              const cmd = lineBuf.trim();
              lineBuf = '';
              currentLine++;
              if (cmd.startsWith('@echo. & @echo __SV_BEGIN^_')) {
                const cid = cmd.slice('@echo. & @echo __SV_BEGIN^_'.length, -2);
                output.write(Buffer.from(`\r\n__SV_BEGIN_${cid}__\r\n`, 'utf8'));
              } else if (cmd.startsWith('@echo. & @echo __SV_END^_')) {
                const cid = cmd.split('__SV_END^_')[1].split('__')[0];
                output.write(Buffer.from(`\r\n__SV_END_${cid}__:0:D:\\demo\r\n`, 'utf8'));
              } else if (cmd.startsWith('echo ')) {
                output.write(Buffer.from(`\r\n${cmd.slice(5)}\r\n\x1b[${currentLine + 1};1HD:\\demo>`, 'utf8'));
                currentLine++;
              } else if (cmd.length > 0) {
                output.write(Buffer.from(`\r\nRAN:${cmd}\r\n\x1b[${currentLine + 1};1HD:\\demo>`, 'utf8'));
                currentLine++;
              } else {
                output.write(Buffer.from(`\x1b[${currentLine};1HD:\\demo>`, 'utf8'));
              }
            } else {
              lineBuf += ch;
              output.write(Buffer.from(ch, 'utf8'));
            }
          }
        },
        async resize(cols, rows) {
          resizes.push([cols, rows]);
        },
        async terminate() {
          terminated = true;
          output.end();
          resolveDone({ exitCode: 0, signal: null });
        },
      };
    },
  };
  ctx.provide('subprocess', mockSubprocess);

  const manager = await TerminalManager.create(ctx);
  t.after(async () => {
    await manager.close();
    await ctx.fiber.dispose();
    await rm(rootDir, { recursive: true, force: true });
  });

  const profile = await manager.upsertProfile({ name: 'Mock CMD', kind: 'local-shell', shellDialect: 'cmd', executable: 'cmd.exe' });
  const opened = await manager.openSession({ profileId: profile.id, cwd: rootDir, reuseExisting: false });
  assert.equal(opened.isPty, true);
  assert.ok(written.some(w => w.includes('\x1b[?1;2c')), 'TerminalBuffer must reply DA1 to unblock ConPTY');

  const rawInitial = manager.readRawOutput(opened.termSessionId, 0);
  assert.equal(rawInitial.data.includes('\x1b[c'), false, 'raw stream must strip DA1 query before xterm replays it');
  assert.ok(rawInitial.data.includes('D:\\demo>'));

  const afterEnter = await manager.writeUserInputAndRead(opened.termSessionId, '\r');
  assert.equal(afterEnter.screen.lines.filter(l => l.text === 'D:\\demo>').length, 2);

  const afterTyping = await manager.writeUserInputAndRead(opened.termSessionId, 'echo PX\x7fTY\r', rawInitial.seq);
  assert.ok(afterTyping.screen.lines.some(l => l.text === 'PTY'));
  assert.ok(afterTyping.screen.cursor && afterTyping.screen.cursor.col >= 'D:\\demo>'.length);
  assert.ok(afterTyping.raw.seq > rawInitial.seq);
  assert.ok(afterTyping.raw.data.includes('PTY'));

  manager.resizeSession(opened.termSessionId, 100, 30);
  assert.deepEqual(resizes.at(-1), [100, 30]);

  const seqBeforeExec = afterTyping.raw.seq;
  const execRes = await manager.execCommand(opened.termSessionId, 'echo SENTINEL_PTY_OK', 5000);
  assert.equal(execRes.status, 'completed');
  assert.equal(execRes.exitCode, 0);
  assert.ok(execRes.output.includes('SENTINEL_PTY_OK'));

  const rawAfterExec = manager.readRawOutput(opened.termSessionId, seqBeforeExec);
  assert.ok(rawAfterExec.data.includes('SENTINEL_PTY_OK'));
  assert.equal(rawAfterExec.data.includes('__SV_BEGIN_'), false);
  assert.equal(rawAfterExec.data.includes('__SV_END_'), false);

  await manager.closeSession(opened.termSessionId);
  assert.equal(terminated, true);
});

test('TerminalStore accumulates rawStreams incrementally and deduplicates resizeSession', async () => {
  const resizeCalls = [];
  const openCalls = [];
  let seqCounter = 0;
  const session = {
    termSessionId: 'term-raw-1',
    profileId: 'builtin-local-cmd',
    profileName: 'CMD',
    kind: 'local-shell',
    shellDialect: 'cmd',
    elevated: false,
    isPty: true,
    title: 'cmd.exe',
    cwd: 'D:\\demo',
    state: 'running',
    controlMode: 'shared',
    lastExitCode: null,
    revision: 1,
    totalLines: 1,
    cols: 90,
    rows: 28,
    securityPolicy: { level: 'guard-destructive', allowlist: [] },
    createdAt: 1,
    updatedAt: 1,
  };
  const api = {
    listProfiles: async () => ({ ok: true, value: { profiles: [] } }),
    upsertProfile: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    deleteProfile: async () => ({ ok: true, value: { deleted: true } }),
    testConnection: async () => ({ ok: true, value: { ok: true, latencyMs: 1, message: 'ok' } }),
    addAllowRule: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    removeAllowRule: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    listSessions: async () => ({ ok: true, value: { sessions: [session], approvals: [], controlModes: ['shared', 'agent-busy', 'user-locked'] } }),
    openSession: async raw => { openCalls.push(raw); return { ok: true, value: { session } }; },
    readScreen: async () => ({ ok: true, value: { session, revision: 1, totalLines: 1, fromLine: 1, lines: [] } }),
    readRawOutput: async raw => {
      if ((raw.afterSeq ?? 0) === 0) {
        seqCounter = 1;
        return { ok: true, value: { session, seq: 1, reset: false, data: 'D:\\demo>' } };
      }
      return { ok: true, value: { session, seq: seqCounter, reset: false, data: '' } };
    },
    writeInput: async raw => {
      seqCounter += 1;
      return {
        ok: true,
        value: {
          ok: true,
          raw: { session, seq: seqCounter, reset: false, data: raw.data },
        },
      };
    },
    runUserCommand: async raw => ({
      ok: true,
      value: {
        ok: true,
        raw: { session, seq: ++seqCounter, reset: false, data: `\r\n${raw.command}\r\n` },
      },
    }),
    setControlMode: async () => ({ ok: true, value: { session } }),
    interruptSession: async () => ({ ok: true, value: { session } }),
    resizeSession: async raw => { resizeCalls.push([raw.cols, raw.rows]); return { ok: true, value: { ok: true } }; },
    closeSession: async () => ({ ok: true, value: { closed: true } }),
    decideApproval: async () => ({ ok: true, value: { resolved: true } }),
  };

  const store = createTerminalStore(api);
  try {
    await store.resizeSession('term-raw-1', 90, 28);
    await store.resizeSession('term-raw-1', 90, 28);
    assert.equal(resizeCalls.length, 1, 'identical resize should be deduplicated');

    await store.openSession(undefined, 'D:\\demo', false);
    assert.deepEqual({ cols: openCalls[0].cols, rows: openCalls[0].rows }, { cols: 90, rows: 28 });

    await store.writeInput('term-raw-1', 'dir\r');
    const rawStream = store.getSnapshot().rawStreams['term-raw-1'];
    assert.ok(rawStream);
    assert.equal(rawStream.chunks.map(c => c.data).join(''), 'D:\\demo>dir\r');
  } finally {
    store.dispose();
  }
});

test('TerminalWorkbench keeps DOM focus on IME textarea across consecutive Enters advancing PTY cursor lineNumber', async () => {
  const virtualConsole = new VirtualConsole();
  virtualConsole.sendTo(console, { omitJSDOMErrors: true });
  const dom = new JSDOM('<div id="app"></div>', { virtualConsole });
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  let cursorLine = 1;
  let revision = 1;
  const ptySession = {
    termSessionId: 'pty-focus-1',
    profileId: 'builtin-local-cmd',
    profileName: 'CMD 命令提示符 (本机)',
    kind: 'local-shell',
    shellDialect: 'cmd',
    elevated: false,
    isPty: true,
    title: 'cmd.exe',
    cwd: 'D:\\demo',
    state: 'running',
    controlMode: 'shared',
    lastExitCode: null,
    revision: 1,
    totalLines: 1,
    securityPolicy: { level: 'guard-destructive', allowlist: [] },
    createdAt: 1,
    updatedAt: 1,
  };

  const makeScreen = () => {
    const lines = Array.from({ length: cursorLine }, (_, idx) => ({
      lineNumber: idx + 1,
      text: 'D:\\demo>',
      spans: [{ text: 'D:\\demo>' }],
    }));
    return {
      session: { ...ptySession, revision, totalLines: cursorLine },
      revision,
      totalLines: cursorLine,
      fromLine: 1,
      lines,
      cursor: { lineNumber: cursorLine, col: 'D:\\demo>'.length },
    };
  };

  const store = createTerminalStore({
    listProfiles: async () => ({ ok: true, value: { profiles: [] } }),
    upsertProfile: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    deleteProfile: async () => ({ ok: true, value: { deleted: true } }),
    testConnection: async () => ({ ok: true, value: { ok: true, latencyMs: 1, message: 'ok' } }),
    addAllowRule: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    removeAllowRule: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    listSessions: async () => ({ ok: true, value: { sessions: [ptySession], approvals: [], controlModes: ['shared', 'agent-busy', 'user-locked'] } }),
    openSession: async () => ({ ok: true, value: { session: ptySession } }),
    readScreen: async () => ({ ok: true, value: makeScreen() }),
    writeInput: async raw => {
      if (raw.data === '\r') {
        cursorLine += 1;
        revision += 1;
      }
      return { ok: true, value: { ok: true, screen: makeScreen() } };
    },
    runUserCommand: async () => ({ ok: true, value: { ok: true, screen: makeScreen() } }),
    setControlMode: async () => ({ ok: true, value: { session: ptySession } }),
    interruptSession: async () => ({ ok: true, value: { session: ptySession } }),
    resizeSession: async () => ({ ok: true, value: { ok: true } }),
    closeSession: async () => ({ ok: true, value: { closed: true } }),
    decideApproval: async () => ({ ok: true, value: { resolved: true } }),
  });

  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app'));
  try {
    await act(async () => {
      await store.openSession(undefined, 'D:\\demo', false);
      root.render(React.createElement(TerminalWorkbench, {
        store,
        style: { width: 480, height: 500 },
        onOpenHostManager: () => {},
      }));
      await sleep(30);
    });

    const inputEl = dom.window.document.querySelector('[aria-label="终端命令输入"]');
    assert.ok(inputEl);
    inputEl.focus();
    assert.equal(dom.window.document.activeElement, inputEl);

    for (let i = 1; i <= 3; i++) {
      await act(async () => {
        dom.window.document.activeElement.dispatchEvent(
          new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
        );
        await sleep(30);
      });
      assert.equal(
        dom.window.document.activeElement,
        inputEl,
        `activeElement must remain on IME textarea after Enter #${i}`,
      );
      assert.equal(dom.window.document.querySelector('[aria-label="终端命令输入"]'), inputEl, 'textarea DOM node must stay stably mounted');
    }

    const viewport = dom.window.document.querySelector('.sessivra-term-viewport');
    assert.equal(viewport.querySelectorAll('.sessivra-term-line').length, 4);
  } finally {
    store.dispose();
    await act(async () => root.unmount());
    dom.window.close();
    Object.assign(globalThis, previous);
  }
});

test('terminal tabs decouple close button from [role="tab"], hide tabbar scrollbar without fixed 60px cap, and auto-scroll expanded modal options', async () => {
  assert.ok(terminalStyles.includes('scrollbar-width: none'));
  assert.equal(terminalStyles.includes('max-width: calc(100% - 60px)'), false);
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(terminalStyles), false);
  assert.equal(/\brgba?\s*\(/i.test(terminalStyles), false);

  const virtualConsole = new VirtualConsole();
  virtualConsole.sendTo(console, { omitJSDOMErrors: true });
  const dom = new JSDOM('<div id="app"></div>', { virtualConsole });
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const s1 = {
    termSessionId: 'tab-1',
    profileId: 'builtin-local-cmd',
    profileName: 'CMD',
    kind: 'local-shell',
    shellDialect: 'cmd',
    elevated: false,
    isPty: true,
    title: 'cmd.exe',
    cwd: 'D:\\demo',
    state: 'running',
    controlMode: 'shared',
    lastExitCode: null,
    revision: 1,
    totalLines: 1,
    securityPolicy: { level: 'guard-destructive', allowlist: [] },
    createdAt: 1,
    updatedAt: 1,
  };
  const s2 = {
    ...s1,
    termSessionId: 'tab-2',
    profileId: 'builtin-local-powershell',
    profileName: 'Windows PowerShell',
    shellDialect: 'powershell',
    title: 'powershell.exe',
  };
  let activeProfile = {
    id: 'ssh-1',
    name: 'prod-box',
    group: '远程服务器',
    kind: 'ssh',
    shellDialect: 'bash',
    elevated: false,
    host: '10.0.0.1',
    port: 22,
    username: 'root',
    authType: 'password',
    securityPolicy: { level: 'guard-destructive', allowlist: [] },
    hasPassword: false,
    hasPrivateKeyContent: false,
    hasPassphrase: false,
    createdAt: 1,
    updatedAt: 1,
  };
  const api = {
    listProfiles: async () => ({ ok: true, value: { profiles: [activeProfile] } }),
    upsertProfile: async () => ({ ok: true, value: { profile: activeProfile } }),
    deleteProfile: async () => ({ ok: true, value: { deleted: true } }),
    testConnection: async () => ({ ok: true, value: { ok: true, latencyMs: 1, message: 'ok' } }),
    addAllowRule: async () => ({ ok: true, value: { profile: activeProfile } }),
    removeAllowRule: async () => ({ ok: true, value: { profile: activeProfile } }),
    listSessions: async () => ({ ok: true, value: { sessions: [s1, s2], approvals: [], controlModes: ['shared', 'agent-busy', 'user-locked'] } }),
    openSession: async () => ({ ok: true, value: { session: s1 } }),
    readScreen: async raw => ({
      ok: true,
      value: {
        session: raw.termSessionId === 'tab-2' ? s2 : s1,
        revision: 1,
        totalLines: 1,
        fromLine: 1,
        lines: [{ lineNumber: 1, text: 'D:\\demo>', spans: [{ text: 'D:\\demo>' }] }],
      },
    }),
    writeInput: async () => ({ ok: true, value: { ok: true } }),
    runUserCommand: async () => ({ ok: true, value: { ok: true } }),
    setControlMode: async () => ({ ok: true, value: { session: s1 } }),
    interruptSession: async () => ({ ok: true, value: { session: s1 } }),
    resizeSession: async () => ({ ok: true, value: { ok: true } }),
    closeSession: async () => ({ ok: true, value: { closed: true } }),
    decideApproval: async () => ({ ok: true, value: { resolved: true } }),
  };

  const store = createTerminalStore(api);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app'));
  try {
    await act(async () => {
      await store.refreshAll();
      store.setOpen(true);
      root.render(React.createElement(TerminalWorkbench, {
        store,
        style: { width: 420, height: 500 },
        onOpenHostManager: () => {},
      }));
      await sleep(30);
    });

    const tab1 = dom.window.document.querySelector('#sessivra-term-tab-tab-1');
    const tab2 = dom.window.document.querySelector('#sessivra-term-tab-tab-2');
    const close1 = dom.window.document.querySelector('#sessivra-term-tab-close-tab-1');
    const close2 = dom.window.document.querySelector('#sessivra-term-tab-close-tab-2');
    const collapseBtn = dom.window.document.querySelector('#sessivra-term-workbench-collapse');
    assert.ok(tab1 && tab1.tagName === 'BUTTON' && tab1.getAttribute('role') === 'tab');
    assert.ok(tab2 && tab2.tagName === 'BUTTON' && tab2.getAttribute('role') === 'tab');
    assert.ok(close1 && close1.classList.contains('sessivra-term-tab-close'));
    assert.ok(close2 && close2.classList.contains('sessivra-term-tab-close'));
    assert.equal(close1.closest('[role="tab"]'), null, 'close button must be a sibling outside [role="tab"]');
    assert.equal(close2.closest('[role="tab"]'), null, 'close button must be a sibling outside [role="tab"]');
    assert.ok(collapseBtn && collapseBtn.getAttribute('aria-label') === '收起终端');

    await act(async () => {
      tab1.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await sleep(20);
    });
    assert.equal(store.getSnapshot().activeTermId, 'tab-2');

    await act(async () => {
      root.render(React.createElement(TerminalHostsPage, {
        store,
        onOpenWorkbench: () => {},
      }));
      await sleep(20);
    });
    const configBtn = [...dom.window.document.querySelectorAll('button')].find(b => b.textContent.includes('策略与配置'));
    assert.ok(configBtn);
    await act(async () => {
      configBtn.click();
    });

    let scrolledHasCwd = false;
    const origScrollIntoView = dom.window.HTMLElement.prototype.scrollIntoView;
    dom.window.HTMLElement.prototype.scrollIntoView = function () {
      if (this.querySelector('#term-cwd')) scrolledHasCwd = true;
    };
    try {
      const advToggle = dom.window.document.querySelector('.sessivra-term-adv-toggle');
      assert.ok(advToggle);
      await act(async () => {
        advToggle.click();
      });
      assert.equal(scrolledHasCwd, true, 'expanding advanced options should scroll the revealed fields into view');
    } finally {
      dom.window.HTMLElement.prototype.scrollIntoView = origScrollIntoView;
    }
  } finally {
    store.dispose();
    await act(async () => root.unmount());
    dom.window.close();
    Object.assign(globalThis, previous);
  }
});

test('testConnection RPC supports unsaved drafts, resolves vault fallback non-destructively, and formats SSH errors', { timeout: 20000 }, async t => {
  // Secret resolution merges in memory without losing base secrets
  const resolvedFallback = resolveDraftSecrets({ password: 'saved-pw', passphrase: 'pp' }, undefined);
  assert.deepEqual(resolvedFallback, { password: 'saved-pw', passphrase: 'pp' });
  const resolvedOverride = resolveDraftSecrets({ password: 'saved-pw' }, { password: 'draft-pw' });
  assert.equal(resolvedOverride.password, 'draft-pw');
  const resolvedCleared = resolveDraftSecrets({ password: 'saved-pw' }, { password: null });
  assert.equal('password' in resolvedCleared, false);

  // Error classifier distinguishes wrong credentials vs network vs host key
  assert.match(
    formatSshProbeError({ stderr: 'Permission denied (publickey,password).' }, 'password', false),
    /用户名或密码不正确/,
  );
  assert.match(
    formatSshProbeError({ stderr: 'Permission denied (publickey).' }, 'privateKey', true),
    /用户名或所选私钥不被服务器接受/,
  );
  assert.match(
    formatSshProbeError({ stderr: 'ssh: connect to host 10.0.0.1 port 22: Connection refused' }, 'password', false),
    /连接被拒绝/,
  );
  assert.match(
    formatSshProbeError({ stderr: 'ssh: Could not resolve hostname bad.invalid: Name or service not known' }, 'password', false),
    /无法解析主机地址/,
  );
  assert.match(
    formatSshProbeError({ killed: true, signal: 'SIGTERM', stderr: '' }, 'password', false),
    /连接超时/,
  );

  const env = await host();
  t.after(() => env.close());

  const beforeCount = (await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'listProfiles',
    args: { input: {} },
    peer: env.peer,
  })).profiles.length;

  // Missing host / password preflight on unsaved SSH draft
  const missingHost = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'testConnection',
    args: {
      input: {
        draft: {
          kind: 'ssh',
          shellDialect: 'bash',
          host: '',
          port: 22,
          username: 'root',
          authType: 'password',
        },
      },
    },
    peer: env.peer,
  });
  assert.equal(missingHost.ok, false);
  assert.match(missingHost.message, /主机地址/);

  const missingPassword = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'testConnection',
    args: {
      input: {
        draft: {
          kind: 'ssh',
          shellDialect: 'bash',
          host: '127.0.0.1',
          port: 22,
          username: 'root',
          authType: 'password',
        },
      },
    },
    peer: env.peer,
  });
  assert.equal(missingPassword.ok, false);
  assert.match(missingPassword.message, /登录密码/);

  // Real local-shell draft succeeds without saving
  const localDraftRes = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'testConnection',
    args: {
      input: {
        draft: {
          kind: 'local-shell',
          shellDialect: process.platform === 'win32' ? 'cmd' : 'bash',
        },
      },
    },
    peer: env.peer,
  });
  assert.equal(localDraftRes.ok, true);

  // Refused port against real ssh binary
  const closedPort = await new Promise((resolve, reject) => {
    const srv = createTcpServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(err => (err ? reject(err) : resolve(port)));
    });
  });

  const refusedRes = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'testConnection',
    args: {
      input: {
        draft: {
          kind: 'ssh',
          shellDialect: 'bash',
          host: '127.0.0.1',
          port: closedPort,
          username: 'deploy',
          authType: 'password',
          secrets: { password: 'draft-password' },
        },
      },
    },
    peer: env.peer,
  });
  assert.equal(refusedRes.ok, false);
  assert.match(refusedRes.message, /连接被拒绝/);

  // Testing drafts must never persist new profiles
  const afterDraftCount = (await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'listProfiles',
    args: { input: {} },
    peer: env.peer,
  })).profiles.length;
  assert.equal(afterDraftCount, beforeCount);

  // Save an existing profile with password and ensure draft tests fall back to or clear in memory without overwriting vault
  const saved = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'upsertProfile',
    args: {
      input: {
        name: 'existing-ssh',
        kind: 'ssh',
        shellDialect: 'bash',
        host: '127.0.0.1',
        port: closedPort,
        username: 'deploy',
        authType: 'password',
        secrets: { password: 'stored-secret' },
      },
    },
    peer: env.peer,
  });
  assert.equal(saved.profile.hasPassword, true);

  // Omitting password in draft falls back to vault password (passes preflight and hits SSH probe)
  const existingFallback = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'testConnection',
    args: {
      input: {
        draft: {
          id: saved.profile.id,
          kind: 'ssh',
          shellDialect: 'bash',
          host: '127.0.0.1',
          port: closedPort,
          username: 'deploy',
          authType: 'password',
        },
      },
    },
    peer: env.peer,
  });
  assert.equal(existingFallback.ok, false);
  assert.match(existingFallback.message, /连接被拒绝/);

  // Explicit password: null inside draft triggers missing-password message yet leaves stored vault password untouched
  const clearedInDraft = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'testConnection',
    args: {
      input: {
        draft: {
          id: saved.profile.id,
          kind: 'ssh',
          shellDialect: 'bash',
          host: '127.0.0.1',
          port: closedPort,
          username: 'deploy',
          authType: 'password',
          secrets: { password: null },
        },
      },
    },
    peer: env.peer,
  });
  assert.equal(clearedInDraft.ok, false);
  assert.match(clearedInDraft.message, /登录密码/);

  const stillStored = (await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'listProfiles',
    args: { input: {} },
    peer: env.peer,
  })).profiles.find(p => p.id === saved.profile.id);
  assert.equal(stillStored.hasPassword, true);
});

test('TerminalHostsPage modal tests unsaved drafts, flags invalid fields, and clears stale status on input', async () => {
  const virtualConsole = new VirtualConsole();
  virtualConsole.sendTo(console, { omitJSDOMErrors: true });
  const dom = new JSDOM('<div id="app"></div>', { virtualConsole });
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const capturedPayloads = [];
  const savedProfile = {
    id: 'ssh-existing',
    name: 'prod-existing',
    group: '远程服务器',
    kind: 'ssh',
    shellDialect: 'bash',
    elevated: false,
    host: '10.0.0.5',
    port: 2222,
    username: 'ops',
    authType: 'password',
    securityPolicy: { level: 'guard-destructive', allowlist: [] },
    hasPassword: true,
    hasPrivateKeyContent: false,
    hasPassphrase: false,
    createdAt: 1,
    updatedAt: 1,
  };
  const api = {
    listProfiles: async () => ({ ok: true, value: { profiles: [savedProfile] } }),
    upsertProfile: async () => ({ ok: true, value: { profile: savedProfile } }),
    deleteProfile: async () => ({ ok: true, value: { deleted: true } }),
    testConnection: async raw => {
      capturedPayloads.push(raw);
      const draft = raw.draft;
      if (draft?.secrets?.password === 'wrong-pw') {
        return {
          ok: true,
          value: { ok: false, latencyMs: 18, message: '认证失败：用户名或密码不正确（Permission denied）' },
        };
      }
      return {
        ok: true,
        value: { ok: true, latencyMs: 24, message: 'SSH 连接与认证成功', remoteInfo: 'Linux 6.6 · ops' },
      };
    },
    addAllowRule: async () => ({ ok: true, value: { profile: savedProfile } }),
    removeAllowRule: async () => ({ ok: true, value: { profile: savedProfile } }),
    listSessions: async () => ({ ok: true, value: { sessions: [], approvals: [], controlModes: ['shared', 'agent-busy', 'user-locked'] } }),
    openSession: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    readScreen: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    writeInput: async () => ({ ok: true, value: { ok: true } }),
    runUserCommand: async () => ({ ok: true, value: { ok: true } }),
    setControlMode: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    interruptSession: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    resizeSession: async () => ({ ok: true, value: { ok: true } }),
    closeSession: async () => ({ ok: true, value: { closed: true } }),
    decideApproval: async () => ({ ok: true, value: { resolved: true } }),
  };

  const setInputValue = (el, val) => {
    const desc = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value');
    desc.set.call(el, val);
    el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  };

  const store = createTerminalStore(api);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app'));
  try {
    await act(async () => {
      await store.refreshAll();
      root.render(React.createElement(TerminalHostsPage, {
        store,
        onOpenWorkbench: () => {},
      }));
      await sleep(20);
    });

    const addBtn = [...dom.window.document.querySelectorAll('button')].find(b => b.textContent.includes('新增远程主机'));
    assert.ok(addBtn);
    await act(async () => {
      addBtn.click();
    });

    const testBtn = dom.window.document.querySelector('#sessivra-term-modal-test-btn');
    assert.ok(testBtn);
    assert.equal(testBtn.getAttribute('type'), 'button');

    // Empty host preflight marks #term-host aria-invalid and focuses it
    await act(async () => {
      testBtn.click();
    });
    const hostInput = dom.window.document.querySelector('#term-host');
    const resultBanner = dom.window.document.querySelector('#sessivra-term-modal-test-result');
    assert.equal(hostInput.getAttribute('aria-invalid'), 'true');
    assert.equal(dom.window.document.activeElement, hostInput);
    assert.ok(resultBanner && resultBanner.getAttribute('data-ok') === 'false');
    assert.match(resultBanner.textContent, /主机地址/);
    assert.equal(capturedPayloads.length, 0);

    // Editing host immediately clears invalid state and stale banner
    await act(async () => {
      setInputValue(hostInput, '10.0.0.88');
    });
    assert.equal(hostInput.getAttribute('aria-invalid'), null);
    assert.equal(dom.window.document.querySelector('#sessivra-term-modal-test-result'), null);

    // Fill password and run draft probe
    const passInput = dom.window.document.querySelector('#term-password');
    await act(async () => {
      setInputValue(passInput, 'wrong-pw');
    });
    await act(async () => {
      testBtn.click();
      await sleep(20);
    });
    assert.equal(capturedPayloads.length, 1);
    assert.equal(capturedPayloads[0].draft.host, '10.0.0.88');
    assert.equal(capturedPayloads[0].draft.secrets.password, 'wrong-pw');
    const badResult = dom.window.document.querySelector('#sessivra-term-modal-test-result');
    assert.ok(badResult && badResult.getAttribute('data-ok') === 'false');
    assert.match(badResult.textContent, /用户名或密码不正确/);

    // Fix password and test again -> succeeds
    await act(async () => {
      setInputValue(passInput, 'right-pw');
    });
    assert.equal(dom.window.document.querySelector('#sessivra-term-modal-test-result'), null);
    await act(async () => {
      testBtn.click();
      await sleep(20);
    });
    const okResult = dom.window.document.querySelector('#sessivra-term-modal-test-result');
    assert.ok(okResult && okResult.getAttribute('data-ok') === 'true');
    assert.match(okResult.textContent, /SSH 连接与认证成功/);

    // Close modal and open existing profile with stored password -> clicking 测试连接 works without retyping password
    const cancelBtn = [...dom.window.document.querySelectorAll('button')].find(b => b.textContent.trim() === '取消');
    await act(async () => {
      cancelBtn.click();
    });
    const editBtn = dom.window.document.querySelector('#sessivra-term-card-edit-ssh-existing');
    assert.ok(editBtn);
    assert.equal(editBtn.getAttribute('aria-label'), '策略与配置 prod-existing');
    await act(async () => {
      editBtn.click();
    });
    const existingTestBtn = dom.window.document.querySelector('#sessivra-term-modal-test-btn');
    await act(async () => {
      existingTestBtn.click();
      await sleep(20);
    });
    assert.equal(capturedPayloads.at(-1).draft.id, 'ssh-existing');
    assert.equal(capturedPayloads.at(-1).draft.secrets, undefined);
    const existingResult = dom.window.document.querySelector('#sessivra-term-modal-test-result');
    assert.ok(existingResult && existingResult.getAttribute('data-ok') === 'true');
  } finally {
    store.dispose();
    await act(async () => root.unmount());
    dom.window.close();
    Object.assign(globalThis, previous);
  }
});

test('WAITING_INPUT_RE and live command handoff detect Chinese/English sudo password prompts and allow user input while agent-busy', async t => {
  assert.equal(WAITING_INPUT_RE.test('[sudo] wgkj 的密码：'), true);
  assert.equal(WAITING_INPUT_RE.test('[sudo] password for wgkj: '), true);
  assert.equal(WAITING_INPUT_RE.test("wgkj@host's password:"), true);
  assert.equal(WAITING_INPUT_RE.test('Continue? [y/N]'), true);
  assert.equal(WAITING_INPUT_RE.test('normal log output line'), false);

  const env = await host();
  t.after(() => env.close());
  const a = await env.create('session-term-sudo');

  const workDir = await mkdtemp(join(tmpdir(), 'sessivra-sudo-test-'));
  t.after(() => rm(workDir, { recursive: true, force: true }));

  const profList = value(await env.tool(a.agent, 'sessivra_term_profiles', {}));
  const localProfile = profList.profiles.find(p => p.kind === 'local-shell');
  assert.ok(localProfile);

  const opened = value(await env.tool(a.agent, 'sessivra_term_open', {
    profileId: localProfile.id,
    cwd: workDir,
    reuseExisting: false,
  }));
  assert.equal(opened.state, 'running');
  const termSessionId = opened.termSessionId;

  const nodeBin = process.execPath.includes(' ') ? `"${process.execPath}"` : process.execPath;
  const scriptCmd = `${nodeBin} -e "process.stdout.write('[sudo] wgkj \\u7684\\u5bc6\\u7801\\uff1a'); process.stdin.setEncoding('utf8'); process.stdin.once('data', d => { console.log('AUTH_OK:' + d.trim().length); process.exit(0); });"`;

  const firstStep = value(await env.tool(a.agent, 'sessivra_term_exec', {
    termSessionId,
    command: scriptCmd,
    waitMs: 5000,
  }));
  assert.equal(firstStep.status, 'waiting-input', `expected waiting-input, got ${JSON.stringify(firstStep)}`);
  assert.match(firstStep.waitingInputPrompt || '', /的密码：/);
  assert.match(firstStep.guidance || '', /右侧终端/);

  const listed = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'listSessions',
    args: {},
    peer: env.peer,
  });
  const summaryAfter = listed.sessions.find(s => s.termSessionId === termSessionId);
  assert.equal(summaryAfter?.waitingInput, true);
  assert.equal(summaryAfter?.controlMode, 'agent-busy');

  // User types password directly into interactive terminal WHILE controlMode is agent-busy!
  await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'writeInput',
    args: { input: { termSessionId, data: 's3cr3t\r\n' } },
    peer: env.peer,
  });

  const finalStep = value(await env.tool(a.agent, 'sessivra_term_wait', {
    termSessionId,
    commandId: firstStep.commandId,
    waitMs: 5000,
  }));
  assert.equal(finalStep.status, 'completed', `expected completed after password input, got ${JSON.stringify(finalStep)}`);
  assert.equal(finalStep.exitCode, 0);
  assert.match(finalStep.output, /AUTH_OK:6/);

  const listedDone = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'listSessions',
    args: {},
    peer: env.peer,
  });
  const summaryDone = listedDone.sessions.find(s => s.termSessionId === termSessionId);
  assert.equal(Boolean(summaryDone?.waitingInput), false);
  assert.equal(summaryDone?.controlMode, 'shared');
});

test('SSH openSession failure surfaces exact diagnostic error to Agent and isolates Windows CWD', async t => {
  const srv = createTcpServer();
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const addr = srv.address();
  const closedPort = addr.port;
  await new Promise(r => srv.close(r));

  const env = await host();
  t.after(() => env.close());
  const a = await env.create('session-term-ssh-err');

  const upserted = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'upsertProfile',
    args: {
      input: {
        name: 'refused-ssh',
        group: '测试分组',
        kind: 'ssh',
        shellDialect: 'bash',
        elevated: false,
        host: '127.0.0.1',
        port: closedPort,
        username: 'tester',
        authType: 'password',
        strictHostKeyChecking: 'no',
        secrets: { password: 'demo-password' },
      },
    },
    peer: env.peer,
  });

  const openRes = await env.tool(a.agent, 'sessivra_term_open', {
    profileId: upserted.profile.id,
  });
  assert.equal(openRes.isError, true, 'expected tool error on refused SSH host');
  const errText = openRes.error?.message || '';
  assert.match(errText, /连接被拒绝|Connection refused/i);
  assert.equal(errText.includes('TERMINAL_SESSION_NOT_RUNNING'), false);

  const listed = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'listSessions',
    args: {},
    peer: env.peer,
  });
  assert.equal(listed.sessions.some(s => s.profileId === upserted.profile.id), false);
});

test('TerminalOps RPC handles metrics sampling and local file CRUD + M2 UI components render cleanly', async t => {
  const env = await host();
  t.after(() => env.close());
  const a = await env.create('session-term-ops');

  const workDir = await mkdtemp(join(tmpdir(), 'sessivra-m2-ops-'));
  t.after(() => rm(workDir, { recursive: true, force: true }));

  const profList = value(await env.tool(a.agent, 'sessivra_term_profiles', {}));
  const localProfile = profList.profiles.find(p => p.kind === 'local-shell');
  assert.ok(localProfile);

  const opened = value(await env.tool(a.agent, 'sessivra_term_open', {
    profileId: localProfile.id,
    cwd: workDir,
    reuseExisting: false,
  }));
  const termSessionId = opened.termSessionId;

  const metrics = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'sampleMetrics',
    args: { input: { termSessionId } },
    peer: env.peer,
  });
  assert.ok(metrics.memTotalBytes > 0);
  assert.equal(typeof metrics.cpuPercent, 'number');

  await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'mkdirPath',
    args: { input: { termSessionId, dirPath: workDir, name: 'sub-dir' } },
    peer: env.peer,
  });

  const filePath = join(workDir, 'sub-dir', 'config.env');
  await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'writeFile',
    args: { input: { termSessionId, path: filePath, content: 'PORT=8080\n' } },
    peer: env.peer,
  });

  const readRes = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'readFile',
    args: { input: { termSessionId, path: filePath } },
    peer: env.peer,
  });
  assert.equal(readRes.content, 'PORT=8080\n');

  await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'uploadFile',
    args: { input: { termSessionId, dirPath: join(workDir, 'sub-dir'), fileName: 'hello.txt', dataBase64: Buffer.from('upload-ok', 'utf8').toString('base64') } },
    peer: env.peer,
  });

  const dlRes = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'downloadFile',
    args: { input: { termSessionId, path: join(workDir, 'sub-dir', 'hello.txt') } },
    peer: env.peer,
  });
  assert.equal(Buffer.from(dlRes.dataBase64, 'base64').toString('utf8'), 'upload-ok');

  const listRes = await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'listFiles',
    args: { input: { termSessionId, path: join(workDir, 'sub-dir') } },
    peer: env.peer,
  });
  assert.deepEqual(listRes.entries.map(e => e.name).sort(), ['config.env', 'hello.txt']);

  await env.ctx.typertGateway.invoke({
    namespace: 'sessivraTerminals',
    method: 'deletePath',
    args: { input: { termSessionId, path: filePath } },
    peer: env.peer,
  });

  // JSDOM test for Monitor Bar, Top Processes Popover, Waiting Input Banner, and Files Drawer
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/',
    virtualConsole: new VirtualConsole(),
  });
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const mockSession = {
    termSessionId: 't-m2',
    profileId: 'ssh-prod',
    profileName: 'wgkj_local',
    kind: 'ssh',
    shellDialect: 'bash',
    elevated: false,
    isPty: true,
    title: 'wgkj_local',
    cwd: '/home/wgkj',
    state: 'running',
    controlMode: 'agent-busy',
    waitingInput: true,
    waitingInputPrompt: '[sudo] wgkj 的密码：',
    lastExitCode: null,
    revision: 1,
    totalLines: 2,
    securityPolicy: { level: 'guard-destructive', allowlist: [] },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  let currentSession = mockSession;
  const listFilesCalls = [];
  const mockApi = {
    listProfiles: async () => ({
      ok: true,
      value: {
        profiles: [{
          id: 'ssh-prod',
          name: 'wgkj_local',
          group: '远程服务器',
          kind: 'ssh',
          shellDialect: 'bash',
          host: '192.168.31.92',
          port: 22,
          username: 'wgkj',
          authType: 'password',
          strictHostKeyChecking: 'accept-new',
          elevated: false,
          builtin: false,
          securityPolicy: { level: 'guard-destructive', allowlist: [] },
          hasPassword: true,
          hasPrivateKeyContent: false,
          hasPassphrase: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }],
      },
    }),
    upsertProfile: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    deleteProfile: async () => ({ ok: true, value: { deleted: true } }),
    testConnection: async () => ({ ok: true, value: { ok: true, latencyMs: 10, message: 'ok' } }),
    addAllowRule: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    removeAllowRule: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    listSessions: async () => ({ ok: true, value: { sessions: [currentSession], approvals: [], controlModes: ['shared', 'agent-busy', 'user-locked'] } }),
    openSession: async () => ({ ok: true, value: { session: currentSession } }),
    readScreen: async () => ({ ok: true, value: { session: currentSession, revision: 1, totalLines: 2, fromLine: 1, lines: [{ lineNumber: 1, text: '[sudo] wgkj 的密码：', spans: [{ text: '[sudo] wgkj 的密码：' }] }] } }),
    writeInput: async () => ({ ok: true, value: { ok: true } }),
    runUserCommand: async () => ({ ok: true, value: { ok: true } }),
    setControlMode: async () => ({ ok: true, value: { session: currentSession } }),
    interruptSession: async () => ({ ok: true, value: { session: currentSession } }),
    resizeSession: async () => ({ ok: true, value: { ok: true } }),
    closeSession: async () => ({ ok: true, value: { closed: true } }),
    decideApproval: async () => ({ ok: true, value: { resolved: true } }),
    sampleMetrics: async () => ({
      ok: true,
      value: {
        sampledAt: Date.now(),
        cpuPercent: 18.4,
        memUsedBytes: 2 * 1024 ** 3,
        memTotalBytes: 8 * 1024 ** 3,
        memPercent: 25,
        diskPercent: 42,
        rxBytesPerSec: 1200,
        txBytesPerSec: 640,
        topProcesses: [{ pid: 412, command: 'node', cpuPercent: 12.1, memPercent: 4.5 }],
      },
    }),
    listFiles: async input => {
      listFilesCalls.push(input.path ?? currentSession.cwd);
      const targetCwd = input.path ?? currentSession.cwd;
      return {
        ok: true,
        value: {
          cwd: targetCwd,
          parentPath: '/home',
          sep: '/',
          entries: [{ name: 'docker-compose.yml', path: `${targetCwd}/docker-compose.yml`, kind: 'file', size: 512, mtimeMs: Date.now() }],
        },
      };
    },
  };

  const store = createTerminalStore(mockApi);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app'));
  try {
    await act(async () => {
      store.setOpen(true);
      await store.refreshAll();
      root.render(React.createElement(TerminalWorkbench, {
        store,
        style: { top: 0, right: 0, bottom: 0, width: 520 },
        onOpenHostManager: () => {},
      }));
      await sleep(25);
    });

    const waitingBanner = dom.window.document.querySelector('#sessivra-term-waiting-banner');
    assert.ok(waitingBanner, 'waiting-input banner should show when waitingInput=true');
    assert.match(waitingBanner.textContent, /\[sudo\] wgkj 的密码：/);
    assert.equal(waitingBanner.textContent.includes('等待输入'), false, 'waiting-input banner should use icon instead of 等待输入 badge text');

    await act(async () => {
      dom.window.document.querySelector('#sessivra-term-workbench-picker').click();
    });
    const pickerMenu = dom.window.document.querySelector('.sessivra-term-picker-menu');
    assert.ok(pickerMenu);
    assert.equal(pickerMenu.querySelectorAll('.sessivra-term-tag').length, 0, 'picker items should use icons instead of TermTag badges');
    assert.ok(pickerMenu.querySelector('.sessivra-term-picker-item-icon'), 'picker items should render environment icon');
    await act(async () => {
      dom.window.document.querySelector('#sessivra-term-workbench-picker').click();
    });

    const monToggle = dom.window.document.querySelector('#sessivra-term-workbench-monitor');
    const filesToggle = dom.window.document.querySelector('#sessivra-term-workbench-files');
    assert.ok(monToggle && filesToggle);
    assert.equal(dom.window.document.querySelector('#sessivra-term-monitor-bar'), null);
    assert.equal(dom.window.document.querySelector('#sessivra-term-files-drawer'), null);

    await act(async () => {
      monToggle.click();
      filesToggle.click();
      await sleep(30);
    });

    const monBar = dom.window.document.querySelector('#sessivra-term-monitor-bar');
    assert.ok(monBar);
    assert.match(monBar.textContent, /18\.4%/);

    await act(async () => {
      dom.window.document.querySelector('#sessivra-term-top-toggle').click();
    });
    const topPop = dom.window.document.querySelector('#sessivra-term-top-popover');
    assert.ok(topPop);
    assert.match(topPop.textContent, /node/);

    const drawer = dom.window.document.querySelector('#sessivra-term-files-drawer');
    assert.ok(drawer);
    assert.match(drawer.textContent, /docker-compose\.yml/);

    await act(async () => {
      dom.window.document.querySelector('#sessivra-term-files-newfile').click();
    });
    const createConfirm = dom.window.document.querySelector('#sessivra-term-files-create-confirm');
    const createCancel = dom.window.document.querySelector('#sessivra-term-files-create-cancel');
    assert.ok(createConfirm && createCancel, 'inline create should render confirm and cancel icon buttons');
    assert.equal(createConfirm.textContent.trim(), '');
    assert.equal(createCancel.textContent.trim(), '');

    currentSession = { ...mockSession, cwd: '/var/www', updatedAt: Date.now() + 100 };
    await act(async () => {
      await store.refreshAll();
      await sleep(30);
    });
    assert.ok(listFilesCalls.includes('/var/www'), `files drawer should auto-follow session cwd changes: ${JSON.stringify(listFilesCalls)}`);
  } finally {
    store.dispose();
    await act(async () => root.unmount());
    dom.window.close();
    Object.assign(globalThis, previous);
  }
});

test('TerminalManager strips soft-wrapped and chunk-split sentinel echo while streaming prompts immediately', async () => {
  const manager = new TerminalManager();
  const wrapped = wrapCommandWithSentinels('cmd_ab12cd34', 'uname -sr && whoami', 'bash', true);
  assert.equal(wrapped.includes('\n'), false, 'single-line bash PTY command must not emit multi-line continuation > prompts');

  const written = [];
  const fakeBuffer = new TerminalBuffer();
  const fakeSession = {
    termSessionId: 'term-split-1',
    profileId: 'ssh-1',
    profileName: 'wgkj_local',
    kind: 'ssh',
    shellDialect: 'bash',
    elevated: false,
    isPty: true,
    title: 'wgkj_local',
    cwd: '/home/wgkj',
    state: 'running',
    controlMode: 'shared',
    waitingInput: false,
    lastExitCode: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    lastOutputAt: Date.now(),
    cols: 80,
    rows: 24,
    rawChunks: [],
    rawBytes: 0,
    rawBaseSeq: 1,
    rawSeq: 0,
    buffer: fakeBuffer,
    exitWaiters: new Set(),
    transport: {
      write: data => {
        written.push(data);
        const matchId = /__SV_BEGIN_%s__\\n'\s+'([^']+)'/.exec(data)?.[1] ?? '';
        assert.ok(matchId.startsWith('cmd_'), `expected commandId in wrapped command: ${data}`);
        const chunks = [
          `{ printf '\\n__SV_BE`,
          `GIN_%s__\\n' '${matchId}'; uname -sr && \r\nwhoami\r\n> ; __sv_ec=$?; printf '\\n__SV_EN`,
          `D_%s__:%d:%s\\n' '${matchId}' "$__sv_ec" "$PWD"\r\n\r\n__SV_BE`,
          `GIN_${matchId}__\r\nLinux 7.0.0-34-generic\r\n`,
          `[sudo] wgkj 的密码：`,
          `\r\nwgkj\r\n\r\n__SV_END_`,
          `${matchId}__:0:/tmp\r\nwgkj@host:~$ `,
        ];
        queueMicrotask(() => {
          for (const chunk of chunks) {
            manager.appendRawOutput(fakeSession, chunk, false);
            fakeBuffer.append(chunk);
          }
        });
      },
      interrupt: async () => {},
      close: async () => {},
    },
  };
  fakeBuffer.setSentinelHandler((match, lineNumber) => manager.handleSentinel(fakeSession, match, lineNumber));
  manager.sessions.set(fakeSession.termSessionId, fakeSession);

  const res = await manager.execCommand(fakeSession.termSessionId, 'uname -sr && whoami', 3000);
  assert.equal(res.status, 'completed');
  assert.equal(res.exitCode, 0);
  assert.equal(res.cwd, '/tmp');
  const raw = manager.readRawOutput(fakeSession.termSessionId).data;
  assert.ok(raw.includes('uname -sr && whoami'), `expected clean command line in raw output: ${JSON.stringify(raw)}`);
  assert.ok(raw.includes('Linux 7.0.0-34-generic'), 'expected command output in raw stream');
  assert.ok(raw.includes('[sudo] wgkj 的密码：'), 'expected prompt text preserved immediately in raw stream');
  assert.ok(raw.includes('wgkj@host:~$ '), 'expected trailing shell prompt preserved');
  assert.equal(raw.includes('__SV_'), false, `raw stream leaked __SV_ marker: ${JSON.stringify(raw)}`);
  assert.equal(raw.includes('printf'), false, `raw stream leaked sentinel printf: ${JSON.stringify(raw)}`);
  assert.equal(raw.includes('__sv_ec'), false, `raw stream leaked __sv_ec: ${JSON.stringify(raw)}`);
  assert.equal(raw.includes(':%d:%s'), false, `raw stream leaked format string: ${JSON.stringify(raw)}`);
});

test('TerminalStore deduplicates concurrent overlapping readRawOutput slices and TerminalManager syncs interactive CWD', async () => {
  const manager = new TerminalManager();
  const fakeBuffer = new TerminalBuffer();
  const fakeSession = {
    termSessionId: 'term-dedup-1',
    profileId: 'ssh-1',
    profileName: 'wgkj_local',
    kind: 'ssh',
    shellDialect: 'bash',
    elevated: false,
    isPty: true,
    title: 'wgkj_local',
    cwd: '/home/wgkj',
    remoteHome: '/home/wgkj',
    state: 'running',
    controlMode: 'shared',
    waitingInput: false,
    lastExitCode: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    lastOutputAt: Date.now(),
    cols: 80,
    rows: 24,
    rawChunks: [],
    rawBytes: 0,
    rawBaseSeq: 1,
    rawSeq: 0,
    buffer: fakeBuffer,
    exitWaiters: new Set(),
  };
  fakeBuffer.onChange(() => {
    manager.syncInteractivePromptCwd(fakeSession);
  });
  manager.sessions.set(fakeSession.termSessionId, fakeSession);

  // Feed Welcome banner across chunks and simulate overlapping afterSeq=0 reads
  manager.appendRawOutput(fakeSession, 'Welcome to Ubuntu 24.04\r\n', false);
  manager.appendRawOutput(fakeSession, 'wgkj@host:~$ ', false);
  const firstRead = manager.readRawOutput(fakeSession.termSessionId, 0);
  manager.appendRawOutput(fakeSession, 'ls\r\n', false);
  const concurrentZeroRead = manager.readRawOutput(fakeSession.termSessionId, 0);

  let readCall = 0;
  const store = createTerminalStore({
    listProfiles: async () => ({ ok: true, value: { profiles: [] } }),
    upsertProfile: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    deleteProfile: async () => ({ ok: true, value: { deleted: true } }),
    testConnection: async () => ({ ok: true, value: { ok: true, latencyMs: 1, message: 'ok' } }),
    addAllowRule: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    removeAllowRule: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    listSessions: async () => ({ ok: true, value: { sessions: [firstRead.session], approvals: [], controlModes: ['shared', 'agent-busy', 'user-locked'] } }),
    openSession: async () => ({ ok: true, value: { session: firstRead.session } }),
    readScreen: async () => ({ ok: true, value: { session: firstRead.session, revision: 1, totalLines: 1, fromLine: 1, lines: [] } }),
    readRawOutput: async () => {
      readCall++;
      return { ok: true, value: readCall === 1 ? firstRead : concurrentZeroRead };
    },
    writeInput: async () => ({ ok: true, value: { ok: true } }),
    runUserCommand: async () => ({ ok: true, value: { ok: true } }),
    setControlMode: async () => ({ ok: true, value: { session: firstRead.session } }),
    interruptSession: async () => ({ ok: true, value: { session: firstRead.session } }),
    resizeSession: async () => ({ ok: true, value: { ok: true } }),
    closeSession: async () => ({ ok: true, value: { closed: true } }),
    decideApproval: async () => ({ ok: true, value: { resolved: true } }),
  });

  try {
    await store.refreshRawOutput(fakeSession.termSessionId);
    await store.refreshRawOutput(fakeSession.termSessionId);
    const stream = store.getSnapshot().rawStreams[fakeSession.termSessionId];
    const combined = stream.chunks.map(c => c.data).join('');
    assert.equal(combined, 'Welcome to Ubuntu 24.04\r\nwgkj@host:~$ ls\r\n');
    assert.equal(combined.split('Welcome to Ubuntu').length - 1, 1, 'banner must not duplicate on concurrent afterSeq=0 reads');
  } finally {
    store.dispose();
  }

  // Interactive user cd via prompt and OSC 7 updates session.cwd even with no active AI command
  fakeBuffer.append('cd /var/log\r\nwgkj@wgkj-System-Product-Name:/var/log$ ');
  assert.equal(fakeSession.cwd, '/var/log');

  manager.appendRawOutput(fakeSession, '\x1b]7;file://wgkj-host/srv/www\x07', false);
  assert.equal(fakeSession.cwd, '/srv/www');

  fakeBuffer.append('cd ~\r\nwgkj@wgkj-System-Product-Name:~$ ');
  assert.equal(fakeSession.cwd, '/home/wgkj');
});

test('MonitorBar uses container query for MEM + full NET display and TerminalHostsPage enforces two-step delete', async () => {
  assert.ok(terminalStyles.includes('@container (inline-size < 460px)'));
  assert.ok(terminalStyles.includes('.sessivra-term-btn-danger-confirm'));

  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/',
    virtualConsole: new VirtualConsole(),
  });
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const sampleProfile = {
    id: 'ssh-prod',
    name: 'wgkj_local',
    group: '远程服务器',
    kind: 'ssh',
    shellDialect: 'bash',
    host: '192.168.31.92',
    port: 22,
    username: 'wgkj',
    authType: 'password',
    strictHostKeyChecking: 'accept-new',
    elevated: false,
    builtin: false,
    securityPolicy: { level: 'guard-destructive', allowlist: [] },
    hasPassword: true,
    hasPrivateKeyContent: false,
    hasPassphrase: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  const mockSession = {
    termSessionId: 't-pol-1',
    profileId: 'ssh-prod',
    profileName: 'wgkj_local',
    kind: 'ssh',
    shellDialect: 'bash',
    elevated: false,
    isPty: true,
    title: 'wgkj_local',
    cwd: '/home/wgkj',
    state: 'running',
    controlMode: 'shared',
    waitingInput: false,
    lastExitCode: null,
    revision: 1,
    totalLines: 1,
    securityPolicy: { level: 'guard-destructive', allowlist: [] },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  const deletedIds = [];
  const store = createTerminalStore({
    listProfiles: async () => ({ ok: true, value: { profiles: [sampleProfile] } }),
    upsertProfile: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    deleteProfile: async input => {
      deletedIds.push(input.profileId);
      return { ok: true, value: { deleted: true } };
    },
    testConnection: async () => ({ ok: true, value: { ok: true, latencyMs: 12, message: 'ok' } }),
    addAllowRule: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    removeAllowRule: async () => ({ ok: false, error: { code: 'UNUSED', message: 'unused' } }),
    listSessions: async () => ({ ok: true, value: { sessions: [mockSession], approvals: [], controlModes: ['shared', 'agent-busy', 'user-locked'] } }),
    openSession: async () => ({ ok: true, value: { session: mockSession } }),
    readScreen: async () => ({ ok: true, value: { session: mockSession, revision: 1, totalLines: 1, fromLine: 1, lines: [] } }),
    writeInput: async () => ({ ok: true, value: { ok: true } }),
    runUserCommand: async () => ({ ok: true, value: { ok: true } }),
    setControlMode: async () => ({ ok: true, value: { session: mockSession } }),
    interruptSession: async () => ({ ok: true, value: { session: mockSession } }),
    resizeSession: async () => ({ ok: true, value: { ok: true } }),
    closeSession: async () => ({ ok: true, value: { closed: true } }),
    decideApproval: async () => ({ ok: true, value: { resolved: true } }),
    sampleMetrics: async () => ({
      ok: true,
      value: {
        sampledAt: Date.now(),
        cpuPercent: 4.6,
        memUsedBytes: 49.4 * 1024 ** 3,
        memTotalBytes: 62.6 * 1024 ** 3,
        memPercent: 78.9,
        diskPercent: 50,
        rxBytesPerSec: 40 * 1024,
        txBytesPerSec: 213 * 1024,
        topProcesses: [],
      },
    }),
  });

  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app'));
  try {
    await act(async () => {
      store.setOpen(true);
      await store.refreshAll();
      root.render(React.createElement(TerminalWorkbench, {
        store,
        style: { top: 0, right: 0, bottom: 0, width: 420 },
        onOpenHostManager: () => {},
      }));
      await sleep(25);
    });
    await act(async () => {
      dom.window.document.querySelector('#sessivra-term-workbench-monitor').click();
      await sleep(30);
    });
    const monBar = dom.window.document.querySelector('#sessivra-term-monitor-bar');
    assert.ok(monBar.querySelector('.sessivra-term-mem-long'));
    const memShort = monBar.querySelector('.sessivra-term-mem-short');
    assert.ok(memShort);
    assert.equal(memShort.getAttribute('aria-hidden'), 'true');
    assert.match(monBar.textContent, /↑213K\/s ↓40K\/s/);

    await act(async () => {
      root.render(React.createElement(TerminalHostsPage, {
        store,
        onOpenWorkbench: () => {},
      }));
      await sleep(25);
    });
    const delBtn1 = dom.window.document.querySelector('#sessivra-term-card-delete-ssh-prod');
    assert.ok(delBtn1);
    assert.equal(delBtn1.textContent.trim(), '删除');

    await act(async () => {
      delBtn1.click();
    });
    assert.equal(deletedIds.length, 0, 'first delete click must only arm confirmation');
    const confirmBtn = dom.window.document.querySelector('#sessivra-term-card-delete-ssh-prod');
    const cancelBtn = dom.window.document.querySelector('#sessivra-term-card-delete-cancel-ssh-prod');
    assert.equal(confirmBtn.textContent.trim(), '确认删除');
    assert.equal(cancelBtn.textContent.trim(), '取消');

    await act(async () => {
      cancelBtn.click();
    });
    assert.equal(deletedIds.length, 0);
    assert.equal(dom.window.document.querySelector('#sessivra-term-card-delete-ssh-prod').textContent.trim(), '删除');

    await act(async () => {
      dom.window.document.querySelector('#sessivra-term-card-delete-ssh-prod').click();
    });
    await act(async () => {
      dom.window.document.querySelector('#sessivra-term-card-delete-ssh-prod').click();
    });
    assert.deepEqual(deletedIds, ['ssh-prod']);
  } finally {
    store.dispose();
    await act(async () => root.unmount());
    dom.window.close();
    Object.assign(globalThis, previous);
  }
});

test('REMOTE_MUX_BOOTSTRAP passes POSIX sh -n syntax check and round-trips framed requests', async () => {
  assert.equal(/\bdo\s*;/.test(REMOTE_MUX_BOOTSTRAP), false, 'mux script must not emit invalid do;');
  const shExe = process.platform === 'win32'
    ? (existsSync('C:\\Program Files\\Git\\bin\\sh.exe') ? 'C:\\Program Files\\Git\\bin\\sh.exe' : null)
    : '/bin/sh';
  if (!shExe) return;

  await new Promise((resolveCheck, rejectCheck) => {
    const syntaxChild = execFile(shExe, ['-n', '-c', REMOTE_MUX_BOOTSTRAP], (err, _stdout, stderr) => {
      if (err) rejectCheck(new Error(`sh -n failed: ${stderr || err.message}`));
      else resolveCheck();
    });
    syntaxChild.stdin?.end();
  });

  const muxB64 = Buffer.from(REMOTE_MUX_BOOTSTRAP, 'utf8').toString('base64');
  const outer = `s=$(printf %s "$0" | base64 -d 2>/dev/null || printf %s "$0" | base64 -D); exec sh -c "$s"`;
  const child = spawn(shExe, ['-c', outer, muxB64], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let output = '';
  child.stdout.on('data', chunk => {
    output += chunk.toString('utf8');
  });

  const sb64 = Buffer.from('echo "MUX_OK:$(cat)"', 'utf8').toString('base64');
  const inb64 = Buffer.from('hello-stdin', 'utf8').toString('base64');
  child.stdin.write(`r1 ${sb64} ${inb64}\n`);
  child.stdin.end();

  await new Promise((resolveDone, rejectDone) => {
    child.once('error', rejectDone);
    child.once('close', code => {
      if (code === 0) resolveDone();
      else rejectDone(new Error(`mux child exited ${code}: ${output}`));
    });
  });

  assert.ok(output.includes('__SV_MUX_READY__'));
  const m = /__SV_MUX_B__ r1\r?\n([A-Za-z0-9+/=]+)\r?\n__SV_MUX_E__ r1 0/.exec(output);
  assert.ok(m, `unexpected mux frame output: ${JSON.stringify(output)}`);
  const decoded = Buffer.from(m[1], 'base64').toString('utf8').trim();
  assert.equal(decoded, 'MUX_OK:hello-stdin');
});
