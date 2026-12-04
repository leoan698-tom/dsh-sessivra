const RAW_STREAM_MAX_CHARS = 512 * 1024;
function clampWidthRatio(ratio) {
    return Math.max(0.26, Math.min(0.75, ratio));
}
function normalizeCwd(dir) {
    if (!dir)
        return '';
    return dir.trim().replace(/[\\/]+$/, '').toLowerCase();
}
async function unwrap(promise) {
    const res = await promise;
    if (!res.ok)
        throw new Error(res.error.message);
    return res.value;
}
export function createTerminalStore(api) {
    let state = {
        profiles: [],
        sessions: [],
        approvals: [],
        screens: {},
        rawStreams: {},
        open: false,
        openingDefault: false,
        fullscreen: false,
        widthRatio: 0.46,
        activeRightTab: 'terminal',
        loading: false,
        error: '',
    };
    const listeners = new Set();
    let pollTimer;
    let disposed = false;
    let inFlightPoll = false;
    let defaultOpenPromise;
    const inputQueues = new Map();
    const lastSizes = new Map();
    const emit = () => {
        for (const listener of listeners)
            listener();
    };
    const patchState = (next) => {
        state = { ...state, ...next };
        emit();
    };
    const mergeScreenSnapshot = (screens, termSessionId, snap) => {
        const existing = screens[termSessionId];
        if (existing && snap.revision < existing.revision)
            return screens;
        if (existing && snap.revision === existing.revision && snap.lines.length === 0)
            return screens;
        if (snap.lines.length === 0 && existing)
            return screens;
        return {
            ...screens,
            [termSessionId]: {
                revision: snap.revision,
                totalLines: snap.totalLines,
                lines: snap.lines,
                ...(snap.cursor ? { cursor: snap.cursor } : {}),
            },
        };
    };
    const mergeRawSlice = (rawStreams, termSessionId, slice) => {
        const existing = rawStreams[termSessionId];
        const incoming = slice.chunks
            ? slice.chunks.filter(c => c.data.length > 0)
            : slice.data
                ? [{ seq: slice.seq, data: slice.data }]
                : [];
        const trimChunks = (list, initChars) => {
            let totalChars = initChars;
            const chunks = [...list];
            while (totalChars > RAW_STREAM_MAX_CHARS && chunks.length > 1) {
                const removed = chunks.shift();
                totalChars -= removed.data.length;
            }
            return { chunks, totalChars };
        };
        if (!existing) {
            const initChars = incoming.reduce((acc, c) => acc + c.data.length, 0);
            const { chunks, totalChars } = trimChunks(incoming, initChars);
            return {
                ...rawStreams,
                [termSessionId]: {
                    seq: slice.seq,
                    generation: 1,
                    totalChars,
                    chunks,
                },
            };
        }
        if (slice.reset) {
            const initChars = incoming.reduce((acc, c) => acc + c.data.length, 0);
            const { chunks, totalChars } = trimChunks(incoming, initChars);
            return {
                ...rawStreams,
                [termSessionId]: {
                    seq: slice.seq,
                    generation: existing.generation + 1,
                    totalChars,
                    chunks,
                },
            };
        }
        if (slice.seq <= existing.seq)
            return rawStreams;
        if (!slice.chunks && slice.fromSeq !== undefined && slice.fromSeq < existing.seq) {
            if (slice.fromSeq === 0) {
                const initChars = incoming.reduce((acc, c) => acc + c.data.length, 0);
                const { chunks, totalChars } = trimChunks(incoming, initChars);
                return {
                    ...rawStreams,
                    [termSessionId]: {
                        seq: slice.seq,
                        generation: existing.generation + 1,
                        totalChars,
                        chunks,
                    },
                };
            }
            return rawStreams;
        }
        const delta = slice.chunks ? incoming.filter(c => c.seq > existing.seq) : incoming;
        const addedChars = delta.reduce((acc, c) => acc + c.data.length, 0);
        const { chunks, totalChars } = trimChunks(delta.length > 0 ? [...existing.chunks, ...delta] : existing.chunks, existing.totalChars + addedChars);
        return {
            ...rawStreams,
            [termSessionId]: {
                seq: slice.seq,
                generation: existing.generation,
                totalChars,
                chunks,
            },
        };
    };
    const applyRawSlice = (termSessionId, slice) => {
        const nextRaw = mergeRawSlice(state.rawStreams, termSessionId, slice);
        const sessions = state.sessions.some(s => s.termSessionId === termSessionId)
            ? state.sessions.map(s => (s.termSessionId === termSessionId ? slice.session : s))
            : state.sessions;
        if (nextRaw !== state.rawStreams || sessions !== state.sessions) {
            patchState({ rawStreams: nextRaw, sessions });
        }
    };
    const applyScreenAndRaw = (termSessionId, screenSnap, rawSlice) => {
        const nextScreens = screenSnap
            ? mergeScreenSnapshot(state.screens, termSessionId, screenSnap)
            : state.screens;
        const nextRaw = rawSlice
            ? mergeRawSlice(state.rawStreams, termSessionId, rawSlice)
            : state.rawStreams;
        const summary = rawSlice?.session ?? screenSnap?.session;
        const sessions = summary && state.sessions.some(s => s.termSessionId === termSessionId)
            ? state.sessions.map(s => (s.termSessionId === termSessionId ? summary : s))
            : state.sessions;
        if (nextScreens !== state.screens || nextRaw !== state.rawStreams || sessions !== state.sessions) {
            patchState({ screens: nextScreens, rawStreams: nextRaw, sessions });
        }
    };
    const refreshScreenSnapshot = async (termSessionId) => {
        try {
            const hasRaw = typeof api.readRawOutput === 'function';
            const afterSeq = state.rawStreams[termSessionId]?.seq ?? 0;
            const [snap, rawSlice] = await Promise.all([
                unwrap(api.readScreen({ termSessionId, maxLines: 450 })),
                hasRaw ? unwrap(api.readRawOutput({ termSessionId, afterSeq })) : Promise.resolve(undefined),
            ]);
            applyScreenAndRaw(termSessionId, snap, rawSlice);
        }
        catch {
            // ignore
        }
    };
    const enqueueInput = (termSessionId, task) => {
        const prev = inputQueues.get(termSessionId) ?? Promise.resolve();
        const next = prev.catch(() => undefined).then(task);
        const settled = next.catch(() => undefined);
        inputQueues.set(termSessionId, settled);
        void settled.then(() => {
            if (inputQueues.get(termSessionId) === settled) {
                inputQueues.delete(termSessionId);
            }
        });
        return next;
    };
    const schedulePoll = () => {
        if (disposed)
            return;
        if (pollTimer)
            clearTimeout(pollTimer);
        const hasBusy = state.sessions.some(s => s.controlMode === 'agent-busy' || s.state === 'connecting');
        const hasApprovals = state.approvals.length > 0;
        const interval = state.open && state.activeRightTab === 'terminal'
            ? 220
            : hasBusy || hasApprovals || state.open
                ? 350
                : 2500;
        pollTimer = setTimeout(() => {
            void tickPoll();
        }, interval);
    };
    const tickPoll = async () => {
        if (disposed || inFlightPoll)
            return;
        inFlightPoll = true;
        try {
            const listed = await unwrap(api.listSessions());
            const activeId = listed.sessions.some(s => s.termSessionId === state.activeTermId)
                ? state.activeTermId
                : listed.sessions[0]?.termSessionId;
            let nextScreens = state.screens;
            let nextRawStreams = state.rawStreams;
            if (state.open && activeId) {
                const knownRev = state.screens[activeId]?.revision;
                const afterSeq = state.rawStreams[activeId]?.seq ?? 0;
                const [snap, rawSlice] = await Promise.all([
                    unwrap(api.readScreen({ termSessionId: activeId, afterRevision: knownRev, maxLines: 450 })),
                    typeof api.readRawOutput === 'function'
                        ? unwrap(api.readRawOutput({ termSessionId: activeId, afterSeq }))
                        : Promise.resolve(undefined),
                ]);
                nextScreens = mergeScreenSnapshot(state.screens, activeId, snap);
                if (rawSlice) {
                    nextRawStreams = mergeRawSlice(state.rawStreams, activeId, rawSlice);
                }
            }
            const approvalAppeared = listed.approvals.length > state.approvals.length;
            const prevWaitingIds = new Set(state.sessions.filter(s => s.waitingInput).map(s => s.termSessionId));
            const newlyWaiting = listed.sessions.find(s => s.waitingInput && !prevWaitingIds.has(s.termSessionId));
            patchState({
                sessions: listed.sessions,
                approvals: listed.approvals,
                activeTermId: newlyWaiting ? newlyWaiting.termSessionId : activeId,
                screens: nextScreens,
                rawStreams: nextRawStreams,
                ...(approvalAppeared || newlyWaiting ? { open: true, activeRightTab: 'terminal' } : {}),
            });
        }
        catch {
            // ignore transient poll failures
        }
        finally {
            inFlightPoll = false;
            schedulePoll();
        }
    };
    const startPolling = () => {
        if (!pollTimer && !disposed) {
            void tickPoll();
        }
    };
    return {
        getSnapshot: () => state,
        subscribe(listener) {
            listeners.add(listener);
            startPolling();
            return () => {
                listeners.delete(listener);
                if (listeners.size === 0 && pollTimer) {
                    clearTimeout(pollTimer);
                    pollTimer = undefined;
                }
            };
        },
        setContext(ctx) {
            const nextSessionId = ctx.sessionId ?? state.contextSessionId;
            const nextCwd = ctx.cwd ?? state.contextCwd;
            if (nextSessionId === state.contextSessionId && nextCwd === state.contextCwd)
                return;
            patchState({ contextSessionId: nextSessionId, contextCwd: nextCwd });
        },
        setOpen(open) {
            patchState({
                open,
                ...(open ? { activeRightTab: 'terminal' } : { fullscreen: false }),
            });
            if (open)
                void this.refreshAll();
        },
        toggleOpen() {
            this.setOpen(!state.open);
        },
        async ensureDefaultSession(ctx) {
            const targetCwd = ctx?.cwd ?? state.contextCwd;
            const targetSessionId = ctx?.sessionId ?? state.contextSessionId;
            const targetNorm = normalizeCwd(targetCwd);
            const matching = targetNorm
                ? state.sessions.find(s => s.state === 'running' && s.kind === 'local-shell' && normalizeCwd(s.cwd) === targetNorm)
                : state.sessions.find(s => s.state === 'running');
            if (matching) {
                if (matching.termSessionId !== state.activeTermId) {
                    patchState({ activeTermId: matching.termSessionId });
                    void this.refreshScreen(matching.termSessionId);
                }
                return matching;
            }
            if (state.sessions.length > 0 && !targetNorm)
                return state.sessions[0];
            if (defaultOpenPromise)
                return defaultOpenPromise;
            patchState({ openingDefault: true });
            defaultOpenPromise = this.openSession(undefined, targetCwd, true, targetSessionId)
                .catch(() => undefined)
                .finally(() => {
                defaultOpenPromise = undefined;
                patchState({ openingDefault: false });
            });
            return defaultOpenPromise;
        },
        toggleForContext(ctx) {
            if (ctx)
                this.setContext(ctx);
            if (state.open && state.activeRightTab === 'terminal') {
                this.setOpen(false);
                return;
            }
            patchState({ open: true, activeRightTab: 'terminal' });
            void this.refreshAll().then(() => {
                if (state.open && state.activeRightTab === 'terminal') {
                    return this.ensureDefaultSession(ctx);
                }
                return undefined;
            });
        },
        setFullscreen(fullscreen) {
            patchState({ fullscreen, ...(fullscreen ? { open: true, activeRightTab: 'terminal' } : {}) });
        },
        setWidthRatio(ratio) {
            patchState({ widthRatio: clampWidthRatio(ratio) });
        },
        setActiveRightTab(tab) {
            patchState({ activeRightTab: tab });
        },
        selectTermSession(termSessionId) {
            patchState({ activeTermId: termSessionId, open: true, activeRightTab: 'terminal' });
            void this.refreshScreen(termSessionId);
        },
        async refreshProfiles(refreshBuiltins = false) {
            patchState({ loading: true, error: '' });
            try {
                const { profiles } = await unwrap(api.listProfiles({ refreshBuiltins }));
                patchState({ profiles, loading: false });
                return profiles;
            }
            catch (err) {
                patchState({ loading: false, error: err instanceof Error ? err.message : String(err) });
                throw err;
            }
        },
        refreshScreen(termSessionId) {
            return refreshScreenSnapshot(termSessionId);
        },
        async refreshAll() {
            try {
                const [{ profiles }, listed] = await Promise.all([
                    unwrap(api.listProfiles({})),
                    unwrap(api.listSessions()),
                ]);
                const activeId = listed.sessions.some(s => s.termSessionId === state.activeTermId)
                    ? state.activeTermId
                    : listed.sessions[0]?.termSessionId;
                patchState({
                    profiles,
                    sessions: listed.sessions,
                    approvals: listed.approvals,
                    activeTermId: activeId,
                    error: '',
                });
                if (activeId)
                    await this.refreshScreen(activeId);
            }
            catch (err) {
                patchState({ error: err instanceof Error ? err.message : String(err) });
            }
        },
        async upsertProfile(input) {
            const { profile } = await unwrap(api.upsertProfile(input));
            await this.refreshProfiles(false);
            return profile;
        },
        async deleteProfile(profileId) {
            const res = await unwrap(api.deleteProfile({ profileId }));
            await this.refreshProfiles(false);
            return res;
        },
        async testConnection(profileId) {
            return unwrap(api.testConnection({ profileId }));
        },
        async testDraftConnection(draft) {
            return unwrap(api.testConnection({ draft }));
        },
        async addAllowRule(profileId, pattern, match = 'prefix', note) {
            const { profile } = await unwrap(api.addAllowRule({ profileId, pattern, match, note }));
            await this.refreshProfiles(false);
            return profile;
        },
        async removeAllowRule(profileId, ruleId) {
            const { profile } = await unwrap(api.removeAllowRule({ profileId, ruleId }));
            await this.refreshProfiles(false);
            return profile;
        },
        async openSession(profileId, cwd, reuseExisting = false, sessionId) {
            const targetProfile = profileId ? state.profiles.find(p => p.id === profileId) : undefined;
            const allowLocalCwd = !targetProfile || targetProfile.kind === 'local-shell' || targetProfile.kind === 'local-admin';
            const resolvedCwd = cwd ?? (allowLocalCwd ? state.contextCwd : undefined);
            const resolvedSessionId = sessionId ?? state.contextSessionId;
            const preferred = state.preferredSize;
            const { session } = await unwrap(api.openSession({
                ...(profileId ? { profileId } : {}),
                ...(resolvedCwd ? { cwd: resolvedCwd } : {}),
                ...(resolvedSessionId ? { sessionId: resolvedSessionId } : {}),
                ...(preferred ? { cols: preferred.cols, rows: preferred.rows } : {}),
                reuseExisting,
            }));
            const listed = await unwrap(api.listSessions());
            patchState({
                sessions: listed.sessions,
                approvals: listed.approvals,
                activeTermId: session.termSessionId,
                open: true,
                activeRightTab: 'terminal',
                error: '',
            });
            await this.refreshScreen(session.termSessionId);
            return session;
        },
        writeInput(termSessionId, data) {
            return enqueueInput(termSessionId, async () => {
                const afterSeq = state.rawStreams[termSessionId]?.seq ?? 0;
                const res = await unwrap(api.writeInput({ termSessionId, data, afterSeq }));
                if (res.screen || res.raw) {
                    applyScreenAndRaw(termSessionId, res.screen, res.raw);
                }
                else {
                    await refreshScreenSnapshot(termSessionId);
                }
                if (/[\r\n]/.test(data)) {
                    setTimeout(() => { if (!disposed)
                        void refreshScreenSnapshot(termSessionId); }, 100);
                }
            });
        },
        runUserCommand(termSessionId, command) {
            return enqueueInput(termSessionId, async () => {
                const afterSeq = state.rawStreams[termSessionId]?.seq ?? 0;
                const res = await unwrap(api.runUserCommand({ termSessionId, command, afterSeq }));
                if (res.screen || res.raw) {
                    applyScreenAndRaw(termSessionId, res.screen, res.raw);
                }
                else {
                    await refreshScreenSnapshot(termSessionId);
                }
                setTimeout(() => { if (!disposed)
                    void refreshScreenSnapshot(termSessionId); }, 100);
            });
        },
        async resizeSession(termSessionId, cols, rows) {
            const clampedCols = Math.max(20, Math.min(500, Math.floor(cols)));
            const clampedRows = Math.max(4, Math.min(200, Math.floor(rows)));
            const sizeKey = `${clampedCols}x${clampedRows}`;
            if (!state.preferredSize || state.preferredSize.cols !== clampedCols || state.preferredSize.rows !== clampedRows) {
                patchState({ preferredSize: { cols: clampedCols, rows: clampedRows } });
            }
            if (lastSizes.get(termSessionId) === sizeKey)
                return;
            lastSizes.set(termSessionId, sizeKey);
            try {
                await unwrap(api.resizeSession({ termSessionId, cols: clampedCols, rows: clampedRows }));
            }
            catch {
                // ignore transient resize error if session exited
            }
        },
        async refreshRawOutput(termSessionId) {
            if (typeof api.readRawOutput !== 'function')
                return;
            try {
                const afterSeq = state.rawStreams[termSessionId]?.seq ?? 0;
                const slice = await unwrap(api.readRawOutput({ termSessionId, afterSeq }));
                applyRawSlice(termSessionId, slice);
            }
            catch {
                // ignore
            }
        },
        async setControlMode(termSessionId, mode) {
            await unwrap(api.setControlMode({ termSessionId, mode }));
            await this.refreshAll();
        },
        async interruptSession(termSessionId) {
            await unwrap(api.interruptSession({ termSessionId }));
            await this.refreshAll();
        },
        async closeSession(termSessionId) {
            await unwrap(api.closeSession({ termSessionId }));
            lastSizes.delete(termSessionId);
            const nextScreens = { ...state.screens };
            delete nextScreens[termSessionId];
            const nextRawStreams = { ...state.rawStreams };
            delete nextRawStreams[termSessionId];
            const listed = await unwrap(api.listSessions());
            const nextActive = listed.sessions[0]?.termSessionId;
            patchState({
                sessions: listed.sessions,
                approvals: listed.approvals,
                screens: nextScreens,
                rawStreams: nextRawStreams,
                activeTermId: nextActive,
                ...(listed.sessions.length === 0 ? { open: false, fullscreen: false } : {}),
            });
        },
        async decideApproval(approvalId, decision, allowRule) {
            await unwrap(api.decideApproval({ approvalId, decision, ...(allowRule ? { allowRule } : {}) }));
            await this.refreshAll();
        },
        async sampleMetrics(termSessionId) {
            if (typeof api.sampleMetrics !== 'function')
                throw new Error('METRICS_NOT_SUPPORTED');
            return unwrap(api.sampleMetrics({ termSessionId }));
        },
        async listFiles(termSessionId, path) {
            if (typeof api.listFiles !== 'function')
                throw new Error('FILE_OPS_NOT_SUPPORTED');
            return unwrap(api.listFiles({ termSessionId, ...(path ? { path } : {}) }));
        },
        async readFile(termSessionId, path, maxBytes) {
            if (typeof api.readFile !== 'function')
                throw new Error('FILE_OPS_NOT_SUPPORTED');
            return unwrap(api.readFile({ termSessionId, path, ...(maxBytes ? { maxBytes } : {}) }));
        },
        async writeFile(termSessionId, path, content) {
            if (typeof api.writeFile !== 'function')
                throw new Error('FILE_OPS_NOT_SUPPORTED');
            return unwrap(api.writeFile({ termSessionId, path, content }));
        },
        async uploadFile(termSessionId, dirPath, fileName, dataBase64) {
            if (typeof api.uploadFile !== 'function')
                throw new Error('FILE_OPS_NOT_SUPPORTED');
            return unwrap(api.uploadFile({ termSessionId, dirPath, fileName, dataBase64 }));
        },
        async downloadFile(termSessionId, path, maxBytes) {
            if (typeof api.downloadFile !== 'function')
                throw new Error('FILE_OPS_NOT_SUPPORTED');
            return unwrap(api.downloadFile({ termSessionId, path, ...(maxBytes ? { maxBytes } : {}) }));
        },
        async mkdirPath(termSessionId, dirPath, name) {
            if (typeof api.mkdirPath !== 'function')
                throw new Error('FILE_OPS_NOT_SUPPORTED');
            return unwrap(api.mkdirPath({ termSessionId, dirPath, name }));
        },
        async deletePath(termSessionId, path) {
            if (typeof api.deletePath !== 'function')
                throw new Error('FILE_OPS_NOT_SUPPORTED');
            return unwrap(api.deletePath({ termSessionId, path }));
        },
        dispose() {
            disposed = true;
            if (pollTimer)
                clearTimeout(pollTimer);
            pollTimer = undefined;
            listeners.clear();
        },
    };
}
