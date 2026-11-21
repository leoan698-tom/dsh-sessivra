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
export interface MemoryView {
    current: MemoryRecord | null;
    turns: Record<number, MemoryRecord>;
}
export interface SessionMemoryApi {
    sessionMemory(sessionId: string, turns: number[]): Promise<RemoteResult<MemoryView>>;
    saveSessionMemory(sessionId: string, input: MemoryEdit): Promise<RemoteResult<MemoryRecord>>;
}
