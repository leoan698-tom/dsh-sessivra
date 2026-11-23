import { z } from 'zod';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';

export const memorySessionId = z.string().min(1).max(256);
export const memoryTurns = z.array(z.number().int().nonnegative()).max(100);
export const memoryMaxLength = 2000;
export const memoryText = z.string().trim().min(1).max(memoryMaxLength);
export const memoryEdit = z.object({ revision: z.number().int().nonnegative(), text: memoryText }).strict();
export const memoryRecord = z.object({
  id: z.string().uuid(),
  revision: z.number().int().positive(),
  text: memoryText,
  updatedAt: z.number().int().nonnegative(),
}).strict();

export type MemoryRecord = z.infer<typeof memoryRecord>;
export type MemoryEdit = z.infer<typeof memoryEdit>;
export const memoryScope = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('session'), sessionId: memorySessionId }).strict(),
  z.object({ kind: z.literal('project'), workspaceId: z.string().min(1).max(256) }).strict(),
]);
export type MemoryScope = z.infer<typeof memoryScope>;
export const memoryEntryEdit = memoryEdit.extend({
  id: z.string().uuid().optional(),
  turn: z.number().int().positive().optional(),
  scope: memoryScope.optional(),
}).strict();
export const memoryStateChange = z.object({
  id: z.string().uuid(), revision: z.number().int().positive(), action: z.enum(['disable', 'restore', 'delete']),
}).strict();
export const memoryEntry = memoryRecord.extend({
  enabled: z.boolean(),
  source: z.enum(['legacy', 'reply', 'library']),
  scope: memoryScope.optional(),
  origin: z.object({ seq: z.number().int().nonnegative(), messageId: z.string(), turn: z.number().int().positive() }).optional(),
}).strict();
export type MemoryEntry = z.infer<typeof memoryEntry>;
export type MemoryEntryEdit = z.infer<typeof memoryEntryEdit>;
export type MemoryStateChange = z.infer<typeof memoryStateChange>;
export interface MemoryLibraryEntry extends MemoryEntry {
  sessionId: string;
  sessionTitle: string;
  project: { id: string; label: string } | null;
  shareProject: { id: string; label: string } | null;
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
