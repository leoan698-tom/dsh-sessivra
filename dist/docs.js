import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { DOC_COMMENT_MAX, DOC_CONTENT_MAX, DOC_MAX_COMMENTS, DOC_MAX_HISTORY, DOC_MAX_REPLIES, DOC_MAX_SUGGESTIONS, DOC_MAX_TABS, DOC_QUOTE_MAX, DOC_TITLE_MAX, resolveDocKind, } from './doc-schema.js';
import { applySheetPatch, createStarterSheet, evaluateSheet, formatCellRef, parseCellRef, parseCsvToSheet, parseSheetContent, serializeSheetContent, sheetToCsv, sheetToMarkdownTable, } from './doc-sheet-formula.js';
import { applyBoardPatch, boardToMarkdownSummary, boardToMermaid, boardToSvg, createStarterBoard, parseBoardContent, parseMermaidToBoard, serializeBoardContent, } from './doc-board.js';
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'out', '.next', '.turbo', 'build', 'coverage']);
const MAX_WORKSPACE_FILES = 120;
const MAX_SCAN_DEPTH = 4;
const ALLOWED_IMPORT_EXT = new Set(['.md', '.markdown', '.mdx', '.txt', '.csv', '.tsv', '.mmd', '.mermaid']);
const ALLOWED_SAVE_EXT = new Set(['.md', '.markdown', '.mdx', '.txt', '.csv', '.tsv', '.mmd', '.mermaid', '.svg']);
function cloneDoc(doc) {
    return structuredClone(doc);
}
function makeSnapshot(doc, summary) {
    return {
        revision: doc.revision,
        title: doc.title,
        ...(doc.kind ? { kind: doc.kind } : {}),
        content: doc.content,
        ...(doc.tabs?.length ? { tabs: structuredClone(doc.tabs) } : {}),
        author: doc.lastEditedBy,
        ...(summary ? { summary: summary.slice(0, 300) } : {}),
        createdAt: doc.updatedAt,
    };
}
function pushHistory(doc, summary) {
    const existing = (doc.history ?? []).map(item => structuredClone(item));
    const snap = makeSnapshot(doc, summary);
    const filtered = existing.filter(item => item.revision !== snap.revision);
    filtered.push(snap);
    return filtered.slice(-DOC_MAX_HISTORY);
}
export function getDocTabContent(doc, tabId) {
    if (!tabId) {
        if (doc.tabs?.length)
            return { content: doc.tabs[0].content, tab: doc.tabs[0] };
        return { content: doc.content };
    }
    const found = doc.tabs?.find(t => t.id === tabId);
    if (!found)
        throw new Error('DOC_TAB_NOT_FOUND');
    return { content: found.content, tab: found };
}
function setDocTabContent(doc, nextContent, tabId) {
    if (tabId) {
        const target = doc.tabs?.find(t => t.id === tabId);
        if (!target)
            throw new Error('DOC_TAB_NOT_FOUND');
        target.content = nextContent;
        if (doc.tabs && doc.tabs[0]?.id === target.id) {
            doc.content = nextContent;
        }
        return;
    }
    doc.content = nextContent;
    if (doc.tabs?.length) {
        doc.tabs[0].content = nextContent;
    }
}
export function summarizeDoc(doc) {
    let openComments = 0;
    let pendingForAi = 0;
    for (const comment of doc.comments) {
        if (comment.status === 'open') {
            openComments += 1;
            if (comment.pendingForAi)
                pendingForAi += 1;
        }
    }
    const pendingSuggestions = (doc.suggestions ?? []).filter(s => s.status === 'pending').length;
    return {
        id: doc.id,
        sessionId: doc.sessionId,
        workspace: doc.workspace,
        title: doc.title,
        kind: resolveDocKind(doc),
        revision: doc.revision,
        createdBy: doc.createdBy,
        lastEditedBy: doc.lastEditedBy,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
        ...(doc.sourcePath ? { sourcePath: doc.sourcePath } : {}),
        openComments,
        pendingForAi,
        pendingSuggestions,
        tabCount: doc.tabs?.length ?? 1,
    };
}
export function applyTextEdits(source, edits) {
    let next = source;
    for (let i = 0; i < edits.length; i++) {
        const edit = edits[i];
        if (!edit.oldText)
            throw new Error(`DOC_EDIT_EMPTY_TARGET:${i}`);
        const targetOccurrence = edit.occurrence ?? 0;
        let from = 0;
        let matchIndex = -1;
        for (let seen = 0; seen <= targetOccurrence; seen++) {
            matchIndex = next.indexOf(edit.oldText, from);
            if (matchIndex === -1)
                break;
            from = matchIndex + edit.oldText.length;
        }
        if (matchIndex === -1)
            throw new Error(`DOC_EDIT_TARGET_NOT_FOUND:${i}`);
        next = next.slice(0, matchIndex) + edit.newText + next.slice(matchIndex + edit.oldText.length);
    }
    if (next.length > DOC_CONTENT_MAX)
        throw new Error('DOC_CONTENT_TOO_LARGE');
    return next;
}
function insideRoot(root, candidate) {
    const rel = relative(root, candidate);
    return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel) && !rel.split(sep).includes('..');
}
async function resolveSafeWorkspacePath(rootDir, relativePath, mustExist) {
    const cleaned = relativePath.trim().replace(/\\/g, '/');
    if (!cleaned || cleaned.startsWith('/') || isAbsolute(cleaned) || /^[a-zA-Z]:/.test(cleaned)) {
        throw new Error('DOC_PATH_MUST_BE_RELATIVE');
    }
    const rootReal = await realpath(rootDir);
    const candidate = resolve(rootReal, cleaned);
    if (!insideRoot(rootReal, candidate))
        throw new Error('DOC_PATH_OUTSIDE_WORKSPACE');
    if (mustExist) {
        const targetReal = await realpath(candidate);
        if (!insideRoot(rootReal, targetReal))
            throw new Error('DOC_PATH_OUTSIDE_WORKSPACE');
        return { abs: targetReal, rel: relative(rootReal, targetReal).replace(/\\/g, '/') };
    }
    let ancestor = dirname(candidate);
    while (ancestor !== rootReal) {
        try {
            const ancestorReal = await realpath(ancestor);
            if (ancestorReal !== rootReal && !insideRoot(rootReal, ancestorReal))
                throw new Error('DOC_PATH_OUTSIDE_WORKSPACE');
            break;
        }
        catch (error) {
            if (error?.code !== 'ENOENT')
                throw error;
            const parent = dirname(ancestor);
            if (parent === ancestor)
                throw new Error('DOC_PATH_OUTSIDE_WORKSPACE');
            ancestor = parent;
        }
    }
    return { abs: candidate, rel: relative(rootReal, candidate).replace(/\\/g, '/') };
}
export class DocsService {
    store;
    now;
    queue = Promise.resolve();
    closed = false;
    constructor(store, now = Date.now) {
        this.store = store;
        this.now = now;
    }
    serialize(work) {
        const run = this.queue.then(async () => {
            if (this.closed)
                throw new Error('DOC_SERVICE_CLOSED');
            return work();
        });
        this.queue = run.then(() => undefined, () => undefined);
        return run;
    }
    async close() {
        this.closed = true;
        await this.queue;
    }
    state() {
        const current = this.store.read();
        return { docs: { ...current.docs } };
    }
    list(options) {
        const docs = Object.values(this.store.read().docs);
        const filtered = options?.sessionId && !options.includeAll
            ? docs.filter(doc => doc.sessionId === options.sessionId)
            : docs;
        return filtered.map(summarizeDoc).sort((a, b) => b.updatedAt - a.updatedAt);
    }
    get(docId) {
        const doc = this.store.read().docs[docId];
        if (!doc)
            throw new Error('DOC_NOT_FOUND');
        return cloneDoc(doc);
    }
    create(input) {
        return this.serialize(async () => {
            const title = input.title.trim();
            if (!title || title.length > DOC_TITLE_MAX)
                throw new Error('DOC_INVALID_TITLE');
            const rootKind = input.kind ?? 'doc';
            const defaultContentFor = (kind, rawContent) => {
                if (kind === 'sheet' && !rawContent.trim())
                    return serializeSheetContent(createStarterSheet());
                if (kind === 'board' && !rawContent.trim())
                    return serializeBoardContent(createStarterBoard());
                return rawContent;
            };
            let tabs;
            let content = defaultContentFor(rootKind, input.content ?? '');
            if (input.tabs?.length) {
                tabs = input.tabs.slice(0, DOC_MAX_TABS).map((tab, idx) => {
                    const tabKind = tab.kind ?? rootKind;
                    const tabTitle = tab.title.trim() || `页签 ${idx + 1}`;
                    const tabContent = defaultContentFor(tabKind, tab.content);
                    if (tabContent.length > DOC_CONTENT_MAX)
                        throw new Error('DOC_CONTENT_TOO_LARGE');
                    return {
                        id: `tab-${randomUUID().slice(0, 8)}`,
                        title: tabTitle.slice(0, 120),
                        ...(tabKind !== 'doc' ? { kind: tabKind } : {}),
                        content: tabContent,
                    };
                });
                content = tabs[0].content;
            }
            if (content.length > DOC_CONTENT_MAX)
                throw new Error('DOC_CONTENT_TOO_LARGE');
            const effectiveKind = tabs?.[0]?.kind ?? rootKind;
            const ts = this.now();
            const id = `doc-${randomUUID().slice(0, 12)}`;
            const defaultTabId = tabs?.[0]?.id;
            const comments = (input.comments ?? []).slice(0, DOC_MAX_COMMENTS).map(entry => ({
                id: `cmt-${randomUUID().slice(0, 10)}`,
                ...(entry.tabId ? { tabId: entry.tabId } : defaultTabId ? { tabId: defaultTabId } : {}),
                quote: entry.quote.slice(0, DOC_QUOTE_MAX),
                occurrence: Math.max(0, entry.occurrence ?? 0),
                ...(entry.anchor ? { anchor: entry.anchor } : {}),
                author: input.author,
                body: entry.body.trim().slice(0, DOC_COMMENT_MAX),
                createdAt: ts,
                updatedAt: ts,
                status: 'open',
                replies: [],
            }));
            const record = {
                id,
                sessionId: input.sessionId,
                workspace: input.workspace,
                title,
                ...(effectiveKind !== 'doc' ? { kind: effectiveKind } : {}),
                content,
                ...(tabs ? { tabs } : {}),
                revision: 1,
                createdBy: input.author,
                lastEditedBy: input.author,
                createdAt: ts,
                updatedAt: ts,
                ...(input.sourcePath ? { sourcePath: input.sourcePath } : {}),
                comments,
                suggestions: [],
                history: [],
            };
            const next = this.state();
            next.docs[id] = record;
            await this.store.write(next);
            return cloneDoc(record);
        });
    }
    update(input) {
        return this.serialize(async () => {
            const next = this.state();
            const existing = next.docs[input.docId];
            if (!existing)
                throw new Error('DOC_NOT_FOUND');
            if (existing.revision !== input.expectedRevision) {
                throw new Error(`DOC_REVISION_CONFLICT:expected=${input.expectedRevision}:actual=${existing.revision}`);
            }
            if (input.content !== undefined && input.edits?.length) {
                throw new Error('DOC_UPDATE_AMBIGUOUS_CONTENT_AND_EDITS');
            }
            const title = input.title !== undefined ? input.title.trim() : existing.title;
            if (!title || title.length > DOC_TITLE_MAX)
                throw new Error('DOC_INVALID_TITLE');
            const doc = cloneDoc(existing);
            const { content: currentContent } = getDocTabContent(doc, input.tabId);
            let nextContent = currentContent;
            if (input.content !== undefined) {
                if (input.content.length > DOC_CONTENT_MAX)
                    throw new Error('DOC_CONTENT_TOO_LARGE');
                nextContent = input.content;
            }
            else if (input.edits?.length) {
                nextContent = applyTextEdits(currentContent, input.edits);
            }
            let commentRemapped = false;
            let suggestionRemapped = false;
            if (input.rowRemap?.length) {
                const primaryTabId = doc.tabs?.[0]?.id;
                const targetTabId = doc.tabs?.length ? (input.tabId ?? primaryTabId) : undefined;
                doc.comments = doc.comments.map(comment => {
                    if (targetTabId && (comment.tabId ?? primaryTabId) !== targetTabId)
                        return comment;
                    const ref = comment.anchor?.ref;
                    if (!ref)
                        return comment;
                    const coord = parseCellRef(ref);
                    if (!coord)
                        return comment;
                    const newRow = input.rowRemap[coord.row];
                    if (newRow === undefined || newRow === coord.row)
                        return comment;
                    const oldRef = formatCellRef(coord.col, coord.row);
                    const newRef = formatCellRef(coord.col, newRow);
                    commentRemapped = true;
                    const nextQuote = comment.quote.startsWith(`${oldRef} `) || comment.quote.startsWith(`${oldRef}:`)
                        ? `${newRef}${comment.quote.slice(oldRef.length)}`
                        : comment.quote;
                    return {
                        ...comment,
                        quote: nextQuote,
                        anchor: { ...comment.anchor, ref: newRef },
                    };
                });
                if (doc.suggestions?.length) {
                    doc.suggestions = doc.suggestions.map(suggestion => {
                        if (suggestion.status !== 'pending' || !suggestion.cellRef)
                            return suggestion;
                        if (targetTabId && (suggestion.tabId ?? primaryTabId) !== targetTabId)
                            return suggestion;
                        const coord = parseCellRef(suggestion.cellRef);
                        if (!coord)
                            return suggestion;
                        const newRow = input.rowRemap[coord.row];
                        if (newRow === undefined || newRow === coord.row)
                            return suggestion;
                        suggestionRemapped = true;
                        return {
                            ...suggestion,
                            cellRef: formatCellRef(coord.col, newRow),
                        };
                    });
                }
            }
            const changed = title !== existing.title || nextContent !== currentContent || commentRemapped || suggestionRemapped;
            const history = changed ? pushHistory(existing, input.summary ?? (input.author === 'assistant' ? 'AI 更新文档' : '编辑文档')) : existing.history ?? [];
            const ts = this.now();
            doc.title = title;
            setDocTabContent(doc, nextContent, input.tabId);
            doc.revision = existing.revision + 1;
            doc.lastEditedBy = input.author;
            doc.updatedAt = ts;
            doc.history = history;
            next.docs[existing.id] = doc;
            await this.store.write(next);
            return cloneDoc(doc);
        });
    }
    patchSheet(input) {
        return this.serialize(async () => {
            const next = this.state();
            const existing = next.docs[input.docId];
            if (!existing)
                throw new Error('DOC_NOT_FOUND');
            if (existing.revision !== input.expectedRevision) {
                throw new Error(`DOC_REVISION_CONFLICT:expected=${input.expectedRevision}:actual=${existing.revision}`);
            }
            const kind = resolveDocKind(existing, input.tabId);
            if (kind !== 'sheet')
                throw new Error('DOC_NOT_A_SHEET');
            const doc = cloneDoc(existing);
            const { content: currentContent } = getDocTabContent(doc, input.tabId);
            const parsed = parseSheetContent(currentContent);
            const patched = applySheetPatch(parsed, input.patch);
            const nextContent = serializeSheetContent(patched);
            if (nextContent.length > DOC_CONTENT_MAX)
                throw new Error('DOC_CONTENT_TOO_LARGE');
            const title = input.title !== undefined ? input.title.trim() : existing.title;
            if (!title || title.length > DOC_TITLE_MAX)
                throw new Error('DOC_INVALID_TITLE');
            doc.history = pushHistory(existing, input.summary ?? (input.author === 'assistant' ? 'AI 更新表格' : '编辑表格'));
            doc.title = title;
            setDocTabContent(doc, nextContent, input.tabId);
            doc.revision = existing.revision + 1;
            doc.lastEditedBy = input.author;
            doc.updatedAt = this.now();
            next.docs[existing.id] = doc;
            await this.store.write(next);
            return cloneDoc(doc);
        });
    }
    patchBoard(input) {
        return this.serialize(async () => {
            const next = this.state();
            const existing = next.docs[input.docId];
            if (!existing)
                throw new Error('DOC_NOT_FOUND');
            if (existing.revision !== input.expectedRevision) {
                throw new Error(`DOC_REVISION_CONFLICT:expected=${input.expectedRevision}:actual=${existing.revision}`);
            }
            const kind = resolveDocKind(existing, input.tabId);
            if (kind !== 'board')
                throw new Error('DOC_NOT_A_BOARD');
            const doc = cloneDoc(existing);
            const { content: currentContent } = getDocTabContent(doc, input.tabId);
            const parsed = parseBoardContent(currentContent);
            const patched = applyBoardPatch(parsed, input.patch);
            const nextContent = serializeBoardContent(patched);
            if (nextContent.length > DOC_CONTENT_MAX)
                throw new Error('DOC_CONTENT_TOO_LARGE');
            const title = input.title !== undefined ? input.title.trim() : existing.title;
            if (!title || title.length > DOC_TITLE_MAX)
                throw new Error('DOC_INVALID_TITLE');
            doc.history = pushHistory(existing, input.summary ?? (input.author === 'assistant' ? 'AI 更新白板' : '编辑白板'));
            doc.title = title;
            setDocTabContent(doc, nextContent, input.tabId);
            doc.revision = existing.revision + 1;
            doc.lastEditedBy = input.author;
            doc.updatedAt = this.now();
            next.docs[existing.id] = doc;
            await this.store.write(next);
            return cloneDoc(doc);
        });
    }
    remove(docId) {
        return this.serialize(async () => {
            const next = this.state();
            if (!next.docs[docId])
                throw new Error('DOC_NOT_FOUND');
            delete next.docs[docId];
            await this.store.write(next);
            return { deleted: true, docId };
        });
    }
    manageTab(input) {
        return this.serialize(async () => {
            const next = this.state();
            const existing = next.docs[input.docId];
            if (!existing)
                throw new Error('DOC_NOT_FOUND');
            const doc = cloneDoc(existing);
            if (!doc.tabs?.length) {
                const rootKind = doc.kind ?? 'doc';
                const firstTabId = `tab-${randomUUID().slice(0, 8)}`;
                doc.tabs = [
                    {
                        id: firstTabId,
                        title: rootKind === 'sheet' ? '表格 1' : rootKind === 'board' ? '白板 1' : '正文',
                        ...(rootKind !== 'doc' ? { kind: rootKind } : {}),
                        content: doc.content,
                    },
                ];
                doc.comments = doc.comments.map(c => (c.tabId ? c : { ...c, tabId: firstTabId }));
                if (doc.suggestions?.length) {
                    doc.suggestions = doc.suggestions.map(s => (s.tabId ? s : { ...s, tabId: firstTabId }));
                }
            }
            const history = pushHistory(existing, `页签操作：${input.action}`);
            let activeTabId;
            if (input.action === 'add') {
                if (doc.tabs.length >= DOC_MAX_TABS)
                    throw new Error('DOC_TAB_LIMIT_REACHED');
                const tabKind = input.kind ?? 'doc';
                const tabTitle = (input.title ?? '').trim() ||
                    (tabKind === 'sheet' ? `表格 ${doc.tabs.length + 1}` : tabKind === 'board' ? `白板 ${doc.tabs.length + 1}` : `页签 ${doc.tabs.length + 1}`);
                const rawTabContent = input.content ?? '';
                const tabContent = tabKind === 'sheet' && !rawTabContent.trim()
                    ? serializeSheetContent(createStarterSheet())
                    : tabKind === 'board' && !rawTabContent.trim()
                        ? serializeBoardContent(createStarterBoard())
                        : rawTabContent;
                if (tabContent.length > DOC_CONTENT_MAX)
                    throw new Error('DOC_CONTENT_TOO_LARGE');
                const created = {
                    id: `tab-${randomUUID().slice(0, 8)}`,
                    title: tabTitle.slice(0, 120),
                    ...(tabKind !== 'doc' ? { kind: tabKind } : {}),
                    content: tabContent,
                };
                doc.tabs.push(created);
                activeTabId = created.id;
            }
            else if (input.action === 'rename') {
                const target = doc.tabs.find(t => t.id === input.tabId);
                if (!target)
                    throw new Error('DOC_TAB_NOT_FOUND');
                const tabTitle = (input.title ?? '').trim();
                if (!tabTitle)
                    throw new Error('DOC_INVALID_TAB_TITLE');
                target.title = tabTitle.slice(0, 120);
                activeTabId = target.id;
            }
            else if (input.action === 'remove') {
                if (doc.tabs.length <= 1)
                    throw new Error('DOC_CANNOT_REMOVE_LAST_TAB');
                const before = doc.tabs.length;
                doc.tabs = doc.tabs.filter(t => t.id !== input.tabId);
                if (doc.tabs.length === before)
                    throw new Error('DOC_TAB_NOT_FOUND');
                doc.content = doc.tabs[0].content;
                if (doc.tabs[0].kind && doc.tabs[0].kind !== 'doc')
                    doc.kind = doc.tabs[0].kind;
                else
                    delete doc.kind;
                activeTabId = doc.tabs[0].id;
            }
            const ts = this.now();
            doc.revision = existing.revision + 1;
            doc.lastEditedBy = input.author;
            doc.updatedAt = ts;
            doc.history = history;
            next.docs[doc.id] = doc;
            await this.store.write(next);
            return { doc: cloneDoc(doc), tabId: activeTabId };
        });
    }
    addSuggestion(input) {
        return this.serialize(async () => {
            const next = this.state();
            const existing = next.docs[input.docId];
            if (!existing)
                throw new Error('DOC_NOT_FOUND');
            const currentSuggestions = existing.suggestions ?? [];
            if (currentSuggestions.length >= DOC_MAX_SUGGESTIONS)
                throw new Error('DOC_SUGGESTION_LIMIT_REACHED');
            if (input.newText.length > DOC_CONTENT_MAX)
                throw new Error('DOC_CONTENT_TOO_LARGE');
            const { content: targetContent } = getDocTabContent(existing, input.tabId);
            let normalizedCellRef;
            let resolvedOldText;
            if (input.cellRef) {
                if (resolveDocKind(existing, input.tabId) !== 'sheet')
                    throw new Error('DOC_NOT_A_SHEET');
                const coord = parseCellRef(input.cellRef.trim());
                if (!coord)
                    throw new Error('DOC_INVALID_CELL_REF');
                const sheet = parseSheetContent(targetContent);
                const col = sheet.columns[coord.col];
                const row = sheet.rows[coord.row];
                if (!col || !row)
                    throw new Error('DOC_INVALID_CELL_REF');
                const currentCellRaw = row.cells[col.id] ?? '';
                if (input.oldText !== undefined && input.oldText !== currentCellRaw) {
                    throw new Error('DOC_TEXT_NOT_FOUND');
                }
                normalizedCellRef = formatCellRef(coord.col, coord.row);
                resolvedOldText = input.oldText ?? currentCellRaw;
            }
            else {
                resolvedOldText = input.oldText ?? '';
                if (!resolvedOldText || resolvedOldText.length > DOC_CONTENT_MAX)
                    throw new Error('DOC_INVALID_SUGGESTION');
                // Verify oldText currently exists in the targeted tab/content
                applyTextEdits(targetContent, [{ oldText: resolvedOldText, newText: input.newText, occurrence: input.occurrence }]);
            }
            const ts = this.now();
            const suggestion = {
                id: `sug-${randomUUID().slice(0, 10)}`,
                ...(input.tabId ? { tabId: input.tabId } : {}),
                ...(normalizedCellRef ? { cellRef: normalizedCellRef } : {}),
                oldText: resolvedOldText,
                newText: input.newText,
                occurrence: Math.max(0, input.occurrence ?? 0),
                ...(input.reason?.trim() ? { reason: input.reason.trim().slice(0, DOC_COMMENT_MAX) } : {}),
                author: input.author,
                createdAt: ts,
                updatedAt: ts,
                status: 'pending',
            };
            const doc = cloneDoc(existing);
            doc.suggestions = [...currentSuggestions.map(s => structuredClone(s)), suggestion];
            doc.revision = existing.revision + 1;
            doc.lastEditedBy = input.author;
            doc.updatedAt = ts;
            next.docs[doc.id] = doc;
            await this.store.write(next);
            return { doc: cloneDoc(doc), suggestion: structuredClone(suggestion) };
        });
    }
    decideSuggestion(input) {
        return this.serialize(async () => {
            const next = this.state();
            const existing = next.docs[input.docId];
            if (!existing)
                throw new Error('DOC_NOT_FOUND');
            const doc = cloneDoc(existing);
            const list = doc.suggestions ?? [];
            const target = list.find(s => s.id === input.suggestionId);
            if (!target)
                throw new Error('DOC_SUGGESTION_NOT_FOUND');
            if (target.status !== 'pending')
                throw new Error('DOC_SUGGESTION_ALREADY_DECIDED');
            const ts = this.now();
            if (input.decision === 'accept') {
                const { content: currentContent } = getDocTabContent(doc, target.tabId);
                if (target.cellRef) {
                    const sheet = parseSheetContent(currentContent);
                    const patched = applySheetPatch(sheet, { setCells: [{ ref: target.cellRef, value: target.newText }] });
                    const applied = serializeSheetContent(patched);
                    if (applied.length > DOC_CONTENT_MAX)
                        throw new Error('DOC_CONTENT_TOO_LARGE');
                    doc.history = pushHistory(existing, `接受表格修订 ${target.cellRef}${target.reason ? `：${target.reason}` : ''}`);
                    setDocTabContent(doc, applied, target.tabId);
                }
                else {
                    const applied = applyTextEdits(currentContent, [
                        { oldText: target.oldText, newText: target.newText, occurrence: target.occurrence },
                    ]);
                    doc.history = pushHistory(existing, `接受修订建议${target.reason ? `：${target.reason}` : ''}`);
                    setDocTabContent(doc, applied, target.tabId);
                }
                target.status = 'accepted';
            }
            else {
                target.status = 'rejected';
            }
            target.updatedAt = ts;
            doc.revision = existing.revision + 1;
            doc.lastEditedBy = input.author;
            doc.updatedAt = ts;
            next.docs[doc.id] = doc;
            await this.store.write(next);
            return { doc: cloneDoc(doc), suggestion: structuredClone(target) };
        });
    }
    restoreVersion(input) {
        return this.serialize(async () => {
            const next = this.state();
            const existing = next.docs[input.docId];
            if (!existing)
                throw new Error('DOC_NOT_FOUND');
            const snap = (existing.history ?? []).find(item => item.revision === input.revision);
            if (!snap)
                throw new Error('DOC_VERSION_NOT_FOUND');
            const ts = this.now();
            const doc = cloneDoc(existing);
            doc.history = pushHistory(existing, `恢复到历史版本 v${input.revision}`);
            doc.title = snap.title;
            if (snap.kind && snap.kind !== 'doc')
                doc.kind = snap.kind;
            else
                delete doc.kind;
            doc.content = snap.content;
            if (snap.tabs?.length) {
                doc.tabs = structuredClone(snap.tabs);
            }
            else {
                delete doc.tabs;
            }
            doc.revision = existing.revision + 1;
            doc.lastEditedBy = input.author;
            doc.updatedAt = ts;
            next.docs[doc.id] = doc;
            await this.store.write(next);
            return cloneDoc(doc);
        });
    }
    addComment(input) {
        return this.serialize(async () => {
            const next = this.state();
            const existing = next.docs[input.docId];
            if (!existing)
                throw new Error('DOC_NOT_FOUND');
            if (existing.comments.length >= DOC_MAX_COMMENTS)
                throw new Error('DOC_COMMENT_LIMIT_REACHED');
            const body = input.body.trim();
            if (!body || body.length > DOC_COMMENT_MAX)
                throw new Error('DOC_INVALID_COMMENT');
            if (!input.quote || input.quote.length > DOC_QUOTE_MAX)
                throw new Error('DOC_INVALID_QUOTE');
            const ts = this.now();
            const comment = {
                id: `cmt-${randomUUID().slice(0, 10)}`,
                ...(input.tabId ? { tabId: input.tabId } : {}),
                quote: input.quote,
                occurrence: Math.max(0, input.occurrence ?? 0),
                ...(input.anchor ? { anchor: input.anchor } : {}),
                author: input.author,
                body,
                createdAt: ts,
                updatedAt: ts,
                status: 'open',
                replies: [],
                ...(input.author === 'user' && input.sendToAi ? { pendingForAi: true } : {}),
            };
            const updated = {
                ...cloneDoc(existing),
                revision: existing.revision + 1,
                lastEditedBy: input.author,
                updatedAt: ts,
                comments: [...existing.comments.map(c => structuredClone(c)), comment],
            };
            next.docs[existing.id] = updated;
            await this.store.write(next);
            return { doc: cloneDoc(updated), comment: structuredClone(comment) };
        });
    }
    replyComment(input) {
        return this.serialize(async () => {
            const next = this.state();
            const existing = next.docs[input.docId];
            if (!existing)
                throw new Error('DOC_NOT_FOUND');
            const body = input.body.trim();
            if (!body || body.length > DOC_COMMENT_MAX)
                throw new Error('DOC_INVALID_COMMENT');
            const ts = this.now();
            const doc = cloneDoc(existing);
            const target = doc.comments.find(c => c.id === input.commentId);
            if (!target)
                throw new Error('DOC_COMMENT_NOT_FOUND');
            if (target.replies.length >= DOC_MAX_REPLIES)
                throw new Error('DOC_REPLY_LIMIT_REACHED');
            target.replies.push({
                id: `rep-${randomUUID().slice(0, 10)}`,
                author: input.author,
                body,
                createdAt: ts,
                ...(input.sendToAi ? { sentToAi: true } : {}),
            });
            target.updatedAt = ts;
            if (input.author === 'assistant') {
                delete target.pendingForAi;
                if (input.resolve)
                    target.status = 'resolved';
            }
            else if (input.sendToAi) {
                target.pendingForAi = true;
                target.status = 'open';
            }
            doc.revision += 1;
            doc.lastEditedBy = input.author;
            doc.updatedAt = ts;
            next.docs[doc.id] = doc;
            await this.store.write(next);
            return { doc: cloneDoc(doc), comment: structuredClone(target) };
        });
    }
    setCommentStatus(input) {
        return this.serialize(async () => {
            const next = this.state();
            const existing = next.docs[input.docId];
            if (!existing)
                throw new Error('DOC_NOT_FOUND');
            const ts = this.now();
            const doc = cloneDoc(existing);
            const target = doc.comments.find(c => c.id === input.commentId);
            if (!target)
                throw new Error('DOC_COMMENT_NOT_FOUND');
            target.status = input.status;
            target.updatedAt = ts;
            if (input.status === 'resolved')
                delete target.pendingForAi;
            doc.revision += 1;
            doc.lastEditedBy = input.author;
            doc.updatedAt = ts;
            next.docs[doc.id] = doc;
            await this.store.write(next);
            return { doc: cloneDoc(doc), comment: structuredClone(target) };
        });
    }
    deleteComment(input) {
        return this.serialize(async () => {
            const next = this.state();
            const existing = next.docs[input.docId];
            if (!existing)
                throw new Error('DOC_NOT_FOUND');
            const ts = this.now();
            const doc = cloneDoc(existing);
            const before = doc.comments.length;
            doc.comments = doc.comments.filter(c => c.id !== input.commentId);
            if (doc.comments.length === before)
                throw new Error('DOC_COMMENT_NOT_FOUND');
            doc.revision += 1;
            doc.lastEditedBy = 'user';
            doc.updatedAt = ts;
            next.docs[doc.id] = doc;
            await this.store.write(next);
            return cloneDoc(doc);
        });
    }
    async listWorkspaceMarkdown(workspaceDir) {
        if (!workspaceDir)
            return [];
        let rootReal;
        try {
            rootReal = await realpath(workspaceDir);
        }
        catch {
            return [];
        }
        const found = [];
        const walk = async (dir, depth) => {
            if (depth > MAX_SCAN_DEPTH || found.length >= MAX_WORKSPACE_FILES)
                return;
            let entries;
            try {
                entries = await readdir(dir, { withFileTypes: true });
            }
            catch {
                return;
            }
            for (const entry of entries) {
                if (found.length >= MAX_WORKSPACE_FILES)
                    break;
                if (entry.name.startsWith('.') && entry.name !== '.github')
                    continue;
                const full = resolve(dir, entry.name);
                if (entry.isDirectory()) {
                    if (!SKIP_DIRS.has(entry.name))
                        await walk(full, depth + 1);
                }
                else if (entry.isFile() && ALLOWED_IMPORT_EXT.has(extname(entry.name).toLowerCase())) {
                    found.push(relative(rootReal, full).replace(/\\/g, '/'));
                }
            }
        };
        await walk(rootReal, 0);
        return found.sort();
    }
    async importWorkspaceFile(input) {
        if (!input.workspaceDir)
            throw new Error('DOC_WORKSPACE_REQUIRED');
        const resolved = await resolveSafeWorkspacePath(input.workspaceDir, input.relativePath, true);
        const ext = extname(resolved.abs).toLowerCase();
        if (!ALLOWED_IMPORT_EXT.has(ext))
            throw new Error('DOC_UNSUPPORTED_FILE_TYPE');
        const info = await stat(resolved.abs);
        if (!info.isFile())
            throw new Error('DOC_NOT_A_FILE');
        if (info.size > DOC_CONTENT_MAX)
            throw new Error('DOC_FILE_TOO_LARGE');
        const rawContent = await readFile(resolved.abs, 'utf8');
        const title = basename(resolved.rel, ext) || basename(resolved.rel);
        const isCsv = ext === '.csv' || ext === '.tsv';
        const isMermaid = ext === '.mmd' || ext === '.mermaid';
        const content = isCsv
            ? serializeSheetContent(parseCsvToSheet(rawContent))
            : isMermaid
                ? serializeBoardContent(parseMermaidToBoard(rawContent))
                : rawContent;
        return this.create({
            sessionId: input.sessionId,
            workspace: input.workspaceDir,
            title,
            ...(isCsv ? { kind: 'sheet' } : isMermaid ? { kind: 'board' } : {}),
            content,
            author: 'user',
            sourcePath: resolved.rel,
        });
    }
    async saveWorkspaceFile(input) {
        const existing = this.get(input.docId);
        const root = input.workspaceDir ?? existing.workspace;
        if (!root)
            throw new Error('DOC_WORKSPACE_REQUIRED');
        const activeKind = resolveDocKind(existing, input.tabId);
        const raw = input.relativePath.trim();
        const defaultExt = activeKind === 'sheet' ? '.csv' : activeKind === 'board' ? '.svg' : '.md';
        const targetPath = extname(raw) ? raw : `${raw}${defaultExt}`;
        const resolved = await resolveSafeWorkspacePath(root, targetPath, false);
        const ext = extname(resolved.abs).toLowerCase();
        if (!ALLOWED_SAVE_EXT.has(ext))
            throw new Error('DOC_UNSUPPORTED_FILE_TYPE');
        const { content } = getDocTabContent(existing, input.tabId);
        let outText = content;
        if (activeKind === 'sheet') {
            const sheet = parseSheetContent(content);
            const evaluated = evaluateSheet(sheet);
            outText =
                ext === '.csv' || ext === '.tsv'
                    ? sheetToCsv(sheet, evaluated)
                    : `# ${existing.title}\n\n${sheetToMarkdownTable(sheet, evaluated)}\n`;
        }
        else if (activeKind === 'board') {
            const board = parseBoardContent(content);
            outText =
                ext === '.svg'
                    ? boardToSvg(board, { title: existing.title })
                    : ext === '.mmd' || ext === '.mermaid'
                        ? `${boardToMermaid(board)}\n`
                        : `# ${existing.title}\n\n${boardToMarkdownSummary(board)}\n`;
        }
        await mkdir(dirname(resolved.abs), { recursive: true });
        await writeFile(resolved.abs, outText, 'utf8');
        const updated = await this.serialize(async () => {
            const next = this.state();
            const latest = next.docs[input.docId];
            if (!latest)
                throw new Error('DOC_NOT_FOUND');
            const copy = cloneDoc(latest);
            copy.sourcePath = resolved.rel;
            copy.workspace = root;
            next.docs[copy.id] = copy;
            await this.store.write(next);
            return cloneDoc(copy);
        });
        return { doc: updated, savedPath: resolved.rel };
    }
    promptSnapshot(sessionId) {
        const docs = Object.values(this.store.read().docs)
            .filter(doc => doc.sessionId === sessionId)
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .slice(0, 8);
        if (!docs.length)
            return '';
        const lines = ['Current session collaborative docs (Sessivra Docs):'];
        for (const doc of docs) {
            const open = doc.comments.filter(c => c.status === 'open');
            const pending = open.filter(c => c.pendingForAi);
            const pendingSuggestions = (doc.suggestions ?? []).filter(s => s.status === 'pending');
            const tabsInfo = doc.tabs?.length
                ? `, tabs: ${doc.tabs.map(t => `${t.title}(${t.id}${t.kind ? `:${t.kind}` : ''})`).join(', ')}`
                : '';
            const docKind = resolveDocKind(doc);
            lines.push(`- [${doc.id}] [${docKind}] "${doc.title}" (rev ${doc.revision}${tabsInfo}${doc.sourcePath ? `, file: ${doc.sourcePath}` : ''}, open comments: ${open.length}${pending.length ? `, awaiting AI reply: ${pending.length}` : ''}${pendingSuggestions.length ? `, pending suggestions: ${pendingSuggestions.length}` : ''})`);
            for (const comment of open.slice(0, 6)) {
                const latest = comment.replies.at(-1);
                const tail = latest ? `latest(${latest.author}): ${latest.body.slice(0, 140)}` : `${comment.author}: ${comment.body.slice(0, 140)}`;
                const anchorInfo = comment.anchor?.ref
                    ? ` anchor=${comment.anchor.type === 'node' || comment.anchor.type === 'edge' ? `${comment.anchor.type}:${comment.anchor.ref.replace(/^(?:node|edge):/, '')}` : comment.anchor.ref}`
                    : '';
                lines.push(`  * comment[${comment.id}]${comment.pendingForAi ? ' [NEEDS_AI_REPLY]' : ''}${anchorInfo} quote="${comment.quote.slice(0, 80)}" -> ${tail}`);
            }
        }
        return lines.join('\n');
    }
}
