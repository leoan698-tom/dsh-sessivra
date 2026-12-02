async function unwrap(promise) {
    const res = await promise;
    if (!res.ok)
        throw new Error(res.error.message);
    return res.value;
}
export function clampDocRatio(ratio) {
    return Number.isFinite(ratio) ? Math.max(0.25, Math.min(0.75, ratio)) : 0.48;
}
function resolveActiveTabId(doc, currentTabId) {
    if (!doc?.tabs?.length)
        return undefined;
    if (currentTabId && doc.tabs.some(t => t.id === currentTabId))
        return currentTabId;
    return doc.tabs[0].id;
}
export function createDocStore(api, options) {
    const pollMs = options?.pollMs ?? 2500;
    let state = {
        open: false,
        fullscreen: false,
        widthRatio: 0.48,
        mode: 'rich',
        showComments: true,
        rightPanel: 'comments',
        docs: [],
        loading: false,
        saving: false,
        workspaceFiles: [],
    };
    const listeners = new Set();
    const seenAssistantRevisions = new Map();
    const seededSessions = new Set();
    let disposed = false;
    let pollTimer;
    let refreshSeq = 0;
    const emit = () => {
        for (const listener of listeners)
            listener();
    };
    const patch = (next) => {
        state = { ...state, ...next };
        emit();
    };
    const loadDoc = async (docId, silent = false) => {
        if (!silent)
            patch({ loading: true, error: undefined });
        try {
            const doc = await unwrap(api.get(docId));
            if (disposed)
                return undefined;
            if (doc.lastEditedBy === 'assistant') {
                seenAssistantRevisions.set(doc.id, Math.max(seenAssistantRevisions.get(doc.id) ?? 0, doc.revision));
            }
            const nextTabId = resolveActiveTabId(doc, state.activeDocId === doc.id ? state.activeTabId : undefined);
            const hasPendingSuggestions = (doc.suggestions ?? []).some(s => s.status === 'pending');
            patch({
                activeDocId: doc.id,
                activeDoc: doc,
                activeTabId: nextTabId,
                ...(hasPendingSuggestions && doc.comments.every(c => c.status !== 'open') ? { rightPanel: 'suggestions' } : {}),
                loading: false,
                error: undefined,
            });
            return doc;
        }
        catch (error) {
            if (!disposed) {
                patch({
                    loading: false,
                    error: error instanceof Error ? error.message : String(error),
                });
            }
            return undefined;
        }
    };
    const refresh = async (sessionId = state.sessionId, opts) => {
        if (!sessionId || disposed)
            return;
        const seq = ++refreshSeq;
        try {
            const { docs } = await unwrap(api.list({ sessionId }));
            if (disposed || seq !== refreshSeq || sessionId !== state.sessionId)
                return;
            const isSeeded = seededSessions.has(sessionId);
            let assistantTriggeredDoc;
            for (const doc of docs) {
                const seen = seenAssistantRevisions.get(doc.id) ?? 0;
                if (doc.lastEditedBy === 'assistant' && doc.revision > seen) {
                    seenAssistantRevisions.set(doc.id, doc.revision);
                    if (isSeeded && (!assistantTriggeredDoc || doc.updatedAt > assistantTriggeredDoc.updatedAt)) {
                        assistantTriggeredDoc = doc;
                    }
                }
            }
            seededSessions.add(sessionId);
            let nextActiveId = state.activeDocId;
            if (assistantTriggeredDoc) {
                nextActiveId = assistantTriggeredDoc.id;
            }
            else if (!nextActiveId || !docs.some(d => d.id === nextActiveId)) {
                nextActiveId = docs[0]?.id;
            }
            const shouldAutoOpen = Boolean(assistantTriggeredDoc && (opts?.autoOpen ?? true));
            const activeSummary = nextActiveId ? docs.find(d => d.id === nextActiveId) : undefined;
            const needsFetch = Boolean(nextActiveId) &&
                (!state.activeDoc || state.activeDoc.id !== nextActiveId || (activeSummary && activeSummary.revision !== state.activeDoc.revision));
            patch({
                docs,
                activeDocId: nextActiveId,
                ...(nextActiveId ? {} : { activeDoc: undefined, activeTabId: undefined }),
                ...(shouldAutoOpen ? { open: true } : {}),
            });
            if (needsFetch && nextActiveId) {
                await loadDoc(nextActiveId, true);
            }
        }
        catch (error) {
            if (!disposed && seq === refreshSeq) {
                patch({ error: error instanceof Error ? error.message : String(error) });
            }
        }
    };
    const startPolling = () => {
        if (pollTimer || pollMs <= 0)
            return;
        pollTimer = setInterval(() => {
            if (state.sessionId && !state.saving)
                void refresh(state.sessionId, { autoOpen: true });
        }, pollMs);
    };
    const stopPolling = () => {
        if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = undefined;
        }
    };
    return {
        getSnapshot: () => state,
        subscribe(listener) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        setSession(sessionId) {
            if (state.sessionId === sessionId)
                return;
            patch({
                sessionId,
                docs: [],
                activeDocId: undefined,
                activeDoc: undefined,
                activeTabId: undefined,
                selectedCommentId: undefined,
                error: undefined,
                notice: undefined,
                workspace: undefined,
                workspaceFiles: [],
            });
            if (sessionId) {
                startPolling();
                void refresh(sessionId, { autoOpen: false });
            }
            else {
                stopPolling();
            }
        },
        refresh,
        setOpen(open) {
            patch({ open, ...(open ? {} : { fullscreen: false }), error: undefined });
            if (open && state.sessionId) {
                void refresh(state.sessionId, { autoOpen: false });
            }
        },
        toggleOpen() {
            const next = !state.open;
            patch({ open: next, ...(next ? {} : { fullscreen: false }), error: undefined });
            if (next && state.sessionId) {
                void refresh(state.sessionId, { autoOpen: false });
            }
        },
        setFullscreen(fullscreen) {
            patch({ fullscreen });
        },
        setWidthRatio(ratio) {
            patch({ widthRatio: clampDocRatio(ratio) });
        },
        setMode(mode) {
            patch({ mode, ...(mode === 'suggest' ? { showComments: true, rightPanel: 'suggestions' } : {}) });
        },
        setShowComments(showComments) {
            patch({ showComments });
        },
        setRightPanel(rightPanel) {
            patch({ rightPanel, showComments: true });
        },
        selectTab(tabId) {
            patch({ activeTabId: tabId, selectedCommentId: undefined });
        },
        selectComment(commentId) {
            patch({ selectedCommentId: commentId, ...(commentId ? { showComments: true, rightPanel: 'comments' } : {}) });
        },
        clearNotice() {
            patch({ notice: undefined, error: undefined });
        },
        async selectDoc(docId) {
            patch({ activeDocId: docId, activeTabId: undefined, selectedCommentId: undefined, open: true });
            await loadDoc(docId, false);
        },
        async createDoc(title, content = '', kind) {
            if (!state.sessionId)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const doc = await unwrap(api.create({
                    sessionId: state.sessionId,
                    title,
                    ...(kind ? { kind } : {}),
                    content,
                }));
                patch({
                    activeDocId: doc.id,
                    activeDoc: doc,
                    activeTabId: resolveActiveTabId(doc, undefined),
                    open: true,
                    saving: false,
                    notice: kind === 'sheet' ? '已新建协作表格' : kind === 'board' ? '已新建协作白板' : '已新建文档',
                });
                await refresh(state.sessionId, { autoOpen: false });
                return doc;
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
                return undefined;
            }
        },
        async patchSheet(input) {
            const current = state.activeDoc;
            if (!current)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const tabId = input.tabId ?? state.activeTabId;
                const doc = await unwrap(api.patchSheet({
                    ...input,
                    docId: current.id,
                    expectedRevision: current.revision,
                    ...(tabId ? { tabId } : {}),
                }));
                patch({ activeDoc: doc, activeTabId: resolveActiveTabId(doc, state.activeTabId), saving: false });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
                return doc;
            }
            catch (error) {
                const msg = error instanceof Error ? error.message : String(error);
                if (msg.includes('DOC_REVISION_CONFLICT')) {
                    patch({ saving: false, error: '表格已被 AI 更新，请点击刷新加载最新版本' });
                }
                else {
                    patch({ saving: false, error: msg });
                }
                return undefined;
            }
        },
        async patchBoard(input) {
            const current = state.activeDoc;
            if (!current)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const tabId = input.tabId ?? state.activeTabId;
                const doc = await unwrap(api.patchBoard({
                    ...input,
                    docId: current.id,
                    expectedRevision: current.revision,
                    ...(tabId ? { tabId } : {}),
                }));
                patch({ activeDoc: doc, activeTabId: resolveActiveTabId(doc, state.activeTabId), saving: false });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
                return doc;
            }
            catch (error) {
                const msg = error instanceof Error ? error.message : String(error);
                if (msg.includes('DOC_REVISION_CONFLICT')) {
                    patch({ saving: false, error: '白板已被 AI 更新，请点击刷新加载最新版本' });
                }
                else {
                    patch({ saving: false, error: msg });
                }
                return undefined;
            }
        },
        async saveDoc(updates) {
            const current = state.activeDoc;
            if (!current)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const doc = await unwrap(api.update({
                    docId: current.id,
                    expectedRevision: current.revision,
                    ...(updates.tabId ?? state.activeTabId ? { tabId: updates.tabId ?? state.activeTabId } : {}),
                    ...(updates.title !== undefined ? { title: updates.title } : {}),
                    ...(updates.content !== undefined ? { content: updates.content } : {}),
                    ...(updates.summary ? { summary: updates.summary } : {}),
                    ...(updates.rowRemap?.length ? { rowRemap: updates.rowRemap } : {}),
                }));
                patch({ activeDoc: doc, activeTabId: resolveActiveTabId(doc, state.activeTabId), saving: false });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
                return doc;
            }
            catch (error) {
                const msg = error instanceof Error ? error.message : String(error);
                if (msg.includes('DOC_REVISION_CONFLICT')) {
                    patch({ saving: false, error: '文档已被 AI 更新，请点击刷新加载最新版本' });
                }
                else {
                    patch({ saving: false, error: msg });
                }
                return undefined;
            }
        },
        async removeDoc(docId) {
            patch({ saving: true, error: undefined });
            try {
                await unwrap(api.deleteDoc(docId));
                const remaining = state.docs.filter(d => d.id !== docId);
                const nextId = remaining[0]?.id;
                patch({
                    docs: remaining,
                    activeDocId: nextId,
                    activeDoc: undefined,
                    activeTabId: undefined,
                    selectedCommentId: undefined,
                    saving: false,
                    notice: '已删除文档',
                });
                if (nextId)
                    await loadDoc(nextId, false);
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
            }
        },
        async addTab(title, content = '', kind, options) {
            const current = state.activeDoc;
            if (!current)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const res = await unwrap(api.manageTab({
                    docId: current.id,
                    action: 'add',
                    title,
                    ...(kind ? { kind } : {}),
                    content,
                }));
                patch({
                    activeDoc: res.doc,
                    activeTabId: res.tabId ?? resolveActiveTabId(res.doc, state.activeTabId),
                    saving: false,
                    ...(options?.notice ? { notice: options.notice } : {}),
                });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
                return res;
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
                return undefined;
            }
        },
        async renameTab(tabId, title) {
            const current = state.activeDoc;
            if (!current)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const res = await unwrap(api.manageTab({ docId: current.id, action: 'rename', tabId, title }));
                patch({ activeDoc: res.doc, saving: false });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
                return res;
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
                return undefined;
            }
        },
        async removeTab(tabId) {
            const current = state.activeDoc;
            if (!current)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const res = await unwrap(api.manageTab({ docId: current.id, action: 'remove', tabId }));
                patch({ activeDoc: res.doc, activeTabId: res.tabId ?? resolveActiveTabId(res.doc, undefined), saving: false });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
                return res;
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
                return undefined;
            }
        },
        async addSuggestion(input) {
            const current = state.activeDoc;
            if (!current)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const res = await unwrap(api.addSuggestion({
                    docId: current.id,
                    ...(state.activeTabId ? { tabId: state.activeTabId } : {}),
                    ...input,
                }));
                patch({ activeDoc: res.doc, showComments: true, rightPanel: 'suggestions', saving: false, notice: '已创建修订建议' });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
                return res;
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
                return undefined;
            }
        },
        async decideSuggestion(suggestionId, decision) {
            const current = state.activeDoc;
            if (!current)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const res = await unwrap(api.decideSuggestion({ docId: current.id, suggestionId, decision }));
                patch({
                    activeDoc: res.doc,
                    saving: false,
                    notice: decision === 'accept' ? '已接受修改建议' : '已拒绝修改建议',
                });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
                return res;
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
                return undefined;
            }
        },
        async restoreVersion(revision) {
            const current = state.activeDoc;
            if (!current)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const doc = await unwrap(api.restoreVersion({ docId: current.id, revision }));
                patch({
                    activeDoc: doc,
                    activeTabId: resolveActiveTabId(doc, state.activeTabId),
                    saving: false,
                    notice: `已恢复到 v${revision}（保存为新版本 v${doc.revision}）`,
                });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
                return doc;
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
                return undefined;
            }
        },
        async addComment(input) {
            const current = state.activeDoc;
            if (!current)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const result = await unwrap(api.addComment({
                    docId: current.id,
                    ...(state.activeTabId ? { tabId: state.activeTabId } : {}),
                    quote: input.quote,
                    occurrence: input.occurrence,
                    ...(input.anchor ? { anchor: input.anchor } : {}),
                    body: input.body,
                    sendToAi: input.sendToAi,
                }));
                patch({
                    activeDoc: result.doc,
                    selectedCommentId: result.comment.id,
                    showComments: true,
                    rightPanel: 'comments',
                    saving: false,
                });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
                return result;
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
                return undefined;
            }
        },
        async replyComment(input) {
            const current = state.activeDoc;
            if (!current)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const result = await unwrap(api.replyComment({
                    docId: current.id,
                    commentId: input.commentId,
                    body: input.body,
                    sendToAi: input.sendToAi,
                }));
                patch({ activeDoc: result.doc, saving: false });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
                return result;
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
                return undefined;
            }
        },
        async setCommentStatus(commentId, status) {
            const current = state.activeDoc;
            if (!current)
                return;
            patch({ saving: true, error: undefined });
            try {
                const result = await unwrap(api.setCommentStatus({ docId: current.id, commentId, status }));
                patch({ activeDoc: result.doc, saving: false });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
            }
        },
        async deleteComment(commentId) {
            const current = state.activeDoc;
            if (!current)
                return;
            patch({ saving: true, error: undefined });
            try {
                const doc = await unwrap(api.deleteComment({ docId: current.id, commentId }));
                patch({
                    activeDoc: doc,
                    selectedCommentId: state.selectedCommentId === commentId ? undefined : state.selectedCommentId,
                    saving: false,
                });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
            }
        },
        async loadWorkspaceFiles() {
            if (!state.sessionId)
                return;
            try {
                const result = await unwrap(api.listWorkspaceFiles({ sessionId: state.sessionId }));
                patch({ workspace: result.workspace, workspaceFiles: result.files });
            }
            catch (error) {
                patch({ error: error instanceof Error ? error.message : String(error) });
            }
        },
        async importWorkspaceFile(relativePath) {
            if (!state.sessionId)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const doc = await unwrap(api.importWorkspaceFile({ sessionId: state.sessionId, relativePath }));
                patch({
                    activeDocId: doc.id,
                    activeDoc: doc,
                    activeTabId: resolveActiveTabId(doc, undefined),
                    open: true,
                    saving: false,
                    notice: `已导入 ${relativePath}`,
                });
                await refresh(state.sessionId, { autoOpen: false });
                return doc;
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
                return undefined;
            }
        },
        async saveWorkspaceFile(relativePath) {
            const current = state.activeDoc;
            if (!current)
                return undefined;
            patch({ saving: true, error: undefined });
            try {
                const result = await unwrap(api.saveWorkspaceFile({
                    docId: current.id,
                    relativePath,
                    ...(state.activeTabId ? { tabId: state.activeTabId } : {}),
                }));
                patch({ activeDoc: result.doc, saving: false, notice: `已保存到工作区：${result.savedPath}` });
                if (state.sessionId)
                    void refresh(state.sessionId, { autoOpen: false });
                return result;
            }
            catch (error) {
                patch({ saving: false, error: error instanceof Error ? error.message : String(error) });
                return undefined;
            }
        },
        setNotice(notice) {
            patch({ notice });
        },
        dispose() {
            disposed = true;
            stopPolling();
            listeners.clear();
        },
    };
}
