import { spawn, type ChildProcess } from 'node:child_process';
import { access, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join, normalize } from 'node:path';
import { createInterface } from 'node:readline';
import type { Context } from '@deepseek-ai/cordis';
import { defineDomain } from '@deepseek-ai/dsh-storage-domain';
import { z } from 'zod';
import { externalProvider, externalProviders, runCliProcess, terminateCliProcess, type externalCliSchema } from './external-cli.js';
import { persistWithContentionRetry } from './storage-write.js';

export type CliProvider = z.output<typeof externalProvider>;
export const cliTaskCategories = ['coding', 'review', 'research', 'frontend', 'general'] as const;
export const cliTaskCategorySchema = z.enum(cliTaskCategories);
export type CliTaskCategory = z.output<typeof cliTaskCategorySchema>;
export type CliRoutingPolicy = {
  maxConcurrentPerCli: number;
  fallbackOrder: CliProvider[];
  taskRoutes: Record<CliTaskCategory, CliProvider>;
};
export type CliRouteResolution = {
  provider: CliProvider;
  category: CliTaskCategory;
  reason: string;
  candidates: CliProvider[];
};
type Config = z.output<typeof externalCliSchema>;
type Auth = 'signed-in' | 'signed-out' | 'unknown';
export type EffectiveCliConfig = {
  executable: string;
  timeoutSeconds: number;
  approvalTimeoutSeconds: number;
  dispatchApproval: 'ask' | 'direct';
  concurrentWriteSeconds: number;
  source: 'patch' | 'desktop';
};
export type CliCapabilities = {
  loadSession?: boolean;
  resumeSession?: boolean;
  listSessions?: boolean;
  imageInput?: boolean;
  efforts?: string[];
  models?: { id: string; name: string }[];
  modes?: { id: string; name: string; description?: string }[];
  commands?: { name: string; description?: string }[];
};
export type LocalCliStatus = {
  provider: CliProvider;
  installed: boolean;
  version: string | null;
  auth: Auth;
  dispatchConfigured: boolean;
  loginRunning: boolean;
  launchFailed: boolean;
  authUnverified?: boolean;
  rateLimitedUntil?: number;
  rateLimitReason?: string;
};
export type CliChatProviderStatus = {
  provider: CliProvider;
  auth: Auth;
  loginRunning: boolean;
  rateLimitedUntil?: number;
  rateLimitReason?: string;
};
export type LocalCliDetail = {
  provider: CliProvider;
  enabled: boolean;
  lockedByPatch: boolean;
  dispatchApproval: 'ask' | 'direct';
  timeoutSeconds: number;
  authMethod: string | null;
  loginCommand: string;
  capabilities: CliCapabilities;
};

const capabilitySchema = z.object({
  loadSession: z.boolean().optional(),
  resumeSession: z.boolean().optional(),
  listSessions: z.boolean().optional(),
  imageInput: z.boolean().optional(),
  efforts: z.array(z.string()).optional(),
  models: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
  modes: z.array(z.object({ id: z.string(), name: z.string(), description: z.string().optional() })).optional(),
  commands: z.array(z.object({ name: z.string(), description: z.string().optional() })).optional(),
});
const statusRecord = z.object({
  provider: externalProvider, installed: z.boolean(), version: z.string().nullable(),
  auth: z.enum(['signed-in', 'signed-out', 'unknown']), dispatchConfigured: z.boolean(),
  authUnverified: z.boolean().optional(),
});
const desktopPref = z.object({
  enabled: z.boolean(),
  executable: z.string().optional(),
  timeoutSeconds: z.number().int().min(1).max(1800).default(600),
  dispatchApproval: z.enum(['ask', 'direct']).default('ask'),
  concurrentWriteSeconds: z.number().min(0).max(300).default(5),
});
const detailRecord = z.object({
  authMethod: z.string().nullable().default(null),
  capabilities: capabilitySchema.default({}),
});
export const cliPreferenceInput = z.object({
  provider: externalProvider,
  enabled: z.boolean().optional(),
  executable: z.string().max(500).optional(),
  dispatchApproval: z.enum(['ask', 'direct']).optional(),
  timeoutSeconds: z.number().int().min(1).max(1800).optional(),
}).strict();

export const cliRoutingPolicySchema = z.object({
  maxConcurrentPerCli: z.number().int().min(1).max(16).default(2),
  fallbackOrder: z.array(externalProvider).min(1).max(4).default(['codex', 'claude', 'grok', 'agy']),
  taskRoutes: z.object({
    coding: externalProvider.default('codex'),
    review: externalProvider.default('codex'),
    research: externalProvider.default('grok'),
    frontend: externalProvider.default('agy'),
    general: externalProvider.default('claude'),
  }).default({
    coding: 'codex',
    review: 'codex',
    research: 'grok',
    frontend: 'agy',
    general: 'claude',
  }),
});
export const cliRoutingPolicyPatchSchema = z.object({
  maxConcurrentPerCli: z.number().int().min(1).max(16).optional(),
  fallbackOrder: z.array(externalProvider).min(1).max(4).optional(),
  taskRoutes: z.partialRecord(cliTaskCategorySchema, externalProvider).optional(),
}).strict();
export const DEFAULT_CLI_ROUTING_POLICY: CliRoutingPolicy = {
  maxConcurrentPerCli: 2,
  fallbackOrder: ['codex', 'claude', 'grok', 'agy'],
  taskRoutes: {
    coding: 'codex',
    review: 'codex',
    research: 'grok',
    frontend: 'agy',
    general: 'claude',
  },
};

