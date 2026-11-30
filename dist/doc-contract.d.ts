import { z } from 'zod';
export declare const docListQuery: z.ZodObject<{
    sessionId: z.ZodOptional<z.ZodString>;
    includeAll: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const docCreateInput: z.ZodObject<{
    sessionId: z.ZodString;
    title: z.ZodString;
    content: z.ZodDefault<z.ZodString>;
    tabs: z.ZodOptional<z.ZodArray<z.ZodObject<{
        title: z.ZodString;
        content: z.ZodString;
    }, z.core.$strict>>>;
}, z.core.$strict>;
export declare const docUpdateInput: z.ZodObject<{
    docId: z.ZodString;
    expectedRevision: z.ZodNumber;
    tabId: z.ZodOptional<z.ZodString>;
    title: z.ZodOptional<z.ZodString>;
    content: z.ZodOptional<z.ZodString>;
    summary: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const docAddCommentInput: z.ZodObject<{
    docId: z.ZodString;
    tabId: z.ZodOptional<z.ZodString>;
    quote: z.ZodString;
    occurrence: z.ZodOptional<z.ZodNumber>;
    body: z.ZodString;
    sendToAi: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const docReplyCommentInput: z.ZodObject<{
    docId: z.ZodString;
    commentId: z.ZodString;
    body: z.ZodString;
    sendToAi: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const docSetCommentStatusInput: z.ZodObject<{
    docId: z.ZodString;
    commentId: z.ZodString;
    status: z.ZodEnum<{
        open: "open";
        resolved: "resolved";
    }>;
}, z.core.$strict>;
export declare const docDeleteCommentInput: z.ZodObject<{
    docId: z.ZodString;
    commentId: z.ZodString;
}, z.core.$strict>;
export declare const docAddSuggestionInput: z.ZodObject<{
    docId: z.ZodString;
    tabId: z.ZodOptional<z.ZodString>;
    oldText: z.ZodString;
    newText: z.ZodString;
    occurrence: z.ZodOptional<z.ZodNumber>;
    reason: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const docDecideSuggestionInput: z.ZodObject<{
    docId: z.ZodString;
    suggestionId: z.ZodString;
    decision: z.ZodEnum<{
        accept: "accept";
        reject: "reject";
    }>;
}, z.core.$strict>;
export declare const docRestoreVersionInput: z.ZodObject<{
    docId: z.ZodString;
    revision: z.ZodNumber;
}, z.core.$strict>;
export declare const docManageTabInput: z.ZodDiscriminatedUnion<[z.ZodObject<{
    docId: z.ZodString;
    action: z.ZodLiteral<"add">;
    title: z.ZodString;
    content: z.ZodOptional<z.ZodString>;
}, z.core.$strict>, z.ZodObject<{
    docId: z.ZodString;
    action: z.ZodLiteral<"rename">;
    tabId: z.ZodString;
    title: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    docId: z.ZodString;
    action: z.ZodLiteral<"remove">;
    tabId: z.ZodString;
}, z.core.$strict>], "action">;
export declare const docImportWorkspaceInput: z.ZodObject<{
    sessionId: z.ZodString;
    relativePath: z.ZodString;
}, z.core.$strict>;
export declare const docSaveWorkspaceInput: z.ZodObject<{
    docId: z.ZodString;
    relativePath: z.ZodString;
    tabId: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const docListWorkspaceFilesInput: z.ZodObject<{
    sessionId: z.ZodString;
}, z.core.$strict>;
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
export type DocImportWorkspaceInput = z.infer<typeof docImportWorkspaceInput>;
export type DocSaveWorkspaceInput = z.infer<typeof docSaveWorkspaceInput>;
export type DocListWorkspaceFilesInput = z.infer<typeof docListWorkspaceFilesInput>;
