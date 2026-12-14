import { z } from 'zod';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { MemoryEntry } from './session-memory-contract.js';

export const SKILL_NATIVE_BUDGET_DEFAULT = 20;
export const SKILL_NATIVE_BUDGET_MIN = 4;
export const SKILL_NATIVE_BUDGET_MAX = 64;
export const CAPABILITY_SKILL_MAX_LINES = 100;
export const SKILL_REVIEW_WINDOW_DAYS_DEFAULT = 14;

export const skillProvenance = z.enum(['bundled', 'external', 'self-distilled']);
export type SkillProvenance = z.infer<typeof skillProvenance>;

export const skillFunctionalKind = z.enum(['operational', 'capability']);
export type SkillFunctionalKind = z.infer<typeof skillFunctionalKind>;

export const skillExposureMode = z.enum([
  'always',
  'workspace-matched',
  'tool-gated',
  'user-only',
  'disabled',
]);
export type SkillExposureMode = z.infer<typeof skillExposureMode>;

export const skillToolTriggerKind = z.enum([
  'file-write',
  'file-read',
  'shell',
  'mcp',
  'tool-name',
]);
export type SkillToolTriggerKind = z.infer<typeof skillToolTriggerKind>;

export const skillTaskCategory = z.enum([
  'coding',
  'review',
  'research',
  'frontend',
  'general',
]);
export type SkillTaskCategory = z.infer<typeof skillTaskCategory>;

export const skillProvenanceLabels: Record<SkillProvenance, string> = {
  bundled: '内置',
  external: '第三方',
  'self-distilled': '自定义',
};

export const skillKindLabels: Record<SkillFunctionalKind, string> = {
  operational: '操作规范',
  capability: '质量偏好',
};

export const skillExposureLabels: Record<SkillExposureMode, string> = {
  always: '默认加载',
  'workspace-matched': '按工作区加载',
  'tool-gated': '按需触发',
  'user-only': '仅手动调用',
  disabled: '已停用',
};

export const skillToolKindLabels: Record<SkillToolTriggerKind, string> = {
  'file-write': '修改文件',
  'file-read': '读取文件',
  shell: '执行命令',
  mcp: '调用 MCP',
  'tool-name': '调用指定工具',
};

export const skillPolicyPatch = z.object({
  skillName: z.string().trim().min(1).max(160),
  provenance: skillProvenance.optional(),
  functionalKind: skillFunctionalKind.optional(),
  exposure: skillExposureMode.optional(),
  boundWorkspaces: z.array(z.string().trim().min(1).max(320)).max(16).optional(),
  workspaceMarkers: z.array(z.string().trim().min(1).max(120)).max(16).optional(),
  scopePaths: z.array(z.string().trim().min(1).max(160)).max(16).optional(),
  upstreamUrl: z.string().trim().max(600).nullable().optional(),
  markBaselineSynced: z.boolean().optional(),
  reviewWindowDays: z.number().int().min(1).max(365).optional(),
  rubricItems: z.array(z.string().trim().min(1).max(240)).max(10).optional(),
}).strict();
export type SkillPolicyPatch = z.infer<typeof skillPolicyPatch>;

export const skillBudgetPatch = z.object({
  maxModelExposed: z.number().int().min(SKILL_NATIVE_BUDGET_MIN).max(SKILL_NATIVE_BUDGET_MAX),
}).strict();
export type SkillBudgetPatch = z.infer<typeof skillBudgetPatch>;

export const skillActionTrigger = z.object({
  toolKind: skillToolTriggerKind,
  pathGlobs: z.array(z.string().trim().min(1).max(160)).max(16).optional(),
  toolPatterns: z.array(z.string().trim().min(1).max(120)).max(16).optional(),
  commandPattern: z.string().trim().max(200).optional(),
  taskCategories: z.array(skillTaskCategory).max(5).optional(),
}).strict();
export type SkillActionTrigger = z.infer<typeof skillActionTrigger>;

export const skillActionBinding = z.object({
  id: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  enabled: z.boolean(),
  enforcement: z.enum(['pre-deny', 'post-inject']),
  trigger: skillActionTrigger,
  requiredSkills: z.array(z.string().trim().min(1).max(160)).max(8),
  satisfiedByCommandSubstring: z.string().trim().max(200).optional(),
  injectSummary: z.string().trim().max(1200).optional(),
  builtin: z.boolean().optional(),
}).strict();
export type SkillActionBinding = z.infer<typeof skillActionBinding>;