function normalizeRoutingPolicy(raw?: Partial<CliRoutingPolicy>): CliRoutingPolicy {
  const seen = new Set<CliProvider>();
  const order: CliProvider[] = [];
  for (const candidate of raw?.fallbackOrder ?? DEFAULT_CLI_ROUTING_POLICY.fallbackOrder) {
    if (!seen.has(candidate)) {
      seen.add(candidate);
      order.push(candidate);
    }
  }
  for (const fallback of externalProviders) {
    if (!seen.has(fallback)) {
      seen.add(fallback);
      order.push(fallback);
    }
  }
  const maxConc = typeof raw?.maxConcurrentPerCli === 'number' && Number.isFinite(raw.maxConcurrentPerCli)
    ? Math.max(1, Math.min(16, Math.round(raw.maxConcurrentPerCli)))
    : DEFAULT_CLI_ROUTING_POLICY.maxConcurrentPerCli;
  return {
    maxConcurrentPerCli: maxConc,
    fallbackOrder: order,
    taskRoutes: {
      coding: raw?.taskRoutes?.coding ?? DEFAULT_CLI_ROUTING_POLICY.taskRoutes.coding,
      review: raw?.taskRoutes?.review ?? DEFAULT_CLI_ROUTING_POLICY.taskRoutes.review,
      research: raw?.taskRoutes?.research ?? DEFAULT_CLI_ROUTING_POLICY.taskRoutes.research,
      frontend: raw?.taskRoutes?.frontend ?? DEFAULT_CLI_ROUTING_POLICY.taskRoutes.frontend,
      general: raw?.taskRoutes?.general ?? DEFAULT_CLI_ROUTING_POLICY.taskRoutes.general,
    },
  };
}

/** Classifies a free-form task prompt into a routing category when no explicit taskType is supplied. */
export function inferTaskCategory(prompt: string): CliTaskCategory {
  const sample = prompt.slice(0, 1200);
  if (/\b(?:ui|ux|css|html|react|tsx|jsx|dom|canvas|svg|layout|component|modal|button)\b|前端|样式|界面|页面|组件|布局|弹窗|交互/iu.test(sample)) {
    return 'frontend';
  }
  if (/\b(?:review|audit|inspect|lint|security|diff|pr)\b|审查|复核|检查|审计|漏洞|复盘/iu.test(sample)) {
    return 'review';
  }
  if (/\b(?:research|search|investigate|compare|explore|analyze|summary)\b|调研|检索|对比|调查|分析|资料|文档/iu.test(sample)) {
    return 'research';
  }
  if (/\b(?:implement|fix|refactor|build|test|debug|code|script|api|bug|patch|type)\b|实现|修复|重构|开发|编写|测试|调试|函数|代码|脚本/iu.test(sample)) {
    return 'coding';
  }
  return 'general';
}

type CachedStatus = z.output<typeof statusRecord>;
type DesktopPrefs = Partial<Record<CliProvider, z.output<typeof desktopPref>>>;
type StoredDetails = Partial<Record<CliProvider, z.output<typeof detailRecord>>>;
type StoredDomain = {
  rows: CachedStatus[];
  desktop?: DesktopPrefs;
  details?: StoredDetails;
  routing?: CliRoutingPolicy;
};

const cacheDomain = defineDomain({
  name: 'dsh_sessivra_local_cli_status', version: 1, tables: {},
  global: {
    schema: z.object({
      rows: z.array(statusRecord),
      desktop: z.partialRecord(externalProvider, desktopPref).optional(),
      details: z.partialRecord(externalProvider, detailRecord).optional(),
      routing: cliRoutingPolicySchema.optional(),
    }),
    initial: {
      rows: [] as CachedStatus[],
      desktop: undefined as DesktopPrefs | undefined,
      details: undefined as StoredDetails | undefined,
      routing: undefined as CliRoutingPolicy | undefined,
    },
  },
});

export const cliLoginCommands: Record<CliProvider, string> = {
  claude: 'claude auth login',
  codex: 'codex login',
  grok: 'grok login --oauth',
  agy: 'agy acp --login',
};

const defaultCapabilities: Record<CliProvider, CliCapabilities> = {
  claude: {
    loadSession: true, resumeSession: true, listSessions: true, imageInput: true,
    efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    models: [
      { id: 'sonnet', name: 'Claude Sonnet' },
      { id: 'opus', name: 'Claude Opus' },
      { id: 'haiku', name: 'Claude Haiku' },
    ],
    modes: [
      { id: 'default', name: 'Default' },
      { id: 'acceptEdits', name: 'Accept edits' },
      { id: 'plan', name: 'Plan' },
      { id: 'auto', name: 'Auto' },
    ],
  },
  codex: {
    loadSession: true, resumeSession: true, listSessions: true, imageInput: true,
    efforts: ['low', 'medium', 'high', 'xhigh'],
    modes: [
      { id: 'default', name: 'Default' },
      { id: 'plan', name: 'Plan' },
    ],
  },
  grok: {
    loadSession: true, resumeSession: true, listSessions: true, imageInput: true,
    efforts: ['low', 'medium', 'high', 'xhigh'],
  },
  agy: {
    loadSession: true, resumeSession: true, listSessions: true, imageInput: true,
    efforts: ['low', 'medium', 'high', 'xhigh'],
    models: [
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
    ],
    modes: [
      { id: 'default', name: 'Default' },
      { id: 'accept-edits', name: 'Accept edits' },
      { id: 'auto', name: 'Auto' },
      { id: 'plan', name: 'Plan' },
    ],
  },
};

