import { type DocAuthor, type DocComment, type DocCommentAnchor, type DocKind, type DocRecord, type DocState, type DocSuggestion, type DocTab } from './doc-schema.js';
import { type SheetPatch } from './doc-sheet-formula.js';
import { type BoardPatch } from './doc-board.js';
export interface DocStoreAdapter {
    read(): DocState;
    write(state: DocState): Promise<void>;
}
export interface DocSummary {
    id: string;
    sessionId: string;
    workspace: string | null;
    title: string;
    kind: DocKind;
    revision: number;
    createdBy: DocAuthor;
    lastEditedBy: DocAuthor;
    createdAt: number;
    updatedAt: number;
    sourcePath?: string;
    openComments: number;
    pendingForAi: number;
    pendingSuggestions: number;
    tabCount: number;
}
export interface DocTextEdit {
    oldText: string;
    newText: string;
    occurrence?: number;
}
export declare function getDocTabContent(doc: DocRecord, tabId?: string): {
    content: string;
    tab?: DocTab;
};
export declare function summarizeDoc(doc: DocRecord): DocSummary;
export declare function applyTextEdits(source: string, edits: readonly DocTextEdit[]): string;
export declare class DocsService {
    private store;
    private now;
    private queue;
    private closed;
    constructor(store: DocStoreAdapter, now?: () => number);
    private serialize;
    close(): Promise<void>;
    private state;
    list(options?: {
        sessionId?: string;
        includeAll?: boolean;
    }): DocSummary[];
    get(docId: string): DocRecord;
    create(input: {
        sessionId: string;
        workspace: string | null;
        title: string;
        kind?: DocKind;
        content?: string;
        tabs?: {
            title: string;
            kind?: DocKind;
            content: string;
        }[];
        author: DocAuthor;
        sourcePath?: string;
        comments?: {
            quote: string;
            occurrence?: number;
            anchor?: DocCommentAnchor;
            body: string;
            tabId?: string;
        }[];
    }): Promise<DocRecord>;
    update(input: {
        docId: string;
        expectedRevision: number;
        author: DocAuthor;
        tabId?: string;
        title?: string;
        content?: string;
        edits?: DocTextEdit[];
        summary?: string;
        rowRemap?: number[];
    }): Promise<DocRecord>;
    patchSheet(input: {
        docId: string;
        expectedRevision: number;
        author: DocAuthor;
        tabId?: string;
        title?: string;
        summary?: string;
        patch: SheetPatch;
    }): Promise<DocRecord>;
    patchBoard(input: {
        docId: string;
        expectedRevision: number;
        author: DocAuthor;
        tabId?: string;
        title?: string;
        summary?: string;
        patch: BoardPatch;
    }): Promise<DocRecord>;
    remove(docId: string): Promise<{
        deleted: true;
        docId: string;
    }>;
    manageTab(input: {
        docId: string;
        author: DocAuthor;
        action: 'add' | 'rename' | 'remove';
        tabId?: string;
        title?: string;
        kind?: DocKind;
        content?: string;
    }): Promise<{
        doc: DocRecord;
        tabId?: string;
    }>;
    addSuggestion(input: {
        docId: string;
        author: DocAuthor;
        tabId?: string;
        cellRef?: string;
        oldText?: string;
        newText: string;
        occurrence?: number;
        reason?: string;
    }): Promise<{
        doc: DocRecord;
        suggestion: DocSuggestion;
    }>;
    decideSuggestion(input: {
        docId: string;
        suggestionId: string;
        author: DocAuthor;
        decision: 'accept' | 'reject';
    }): Promise<{
        doc: DocRecord;
        suggestion: DocSuggestion;
    }>;
    restoreVersion(input: {
        docId: string;
        revision: number;
        author: DocAuthor;
    }): Promise<DocRecord>;
    addComment(input: {
        docId: string;
        author: DocAuthor;
        tabId?: string;
        quote: string;
        occurrence?: number;
        anchor?: DocCommentAnchor;
        body: string;
        sendToAi?: boolean;
    }): Promise<{
        doc: DocRecord;
        comment: DocComment;
    }>;
    replyComment(input: {
        docId: string;
        commentId: string;
        author: DocAuthor;
        body: string;
        sendToAi?: boolean;
        resolve?: boolean;
    }): Promise<{
        doc: DocRecord;
        comment: DocComment;
    }>;
    setCommentStatus(input: {
        docId: string;
        commentId: string;
        author: DocAuthor;
        status: 'open' | 'resolved';
    }): Promise<{
        doc: DocRecord;
        comment: DocComment;
    }>;
    deleteComment(input: {
        docId: string;
        commentId: string;
    }): Promise<DocRecord>;
    listWorkspaceMarkdown(workspaceDir: string | null): Promise<string[]>;
    importWorkspaceFile(input: {
        sessionId: string;
        workspaceDir: string | null;
        relativePath: string;
    }): Promise<DocRecord>;
    saveWorkspaceFile(input: {
        docId: string;
        workspaceDir: string | null;
        relativePath: string;
        tabId?: string;
    }): Promise<{
        doc: DocRecord;
        savedPath: string;
    }>;
    promptSnapshot(sessionId: string): string;
}
