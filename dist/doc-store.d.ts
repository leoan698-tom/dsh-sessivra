import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { DocCommentAnchor, DocKind, DocRecord } from './doc-schema.js';
import type { DocBoardPatchInput, DocSheetPatchInput } from './doc-contract.js';
import type { DocSummary } from './docs.js';
import type { SessivraDocsRemote } from './doc-service.js';
export type DocRemoteApi = {
    [K in 'list' | 'get' | 'create' | 'update' | 'patchSheet' | 'patchBoard' | 'deleteDoc' | 'manageTab' | 'addSuggestion' | 'decideSuggestion' | 'restoreVersion' | 'addComment' | 'replyComment' | 'setCommentStatus' | 'deleteComment' | 'listWorkspaceFiles' | 'importWorkspaceFile' | 'saveWorkspaceFile']: (...args: Parameters<SessivraDocsRemote[K]>) => Promise<RemoteResult<Awaited<ReturnType<SessivraDocsRemote[K]>>>>;
};
export type DocEditorMode = 'rich' | 'suggest' | 'review' | 'source';
export type DocRightPanel = 'comments' | 'suggestions' | 'history';
export interface DocPaneState {
    sessionId?: string;
    open: boolean;
    fullscreen: boolean;
    widthRatio: number;
    mode: DocEditorMode;
    showComments: boolean;
    rightPanel: DocRightPanel;
    docs: DocSummary[];
    activeDocId?: string;
    activeDoc?: DocRecord;
    activeTabId?: string;
    selectedCommentId?: string;
    loading: boolean;
    saving: boolean;
    error?: string;
    notice?: string;
    workspace?: string | null;
    workspaceFiles: string[];
}
export declare function clampDocRatio(ratio: number): number;
export declare function createDocStore(api: DocRemoteApi, options?: {
    pollMs?: number;
}): {
    getSnapshot: () => DocPaneState;
    subscribe(listener: () => void): () => void;
    setSession(sessionId: string | undefined): void;
    refresh: (sessionId?: string | undefined, opts?: {
        autoOpen?: boolean;
    }) => Promise<void>;
    setOpen(open: boolean): void;
    toggleOpen(): void;
    setFullscreen(fullscreen: boolean): void;
    setWidthRatio(ratio: number): void;
    setMode(mode: DocEditorMode): void;
    setShowComments(showComments: boolean): void;
    setRightPanel(rightPanel: DocRightPanel): void;
    selectTab(tabId: string): void;
    selectComment(commentId: string | undefined): void;
    clearNotice(): void;
    selectDoc(docId: string): Promise<void>;
    createDoc(title: string, content?: string, kind?: DocKind): Promise<{
        id: string;
        sessionId: string;
        workspace: string | null;
        title: string;
        content: string;
        revision: number;
        createdBy: "assistant" | "user";
        lastEditedBy: "assistant" | "user";
        createdAt: number;
        updatedAt: number;
        comments: {
            id: string;
            quote: string;
            occurrence: number;
            author: "assistant" | "user";
            body: string;
            createdAt: number;
            updatedAt: number;
            status: "open" | "resolved";
            replies: {
                id: string;
                author: "assistant" | "user";
                body: string;
                createdAt: number;
                sentToAi?: boolean | undefined;
            }[];
            tabId?: string | undefined;
            anchor?: {
                type: "text" | "cell" | "range" | "node" | "edge" | "point";
                ref?: string | undefined;
                x?: number | undefined;
                y?: number | undefined;
            } | undefined;
            pendingForAi?: boolean | undefined;
        }[];
        kind?: "doc" | "sheet" | "board" | undefined;
        tabs?: {
            id: string;
            title: string;
            content: string;
            kind?: "doc" | "sheet" | "board" | undefined;
        }[] | undefined;
        sourcePath?: string | undefined;
        suggestions?: {
            id: string;
            oldText: string;
            newText: string;
            occurrence: number;
            author: "assistant" | "user";
            createdAt: number;
            updatedAt: number;
            status: "rejected" | "pending" | "accepted";
            tabId?: string | undefined;
            cellRef?: string | undefined;
            reason?: string | undefined;
        }[] | undefined;
        history?: {
            revision: number;
            title: string;
            content: string;
            author: "assistant" | "user";
            createdAt: number;
            kind?: "doc" | "sheet" | "board" | undefined;
            tabs?: {
                id: string;
                title: string;
                content: string;
                kind?: "doc" | "sheet" | "board" | undefined;
            }[] | undefined;
            summary?: string | undefined;
        }[] | undefined;
    } | undefined>;
    patchSheet(input: Omit<DocSheetPatchInput, "docId" | "expectedRevision">): Promise<{
        id: string;
        sessionId: string;
        workspace: string | null;
        title: string;
        content: string;
        revision: number;
        createdBy: "assistant" | "user";
        lastEditedBy: "assistant" | "user";
        createdAt: number;
        updatedAt: number;
        comments: {
            id: string;
            quote: string;
            occurrence: number;
            author: "assistant" | "user";
            body: string;
            createdAt: number;
            updatedAt: number;
            status: "open" | "resolved";
            replies: {
                id: string;
                author: "assistant" | "user";
                body: string;
                createdAt: number;
                sentToAi?: boolean | undefined;
            }[];
            tabId?: string | undefined;
            anchor?: {
                type: "text" | "cell" | "range" | "node" | "edge" | "point";
                ref?: string | undefined;
                x?: number | undefined;
                y?: number | undefined;
            } | undefined;
            pendingForAi?: boolean | undefined;
        }[];
        kind?: "doc" | "sheet" | "board" | undefined;
        tabs?: {
            id: string;
            title: string;
            content: string;
            kind?: "doc" | "sheet" | "board" | undefined;
        }[] | undefined;
        sourcePath?: string | undefined;
        suggestions?: {
            id: string;
            oldText: string;
            newText: string;
            occurrence: number;
            author: "assistant" | "user";
            createdAt: number;
            updatedAt: number;
            status: "rejected" | "pending" | "accepted";
            tabId?: string | undefined;
            cellRef?: string | undefined;
            reason?: string | undefined;
        }[] | undefined;
        history?: {
            revision: number;
            title: string;
            content: string;
            author: "assistant" | "user";
            createdAt: number;
            kind?: "doc" | "sheet" | "board" | undefined;
            tabs?: {
                id: string;
                title: string;
                content: string;
                kind?: "doc" | "sheet" | "board" | undefined;
            }[] | undefined;
            summary?: string | undefined;
        }[] | undefined;
    } | undefined>;
    patchBoard(input: Omit<DocBoardPatchInput, "docId" | "expectedRevision">): Promise<{
        id: string;
        sessionId: string;
        workspace: string | null;
        title: string;
        content: string;
        revision: number;
        createdBy: "assistant" | "user";
        lastEditedBy: "assistant" | "user";
        createdAt: number;
        updatedAt: number;
        comments: {
            id: string;
            quote: string;
            occurrence: number;
            author: "assistant" | "user";
            body: string;
            createdAt: number;
            updatedAt: number;
            status: "open" | "resolved";
            replies: {
                id: string;
                author: "assistant" | "user";
                body: string;
                createdAt: number;
                sentToAi?: boolean | undefined;
            }[];
            tabId?: string | undefined;
            anchor?: {
                type: "text" | "cell" | "range" | "node" | "edge" | "point";
                ref?: string | undefined;
                x?: number | undefined;
                y?: number | undefined;
            } | undefined;
            pendingForAi?: boolean | undefined;
        }[];
        kind?: "doc" | "sheet" | "board" | undefined;
        tabs?: {
            id: string;
            title: string;
            content: string;
            kind?: "doc" | "sheet" | "board" | undefined;
        }[] | undefined;
        sourcePath?: string | undefined;
        suggestions?: {
            id: string;
            oldText: string;
            newText: string;
            occurrence: number;
            author: "assistant" | "user";
            createdAt: number;
            updatedAt: number;
            status: "rejected" | "pending" | "accepted";
            tabId?: string | undefined;
            cellRef?: string | undefined;
            reason?: string | undefined;
        }[] | undefined;
        history?: {
            revision: number;
            title: string;
            content: string;
            author: "assistant" | "user";
            createdAt: number;
            kind?: "doc" | "sheet" | "board" | undefined;
            tabs?: {
                id: string;
                title: string;
                content: string;
                kind?: "doc" | "sheet" | "board" | undefined;
            }[] | undefined;
            summary?: string | undefined;
        }[] | undefined;
    } | undefined>;
    saveDoc(updates: {
        title?: string;
        content?: string;
        tabId?: string;
        summary?: string;
        rowRemap?: number[];
    }): Promise<{
        id: string;
        sessionId: string;
        workspace: string | null;
        title: string;
        content: string;
        revision: number;
        createdBy: "assistant" | "user";
        lastEditedBy: "assistant" | "user";
        createdAt: number;
        updatedAt: number;
        comments: {
            id: string;
            quote: string;
            occurrence: number;
            author: "assistant" | "user";
            body: string;
            createdAt: number;
            updatedAt: number;
            status: "open" | "resolved";
            replies: {
                id: string;
                author: "assistant" | "user";
                body: string;
                createdAt: number;
                sentToAi?: boolean | undefined;
            }[];
            tabId?: string | undefined;
            anchor?: {
                type: "text" | "cell" | "range" | "node" | "edge" | "point";
                ref?: string | undefined;
                x?: number | undefined;
                y?: number | undefined;
            } | undefined;
            pendingForAi?: boolean | undefined;
        }[];
        kind?: "doc" | "sheet" | "board" | undefined;
        tabs?: {
            id: string;
            title: string;
            content: string;
            kind?: "doc" | "sheet" | "board" | undefined;
        }[] | undefined;
        sourcePath?: string | undefined;
        suggestions?: {
            id: string;
            oldText: string;
            newText: string;
            occurrence: number;
            author: "assistant" | "user";
            createdAt: number;
            updatedAt: number;
            status: "rejected" | "pending" | "accepted";
            tabId?: string | undefined;
            cellRef?: string | undefined;
            reason?: string | undefined;
        }[] | undefined;
        history?: {
            revision: number;
            title: string;
            content: string;
            author: "assistant" | "user";
            createdAt: number;
            kind?: "doc" | "sheet" | "board" | undefined;
            tabs?: {
                id: string;
                title: string;
                content: string;
                kind?: "doc" | "sheet" | "board" | undefined;
            }[] | undefined;
            summary?: string | undefined;
        }[] | undefined;
    } | undefined>;
    removeDoc(docId: string): Promise<void>;
    addTab(title: string, content?: string, kind?: DocKind, options?: {
        notice?: string;
    }): Promise<{
        doc: DocRecord;
        tabId?: string;
    } | undefined>;
    renameTab(tabId: string, title: string): Promise<{
        doc: DocRecord;
        tabId?: string;
    } | undefined>;
    removeTab(tabId: string): Promise<{
        doc: DocRecord;
        tabId?: string;
    } | undefined>;
    addSuggestion(input: {
        cellRef?: string;
        oldText?: string;
        newText: string;
        occurrence?: number;
        reason?: string;
    }): Promise<{
        doc: DocRecord;
        suggestion: import("./doc-schema.js").DocSuggestion;
    } | undefined>;
    decideSuggestion(suggestionId: string, decision: "accept" | "reject"): Promise<{
        doc: DocRecord;
        suggestion: import("./doc-schema.js").DocSuggestion;
    } | undefined>;
    restoreVersion(revision: number): Promise<{
        id: string;
        sessionId: string;
        workspace: string | null;
        title: string;
        content: string;
        revision: number;
        createdBy: "assistant" | "user";
        lastEditedBy: "assistant" | "user";
        createdAt: number;
        updatedAt: number;
        comments: {
            id: string;
            quote: string;
            occurrence: number;
            author: "assistant" | "user";
            body: string;
            createdAt: number;
            updatedAt: number;
            status: "open" | "resolved";
            replies: {
                id: string;
                author: "assistant" | "user";
                body: string;
                createdAt: number;
                sentToAi?: boolean | undefined;
            }[];
            tabId?: string | undefined;
            anchor?: {
                type: "text" | "cell" | "range" | "node" | "edge" | "point";
                ref?: string | undefined;
                x?: number | undefined;
                y?: number | undefined;
            } | undefined;
            pendingForAi?: boolean | undefined;
        }[];
        kind?: "doc" | "sheet" | "board" | undefined;
        tabs?: {
            id: string;
            title: string;
            content: string;
            kind?: "doc" | "sheet" | "board" | undefined;
        }[] | undefined;
        sourcePath?: string | undefined;
        suggestions?: {
            id: string;
            oldText: string;
            newText: string;
            occurrence: number;
            author: "assistant" | "user";
            createdAt: number;
            updatedAt: number;
            status: "rejected" | "pending" | "accepted";
            tabId?: string | undefined;
            cellRef?: string | undefined;
            reason?: string | undefined;
        }[] | undefined;
        history?: {
            revision: number;
            title: string;
            content: string;
            author: "assistant" | "user";
            createdAt: number;
            kind?: "doc" | "sheet" | "board" | undefined;
            tabs?: {
                id: string;
                title: string;
                content: string;
                kind?: "doc" | "sheet" | "board" | undefined;
            }[] | undefined;
            summary?: string | undefined;
        }[] | undefined;
    } | undefined>;
    addComment(input: {
        quote: string;
        occurrence?: number;
        anchor?: DocCommentAnchor;
        body: string;
        sendToAi?: boolean;
    }): Promise<{
        doc: DocRecord;
        comment: import("./doc-schema.js").DocComment;
    } | undefined>;
    replyComment(input: {
        commentId: string;
        body: string;
        sendToAi?: boolean;
    }): Promise<{
        doc: DocRecord;
        comment: import("./doc-schema.js").DocComment;
    } | undefined>;
    setCommentStatus(commentId: string, status: "open" | "resolved"): Promise<void>;
    deleteComment(commentId: string): Promise<void>;
    loadWorkspaceFiles(): Promise<void>;
    importWorkspaceFile(relativePath: string): Promise<{
        id: string;
        sessionId: string;
        workspace: string | null;
        title: string;
        content: string;
        revision: number;
        createdBy: "assistant" | "user";
        lastEditedBy: "assistant" | "user";
        createdAt: number;
        updatedAt: number;
        comments: {
            id: string;
            quote: string;
            occurrence: number;
            author: "assistant" | "user";
            body: string;
            createdAt: number;
            updatedAt: number;
            status: "open" | "resolved";
            replies: {
                id: string;
                author: "assistant" | "user";
                body: string;
                createdAt: number;
                sentToAi?: boolean | undefined;
            }[];
            tabId?: string | undefined;
            anchor?: {
                type: "text" | "cell" | "range" | "node" | "edge" | "point";
                ref?: string | undefined;
                x?: number | undefined;
                y?: number | undefined;
            } | undefined;
            pendingForAi?: boolean | undefined;
        }[];
        kind?: "doc" | "sheet" | "board" | undefined;
        tabs?: {
            id: string;
            title: string;
            content: string;
            kind?: "doc" | "sheet" | "board" | undefined;
        }[] | undefined;
        sourcePath?: string | undefined;
        suggestions?: {
            id: string;
            oldText: string;
            newText: string;
            occurrence: number;
            author: "assistant" | "user";
            createdAt: number;
            updatedAt: number;
            status: "rejected" | "pending" | "accepted";
            tabId?: string | undefined;
            cellRef?: string | undefined;
            reason?: string | undefined;
        }[] | undefined;
        history?: {
            revision: number;
            title: string;
            content: string;
            author: "assistant" | "user";
            createdAt: number;
            kind?: "doc" | "sheet" | "board" | undefined;
            tabs?: {
                id: string;
                title: string;
                content: string;
                kind?: "doc" | "sheet" | "board" | undefined;
            }[] | undefined;
            summary?: string | undefined;
        }[] | undefined;
    } | undefined>;
    saveWorkspaceFile(relativePath: string): Promise<{
        doc: DocRecord;
        savedPath: string;
    } | undefined>;
    setNotice(notice: string): void;
    dispose(): void;
};
export type DocStore = ReturnType<typeof createDocStore>;