export async function openLocalCli(ctx: Context, config: Config) {
  const domain = await ctx.storageDomain.open(cacheDomain);
  const current = domain.global.get();
  const cli = new LocalCli(
    config,
    current.rows,
    undefined,
    current.desktop ?? {},
    current.details ?? {},
    data => persistWithContentionRetry(() => domain.global.set(data)),
    current.routing,
  );
  ctx.effect(() => async () => { await cli.close(); await domain.close(); });
  return cli;
}

const loginArgs = { claude: ['auth', 'login'], codex: ['login'], grok: ['login', '--oauth'], agy: ['acp', '--login'] };
const statusArgs = {
  claude: ['auth', 'status', '--json'],
  codex: ['login', 'status'],
  grok: ['--no-auto-update', 'agent', '--no-leader', 'stdio'],
};
const acpInitialize = JSON.stringify({
  jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1, clientCapabilities: {} },
}) + '\n';
const grokInitialize = acpInitialize + JSON.stringify({
  jsonrpc: '2.0', id: 2, method: 'authenticate', params: { methodId: 'cached_token', _meta: { headless: true } },
}) + '\n';

function parseJson(line: string): unknown {
  try { return JSON.parse(line); } catch { return null; }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function parseProbe(provider: CliProvider, result: Awaited<ReturnType<typeof runCliProcess>>): {
  auth: Auth; authMethod: string | null; capabilities?: Partial<CliCapabilities>;
} {
  if (provider !== 'grok' && (result.stopped || result.exitCode === null)) return { auth: 'unknown', authMethod: null };
  if (provider === 'claude') {
    const response = record(parseJson(result.stdout.text));
    const method = typeof response.authMethod === 'string' ? response.authMethod
      : typeof response.apiProvider === 'string' ? response.apiProvider : null;
    if (result.exitCode === 0 && response.loggedIn === true) return { auth: 'signed-in', authMethod: method ?? 'claude' };
    if (result.exitCode === 1 && response.loggedIn === false) return { auth: 'signed-out', authMethod: method };
  }
  if (provider === 'codex') {
    const output = result.stdout.text + '\n' + result.stderr.text;
    const methodMatch = output.match(/Logged in(?:\s+using\s+([^\r\n]+))?/i);
    if (result.exitCode === 0 && methodMatch) return { auth: 'signed-in', authMethod: methodMatch[1]?.trim() || 'codex' };
    if (result.exitCode === 1 && /^Not logged in\b/im.test(output)) return { auth: 'signed-out', authMethod: null };
  }
  if (provider === 'grok') {
    const lines = result.stdout.text.split(/\r?\n/).map(line => record(parseJson(line)));
    const authResp = lines.find(r => r.id === 2);
    const authRejected = Boolean(authResp?.error);
    for (const response of lines) {
      if (response.id !== 1) continue;
      const res = record(response.result);
      const rawMethods = Array.isArray(res.authMethods) ? res.authMethods.map(record) : [];
      if (!rawMethods.length) continue;
      const methods = rawMethods.map(method => typeof method.id === 'string' ? method.id : '');
      const caps = record(res.agentCapabilities);
      const promptCaps = record(caps.promptCapabilities);
      const sessionCaps = record(caps.sessionCapabilities);
      const meta = record(res._meta);
      const modelState = record(meta.modelState);
      const rawModels = Array.isArray(modelState.availableModels) ? modelState.availableModels.map(record) : [];
      const models = rawModels.flatMap(item => typeof item.modelId === 'string'
        ? [{ id: item.modelId, name: typeof item.name === 'string' ? item.name : item.modelId }] : []);
      const firstEfforts = Array.isArray(record(rawModels[0]?._meta).reasoningEfforts)
        ? (record(rawModels[0]?._meta).reasoningEfforts as unknown[]).map(record)
          .flatMap(e => typeof e.id === 'string' ? [e.id] : []) : undefined;
      const commands = Array.isArray(meta.availableCommands)
        ? (meta.availableCommands as unknown[]).map(record).flatMap(cmd => typeof cmd.name === 'string'
          ? [{ name: cmd.name, ...(typeof cmd.description === 'string' ? { description: cmd.description } : {}) }] : [])
        : undefined;
      const capabilities: Partial<CliCapabilities> = {
        loadSession: caps.loadSession === true,
        resumeSession: Boolean(sessionCaps.resume || caps.loadSession === true),
        listSessions: Boolean(sessionCaps.list),
        imageInput: promptCaps.image === true,
        ...(firstEfforts?.length ? { efforts: firstEfforts } : {}),
        ...(models.length ? { models } : {}),
        ...(commands?.length ? { commands } : {}),
      };
      if (methods.includes('cached_token') && !authRejected) return { auth: 'signed-in', authMethod: 'cached_token', capabilities };
      if (methods.includes('xai.api_key') && process.env.XAI_API_KEY) return { auth: 'signed-in', authMethod: 'xai.api_key', capabilities };
      if (authRejected || (!result.stopped && result.exitCode === 0 && !methods.includes('cached_token') && methods.includes('grok.com'))) {
        return { auth: 'signed-out', authMethod: null, capabilities };
      }
      return { auth: 'unknown', authMethod: null, capabilities };
    }
  }
  return { auth: 'unknown', authMethod: null };
}

function codexCapabilitiesProbe(executablePath: string, parentSignal?: AbortSignal): Promise<{
  auth?: Auth; authMethod?: string | null; capabilities?: Partial<CliCapabilities>;
} | null> {
  const signal = parentSignal ? AbortSignal.any([parentSignal, AbortSignal.timeout(6000)]) : AbortSignal.timeout(6000);
  const child = spawn(normalize(executablePath), ['app-server', '--listen', 'stdio://'], {
    cwd: homedir(), windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'ignore'],
  });
  child.stdin.on('error', () => {});
  const reader = createInterface({ input: child.stdout, crlfDelay: Infinity });
  let settled = false;
  let auth: Auth | undefined;
  let authMethod: string | null | undefined;
  let models: { id: string; name: string }[] | undefined;
  let efforts: string[] | undefined;
  let imageInput: boolean | undefined;
  let modes: { id: string; name: string }[] | undefined;
  let received = 0;
  const result = new Promise<{ auth?: Auth; authMethod?: string | null; capabilities?: Partial<CliCapabilities> } | null>(resolve => {
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(received ? {
        auth, authMethod,
        capabilities: {
          loadSession: true, resumeSession: true, listSessions: true,
          ...(imageInput !== undefined ? { imageInput } : {}),
          ...(efforts?.length ? { efforts } : {}),
          ...(models?.length ? { models } : {}),
          ...(modes?.length ? { modes } : {}),
        },
      } : null);
    };
    reader.on('line', line => {
      const msg = record(parseJson(line));
      if (msg.id === 1 && msg.result) {
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'initialized', params: {} }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'account/read', params: { refreshToken: false } }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'model/list', params: {} }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'collaborationMode/list', params: {} }) + '\n');
      } else if (msg.id === 2) {
        received++;
        const r = record(msg.result);
        const acc = record(r.account);
        if (r.account && typeof acc.type === 'string') { auth = 'signed-in'; authMethod = acc.type; }
        else if (r.requiresOpenaiAuth === true && r.account === null) { auth = 'signed-out'; authMethod = null; }
      } else if (msg.id === 3) {
        received++;
        const data = Array.isArray(record(msg.result).data) ? (record(msg.result).data as unknown[]).map(record) : [];
        models = data.filter(m => m.hidden !== true && typeof m.model === 'string')
          .map(m => ({ id: m.model as string, name: typeof m.displayName === 'string' ? m.displayName : m.model as string }));
        const defaultModel = data.find(m => m.isDefault === true) ?? data[0];
        if (defaultModel && Array.isArray(defaultModel.supportedReasoningEfforts)) {
          const parsed = (defaultModel.supportedReasoningEfforts as unknown[]).map(e =>
            typeof e === 'string' ? e : typeof record(e).reasoningEffort === 'string' ? record(e).reasoningEffort as string : '').filter(Boolean);
          if (parsed.length) efforts = parsed;
        }
        if (defaultModel && Array.isArray(defaultModel.inputModalities)) {
          imageInput = (defaultModel.inputModalities as unknown[]).includes('image');
        }
      } else if (msg.id === 4) {
        received++;
        const data = Array.isArray(record(msg.result).data) ? (record(msg.result).data as unknown[]).map(record) : [];
        modes = data.flatMap(m => typeof m.mode === 'string'
          ? [{ id: m.mode, name: typeof m.name === 'string' ? m.name : m.mode }] : []);
      }
      if (received >= 3) finish();
    });
    child.once('close', finish);
    child.once('error', finish);
    signal.addEventListener('abort', finish, { once: true });
  });
  child.stdin.write(JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { clientInfo: { name: 'sessivra', title: 'DSH Sessivra', version: '0.3.0' }, capabilities: { experimentalApi: true } },
  }) + '\n');
  return result.finally(() => { terminateCliProcess(child); reader.close(); });
}

