import { execFile } from 'node:child_process';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import React, { act } from 'react';
import { Context } from '@deepseek-ai/cordis';
import * as agentMod from '@deepseek-ai/dsh-agent';
import Loop from '@deepseek-ai/dsh-agent-loop';
import Gateway from '@deepseek-ai/dsh-api-gateway';
import RemoteAccess from '@deepseek-ai/dsh-api-remote-access';
import LocalFs from '@deepseek-ai/dsh-fs-local';
import Llm, { createUserMessage } from '@deepseek-ai/dsh-llm';
import Session from '@deepseek-ai/dsh-session';
import * as Persistence from '@deepseek-ai/dsh-session-persistence-jsonl';
import Projections from '@deepseek-ai/dsh-session-projection';
import Query from '@deepseek-ai/dsh-session-query';
import SkillRegistry from '@deepseek-ai/dsh-skill';
import * as Storage from '@deepseek-ai/dsh-storage';
import * as Domain from '@deepseek-ai/dsh-storage-domain';
import * as Json from '@deepseek-ai/dsh-storage-json';
import Prompt from '@deepseek-ai/dsh-system-prompt';
import * as ToolSkill from '@deepseek-ai/dsh-tool-skill';
import Tools from '@deepseek-ai/dsh-tools';
import Typert from '@deepseek-ai/dsh-typert-registry';
import WorkingDirectory from '@deepseek-ai/dsh-working-directory';
import { FreeAdapter, value } from './fixture.mjs';
import { call, taskHost } from './support/tasks-host.mjs';
import { installSkillGovernance } from '../dist/skill-governance.js';
import { installSessionMemory } from '../dist/session-memory.js';
import { openLocalCli } from '../dist/local-cli.js';
import { CliMcpHub } from '../dist/cli-mcp-server.js';

async function createIsolatedGovernanceHost(t, options = {}) {
  const tempBase = await realpath(tmpdir());
  const root = await mkdtemp(join(tempBase, 'dshsm-sg-'));
  const workspace = join(root, 'workspace');
  const dshSkillsDir = join(root, 'dsh-skills');
  const agentsSkillsDir = join(root, 'agents-skills');
  const projectSkillsDir = join(workspace, '.agents', 'skills');
  await mkdir(workspace, { recursive: true });
  await mkdir(dshSkillsDir, { recursive: true });
  await mkdir(agentsSkillsDir, { recursive: true });
  await mkdir(projectSkillsDir, { recursive: true });

  const ctx = new Context();
  const peerLifetime = new AbortController();
  t.after(async () => {
    peerLifetime.abort();
    await ctx.fiber.dispose();
    await rm(root, { recursive: true, force: true });
  });

  for (const p of [Typert, Projections, Session, Llm, Tools, Prompt, SkillRegistry, agentMod.default, Storage.default]) {
    await ctx.plugin(p);
  }
  if (typeof ctx.tools.setExecutor === 'function') {
    await ctx.plugin(await import('@deepseek-ai/dsh-tool-executor-native'));
  }
  await ctx.plugin(Json, { root });
  await ctx.plugin(Domain, { backend: 'json' });
  await ctx.plugin(RemoteAccess);
  await ctx.plugin(Gateway);
  await ctx.plugin(LocalFs);
  await ctx.plugin(WorkingDirectory);
  await ctx.plugin(Persistence, { root: join(root, 'sessions') });
  await ctx.plugin(Query);

  const adapter = new FreeAdapter();
  ctx.llm.registerAdapter(['synthetic-free'], adapter);
  await ctx.plugin(Loop);
  await ctx.plugin(ToolSkill);

  const quarantineDir = join(root, 'quarantine');
  const localCli = await openLocalCli(ctx, {});
  const sessionMemory = await installSessionMemory(ctx);
  const rejectedSet = options.rejectedSessions ?? new Set();
  const gov = await installSkillGovernance(ctx, {
    localCli,
    sessionMemory,
    quarantineDir,
    rejectedSessions: () => rejectedSet,
    isExternalCliSession: options.isExternalCliSession,
    allowLoopbackUpstreamForTest: Boolean(options.allowLoopbackUpstreamForTest),
    skillRoots: [
      { dir: projectSkillsDir, provenanceHint: 'self-distilled', isProjectLocal: true },
      { dir: dshSkillsDir, provenanceHint: 'self-distilled' },
      { dir: agentsSkillsDir, provenanceHint: 'external' },
    ],
  });

  const tool = async (agent, name, args) => {
    const signal = new AbortController().signal;
    if (typeof ctx.tools.setExecutor === 'function') {
      const batch = await ctx.tools.execute({
        calls: [{ type: 'tool-call', id: randomUUID(), name, arguments: JSON.stringify(args) }],
        agent,
        signal,
      });
      return batch.results[0].result;
    }
    return ctx.tools.execute({ callId: randomUUID(), name, arguments: args, agent, signal });
  };

  return {
    ctx,
    adapter,
    root,
    workspace,
    dshSkillsDir,
    agentsSkillsDir,
    projectSkillsDir,
    quarantineDir,
    localCli,
    sessionMemory,
    gov,
    rejectedSet,
    create: (id, cwd = workspace) => ctx.agents.create({
      sessionId: id,
      agentOptions: { provider: 'synthetic-free', model: 'fixture' },
      meta: { cwd },
    }),
    tool,
  };
}

async function writeSkillMd(dir, name, content) {
  const folder = join(dir, name);
  await mkdir(folder, { recursive: true });
  const file = join(folder, 'SKILL.md');
  await writeFile(file, content, 'utf8');
  return file;
}

