import { z } from 'zod';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { MemoryEntry } from './session-memory-contract.js';
export declare const SKILL_NATIVE_BUDGET_DEFAULT = 20;
export declare const SKILL_NATIVE_BUDGET_MIN = 4;
export declare const SKILL_NATIVE_BUDGET_MAX = 64;
export declare const CAPABILITY_SKILL_MAX_LINES = 100;
export declare const SKILL_REVIEW_WINDOW_DAYS_DEFAULT = 14;
export declare const skillProvenance: z.ZodEnum<{
    external: "external";
    bundled: "bundled";
    "self-distilled": "self-distilled";
}>;
export type SkillProvenance = z.infer<typeof skillProvenance>;
export declare const skillFunctionalKind: z.ZodEnum<{
    operational: "operational";
    capability: "capability";
}>;
export type SkillFunctionalKind = z.infer<typeof skillFunctionalKind>;
export declare const skillExposureMode: z.ZodEnum<{
    disabled: "disabled";
    always: "always";
    "workspace-matched": "workspace-matched";
    "tool-gated": "tool-gated";
    "user-only": "user-only";
}>;
export type SkillExposureMode = z.infer<typeof skillExposureMode>;
export declare const skillToolTriggerKind: z.ZodEnum<{
    "file-write": "file-write";
    "file-read": "file-read";
    shell: "shell";
    mcp: "mcp";
    "tool-name": "tool-name";
}>;
export type SkillToolTriggerKind = z.infer<typeof skillToolTriggerKind>;
export declare const skillTaskCategory: z.ZodEnum<{
    coding: "coding";
    review: "review";
    research: "research";
    frontend: "frontend";
    general: "general";
}>;
export type SkillTaskCategory = z.infer<typeof skillTaskCategory>;
export declare const skillProvenanceLabels: Record<SkillProvenance, string>;
export declare const skillKindLabels: Record<SkillFunctionalKind, string>;
export declare const skillExposureLabels: Record<SkillExposureMode, string>;
export declare const skillToolKindLabels: Record<SkillToolTriggerKind, string>;
export declare const skillPolicyPatch: z.ZodObject<{
    skillName: z.ZodString;
    provenance: z.ZodOptional<z.ZodEnum<{
        external: "external";
        bundled: "bundled";
        "self-distilled": "self-distilled";
    }>>;
    functionalKind: z.ZodOptional<z.ZodEnum<{
        operational: "operational";
        capability: "capability";
    }>>;
    exposure: z.ZodOptional<z.ZodEnum<{
        disabled: "disabled";
        always: "always";
        "workspace-matched": "workspace-matched";
        "tool-gated": "tool-gated";
        "user-only": "user-only";
    }>>;
    boundWorkspaces: z.ZodOptional<z.ZodArray<z.ZodString>>;
    workspaceMarkers: z.ZodOptional<z.ZodArray<z.ZodString>>;
    scopePaths: z.ZodOptional<z.ZodArray<z.ZodString>>;
    upstreamUrl: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    markBaselineSynced: z.ZodOptional<z.ZodBoolean>;
    reviewWindowDays: z.ZodOptional<z.ZodNumber>;
    rubricItems: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strict>;
export type SkillPolicyPatch = z.infer<typeof skillPolicyPatch>;
export declare const skillBudgetPatch: z.ZodObject<{
    maxModelExposed: z.ZodNumber;
}, z.core.$strict>;
export type SkillBudgetPatch = z.infer<typeof skillBudgetPatch>;
export declare const skillActionTrigger: z.ZodObject<{
    toolKind: z.ZodEnum<{
        "file-write": "file-write";
        "file-read": "file-read";
        shell: "shell";
        mcp: "mcp";
        "tool-name": "tool-name";
    }>;
    pathGlobs: z.ZodOptional<z.ZodArray<z.ZodString>>;
    toolPatterns: z.ZodOptional<z.ZodArray<z.ZodString>>;
    commandPattern: z.ZodOptional<z.ZodString>;
    taskCategories: z.ZodOptional<z.ZodArray<z.ZodEnum<{
        coding: "coding";
        review: "review";
        research: "research";
        frontend: "frontend";
        general: "general";
    }>>>;
}, z.core.$strict>;
export type SkillActionTrigger = z.infer<typeof skillActionTrigger>;
export declare const skillActionBinding: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    enabled: z.ZodBoolean;
    enforcement: z.ZodEnum<{
        "pre-deny": "pre-deny";
        "post-inject": "post-inject";
    }>;
    trigger: z.ZodObject<{
        toolKind: z.ZodEnum<{
            "file-write": "file-write";
            "file-read": "file-read";
            shell: "shell";
            mcp: "mcp";
            "tool-name": "tool-name";
        }>;
        pathGlobs: z.ZodOptional<z.ZodArray<z.ZodString>>;
        toolPatterns: z.ZodOptional<z.ZodArray<z.ZodString>>;
        commandPattern: z.ZodOptional<z.ZodString>;
        taskCategories: z.ZodOptional<z.ZodArray<z.ZodEnum<{
            coding: "coding";
            review: "review";
            research: "research";
            frontend: "frontend";
            general: "general";
        }>>>;
    }, z.core.$strict>;
    requiredSkills: z.ZodArray<z.ZodString>;
    satisfiedByCommandSubstring: z.ZodOptional<z.ZodString>;
    injectSummary: z.ZodOptional<z.ZodString>;
    builtin: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export type SkillActionBinding = z.infer<typeof skillActionBinding>;
export declare const skillActionBindingInput: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    enabled: z.ZodBoolean;
    enforcement: z.ZodEnum<{
        "pre-deny": "pre-deny";
        "post-inject": "post-inject";
    }>;
    trigger: z.ZodObject<{
        toolKind: z.ZodEnum<{
            "file-write": "file-write";
            "file-read": "file-read";
            shell: "shell";
            mcp: "mcp";
            "tool-name": "tool-name";
        }>;
        pathGlobs: z.ZodOptional<z.ZodArray<z.ZodString>>;
        toolPatterns: z.ZodOptional<z.ZodArray<z.ZodString>>;
        commandPattern: z.ZodOptional<z.ZodString>;
        taskCategories: z.ZodOptional<z.ZodArray<z.ZodEnum<{
            coding: "coding";
            review: "review";
            research: "research";
            frontend: "frontend";
            general: "general";
        }>>>;
    }, z.core.$strict>;
    requiredSkills: z.ZodArray<z.ZodString>;
    satisfiedByCommandSubstring: z.ZodOptional<z.ZodString>;
    injectSummary: z.ZodOptional<z.ZodString>;
    builtin: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export type SkillActionBindingInput = z.infer<typeof skillActionBindingInput>;
export declare const skillActionBindingDelete: z.ZodObject<{
    id: z.ZodString;
}, z.core.$strict>;
export type SkillActionBindingDelete = z.infer<typeof skillActionBindingDelete>;
export declare const skillNameInput: z.ZodString;
export declare const skillGovernanceQuery: z.ZodObject<{
    workspace: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type SkillGovernanceQuery = z.infer<typeof skillGovernanceQuery>;
export declare const divertSkillExceptionInput: z.ZodObject<{
    sessionId: z.ZodString;
    skillName: z.ZodString;
    kind: z.ZodEnum<{
        decision: "decision";
        gotcha: "gotcha";
    }>;
    title: z.ZodOptional<z.ZodString>;
    text: z.ZodString;
    scopePaths: z.ZodOptional<z.ZodArray<z.ZodString>>;
    scope: z.ZodEnum<{
        session: "session";
        project: "project";
    }>;
}, z.core.$strict>;
export type DivertSkillExceptionInput = z.infer<typeof divertSkillExceptionInput>;
export declare const skillTaskRubricQuery: z.ZodObject<{
    cwd: z.ZodOptional<z.ZodString>;
    taskType: z.ZodOptional<z.ZodEnum<{
        coding: "coding";
        review: "review";
        research: "research";
        frontend: "frontend";
        general: "general";
    }>>;
    resources: z.ZodOptional<z.ZodArray<z.ZodString>>;
    prompt: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type SkillTaskRubricQuery = z.infer<typeof skillTaskRubricQuery>;
export declare const hubTabId: z.ZodEnum<{
    skills: "skills";
    memory: "memory";
    bookmarks: "bookmarks";
    cli: "cli";
    terminals: "terminals";
    import: "import";
}>;
export type HubTabId = z.infer<typeof hubTabId>;
export declare const ALL_HUB_TABS: readonly HubTabId[];
export declare const hubTabLabels: Record<HubTabId, string>;
export declare const hubTabPinInput: z.ZodObject<{
    tab: z.ZodEnum<{
        skills: "skills";
        memory: "memory";
        bookmarks: "bookmarks";
        cli: "cli";
        terminals: "terminals";
        import: "import";
    }>;
    pinned: z.ZodBoolean;
}, z.core.$strict>;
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
export declare const quarantineSkillInput: z.ZodObject<{
    skillName: z.ZodString;
    selectedDirs: z.ZodOptional<z.ZodArray<z.ZodString>>;
    allowGitTrackedMove: z.ZodOptional<z.ZodBoolean>;
    workspace: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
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
export declare const restoreQuarantinedSkillInput: z.ZodObject<{
    quarantineId: z.ZodString;
    overwriteConflict: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export type RestoreQuarantinedSkillInput = z.infer<typeof restoreQuarantinedSkillInput>;
export declare const compareDuplicateSkillsInput: z.ZodObject<{
    leftSkill: z.ZodString;
    rightSkill: z.ZodString;
    workspace: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type CompareDuplicateSkillsInput = z.infer<typeof compareDuplicateSkillsInput>;
export interface SkillDuplicateComparisonView {
    left: SkillCatalogEntryView & {
        body: string;
    };
    right: SkillCatalogEntryView & {
        body: string;
    };
    diffText: string;
}
export interface SuggestedSkillBinding {
    id: string;
    skillName: string;
    reason: string;
    draft: SkillActionBinding;
}
export declare const syncSkillUpstreamInput: z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
    skillName: z.ZodString;
    forceOverwrite: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>]>;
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
export declare const extractSkillRubricInput: z.ZodObject<{
    skillName: z.ZodString;
    mode: z.ZodOptional<z.ZodEnum<{
        llm: "llm";
        heuristic: "heuristic";
    }>>;
    sessionId: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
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
    gateBlocks: {
        bindingId: string;
        bindingName: string;
        missingSkills: string[];
    }[];
    autoExemptedBindings: string[];
    postRubrics: string[];
    catalogChanged?: {
        visibleCount: number;
        budget: number;
    };
    cliViolations: SkillTurnCliViolation[];
    updatedAt: number;
}
export declare const sessionSkillReceiptsQuery: z.ZodObject<{
    sessionId: z.ZodString;
    turns: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
}, z.core.$strict>;
export type SessionSkillReceiptsQuery = z.infer<typeof sessionSkillReceiptsQuery>;
export interface SessionSkillReceiptsView {
    sessionId: string;
    receipts: Record<number, SkillTurnReceipt>;
    exemptBindingIds: string[];
    proposalMuted: boolean;
}
export declare const sessionGateExemptionInput: z.ZodObject<{
    sessionId: z.ZodString;
    bindingId: z.ZodString;
    exempt: z.ZodBoolean;
}, z.core.$strict>;
export type SessionGateExemptionInput = z.infer<typeof sessionGateExemptionInput>;
export declare const sessionProposalMuteInput: z.ZodObject<{
    sessionId: z.ZodString;
    muted: z.ZodBoolean;
}, z.core.$strict>;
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
    deleteSkillBinding(input: SkillActionBindingDelete): Promise<RemoteResult<{
        id: string;
    }>>;
    checkSkillUpstream(skillName: string): Promise<RemoteResult<SkillUpstreamInfo>>;
    previewSkillUpstreamDiff(skillName: string): Promise<RemoteResult<SkillUpstreamDiffView>>;
    syncSkillUpstream(input: SyncSkillUpstreamInput): Promise<RemoteResult<SkillCatalogEntryView>>;
    quarantineSkill(input: QuarantineSkillInput): Promise<RemoteResult<QuarantineSkillResult>>;
    restoreQuarantinedSkill(input: RestoreQuarantinedSkillInput): Promise<RemoteResult<{
        restoredDirs: string[];
    }>>;
    compareDuplicateSkills(input: CompareDuplicateSkillsInput): Promise<RemoteResult<SkillDuplicateComparisonView>>;
    extractSkillRubric(input: ExtractSkillRubricInput): Promise<RemoteResult<SkillRubricDraftView>>;
    divertSkillException(input: DivertSkillExceptionInput): Promise<RemoteResult<MemoryEntry>>;
    skillRubricsForTask(query?: SkillTaskRubricQuery): Promise<RemoteResult<SkillTaskRubricsView>>;
    sessionSkillReceipts(query: SessionSkillReceiptsQuery): Promise<RemoteResult<SessionSkillReceiptsView>>;
    setSessionGateExemption(input: SessionGateExemptionInput): Promise<RemoteResult<SessionSkillReceiptsView>>;
    setSessionProposalMute(input: SessionProposalMuteInput): Promise<RemoteResult<SessionSkillReceiptsView>>;
}
