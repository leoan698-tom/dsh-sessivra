import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { deriveSuggestedAllowRule } from './terminal-policy.js';
import { terminalStyles } from './terminal-styles.js';
import { TerminalFilesDrawer, TerminalMonitorBar, WaitingInputBanner } from './terminal-extras-ui.js';
import { TermButton, TermIconButton, TermIcons, TermStateDot, TermTooltip } from './terminal-ui-primitives.js';
import { canUseNativeXterm, NativeXtermScreen } from './terminal-xterm.js';
const PTY_KEY_MAP = {
    Enter: '\r',
    Backspace: '\x7f',
    Delete: '\x1b[3~',
    Tab: '\t',
    Escape: '\x1b',
    ArrowUp: '\x1b[A',
    ArrowDown: '\x1b[B',
    ArrowRight: '\x1b[C',
    ArrowLeft: '\x1b[D',
    Home: '\x1b[H',
    End: '\x1b[F',
    PageUp: '\x1b[5~',
    PageDown: '\x1b[6~',
};
const PTY_CTRL_MAP = {
    a: '\x01',
    d: '\x04',
    e: '\x05',
    l: '\x0c',
    u: '\x15',
    w: '\x17',
};
function renderStyledSpans(spans, keyPrefix) {
    return spans.map((span, idx) => (_jsx("span", { className: "sessivra-term-span", "data-fg": span.fg, "data-bold": span.bold, "data-dim": span.dim, children: span.text }, `${keyPrefix}-${idx}`)));
}
function splitSpansAtCol(spans, col) {
    const before = [];
    const after = [];
    let atChar = '\u00a0';
    let atStyle;
    let offset = 0;
    for (const span of spans) {
        const start = offset;
        const end = offset + span.text.length;
        offset = end;
        if (end <= col) {
            before.push(span);
        }
        else if (start > col) {
            after.push(span);
        }
        else {
            const localIdx = col - start;
            const beforePart = span.text.slice(0, localIdx);
            const hitChar = span.text[localIdx] ?? '\u00a0';
            const afterPart = span.text.slice(localIdx + 1);
            if (beforePart)
                before.push({ ...span, text: beforePart });
            atChar = hitChar === '' ? '\u00a0' : hitChar;
            atStyle = span;
            if (afterPart)
                after.push({ ...span, text: afterPart });
        }
    }
    if (col > offset) {
        before.push({ text: ' '.repeat(col - offset) });
    }
    return { before, atChar, atStyle, after };
}
function ApprovalCard({ approval, onDecide, }) {
    const suggested = approval.suggestedPattern ?? deriveSuggestedAllowRule(approval.command).pattern;
    const [pattern, setPattern] = useState(suggested);
    const [busy, setBusy] = useState(false);
    const act = async (decision) => {
        if (busy)
            return;
        setBusy(true);
        try {
            await onDecide(approval.id, decision, decision === 'allow-and-whitelist' ? { pattern: pattern.trim() || suggested, match: 'prefix' } : undefined);
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsxs("div", { className: "sessivra-term-approval", "data-approval-id": approval.id, role: "alert", children: [_jsx("div", { className: "sessivra-term-approval-head", children: _jsxs("span", { children: ["\u26A0 ", approval.profileName, " \u00B7 ", approval.reason] }) }), _jsx("pre", { className: "sessivra-term-approval-cmd", children: approval.command }), _jsxs("div", { className: "sessivra-term-approval-actions", children: [_jsx("input", { "aria-label": "\u767D\u540D\u5355\u524D\u7F00\u89C4\u5219", className: "sessivra-term-input", style: { flex: '1 1 160px', height: 28, padding: '0 8px', fontFamily: 'var(--ds-font-family-code)', fontSize: 12 }, value: pattern, onChange: e => setPattern(e.target.value) }), _jsx(TermButton, { size: "sm", variant: "primary", disabled: busy, onClick: () => void act('allow-once'), children: "\u6279\u51C6\u672C\u6B21" }), _jsx(TermButton, { size: "sm", variant: "outline", disabled: busy, onClick: () => void act('allow-and-whitelist'), children: "\u6279\u51C6\u5E76\u52A0\u767D\u540D\u5355" }), _jsx(TermButton, { size: "sm", variant: "ghost", disabled: busy, onClick: () => void act('reject'), children: "\u62D2\u7EDD" })] })] }));
}
export function TerminalWorkbench({ store, style, showSwitcherBar, onSwitchToDocs, onOpenHostManager, }) {
    const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [cmdInput, setCmdInput] = useState('');
    const cmdInputRef = useRef('');
    const [caretPos, setCaretPos] = useState(0);
    const [inputFocused, setInputFocused] = useState(false);
    const [composing, setComposing] = useState(false);
    const [history, setHistory] = useState([]);
    const [historyIdx, setHistoryIdx] = useState(-1);
    const [busyAction, setBusyAction] = useState(false);
    const [monitorOpen, setMonitorOpen] = useState(false);
    const [filesOpen, setFilesOpen] = useState(false);
    const [filesHeightPct, setFilesHeightPct] = useState(38);
    const [openError, setOpenError] = useState('');
    const viewportRef = useRef(null);
    const cursorRef = useRef(null);
    const imeInputRef = useRef(null);
    const pickerWrapRef = useRef(null);
    const tabsScrollRef = useRef(null);
    const activeTabRef = useRef(null);
    const activeSession = snap.sessions.find(s => s.termSessionId === snap.activeTermId) ?? snap.sessions[0];
    const screen = activeSession ? snap.screens[activeSession.termSessionId] : undefined;
    const useNativeXterm = canUseNativeXterm();
    const activeApprovals = snap.approvals.filter(a => !activeSession || a.termSessionId === activeSession.termSessionId);
    const shownApprovals = activeApprovals.length > 0 ? activeApprovals : snap.approvals.slice(0, 1);
    const canTypeInline = Boolean(activeSession
        && activeSession.state === 'running'
        && (activeSession.controlMode !== 'agent-busy' || activeSession.waitingInput === true));
    const isPtySession = Boolean(activeSession?.isPty);
    const focusTerminalInput = () => {
        imeInputRef.current?.focus({ preventScroll: true });
    };
    useEffect(() => {
        if (snap.open && snap.activeRightTab === 'terminal' && snap.sessions.length === 0 && !snap.openingDefault) {
            void store.ensureDefaultSession();
        }
    }, [snap.open, snap.activeRightTab, snap.sessions.length, snap.openingDefault, store]);
    useEffect(() => {
        if (useNativeXterm)
            return;
        const el = viewportRef.current;
        if (el)
            el.scrollTop = el.scrollHeight;
    }, [useNativeXterm, screen?.revision, activeSession?.termSessionId, cmdInput]);
    useEffect(() => {
        if (useNativeXterm || !canTypeInline || pickerOpen)
            return;
        focusTerminalInput();
        const rafId = typeof requestAnimationFrame === 'function'
            ? requestAnimationFrame(() => focusTerminalInput())
            : undefined;
        const timer = setTimeout(() => focusTerminalInput(), 35);
        return () => {
            if (rafId !== undefined && typeof cancelAnimationFrame === 'function') {
                cancelAnimationFrame(rafId);
            }
            clearTimeout(timer);
        };
    }, [useNativeXterm, activeSession?.termSessionId, canTypeInline, pickerOpen]);
    useEffect(() => {
        const el = activeTabRef.current;
        if (!el || typeof el.scrollIntoView !== 'function')
            return;
        try {
            el.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
        }
        catch {
            el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
    }, [activeSession?.termSessionId]);
    const setCmdInputSync = (nextOrUpdater) => {
        const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(cmdInputRef.current) : nextOrUpdater;
        cmdInputRef.current = next;
        setCmdInput(next);
        return next;
    };
    useLayoutEffect(() => {
        const vp = viewportRef.current;
        const cur = cursorRef.current;
        const ime = imeInputRef.current;
        if (!vp || !cur || !ime)
            return;
        const vpRect = vp.getBoundingClientRect();
        const curRect = cur.getBoundingClientRect();
        const top = Math.max(0, curRect.top - vpRect.top + vp.scrollTop);
        const left = Math.max(0, curRect.left - vpRect.left + vp.scrollLeft);
        ime.style.top = `${top}px`;
        ime.style.left = `${left}px`;
        ime.style.bottom = 'auto';
    }, [screen?.revision, cmdInput, caretPos, activeSession?.termSessionId, isPtySession, canTypeInline]);
    useEffect(() => {
        setCmdInputSync('');
        setCaretPos(0);
        setHistoryIdx(-1);
        if (imeInputRef.current)
            imeInputRef.current.value = '';
    }, [activeSession?.termSessionId, isPtySession]);
    useEffect(() => {
        if (!pickerOpen)
            return;
        const onPointerDown = (event) => {
            if (pickerWrapRef.current && !pickerWrapRef.current.contains(event.target)) {
                setPickerOpen(false);
            }
        };
        const onKeyDown = (event) => {
            if (event.key === 'Escape')
                setPickerOpen(false);
        };
        window.addEventListener('mousedown', onPointerDown);
        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('mousedown', onPointerDown);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [pickerOpen]);
    const sshProfiles = snap.profiles.filter(p => p.kind === 'ssh');
    const localProfiles = snap.profiles.filter(p => p.kind !== 'ssh');
    const handleOpenProfile = async (profile) => {
        setPickerOpen(false);
        setOpenError('');
        try {
            await store.openSession(profile.id, profile.defaultCwd || undefined, false);
        }
        catch (err) {
            setOpenError(err instanceof Error ? err.message : String(err));
        }
    };
    const syncCaret = () => {
        const input = imeInputRef.current;
        if (!input || isPtySession)
            return;
        setCaretPos(input.selectionStart ?? input.value.length);
    };
    const handleTerminalKeyDown = (event, source) => {
        if (!activeSession || !canTypeInline)
            return;
        if (composing || event.nativeEvent.isComposing || event.key === 'Process' || event.keyCode === 229)
            return;
        if (event.ctrlKey && !event.altKey && !event.metaKey) {
            const lower = event.key.toLowerCase();
            if (lower === 'c') {
                const sel = typeof window !== 'undefined' ? window.getSelection() : null;
                if (sel && !sel.isCollapsed)
                    return;
                event.preventDefault();
                if (!isPtySession) {
                    setCmdInputSync('');
                    setCaretPos(0);
                }
                else if (imeInputRef.current) {
                    imeInputRef.current.value = '';
                }
                void store.writeInput(activeSession.termSessionId, '\x03');
                return;
            }
            if (lower === 'v') {
                return;
            }
            if (lower === 'd') {
                event.preventDefault();
                void store.writeInput(activeSession.termSessionId, '\x04');
                return;
            }
            if (isPtySession && PTY_CTRL_MAP[lower]) {
                event.preventDefault();
                void store.writeInput(activeSession.termSessionId, PTY_CTRL_MAP[lower]);
                return;
            }
        }
        if (isPtySession) {
            const mapped = !event.ctrlKey && !event.altKey && !event.metaKey ? PTY_KEY_MAP[event.key] : undefined;
            if (mapped !== undefined) {
                event.preventDefault();
                if (event.key === 'Enter' && imeInputRef.current?.value) {
                    const pending = imeInputRef.current.value.replace(/\r?\n/g, '\r');
                    imeInputRef.current.value = '';
                    void store.writeInput(activeSession.termSessionId, `${pending}\r`);
                }
                else {
                    void store.writeInput(activeSession.termSessionId, mapped);
                }
                return;
            }
            if (source === 'viewport' && event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
                event.preventDefault();
                void store.writeInput(activeSession.termSessionId, event.key);
            }
            return;
        }
        // Non-PTY fallback line buffer (local-admin elevated pipe & headless Node tests)
        if (event.key === 'Tab') {
            event.preventDefault();
            void store.writeInput(activeSession.termSessionId, '\t');
            return;
        }
        if (event.key === 'ArrowUp' && history.length > 0) {
            event.preventDefault();
            const next = Math.min(history.length - 1, historyIdx + 1);
            const val = history[next] ?? '';
            setHistoryIdx(next);
            setCmdInputSync(val);
            setCaretPos(val.length);
            return;
        }
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            const next = historyIdx - 1;
            const val = next >= 0 ? history[next] ?? '' : '';
            setHistoryIdx(next);
            setCmdInputSync(val);
            setCaretPos(val.length);
            return;
        }
        if (event.key === 'Enter') {
            event.preventDefault();
            const cmd = cmdInputRef.current;
            setCmdInputSync('');
            setCaretPos(0);
            if (cmd.trim()) {
                setHistory(prev => [cmd, ...prev.slice(0, 49)]);
            }
            setHistoryIdx(-1);
            void store.runUserCommand(activeSession.termSessionId, cmd);
            return;
        }
        if (source === 'viewport') {
            if (event.key === 'Backspace') {
                event.preventDefault();
                const next = setCmdInputSync(prev => prev.slice(0, -1));
                setCaretPos(next.length);
            }
            else if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
                event.preventDefault();
                const next = setCmdInputSync(prev => prev + event.key);
                setCaretPos(next.length);
            }
        }
    };
    const handleTerminalPaste = (event) => {
        if (!activeSession || !canTypeInline)
            return;
        const text = event.clipboardData.getData('text');
        if (!text)
            return;
        if (isPtySession || /[\r\n]/.test(text)) {
            event.preventDefault();
            void store.writeInput(activeSession.termSessionId, text.replace(/\r?\n/g, '\r'));
        }
    };
    const handleViewportClick = () => {
        const sel = typeof window !== 'undefined' ? window.getSelection() : null;
        if (sel && !sel.isCollapsed)
            return;
        focusTerminalInput();
    };
    const lines = screen?.lines ?? [];
    const ptyCursorLineNumber = isPtySession && screen?.cursor
        ? screen.cursor.lineNumber
        : (lines[lines.length - 1]?.lineNumber ?? 1);
    const historyLines = isPtySession
        ? lines
        : (lines.length > 0 ? lines.slice(0, -1) : []);
    const lastLine = lines.length > 0 ? lines[lines.length - 1] : undefined;
    const clampedCaret = Math.max(0, Math.min(caretPos, cmdInput.length));
    const beforeCursor = cmdInput.slice(0, clampedCaret);
    const atCursor = cmdInput[clampedCaret] ?? '\u00a0';
    const afterCursor = cmdInput.slice(clampedCaret + 1);
    const imeTextarea = canTypeInline && activeSession ? (_jsx("textarea", { ref: imeInputRef, rows: 1, className: "sessivra-term-ime-input", "aria-label": "\u7EC8\u7AEF\u547D\u4EE4\u8F93\u5165", value: isPtySession ? undefined : cmdInput, autoComplete: "off", autoCapitalize: "off", autoCorrect: "off", spellCheck: false, onFocus: () => setInputFocused(true), onBlur: () => setInputFocused(false), onCompositionStart: () => setComposing(true), onCompositionEnd: e => {
            setComposing(false);
            if (isPtySession) {
                const text = e.currentTarget.value.replace(/\r?\n/g, '\r');
                e.currentTarget.value = '';
                if (text)
                    void store.writeInput(activeSession.termSessionId, text);
            }
        }, onChange: e => {
            if (isPtySession) {
                if (composing || e.nativeEvent?.isComposing)
                    return;
                const text = e.target.value.replace(/\r?\n/g, '\r');
                e.target.value = '';
                if (text)
                    void store.writeInput(activeSession.termSessionId, text);
            }
            else {
                setCmdInputSync(e.target.value);
                setCaretPos(e.target.selectionStart ?? e.target.value.length);
            }
        }, onSelect: syncCaret, onKeyUp: syncCaret, onKeyDown: e => handleTerminalKeyDown(e, 'textarea'), onPaste: handleTerminalPaste }, `${activeSession.termSessionId}-${isPtySession ? 'pty' : 'line'}`)) : null;
    const lockActionLabel = !activeSession
        ? '控制锁'
        : activeSession.waitingInput
            ? '等待用户输入（已解锁键入）· 点击中断命令 (Ctrl+C)'
            : activeSession.controlMode === 'agent-busy'
                ? 'AI 正在执行 · 点击中断并接管 (Ctrl+C)'
                : activeSession.controlMode === 'user-locked'
                    ? '人工独占（禁止 AI 输入）· 点击恢复共享'
                    : '空闲共享（AI 可协同）· 点击设为人工独占';
    return (_jsxs("aside", { className: "sessivra-term-workbench", "data-sessivra-term-workbench": "true", "data-fullscreen": snap.fullscreen, style: style, "aria-label": "\u7EC8\u7AEF", children: [_jsx("style", { children: terminalStyles }), _jsxs("div", { className: "sessivra-term-tabbar", children: [_jsxs("div", { className: "sessivra-term-tabs-left", ref: pickerWrapRef, children: [_jsx("div", { ref: tabsScrollRef, className: "sessivra-term-tabs-scroll", role: "tablist", "aria-label": "\u5DF2\u6253\u5F00\u7684\u7EC8\u7AEF\u6807\u7B7E", children: snap.sessions.map((session, idx) => {
                                    const active = activeSession?.termSessionId === session.termSessionId;
                                    const dotState = session.state === 'error'
                                        ? 'error'
                                        : session.controlMode === 'agent-busy'
                                            ? 'ongoing'
                                            : session.controlMode === 'user-locked'
                                                ? 'warning'
                                                : session.state === 'running'
                                                    ? 'done'
                                                    : 'idle';
                                    const moveTab = (nextIdx) => {
                                        const target = snap.sessions[nextIdx];
                                        if (!target)
                                            return;
                                        store.selectTermSession(target.termSessionId);
                                        requestAnimationFrame(() => {
                                            const el = document.getElementById(`sessivra-term-tab-${target.termSessionId}`);
                                            el?.focus();
                                        });
                                    };
                                    return (_jsxs("div", { className: "sessivra-term-tab", "data-active": active, children: [_jsx(TermTooltip, { label: `${session.title} · ${session.cwd}`, side: "bottom", children: _jsxs("button", { id: `sessivra-term-tab-${session.termSessionId}`, ref: el => { if (active)
                                                        activeTabRef.current = el; }, type: "button", role: "tab", tabIndex: active ? 0 : -1, "aria-selected": active, "aria-controls": useNativeXterm ? `sessivra-term-panel-${session.termSessionId}` : undefined, className: "sessivra-term-tab-trigger", onClick: () => store.selectTermSession(session.termSessionId), onKeyDown: e => {
                                                        if (e.key === 'ArrowRight') {
                                                            e.preventDefault();
                                                            moveTab((idx + 1) % snap.sessions.length);
                                                        }
                                                        else if (e.key === 'ArrowLeft') {
                                                            e.preventDefault();
                                                            moveTab((idx - 1 + snap.sessions.length) % snap.sessions.length);
                                                        }
                                                        else if (e.key === 'Home') {
                                                            e.preventDefault();
                                                            moveTab(0);
                                                        }
                                                        else if (e.key === 'End') {
                                                            e.preventDefault();
                                                            moveTab(snap.sessions.length - 1);
                                                        }
                                                        else if (e.key === 'Delete') {
                                                            e.preventDefault();
                                                            void store.closeSession(session.termSessionId);
                                                        }
                                                    }, children: [_jsxs("svg", { className: "sessivra-term-tab-icon", width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", children: [_jsx("path", { d: "M3 4L7 8L3 12", stroke: "currentColor", strokeWidth: "1.4" }), _jsx("path", { d: "M9 12H13", stroke: "currentColor", strokeWidth: "1.4" })] }), dotState !== 'done' && _jsx(TermStateDot, { state: dotState, size: 6 }), _jsx("span", { className: "sessivra-term-tab-label", children: session.title })] }) }), _jsx("button", { id: `sessivra-term-tab-close-${session.termSessionId}`, type: "button", className: "sessivra-term-tab-close", "aria-label": `关闭 ${session.title}`, onClick: e => {
                                                    e.stopPropagation();
                                                    void store.closeSession(session.termSessionId);
                                                }, children: _jsx("svg", { width: "10", height: "10", viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true", children: _jsx("path", { d: "M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5", stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round" }) }) })] }, session.termSessionId));
                                }) }), _jsx(TermIconButton, { id: "sessivra-term-workbench-new", label: "\u65B0\u5EFA\u7EC8\u7AEF", onClick: () => void store.openSession(undefined, snap.contextCwd, false, snap.contextSessionId), children: _jsx(TermIcons.plus, { size: 15 }) }), _jsx(TermIconButton, { id: "sessivra-term-workbench-picker", label: "\u9009\u62E9\u8FDC\u7A0B\u4E3B\u673A\u6216\u5176\u4ED6\u7EC8\u7AEF\u73AF\u5883", active: pickerOpen, onClick: () => setPickerOpen(prev => !prev), children: _jsx(TermIcons.chevronDown, { size: 14 }) }), pickerOpen && (_jsxs("div", { className: "sessivra-term-picker-menu", role: "menu", "aria-label": "\u9009\u62E9\u7EC8\u7AEF\u914D\u7F6E", children: [sshProfiles.length > 0 && _jsx("div", { className: "sessivra-term-picker-group", children: "\u8FDC\u7A0B SSH \u4E3B\u673A" }), sshProfiles.map(profile => {
                                        const sshDesc = `SSH · ${profile.username ? `${profile.username}@` : ''}${profile.host ?? ''}:${profile.port ?? 22}`;
                                        return (_jsx(TermTooltip, { label: sshDesc, side: "right", children: _jsxs("button", { type: "button", role: "menuitem", className: "sessivra-term-picker-item", onClick: () => void handleOpenProfile(profile), children: [_jsx("span", { className: "sessivra-term-picker-item-icon", "data-kind": "ssh", "aria-hidden": "true", children: _jsx(TermIcons.server, { size: 14 }) }), _jsx("span", { className: "sessivra-term-picker-item-label", children: profile.name })] }) }, profile.id));
                                    }), _jsx("div", { className: "sessivra-term-picker-group", children: "\u672C\u673A\u4E0E WSL \u73AF\u5883" }), localProfiles.map(profile => {
                                        const localDesc = profile.kind === 'wsl'
                                            ? `WSL · ${profile.wslDistro || 'Linux'}`
                                            : profile.elevated
                                                ? `管理员权限 · ${profile.shellDialect}`
                                                : `本机终端 · ${profile.shellDialect}`;
                                        return (_jsx(TermTooltip, { label: localDesc, side: "right", children: _jsxs("button", { type: "button", role: "menuitem", className: "sessivra-term-picker-item", onClick: () => void handleOpenProfile(profile), children: [_jsx("span", { className: "sessivra-term-picker-item-icon", "data-kind": profile.elevated ? 'admin' : 'local', "aria-hidden": "true", children: profile.elevated ? _jsx(TermIcons.shield, { size: 14 }) : _jsx(TermIcons.terminal, { size: 14 }) }), _jsx("span", { className: "sessivra-term-picker-item-label", children: profile.name })] }) }, profile.id));
                                    }), _jsx("div", { style: { paddingTop: 6, borderTop: '1px solid var(--dsw-alias-border-l2)', marginTop: 4 }, children: _jsx(TermButton, { size: "sm", variant: "outline", style: { width: '100%' }, onClick: () => {
                                                setPickerOpen(false);
                                                onOpenHostManager();
                                            }, children: "\u914D\u7F6E\u8FDC\u7A0B\u4E3B\u673A\u4E0E\u5B89\u5168\u7B56\u7565\u2026" }) })] }))] }), _jsxs("div", { className: "sessivra-term-tabbar-actions", children: [showSwitcherBar && onSwitchToDocs && (_jsx(TermIconButton, { id: "sessivra-term-workbench-docs", label: "\u5207\u6362\u5230\u534F\u4F5C\u6587\u6863", onClick: onSwitchToDocs, children: _jsx(TermIcons.doc, { size: 15 }) })), activeSession && (_jsxs(_Fragment, { children: [_jsx(TermIconButton, { id: "sessivra-term-workbench-monitor", label: monitorOpen ? '关闭资源监控' : '资源监控', active: monitorOpen, onClick: () => setMonitorOpen(v => !v), children: _jsx(TermIcons.activity, { size: 15 }) }), _jsx(TermIconButton, { id: "sessivra-term-workbench-files", label: filesOpen ? '收起文件管理' : '文件管理', active: filesOpen, onClick: () => setFilesOpen(v => !v), children: _jsx(TermIcons.folder, { size: 15 }) })] })), activeSession && (_jsx(TermIconButton, { id: "sessivra-term-workbench-lock", label: lockActionLabel, active: activeSession.controlMode !== 'shared', tone: activeSession.controlMode === 'agent-busy'
                                    ? 'info'
                                    : activeSession.controlMode === 'user-locked'
                                        ? 'warning'
                                        : 'default', disabled: busyAction, onClick: () => {
                                    setBusyAction(true);
                                    const run = activeSession.controlMode === 'agent-busy'
                                        ? store.interruptSession(activeSession.termSessionId)
                                        : store.setControlMode(activeSession.termSessionId, activeSession.controlMode === 'user-locked' ? 'shared' : 'user-locked');
                                    void run.finally(() => setBusyAction(false));
                                }, children: activeSession.controlMode === 'agent-busy' ? (_jsx(TermIcons.interrupt, { size: 15 })) : activeSession.controlMode === 'user-locked' ? (_jsx(TermIcons.lockClosed, { size: 15 })) : (_jsx(TermIcons.lockOpen, { size: 15 })) })), _jsx(TermIconButton, { id: "sessivra-term-workbench-settings", label: "\u7EC8\u7AEF\u4E0E\u8FDC\u7A0B\u4E3B\u673A\u7BA1\u7406", onClick: onOpenHostManager, children: _jsx(TermIcons.settings, { size: 15 }) }), _jsx(TermIconButton, { id: "sessivra-term-workbench-fullscreen", label: snap.fullscreen ? '退出全屏' : '全屏', active: snap.fullscreen, onClick: () => store.setFullscreen(!snap.fullscreen), children: snap.fullscreen ? _jsx(TermIcons.exitFullscreen, { size: 15 }) : _jsx(TermIcons.fullscreen, { size: 15 }) }), _jsx(TermIconButton, { id: "sessivra-term-workbench-collapse", label: "\u6536\u8D77\u7EC8\u7AEF", onClick: () => store.setOpen(false), children: _jsx(TermIcons.collapseRight, { size: 15 }) })] })] }), activeSession && monitorOpen && (_jsx(TerminalMonitorBar, { store: store, session: activeSession, active: snap.open && snap.activeRightTab === 'terminal' })), openError && (_jsxs("div", { id: "sessivra-term-open-error", className: "sessivra-term-open-error", role: "alert", children: [_jsx("span", { children: openError }), _jsx(TermIconButton, { label: "\u5173\u95ED\u9519\u8BEF\u63D0\u793A", className: "sessivra-term-icon-btn-sm", onClick: () => setOpenError(''), children: _jsx(TermIcons.closeX, { size: 12 }) })] })), activeSession && activeSession.waitingInput && (_jsx(WaitingInputBanner, { session: activeSession, onInterrupt: () => void store.interruptSession(activeSession.termSessionId) })), shownApprovals.map(approval => (_jsx(ApprovalCard, { approval: approval, onDecide: (approvalId, decision, rule) => store.decideApproval(approvalId, decision, rule) }, approval.id))), _jsx("div", { className: "sessivra-term-screen-stage", children: !activeSession ? (_jsxs("div", { className: "sessivra-term-empty", children: [_jsx("span", { children: snap.error ? `终端启动失败：${snap.error}` : '正在启动终端…' }), snap.error && (_jsx(TermButton, { size: "sm", variant: "outline", onClick: () => void store.ensureDefaultSession(), children: "\u91CD\u8BD5" }))] })) : useNativeXterm ? (_jsx(_Fragment, { children: snap.sessions.map(session => {
                        const isTabActive = activeSession?.termSessionId === session.termSessionId;
                        const sessionPty = session.isPty === true;
                        const sessionWritable = session.state === 'running'
                            && (session.controlMode !== 'agent-busy' || session.waitingInput === true);
                        return (_jsx(NativeXtermScreen, { termSessionId: session.termSessionId, active: isTabActive, isPty: sessionPty, writable: sessionWritable, visible: snap.open && snap.activeRightTab === 'terminal' && isTabActive, rawStream: snap.rawStreams?.[session.termSessionId], onWriteInput: data => void store.writeInput(session.termSessionId, data), onRunCommand: cmd => void store.runUserCommand(session.termSessionId, cmd), onResize: (cols, rows) => void store.resizeSession(session.termSessionId, cols, rows) }, session.termSessionId));
                    }) })) : (_jsxs("div", { ref: viewportRef, tabIndex: 0, className: "sessivra-term-viewport", "aria-label": "\u7EC8\u7AEF\u8F93\u51FA\u5C4F\u5E55", onClick: handleViewportClick, onFocus: e => {
                        if (e.target === viewportRef.current && canTypeInline) {
                            setInputFocused(true);
                            focusTerminalInput();
                        }
                    }, onBlur: e => {
                        if (e.target === viewportRef.current && !viewportRef.current?.contains(e.relatedTarget)) {
                            setInputFocused(false);
                        }
                    }, onKeyDown: e => {
                        if (e.target === imeInputRef.current)
                            return;
                        handleTerminalKeyDown(e, 'viewport');
                    }, onPaste: e => {
                        if (e.target === imeInputRef.current)
                            return;
                        handleTerminalPaste(e);
                    }, children: [isPtySession ? (_jsxs(_Fragment, { children: [historyLines.map(line => {
                                    const isCursorLine = canTypeInline && line.lineNumber === ptyCursorLineNumber;
                                    if (!isCursorLine) {
                                        return (_jsx("div", { className: "sessivra-term-line", children: line.spans.length === 0 ? ' ' : renderStyledSpans(line.spans, `l-${line.lineNumber}`) }, line.lineNumber));
                                    }
                                    const cursorCol = Math.max(0, screen?.cursor?.col ?? line.text.length);
                                    const split = splitSpansAtCol(line.spans, cursorCol);
                                    return (_jsxs("div", { className: "sessivra-term-line sessivra-term-active-line", children: [renderStyledSpans(split.before, `lb-${line.lineNumber}`), _jsx("span", { ref: cursorRef, className: "sessivra-term-cursor", "data-focused": inputFocused, "data-fg": split.atStyle?.fg, "data-bold": split.atStyle?.bold, "data-dim": split.atStyle?.dim, children: split.atChar }), renderStyledSpans(split.after, `la-${line.lineNumber}`)] }, line.lineNumber));
                                }), canTypeInline && !historyLines.some(line => line.lineNumber === ptyCursorLineNumber) && (_jsx("div", { className: "sessivra-term-line sessivra-term-active-line", children: _jsx("span", { ref: cursorRef, className: "sessivra-term-cursor", "data-focused": inputFocused, children: '\u00a0' }) }))] })) : (_jsxs(_Fragment, { children: [historyLines.map(line => (_jsx("div", { className: "sessivra-term-line", children: line.spans.length === 0 ? ' ' : renderStyledSpans(line.spans, `h-${line.lineNumber}`) }, line.lineNumber))), _jsxs("div", { className: "sessivra-term-line sessivra-term-active-line", children: [lastLine && renderStyledSpans(lastLine.spans, `last-${lastLine.lineNumber}`), canTypeInline && (_jsxs(_Fragment, { children: [beforeCursor && _jsx("span", { className: "sessivra-term-span", children: beforeCursor }), _jsx("span", { ref: cursorRef, className: "sessivra-term-cursor", "data-focused": inputFocused, children: atCursor }), afterCursor && _jsx("span", { className: "sessivra-term-span", children: afterCursor })] }))] })] })), imeTextarea] })) }), activeSession && filesOpen && (_jsx(TerminalFilesDrawer, { store: store, session: activeSession, heightPercent: filesHeightPct, onHeightPercentChange: setFilesHeightPct, onClose: () => setFilesOpen(false) }))] }));
}
