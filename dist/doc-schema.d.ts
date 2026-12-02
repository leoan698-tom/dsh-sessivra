import { z } from 'zod';
export declare const DOC_CONTENT_MAX = 200000;
export declare const DOC_TITLE_MAX = 200;
export declare const DOC_COMMENT_MAX = 4000;
export declare const DOC_QUOTE_MAX = 1000;
export declare const DOC_MAX_COMMENTS = 200;
export declare const DOC_MAX_REPLIES = 64;
export declare const DOC_MAX_TABS = 16;
export declare const DOC_MAX_SUGGESTIONS = 100;
export declare const DOC_MAX_HISTORY = 30;
export declare const docAuthorSchema: z.ZodEnum<{
    assistant: "assistant";
    user: "user";
}>;
export type DocAuthor = z.infer<typeof docAuthorSchema>;
export declare const docKindSchema: z.ZodEnum<{
    doc: "doc";
    sheet: "sheet";
    board: "board";
}>;
export type DocKind = z.infer<typeof docKindSchema>;
export declare const docCommentAnchorSchema: z.ZodObject<{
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
}, z.core.$strict>;
export type DocCommentAnchor = z.infer<typeof docCommentAnchorSchema>;
export declare const docTabSchema: z.ZodObject<{
    id: z.ZodString;
    title: z.ZodString;
    kind: z.ZodOptional<z.ZodEnum<{
        doc: "doc";
        sheet: "sheet";
        board: "board";
    }>>;
    content: z.ZodString;
}, z.core.$strict>;
export type DocTab = z.infer<typeof docTabSchema>;
export declare const docSuggestionSchema: z.ZodObject<{
    id: z.ZodString;
    tabId: z.ZodOptional<z.ZodString>;
    cellRef: z.ZodOptional<z.ZodString>;
    oldText: z.ZodString;
    newText: z.ZodString;
    occurrence: z.ZodDefault<z.ZodNumber>;
    reason: z.ZodOptional<z.ZodString>;
    author: z.ZodEnum<{
        assistant: "assistant";
        user: "user";
    }>;
    createdAt: z.ZodNumber;
    updatedAt: z.ZodNumber;
    status: z.ZodEnum<{
        rejected: "rejected";
        pending: "pending";
        accepted: "accepted";
    }>;
}, z.core.$strict>;
export type DocSuggestion = z.infer<typeof docSuggestionSchema>;
export declare const docVersionSnapshotSchema: z.ZodObject<{
    revision: z.ZodNumber;
    title: z.ZodString;
    kind: z.ZodOptional<z.ZodEnum<{
        doc: "doc";
        sheet: "sheet";
        board: "board";
    }>>;
    content: z.ZodString;
    tabs: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        title: z.ZodString;
        kind: z.ZodOptional<z.ZodEnum<{
            doc: "doc";
            sheet: "sheet";
            board: "board";
        }>>;
        content: z.ZodString;
    }, z.core.$strict>>>;
    author: z.ZodEnum<{
        assistant: "assistant";
        user: "user";
    }>;
    summary: z.ZodOptional<z.ZodString>;
    createdAt: z.ZodNumber;
}, z.core.$strict>;
export type DocVersionSnapshot = z.infer<typeof docVersionSnapshotSchema>;
export declare const docCommentReplySchema: z.ZodObject<{
    id: z.ZodString;
    author: z.ZodEnum<{
        assistant: "assistant";
        user: "user";
    }>;
    body: z.ZodString;
    createdAt: z.ZodNumber;
    sentToAi: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export type DocCommentReply = z.infer<typeof docCommentReplySchema>;
export declare const docCommentSchema: z.ZodObject<{
    id: z.ZodString;
    tabId: z.ZodOptional<z.ZodString>;
    quote: z.ZodString;
    occurrence: z.ZodDefault<z.ZodNumber>;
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
    author: z.ZodEnum<{
        assistant: "assistant";
        user: "user";
    }>;
    body: z.ZodString;
    createdAt: z.ZodNumber;
    updatedAt: z.ZodNumber;
    status: z.ZodEnum<{
        open: "open";
        resolved: "resolved";
    }>;
    replies: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        author: z.ZodEnum<{
            assistant: "assistant";
            user: "user";
        }>;
        body: z.ZodString;
        createdAt: z.ZodNumber;
        sentToAi: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>>;
    pendingForAi: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export type DocComment = z.infer<typeof docCommentSchema>;
export declare const docRecordSchema: z.ZodObject<{
    id: z.ZodString;
    sessionId: z.ZodString;
    workspace: z.ZodNullable<z.ZodString>;
    title: z.ZodString;
    kind: z.ZodOptional<z.ZodEnum<{
        doc: "doc";
        sheet: "sheet";
        board: "board";
    }>>;
    content: z.ZodString;
    tabs: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        title: z.ZodString;
        kind: z.ZodOptional<z.ZodEnum<{
            doc: "doc";
            sheet: "sheet";
            board: "board";
        }>>;
        content: z.ZodString;
    }, z.core.$strict>>>;
    revision: z.ZodNumber;
    createdBy: z.ZodEnum<{
        assistant: "assistant";
        user: "user";
    }>;
    lastEditedBy: z.ZodEnum<{
        assistant: "assistant";
        user: "user";
    }>;
    createdAt: z.ZodNumber;
    updatedAt: z.ZodNumber;
    sourcePath: z.ZodOptional<z.ZodString>;
    comments: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        tabId: z.ZodOptional<z.ZodString>;
        quote: z.ZodString;
        occurrence: z.ZodDefault<z.ZodNumber>;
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
        author: z.ZodEnum<{
            assistant: "assistant";
            user: "user";
        }>;
        body: z.ZodString;
        createdAt: z.ZodNumber;
        updatedAt: z.ZodNumber;
        status: z.ZodEnum<{
            open: "open";
            resolved: "resolved";
        }>;
        replies: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            author: z.ZodEnum<{
                assistant: "assistant";
                user: "user";
            }>;
            body: z.ZodString;
            createdAt: z.ZodNumber;
            sentToAi: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strict>>;
        pendingForAi: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>>;
    suggestions: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        tabId: z.ZodOptional<z.ZodString>;
        cellRef: z.ZodOptional<z.ZodString>;
        oldText: z.ZodString;
        newText: z.ZodString;
        occurrence: z.ZodDefault<z.ZodNumber>;
        reason: z.ZodOptional<z.ZodString>;
        author: z.ZodEnum<{
            assistant: "assistant";
            user: "user";
        }>;
        createdAt: z.ZodNumber;
        updatedAt: z.ZodNumber;
        status: z.ZodEnum<{
            rejected: "rejected";
            pending: "pending";
            accepted: "accepted";
        }>;
    }, z.core.$strict>>>;
    history: z.ZodOptional<z.ZodArray<z.ZodObject<{
        revision: z.ZodNumber;
        title: z.ZodString;
        kind: z.ZodOptional<z.ZodEnum<{
            doc: "doc";
            sheet: "sheet";
            board: "board";
        }>>;
        content: z.ZodString;
        tabs: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            title: z.ZodString;
            kind: z.ZodOptional<z.ZodEnum<{
                doc: "doc";
                sheet: "sheet";
                board: "board";
            }>>;
            content: z.ZodString;
        }, z.core.$strict>>>;
        author: z.ZodEnum<{
            assistant: "assistant";
            user: "user";
        }>;
        summary: z.ZodOptional<z.ZodString>;
        createdAt: z.ZodNumber;
    }, z.core.$strict>>>;
}, z.core.$strict>;
export type DocRecord = z.infer<typeof docRecordSchema>;
export declare function resolveDocKind(doc: Pick<DocRecord, 'kind' | 'tabs'> | undefined, tabId?: string): DocKind;
export declare const docStateSchema: z.ZodObject<{
    docs: z.ZodRecord<z.ZodString, z.ZodObject<{
        id: z.ZodString;
        sessionId: z.ZodString;
        workspace: z.ZodNullable<z.ZodString>;
        title: z.ZodString;
        kind: z.ZodOptional<z.ZodEnum<{
            doc: "doc";
            sheet: "sheet";
            board: "board";
        }>>;
        content: z.ZodString;
        tabs: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            title: z.ZodString;
            kind: z.ZodOptional<z.ZodEnum<{
                doc: "doc";
                sheet: "sheet";
                board: "board";
            }>>;
            content: z.ZodString;
        }, z.core.$strict>>>;
        revision: z.ZodNumber;
        createdBy: z.ZodEnum<{
            assistant: "assistant";
            user: "user";
        }>;
        lastEditedBy: z.ZodEnum<{
            assistant: "assistant";
            user: "user";
        }>;
        createdAt: z.ZodNumber;
        updatedAt: z.ZodNumber;
        sourcePath: z.ZodOptional<z.ZodString>;
        comments: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            tabId: z.ZodOptional<z.ZodString>;
            quote: z.ZodString;
            occurrence: z.ZodDefault<z.ZodNumber>;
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
            author: z.ZodEnum<{
                assistant: "assistant";
                user: "user";
            }>;
            body: z.ZodString;
            createdAt: z.ZodNumber;
            updatedAt: z.ZodNumber;
            status: z.ZodEnum<{
                open: "open";
                resolved: "resolved";
            }>;
            replies: z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                author: z.ZodEnum<{
                    assistant: "assistant";
                    user: "user";
                }>;
                body: z.ZodString;
                createdAt: z.ZodNumber;
                sentToAi: z.ZodOptional<z.ZodBoolean>;
            }, z.core.$strict>>;
            pendingForAi: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strict>>;
        suggestions: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            tabId: z.ZodOptional<z.ZodString>;
            cellRef: z.ZodOptional<z.ZodString>;
            oldText: z.ZodString;
            newText: z.ZodString;
            occurrence: z.ZodDefault<z.ZodNumber>;
            reason: z.ZodOptional<z.ZodString>;
            author: z.ZodEnum<{
                assistant: "assistant";
                user: "user";
            }>;
            createdAt: z.ZodNumber;
            updatedAt: z.ZodNumber;
            status: z.ZodEnum<{
                rejected: "rejected";
                pending: "pending";
                accepted: "accepted";
            }>;
        }, z.core.$strict>>>;
        history: z.ZodOptional<z.ZodArray<z.ZodObject<{
            revision: z.ZodNumber;
            title: z.ZodString;
            kind: z.ZodOptional<z.ZodEnum<{
                doc: "doc";
                sheet: "sheet";
                board: "board";
            }>>;
            content: z.ZodString;
            tabs: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                title: z.ZodString;
                kind: z.ZodOptional<z.ZodEnum<{
                    doc: "doc";
                    sheet: "sheet";
                    board: "board";
                }>>;
                content: z.ZodString;
            }, z.core.$strict>>>;
            author: z.ZodEnum<{
                assistant: "assistant";
                user: "user";
            }>;
            summary: z.ZodOptional<z.ZodString>;
            createdAt: z.ZodNumber;
        }, z.core.$strict>>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type DocState = z.infer<typeof docStateSchema>;
