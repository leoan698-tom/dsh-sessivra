import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, realpath, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Context } from '@deepseek-ai/cordis';
import * as agentMod from '@deepseek-ai/dsh-agent';
import Loop from '@deepseek-ai/dsh-agent-loop';
import Gateway from '@deepseek-ai/dsh-api-gateway';
import RemoteAccess from '@deepseek-ai/dsh-api-remote-access';
import LocalFs from '@deepseek-ai/dsh-fs-local';
import Llm, { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm';
import Session from '@deepseek-ai/dsh-session';
import * as Persistence from '@deepseek-ai/dsh-session-persistence-jsonl';
import Projections from '@deepseek-ai/dsh-session-projection';
import Query from '@deepseek-ai/dsh-session-query';
import SkillRegistry, { BUNDLED_SKILL_RANK, isSkillName } from '@deepseek-ai/dsh-skill';
import * as Storage from '@deepseek-ai/dsh-storage';
import * as Domain from '@deepseek-ai/dsh-storage-domain';
import * as Json from '@deepseek-ai/dsh-storage-json';
import Prompt from '@deepseek-ai/dsh-system-prompt';
import * as ToolSkill from '@deepseek-ai/dsh-tool-skill';
import Tools from '@deepseek-ai/dsh-tools';
import Typert from '@deepseek-ai/dsh-typert-registry';
import WorkingDirectory from '@deepseek-ai/dsh-working-directory';

const repoRoot = process.cwd();
const pluginEntry = pathToFileURL(join(repoRoot, 'dist', 'index.js')).href;
const Plugin = await import(pluginEntry);

class AuditAdapter extends LlmAdapter {
  calls = [];
  async resolveModel(provider, model) {
    return { provider, id: model, name: model, contextWindow: 100000 };
  }
  async *stream(options) {
    this.calls.push(options);
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text: 'Audit turn complete.' };
    yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Audit turn complete.' } };
    yield { type: 'finish', reason: 'stop' };
  }
}