export const skillActionBindingInput = skillActionBinding;
export type SkillActionBindingInput = z.infer<typeof skillActionBindingInput>;

export const skillActionBindingDelete = z.object({
  id: z.string().trim().min(1).max(120),
}).strict();
export type SkillActionBindingDelete = z.infer<typeof skillActionBindingDelete>;

export const skillNameInput = z.string().trim().min(1).max(160);

export const skillGovernanceQuery = z.object({
  workspace: z.string().trim().max(400).optional(),
}).strict();
export type SkillGovernanceQuery = z.infer<typeof skillGovernanceQuery>;

export const divertSkillExceptionInput = z.object({
  sessionId: z.string().trim().min(1).max(256),
  skillName: z.string().trim().min(1).max(160),
  kind: z.enum(['gotcha', 'decision']),
  title: z.string().trim().max(120).optional(),
  text: z.string().trim().min(1).max(2000),
  scopePaths: z.array(z.string().trim().min(1).max(160)).max(16).optional(),
  scope: z.enum(['session', 'project']),
}).strict();
export type DivertSkillExceptionInput = z.infer<typeof divertSkillExceptionInput>;

export const skillTaskRubricQuery = z.object({
  cwd: z.string().trim().max(400).optional(),
  taskType: skillTaskCategory.optional(),
  resources: z.array(z.string().trim().max(240)).max(32).optional(),
  prompt: z.string().max(8000).optional(),
}).strict();
export type SkillTaskRubricQuery = z.infer<typeof skillTaskRubricQuery>;

export const hubTabId = z.enum(['skills', 'memory', 'cli', 'terminals', 'import', 'bookmarks']);
export type HubTabId = z.infer<typeof hubTabId>;
export const ALL_HUB_TABS: readonly HubTabId[] = ['skills', 'memory', 'cli', 'terminals', 'import', 'bookmarks'];
export const hubTabLabels: Record<HubTabId, string> = {
  skills: '技能',
  memory: '记忆库',
  cli: '本机 CLI',
  terminals: '终端管理',
  import: '导入会话',
  bookmarks: '收藏',
};
export const hubTabPinInput = z.object({
  tab: hubTabId,
  pinned: z.boolean(),
}).strict();
export type HubTabPinInput = z.infer<typeof hubTabPinInput>;

export interface HubLayoutView {
  pinnedTabs: HubTabId[];
}

export interface SkillFileLocation {
  path: string;
  dir: string;
  source: string;
  isProjectLocal: boolean;
  gitTracked: boolean;
  hasCompanionFiles: boolean;
  isGitRepo: boolean;
}

export const quarantineSkillInput = z.object({
  skillName: skillNameInput,
  selectedDirs: z.array(z.string().trim().min(1).max(500)).max(16).optional(),
  allowGitTrackedMove: z.boolean().optional(),
  workspace: z.string().trim().max(400).optional(),
}).strict();
export type QuarantineSkillInput = z.infer<typeof quarantineSkillInput>;

export interface QuarantinedSkillItem {
  dirName: string;
  originalDir: string;
  originalSkillMd: string;
  source: string;
  isProjectLocal: boolean;
  gitTracked: boolean;
}

export interface QuarantinedSkillEntry {
  id: string;
  skillName: string;
  description: string;
  quarantinedAt: number;
  items: QuarantinedSkillItem[];
}

export interface QuarantineSkillResult {
  entry?: QuarantinedSkillEntry;
  runtimeDisabledOnly: boolean;
  skippedGitTrackedDirs: string[];
}

export const restoreQuarantinedSkillInput = z.object({
  quarantineId: z.string().trim().min(1).max(160),
  overwriteConflict: z.boolean().optional(),
}).strict();
export type RestoreQuarantinedSkillInput = z.infer<typeof restoreQuarantinedSkillInput>;

export const compareDuplicateSkillsInput = z.object({
  leftSkill: skillNameInput,
  rightSkill: skillNameInput,
  workspace: z.string().trim().max(400).optional(),
}).strict();
export type CompareDuplicateSkillsInput = z.infer<typeof compareDuplicateSkillsInput>;