export declare const docDomainSpec: {
    name: string;
    version: number;
    tables: {};
    global: {
        schema: z.ZodObject<{
            docs: z.ZodRecord<z.ZodString, z.ZodObject<{
                id: z.ZodString;
                sessionId: z.ZodString;
                workspace: z.ZodNullable<z.ZodString>;
                title: z.ZodString;
                kind: z.ZodOptional<z.ZodEnum<{
                    doc: "doc";
                    sheet: "sheet";
                    board: "board";
                }>>;
                content: z.ZodString;
                tabs: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    title: z.ZodString;
                    kind: z.ZodOptional<z.ZodEnum<{
                        doc: "doc";
                        sheet: "sheet";
                        board: "board";
                    }>>;
                    content: z.ZodString;
                }, z.core.$strict>>>;
                revision: z.ZodNumber;
                createdBy: z.ZodEnum<{
                    assistant: "assistant";
                    user: "user";
                }>;
                lastEditedBy: z.ZodEnum<{
                    assistant: "assistant";
                    user: "user";
                }>;
                createdAt: z.ZodNumber;
                updatedAt: z.ZodNumber;
                sourcePath: z.ZodOptional<z.ZodString>;
                comments: z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    tabId: z.ZodOptional<z.ZodString>;
                    quote: z.ZodString;
                    occurrence: z.ZodDefault<z.ZodNumber>;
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
                    author: z.ZodEnum<{
                        assistant: "assistant";
                        user: "user";
                    }>;
                    body: z.ZodString;
                    createdAt: z.ZodNumber;
                    updatedAt: z.ZodNumber;
                    status: z.ZodEnum<{
                        open: "open";
                        resolved: "resolved";
                    }>;
                    replies: z.ZodArray<z.ZodObject<{
                        id: z.ZodString;
                        author: z.ZodEnum<{
                            assistant: "assistant";
                            user: "user";
                        }>;
                        body: z.ZodString;
                        createdAt: z.ZodNumber;
                        sentToAi: z.ZodOptional<z.ZodBoolean>;
                    }, z.core.$strict>>;
                    pendingForAi: z.ZodOptional<z.ZodBoolean>;
                }, z.core.$strict>>;
                suggestions: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    tabId: z.ZodOptional<z.ZodString>;
                    cellRef: z.ZodOptional<z.ZodString>;
                    oldText: z.ZodString;
                    newText: z.ZodString;
                    occurrence: z.ZodDefault<z.ZodNumber>;
                    reason: z.ZodOptional<z.ZodString>;
                    author: z.ZodEnum<{
                        assistant: "assistant";
                        user: "user";
                    }>;
                    createdAt: z.ZodNumber;
                    updatedAt: z.ZodNumber;
                    status: z.ZodEnum<{
                        rejected: "rejected";
                        pending: "pending";
                        accepted: "accepted";
                    }>;
                }, z.core.$strict>>>;
                history: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    revision: z.ZodNumber;
                    title: z.ZodString;
                    kind: z.ZodOptional<z.ZodEnum<{
                        doc: "doc";
                        sheet: "sheet";
                        board: "board";
                    }>>;
                    content: z.ZodString;
                    tabs: z.ZodOptional<z.ZodArray<z.ZodObject<{
                        id: z.ZodString;
                        title: z.ZodString;
                        kind: z.ZodOptional<z.ZodEnum<{
                            doc: "doc";
                            sheet: "sheet";
                            board: "board";
                        }>>;
                        content: z.ZodString;
                    }, z.core.$strict>>>;
                    author: z.ZodEnum<{
                        assistant: "assistant";
                        user: "user";
                    }>;
                    summary: z.ZodOptional<z.ZodString>;
                    createdAt: z.ZodNumber;
                }, z.core.$strict>>>;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        initial: {
            docs: {};
        };
    };
};
