import type { Context } from '@deepseek-ai/cordis';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type { DocsService } from './docs.js';
export declare class SessivraDocsRemote extends TypertRemoteService {
    private docs;
    constructor(ctx: Context, docs: DocsService);
    private owner;
    private resolveWorkspace;
    list(raw?: unknown): {
        docs: import("./docs.js").DocSummary[];
    };
    get(docId: string): {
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
    };
    create(raw: unknown): Promise<{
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
    }>;
    update(raw: unknown): Promise<{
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
    }>;
    patchSheet(raw: unknown): Promise<{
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
    }>;
    patchBoard(raw: unknown): Promise<{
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
    }>;
    deleteDoc(docId: string): Promise<{
        deleted: true;
        docId: string;
    }>;
    manageTab(raw: unknown): Promise<{
        doc: import("./doc-schema.js").DocRecord;
        tabId?: string;
    }>;
    addSuggestion(raw: unknown): Promise<{
        doc: import("./doc-schema.js").DocRecord;
        suggestion: import("./doc-schema.js").DocSuggestion;
    }>;
    decideSuggestion(raw: unknown): Promise<{
        doc: import("./doc-schema.js").DocRecord;
        suggestion: import("./doc-schema.js").DocSuggestion;
    }>;
    restoreVersion(raw: unknown): Promise<{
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
    }>;
    addComment(raw: unknown): Promise<{
        doc: import("./doc-schema.js").DocRecord;
        comment: import("./doc-schema.js").DocComment;
    }>;
    replyComment(raw: unknown): Promise<{
        doc: import("./doc-schema.js").DocRecord;
        comment: import("./doc-schema.js").DocComment;
    }>;
    setCommentStatus(raw: unknown): Promise<{
        doc: import("./doc-schema.js").DocRecord;
        comment: import("./doc-schema.js").DocComment;
    }>;
    deleteComment(raw: unknown): Promise<{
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
    }>;
    listWorkspaceFiles(raw: unknown): Promise<{
        workspace: string | null;
        files: string[];
    }>;
    importWorkspaceFile(raw: unknown): Promise<{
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
    }>;
    saveWorkspaceFile(raw: unknown): Promise<{
        doc: import("./doc-schema.js").DocRecord;
        savedPath: string;
    }>;
}