test('DSH SkillRegistry pruning, duplicate detection, capability line budget & /name fallback', async t => {
  const h = await createIsolatedGovernanceHost(t);

  // Register skills on DSH SkillRegistry AND disk
  const crossFile = await writeSkillMd(
    h.agentsSkillsDir,
    'enterprise-prototype-align',
    '---\nname: enterprise-prototype-align\ndescription: 元聚邻企业端原型核对规则\n---\n# Prototype Align\nCheck rules.\n',
  );
  const dupA = await writeSkillMd(
    h.dshSkillsDir,
    'skill-evaluate',
    '---\nname: skill-evaluate\ndescription: Evaluate skill execution quality and metrics\n---\n# Eval A\n',
  );
  const dupB = await writeSkillMd(
    h.dshSkillsDir,
    'skill-evaluator',
    '---\nname: skill-evaluator\ndescription: Evaluate skill execution quality and metrics\n---\n# Eval B\n',
  );
  const bloatedCap = await writeSkillMd(
    h.agentsSkillsDir,
    'ui-ux-pro-max',
    `---\nname: ui-ux-pro-max\ndescription: UI aesthetic rules\nkind: capability\n---\n${Array.from({ length: 120 }, (_, i) => `- Rule ${i + 1}`).join('\n')}\n`,
  );

  // Also create 8 filler operational skills to test budget cap pruning
  const fillerFiles = [];
  for (let i = 1; i <= 8; i++) {
    const f = await writeSkillMd(
      h.agentsSkillsDir,
      `alpha-op-${i}`,
      `---\nname: alpha-op-${i}\ndescription: Operational helper number ${i}\n---\n# Op ${i}\n`,
    );
    fillerFiles.push({ name: `alpha-op-${i}`, file: f });
  }

  h.ctx.skills.register({
    name: 'enterprise-prototype-align',
    description: '元聚邻企业端原型核对规则',
    source: 'user-agents',
    path: crossFile,
    content: '# Prototype Align',
  });
  h.ctx.skills.register({
    name: 'skill-evaluate',
    description: 'Evaluate skill execution quality and metrics',
    source: 'user-dsh',
    path: dupA,
    content: '# Eval A',
  });
  h.ctx.skills.register({
    name: 'skill-evaluator',
    description: 'Evaluate skill execution quality and metrics',
    source: 'user-dsh',
    path: dupB,
    content: '# Eval B',
  });
  h.ctx.skills.register({
    name: 'ui-ux-pro-max',
    description: 'UI aesthetic rules',
    source: 'user-agents',
    path: bloatedCap,
    content: '# UI Rules',
  });
  h.ctx.skills.register({
    name: 'bundled-tool-plugin',
    description: 'Bundled MCP skill',
    source: 'bundled',
    content: '# Bundled',
  });
  for (const item of fillerFiles) {
    h.ctx.skills.register({
      name: item.name,
      description: `Operational helper ${item.name}`,
      source: 'user-agents',
      path: item.file,
      content: `# ${item.name}`,
    });
  }

  // Unmounted external-only skill on disk must never starve DSH-registered runtime skills under tight budget
  await writeSkillMd(
    h.agentsSkillsDir,
    'aaa-unmounted-codex',
    '---\nname: aaa-unmounted-codex\ndescription: Unmounted external CLI skill\n---\n# External Only\n',
  );
  h.ctx.skills.register({
    name: 'zzz-runtime-skill',
    description: 'Runtime DSH skill',
    source: 'runtime',
    content: '# Runtime DSH Skill',
  });

  // Lower budget to 4 to verify budget overflow pruning
  await h.gov.setBudget({ maxModelExposed: 4 });
  const view = await h.gov.view({ workspace: h.workspace });
  assert.equal(view.budget.maxModelExposed, 4);
  assert.equal(view.budget.modelVisibleCount, 4);
  assert.equal(view.budget.overBudget, true);

  const runtimeSkill = view.skills.find(s => s.name === 'zzz-runtime-skill');
  assert.equal(runtimeSkill.effectiveModelVisible, true);
  const unmountedSkill = view.skills.find(s => s.name === 'aaa-unmounted-codex');
  assert.equal(unmountedSkill.effectiveModelVisible, false);

  const cross = view.skills.find(s => s.name === 'enterprise-prototype-align');
  assert.equal(cross.workspaceMatches, false);
  assert.equal(cross.effectiveModelVisible, false);

  const bundled = view.skills.find(s => s.name === 'bundled-tool-plugin');
  assert.equal(bundled.provenance, 'bundled');
  assert.equal(bundled.exposure, 'tool-gated');
  assert.equal(bundled.effectiveModelVisible, false);

  const uiCap = view.skills.find(s => s.name === 'ui-ux-pro-max');
  assert.equal(uiCap.functionalKind, 'capability');
  assert.equal(uiCap.overCapabilityBudget, true);
  assert.ok(view.recommendations.some(r => r.kind === 'capability-bloat' && r.skillName === 'ui-ux-pro-max'));
  assert.ok(view.duplicateGroups.some(g => g.skills.includes('skill-evaluate') && g.skills.includes('skill-evaluator')));

  // Verify DSH <available_skills> catalog only receives <= 4 entries and excludes cross-project / bundled
  const { agent } = await h.create(randomUUID());
  agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: '请帮我处理页面' }] }));
  await agent.whenIdle();
  const catalogMsg = h.adapter.calls.at(-1).messages.find(m => m.source?.kind === 'skill-catalog');
  assert.ok(catalogMsg);
  assert.equal(catalogMsg.source.entries.length, 4);
  assert.equal(catalogMsg.source.entries.some(e => e.name === 'enterprise-prototype-align'), false);
  assert.equal(catalogMsg.source.entries.some(e => e.name === 'bundled-tool-plugin'), false);

  // Explicit /enterprise-prototype-align user gesture still injects <skill_content> even when hidden from catalog!
  agent.followup(createUserMessage({
    source: { kind: 'user' },
    content: [{ type: 'text', text: '/enterprise-prototype-align 核对一下' }],
  }));
  await agent.whenIdle();
  const invMsg = h.adapter.calls.at(-1).messages.find(
    m => m.source?.kind === 'skill-invocation' && m.source.name === 'enterprise-prototype-align',
  );
  assert.ok(invMsg, 'Hidden user-invocable skill must still expand on explicit /name');
});

