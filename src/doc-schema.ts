import { z } from 'zod';
import { defineDomain } from '@deepseek-ai/dsh-storage-domain';

export const DOC_CONTENT_MAX = 200_000;
export const DOC_TITLE_MAX = 200;
export const DOC_COMMENT_MAX = 4_000;
export const DOC_QUOTE_MAX = 1_000;
export const DOC_MAX_COMMENTS = 200;
export const DOC_MAX_REPLIES = 64;
export const DOC_MAX_TABS = 16;
export const DOC_MAX_SUGGESTIONS = 100;
export const DOC_MAX_HISTORY = 30;

export const docAuthorSchema = z.enum(['user', 'assistant']);
export type DocAuthor = z.infer<typeof docAuthorSchema>;

export const docKindSchema = z.enum(['doc', 'sheet', 'board']);
export type DocKind = z.infer<typeof docKindSchema>;

export const docCommentAnchorSchema = z
  .object({
    type: z.enum(['text', 'cell', 'range', 'node', 'edge', 'point']),
    ref: z.string().min(1).max(160).optional(),
    x: z.number().optional(),
    y: z.number().optional(),
  })
  .strict();
export type DocCommentAnchor = z.infer<typeof docCommentAnchorSchema>;

export const docTabSchema = z
  .object({
    id: z.string().min(1).max(160),
    title: z.string().min(1).max(120),
    kind: docKindSchema.optional(),
    content: z.string().max(DOC_CONTENT_MAX),
  })
  .strict();
export type DocTab = z.infer<typeof docTabSchema>;

export const docSuggestionSchema = z
  .object({
    id: z.string().min(1).max(160),
    tabId: z.string().min(1).max(160).optional(),
    cellRef: z.string().min(1).max(16).optional(),
    oldText: z.string().max(DOC_CONTENT_MAX),
    newText: z.string().max(DOC_CONTENT_MAX),
    occurrence: z.number().int().min(0).default(0),
    reason: z.string().max(DOC_COMMENT_MAX).optional(),
    author: docAuthorSchema,
    createdAt: z.number().int(),
    updatedAt: z.number().int(),
    status: z.enum(['pending', 'accepted', 'rejected']),
  })
  .strict();
export type DocSuggestion = z.infer<typeof docSuggestionSchema>;

export const docVersionSnapshotSchema = z
  .object({
    revision: z.number().int().positive(),
    title: z.string().min(1).max(DOC_TITLE_MAX),
    kind: docKindSchema.optional(),
    content: z.string().max(DOC_CONTENT_MAX),
    tabs: z.array(docTabSchema).max(DOC_MAX_TABS).optional(),
    author: docAuthorSchema,
    summary: z.string().max(300).optional(),
    createdAt: z.number().int(),
  })
  .strict();
export type DocVersionSnapshot = z.infer<typeof docVersionSnapshotSchema>;

export const docCommentReplySchema = z
  .object({
    id: z.string().min(1).max(160),
    author: docAuthorSchema,
    body: z.string().min(1).max(DOC_COMMENT_MAX),
    createdAt: z.number().int(),
    sentToAi: z.boolean().optional(),
  })
  .strict();
export type DocCommentReply = z.infer<typeof docCommentReplySchema>;

export const docCommentSchema = z
  .object({
    id: z.string().min(1).max(160),
    tabId: z.string().min(1).max(160).optional(),
    quote: z.string().min(1).max(DOC_QUOTE_MAX),
    occurrence: z.number().int().min(0).default(0),
    anchor: docCommentAnchorSchema.optional(),
    author: docAuthorSchema,
    body: z.string().min(1).max(DOC_COMMENT_MAX),
    createdAt: z.number().int(),
    updatedAt: z.number().int(),
    status: z.enum(['open', 'resolved']),
    replies: z.array(docCommentReplySchema).max(DOC_MAX_REPLIES),
    pendingForAi: z.boolean().optional(),
  })
  .strict();
export type DocComment = z.infer<typeof docCommentSchema>;

export const docRecordSchema = z
  .object({
    id: z.string().min(1).max(160),
    sessionId: z.string().min(1).max(160),
    workspace: z.string().nullable(),
    title: z.string().min(1).max(DOC_TITLE_MAX),
    kind: docKindSchema.optional(),
    content: z.string().max(DOC_CONTENT_MAX),
    tabs: z.array(docTabSchema).max(DOC_MAX_TABS).optional(),
    revision: z.number().int().positive(),
    createdBy: docAuthorSchema,
    lastEditedBy: docAuthorSchema,
    createdAt: z.number().int(),
    updatedAt: z.number().int(),
    sourcePath: z.string().max(500).optional(),
    comments: z.array(docCommentSchema).max(DOC_MAX_COMMENTS),
    suggestions: z.array(docSuggestionSchema).max(DOC_MAX_SUGGESTIONS).optional(),
    history: z.array(docVersionSnapshotSchema).max(DOC_MAX_HISTORY).optional(),
  })
  .strict();
export type DocRecord = z.infer<typeof docRecordSchema>;

export function resolveDocKind(doc: Pick<DocRecord, 'kind' | 'tabs'> | undefined, tabId?: string): DocKind {
  if (!doc) return 'doc';
  if (doc.tabs?.length) {
    const tab = tabId ? doc.tabs.find(t => t.id === tabId) ?? doc.tabs[0] : doc.tabs[0];
    return tab?.kind ?? doc.kind ?? 'doc';
  }
  return doc.kind ?? 'doc';
}

export const docStateSchema = z
  .object({
    docs: z.record(z.string(), docRecordSchema),
  })
  .strict();
export type DocState = z.infer<typeof docStateSchema>;

export const docDomainSpec = defineDomain({
  name: 'dsh_sessivra_docs',
  version: 1,
  tables: {},
  global: {
    schema: docStateSchema,
    initial: { docs: {} },
  },
});