export interface SkillDuplicateComparisonView {
  left: SkillCatalogEntryView & { body: string };
  right: SkillCatalogEntryView & { body: string };
  diffText: string;
}

export interface SuggestedSkillBinding {
  id: string;
  skillName: string;
  reason: string;
  draft: SkillActionBinding;
}

export const syncSkillUpstreamInput = z.union([
  skillNameInput,
  z.object({
    skillName: skillNameInput,
    forceOverwrite: z.boolean().optional(),
  }).strict(),
]);
export type SyncSkillUpstreamInput = z.infer<typeof syncSkillUpstreamInput>;

export interface SkillUpstreamDiffView {
  skillName: string;
  mode: 'git-dir' | 'single-file';
  url: string;
  status: 'up-to-date' | 'update-available' | 'diverged';
  hasCompanionFiles: boolean;
  companionWarning?: string;
  localModified: boolean;
  changedFiles?: string[];
  diffText: string;
}

export const extractSkillRubricInput = z.object({
  skillName: skillNameInput,
  mode: z.enum(['heuristic', 'llm']).optional(),
  sessionId: z.string().trim().max(256).optional(),
}).strict();
export type ExtractSkillRubricInput = z.infer<typeof extractSkillRubricInput>;

export interface SkillRubricDraftView {
  skillName: string;
  items: string[];
  source: 'heuristic' | 'llm';
}

export interface SkillTurnCliViolation {
  bindingId: string;
  bindingName: string;
  requiredSkills: string[];
  matchedFiles: string[];
}

export interface SkillTurnReceipt {
  turn: number;
  loadedSkills: string[];
  gateBlocks: { bindingId: string; bindingName: string; missingSkills: string[] }[];
  autoExemptedBindings: string[];
  postRubrics: string[];
  catalogChanged?: { visibleCount: number; budget: number };
  cliViolations: SkillTurnCliViolation[];
  updatedAt: number;
}

export const sessionSkillReceiptsQuery = z.object({
  sessionId: z.string().trim().min(1).max(256),
  turns: z.array(z.number().int().nonnegative()).max(200).optional(),
}).strict();
export type SessionSkillReceiptsQuery = z.infer<typeof sessionSkillReceiptsQuery>;

export interface SessionSkillReceiptsView {
  sessionId: string;
  receipts: Record<number, SkillTurnReceipt>;
  exemptBindingIds: string[];
  proposalMuted: boolean;
}

export const sessionGateExemptionInput = z.object({
  sessionId: z.string().trim().min(1).max(256),
  bindingId: z.string().trim().min(1).max(120),
  exempt: z.boolean(),
}).strict();
export type SessionGateExemptionInput = z.infer<typeof sessionGateExemptionInput>;

export const sessionProposalMuteInput = z.object({
  sessionId: z.string().trim().min(1).max(256),
  muted: z.boolean(),
}).strict();
export type SessionProposalMuteInput = z.infer<typeof sessionProposalMuteInput>;

export type TaskSkillCheckStatus = 'verified' | 'missing-native' | 'external-unobserved';

export interface TaskSkillVerificationItem {
  skillName: string;
  status: TaskSkillCheckStatus;
  detail: string;
}

export interface TaskSkillVerificationView {
  category: SkillTaskCategory;
  items: TaskSkillVerificationItem[];
  rubricItems: string[];
}

export interface SkillUpstreamInfo {
  url: string;
  status: 'unknown' | 'up-to-date' | 'update-available' | 'diverged' | 'error';
  checkedAt?: number;
  remoteDigest?: string;
  baselineDigest?: string;
  localModified?: boolean;
  error?: string;
}

export interface SkillMetricsView {
  catalogExposures: number;
  explicitInvocations: number;
  modelLoads: number;
  gateBlocks: number;
  postInjections: number;
  reworkAfterLoad: number;
  lastUsedAt?: number;
}

export interface SkillCatalogEntryView {
  name: string;
  description: string;
  sources: string[];
  cliProviders: string[];
  path?: string;
  locations?: SkillFileLocation[];
  provenance: SkillProvenance;
  functionalKind: SkillFunctionalKind;
  exposure: SkillExposureMode;
  effectiveModelVisible: boolean;
  effectiveReason: string;
  workspaceMatches: boolean;
  workspaceLockedByDefault?: boolean;
  boundWorkspaces: string[];
  workspaceMarkers: string[];
  scopePaths: string[];
  lineCount: number;
  overCapabilityBudget: boolean;
  rubricItems: string[];
  reviewWindowDays: number;
  reviewDue: boolean;
  createdAt?: number;
  contentDigest?: string;
  upstreamKind?: 'git-dir' | 'single-file';
  upstream?: SkillUpstreamInfo;
  metrics: SkillMetricsView;
  similarSkills: string[];
}