test('tools/pre-execute hard gate & post-execute UI rubric injection & exception diversion to SessionMemory', async t => {
  const h = await createIsolatedGovernanceHost(t);
  h.ctx.skills.register({
    name: 'modern-web-guidance',
    description: 'Modern web best practices.',
    source: 'bundled',
    content: '# MWG instructions',
  });
  h.ctx.tools.register({
    name: 'write_file',
    description: 'Write file',
    parameters: { type: 'object', properties: { Path: { type: 'string' }, Content: { type: 'string' } }, required: ['Path'] },
    output: { schema: {}, render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }] },
    execute: async args => ({ written: args.Path }),
  });

  const { agent } = await h.create(randomUUID());
  const north = { id: 'ws-north', title: 'North', sessionIds: [agent.id] };
  h.ctx.provide('workspaceRegistry', { list: () => [north] });

  // 1. Blocked on src/panel.tsx before loading modern-web-guidance
  const denied = await h.tool(agent, 'write_file', { Path: 'src/panel.tsx', Content: 'export const P = () => null;' });
  assert.equal(denied.isError, true);
  assert.equal(denied.error?.info?.code, 'SKILL_PREREQUISITE_REQUIRED');

  // 2. tests/ path is exempt from UI gate
  const testWrite = await h.tool(agent, 'write_file', { Path: 'tests/panel.test.tsx', Content: 'test()' });
  assert.equal(testWrite.isError, false);

  // 3. After calling skill("modern-web-guidance"), src/panel.tsx write succeeds & injects UI rubric once
  const loaded = await h.tool(agent, 'skill', { name: 'modern-web-guidance' });
  assert.equal(loaded.isError, false);

  const allowed = await h.tool(agent, 'write_file', { Path: 'src/panel.tsx', Content: 'export const P = () => null;' });
  assert.equal(allowed.isError, false);
  assert.ok(allowed.additionalContexts?.some(c => c.source?.kind === 'sessivra-skill-rubric'));

  // Second write in same session does not duplicate the same rubric injection
  const second = await h.tool(agent, 'write_file', { Path: 'src/panel.tsx', Content: 'export const P2 = () => null;' });
  assert.equal(second.isError, false);
  assert.equal(second.additionalContexts?.length ?? 0, 0);

  const view = await h.gov.view({ workspace: h.workspace });
  const mwg = view.skills.find(s => s.name === 'modern-web-guidance');
  assert.equal(mwg.metrics.gateBlocks, 1);

  // 4. Divert an exception into SessionMemory (rejects secrets, saves valid project gotcha)
  await assert.rejects(
    h.gov.divertException({
      sessionId: agent.id,
      skillName: 'ui-ux-pro-max',
      kind: 'gotcha',
      text: 'Do not leak sk-proj-abcdefghijklmnopqrstuvwxyz123456',
      scopePaths: ['src/*.tsx'],
      scope: 'project',
    }),
    /MEMORY_SECRET_REJECTED/,
  );

  const savedGotcha = await h.gov.divertException({
    sessionId: agent.id,
    skillName: 'ui-ux-pro-max',
    kind: 'gotcha',
    title: '禁止在组件内硬编码 hex 颜色',
    text: '所有面板背景和文字必须使用 --dsw-alias-* 变量以兼容宿主深浅主题。',
    scopePaths: ['src/*.tsx'],
    scope: 'project',
  });
  assert.equal(savedGotcha.kind, 'gotcha');
  assert.deepEqual(savedGotcha.scopePaths, ['src/*.tsx']);
  assert.equal(h.sessionMemory.activeFor(agent.id).some(e => e.id === savedGotcha.id), true);
});

test('upstream check/sync (SSRF guard + up-to-date/update-available/diverged) & audit rework detection', async t => {
  let remoteBody = '---\nname: ext-skill\ndescription: External v1\n---\n# v1\n';
  const srv = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(remoteBody);
  });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  t.after(() => new Promise(resolve => srv.close(resolve)));

  const h = await createIsolatedGovernanceHost(t, { allowLoopbackUpstreamForTest: true });
  const skillPath = await writeSkillMd(h.agentsSkillsDir, 'ext-skill', remoteBody);

  // Also test stale self-distilled skill (> 15 days old with 0 loads)
  const oldDistilled = await writeSkillMd(
    h.dshSkillsDir,
    'old-distilled',
    '---\nname: old-distilled\ndescription: Old self-distilled rule\n---\n# Old\n',
  );
  const oldDate = new Date(Date.now() - 20 * 86_400_000);
  await utimes(oldDistilled, oldDate, oldDate);

  // SSRF rejects non-https URLs in strict check when not loopback test (e.g. private 10.0.0.1 or http://example.com)
  await assert.rejects(
    h.gov.savePolicy({ skillName: 'ext-skill', upstreamUrl: 'http://example.com/SKILL.md' }),
    /SKILL_UPSTREAM_INVALID_URL/,
  );
  await assert.rejects(
    h.gov.savePolicy({ skillName: 'ext-skill', upstreamUrl: 'https://10.0.0.5/SKILL.md' }),
    /SKILL_UPSTREAM_INVALID_URL/,
  );

  const testUrl = `http://127.0.0.1:${addr.port}/SKILL.md`;
  await h.gov.savePolicy({ skillName: 'ext-skill', upstreamUrl: testUrl, markBaselineSynced: true });

  const check1 = await h.gov.checkUpstream('ext-skill');
  assert.equal(check1.status, 'up-to-date');

  // Remote advances while local untouched -> update-available
  remoteBody = '---\nname: ext-skill\ndescription: External v2\n---\n# v2\n';
  const check2 = await h.gov.checkUpstream('ext-skill');
  assert.equal(check2.status, 'update-available');

  // Local modified too -> diverged
  await writeFile(skillPath, '---\nname: ext-skill\ndescription: Local edit\n---\n# local\n', 'utf8');
  const check3 = await h.gov.checkUpstream('ext-skill');
  assert.equal(check3.status, 'diverged');
  assert.equal(check3.localModified, true);

  // Sync upstream overwrites local file cleanly and resets status to up-to-date
  const synced = await h.gov.syncUpstream('ext-skill');
  assert.equal(synced.upstream.status, 'up-to-date');
  assert.match(await readFile(skillPath, 'utf8'), /# v2/);

  // Rework detection from session events (skill load followed by user correction + rejected task)
  h.ctx.skills.register({
    name: 'ext-skill',
    description: 'External v2',
    source: 'user-agents',
    path: skillPath,
    content: '# v2',
  });
  const { agent } = await h.create(randomUUID());
  let calledSkill = false;
  h.adapter.script = async function* () {
    if (!calledSkill) {
      calledSkill = true;
      yield* call('skill', { name: 'ext-skill' });
      return;
    }
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text: 'Done with ext-skill.' };
    yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Done with ext-skill.' } };
    yield { type: 'finish', reason: 'stop' };
  };
  agent.followup(createUserMessage({
    source: { kind: 'user' },
    content: [{ type: 'text', text: '执行任务' }],
  }));
  await agent.whenIdle();

  h.adapter.script = undefined;
  agent.followup(createUserMessage({
    source: { kind: 'user' },
    content: [{ type: 'text', text: '不对，你没遵守规则重做' }],
  }));
  await agent.whenIdle();
  h.rejectedSet.add(agent.id);

  const auditView = await h.gov.view({ workspace: h.workspace });
  const extRow = auditView.skills.find(s => s.name === 'ext-skill');
  assert.ok(extRow.metrics.reworkAfterLoad >= 2);
  assert.ok(auditView.recommendations.some(r => r.kind === 'high-rework' && r.skillName === 'ext-skill'));
  assert.ok(auditView.recommendations.some(r => r.kind === 'zombie' && r.skillName === 'old-distilled'));
});

