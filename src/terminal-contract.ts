import { z } from 'zod';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import {
  allowRuleMatchSchema,
  shellDialectSchema,
  sshAuthTypeSchema,
  strictHostKeyCheckingSchema,
  terminalControlModeSchema,
  terminalKindSchema,
  terminalSecurityPolicySchema,
  type PendingTerminalApproval,
  type TerminalFileDownloadResult,
  type TerminalFileListResult,
  type TerminalFileReadResult,
  type TerminalMetricsSnapshot,
  type TerminalProfile,
  type TerminalRawOutputSlice,
  type TerminalScreenSnapshot,
  type TerminalSessionSummary,
} from './terminal-schema.js';

const id = z.string().trim().min(1).max(160);

export const terminalListProfilesInput = z.object({
  refreshBuiltins: z.boolean().optional(),
}).strict();

export const terminalSecretsPatchSchema = z.object({
  password: z.string().max(4096).nullable().optional(),
  privateKeyContent: z.string().max(65536).nullable().optional(),
  passphrase: z.string().max(4096).nullable().optional(),
}).strict();
export type TerminalSecretsPatch = z.infer<typeof terminalSecretsPatchSchema>;

export const terminalUpsertProfileInput = z.object({
  id: id.optional(),
  name: z.string().trim().min(1).max(120),
  group: z.string().trim().max(80).default('默认分组'),
  kind: terminalKindSchema,
  shellDialect: shellDialectSchema,
  elevated: z.boolean().default(false),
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
  securityPolicy: terminalSecurityPolicySchema.optional(),
  secrets: terminalSecretsPatchSchema.optional(),
}).strict();
export type TerminalUpsertProfileInput = z.infer<typeof terminalUpsertProfileInput>;

export const terminalDeleteProfileInput = z.object({
  profileId: id,
}).strict();

export const terminalTestDraftSchema = z.object({
  id: id.optional(),
  kind: terminalKindSchema,
  shellDialect: shellDialectSchema,
  elevated: z.boolean().default(false),
  host: z.string().trim().max(255).optional(),
  port: z.number().int().min(1).max(65535).optional(),
  username: z.string().trim().max(120).optional(),
  authType: sshAuthTypeSchema.optional(),
  privateKeyPath: z.string().trim().max(500).optional(),
  jumpHost: z.string().trim().max(255).optional(),
  strictHostKeyChecking: strictHostKeyCheckingSchema.optional(),
  executable: z.string().trim().max(500).optional(),
  wslDistro: z.string().trim().max(120).optional(),
  defaultCwd: z.string().trim().max(500).optional(),
  secrets: terminalSecretsPatchSchema.optional(),
}).strict();
export type TerminalTestDraftInput = z.infer<typeof terminalTestDraftSchema>;

export const terminalTestConnectionInput = z.object({
  profileId: id.optional(),
  draft: terminalTestDraftSchema.optional(),
}).strict();

export const terminalAddAllowRuleInput = z.object({
  profileId: id,
  pattern: z.string().trim().min(1).max(500),
  match: allowRuleMatchSchema.default('prefix'),
  note: z.string().max(240).optional(),
}).strict();

export const terminalRemoveAllowRuleInput = z.object({
  profileId: id,
  ruleId: id,
}).strict();

export const terminalOpenSessionInput = z.object({
  profileId: id.optional(),
  sessionId: z.string().trim().min(1).max(256).optional(),
  cwd: z.string().trim().max(500).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  cols: z.number().int().min(20).max(500).optional(),
  rows: z.number().int().min(4).max(200).optional(),
  reuseExisting: z.boolean().optional(),
}).strict();

export const terminalReadScreenInput = z.object({
  termSessionId: id,
  afterRevision: z.number().int().min(0).optional(),
  maxLines: z.number().int().min(1).max(2000).optional(),
}).strict();

export const terminalReadRawInput = z.object({
  termSessionId: id,
  afterSeq: z.number().int().min(0).optional(),
}).strict();

export const terminalWriteInput = z.object({
  termSessionId: id,
  data: z.string().max(65536),
  afterSeq: z.number().int().min(0).optional(),
}).strict();

export const terminalRunUserCommandInput = z.object({
  termSessionId: id,
  command: z.string().max(32768),
  afterSeq: z.number().int().min(0).optional(),
}).strict();

export const terminalSetControlModeInput = z.object({
  termSessionId: id,
  mode: z.enum(['shared', 'user-locked']),
}).strict();

export const terminalResizeInput = z.object({
  termSessionId: id,
  cols: z.number().int().min(20).max(500),
  rows: z.number().int().min(4).max(200),
}).strict();

export const terminalSessionIdInput = z.object({
  termSessionId: id,
}).strict();