function parseMeta(raw) {
  const normalized = raw.replace(/\r\n/gu, '\n');
  if (!normalized.startsWith('---\n')) return { description: 'No description', body: normalized };
  const end = normalized.indexOf('\n---\n', 4);
  if (end < 0) return { description: 'No description', body: normalized };
  const header = normalized.slice(4, end);
  const body = normalized.slice(end + 4).replace(/^\n+/u, '');
  let description = '';
  const lines = header.split('\n');
  let readingDesc = false;
  const buf = [];
  for (const line of lines) {
    if (/^description\s*:/u.test(line)) {
      const rest = line.slice(line.indexOf(':') + 1).trim();
      if (rest && rest !== '>' && rest !== '>-' && rest !== '|') {
        description = rest.replace(/^["']|["']$/gu, '');
        readingDesc = false;
      } else {
        readingDesc = true;
      }
    } else if (/^[a-zA-Z0-9_-]+\s*:/u.test(line)) {
      readingDesc = false;
    } else if (readingDesc) {
      buf.push(line.trim());
    }
  }
  if (!description && buf.length) description = buf.join(' ').trim();
  return { description: description || 'No description', body };
}

async function scanRootCandidates(rootDir, source, rank) {
  if (!existsSync(rootDir)) return [];
  const entries = await readdir(rootDir, { withFileTypes: true }).catch(() => []);
  const out = [];
  for (const entry of entries) {
    if ((!entry.isDirectory() && !entry.isSymbolicLink()) || entry.name.startsWith('.')) continue;
    if (!isSkillName(entry.name)) continue;
    const skillPath = join(rootDir, entry.name, 'SKILL.md');
    const raw = await readFile(skillPath, 'utf8').catch(() => null);
    if (!raw) continue;
    const { description, body } = parseMeta(raw);
    out.push({
      name: entry.name,
      description: description.slice(0, 480),
      invocation: { modelInvocable: true, userInvocable: true },
      source,
      provider: `audit-fs-${source}`,
      path: skillPath,
      resourceBase: { kind: 'directory', path: dirname(skillPath) },
      rank,
      locator: { skillPath, body, description, source },
    });
  }
  return out;
}

const tempBase = await realpath(tmpdir());
const root = await mkdtemp(join(tempBase, 'sessivra-skill-audit-'));
const ctx = new Context();
const peerLifetime = new AbortController();

try {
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

  const adapter = new AuditAdapter();
  ctx.llm.registerAdapter(['synthetic-free'], adapter);
  await ctx.plugin(Loop);
  await ctx.plugin(ToolSkill);

  // Mount real local skill directories into DSH SkillRegistry before loading Sessivra
  const skillRoots = [
    { dir: join(homedir(), '.dsh', 'skills'), source: 'user-dsh', rank: 400 },
    { dir: join(homedir(), '.agents', 'skills'), source: 'user-agents', rank: 500 },
    { dir: join(homedir(), '.codex', 'skills'), source: 'custom', rank: 550 },
  ];
  for (const spec of skillRoots) {
    ctx.skills.registerProvider(() => ({
      name: `audit-fs-${spec.source}`,
      list: () => scanRootCandidates(spec.dir, spec.source, spec.rank),
      get: async candidate => ({
        name: candidate.name,
        description: candidate.description,
        invocation: candidate.invocation,
        source: candidate.source,
        provider: candidate.provider,
        path: candidate.path,
        resourceBase: candidate.resourceBase,
        content: candidate.locator.body,
      }),
    }));
  }

  // Register modern-web-guidance if installed in local Antigravity plugin cache
  const mwgPath = join(homedir(), '.gemini', 'config', 'plugins', 'modern-web-guidance-plugin', 'skills', 'modern-web-guidance', 'SKILL.md');
  if (existsSync(mwgPath)) {
    const rawMwg = await readFile(mwgPath, 'utf8');
    const parsedMwg = parseMeta(rawMwg);
    ctx.skills.register({
      name: 'modern-web-guidance',
      description: parsedMwg.description,
      source: 'bundled',
      path: mwgPath,
      resourceBase: { kind: 'directory', path: dirname(mwgPath) },
      content: parsedMwg.body,
    });
  } else {
    ctx.skills.register({
      name: 'modern-web-guidance',
      description: 'Search tool for modern web development best practices.',
      source: 'bundled',
      content: '# Modern Web Guidance',
    });
  }
  void BUNDLED_SKILL_RANK;

  // Register a mock write_file tool to test live PreToolUse + PostToolUse gates
  ctx.tools.register({
    name: 'write_file',
    description: 'Mock workspace file writer for live gate verification.',
    parameters: { type: 'object', properties: { Path: { type: 'string' }, Content: { type: 'string' } }, required: ['Path'] },
    output: { schema: {}, render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }] },
    execute: async args => ({ ok: true, path: args.Path }),
  });

  await ctx.plugin(Plugin);

  const peer = {
    id: 'audit-owner',
    ctx,
    principal: { kind: 'owner' },
    signal: peerLifetime.signal,
    interactions: 'none',
    dispose: async () => peerLifetime.abort(),
  };

  const view = await ctx.typertGateway.invoke({
    namespace: 'sessivraTaskPanel',
    method: 'skillGovernanceView',
    args: { query: { workspace: repoRoot } },
    peer,
  });

  const { agent } = await ctx.agents.create({
    sessionId: randomUUID(),
    agentOptions: { provider: 'synthetic-free', model: 'audit-model' },
    meta: { cwd: repoRoot },
  });

  agent.followup(createUserMessage({
    source: { kind: 'user' },
    content: [{ type: 'text', text: '检查当前工作区技能目录裁剪效果' }],
  }));
  await agent.whenIdle();

  const lastCall = adapter.calls.at(-1);
  if (!lastCall) {
    throw new Error(`No LLM adapter call recorded; agent events=${JSON.stringify(agent.session.snapshotEvents().map(e => ({ type: e.type, data: e.data })))}`);
  }
  const catalogMsg = lastCall.messages.find(m => m.source?.kind === 'skill-catalog');
  const exposedEntries = catalogMsg?.source?.entries ?? [];
  const exposedNames = exposedEntries.map(e => e.name);

  assert.ok(exposedEntries.length > 0, 'DSH skill-catalog should be present');
  assert.ok(exposedEntries.length <= view.budget.maxModelExposed, `Exposed catalog (${exposedEntries.length}) exceeded budget (${view.budget.maxModelExposed})`);
  assert.equal(exposedNames.includes('enterprise-prototype-align'), false, 'Cross-project skill enterprise-prototype-align must be pruned');

  const execTool = async (name, args) => {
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

  const blocked = await execTool('write_file', { Path: 'src/demo-widget.tsx', Content: 'export const Demo = () => null;' });
  assert.equal(blocked.isError, true);
  assert.equal(blocked.error?.info?.code, 'SKILL_PREREQUISITE_REQUIRED');

  const loadedSkill = await execTool('skill', { name: 'modern-web-guidance' });
  assert.equal(loadedSkill.isError, false);

  const allowed = await execTool('write_file', { Path: 'src/demo-widget.tsx', Content: 'export const Demo = () => null;' });
  assert.equal(allowed.isError, false);
  assert.ok(
    allowed.additionalContexts?.some(c => c.source?.kind === 'sessivra-skill-rubric'),
    'Expected post-execute UI rubric injection after .tsx write',
  );

  console.log('=== Sessivra Live Skill Governance Audit ===');
  console.log(`Workspace                 : ${repoRoot}`);
  console.log(`Total Discovered Skills   : ${view.budget.totalDiscovered}`);
  console.log(`DSH <available_skills>    : ${exposedEntries.length} / budget ${view.budget.maxModelExposed}`);
  console.log(`Duplicate Groups Found    : ${view.auditSummary.duplicateGroupCount}`);
  for (const g of view.duplicateGroups) {
    console.log(`  - ${g.skills.join(' | ')} (${g.reason})`);
  }
  console.log(`Capability Over-100 Lines : ${view.auditSummary.overCapabilityBudgetCount}`);
  console.log('Live Pre-Gate (.tsx)      : PASS (blocked before skill, allowed after modern-web-guidance)');
  console.log('Live Post-Rubric (.tsx)   : PASS (injected Sessivra UI rubric via additionalContexts)');
} finally {
  peerLifetime.abort();
  await ctx.fiber.dispose();
  await rm(root, { recursive: true, force: true });
}