test('Full plugin host: Context Ledger skill contract, slash command filtering, and CliMcpHub session_skill_contract', async t => {
  const h = await taskHost(t);
  const { agent } = await h.create(randomUUID());

  // 1. Native session_skill_contract tool returns frontend gate & rubric
  const contract = value(await h.tool(agent, 'session_skill_contract', { path: 'src/widget.tsx', taskType: 'frontend' }));
  assert.equal(contract.category, 'frontend');
  assert.ok(contract.requiredSkills.some(s => s.name === 'modern-web-guidance'));
  assert.ok(contract.acceptanceItems.length >= 3);

  // 2. Verify CliMcpHub exposes session_skill_contract over HTTP MCP
  const hub = new CliMcpHub(h.ctx);
  t.after(() => hub.close());
  const { mount, release } = await hub.attach(agent, 'codex');
  t.after(release);
  hub.onTurnStart(agent.id);
  t.after(() => hub.onTurnEnd(agent.id));

  const listRes = await fetch(mount.env.SESSIVRA_MCP_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${mount.env.SESSIVRA_MCP_TOKEN}` },
    body: JSON.stringify({ method: 'tools/list' }),
  });
  const listJson = await listRes.json();
  assert.ok(listJson.tools.some(tl => tl.name === 'session_skill_contract'));

  const callRes = await fetch(mount.env.SESSIVRA_MCP_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${mount.env.SESSIVRA_MCP_TOKEN}` },
    body: JSON.stringify({ method: 'tools/call', params: { name: 'session_skill_contract', arguments: { path: 'src/panel.tsx' } } }),
  });
  const callJson = await callRes.json();
  assert.equal(callJson.isError, false);
  const parsedMcp = JSON.parse(callJson.content[0].text);
  assert.equal(parsedMcp.category, 'frontend');

  // 3. Verify RPCs on sessivraTaskPanel and disabled skill filtering in cliSessionConfig
  const govView = await h.ctx.typertGateway.invoke({
    namespace: 'sessivraTaskPanel',
    method: 'skillGovernanceView',
    args: { query: { workspace: h.root } },
    peer: h.peer,
  });
  assert.ok(Array.isArray(govView.bindings));
  assert.ok(govView.bindings.some(b => b.id === 'builtin-frontend-mwg'));
});

