import { z } from 'zod';
import {
  DOC_COMMENT_MAX,
  DOC_CONTENT_MAX,
  DOC_QUOTE_MAX,
  DOC_TITLE_MAX,
  docCommentAnchorSchema,
  docKindSchema,
} from './doc-schema.js';
import { SHEET_CELL_MAX, SHEET_MAX_COLS, SHEET_MAX_ROWS, sheetCellAlignSchema, sheetCellFormatSchema } from './doc-sheet-formula.js';
import {
  BOARD_MAX_EDGES,
  BOARD_MAX_NODES,
  BOARD_TEXT_MAX,
  BOARD_TITLE_MAX,
  boardAutoLayoutSchema,
  boardColorSchema,
  boardEdgeCurveSchema,
  boardEdgeStyleSchema,
  boardNodeTypeSchema,
} from './doc-board.js';

const id = z.string().trim().min(1).max(160);
const title = z.string().trim().min(1).max(DOC_TITLE_MAX);
const tabTitle = z.string().trim().min(1).max(120);
const content = z.string().max(DOC_CONTENT_MAX);
const body = z.string().trim().min(1).max(DOC_COMMENT_MAX);
const quote = z.string().min(1).max(DOC_QUOTE_MAX);
const relPath = z.string().trim().min(1).max(500);

export const docListQuery = z
  .object({
    sessionId: id.optional(),
    includeAll: z.boolean().optional(),
  })
  .strict();

export const docCreateInput = z
  .object({
    sessionId: id,
    title,
    kind: docKindSchema.optional(),
    content: content.default(''),
    tabs: z.array(z.object({ title: tabTitle, kind: docKindSchema.optional(), content }).strict()).max(16).optional(),
  })
  .strict();

export const docUpdateInput = z
  .object({
    docId: id,
    expectedRevision: z.number().int().positive(),
    tabId: id.optional(),
    title: title.optional(),
    content: content.optional(),
    summary: z.string().max(300).optional(),
    rowRemap: z.array(z.number().int().min(0).max(SHEET_MAX_ROWS)).max(SHEET_MAX_ROWS).optional(),
  })
  .strict();

export const docAddCommentInput = z
  .object({
    docId: id,
    tabId: id.optional(),
    quote,
    occurrence: z.number().int().min(0).optional(),
    anchor: docCommentAnchorSchema.optional(),
    body,
    sendToAi: z.boolean().optional(),
  })
  .strict();

export const docReplyCommentInput = z
  .object({
    docId: id,
    commentId: id,
    body,
    sendToAi: z.boolean().optional(),
  })
  .strict();

export const docSetCommentStatusInput = z
  .object({
    docId: id,
    commentId: id,
    status: z.enum(['open', 'resolved']),
  })
  .strict();

export const docDeleteCommentInput = z
  .object({
    docId: id,
    commentId: id,
  })
  .strict();

export const docAddSuggestionInput = z
  .object({
    docId: id,
    tabId: id.optional(),
    cellRef: z.string().trim().min(1).max(16).optional(),
    oldText: z.string().max(DOC_CONTENT_MAX).optional(),
    newText: content,
    occurrence: z.number().int().min(0).optional(),
    reason: z.string().max(DOC_COMMENT_MAX).optional(),
  })
  .strict();

export const docDecideSuggestionInput = z
  .object({
    docId: id,
    suggestionId: id,
    decision: z.enum(['accept', 'reject']),
  })
  .strict();

export const docRestoreVersionInput = z
  .object({
    docId: id,
    revision: z.number().int().positive(),
  })
  .strict();

export const docManageTabInput = z
  .discriminatedUnion('action', [
    z.object({ docId: id, action: z.literal('add'), title: tabTitle, kind: docKindSchema.optional(), content: content.optional() }).strict(),
    z.object({ docId: id, action: z.literal('rename'), tabId: id, title: tabTitle }).strict(),
    z.object({ docId: id, action: z.literal('remove'), tabId: id }).strict(),
  ]);

