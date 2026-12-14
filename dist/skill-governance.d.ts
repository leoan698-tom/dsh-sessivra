import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { type LocalCli } from './local-cli.js';
import type { installSessionMemory } from './session-memory.js';
import { type CompareDuplicateSkillsInput, type DivertSkillExceptionInput, type ExtractSkillRubricInput, type HubLayoutView, type HubTabPinInput, type QuarantineSkillInput, type QuarantineSkillResult, type RestoreQuarantinedSkillInput, type SessionGateExemptionInput, type SessionProposalMuteInput, type SessionSkillReceiptsQuery, type SessionSkillReceiptsView, type SkillActionBinding, type SkillActionBindingDelete, type SkillActionBindingInput, type SkillBudgetPatch, type SkillCatalogEntryView, type SkillDuplicateComparisonView, type SkillGovernanceQuery, type SkillGovernanceView, type SkillPolicyPatch, type SkillProvenance, type SkillRubricDraftView, type SkillTaskCategory, type SkillTaskRubricQuery, type SkillTaskRubricsView, type SkillUpstreamDiffView, type SkillUpstreamInfo, type SyncSkillUpstreamInput, type TaskSkillVerificationView } from './skill-governance-contract.js';
declare module '@deepseek-ai/dsh-llm' {
    interface MessageSourceMap {
        'sessivra-skill-rubric': {
            kind: 'sessivra-skill-rubric';
            form: 'instructions';
            bindingId: string;
        };
    }
}
export interface SkillRootSpec {
    dir: string;
    provenanceHint?: SkillProvenance;
    isProjectLocal?: boolean;
}
export interface InstallSkillGovernanceDeps {
    localCli: LocalCli;
    sessionMemory: Awaited<ReturnType<typeof installSessionMemory>>;
    isForeign?: (agent: Agent) => boolean;
    rejectedSessions?: () => ReadonlySet<string>;
    skillRoots?: readonly SkillRootSpec[];
    quarantineDir?: string;
    isExternalCliSession?: (sessionId: string) => boolean;
    allowLoopbackUpstreamForTest?: boolean;
}
export declare function normalizeUpstreamUrl(rawUrl: string, allowLoopbackForTest?: boolean): string;
export declare function installSkillGovernance(ctx: Context, deps: InstallSkillGovernanceDeps): Promise<{
    hubLayoutView: () => Promise<HubLayoutView>;
    setHubTabPinned: (rawInput: HubTabPinInput) => Promise<HubLayoutView>;
    view: (rawQuery?: SkillGovernanceQuery) => Promise<SkillGovernanceView>;
    savePolicy: (rawInput: SkillPolicyPatch) => Promise<SkillCatalogEntryView>;
    setBudget: (rawInput: SkillBudgetPatch) => Promise<{
        maxModelExposed: number;
        totalDiscovered: number;
        modelVisibleCount: number;
        overBudget: boolean;
    }>;
    saveBinding: (rawInput: SkillActionBindingInput) => Promise<SkillActionBinding>;
    deleteBinding: (rawInput: SkillActionBindingDelete) => Promise<{
        id: string;
    }>;
    checkUpstream: (rawName: string, signal?: AbortSignal) => Promise<SkillUpstreamInfo>;
    previewUpstreamDiff: (rawName: string, signal?: AbortSignal) => Promise<SkillUpstreamDiffView>;
    syncUpstream: (rawInput: SyncSkillUpstreamInput, signal?: AbortSignal) => Promise<SkillCatalogEntryView>;
    quarantineSkill: (rawInput: QuarantineSkillInput) => Promise<QuarantineSkillResult>;
    restoreQuarantinedSkill: (rawInput: RestoreQuarantinedSkillInput) => Promise<{
        restoredDirs: string[];
    }>;
    compareDuplicateSkills: (rawInput: CompareDuplicateSkillsInput) => Promise<SkillDuplicateComparisonView>;
    extractRubric: (rawInput: ExtractSkillRubricInput) => Promise<SkillRubricDraftView>;
    divertException: (rawInput: DivertSkillExceptionInput) => Promise<{
        id: string;
        revision: number;
        text: string;
        updatedAt: number;
        enabled: boolean;
        source: "reply" | "legacy" | "library" | "proposal";
        scope?: {
            kind: "session";
            sessionId: string;
        } | {
            kind: "project";
            workspaceId: string;
        } | undefined;
        origin?: {
            seq: number;
            messageId: string;
            turn: number;
        } | undefined;
        kind?: "decision" | "fact" | "gotcha" | "preference" | undefined;
        title?: string | undefined;
        scopePaths?: string[] | undefined;
        decisionAnchor?: {
            scopeId: string;
            questionId: string;
            topic: string;
            version: number;
            taskId?: string | undefined;
        } | undefined;
        stale?: {
            reason: string;
            at: number;
            supersededByVersion?: number | undefined;
        } | undefined;
    }>;
    rubricsForTask: (rawQuery?: SkillTaskRubricQuery) => Promise<SkillTaskRubricsView>;
    sessionSkillReceipts: (rawQuery: SessionSkillReceiptsQuery) => Promise<SessionSkillReceiptsView>;
    setSessionGateExemption: (rawInput: SessionGateExemptionInput) => Promise<SessionSkillReceiptsView>;
    setSessionProposalMute: (rawInput: SessionProposalMuteInput) => Promise<SessionSkillReceiptsView>;
    auditCliTurn: (input: {
        sessionId: string;
        provider?: string;
        turn: number;
        cwd?: string;
        changedFiles: readonly string[];
        outputText?: string;
    }) => Promise<void>;
    onDirectUserTurn: (sessionId: string, userText: string, turn: number) => Promise<{
        status: "created" | "duplicate" | "dismissed_previously";
        proposal: import("./session-memory-contract.js").MemoryProposal;
    } | null>;
    bindTaskContract: (input: {
        taskId: string;
        assigneeId: string;
        cwd?: string;
        title: string;
        goal: string;
        resources?: readonly string[];
        taskType?: SkillTaskCategory;
    }) => Promise<{
        taskId: string;
        assigneeId: string;
        category: "coding" | "review" | "research" | "frontend" | "general";
        requiredSkills: string[];
        rubricItems: string[];
        updatedAt: number;
        cwd?: string | undefined;
    } | null>;
    verifyTaskContract: (task: {
        id: string;
        assignee: {
            id: string;
            cwd: string;
        };
        title: string;
        goal: string;
        resources: readonly string[];
    }) => Promise<TaskSkillVerificationView | undefined>;
    buildCliContract: (input: {
        cwd?: string;
        prompt: string;
        changedFiles?: readonly string[];
        taskType?: SkillTaskCategory;
    }) => Promise<{
        block: string;
        signature: string;
    }>;
    contractToolPayload: (input: {
        cwd?: string;
        path?: string;
        taskType?: SkillTaskCategory;
        prompt?: string;
    }) => Promise<{
        cwd: string | null;
        category: "coding" | "review" | "research" | "frontend" | "general";
        requiredSkills: {
            description: string;
            path?: string | undefined;
            name: string;
        }[];
        matchedBindings: {
            injectSummary?: string | undefined;
            satisfiedByCommandSubstring?: string | undefined;
            id: string;
            name: string;
            enforcement: "pre-deny" | "post-inject";
            requiredSkills: string[];
        }[];
        acceptanceItems: string[];
    }>;
    isCommandAllowed: (name: string) => boolean;
    close(): Promise<void>;
}>;