test('TaskPanel UI: 技能治理 tablist keyboard nav, <search> filtering, gate toggle & rubric import', async () => {
  const virtualConsole = new VirtualConsole();
  virtualConsole.sendTo(console, { omitJSDOMErrors: true });
  virtualConsole.on('jsdomError', error => {
    if (error.type !== 'css parsing') console.error(error);
  });
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/',
    virtualConsole,
  });
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    FormData: globalThis.FormData,
    HTMLElement: globalThis.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    FormData: dom.window.FormData,
    HTMLElement: dom.window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const { createRoot: createDomRoot } = await import('react-dom/client');
  const { TaskPanel } = await import('../dist/task-panel.js');
  const { ExtensionHubPanel } = await import('../dist/extension-hub.js');
  const { SkillGovernancePanel } = await import('../dist/skill-governance-panel.js');
  const { mountSkillTurnReceipts } = await import('../dist/skill-turn-card.js');

  const savedBindings = [];
  const diverted = [];
  let currentExposure = 'workspace-matched';
  const mockView = () => ({
    workspace: 'd:/Project/demo',
    budget: { maxModelExposed: 20, totalDiscovered: 2, modelVisibleCount: 1, overBudget: false },
    skills: [
      {
        name: 'modern-web-guidance',
        description: 'Web guidance',
        sources: ['dsh:bundled'],
        cliProviders: [],
        provenance: 'bundled',
        functionalKind: 'operational',
        exposure: 'tool-gated',
        effectiveModelVisible: false,
        effectiveReason: '由动作门禁唤醒',
        workspaceMatches: true,
        boundWorkspaces: [],
        workspaceMarkers: [],
        scopePaths: [],
        lineCount: 120,
        overCapabilityBudget: false,
        rubricItems: [],
        reviewWindowDays: 14,
        reviewDue: false,
        metrics: { catalogExposures: 0, explicitInvocations: 0, modelLoads: 2, gateBlocks: 1, postInjections: 0, reworkAfterLoad: 0 },
        similarSkills: [],
      },
      {
        name: 'ui-ux-pro-max',
        description: 'UI design scorecard',
        sources: ['user-agents'],
        cliProviders: [],
        provenance: 'external',
        functionalKind: 'capability',
        exposure: currentExposure,
        effectiveModelVisible: currentExposure === 'workspace-matched',
        effectiveReason: '匹配当前工作区',
        workspaceMatches: true,
        boundWorkspaces: [],
        workspaceMarkers: [],
        scopePaths: ['src/*.tsx'],
        lineCount: 43,
        overCapabilityBudget: false,
        rubricItems: ['使用宿主语义色变量'],
        reviewWindowDays: 14,
        reviewDue: false,
        metrics: { catalogExposures: 3, explicitInvocations: 1, modelLoads: 1, gateBlocks: 0, postInjections: 2, reworkAfterLoad: 0 },
        similarSkills: ['ui-review'],
        locations: [{ path: 'd:/mock/ui/SKILL.md', dir: 'd:/mock/ui', source: 'agents', isProjectLocal: false, gitTracked: false, hasCompanionFiles: true, isGitRepo: false }],
      },
    ],
    bindings: [
      {
        id: 'builtin-frontend-mwg',
        name: '前端 UI (.tsx/.css) 修改前必读 modern-web-guidance',
        enabled: true,
        enforcement: 'pre-deny',
        trigger: { toolKind: 'file-write', pathGlobs: ['*.tsx', '*.css'], taskCategories: ['frontend'] },
        requiredSkills: ['modern-web-guidance'],
        builtin: true,
      },
    ],
    suggestedBindings: [
      {
        id: 'suggest-demo',
        skillName: 'modern-web-guidance',
        reason: '正文提及 frontend.tsx',
        draft: {
          id: 'gate-demo',
          name: '编辑 *.tsx 前先读 demo',
          enabled: true,
          enforcement: 'pre-deny',
          trigger: { toolKind: 'file-write', pathGlobs: ['*.tsx'] },
          requiredSkills: ['modern-web-guidance'],
        },
      },
    ],
    quarantined: [],
    duplicateGroups: [{ key: 'name:ui', skills: ['ui-ux-pro-max', 'modern-web-guidance'], reason: '示例重复组' }],
    recommendations: [
      {
        id: 'rec-1',
        kind: 'zombie',
        severity: 'info',
        skillName: 'ui-ux-pro-max',
        title: '建议转为仅手动',
        detail: '示例建议',
        suggestedAction: { label: '转为仅手动', exposure: 'user-only' },
      },
    ],
    auditSummary: { scannedSessions: 1, totalGateBlocks: 1, totalPostInjections: 2, zombieCount: 0, duplicateGroupCount: 1, overCapabilityBudgetCount: 0 },
  });

  const exempted = [];
  const extractedCalls = [];
  const api = {
    participants: async () => ({ ok: true, value: [{ id: 's1', label: '主会话', workspace: 'd:/Project/demo', child: false }] }),
    list: async () => ({
      ok: true,
      value: {
        items: [{ id: 't-detail', title: 'UI Task', status: 'review', label: '待验收', coordinator: 's1', assignee: 's2', updatedAt: 1, revision: 1, appliedRevision: 1, wait: null }],
        attention: [],
        total: 1,
        workspaces: [],
        groups: [],
      },
    }),
    detail: async () => ({
      ok: true,
      value: {
        id: 't-detail',
        requestHash: 'h',
        scopeId: 'sc1',
        title: 'UI Task',
        coordinator: { id: 's1', cwd: 'd:/Project/demo', child: false },
        assignee: { id: 's2', cwd: 'd:/Project/demo', child: true },
        grantAt: 1,
        goal: 'Build UI',
        acceptance: ['Check UI'],
        resources: ['src/panel.tsx'],
        revision: 1,
        appliedRevision: 1,
        decisionRevision: 0,
        appliedDecisionRevision: 0,
        status: 'review',
        createdAt: 1,
        updatedAt: 1,
        checkpoint: { summary: 'done', done: ['done'], remaining: [], artifacts: [], at: 1 },
        questionIds: [],
        history: [],
        questions: [],
        decisions: [],
        deliveries: [],
        actions: ['review'],
        token: 'tok',
        runtime: 'idle',
        adopted: true,
        completionMeaning: 'not-accepted',
        skillVerification: {
          category: 'frontend',
          items: [{ skillName: 'modern-web-guidance', status: 'external-unobserved', detail: '外部 CLI 内置文件读取对宿主不可见' }],
          rubricItems: ['使用宿主语义色变量'],
        },
      },
    }),
    command: async () => ({ ok: true, value: { id: 't1' } }),
    operation: async () => ({ ok: true, value: undefined }),
    preview: async () => ({ ok: true, value: { name: '', text: '', truncated: false } }),
    cliStatus: async () => ({ ok: true, value: [] }),
    refreshCliStatus: async () => ({ ok: true, value: [] }),
    cliLogin: async () => ({ ok: true, value: 'started' }),
    skillGovernanceView: async () => ({ ok: true, value: mockView() }),
    saveSkillPolicy: async input => {
      if (input.exposure) currentExposure = input.exposure;
      return { ok: true, value: mockView().skills[1] };
    },
    setSkillBudget: async input => ({ ok: true, value: { maxModelExposed: input.maxModelExposed, totalDiscovered: 2, modelVisibleCount: 1, overBudget: false } }),
    saveSkillBinding: async input => { savedBindings.push(input); return { ok: true, value: input }; },
    deleteSkillBinding: async input => ({ ok: true, value: input }),
    extractSkillRubric: async input => {
      extractedCalls.push(input);
      return { ok: true, value: { skillName: input.skillName, items: ['禁止硬编码颜色', '保留焦点环'], source: 'heuristic' } };
    },
    compareDuplicateSkills: async ({ leftSkill, rightSkill }) => ({
      ok: true,
      value: { left: { ...mockView().skills[1], name: leftSkill, body: 'A' }, right: { ...mockView().skills[0], name: rightSkill, body: 'B' }, diffText: '--- left\n+++ right\n- A\n+ B' },
    }),
    divertSkillException: async input => {
      diverted.push(input);
      return { ok: true, value: { id: randomUUID(), revision: 1, text: input.text, updatedAt: Date.now(), enabled: true, source: 'library' } };
    },
    skillRubricsForTask: async () => ({
      ok: true,
      value: {
        cwd: 'd:/Project/demo',
        category: 'frontend',
        requiredSkills: ['modern-web-guidance'],
        acceptanceItems: ['前置技能契约已遵守', '使用宿主 --dsw-alias-* 主题变量'],
        matchedBindings: ['builtin-frontend-mwg'],
      },
    }),
    sessionSkillReceipts: async ({ sessionId }) => ({
      ok: true,
      value: {
        sessionId,
        receipts: {
          1: {
            turn: 1,
            loadedSkills: ['modern-web-guidance'],
            gateBlocks: [{ bindingId: 'builtin-frontend-mwg', bindingName: '前端契约', missingSkills: ['modern-web-guidance'] }],
            autoExemptedBindings: [],
            postRubrics: ['UI 标尺'],
            cliViolations: [{ bindingId: 'builtin-frontend-mwg', bindingName: '前端契约', requiredSkills: ['modern-web-guidance'], matchedFiles: ['src/app.tsx'] }],
            updatedAt: 1,
          },
        },
        exemptBindingIds: [],
        proposalMuted: false,
      },
    }),
    setSessionGateExemption: async input => {
      exempted.push(input);
      return { ok: true, value: { sessionId: input.sessionId, receipts: {}, exemptBindingIds: [input.bindingId], proposalMuted: false } };
    },
  };

  const root = createDomRoot(document.getElementById('app'));
  const chatHost = dom.window.document.createElement('div');
  chatHost.innerHTML = '<div data-conversation-content data-conversation-session="s1"><div data-turn-tail="1" data-actions-reveal></div></div>';
  dom.window.document.body.append(chatHost);
  let disposeReceipt;
  try {
    await act(async () => root.render(React.createElement(ExtensionHubPanel, {
      pinnedTabs: [],
      requestedTab: 'skills',
      onPinChange: () => {},
      renderModule: tab => tab === 'skills'
        ? React.createElement(SkillGovernancePanel, {
            api,
            sessions: [{ id: 's1', label: '主会话', workspace: 'd:/Project/demo', child: false }],
            initialSession: 's1',
          })
        : null,
    })));
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });

    const tablist = document.querySelector('.sg-tablist[role="tablist"]');
    assert.ok(tablist);
    const tabs = [...tablist.querySelectorAll('[role="tab"]')];
    assert.equal(tabs.length, 4);
    assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
    assert.equal(tabs[0].hasAttribute('aria-controls'), false, 'tabs should not declare aria-controls');

    const setValue = (el, val) => {
      const proto = el.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
      el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      el.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    };

    // <search> filters skill table
    const searchInput = document.querySelector('search input[type="search"]');
    assert.ok(searchInput);
    await act(async () => {
      setValue(searchInput, 'modern-web');
    });
    assert.equal(document.querySelectorAll('.sg-table tbody tr').length, 1);

    // ArrowRight switches tab to 动作门禁, shows suggested binding & toggles existing binding
    await act(async () => {
      tablist.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    assert.equal(tabs[1].getAttribute('aria-selected'), 'true');
    assert.match(document.body.textContent, /推荐规则/);
    const toggleBtn = [...document.querySelectorAll('.sg-card button')].find(b => b.textContent === '停用');
    assert.ok(toggleBtn);
    await act(async () => { toggleBtn.click(); });
    assert.equal(savedBindings.length, 1);
    assert.equal(savedBindings[0].enabled, false);

    // ArrowRight to 验收标准: extract heuristic rubric + submit exception diversion
    await act(async () => {
      tablist.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    assert.equal(tabs[2].getAttribute('aria-selected'), 'true');
    const extractBtn = [...document.querySelectorAll('button')].find(b => b.textContent === '从技能提取');
    assert.ok(extractBtn);
    await act(async () => { extractBtn.click(); });
    assert.equal(extractedCalls[0].mode, 'heuristic');
    const divertTextarea = document.querySelector('textarea[required]');
    await act(async () => {
      setValue(divertTextarea, '避免使用纯色 hex，统一采用 --dsw-alias-*');
    });
    const divertBtn = [...document.querySelectorAll('button[type="submit"]')].find(b => b.textContent === '保存到记忆库');
    await act(async () => {
      divertBtn.closest('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    });
    assert.equal(diverted.length, 1);
    assert.equal(diverted[0].kind, 'gotcha');

    // ArrowRight to 巡检建议 and open native <dialog> duplicate comparison
    await act(async () => {
      tablist.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    assert.equal(tabs[3].getAttribute('aria-selected'), 'true');
    const dupBtn = [...document.querySelectorAll('button')].find(b => b.textContent === '对比');
    assert.ok(dupBtn);
    await act(async () => { dupBtn.click(); });
    const dialog = document.querySelector('dialog[open]');
    assert.ok(dialog);
    assert.equal(dialog.hasAttribute('role'), false, 'native dialog must not add role=dialog');
    assert.match(dialog.textContent, /--- left/);

    // Mount TaskPanel (purified nav, 3-state skill verification on detail, checkable rubrics on create)
    await act(async () => root.render(React.createElement(TaskPanel, { api, open: () => {}, renderMarkdown: t => t, initialSession: 's1', initialTask: 't-detail' })));
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
    assert.deepEqual([...document.querySelectorAll('nav[aria-label="任务视图"] button')].map(b => b.textContent), ['待处理', '全部任务', '历史']);
    assert.match(document.body.textContent, /待人工核对/);

    const createBtn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('新建任务'));
    await act(async () => { createBtn.click(); await new Promise(r => setTimeout(r, 20)); });
    const pullBtn = [...document.querySelectorAll('button')].find(b => b.textContent === '填入技能检查项');
    assert.ok(pullBtn);
    await act(async () => { pullBtn.click(); });
    const acceptanceArea = document.querySelector('textarea[name="acceptance"]');
    assert.match(acceptanceArea.value, /使用宿主 --dsw-alias-\* 主题变量/);

    // Mount in-chat skill turn receipt card (<details> closed by default, buttons outside <summary>)
    const fixCalls = [];
    let openedGov = 0;
    disposeReceipt = mountSkillTurnReceipts(chatHost, api, {
      onOpenGovernance: () => { openedGov += 1; },
      onRequestFix: (sid, text) => { fixCalls.push([sid, text]); },
    });
    const deadline = Date.now() + 1000;
    while (!chatHost.querySelector('details.sessivra-skill-receipt') && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 15));
    }
    const card = chatHost.querySelector('details.sessivra-skill-receipt');
    assert.ok(card);
    assert.equal(card.open, false);
    assert.equal(card.firstElementChild.tagName, 'SUMMARY');
    assert.equal(card.querySelector('summary button'), null);
    card.querySelectorAll('button').forEach(btn => {
      if (btn.textContent.includes('跳过')) btn.click();
      if (btn.textContent === '按规范重试') btn.click();
      if (btn.textContent === '查看技能') btn.click();
    });
    await new Promise(r => setTimeout(r, 20));
    assert.equal(exempted.length, 1);
    assert.equal(fixCalls.length, 1);
    assert.equal(openedGov, 1);
  } finally {
    disposeReceipt?.();
    await act(async () => root.unmount());
    dom.window.close();
    Object.assign(globalThis, prev);
  }
});

test('Quarantine (Git-tracked protection, restore conflict), baseline exemption vs new self-distilled lock, & duplicate diff', async t => {
  const execFileAsync = promisify(execFile);
  const h = await createIsolatedGovernanceHost(t);

  // Initialize a real Git repo in workspace and commit one project skill
  await execFileAsync('git', ['init'], { cwd: h.workspace });
  await execFileAsync('git', ['config', 'user.email', 'test@example.com'], { cwd: h.workspace });
  await execFileAsync('git', ['config', 'user.name', 'Tester'], { cwd: h.workspace });

  const trackedPath = await writeSkillMd(h.projectSkillsDir, 'proj-git-skill', '---\nname: proj-git-skill\ndescription: Tracked skill\n---\n# Tracked\n');
  await execFileAsync('git', ['add', '.'], { cwd: h.workspace });
  await execFileAsync('git', ['commit', '-m', 'init skill'], { cwd: h.workspace });

  // Existing global skills before first view() become baseline global (not workspace-locked)
  await writeSkillMd(h.dshSkillsDir, 'legacy-distilled', '---\nname: legacy-distilled\ndescription: Existing global rule\n---\n# Legacy\n');
  await writeSkillMd(h.agentsSkillsDir, 'dup-one', '---\nname: dup-one\ndescription: Alpha helper\n---\n# Alpha\nDO rule A.\n');
  await writeSkillMd(h.agentsSkillsDir, 'dup-two', '---\nname: dup-two\ndescription: Alpha helper\n---\n# Alpha\nDO rule B.\n');
  h.ctx.skills.register({ name: 'bundled-safe', description: 'Bundled skill', source: 'bundled', content: '# Safe' });

  const ws1 = await h.gov.view({ workspace: h.workspace });
  assert.equal(ws1.skills.find(s => s.name === 'legacy-distilled').boundWorkspaces.length, 0);

  // Post-baseline newly distilled skill in ~/.dsh/skills auto-locks to current workspace
  await writeSkillMd(h.dshSkillsDir, 'fresh-distilled', '---\nname: fresh-distilled\ndescription: New session distilled skill\n---\n# Fresh\nDO strictly follow X.\n');
  const ws1After = await h.gov.view({ workspace: h.workspace });
  const fresh = ws1After.skills.find(s => s.name === 'fresh-distilled');
  assert.deepEqual(fresh.boundWorkspaces, [h.workspace]);
  assert.equal(fresh.workspaceLockedByDefault, true);
  const ws2View = await h.gov.view({ workspace: join(h.root, 'other-workspace') });
  assert.equal(ws2View.skills.find(s => s.name === 'fresh-distilled').workspaceMatches, false);

  // Bundled skills cannot be physically quarantined
  await assert.rejects(h.gov.quarantineSkill({ skillName: 'bundled-safe' }), /SKILL_QUARANTINE_FORBIDDEN_BUNDLED/);

  // Git-tracked project skill defaults to runtime-disable only (leaves tracked file intact on disk)
  const trackedRes = await h.gov.quarantineSkill({ skillName: 'proj-git-skill', workspace: h.workspace });
  assert.equal(trackedRes.runtimeDisabledOnly, true);
  assert.ok(trackedRes.skippedGitTrackedDirs.length === 1);
  assert.ok(await stat(trackedPath));

  // Quarantine dup-two physically, verify diff preview & restore conflict protection
  const cmp = await h.gov.compareDuplicateSkills({ leftSkill: 'dup-one', rightSkill: 'dup-two', workspace: h.workspace });
  assert.match(cmp.diffText, /- DO rule A\./);
  assert.match(cmp.diffText, /\+ DO rule B\./);

  const qRes = await h.gov.quarantineSkill({ skillName: 'dup-two', workspace: h.workspace });
  assert.equal(qRes.runtimeDisabledOnly, false);
  await assert.rejects(stat(join(h.agentsSkillsDir, 'dup-two', 'SKILL.md')));

  // Conflict if original dir recreated before restore
  await writeSkillMd(h.agentsSkillsDir, 'dup-two', '---\nname: dup-two\ndescription: New conflict\n---\n# Conflict\n');
  await assert.rejects(h.gov.restoreQuarantinedSkill({ quarantineId: qRes.entry.id, overwriteConflict: false }), /SKILL_RESTORE_CONFLICT/);
  const restored = await h.gov.restoreQuarantinedSkill({ quarantineId: qRes.entry.id, overwriteConflict: true });
  assert.equal(restored.restoredDirs.length, 1);
  assert.match(await readFile(join(h.agentsSkillsDir, 'dup-two', 'SKILL.md'), 'utf8'), /DO rule B/);
});

test('2-strike escape hatch, single-session exemption isolation, CLI violation audit, zero-token rubric & dual-threshold proposal', async t => {
  const h = await createIsolatedGovernanceHost(t);
  const capFile = await writeSkillMd(h.agentsSkillsDir, 'cap-style', '---\nname: cap-style\ndescription: Style guide\nkind: capability\n---\n- DO always use tokens\n- Never hardcode hex\n');
  h.ctx.skills.register({ name: 'modern-web-guidance', description: 'Web docs', source: 'bundled', content: '# MWG' });
  h.ctx.tools.register({
    name: 'write_file',
    description: 'Write file',
    parameters: { type: 'object', properties: { Path: { type: 'string' }, Content: { type: 'string' } }, required: ['Path'] },
    output: { schema: {}, render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }] },
    execute: async args => ({ written: args.Path }),
  });

  // Zero-token extraction does NOT modify original SKILL.md
  const beforeDisk = await readFile(capFile, 'utf8');
  const draft = await h.gov.extractRubric({ skillName: 'cap-style', mode: 'heuristic' });
  assert.ok(draft.items.some(i => i.includes('DO always use tokens')));
  assert.equal(await readFile(capFile, 'utf8'), beforeDisk);

  // Verify capability defaults to tool-gated (not occupying <available_skills>)
  const initView = await h.gov.view({ workspace: h.workspace });
  assert.equal(initView.skills.find(s => s.name === 'cap-style').exposure, 'tool-gated');

  // 2-strike hard gate -> 3rd consecutive write in same turn auto-exempts as escape hatch
  const { agent: parent } = await h.create(randomUUID());
  const try1 = await h.tool(parent, 'write_file', { Path: 'src/a.tsx', Content: 'export const A = 1;' });
  assert.equal(try1.isError, true);
  const try2 = await h.tool(parent, 'write_file', { Path: 'src/a.tsx', Content: 'export const A = 1;' });
  assert.equal(try2.isError, true);
  const try3 = await h.tool(parent, 'write_file', { Path: 'src/a.tsx', Content: 'export const A = 1;' });
  assert.equal(try3.isError, false);
  assert.ok(try3.additionalContexts?.some(c => c.source?.kind === 'sessivra-skill-rubric'));

  const receipts1 = await h.gov.sessionSkillReceipts({ sessionId: parent.id });
  assert.ok(receipts1.receipts[1].autoExemptedBindings.includes('builtin-frontend-mwg'));

  // Dual-threshold chat correction in turn 2 after post-rubric in turn 1 -> MemoryProposal
  await h.gov.onDirectUserTurn(parent.id, '这个写法没问题，继续', 2);
  assert.equal((await h.sessionMemory.listProposals()).length, 0);
  await h.gov.onDirectUserTurn(parent.id, '以后禁止在表单里使用纯色 hex，统一使用宿主语义变量', 2);
  assert.equal((await h.sessionMemory.listProposals()).length, 1);

  // Single-session manual exemption does NOT leak to a child session
  await h.gov.setSessionGateExemption({ sessionId: parent.id, bindingId: 'builtin-frontend-mwg', exempt: true });
  const { agent: child } = await h.create(randomUUID());
  const childTry = await h.tool(child, 'write_file', { Path: 'src/c.tsx', Content: 'export const C = 1;' });
  assert.equal(childTry.isError, true);
  assert.equal(childTry.error?.info?.code, 'SKILL_PREREQUISITE_REQUIRED');

  // External CLI post-turn audit records violation when .tsx changed without prerequisite
  const cliSessionId = randomUUID();
  await h.gov.auditCliTurn({ sessionId: cliSessionId, provider: 'codex', turn: 1, cwd: h.workspace, changedFiles: ['src/App.tsx'], outputText: 'Updated src/App.tsx' });
  const cliRec = await h.gov.sessionSkillReceipts({ sessionId: cliSessionId });
  assert.equal(cliRec.receipts[1].cliViolations.length, 1);
  assert.deepEqual(cliRec.receipts[1].cliViolations[0].requiredSkills, ['modern-web-guidance']);
});

test('Upstream companion-file warning + diverged confirm guard & Managed Task 3-state verification', async t => {
  let remoteBody = '---\nname: comp-skill\ndescription: With scripts\n---\n# v1\n';
  const srv = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(remoteBody);
  });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  t.after(() => new Promise(resolve => srv.close(resolve)));

  let isExtCli = false;
  const h = await createIsolatedGovernanceHost(t, {
    allowLoopbackUpstreamForTest: true,
    isExternalCliSession: () => isExtCli,
  });
  const skillMd = await writeSkillMd(h.agentsSkillsDir, 'comp-skill', remoteBody);
  const companionDir = join(h.agentsSkillsDir, 'comp-skill', 'scripts');
  await mkdir(companionDir, { recursive: true });
  await writeFile(join(companionDir, 'run.py'), 'print(1)\n', 'utf8');

  const url = `http://127.0.0.1:${addr.port}/SKILL.md`;
  await h.gov.savePolicy({ skillName: 'comp-skill', upstreamUrl: url, markBaselineSynced: true });
  remoteBody = '---\nname: comp-skill\ndescription: With scripts\n---\n# v2 upstream\n';
  await writeFile(skillMd, '---\nname: comp-skill\ndescription: Local edit\n---\n# local custom\n', 'utf8');

  const diffView = await h.gov.previewUpstreamDiff('comp-skill');
  assert.equal(diffView.status, 'diverged');
  assert.equal(diffView.hasCompanionFiles, true);
  assert.ok(diffView.companionWarning);
  assert.match(diffView.diffText, /\+ # v2 upstream/);

  // Explicit { forceOverwrite: false } blocks silent overwrite when diverged
  await assert.rejects(
    h.gov.syncUpstream({ skillName: 'comp-skill', forceOverwrite: false }),
    /SKILL_UPSTREAM_DIVERGED_CONFIRM_REQUIRED/,
  );
  const synced = await h.gov.syncUpstream({ skillName: 'comp-skill', forceOverwrite: true });
  assert.equal(synced.upstream.status, 'up-to-date');

  // Managed Task 3-state skill verification: missing-native -> external-unobserved -> verified
  const { agent: worker } = await h.create(randomUUID());
  await h.gov.bindTaskContract({
    taskId: 'task-check-1',
    assigneeId: worker.id,
    cwd: h.workspace,
    title: '开发前端页面',
    goal: '修改 src/widget.tsx',
    resources: ['src/widget.tsx'],
  });

  const vNativeMissing = await h.gov.verifyTaskContract({
    id: 'task-check-1',
    assignee: { id: worker.id, cwd: h.workspace },
    title: '开发前端页面',
    goal: '修改 src/widget.tsx',
    resources: ['src/widget.tsx'],
  });
  assert.equal(vNativeMissing.items.find(i => i.skillName === 'modern-web-guidance').status, 'missing-native');

  isExtCli = true;
  const vExtCli = await h.gov.verifyTaskContract({
    id: 'task-check-1',
    assignee: { id: worker.id, cwd: h.workspace },
    title: '开发前端页面',
    goal: '修改 src/widget.tsx',
    resources: ['src/widget.tsx'],
  });
  assert.equal(vExtCli.items.find(i => i.skillName === 'modern-web-guidance').status, 'external-unobserved');

  h.ctx.skills.register({ name: 'modern-web-guidance', description: 'Web guidance', source: 'bundled', content: '# MWG' });
  await h.tool(worker, 'skill', { name: 'modern-web-guidance' });
  isExtCli = false;
  const vVerified = await h.gov.verifyTaskContract({
    id: 'task-check-1',
    assignee: { id: worker.id, cwd: h.workspace },
    title: '开发前端页面',
    goal: '修改 src/widget.tsx',
    resources: ['src/widget.tsx'],
  });
  assert.equal(vVerified.items.find(i => i.skillName === 'modern-web-guidance').status, 'verified');
});
