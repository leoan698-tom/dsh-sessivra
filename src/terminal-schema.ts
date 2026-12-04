import { z } from 'zod';

export const terminalKindSchema = z.enum(['ssh', 'local-shell', 'wsl', 'local-admin']);
export type TerminalKind = z.infer<typeof terminalKindSchema>;

export const shellDialectSchema = z.enum(['pwsh', 'powershell', 'cmd', 'bash', 'sh', 'zsh']);
export type ShellDialect = z.infer<typeof shellDialectSchema>;

export const securityPolicyLevelSchema = z.enum([
  'unrestricted',
  'guard-destructive',
  'allowlist-only',
  'confirm-all',
]);
export type SecurityPolicyLevel = z.infer<typeof securityPolicyLevelSchema>;

export const allowRuleMatchSchema = z.enum(['prefix', 'exact', 'regex']);
export type AllowRuleMatch = z.infer<typeof allowRuleMatchSchema>;

export const terminalAllowRuleSchema = z.object({
  id: z.string().trim().min(1).max(160),
  pattern: z.string().trim().min(1).max(500),
  match: allowRuleMatchSchema,
  note: z.string().max(240).optional(),
}).strict();
export type TerminalAllowRule = z.infer<typeof terminalAllowRuleSchema>;

export const terminalSecurityPolicySchema = z.object({
  level: securityPolicyLevelSchema.default('guard-destructive'),
  allowlist: z.array(terminalAllowRuleSchema).max(200).default([]),
}).strict();
export type TerminalSecurityPolicy = z.infer<typeof terminalSecurityPolicySchema>;

export const sshAuthTypeSchema = z.enum(['password', 'privateKey', 'agent']);
export type SshAuthType = z.infer<typeof sshAuthTypeSchema>;

export const strictHostKeyCheckingSchema = z.enum(['accept-new', 'yes', 'no']);
export type StrictHostKeyChecking = z.infer<typeof strictHostKeyCheckingSchema>;

export const storedTerminalProfileSchema = z.object({
  id: z.string().trim().min(1).max(160),
  name: z.string().trim().min(1).max(120),
  group: z.string().trim().max(80).default('默认分组'),
  kind: terminalKindSchema,
  shellDialect: shellDialectSchema,
  elevated: z.boolean().default(false),
  builtin: z.boolean().optional(),
  host: z.string().trim().max(255).optional(),
  port: z.number().int().min(1).max(65535).optional(),
  username: z.string().trim().max(120).optional(),
  authType: sshAuthTypeSchema.optional(),
  privateKeyPath: z.string().trim().max(500).optional(),
  jumpHost: z.string().trim().max(255).optional(),
  strictHostKeyChecking: strictHostKeyCheckingSchema.optional(),
  executable: z.string().trim().max(500).optional(),
  args: z.array(z.string().max(500)).max(32).optional(),
  wslDistro: z.string().trim().max(120).optional(),
  defaultCwd: z.string().trim().max(500).optional(),
  env: z.record(z.string().max(120), z.string().max(2000)).optional(),
  securityPolicy: terminalSecurityPolicySchema.default({ level: 'guard-destructive', allowlist: [] }),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
}).strict();
export type StoredTerminalProfile = z.infer<typeof storedTerminalProfileSchema>;

export const terminalSecretFlagsSchema = z.object({
  hasPassword: z.boolean(),
  hasPrivateKeyContent: z.boolean(),
  hasPassphrase: z.boolean(),
}).strict();
export type TerminalSecretFlags = z.infer<typeof terminalSecretFlagsSchema>;

export const terminalProfileSchema = storedTerminalProfileSchema.extend({
  hasPassword: z.boolean(),
  hasPrivateKeyContent: z.boolean(),
  hasPassphrase: z.boolean(),
}).strict();
export type TerminalProfile = z.infer<typeof terminalProfileSchema>;

export const terminalControlModeSchema = z.enum(['shared', 'agent-busy', 'user-locked']);
export type TerminalControlMode = z.infer<typeof terminalControlModeSchema>;

export const terminalSessionStateSchema = z.enum(['connecting', 'running', 'exited', 'error']);
export type TerminalSessionState = z.infer<typeof terminalSessionStateSchema>;

export interface TerminalStyleSpan {
  text: string;
  fg?: string;
  bg?: string;
  bold?: boolean;
  dim?: boolean;
}

export interface TerminalScreenLine {
  lineNumber: number;
  text: string;
  spans: TerminalStyleSpan[];
}