function agyProbe(executablePath: string, parentSignal?: AbortSignal): Promise<{
  auth: Auth; authMethod: string | null; capabilities: Partial<CliCapabilities>;
}> {
  const signal = parentSignal ? AbortSignal.any([parentSignal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000);
  const child = spawn(normalize(executablePath), ['acp', '--stdio'], {
    cwd: homedir(), windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'ignore'],
  });
  child.stdin.on('error', () => {});
  const reader = createInterface({ input: child.stdout, crlfDelay: Infinity });
  let settled = false;
  let capabilities: Partial<CliCapabilities> = {};
  let authMethod: string | null = null;
  const result = new Promise<{ auth: Auth; authMethod: string | null; capabilities: Partial<CliCapabilities> }>(resolve => {
    const finish = (auth: Auth) => {
      if (!settled) { settled = true; resolve({ auth, authMethod, capabilities }); }
    };
    reader.on('line', line => {
      const message = record(parseJson(line));
      if (message.id === 1 && message.result) {
        const res = record(message.result);
        const caps = record(res.agentCapabilities);
        const sessionCaps = record(caps.sessionCapabilities ?? caps.session_capabilities);
        const promptCaps = record(caps.promptCapabilities);
        const methods = Array.isArray(res.authMethods) ? (res.authMethods as unknown[]).map(record) : [];
        authMethod = typeof methods[0]?.id === 'string' ? methods[0].id : null;
        capabilities = {
          loadSession: Boolean(caps.loadSession || caps.load_session || sessionCaps.load),
          resumeSession: Boolean(sessionCaps.resume),
          listSessions: Boolean(sessionCaps.list),
          imageInput: promptCaps.image === true,
        };
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'session/list', params: {} }) + '\n');
        return;
      }
      if (message.id !== 2) return;
      const res = record(message.result);
      const err = record(message.error);
      if (Array.isArray(res.sessions)) finish('signed-in');
      else if (typeof err.message === 'string' && /auth|login|unauthor/i.test(err.message)) finish('signed-out');
      else finish('unknown');
    });
    child.once('close', () => finish('unknown'));
    child.once('error', () => finish('unknown'));
    signal.addEventListener('abort', () => finish('unknown'), { once: true });
  });
  child.stdin.write(acpInitialize);
  return result.finally(() => { terminateCliProcess(child); reader.close(); });
}

