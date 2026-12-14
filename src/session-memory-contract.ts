import { z } from 'zod';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';

export const memorySessionId = z.string().min(1).max(256);
export const memoryTurns = z.array(z.number().int().nonnegative()).max(100);
export const memoryMaxLength = 2000;
export const MEMORY_ACTIVE_LIMIT = 128;
export const MEMORY_INLINE_ENTRY_MAX_CHARS = 280;
export const MEMORY_INLINE_BUDGET_CHARS = 2400;
export const MEMORY_INLINE_MAX_COUNT = 12;
export const memoryText = z.string().trim().min(1).max(memoryMaxLength);
export const memoryKind = z.enum(['decision', 'fact', 'gotcha', 'preference']);
export type MemoryKind = z.infer<typeof memoryKind>;
export const memoryKindLabels: Record<MemoryKind, string> = {
  fact: '已验事实',
  preference: '偏好',
  decision: '决策',
  gotcha: '避坑禁忌',
};
export const memoryScopePaths = z.array(z.string().trim().min(1).max(160)).max(16);
export const memoryDecisionAnchor = z.object({
  scopeId: z.string().min(1).max(160),
  questionId: z.string().min(1).max(160),
  topic: z.string().min(1).max(500),
  version: z.number().int().positive(),
  taskId: z.string().min(1).max(160).optional(),
}).strict();
export type MemoryDecisionAnchor = z.infer<typeof memoryDecisionAnchor>;
export const memoryStaleInfo = z.object({
  reason: z.string().min(1).max(400),
  at: z.number().int().nonnegative(),
  supersededByVersion: z.number().int().positive().optional(),
}).strict();
export type MemoryStaleInfo = z.infer<typeof memoryStaleInfo>;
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
  kind: memoryKind.optional(),
  title: z.string().trim().max(120).optional(),
  scopePaths: memoryScopePaths.optional(),
  clearStale: z.boolean().optional(),
}).strict();
export const memoryStateChange = z.object({
  id: z.string().uuid(),
  revision: z.number().int().positive(),
  action: z.enum(['disable', 'restore', 'delete', 'mark_fresh']),
}).strict();
export const memoryEntry = memoryRecord.extend({
  enabled: z.boolean(),
  source: z.enum(['legacy', 'reply', 'library', 'proposal']),
  scope: memoryScope.optional(),
  origin: z.object({ seq: z.number().int().nonnegative(), messageId: z.string(), turn: z.number().int().positive() }).optional(),
  kind: memoryKind.optional(),
  title: z.string().trim().min(1).max(120).optional(),
  scopePaths: memoryScopePaths.optional(),
  decisionAnchor: memoryDecisionAnchor.optional(),
  stale: memoryStaleInfo.optional(),
}).strict();
export type MemoryEntry = z.infer<typeof memoryEntry>;
export type MemoryEntryEdit = z.infer<typeof memoryEntryEdit>;
export type MemoryStateChange = z.infer<typeof memoryStateChange>;
export const memoryProposal = z.object({
  id: z.string().uuid(),
  sessionId: memorySessionId,
  workspaceId: z.string().min(1).max(256).optional(),
  suggestedScope: z.enum(['session', 'project']),
  kind: memoryKind,
  title: z.string().trim().min(1).max(120),
  text: memoryText,
  scopePaths: memoryScopePaths.optional(),
  rationale: z.string().trim().max(400).optional(),
  proposedBy: z.enum(['agent', 'task-decision']),
  turn: z.number().int().positive().optional(),
  decisionAnchor: memoryDecisionAnchor.optional(),
  fingerprint: z.string().min(16).max(128),
  status: z.enum(['pending', 'accepted', 'dismissed']),
  createdAt: z.number().int().nonnegative(),
  decidedAt: z.number().int().nonnegative().optional(),
  acceptedEntryId: z.string().uuid().optional(),
}).strict();
export type MemoryProposal = z.infer<typeof memoryProposal>;
export const memoryProposalDecision = z.object({
  proposalId: z.string().uuid(),
  action: z.enum(['accept', 'dismiss']),
  scope: memoryScope.optional(),
  kind: memoryKind.optional(),
  title: z.string().trim().max(120).optional(),
  text: memoryText.optional(),
  scopePaths: memoryScopePaths.optional(),
}).strict();
export type MemoryProposalDecision = z.infer<typeof memoryProposalDecision>;
export interface MemoryProposalView extends MemoryProposal {
  sessionTitle: string;
  project: { id: string; label: string } | null;
  shareProject: { id: string; label: string } | null;
}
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
  proposals?: MemoryProposal[];
}
export interface SessionMemoryApi {
  sessionMemory(sessionId: string, turns: number[]): Promise<RemoteResult<MemoryView>>;
  saveSessionMemory(sessionId: string, input: MemoryEdit): Promise<RemoteResult<MemoryRecord>>;
  listSessionMemories(): Promise<RemoteResult<MemoryLibraryEntry[]>>;
  saveMemoryEntry(sessionId: string, input: MemoryEntryEdit): Promise<RemoteResult<MemoryEntry>>;
  changeMemoryState(sessionId: string, input: MemoryStateChange): Promise<RemoteResult<MemoryEntry | null>>;
  listMemoryProposals?(): Promise<RemoteResult<MemoryProposalView[]>>;
  decideMemoryProposal?(input: MemoryProposalDecision): Promise<RemoteResult<{ proposal: MemoryProposal; entry: MemoryEntry | null }>>;
}
