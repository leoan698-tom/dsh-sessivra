import { z } from 'zod';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
export declare const memorySessionId: z.ZodString;
export declare const memoryTurns: z.ZodArray<z.ZodNumber>;
export declare const memoryMaxLength = 2000;
export declare const memoryText: z.ZodString;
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
}, z.core.$strict>;
export declare const memoryStateChange: z.ZodObject<{
    id: z.ZodString;
    revision: z.ZodNumber;
    action: z.ZodEnum<{
        disable: "disable";
        restore: "restore";
        delete: "delete";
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
}, z.core.$strict>;
export type MemoryEntry = z.infer<typeof memoryEntry>;
export type MemoryEntryEdit = z.infer<typeof memoryEntryEdit>;
export type MemoryStateChange = z.infer<typeof memoryStateChange>;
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
}
export interface SessionMemoryApi {
    sessionMemory(sessionId: string, turns: number[]): Promise<RemoteResult<MemoryView>>;
    saveSessionMemory(sessionId: string, input: MemoryEdit): Promise<RemoteResult<MemoryRecord>>;
    listSessionMemories(): Promise<RemoteResult<MemoryLibraryEntry[]>>;
    saveMemoryEntry(sessionId: string, input: MemoryEntryEdit): Promise<RemoteResult<MemoryEntry>>;
    changeMemoryState(sessionId: string, input: MemoryStateChange): Promise<RemoteResult<MemoryEntry | null>>;
}
