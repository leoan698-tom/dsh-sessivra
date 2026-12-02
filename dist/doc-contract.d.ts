import { z } from 'zod';
export declare const docListQuery: z.ZodObject<{
    sessionId: z.ZodOptional<z.ZodString>;
    includeAll: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const docCreateInput: z.ZodObject<{
    sessionId: z.ZodString;
    title: z.ZodString;
    kind: z.ZodOptional<z.ZodEnum<{
        doc: "doc";
        sheet: "sheet";
        board: "board";
    }>>;
    content: z.ZodDefault<z.ZodString>;
    tabs: z.ZodOptional<z.ZodArray<z.ZodObject<{
        title: z.ZodString;
        kind: z.ZodOptional<z.ZodEnum<{
            doc: "doc";
            sheet: "sheet";
            board: "board";
        }>>;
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
    rowRemap: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
}, z.core.$strict>;
export declare const docAddCommentInput: z.ZodObject<{
    docId: z.ZodString;
    tabId: z.ZodOptional<z.ZodString>;
    quote: z.ZodString;
    occurrence: z.ZodOptional<z.ZodNumber>;
    anchor: z.ZodOptional<z.ZodObject<{
        type: z.ZodEnum<{
            text: "text";
            cell: "cell";
            range: "range";
            node: "node";
            edge: "edge";
            point: "point";
        }>;
        ref: z.ZodOptional<z.ZodString>;
        x: z.ZodOptional<z.ZodNumber>;
        y: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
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
    cellRef: z.ZodOptional<z.ZodString>;
    oldText: z.ZodOptional<z.ZodString>;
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
    kind: z.ZodOptional<z.ZodEnum<{
        doc: "doc";
        sheet: "sheet";
        board: "board";
    }>>;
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
export declare const docSheetPatchInput: z.ZodObject<{
    docId: z.ZodString;
    expectedRevision: z.ZodNumber;
    tabId: z.ZodOptional<z.ZodString>;
    title: z.ZodOptional<z.ZodString>;
    summary: z.ZodOptional<z.ZodString>;
    upsertColumns: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodOptional<z.ZodString>;
        index: z.ZodOptional<z.ZodNumber>;
        title: z.ZodString;
        width: z.ZodOptional<z.ZodNumber>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            left: "left";
            right: "right";
        }>>;
        format: z.ZodOptional<z.ZodEnum<{
            number: "number";
            text: "text";
            percent: "percent";
            currency: "currency";
        }>>;
    }, z.core.$strict>>>;
    deleteColumnIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    setCells: z.ZodOptional<z.ZodArray<z.ZodObject<{
        ref: z.ZodString;
        value: z.ZodString;
    }, z.core.$strict>>>;
    appendRows: z.ZodOptional<z.ZodArray<z.ZodArray<z.ZodString>>>;
    deleteRowIndices: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
}, z.core.$strict>;
export declare const docBoardPatchInput: z.ZodObject<{
    docId: z.ZodString;
    expectedRevision: z.ZodNumber;
    tabId: z.ZodOptional<z.ZodString>;
    title: z.ZodOptional<z.ZodString>;
    summary: z.ZodOptional<z.ZodString>;
    upsertNodes: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodOptional<z.ZodString>;
        type: z.ZodOptional<z.ZodEnum<{
            text: "text";
            frame: "frame";
            sticky: "sticky";
            card: "card";
            diamond: "diamond";
        }>>;
        x: z.ZodOptional<z.ZodNumber>;
        y: z.ZodOptional<z.ZodNumber>;
        width: z.ZodOptional<z.ZodNumber>;
        height: z.ZodOptional<z.ZodNumber>;
        title: z.ZodString;
        body: z.ZodOptional<z.ZodString>;
        color: z.ZodOptional<z.ZodEnum<{
            green: "green";
            amber: "amber";
            blue: "blue";
            neutral: "neutral";
            purple: "purple";
            rose: "rose";
        }>>;
        parentFrameId: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>>;
    removeNodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    upsertEdges: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodOptional<z.ZodString>;
        from: z.ZodString;
        to: z.ZodString;
        label: z.ZodOptional<z.ZodString>;
        style: z.ZodOptional<z.ZodEnum<{
            solid: "solid";
            dashed: "dashed";
        }>>;
        curve: z.ZodOptional<z.ZodEnum<{
            bezier: "bezier";
            ortho: "ortho";
            straight: "straight";
        }>>;
    }, z.core.$strict>>>;
    removeEdgeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    autoLayout: z.ZodOptional<z.ZodEnum<{
        none: "none";
        grid: "grid";
        lr: "lr";
        tb: "tb";
    }>>;
}, z.core.$strict>;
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
export type DocSheetPatchInput = z.infer<typeof docSheetPatchInput>;
export type DocBoardPatchInput = z.infer<typeof docBoardPatchInput>;
export type DocImportWorkspaceInput = z.infer<typeof docImportWorkspaceInput>;
export type DocSaveWorkspaceInput = z.infer<typeof docSaveWorkspaceInput>;
export type DocListWorkspaceFilesInput = z.infer<typeof docListWorkspaceFilesInput>;