export interface TerminalSessionSummary {
  termSessionId: string;
  profileId: string;
  profileName: string;
  kind: TerminalKind;
  shellDialect: ShellDialect;
  elevated: boolean;
  isPty?: boolean;
  title: string;
  cwd: string;
  state: TerminalSessionState;
  controlMode: TerminalControlMode;
  waitingInput?: boolean;
  waitingInputPrompt?: string;
  activeCommandId?: string;
  activeCommandText?: string;
  activeCommandStartedAt?: number;
  lastExitCode: number | null;
  revision: number;
  totalLines: number;
  cols?: number;
  rows?: number;
  securityPolicy: TerminalSecurityPolicy;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export interface TerminalProcessItem {
  pid: number;
  command: string;
  cpuPercent: number;
  memPercent: number;
  rssBytes?: number;
}

export interface TerminalMetricsSnapshot {
  sampledAt: number;
  cpuPercent: number;
  memUsedBytes: number;
  memTotalBytes: number;
  memPercent: number;
  diskUsedBytes?: number;
  diskTotalBytes?: number;
  diskPercent?: number;
  diskMount?: string;
  rxBytesPerSec: number;
  txBytesPerSec: number;
  topProcesses: TerminalProcessItem[];
}

export interface TerminalFileEntry {
  name: string;
  path: string;
  kind: 'dir' | 'file' | 'symlink';
  size: number;
  mtimeMs: number;
  mode?: string;
}

export interface TerminalFileListResult {
  cwd: string;
  parentPath: string | null;
  sep: '/' | '\\';
  entries: TerminalFileEntry[];
}

export interface TerminalFileReadResult {
  path: string;
  content: string;
  size: number;
}

export interface TerminalFileDownloadResult {
  fileName: string;
  size: number;
  dataBase64: string;
}

export interface TerminalScreenSnapshot {
  session: TerminalSessionSummary;
  revision: number;
  totalLines: number;
  fromLine: number;
  lines: TerminalScreenLine[];
  cursor?: { lineNumber: number; col: number };
}

export interface TerminalRawOutputSlice {
  session: TerminalSessionSummary;
  fromSeq?: number;
  seq: number;
  reset: boolean;
  data: string;
  chunks?: Array<{ seq: number; data: string }>;
}

export interface PendingTerminalApproval {
  id: string;
  termSessionId: string;
  profileId: string;
  profileName: string;
  command: string;
  reason: string;
  suggestedPattern?: string;
  createdAt: number;
}

export const DEPLOY_ALLOWLIST_PRESETS: ReadonlyArray<{ pattern: string; match: AllowRuleMatch; note: string }> = [
  { pattern: 'git status', match: 'prefix', note: 'Git 状态检查' },
  { pattern: 'git pull', match: 'prefix', note: 'Git 拉取更新' },
  { pattern: 'npm run', match: 'prefix', note: 'NPM 构建与脚本' },
  { pattern: 'pnpm', match: 'prefix', note: 'PNPM 命令' },
  { pattern: 'docker compose', match: 'prefix', note: 'Docker Compose 编排' },
  { pattern: 'pm2', match: 'prefix', note: 'PM2 进程管理' },
  { pattern: 'systemctl status', match: 'prefix', note: '服务状态查询' },
];

export const READONLY_ALLOWLIST_PRESETS: ReadonlyArray<{ pattern: string; match: AllowRuleMatch; note: string }> = [
  { pattern: 'ls', match: 'prefix', note: '目录列表' },
  { pattern: 'pwd', match: 'exact', note: '当前路径' },
  { pattern: 'cat', match: 'prefix', note: '读取文件内容' },
  { pattern: 'tail', match: 'prefix', note: '查看日志尾部' },
  { pattern: 'ps', match: 'prefix', note: '进程列表' },
  { pattern: 'df', match: 'prefix', note: '磁盘空间' },
  { pattern: 'free', match: 'prefix', note: '内存占用' },
  { pattern: 'journalctl', match: 'prefix', note: '系统日志查询' },
];

export const SECURITY_POLICY_META: Record<SecurityPolicyLevel, { label: string; description: string }> = {
  'unrestricted': {
    label: '完全放行',
    description: 'AI 可直接执行所有命令，不做弹窗拦截（仅建议本地测试环境）。',
  },
  'guard-destructive': {
    label: '高危拦截 + 白名单',
    description: '默认放行常规命令；命中删库/删根/重启/格式化等高危命令时拦截确认，白名单命中的除外。',
  },
  'allowlist-only': {
    label: '严格白名单',
    description: '仅命中白名单规则的命令自动放行；其余命令均需你点击确认（适合生产服务器）。',
  },
  'confirm-all': {
    label: '每步确认',
    description: 'AI 发出的每一条命令都必须经由你确认后才执行。',
  },
};
