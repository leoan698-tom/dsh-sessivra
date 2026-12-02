import { z } from 'zod';
import { workspace } from './core.js';
import { docManageTabInput } from './doc-contract.js';
import { DOC_COMMENT_MAX, DOC_CONTENT_MAX, DOC_MAX_TABS, DOC_QUOTE_MAX, DOC_TITLE_MAX, docDomainSpec, resolveDocKind, } from './doc-schema.js';
import { SHEET_CELL_MAX, SHEET_MAX_COLS, SHEET_MAX_ROWS, createDefaultSheet, evaluateSheet, parseCellRef, parseRangeRef, parseSheetContent, serializeSheetContent, sheetCellAlignSchema, sheetCellFormatSchema, sheetToMarkdownTable, } from './doc-sheet-formula.js';
import { BOARD_MAX_EDGES, BOARD_MAX_NODES, BOARD_TEXT_MAX, BOARD_TITLE_MAX, boardAutoLayoutSchema, boardColorSchema, boardEdgeCurveSchema, boardEdgeStyleSchema, boardNodeTypeSchema, boardToMarkdownSummary, boardToMermaid, createDefaultBoard, parseBoardContent, serializeBoardContent, } from './doc-board.js';
import { DocsService, getDocTabContent } from './docs.js';
import { SessivraDocsRemote } from './doc-service.js';
import { persistWithContentionRetry } from './storage-write.js';
const id = z.string().trim().min(1).max(160);
const title = z.string().trim().min(1).max(DOC_TITLE_MAX);
const tabTitle = z.string().trim().min(1).max(120);
const content = z.string().max(DOC_CONTENT_MAX);
const quote = z.string().min(1).max(DOC_QUOTE_MAX);
const commentBody = z.string().trim().min(1).max(DOC_COMMENT_MAX);
const anchorRefSchema = z.string().trim().min(1).max(160);
export function anchorFromRef(ref) {
    const clean = ref?.trim();
    if (!clean)
        return undefined;
    const nodeMatch = clean.match(/^node:(.+)$/i);
    if (nodeMatch && nodeMatch[1].trim()) {
        return { type: 'node', ref: nodeMatch[1].trim() };
    }
    const edgeMatch = clean.match(/^edge:(.+)$/i);
    if (edgeMatch && edgeMatch[1].trim()) {
        return { type: 'edge', ref: edgeMatch[1].trim() };
    }
    const pointMatch = clean.match(/^point:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/i);
    if (pointMatch) {
        return { type: 'point', ref: clean, x: Number(pointMatch[1]), y: Number(pointMatch[2]) };
    }
    if (clean.includes(':') && parseRangeRef(clean)) {
        return { type: 'range', ref: clean.toUpperCase() };
    }
    if (parseCellRef(clean)) {
        return { type: 'cell', ref: clean.toUpperCase() };
    }
    return { type: 'text', ref: clean };
}
const docRules = `Sessivra Docs, Sheets & Whiteboard (collaborative side-by-side workspace):
- When the user asks for a proposal, spec, plan, report, or any substantial document that benefits from side-by-side editing and review, create or update a collaborative document with doc_create / doc_update instead of dumping the entire document into chat.
- When the user asks for a spreadsheet, budget, schedule, comparison matrix, cost breakdown, or data table with formulas, set kind="sheet" in doc_create (passing sheet={ columns, rows }) or add a sheet tab via doc_manage_tab(kind="sheet"). Supported formulas: =SUM(B1:B5), =AVERAGE(...), =MIN(...), =MAX(...), =COUNT(...), =IF(...), =ROUND(...), arithmetic & A1 references (rows are 1-based: B1 is row 1 column B).
- Use doc_sheet_patch to incrementally update cells (setCells: [{ ref: "B4", value: "=B2*C2" }]), appendRows, deleteRowIndices, or upsertColumns instead of rewriting full sheet JSON.
- When the user asks for an architecture diagram, system flowchart, brainstorming canvas, sticky-note board, or state/process map, set kind="board" in doc_create (passing board={ nodes, edges, autoLayout: "lr" | "tb" } or board={ mermaid }) or add a board tab via doc_manage_tab(kind="board"). You can omit x/y coordinates when adding nodes and set autoLayout="lr" or "tb" to arrange nodes cleanly without overlaps.
- Use doc_board_patch to incrementally add/update/remove whiteboard nodes and edges (upsertNodes, removeNodeIds, upsertEdges, removeEdgeIds, autoLayout) instead of rewriting full board JSON.
- For multi-part projects (e.g. proposal + budget sheet + architecture board), combine doc, sheet, and board tabs inside one document via tabs in doc_create or doc_manage_tab.
- Keep your chat reply concise: summarize what you wrote or changed and point out key open questions for the user to review in the doc/sheet/board pane.
- Whenever you make an uncertain assumption or want user confirmation on a specific sentence, rule, spreadsheet cell, or whiteboard node/edge, call doc_comment with an exact quote (and anchorRef like "B4" for sheet cells, "node:n-1" or "edge:e-1" for whiteboard items) so the user sees a highlight and margin comment they can reply to directly.
- When the user asks for proposed edits / tracked changes on a doc or spreadsheet cell, use doc_suggest (passing oldText -> newText for Markdown docs, or cellRef + newText for sheet cells) instead of direct overwrite so the user can review the diff and Accept or Reject each suggestion.
- Before calling doc_update, doc_sheet_patch, or doc_board_patch, make sure you have the latest expectedRevision (call doc_read if the user may have edited the doc or after a conflict).
- When the user sends feedback from a doc/sheet/board comment (referencing docId and commentId), apply the requested edit with doc_update / doc_sheet_patch / doc_board_patch and reply inside that thread using doc_reply_comment (set resolve=true when addressed).`;
const SUPPORTED_SCHEMA_KEYS = new Set([
    'type',
    'oneOf',
    'properties',
    'required',
    'additionalProperties',
    'items',
    'enum',
    'const',
    'title',
    'description',
    'default',
]);
function sanitizeToolSchema(node) {
    if (Array.isArray(node))
        return node.map(sanitizeToolSchema);
    if (!node || typeof node !== 'object')
        return node;
    const src = node;
    const out = {};
    for (const [key, value] of Object.entries(src)) {
        if (!SUPPORTED_SCHEMA_KEYS.has(key) || value === undefined)
            continue;
        if (key === 'properties' && value && typeof value === 'object' && !Array.isArray(value)) {
            const props = {};
            for (const [propName, propSchema] of Object.entries(value)) {
                props[propName] = sanitizeToolSchema(propSchema);
            }
            out.properties = props;
        }
        else if (key === 'items' || key === 'oneOf' || (key === 'additionalProperties' && typeof value === 'object')) {
            out[key] = sanitizeToolSchema(value);
        }
        else {
            out[key] = value;
        }
    }
    return out;
}
export async function installDocs(ctx, isForeign) {
    const domain = await ctx.storageDomain.open(docDomainSpec);
    const docs = new DocsService({
        read: () => domain.global.get(),
        write: state => persistWithContentionRetry(() => domain.global.set(state)),
    });
    new SessivraDocsRemote(ctx, docs);
    ctx.effect(() => async () => {
        await docs.close();
        await domain.close();
    });
    const caller = (agent) => {
        if (!agent)
            throw new Error('CALLER_REQUIRED');
        if (isForeign(agent))
            throw new Error('SUPERAGENT_OWNS_SESSION');
        return agent;
    };
    const register = (name, description, schema, execute) => {
        const parameters = sanitizeToolSchema(JSON.parse(JSON.stringify(z.toJSONSchema(schema, { target: 'draft-7' }))));
        ctx.tools.register({
            name,
            description,
            parameters,
            output: { schema: {}, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
            execute: async (raw, exec) => {
                exec.signal.throwIfAborted();
                if (exec.agent && isForeign(exec.agent))
                    throw new Error('SUPERAGENT_OWNS_SESSION');
                return execute(schema.parse(raw), exec);
            },
        });
    };
    register('doc_list', 'List collaborative documents in the current session (or across all sessions when includeAll=true). Returns document IDs, titles, revisions, tab counts, and open comment/suggestion counts.', z.object({ includeAll: z.boolean().optional() }).strict(), async (args, exec) => {
        const agent = caller(exec.agent);
        return { docs: docs.list({ sessionId: agent.id, includeAll: args.includeAll }) };
    });
    const boardNodeInputSchema = z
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
        .strict();
    const boardEdgeInputSchema = z
        .object({
        id: z.string().min(1).max(80).optional(),
        from: z.string().min(1).max(80),
        to: z.string().min(1).max(80),
        label: z.string().max(BOARD_TITLE_MAX).optional(),
        style: boardEdgeStyleSchema.optional(),
        curve: boardEdgeCurveSchema.optional(),
    })
        .strict();
    register('doc_create', 'Create a new collaborative Markdown document (kind="doc"), interactive formula spreadsheet (kind="sheet"), or visual whiteboard (kind="board") displayed side-by-side in the user\'s Doc pane. Supports optional multi-tab structure and initial margin comments.', z
        .object({
        title,
        kind: z.enum(['doc', 'sheet', 'board']).optional(),
        content: content.default(''),
        sheet: z
            .object({
            columns: z.array(tabTitle).min(1).max(SHEET_MAX_COLS),
            rows: z.array(z.array(z.string().max(SHEET_CELL_MAX)).max(SHEET_MAX_COLS)).max(SHEET_MAX_ROWS).optional(),
        })
            .strict()
            .optional(),
        board: z
            .object({
            nodes: z.array(boardNodeInputSchema).max(BOARD_MAX_NODES).optional(),
            edges: z.array(boardEdgeInputSchema).max(BOARD_MAX_EDGES).optional(),
            mermaid: z.string().max(DOC_CONTENT_MAX).optional(),
            autoLayout: boardAutoLayoutSchema.optional(),
        })
            .strict()
            .optional(),
        tabs: z
            .array(z.object({ title: tabTitle, kind: z.enum(['doc', 'sheet', 'board']).optional(), content }).strict())
            .max(DOC_MAX_TABS)
            .optional(),
        comments: z
            .array(z
            .object({
            quote,
            occurrence: z.number().int().min(0).optional(),
            anchorRef: anchorRefSchema.optional(),
            body: commentBody,
        })
            .strict())
            .max(20)
            .optional(),
    })
        .strict(), async (args, exec) => {
        const agent = caller(exec.agent);
        const effectiveKind = args.sheet ? 'sheet' : args.board ? 'board' : args.kind;
        const effectiveContent = args.sheet
            ? serializeSheetContent(createDefaultSheet(args.sheet))
            : args.board
                ? serializeBoardContent(createDefaultBoard(args.board))
                : args.content;
        const comments = args.comments?.map(entry => {
            const anchor = anchorFromRef(entry.anchorRef);
            return {
                quote: entry.quote,
                ...(entry.occurrence !== undefined ? { occurrence: entry.occurrence } : {}),
                ...(anchor ? { anchor } : {}),
                body: entry.body,
            };
        });
        const doc = await docs.create({
            sessionId: agent.id,
            workspace: workspace(agent.session.header.cwd),
            title: args.title,
            ...(effectiveKind ? { kind: effectiveKind } : {}),
            content: effectiveContent,
            tabs: args.tabs,
            author: 'assistant',
            ...(comments ? { comments } : {}),
        });
        return {
            id: doc.id,
            title: doc.title,
            kind: doc.kind ?? 'doc',
            revision: doc.revision,
            openComments: doc.comments.length,
            ...(doc.tabs ? { tabs: doc.tabs.map(t => ({ id: t.id, title: t.title, kind: t.kind ?? 'doc' })) } : {}),
        };
    });
    register('doc_read', 'Read the full title, kind, content, tabs, current revision, inline comments, pending suggestions, and version history summary of a collaborative document, sheet, or whiteboard (includes evaluatedMarkdown for sheets and boards).', z.object({ docId: id }).strict(), async (args, exec) => {
        caller(exec.agent);
        const doc = docs.get(args.docId);
        const rootKind = resolveDocKind(doc);
        const hasStructuredTab = rootKind === 'sheet' ||
            rootKind === 'board' ||
            Boolean(doc.tabs?.some(t => t.kind === 'sheet' || t.kind === 'board'));
        let evaluatedMarkdown;
        if (hasStructuredTab) {
            if (doc.tabs?.length) {
                const parts = [];
                for (const t of doc.tabs) {
                    const k = t.kind ?? doc.kind ?? 'doc';
                    if (k === 'sheet') {
                        const parsed = parseSheetContent(t.content);
                        parts.push(`### ${t.title}\n\n${sheetToMarkdownTable(parsed, evaluateSheet(parsed))}`);
                    }
                    else if (k === 'board') {
                        parts.push(`### ${t.title}\n\n${boardToMarkdownSummary(parseBoardContent(t.content))}`);
                    }
                }
                if (parts.length)
                    evaluatedMarkdown = parts.join('\n\n');
            }
            else if (rootKind === 'sheet') {
                const parsed = parseSheetContent(doc.content);
                evaluatedMarkdown = sheetToMarkdownTable(parsed, evaluateSheet(parsed));
            }
            else if (rootKind === 'board') {
                evaluatedMarkdown = boardToMarkdownSummary(parseBoardContent(doc.content));
            }
        }
        return {
            ...doc,
            ...(evaluatedMarkdown !== undefined ? { evaluatedMarkdown } : {}),
            history: (doc.history ?? []).map(h => ({
                revision: h.revision,
                title: h.title,
                author: h.author,
                ...(h.summary ? { summary: h.summary } : {}),
                createdAt: h.createdAt,
            })),
        };
    });
    register('doc_update', 'Update a collaborative document (or a specific tabId). Pass expectedRevision from the latest doc_create/doc_read/doc_update. Provide either targeted edits ([{ oldText, newText, occurrence? }]) for local changes, or full content for a full rewrite, and optionally a new title and summary.', z
        .object({
        docId: id,
        expectedRevision: z.number().int().positive(),
        tabId: id.optional(),
        title: title.optional(),
        content: content.optional(),
        summary: z.string().max(300).optional(),
        edits: z
            .array(z
            .object({
            oldText: z.string().min(1).max(DOC_CONTENT_MAX),
            newText: z.string().max(DOC_CONTENT_MAX),
            occurrence: z.number().int().min(0).optional(),
        })
            .strict())
            .min(1)
            .max(40)
            .optional(),
    })
        .strict(), async (args, exec) => {
        caller(exec.agent);
        const updated = await docs.update({
            docId: args.docId,
            expectedRevision: args.expectedRevision,
            author: 'assistant',
            tabId: args.tabId,
            title: args.title,
            content: args.content,
            edits: args.edits,
            summary: args.summary,
        });
        return { id: updated.id, title: updated.title, revision: updated.revision, updatedAt: updated.updatedAt };
    });
    register('doc_suggest', 'Propose a non-destructive tracked-change suggestion on a collaborative doc (oldText -> newText) or spreadsheet cell (cellRef + newText, optional oldText) so the user can review the diff and explicitly Accept or Reject it.', z
        .object({
        docId: id,
        tabId: id.optional(),
        cellRef: z.string().trim().min(1).max(16).optional(),
        oldText: z.string().max(DOC_CONTENT_MAX).optional(),
        newText: content,
        occurrence: z.number().int().min(0).optional(),
        reason: z.string().max(DOC_COMMENT_MAX).optional(),
    })
        .strict(), async (args, exec) => {
        caller(exec.agent);
        const result = await docs.addSuggestion({
            docId: args.docId,
            author: 'assistant',
            tabId: args.tabId,
            cellRef: args.cellRef,
            oldText: args.oldText,
            newText: args.newText,
            occurrence: args.occurrence,
            reason: args.reason,
        });
        return { docId: result.doc.id, revision: result.doc.revision, suggestion: result.suggestion };
    });
    register('doc_sheet_patch', 'Incrementally update a collaborative spreadsheet (set cells by A1 ref, append rows, delete 1-based row indices, or upsert/delete columns). Pass expectedRevision from the latest doc_create/doc_read/doc_sheet_patch.', z
        .object({
        docId: id,
        expectedRevision: z.number().int().positive(),
        tabId: id.optional(),
        title: title.optional(),
        summary: z.string().max(300).optional(),
        upsertColumns: z
            .array(z
            .object({
            id: z.string().min(1).max(64).optional(),
            index: z.number().int().min(0).max(SHEET_MAX_COLS - 1).optional(),
            title: tabTitle,
            width: z.number().int().min(60).max(600).optional(),
            align: sheetCellAlignSchema.optional(),
            format: sheetCellFormatSchema.optional(),
        })
            .strict())
            .max(SHEET_MAX_COLS)
            .optional(),
        deleteColumnIds: z.array(z.string().min(1).max(64)).max(SHEET_MAX_COLS).optional(),
        setCells: z
            .array(z
            .object({
            ref: z.string().trim().min(2).max(16),
            value: z.string().max(SHEET_CELL_MAX),
        })
            .strict())
            .max(SHEET_MAX_ROWS)
            .optional(),
        appendRows: z.array(z.array(z.string().max(SHEET_CELL_MAX)).max(SHEET_MAX_COLS)).max(200).optional(),
        deleteRowIndices: z.array(z.number().int().min(1).max(SHEET_MAX_ROWS)).max(200).optional(),
    })
        .strict(), async (args, exec) => {
        caller(exec.agent);
        const updated = await docs.patchSheet({
            docId: args.docId,
            expectedRevision: args.expectedRevision,
            author: 'assistant',
            tabId: args.tabId,
            title: args.title,
            summary: args.summary,
            patch: {
                upsertColumns: args.upsertColumns,
                deleteColumnIds: args.deleteColumnIds,
                setCells: args.setCells,
                appendRows: args.appendRows,
                deleteRowIndices: args.deleteRowIndices,
            },
        });
        const { content: tabContent } = getDocTabContent(updated, args.tabId);
        const sheet = parseSheetContent(tabContent);
        return {
            id: updated.id,
            title: updated.title,
            revision: updated.revision,
            rowCount: sheet.rows.length,
            columnCount: sheet.columns.length,
            previewMarkdown: sheetToMarkdownTable(sheet, evaluateSheet(sheet)),
        };
    });
    register('doc_board_patch', 'Incrementally update a collaborative whiteboard (upsertNodes, removeNodeIds, upsertEdges, removeEdgeIds, autoLayout="lr"|"tb"|"grid"). Coordinates x/y are optional when autoLayout is used. Pass expectedRevision from the latest doc_create/doc_read/doc_board_patch.', z
        .object({
        docId: id,
        expectedRevision: z.number().int().positive(),
        tabId: id.optional(),
        title: title.optional(),
        summary: z.string().max(300).optional(),
        upsertNodes: z.array(boardNodeInputSchema).max(BOARD_MAX_NODES).optional(),
        removeNodeIds: z.array(z.string().min(1).max(80)).max(BOARD_MAX_NODES).optional(),
        upsertEdges: z.array(boardEdgeInputSchema).max(BOARD_MAX_EDGES).optional(),
        removeEdgeIds: z.array(z.string().min(1).max(80)).max(BOARD_MAX_EDGES).optional(),
        autoLayout: boardAutoLayoutSchema.optional(),
    })
        .strict(), async (args, exec) => {
        caller(exec.agent);
        const updated = await docs.patchBoard({
            docId: args.docId,
            expectedRevision: args.expectedRevision,
            author: 'assistant',
            tabId: args.tabId,
            title: args.title,
            summary: args.summary,
            patch: {
                upsertNodes: args.upsertNodes,
                removeNodeIds: args.removeNodeIds,
                upsertEdges: args.upsertEdges,
                removeEdgeIds: args.removeEdgeIds,
                autoLayout: args.autoLayout,
            },
        });
        const { content: tabContent } = getDocTabContent(updated, args.tabId);
        const board = parseBoardContent(tabContent);
        return {
            id: updated.id,
            title: updated.title,
            revision: updated.revision,
            nodeCount: board.nodes.length,
            edgeCount: board.edges.length,
            previewMermaid: boardToMermaid(board, 'LR'),
        };
    });
    register('doc_manage_tab', 'Add, rename, or remove a tab inside a collaborative document. Pass action="add" (requires title, optional kind="doc"|"sheet"|"board" and content), action="rename" (requires tabId and title), or action="remove" (requires tabId).', z
        .object({
        docId: id,
        action: z.enum(['add', 'rename', 'remove']),
        tabId: id.optional(),
        title: tabTitle.optional(),
        kind: z.enum(['doc', 'sheet', 'board']).optional(),
        content: content.optional(),
    })
        .strict(), async (args, exec) => {
        caller(exec.agent);
        const parsed = docManageTabInput.parse(args);
        const result = await docs.manageTab({ ...parsed, author: 'assistant' });
        return {
            docId: result.doc.id,
            revision: result.doc.revision,
            ...(result.tabId ? { tabId: result.tabId } : {}),
            ...(result.doc.tabs ? { tabs: result.doc.tabs.map(t => ({ id: t.id, title: t.title, kind: t.kind ?? 'doc' })) } : {}),
        };
    });
    register('doc_comment', 'Highlight an exact text quote (or cell ref like "B4", or whiteboard node/edge ref like "node:n-1" / "edge:e-1") inside a collaborative document, sheet, or whiteboard and post an inline margin comment asking the user a clarifying question.', z
        .object({
        docId: id,
        tabId: id.optional(),
        quote,
        occurrence: z.number().int().min(0).optional(),
        anchorRef: anchorRefSchema.optional(),
        body: commentBody,
    })
        .strict(), async (args, exec) => {
        caller(exec.agent);
        const anchor = anchorFromRef(args.anchorRef);
        const result = await docs.addComment({
            docId: args.docId,
            author: 'assistant',
            tabId: args.tabId,
            quote: args.quote,
            occurrence: args.occurrence,
            ...(anchor ? { anchor } : {}),
            body: args.body,
        });
        return { docId: result.doc.id, revision: result.doc.revision, comment: result.comment };
    });
    register('doc_reply_comment', 'Reply to an inline comment thread on a collaborative document. Set resolve=true if the user\'s feedback has been fully addressed.', z
        .object({
        docId: id,
        commentId: id,
        body: commentBody,
        resolve: z.boolean().optional(),
    })
        .strict(), async (args, exec) => {
        caller(exec.agent);
        const result = await docs.replyComment({
            docId: args.docId,
            commentId: args.commentId,
            author: 'assistant',
            body: args.body,
            resolve: args.resolve,
        });
        return { docId: result.doc.id, revision: result.doc.revision, comment: result.comment };
    });
    register('doc_resolve_comment', 'Mark an inline comment thread as resolved or reopen it.', z
        .object({
        docId: id,
        commentId: id,
        status: z.enum(['open', 'resolved']),
    })
        .strict(), async (args, exec) => {
        caller(exec.agent);
        const result = await docs.setCommentStatus({
            docId: args.docId,
            commentId: args.commentId,
            author: 'assistant',
            status: args.status,
        });
        return { docId: result.doc.id, revision: result.doc.revision, comment: result.comment };
    });
    ctx.inject(['systemPrompt'], c => {
        c.effect(() => c.systemPrompt.section({
            name: 'sessivra-docs-rules',
            order: 2820,
            interpolate: false,
            text: ({ agent }) => (agent && isForeign(agent) ? '' : docRules),
        }));
        c.effect(() => c.systemPrompt.context({
            name: 'sessivra-current-docs',
            order: 135,
            required: false,
            interpolate: false,
            text: ({ agent }) => (agent && !isForeign(agent) ? docs.promptSnapshot(agent.id) : ''),
        }));
    });
    return docs;
}
