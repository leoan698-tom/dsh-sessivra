import { z } from 'zod';
export const SKILL_NATIVE_BUDGET_DEFAULT = 20;
export const SKILL_NATIVE_BUDGET_MIN = 4;
export const SKILL_NATIVE_BUDGET_MAX = 64;
export const CAPABILITY_SKILL_MAX_LINES = 100;
export const SKILL_REVIEW_WINDOW_DAYS_DEFAULT = 14;
export const skillProvenance = z.enum(['bundled', 'external', 'self-distilled']);
export const skillFunctionalKind = z.enum(['operational', 'capability']);
export const skillExposureMode = z.enum([
    'always',
    'workspace-matched',
    'tool-gated',
    'user-only',
    'disabled',
]);
export const skillToolTriggerKind = z.enum([
    'file-write',
    'file-read',
    'shell',
    'mcp',
    'tool-name',
]);
export const skillTaskCategory = z.enum([
    'coding',
    'review',
    'research',
    'frontend',
    'general',
]);
export const skillProvenanceLabels = {
    bundled: '内置',
    external: '第三方',
    'self-distilled': '自定义',
};
export const skillKindLabels = {
    operational: '操作规范',
    capability: '质量偏好',
};
export const skillExposureLabels = {
    always: '默认加载',
    'workspace-matched': '按工作区加载',
    'tool-gated': '按需触发',
    'user-only': '仅手动调用',
    disabled: '已停用',
};
export const skillToolKindLabels = {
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
export const skillBudgetPatch = z.object({
    maxModelExposed: z.number().int().min(SKILL_NATIVE_BUDGET_MIN).max(SKILL_NATIVE_BUDGET_MAX),
}).strict();
export const skillActionTrigger = z.object({
    toolKind: skillToolTriggerKind,
    pathGlobs: z.array(z.string().trim().min(1).max(160)).max(16).optional(),
    toolPatterns: z.array(z.string().trim().min(1).max(120)).max(16).optional(),
    commandPattern: z.string().trim().max(200).optional(),
    taskCategories: z.array(skillTaskCategory).max(5).optional(),
}).strict();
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
export const skillActionBindingInput = skillActionBinding;
export const skillActionBindingDelete = z.object({
    id: z.string().trim().min(1).max(120),
}).strict();
export const skillNameInput = z.string().trim().min(1).max(160);
export const skillGovernanceQuery = z.object({
    workspace: z.string().trim().max(400).optional(),
}).strict();
export const divertSkillExceptionInput = z.object({
    sessionId: z.string().trim().min(1).max(256),
    skillName: z.string().trim().min(1).max(160),
    kind: z.enum(['gotcha', 'decision']),
    title: z.string().trim().max(120).optional(),
    text: z.string().trim().min(1).max(2000),
    scopePaths: z.array(z.string().trim().min(1).max(160)).max(16).optional(),
    scope: z.enum(['session', 'project']),
}).strict();
export const skillTaskRubricQuery = z.object({
    cwd: z.string().trim().max(400).optional(),
    taskType: skillTaskCategory.optional(),
    resources: z.array(z.string().trim().max(240)).max(32).optional(),
    prompt: z.string().max(8000).optional(),
}).strict();
export const hubTabId = z.enum(['skills', 'memory', 'cli', 'terminals', 'import', 'bookmarks']);
export const ALL_HUB_TABS = ['skills', 'memory', 'cli', 'terminals', 'import', 'bookmarks'];
export const hubTabLabels = {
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
export const quarantineSkillInput = z.object({
    skillName: skillNameInput,
    selectedDirs: z.array(z.string().trim().min(1).max(500)).max(16).optional(),
    allowGitTrackedMove: z.boolean().optional(),
    workspace: z.string().trim().max(400).optional(),
}).strict();
export const restoreQuarantinedSkillInput = z.object({
    quarantineId: z.string().trim().min(1).max(160),
    overwriteConflict: z.boolean().optional(),
}).strict();
export const compareDuplicateSkillsInput = z.object({
    leftSkill: skillNameInput,
    rightSkill: skillNameInput,
    workspace: z.string().trim().max(400).optional(),
}).strict();
export const syncSkillUpstreamInput = z.union([
    skillNameInput,
    z.object({
        skillName: skillNameInput,
        forceOverwrite: z.boolean().optional(),
    }).strict(),
]);
export const extractSkillRubricInput = z.object({
    skillName: skillNameInput,
    mode: z.enum(['heuristic', 'llm']).optional(),
    sessionId: z.string().trim().max(256).optional(),
}).strict();
export const sessionSkillReceiptsQuery = z.object({
    sessionId: z.string().trim().min(1).max(256),
    turns: z.array(z.number().int().nonnegative()).max(200).optional(),
}).strict();
export const sessionGateExemptionInput = z.object({
    sessionId: z.string().trim().min(1).max(256),
    bindingId: z.string().trim().min(1).max(120),
    exempt: z.boolean(),
}).strict();
export const sessionProposalMuteInput = z.object({
    sessionId: z.string().trim().min(1).max(256),
    muted: z.boolean(),
}).strict();