export const terminalDecideApprovalInput = z.object({
  approvalId: id,
  decision: z.enum(['allow-once', 'allow-and-whitelist', 'reject']),
  allowRule: z.object({
    pattern: z.string().trim().min(1).max(500),
    match: z.enum(['prefix', 'exact']).default('prefix'),
    note: z.string().max(240).optional(),
  }).strict().optional(),
}).strict();
export type TerminalDecideApprovalInput = z.infer<typeof terminalDecideApprovalInput>;

export const terminalSampleMetricsInput = z.object({
  termSessionId: id,
}).strict();

export const terminalListFilesInput = z.object({
  termSessionId: id,
  path: z.string().trim().max(1024).optional(),
}).strict();

export const terminalReadFileInput = z.object({
  termSessionId: id,
  path: z.string().trim().min(1).max(1024),
  maxBytes: z.number().int().min(1024).max(1024 * 1024).optional(),
}).strict();

export const terminalWriteFileInput = z.object({
  termSessionId: id,
  path: z.string().trim().min(1).max(1024),
  content: z.string().max(1024 * 1024),
}).strict();

export const terminalUploadFileInput = z.object({
  termSessionId: id,
  dirPath: z.string().trim().min(1).max(1024),
  fileName: z.string().trim().min(1).max(255),
  dataBase64: z.string().max(18_000_000),
}).strict();

export const terminalDownloadFileInput = z.object({
  termSessionId: id,
  path: z.string().trim().min(1).max(1024),
  maxBytes: z.number().int().min(1024).max(20 * 1024 * 1024).optional(),
}).strict();

export const terminalMkdirInput = z.object({
  termSessionId: id,
  dirPath: z.string().trim().min(1).max(1024),
  name: z.string().trim().min(1).max(255),
}).strict();

export const terminalDeletePathInput = z.object({
  termSessionId: id,
  path: z.string().trim().min(1).max(1024),
}).strict();

export interface TerminalConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  remoteInfo?: string;
}

export interface TerminalRemoteApi {
  listProfiles(raw?: unknown): Promise<RemoteResult<{ profiles: TerminalProfile[] }>>;
  upsertProfile(raw: unknown): Promise<RemoteResult<{ profile: TerminalProfile }>>;
  deleteProfile(raw: unknown): Promise<RemoteResult<{ deleted: boolean }>>;
  testConnection(raw: unknown): Promise<RemoteResult<TerminalConnectionTestResult>>;
  addAllowRule(raw: unknown): Promise<RemoteResult<{ profile: TerminalProfile }>>;
  removeAllowRule(raw: unknown): Promise<RemoteResult<{ profile: TerminalProfile }>>;
  listSessions(): Promise<RemoteResult<{ sessions: TerminalSessionSummary[]; approvals: PendingTerminalApproval[]; controlModes: typeof terminalControlModeSchema._output[] }>>;
  openSession(raw: unknown): Promise<RemoteResult<{ session: TerminalSessionSummary }>>;
  readScreen(raw: unknown): Promise<RemoteResult<TerminalScreenSnapshot>>;
  readRawOutput?(raw: unknown): Promise<RemoteResult<TerminalRawOutputSlice>>;
  writeInput(raw: unknown): Promise<RemoteResult<{ ok: boolean; screen?: TerminalScreenSnapshot; raw?: TerminalRawOutputSlice }>>;
  runUserCommand(raw: unknown): Promise<RemoteResult<{ ok: boolean; screen?: TerminalScreenSnapshot; raw?: TerminalRawOutputSlice }>>;
  setControlMode(raw: unknown): Promise<RemoteResult<{ session: TerminalSessionSummary }>>;
  interruptSession(raw: unknown): Promise<RemoteResult<{ session: TerminalSessionSummary }>>;
  resizeSession(raw: unknown): Promise<RemoteResult<{ ok: boolean }>>;
  closeSession(raw: unknown): Promise<RemoteResult<{ closed: boolean }>>;
  decideApproval(raw: unknown): Promise<RemoteResult<{ resolved: boolean; profile?: TerminalProfile }>>;
  sampleMetrics?(raw: unknown): Promise<RemoteResult<TerminalMetricsSnapshot>>;
  listFiles?(raw: unknown): Promise<RemoteResult<TerminalFileListResult>>;
  readFile?(raw: unknown): Promise<RemoteResult<TerminalFileReadResult>>;
  writeFile?(raw: unknown): Promise<RemoteResult<{ path: string; size: number }>>;
  uploadFile?(raw: unknown): Promise<RemoteResult<{ path: string; size: number }>>;
  downloadFile?(raw: unknown): Promise<RemoteResult<TerminalFileDownloadResult>>;
  mkdirPath?(raw: unknown): Promise<RemoteResult<{ path: string }>>;
  deletePath?(raw: unknown): Promise<RemoteResult<{ deleted: boolean }>>;
}
