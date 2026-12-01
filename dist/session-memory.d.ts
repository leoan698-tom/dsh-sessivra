import type { Context } from '@deepseek-ai/cordis';
import { type MemoryEdit, type MemoryEntry, type MemoryEntryEdit, type MemoryRecord, type MemoryLibraryEntry, type MemoryStateChange, type MemoryView } from './session-memory-contract.js';
declare module '@deepseek-ai/dsh-llm' {
    interface MessageSourceMap {
        'sessivra-session-memory': {
            kind: 'sessivra-session-memory';
            form: 'snapshot';
            memory: MemoryRecord;
        };
        'sessivra-session-memory-cleared': {
            kind: 'sessivra-session-memory-cleared';
            form: 'notice';
        };
    }
}
export declare function installSessionMemory(ctx: Context): Promise<{
    projectFor: (id: string) => import("@deepseek-ai/dsh-workspace/types").WorkspaceId | undefined;
    activeFor: (id: string, includeDisabled?: boolean) => MemoryEntry[];
    read(id: string, turns: number[]): Promise<MemoryView>;
    save(id: string, input: MemoryEdit): Promise<MemoryRecord>;
    saveEntry: (id: string, input: MemoryEntryEdit, useFirst?: boolean) => Promise<{
        id: string;
        revision: number;
        text: string;
        updatedAt: number;
        enabled: boolean;
        source: "reply" | "legacy" | "library";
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
    }>;
    change(id: string, input: MemoryStateChange): Promise<MemoryEntry | null>;
    list(): Promise<MemoryLibraryEntry[]>;
}>;