export async function isExecutableFile(path: string) {
  if (!isAbsolute(path) || (process.platform === 'win32' && !/\.exe$/i.test(path))) return false;
  try {
    await access(path, constants.X_OK);
    return (await stat(path)).isFile();
  } catch { return false; }
}

export async function findCli(provider: CliProvider, configured?: string) {
  const home = homedir();
  const paths = (process.env.PATH ?? '').split(delimiter).map(path => path.replace(/^"|"$/g, '')).filter(isAbsolute);
  const npm = process.env.APPDATA && join(process.env.APPDATA, 'npm');
  if (npm && isAbsolute(npm)) paths.push(npm);
  const windows = process.platform === 'win32';
  const name = provider + (windows ? '.exe' : '');
  const common = { claude: '.local', codex: '.local', grok: '.grok' } as const;
  const homeBinary = provider in common ? [join(home, common[provider as keyof typeof common], 'bin', name)] : [];
  const antigravity = provider === 'agy' && process.env.LOCALAPPDATA
    ? [join(process.env.LOCALAPPDATA, 'agy', 'bin', name)] : [];
  const native = [...antigravity, ...homeBinary, ...paths.map(path => join(path, name))];
  const triple = process.arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
  const variant = process.arch === 'arm64' ? 'codex-win32-arm64' : 'codex-win32-x64';
  const npmBinaries = windows ? paths.flatMap(path => {
    if (provider === 'claude') return [join(path, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', name)];
    if (provider === 'codex') return [
      join(path, 'node_modules', '@openai', 'codex', 'node_modules', '@openai', variant, 'vendor', triple, 'bin', name),
      join(path, 'node_modules', '@openai', 'codex', 'vendor', triple, 'codex', name),
    ];
    return [];
  }) : [];
  const candidates = new Set([...(configured ? [normalize(configured)] : []), ...native, ...npmBinaries]);
  for (const path of candidates) if (await isExecutableFile(path)) return path;
  return null;
}

export class LocalCli {
  private scan?: Promise<void>;
  private logins = new Map<CliProvider, ChildProcess>();
  private failures = new Set<CliProvider>();
  private rateLimits = new Map<CliProvider, { until: number; reason: string; recordedAt: number }>();
  private saving: Promise<void> = Promise.resolve();
  private listeners = new Set<() => void>();
  private closed = false;
  private readonly lifetime = new AbortController();

  constructor(
    private config: Config,
    private cached: CachedStatus[] = [],
    private save?: (rows: CachedStatus[]) => Promise<void>,
    private desktop: DesktopPrefs = {},
    private detailsMap: StoredDetails = {},
    private saveDomain?: (data: StoredDomain) => Promise<void>,
    private routing: CliRoutingPolicy = structuredClone(DEFAULT_CLI_ROUTING_POLICY),
  ) {
    this.routing = normalizeRoutingPolicy(routing);
  }

  async close() {
    this.closed = true;
    this.lifetime.abort();
    this.listeners.clear();
    await this.saving;
  }

  onChange(listener: () => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private notify() {
    for (const listener of this.listeners) {
      try { listener(); } catch { /* Observer errors never break state updates. */ }
    }
  }

  effectiveConfig(provider: CliProvider): EffectiveCliConfig | undefined {
    const patch = this.config[provider];
    if (patch) return { ...patch, source: 'patch' };
    const pref = this.desktop[provider];
    if (pref?.enabled && pref.executable) {
      return {
        executable: pref.executable,
        timeoutSeconds: pref.timeoutSeconds,
        approvalTimeoutSeconds: 300,
        dispatchApproval: pref.dispatchApproval,
        concurrentWriteSeconds: pref.concurrentWriteSeconds ?? 5,
        source: 'desktop',
      };
    }
    return undefined;
  }

  routingPolicy(): CliRoutingPolicy {
    return {
      maxConcurrentPerCli: this.routing.maxConcurrentPerCli,
      fallbackOrder: [...this.routing.fallbackOrder],
      taskRoutes: { ...this.routing.taskRoutes },
    };
  }

  async setRoutingPolicy(raw: z.input<typeof cliRoutingPolicyPatchSchema>): Promise<CliRoutingPolicy> {
    const patch = cliRoutingPolicyPatchSchema.parse(raw);
    this.routing = normalizeRoutingPolicy({
      maxConcurrentPerCli: patch.maxConcurrentPerCli ?? this.routing.maxConcurrentPerCli,
      fallbackOrder: patch.fallbackOrder ?? this.routing.fallbackOrder,
      taskRoutes: { ...this.routing.taskRoutes, ...patch.taskRoutes },
    });
    await this.persist();
    this.notify();
    return this.routingPolicy();
  }

  resolveRoute(opts: {
    preferred?: CliProvider | 'auto';
    taskType?: CliTaskCategory;
    prompt?: string;
    activeCounts?: Partial<Record<CliProvider, number>>;
    exclude?: ReadonlySet<CliProvider>;
  } = {}): CliRouteResolution | null {
    const enabled = externalProviders.filter(p => Boolean(this.effectiveConfig(p)) && !opts.exclude?.has(p));
    if (!enabled.length) return null;

    const category = opts.taskType ?? inferTaskCategory(opts.prompt ?? '');
    if (opts.preferred && opts.preferred !== 'auto') {
      if (!enabled.includes(opts.preferred)) return null;
      return {
        provider: opts.preferred,
        category,
        reason: `已显式指定 ${opts.preferred}`,
        candidates: [opts.preferred],
      };
    }

    const policy = this.routing;
    const ordered: CliProvider[] = [];
    for (const cand of [policy.taskRoutes[category], ...policy.fallbackOrder]) {
      if (enabled.includes(cand) && !ordered.includes(cand)) ordered.push(cand);
    }

    const signedOk = ordered.filter(p => !this.knownSignedOut(p));
    const pool = signedOk.length ? signedOk : ordered;
    const healthy = pool.filter(p => !this.rateLimitFor(p));
    if (!healthy.length) return null;

    const active = opts.activeCounts ?? {};
    const underCap = healthy.filter(p => (active[p] ?? 0) < policy.maxConcurrentPerCli);
    const chosenPool = underCap.length ? underCap : [...healthy].sort((a, b) => (active[a] ?? 0) - (active[b] ?? 0));
    const chosen = chosenPool[0]!;
    const primary = policy.taskRoutes[category];
    const reasons: string[] = [];
    if (chosen === primary) {
      reasons.push(`按任务类型「${category}」匹配首选 ${chosen}`);
    } else if (pool.includes(primary) && this.rateLimitFor(primary)) {
      reasons.push(`首选 ${primary} 限流冷却中，自动降级至 ${chosen}`);
    } else if ((active[primary] ?? 0) >= policy.maxConcurrentPerCli) {
      reasons.push(`首选 ${primary} 已达并发上限 (${policy.maxConcurrentPerCli})，分流至 ${chosen}`);
    } else {
      reasons.push(`按降级顺序选用 ${chosen}`);
    }
    return {
      provider: chosen,
      category,
      reason: reasons[0]!,
      candidates: healthy,
    };
  }

  chatProviders(): CliProvider[] {
    return (['claude', 'codex', 'grok', 'agy'] as const).filter(provider => Boolean(this.effectiveConfig(provider)));
  }

  markRateLimited(provider: CliProvider, reason: string, cooldownMs = 5 * 60_000) {
    const duration = Math.max(1000, Math.min(30 * 60_000, cooldownMs));
    const now = Date.now();
    this.rateLimits.set(provider, { until: now + duration, reason: reason.slice(0, 180), recordedAt: now });
    this.notify();
  }

  clearRateLimit(provider: CliProvider) {
    if (this.rateLimits.delete(provider)) this.notify();
  }

  rateLimitFor(provider: CliProvider): { until: number; remainingMs: number; reason: string } | null {
    const entry = this.rateLimits.get(provider);
    if (!entry) return null;
    const remainingMs = entry.until - Date.now();
    if (remainingMs <= 0) {
      this.rateLimits.delete(provider);
      return null;
    }
    return { until: entry.until, remainingMs, reason: entry.reason };
  }

  chatProviderStatuses(): CliChatProviderStatus[] {
    return this.chatProviders().map(provider => {
      const row = this.cached.find(entry => entry.provider === provider);
      const limit = this.rateLimitFor(provider);
      return {
        provider,
        auth: row?.auth ?? 'unknown',
        loginRunning: this.logins.has(provider),
        ...(limit ? { rateLimitedUntil: limit.until, rateLimitReason: limit.reason } : {}),
      };
    });
  }

  knownSignedOut(provider: CliProvider): boolean {
    const row = this.cached.find(entry => entry.provider === provider);
    return row?.auth === 'signed-out';
  }

  capabilitiesFor(provider: CliProvider): CliCapabilities {
    return {
      ...defaultCapabilities[provider],
      ...this.detailsMap[provider]?.capabilities,
    };
  }

  recordCapabilities(provider: CliProvider, update: Partial<CliCapabilities>) {
    const previous = this.detailsMap[provider] ?? { authMethod: null, capabilities: {} };
    const merged: CliCapabilities = {
      ...previous.capabilities,
      ...update,
      ...(update.commands?.length ? { commands: update.commands } : previous.capabilities.commands ? { commands: previous.capabilities.commands } : {}),
      ...(update.models?.length ? { models: update.models } : previous.capabilities.models ? { models: previous.capabilities.models } : {}),
      ...(update.modes?.length ? { modes: update.modes } : previous.capabilities.modes ? { modes: previous.capabilities.modes } : {}),
    };
    this.detailsMap = { ...this.detailsMap, [provider]: { ...previous, capabilities: merged } };
    void this.persist();
    this.notify();
  }

  details(): LocalCliDetail[] {
    return externalProviders.map(provider => {
      const patch = this.config[provider];
      const pref = this.desktop[provider];
      return {
        provider,
        enabled: Boolean(patch || (pref?.enabled && pref.executable)),
        lockedByPatch: Boolean(patch),
        dispatchApproval: patch?.dispatchApproval ?? pref?.dispatchApproval ?? 'ask',
        timeoutSeconds: patch?.timeoutSeconds ?? pref?.timeoutSeconds ?? 600,
        authMethod: this.detailsMap[provider]?.authMethod ?? null,
        loginCommand: cliLoginCommands[provider],
        capabilities: this.capabilitiesFor(provider),
      };
    });
  }

  async configure(raw: z.input<typeof cliPreferenceInput>): Promise<LocalCliDetail[]> {
    const input = cliPreferenceInput.parse(raw);
    const { provider } = input;
    if (this.config[provider]) {
      throw new Error('该 CLI 已由配置文件启用，请修改 cordis.patch.yml 后重新加载。');
    }
    const previous = this.desktop[provider];
    const enabled = input.enabled ?? previous?.enabled ?? false;
    const explicitExe = input.executable?.trim();
    let executable = previous?.executable;
    if (explicitExe !== undefined) {
      if (explicitExe === '') {
        executable = undefined;
      } else {
        const normalized = normalize(explicitExe);
        if (!await isExecutableFile(normalized)) {
          throw new Error('INVALID_CLI_EXECUTABLE');
        }
        executable = normalized;
      }
    }
    if (enabled && !executable) {
      const found = await findCli(provider);
      if (!found) throw new Error('LOCAL_CLI_NOT_INSTALLED');
      executable = found;
    }
    this.desktop = {
      ...this.desktop,
      [provider]: {
        enabled,
        ...(executable ? { executable } : {}),
        timeoutSeconds: input.timeoutSeconds ?? previous?.timeoutSeconds ?? 600,
        dispatchApproval: input.dispatchApproval ?? previous?.dispatchApproval ?? 'ask',
        concurrentWriteSeconds: previous?.concurrentWriteSeconds ?? 5,
      },
    };
    this.cached = this.cached.map(row => row.provider === provider
      ? { ...row, installed: row.installed || Boolean(executable), dispatchConfigured: Boolean(enabled && executable) }
      : row);
    await this.persist();
    this.notify();
    return this.details();
  }

  async enableAllInstalled(): Promise<LocalCliDetail[]> {
    await this.status(false);
    let changed = false;
    for (const provider of externalProviders) {
      if (this.config[provider]) continue;
      const found = await findCli(provider, this.desktop[provider]?.executable);
      if (!found) continue;
      const previous = this.desktop[provider];
      if (!previous?.enabled || previous.executable !== found) {
        this.desktop = {
          ...this.desktop,
          [provider]: {
            enabled: true,
            executable: found,
            timeoutSeconds: previous?.timeoutSeconds ?? 600,
            dispatchApproval: previous?.dispatchApproval ?? 'ask',
            concurrentWriteSeconds: previous?.concurrentWriteSeconds ?? 5,
          },
        };
        changed = true;
      }
    }
    if (changed) {
      this.cached = this.cached.map(row => ({
        ...row,
        dispatchConfigured: Boolean(this.effectiveConfig(row.provider)) && row.installed,
      }));
      await this.persist();
      this.notify();
    }
    return this.details();
  }

  async status(refresh = false): Promise<LocalCliStatus[]> {
    if (refresh || this.cached.length !== externalProviders.length) {
      this.scan ??= Promise.all(externalProviders.map(provider => this.detect(provider)))
        .then(rows => this.commit(rows)).finally(() => { this.scan = undefined; });
      await this.scan;
    }
    return this.cached.map(row => {
      const limit = this.rateLimitFor(row.provider);
      return {
        provider: row.provider,
        installed: row.installed,
        version: row.version,
        auth: row.auth,
        dispatchConfigured: row.dispatchConfigured,
        loginRunning: this.logins.has(row.provider),
        launchFailed: this.failures.has(row.provider),
        ...(row.authUnverified ? { authUnverified: true } : {}),
        ...(limit ? { rateLimitedUntil: limit.until, rateLimitReason: limit.reason } : {}),
      };
    });
  }

  private async persist() {
    if (this.closed || (!this.save && !this.saveDomain)) return;
    const rows = this.cached;
    const payload: StoredDomain = {
      rows,
      ...(Object.keys(this.desktop).length ? { desktop: this.desktop } : {}),
      ...(Object.keys(this.detailsMap).length ? { details: this.detailsMap } : {}),
      routing: this.routing,
    };
    const saving = this.saving.then(() => this.saveDomain ? this.saveDomain(payload) : this.save!(rows));
    this.saving = saving.catch(() => {});
    await saving;
  }

  private async commit(rows: CachedStatus[]) {
    if (this.closed) return;
    const merged = new Map(this.cached.map(row => [row.provider, row]));
    for (const row of rows) {
      const previous = merged.get(row.provider);
      if (row.installed && row.auth === 'unknown' && previous?.auth === 'signed-in') {
        merged.set(row.provider, { ...row, auth: 'signed-in', authUnverified: true });
      } else {
        merged.set(row.provider, row);
      }
    }
    this.cached = [...merged.values()];
    await this.persist();
    this.notify();
  }

  private async detect(provider: CliProvider): Promise<CachedStatus> {
    const configured = this.config[provider]?.executable ?? this.desktop[provider]?.executable;
    const path = await findCli(provider, configured);
    if (path && this.desktop[provider]?.enabled && this.desktop[provider]?.executable !== path) {
      this.desktop = { ...this.desktop, [provider]: { ...this.desktop[provider]!, executable: path } };
    }
    const active = this.effectiveConfig(provider);
    const result: CachedStatus = {
      provider, installed: !!path, version: null, auth: 'unknown',
      dispatchConfigured: !!path && !!active && path === normalize(active.executable),
    };
    if (!path) return result;
    const probe = (args: string[], input?: string) =>
      runCliProcess(path, args, homedir(), input, AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(8000)]), 8).catch(() => null);
    if (provider === 'agy') {
      const [version, agy] = await Promise.all([probe(['--version']), agyProbe(path, this.lifetime.signal)]);
      result.version = version?.exitCode === 0 ? version.stdout.text.match(/\b\d+\.\d+\.\d+(?:-[\w.-]+)?\b/)?.[0] ?? null : null;
      result.auth = agy.auth;
      this.detailsMap = {
        ...this.detailsMap,
        agy: {
          authMethod: agy.auth === 'signed-in' ? agy.authMethod ?? 'google-oauth' : null,
          capabilities: { ...this.detailsMap.agy?.capabilities, ...agy.capabilities },
        },
      };
      return result;
    }
    const [version, status, codexExtra] = await Promise.all([
      probe(['--version']),
      probe(statusArgs[provider], provider === 'grok' ? grokInitialize : undefined),
      provider === 'codex' ? codexCapabilitiesProbe(path, this.lifetime.signal).catch(() => null) : Promise.resolve(null),
    ]);
    result.version = version?.exitCode === 0 ? version.stdout.text.match(/\b\d+\.\d+\.\d+(?:-[\w.-]+)?\b/)?.[0] ?? null : null;
    if (status) {
      const parsed = parseProbe(provider, status);
      result.auth = codexExtra?.auth && codexExtra.auth !== 'unknown' ? codexExtra.auth : parsed.auth;
      const authMethod = codexExtra?.authMethod ?? parsed.authMethod;
      const caps = { ...this.detailsMap[provider]?.capabilities, ...parsed.capabilities, ...codexExtra?.capabilities };
      this.detailsMap = {
        ...this.detailsMap,
        [provider]: { authMethod: result.auth === 'signed-in' ? authMethod : null, capabilities: caps },
      };
    } else if (codexExtra) {
      if (codexExtra.auth) result.auth = codexExtra.auth;
      this.detailsMap = {
        ...this.detailsMap,
        codex: {
          authMethod: result.auth === 'signed-in' ? codexExtra.authMethod ?? null : null,
          capabilities: { ...this.detailsMap.codex?.capabilities, ...codexExtra.capabilities },
        },
      };
    }
    return result;
  }

  async login(raw: CliProvider): Promise<'started' | 'already-running' | 'terminal-required' | 'missing'> {
    const provider = externalProvider.parse(raw);
    const path = await findCli(provider, this.effectiveConfig(provider)?.executable);
    if (!path) return 'missing';
    if (this.logins.has(provider)) return 'already-running';
    let command: string;
    let args: string[];
    if (process.platform === 'win32' && process.env.SystemRoot && isAbsolute(process.env.SystemRoot)) {
      command = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const encodedPath = Buffer.from(path, 'utf8').toString('base64');
      const argumentsLiteral = loginArgs[provider].map(arg => "'" + arg + "'").join(',');
      const script = `$ErrorActionPreference = 'Stop'
$exe = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedPath}'))
$child = Start-Process -FilePath $exe -ArgumentList @(${argumentsLiteral}) -WindowStyle Normal -PassThru -Wait
exit $child.ExitCode`;
      args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
    } else if (process.platform === 'linux' && await isExecutableFile('/usr/bin/x-terminal-emulator')) {
      command = '/usr/bin/x-terminal-emulator';
      args = ['-e', path, ...loginArgs[provider]];
    } else {
      return 'terminal-required';
    }
    if (this.logins.has(provider)) return 'already-running';
    this.failures.delete(provider);
    const child = spawn(command, args, {
      cwd: homedir(), detached: process.platform !== 'win32', stdio: 'ignore', windowsHide: true,
    });
    this.logins.set(provider, child);
    child.once('exit', code => {
      void (async () => {
        try {
          await this.scan?.catch(() => {});
          if (!this.closed) await this.commit([await this.detect(provider)]);
        } catch {
          this.failures.add(provider);
        } finally {
          this.logins.delete(provider);
          if (code !== 0) this.failures.add(provider);
        }
      })();
    });
    return new Promise((resolve, reject) => {
      child.once('spawn', () => { child.unref(); resolve('started'); });
      child.once('error', () => {
        this.logins.delete(provider);
        this.failures.add(provider);
        reject(new Error('LOCAL_CLI_LOGIN_START_FAILED'));
      });
    });
  }
}
