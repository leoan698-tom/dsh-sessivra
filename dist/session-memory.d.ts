import type { Context } from '@deepseek-ai/cordis';
import { type MemoryDecisionAnchor, type MemoryEdit, type MemoryEntry, type MemoryEntryEdit, type MemoryKind, type MemoryLibraryEntry, type MemoryProposal, type MemoryProposalDecision, type MemoryProposalView, type MemoryRecord, type MemoryStateChange, type MemoryView } from './session-memory-contract.js';
declare module '@deepseek-ai/dsh-llm' {
    interface MessageSourceMap {
        'sessivra-session-memory': {
            kind: 'sessivra-session-memory';
            form: 'snapshot';
            memory: MemoryRecord;
            display?: 'inline' | 'index';
        };
        'sessivra-session-memory-cleared': {
            kind: 'sessivra-session-memory-cleared';
            form: 'notice';
        };
    }
}
export interface ProposeMemoryInput {
    kind: MemoryKind;
    title?: string;
    text: string;
    scopePaths?: string[];
    suggestedScope?: 'session' | 'project';
    rationale?: string;
    proposedBy: 'agent' | 'task-decision';
    turn?: number;
    decisionAnchor?: MemoryDecisionAnchor;
}
export interface TaskDecisionHookInfo {
    coordinatorId: string;
    scopeId: string;
    questionId: string;
    mergedQuestionIds: string[];
    topic: string;
    context: string;
    answer: string;
    version: number;
    authority: 'coordinator' | 'user';
    taskId?: string;
}
export declare function installSessionMemory(ctx: Context): Promise<{
    projectFor: (id: string) => import("@deepseek-ai/dsh-workspace/types").WorkspaceId | undefined;
    activeFor: (id: string, includeDisabled?: boolean) => MemoryEntry[];
    readForAgent(callerSessionId: string, entryId: string): Promise<MemoryEntry>;
    propose: (callerSessionId: string, input: ProposeMemoryInput) => Promise<{
        status: "created" | "duplicate" | "dismissed_previously";
        proposal: MemoryProposal;
    }>;
    read(id: string, turns: number[]): Promise<MemoryView>;
    save(id: string, input: MemoryEdit): Promise<MemoryRecord>;
    saveEntry: (id: string, input: MemoryEntryEdit, useFirst?: boolean) => Promise<{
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
    change(id: string, input: MemoryStateChange): Promise<MemoryEntry | null>;
    list(): Promise<MemoryLibraryEntry[]>;
    listProposals(): Promise<MemoryProposalView[]>;
    decideProposal(input: MemoryProposalDecision): Promise<{
        proposal: MemoryProposal;
        entry: MemoryEntry | null;
    }>;
    onTaskDecision(info: TaskDecisionHookInfo): Promise<void>;
}>;