export interface SkillDuplicateGroup {
  key: string;
  skills: string[];
  reason: string;
}

export interface SkillRecommendation {
  id: string;
  kind: 'duplicate' | 'zombie' | 'capability-bloat' | 'high-rework' | 'cross-project' | 'budget-overflow' | 'upstream-update';
  severity: 'warn' | 'info';
  skillName: string;
  title: string;
  detail: string;
  suggestedAction?: {
    label: string;
    exposure?: SkillExposureMode;
    bindCurrentWorkspace?: boolean;
  };
}

export interface SkillGovernanceView {
  workspace: string | null;
  budget: {
    maxModelExposed: number;
    totalDiscovered: number;
    modelVisibleCount: number;
    overBudget: boolean;
  };
  skills: SkillCatalogEntryView[];
  bindings: SkillActionBinding[];
  suggestedBindings: SuggestedSkillBinding[];
  quarantined: QuarantinedSkillEntry[];
  duplicateGroups: SkillDuplicateGroup[];
  recommendations: SkillRecommendation[];
  auditSummary: {
    scannedSessions: number;
    totalGateBlocks: number;
    totalPostInjections: number;
    zombieCount: number;
    duplicateGroupCount: number;
    overCapabilityBudgetCount: number;
  };
}

export interface SkillTaskRubricsView {
  cwd: string | null;
  category: SkillTaskCategory;
  requiredSkills: string[];
  acceptanceItems: string[];
  matchedBindings: string[];
}

export interface SkillGovernanceApi {
  hubLayoutView(): Promise<RemoteResult<HubLayoutView>>;
  setHubTabPinned(input: HubTabPinInput): Promise<RemoteResult<HubLayoutView>>;
  skillGovernanceView(query?: SkillGovernanceQuery): Promise<RemoteResult<SkillGovernanceView>>;
  saveSkillPolicy(input: SkillPolicyPatch): Promise<RemoteResult<SkillCatalogEntryView>>;
  setSkillBudget(input: SkillBudgetPatch): Promise<RemoteResult<SkillGovernanceView['budget']>>;
  saveSkillBinding(input: SkillActionBindingInput): Promise<RemoteResult<SkillActionBinding>>;
  deleteSkillBinding(input: SkillActionBindingDelete): Promise<RemoteResult<{ id: string }>>;
  checkSkillUpstream(skillName: string): Promise<RemoteResult<SkillUpstreamInfo>>;
  previewSkillUpstreamDiff(skillName: string): Promise<RemoteResult<SkillUpstreamDiffView>>;
  syncSkillUpstream(input: SyncSkillUpstreamInput): Promise<RemoteResult<SkillCatalogEntryView>>;
  quarantineSkill(input: QuarantineSkillInput): Promise<RemoteResult<QuarantineSkillResult>>;
  restoreQuarantinedSkill(input: RestoreQuarantinedSkillInput): Promise<RemoteResult<{ restoredDirs: string[] }>>;
  compareDuplicateSkills(input: CompareDuplicateSkillsInput): Promise<RemoteResult<SkillDuplicateComparisonView>>;
  extractSkillRubric(input: ExtractSkillRubricInput): Promise<RemoteResult<SkillRubricDraftView>>;
  divertSkillException(input: DivertSkillExceptionInput): Promise<RemoteResult<MemoryEntry>>;
  skillRubricsForTask(query?: SkillTaskRubricQuery): Promise<RemoteResult<SkillTaskRubricsView>>;
  sessionSkillReceipts(query: SessionSkillReceiptsQuery): Promise<RemoteResult<SessionSkillReceiptsView>>;
  setSessionGateExemption(input: SessionGateExemptionInput): Promise<RemoteResult<SessionSkillReceiptsView>>;
  setSessionProposalMute(input: SessionProposalMuteInput): Promise<RemoteResult<SessionSkillReceiptsView>>;
}
