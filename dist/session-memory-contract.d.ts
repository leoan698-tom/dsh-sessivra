import { z } from 'zod';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
export declare const memorySessionId: z.ZodString;
export declare const memoryTurns: z.ZodArray<z.ZodNumber>;
export declare const memoryMaxLength = 2000;
export declare const MEMORY_ACTIVE_LIMIT = 128;
export declare const MEMORY_INLINE_ENTRY_MAX_CHARS = 280;
export declare const MEMORY_INLINE_BUDGET_CHARS = 2400;
export declare const MEMORY_INLINE_MAX_COUNT = 12;
export declare const memoryText: z.ZodString;
export declare const memoryKind: z.ZodEnum<{
    decision: "decision";
    fact: "fact";
    gotcha: "gotcha";
    preference: "preference";
}>;
export type MemoryKind = z.infer<typeof memoryKind>;
export declare const memoryKindLabels: Record<MemoryKind, string>;
export declare const memoryScopePaths: z.ZodArray<z.ZodString>;
export declare const memoryDecisionAnchor: z.ZodObject<{
    scopeId: z.ZodString;
    questionId: z.ZodString;
    topic: z.ZodString;
    version: z.ZodNumber;
    taskId: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type MemoryDecisionAnchor = z.infer<typeof memoryDecisionAnchor>;
export declare const memoryStaleInfo: z.ZodObject<{
    reason: z.ZodString;
    at: z.ZodNumber;
    supersededByVersion: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export type MemoryStaleInfo = z.infer<typeof memoryStaleInfo>;
export declare const memoryEdit: z.ZodObject<{
    revision: z.ZodNumber;
    text: z.ZodString;
}, z.core.$strict>;
export declare const memoryRecord: z.ZodObject<{
    id: z.ZodString;
    revision: z.ZodNumber;
    text: z.ZodString;
    updatedAt: z.ZodNumber;
}, z.core.$strict>;
export type MemoryRecord = z.infer<typeof memoryRecord>;
export type MemoryEdit = z.infer<typeof memoryEdit>;
export declare const memoryScope: z.ZodDiscriminatedUnion<[z.ZodObject<{
    kind: z.ZodLiteral<"session">;
    sessionId: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"project">;
    workspaceId: z.ZodString;
}, z.core.$strict>], "kind">;
export type MemoryScope = z.infer<typeof memoryScope>;
export declare const memoryEntryEdit: z.ZodObject<{
    revision: z.ZodNumber;
    text: z.ZodString;
    id: z.ZodOptional<z.ZodString>;
    turn: z.ZodOptional<z.ZodNumber>;
    scope: z.ZodOptional<z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"session">;
        sessionId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"project">;
        workspaceId: z.ZodString;
    }, z.core.$strict>], "kind">>;
    kind: z.ZodOptional<z.ZodEnum<{
        decision: "decision";
        fact: "fact";
        gotcha: "gotcha";
        preference: "preference";
    }>>;
    title: z.ZodOptional<z.ZodString>;
    scopePaths: z.ZodOptional<z.ZodArray<z.ZodString>>;
    clearStale: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const memoryStateChange: z.ZodObject<{
    id: z.ZodString;
    revision: z.ZodNumber;
    action: z.ZodEnum<{
        disable: "disable";
        restore: "restore";
        delete: "delete";
        mark_fresh: "mark_fresh";
    }>;
}, z.core.$strict>;
export declare const memoryEntry: z.ZodObject<{
    id: z.ZodString;
    revision: z.ZodNumber;
    text: z.ZodString;
    updatedAt: z.ZodNumber;
    enabled: z.ZodBoolean;
    source: z.ZodEnum<{
        reply: "reply";
        legacy: "legacy";
        library: "library";
        proposal: "proposal";
    }>;
    scope: z.ZodOptional<z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"session">;
        sessionId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"project">;
        workspaceId: z.ZodString;
    }, z.core.$strict>], "kind">>;
    origin: z.ZodOptional<z.ZodObject<{
        seq: z.ZodNumber;
        messageId: z.ZodString;
        turn: z.ZodNumber;
    }, z.core.$strip>>;
    kind: z.ZodOptional<z.ZodEnum<{
        decision: "decision";
        fact: "fact";
        gotcha: "gotcha";
        preference: "preference";
    }>>;
    title: z.ZodOptional<z.ZodString>;
    scopePaths: z.ZodOptional<z.ZodArray<z.ZodString>>;
    decisionAnchor: z.ZodOptional<z.ZodObject<{
        scopeId: z.ZodString;
        questionId: z.ZodString;
        topic: z.ZodString;
        version: z.ZodNumber;
        taskId: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    stale: z.ZodOptional<z.ZodObject<{
        reason: z.ZodString;
        at: z.ZodNumber;
        supersededByVersion: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type MemoryEntry = z.infer<typeof memoryEntry>;
export type MemoryEntryEdit = z.infer<typeof memoryEntryEdit>;
export type MemoryStateChange = z.infer<typeof memoryStateChange>;
export declare const memoryProposal: z.ZodObject<{
    id: z.ZodString;
    sessionId: z.ZodString;
    workspaceId: z.ZodOptional<z.ZodString>;
    suggestedScope: z.ZodEnum<{
        session: "session";
        project: "project";
    }>;
    kind: z.ZodEnum<{
        decision: "decision";
        fact: "fact";
        gotcha: "gotcha";
        preference: "preference";
    }>;
    title: z.ZodString;
    text: z.ZodString;
    scopePaths: z.ZodOptional<z.ZodArray<z.ZodString>>;
    rationale: z.ZodOptional<z.ZodString>;
    proposedBy: z.ZodEnum<{
        agent: "agent";
        "task-decision": "task-decision";
    }>;
    turn: z.ZodOptional<z.ZodNumber>;
    decisionAnchor: z.ZodOptional<z.ZodObject<{
        scopeId: z.ZodString;
        questionId: z.ZodString;
        topic: z.ZodString;
        version: z.ZodNumber;
        taskId: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    fingerprint: z.ZodString;
    status: z.ZodEnum<{
        pending: "pending";
        accepted: "accepted";
        dismissed: "dismissed";
    }>;
    createdAt: z.ZodNumber;
    decidedAt: z.ZodOptional<z.ZodNumber>;
    acceptedEntryId: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type MemoryProposal = z.infer<typeof memoryProposal>;
export declare const memoryProposalDecision: z.ZodObject<{
    proposalId: z.ZodString;
    action: z.ZodEnum<{
        accept: "accept";
        dismiss: "dismiss";
    }>;
    scope: z.ZodOptional<z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"session">;
        sessionId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"project">;
        workspaceId: z.ZodString;
    }, z.core.$strict>], "kind">>;
    kind: z.ZodOptional<z.ZodEnum<{
        decision: "decision";
        fact: "fact";
        gotcha: "gotcha";
        preference: "preference";
    }>>;
    title: z.ZodOptional<z.ZodString>;
    text: z.ZodOptional<z.ZodString>;
    scopePaths: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strict>;
export type MemoryProposalDecision = z.infer<typeof memoryProposalDecision>;
export interface MemoryProposalView extends MemoryProposal {
    sessionTitle: string;
    project: {
        id: string;
        label: string;
    } | null;
    shareProject: {
        id: string;
        label: string;
    } | null;
}
export interface MemoryLibraryEntry extends MemoryEntry {
    sessionId: string;
    sessionTitle: string;
    project: {
        id: string;
        label: string;
    } | null;
    shareProject: {
        id: string;
        label: string;
    } | null;
    scopeSessionTitle: string | null;
    lastUsedAt: number | null;
}
export interface MemoryView {
    current: MemoryRecord | null;
    turns: Record<number, MemoryRecord>;
    records: MemoryEntry[];
    owners: Record<string, string>;
    snapshots: Record<number, MemoryRecord[]>;
    proposals?: MemoryProposal[];
}
export interface SessionMemoryApi {
    sessionMemory(sessionId: string, turns: number[]): Promise<RemoteResult<MemoryView>>;
    saveSessionMemory(sessionId: string, input: MemoryEdit): Promise<RemoteResult<MemoryRecord>>;
    listSessionMemories(): Promise<RemoteResult<MemoryLibraryEntry[]>>;
    saveMemoryEntry(sessionId: string, input: MemoryEntryEdit): Promise<RemoteResult<MemoryEntry>>;
    changeMemoryState(sessionId: string, input: MemoryStateChange): Promise<RemoteResult<MemoryEntry | null>>;
    listMemoryProposals?(): Promise<RemoteResult<MemoryProposalView[]>>;
    decideMemoryProposal?(input: MemoryProposalDecision): Promise<RemoteResult<{
        proposal: MemoryProposal;
        entry: MemoryEntry | null;
    }>>;
}