export const docSheetPatchInput = z
  .object({
    docId: id,
    expectedRevision: z.number().int().positive(),
    tabId: id.optional(),
    title: title.optional(),
    summary: z.string().max(300).optional(),
    upsertColumns: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64).optional(),
            index: z.number().int().min(0).max(SHEET_MAX_COLS - 1).optional(),
            title: tabTitle,
            width: z.number().int().min(60).max(600).optional(),
            align: sheetCellAlignSchema.optional(),
            format: sheetCellFormatSchema.optional(),
          })
          .strict(),
      )
      .max(SHEET_MAX_COLS)
      .optional(),
    deleteColumnIds: z.array(z.string().min(1).max(64)).max(SHEET_MAX_COLS).optional(),
    setCells: z
      .array(
        z
          .object({
            ref: z.string().trim().min(2).max(16),
            value: z.string().max(SHEET_CELL_MAX),
          })
          .strict(),
      )
      .max(SHEET_MAX_ROWS)
      .optional(),
    appendRows: z.array(z.array(z.string().max(SHEET_CELL_MAX)).max(SHEET_MAX_COLS)).max(200).optional(),
    deleteRowIndices: z.array(z.number().int().min(1).max(SHEET_MAX_ROWS)).max(200).optional(),
  })
  .strict();

export const docBoardPatchInput = z
  .object({
    docId: id,
    expectedRevision: z.number().int().positive(),
    tabId: id.optional(),
    title: title.optional(),
    summary: z.string().max(300).optional(),
    upsertNodes: z
      .array(
        z
          .object({
            id: z.string().min(1).max(80).optional(),
            type: boardNodeTypeSchema.optional(),
            x: z.number().finite().optional(),
            y: z.number().finite().optional(),
            width: z.number().finite().min(48).max(2400).optional(),
            height: z.number().finite().min(28).max(2400).optional(),
            title: z.string().max(BOARD_TITLE_MAX),
            body: z.string().max(BOARD_TEXT_MAX).optional(),
            color: boardColorSchema.optional(),
            parentFrameId: z.string().max(80).optional(),
          })
          .strict(),
      )
      .max(BOARD_MAX_NODES)
      .optional(),
    removeNodeIds: z.array(z.string().min(1).max(80)).max(BOARD_MAX_NODES).optional(),
    upsertEdges: z
      .array(
        z
          .object({
            id: z.string().min(1).max(80).optional(),
            from: z.string().min(1).max(80),
            to: z.string().min(1).max(80),
            label: z.string().max(BOARD_TITLE_MAX).optional(),
            style: boardEdgeStyleSchema.optional(),
            curve: boardEdgeCurveSchema.optional(),
          })
          .strict(),
      )
      .max(BOARD_MAX_EDGES)
      .optional(),
    removeEdgeIds: z.array(z.string().min(1).max(80)).max(BOARD_MAX_EDGES).optional(),
    autoLayout: boardAutoLayoutSchema.optional(),
  })
  .strict();

export const docImportWorkspaceInput = z
  .object({
    sessionId: id,
    relativePath: relPath,
  })
  .strict();

export const docSaveWorkspaceInput = z
  .object({
    docId: id,
    relativePath: relPath,
    tabId: id.optional(),
  })
  .strict();

export const docListWorkspaceFilesInput = z
  .object({
    sessionId: id,
  })
  .strict();

export type DocListQuery = z.infer<typeof docListQuery>;
export type DocCreateInput = z.infer<typeof docCreateInput>;
export type DocUpdateInput = z.infer<typeof docUpdateInput>;
export type DocAddCommentInput = z.infer<typeof docAddCommentInput>;
export type DocReplyCommentInput = z.infer<typeof docReplyCommentInput>;
export type DocSetCommentStatusInput = z.infer<typeof docSetCommentStatusInput>;
export type DocDeleteCommentInput = z.infer<typeof docDeleteCommentInput>;
export type DocAddSuggestionInput = z.infer<typeof docAddSuggestionInput>;
export type DocDecideSuggestionInput = z.infer<typeof docDecideSuggestionInput>;
export type DocRestoreVersionInput = z.infer<typeof docRestoreVersionInput>;
export type DocManageTabInput = z.infer<typeof docManageTabInput>;
export type DocSheetPatchInput = z.infer<typeof docSheetPatchInput>;
export type DocBoardPatchInput = z.infer<typeof docBoardPatchInput>;
export type DocImportWorkspaceInput = z.infer<typeof docImportWorkspaceInput>;
export type DocSaveWorkspaceInput = z.infer<typeof docSaveWorkspaceInput>;
export type DocListWorkspaceFilesInput = z.infer<typeof docListWorkspaceFilesInput>;
