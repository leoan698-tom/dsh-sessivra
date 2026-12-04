import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef, useState } from 'react';
import { TermButton, TermIconButton, TermIcons, TermModal, TermTooltip } from './terminal-ui-primitives.js';
function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0)
        return '0 B';
    if (bytes < 1024)
        return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024)
        return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} K`;
    const mb = kb / 1024;
    if (mb < 1024)
        return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} M`;
    const gb = mb / 1024;
    return `${gb.toFixed(1)} G`;
}
function formatRate(bytesPerSec) {
    if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0)
        return '0 B/s';
    return `${formatBytes(bytesPerSec)}/s`;
}
function formatCompactRate(bytesPerSec) {
    if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0)
        return '0B/s';
    if (bytesPerSec < 1024)
        return `${Math.round(bytesPerSec)}B/s`;
    const kb = bytesPerSec / 1024;
    if (kb < 1024)
        return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)}K/s`;
    const mb = kb / 1024;
    if (mb < 1024)
        return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)}M/s`;
    return `${(mb / 1024).toFixed(1)}G/s`;
}
function splitNameStemExt(name) {
    const dot = name.lastIndexOf('.');
    if (dot <= 0 || dot === name.length - 1)
        return { stem: name, ext: '' };
    return { stem: name.slice(0, dot), ext: name.slice(dot) };
}
function quotePathForShell(path, dialect) {
    if (dialect === 'cmd') {
        return /[\s&()^]/.test(path) ? `"${path.replace(/"/g, '')}"` : path;
    }
    if (dialect === 'pwsh' || dialect === 'powershell') {
        return `'${path.replace(/'/g, "''")}'`;
    }
    return `'${path.replace(/'/g, "'\\''")}'`;
}
function bufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
}
function triggerBase64Download(fileName, dataBase64) {
    const binary = atob(dataBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++)
        bytes[i] = binary.charCodeAt(i);
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function WaitingInputBanner({ session, onInterrupt, }) {
    if (!session.waitingInput)
        return null;
    const promptText = session.waitingInputPrompt?.trim();
    return (_jsxs("div", { id: "sessivra-term-waiting-banner", className: "sessivra-term-waiting-banner", role: "status", "aria-live": "polite", children: [_jsxs("div", { className: "sessivra-term-waiting-text", children: [_jsx("span", { className: "sessivra-term-waiting-icon", "aria-hidden": "true", children: _jsx(TermIcons.alert, { size: 14 }) }), promptText && _jsx("code", { className: "sessivra-term-waiting-prompt", children: promptText }), _jsx("span", { className: "sessivra-term-waiting-hint", children: "\u8BF7\u76F4\u63A5\u5728\u4E0B\u65B9\u7EC8\u7AEF\u8F93\u5165\u5E76\u6309\u56DE\u8F66\uFF08\u52FF\u5728\u5BF9\u8BDD\u4E2D\u53D1\u9001\u5BC6\u7801\uFF09" })] }), _jsx(TermIconButton, { id: "sessivra-term-waiting-interrupt", label: "\u4E2D\u65AD\u5F53\u524D\u547D\u4EE4 (Ctrl+C)", tone: "warning", className: "sessivra-term-icon-btn-sm", onClick: onInterrupt, children: _jsx(TermIcons.interrupt, { size: 14 }) })] }));
}
export function TerminalMonitorBar({ store, session, active, }) {
    const [metrics, setMetrics] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [topOpen, setTopOpen] = useState(false);
    const inFlightRef = useRef(false);
    const wrapRef = useRef(null);
    const sampleOnce = async () => {
        if (inFlightRef.current || session.state !== 'running')
            return;
        inFlightRef.current = true;
        setLoading(true);
        try {
            const snap = await store.sampleMetrics(session.termSessionId);
            setMetrics(snap);
            setError('');
        }
        catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
        finally {
            inFlightRef.current = false;
            setLoading(false);
        }
    };
    useEffect(() => {
        setMetrics(null);
        setError('');
        setTopOpen(false);
        if (!active || session.state !== 'running')
            return;
        void sampleOnce();
        const timer = setInterval(() => {
            void sampleOnce();
        }, 5000);
        return () => clearInterval(timer);
    }, [active, session.termSessionId, session.state]);
    useEffect(() => {
        if (!topOpen)
            return;
        const onMouseDown = (event) => {
            if (wrapRef.current && !wrapRef.current.contains(event.target)) {
                setTopOpen(false);
            }
        };
        const onKeyDown = (event) => {
            if (event.key === 'Escape')
                setTopOpen(false);
        };
        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [topOpen]);
    const cpu = metrics?.cpuPercent ?? 0;
    const memPct = metrics?.memPercent ?? 0;
    const diskPct = metrics?.diskPercent;
    return (_jsxs("div", { id: "sessivra-term-monitor-bar", ref: wrapRef, className: "sessivra-term-monitor-bar", children: [_jsx("div", { className: "sessivra-term-monitor-metrics", children: metrics ? (_jsxs(_Fragment, { children: [_jsx(TermTooltip, { label: `CPU 使用率 ${cpu.toFixed(1)}%`, side: "bottom", children: _jsxs("span", { className: "sessivra-term-metric", "data-warn": cpu >= 85, children: [_jsx("span", { className: "sessivra-term-metric-k", children: "CPU" }), _jsx("span", { className: "sessivra-term-metric-bar", "aria-hidden": "true", children: _jsx("span", { className: "sessivra-term-metric-fill", style: { width: `${Math.min(100, cpu)}%` } }) }), _jsxs("span", { className: "sessivra-term-metric-v", children: [cpu.toFixed(1), "%"] })] }) }), _jsx(TermTooltip, { label: `内存已用 ${formatBytes(metrics.memUsedBytes)} / 总计 ${formatBytes(metrics.memTotalBytes)} (${memPct.toFixed(1)}%)`, side: "bottom", children: _jsxs("span", { className: "sessivra-term-metric sessivra-term-metric-mem", "data-warn": memPct >= 88, children: [_jsx("span", { className: "sessivra-term-metric-k", children: "MEM" }), _jsxs("span", { className: "sessivra-term-metric-v", children: [_jsxs("span", { className: "sessivra-term-mem-long", children: [formatBytes(metrics.memUsedBytes), "/", formatBytes(metrics.memTotalBytes), " (", Math.round(memPct), "%)"] }), _jsxs("span", { className: "sessivra-term-mem-short", "aria-hidden": "true", children: [Math.round(memPct), "%"] })] })] }) }), diskPct !== undefined && (_jsx(TermTooltip, { label: `磁盘 ${metrics.diskMount ? `(${metrics.diskMount}) ` : ''}${metrics.diskUsedBytes !== undefined && metrics.diskTotalBytes !== undefined
                                ? `${formatBytes(metrics.diskUsedBytes)} / ${formatBytes(metrics.diskTotalBytes)} · `
                                : ''}${Math.round(diskPct)}%`, side: "bottom", children: _jsxs("span", { className: "sessivra-term-metric", "data-warn": diskPct >= 90, children: [_jsx("span", { className: "sessivra-term-metric-k", children: "DISK" }), _jsxs("span", { className: "sessivra-term-metric-v", children: [Math.round(diskPct), "%"] })] }) })), _jsx(TermTooltip, { label: `网络上行 ${formatRate(metrics.txBytesPerSec)} · 下行 ${formatRate(metrics.rxBytesPerSec)}`, side: "bottom", children: _jsxs("span", { className: "sessivra-term-metric sessivra-term-metric-net", children: [_jsx("span", { className: "sessivra-term-metric-k", children: "NET" }), _jsxs("span", { className: "sessivra-term-metric-v", children: ["\u2191", formatCompactRate(metrics.txBytesPerSec), " \u2193", formatCompactRate(metrics.rxBytesPerSec)] })] }) })] })) : (_jsx("span", { className: "sessivra-term-monitor-placeholder", children: error ? `监控失败：${error}` : loading ? '正在采集主机指标…' : '等待采集…' })) }), _jsxs("div", { className: "sessivra-term-monitor-actions", children: [_jsx(TermIconButton, { id: "sessivra-term-top-toggle", label: "\u67E5\u770B Top \u8FDB\u7A0B", active: topOpen, className: "sessivra-term-icon-btn-sm", onClick: () => setTopOpen(v => !v), children: _jsx(TermIcons.activity, { size: 13 }) }), _jsx(TermIconButton, { id: "sessivra-term-monitor-refresh", label: "\u7ACB\u5373\u5237\u65B0\u76D1\u63A7", className: "sessivra-term-icon-btn-sm", disabled: loading, onClick: () => void sampleOnce(), children: _jsx(TermIcons.refresh, { size: 13 }) })] }), topOpen && (_jsxs("div", { id: "sessivra-term-top-popover", className: "sessivra-term-top-popover", role: "dialog", "aria-label": "Top \u8FDB\u7A0B", children: [_jsxs("div", { className: "sessivra-term-top-head", children: [_jsxs("span", { children: ["Top \u8FDB\u7A0B (", session.profileName, ")"] }), _jsx(TermIconButton, { label: "\u5173\u95ED\u8FDB\u7A0B\u6D6E\u5C42", className: "sessivra-term-icon-btn-sm", onClick: () => setTopOpen(false), children: _jsx(TermIcons.closeX, { size: 12 }) })] }), !metrics || metrics.topProcesses.length === 0 ? (_jsx("div", { className: "sessivra-term-top-empty", children: "\u6682\u65E0\u8FDB\u7A0B\u6837\u672C" })) : (_jsx("div", { className: "sessivra-term-top-table-wrap", tabIndex: 0, role: "region", "aria-label": "Top \u8FDB\u7A0B\u8868", children: _jsxs("table", { className: "sessivra-term-top-table", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "PID" }), _jsx("th", { children: "\u8FDB\u7A0B" }), _jsx("th", { children: "CPU" }), _jsx("th", { children: "MEM" })] }) }), _jsx("tbody", { children: metrics.topProcesses.map(proc => (_jsxs("tr", { children: [_jsx("td", { children: proc.pid }), _jsx("th", { title: proc.command, children: proc.command }), _jsxs("td", { children: [proc.cpuPercent.toFixed(1), "%"] }), _jsxs("td", { children: [proc.memPercent.toFixed(1), "%"] })] }, `${proc.pid}-${proc.command}`))) })] }) }))] }))] }));
}
export function TerminalFilesDrawer({ store, session, heightPercent, onHeightPercentChange, onClose, }) {
    const [listing, setListing] = useState(null);
    const [pathInput, setPathInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [createMode, setCreateMode] = useState(null);
    const [createName, setCreateName] = useState('');
    const [confirmDeletePath, setConfirmDeletePath] = useState(null);
    const [editorState, setEditorState] = useState(null);
    const fileInputRef = useRef(null);
    const drawerRef = useRef(null);
    const prevTermIdRef = useRef('');
    const prevSessionCwdRef = useRef(session.cwd);
    const followSessionCwdRef = useRef(true);
    const loadDir = async (targetPath) => {
        if (session.state !== 'running')
            return;
        setLoading(true);
        setError('');
        setConfirmDeletePath(null);
        try {
            const res = await store.listFiles(session.termSessionId, targetPath);
            setListing(res);
            setPathInput(res.cwd);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
        finally {
            setLoading(false);
        }
    };
    useEffect(() => {
        if (prevTermIdRef.current !== session.termSessionId) {
            prevTermIdRef.current = session.termSessionId;
            prevSessionCwdRef.current = session.cwd;
            followSessionCwdRef.current = true;
            setListing(null);
            setCreateMode(null);
            setConfirmDeletePath(null);
            void loadDir();
            return;
        }
        if (prevSessionCwdRef.current !== session.cwd) {
            prevSessionCwdRef.current = session.cwd;
            if (followSessionCwdRef.current && session.state === 'running' && session.cwd && listing?.cwd !== session.cwd) {
                void loadDir(session.cwd);
            }
        }
    }, [session.termSessionId, session.cwd, session.state]);
    const handleOpenEditor = async (entry) => {
        setError('');
        try {
            const res = await store.readFile(session.termSessionId, entry.path);
            setEditorState({ path: res.path, content: res.content, saving: false, error: '' });
        }
        catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };
    const handleDownload = async (entry) => {
        setError('');
        try {
            const res = await store.downloadFile(session.termSessionId, entry.path);
            triggerBase64Download(res.fileName, res.dataBase64);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };
    const handleUploadSelection = async (files) => {
        if (!files || files.length === 0 || !listing)
            return;
        setLoading(true);
        setError('');
        try {
            for (const file of Array.from(files)) {
                const buf = await file.arrayBuffer();
                const dataBase64 = bufferToBase64(buf);
                await store.uploadFile(session.termSessionId, listing.cwd, file.name, dataBase64);
            }
            await loadDir(listing.cwd);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : String(err));
            setLoading(false);
        }
        finally {
            if (fileInputRef.current)
                fileInputRef.current.value = '';
        }
    };
    const handleConfirmCreate = async () => {
        if (!listing || !createMode)
            return;
        const clean = createName.trim();
        if (!clean)
            return;
        setError('');
        try {
            if (createMode === 'dir') {
                await store.mkdirPath(session.termSessionId, listing.cwd, clean);
                setCreateMode(null);
                setCreateName('');
                await loadDir(listing.cwd);
            }
            else {
                const joined = listing.cwd === '/'
                    ? `/${clean}`
                    : listing.cwd.endsWith(listing.sep)
                        ? `${listing.cwd}${clean}`
                        : `${listing.cwd}${listing.sep}${clean}`;
                await store.writeFile(session.termSessionId, joined, '');
                setCreateMode(null);
                setCreateName('');
                await loadDir(listing.cwd);
                setEditorState({ path: joined, content: '', saving: false, error: '' });
            }
        }
        catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };
    const handleDeleteEntry = async (entry) => {
        if (confirmDeletePath !== entry.path) {
            setConfirmDeletePath(entry.path);
            return;
        }
        setError('');
        try {
            await store.deletePath(session.termSessionId, entry.path);
            setConfirmDeletePath(null);
            await loadDir(listing?.cwd);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };
    const handleSaveEditor = async () => {
        if (!editorState)
            return;
        setEditorState(prev => (prev ? { ...prev, saving: true, error: '' } : null));
        try {
            await store.writeFile(session.termSessionId, editorState.path, editorState.content);
            setEditorState(null);
            await loadDir(listing?.cwd);
        }
        catch (err) {
            setEditorState(prev => (prev ? { ...prev, saving: false, error: err instanceof Error ? err.message : String(err) } : null));
        }
    };
    const startResizeDrag = (event) => {
        const parent = drawerRef.current?.parentElement;
        if (!parent)
            return;
        event.preventDefault();
        const rect = parent.getBoundingClientRect();
        const onMove = (moveEvt) => {
            if (rect.height <= 0)
                return;
            const pct = ((rect.bottom - moveEvt.clientY) / rect.height) * 100;
            onHeightPercentChange(Math.max(24, Math.min(68, Math.round(pct))));
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };
    return (_jsxs("section", { id: "sessivra-term-files-drawer", ref: drawerRef, className: "sessivra-term-files-drawer", style: { height: `${heightPercent}%` }, "aria-label": "\u6587\u4EF6\u7BA1\u7406", children: [_jsx("div", { role: "separator", "aria-orientation": "horizontal", "aria-label": "\u8C03\u6574\u6587\u4EF6\u7BA1\u7406\u9762\u677F\u9AD8\u5EA6", className: "sessivra-term-files-resizer", onPointerDown: startResizeDrag }), _jsxs("div", { className: "sessivra-term-files-toolbar", children: [_jsx(TermIconButton, { id: "sessivra-term-files-up", label: "\u4E0A\u7EA7\u76EE\u5F55", className: "sessivra-term-icon-btn-sm", disabled: loading || !listing?.parentPath, onClick: () => {
                            if (!listing?.parentPath)
                                return;
                            followSessionCwdRef.current = false;
                            void loadDir(listing.parentPath);
                        }, children: _jsx(TermIcons.arrowUp, { size: 13 }) }), _jsx(TermIconButton, { id: "sessivra-term-files-sync", label: "\u540C\u6B65\u7EC8\u7AEF\u5F53\u524D\u76EE\u5F55", className: "sessivra-term-icon-btn-sm", disabled: loading, onClick: () => {
                            followSessionCwdRef.current = true;
                            void loadDir(session.cwd);
                        }, children: _jsx(TermIcons.syncCwd, { size: 13 }) }), _jsx("form", { className: "sessivra-term-files-path-form", onSubmit: e => {
                            e.preventDefault();
                            followSessionCwdRef.current = false;
                            void loadDir(pathInput);
                        }, children: _jsx("input", { id: "sessivra-term-files-path", "aria-label": "\u5F53\u524D\u8DEF\u5F84", className: "sessivra-term-input sessivra-term-files-path-input", value: pathInput, onChange: e => setPathInput(e.target.value), placeholder: "\u8F93\u5165\u76EE\u5F55\u8DEF\u5F84\u5E76\u56DE\u8F66" }) }), _jsx(TermIconButton, { id: "sessivra-term-files-refresh", label: "\u5237\u65B0\u76EE\u5F55", className: "sessivra-term-icon-btn-sm", disabled: loading, onClick: () => void loadDir(listing?.cwd ?? pathInput), children: _jsx(TermIcons.refresh, { size: 13 }) }), _jsx(TermIconButton, { id: "sessivra-term-files-mkdir", label: "\u65B0\u5EFA\u6587\u4EF6\u5939", active: createMode === 'dir', className: "sessivra-term-icon-btn-sm", disabled: !listing, onClick: () => {
                            setCreateMode(m => (m === 'dir' ? null : 'dir'));
                            setCreateName('');
                        }, children: _jsx(TermIcons.folderPlus, { size: 13 }) }), _jsx(TermIconButton, { id: "sessivra-term-files-newfile", label: "\u65B0\u5EFA\u6587\u4EF6", active: createMode === 'file', className: "sessivra-term-icon-btn-sm", disabled: !listing, onClick: () => {
                            setCreateMode(m => (m === 'file' ? null : 'file'));
                            setCreateName('');
                        }, children: _jsx(TermIcons.filePlus, { size: 13 }) }), _jsx(TermIconButton, { id: "sessivra-term-files-upload", label: "\u4E0A\u4F20\u6587\u4EF6\u5230\u5F53\u524D\u76EE\u5F55", className: "sessivra-term-icon-btn-sm", disabled: !listing || loading, onClick: () => fileInputRef.current?.click(), children: _jsx(TermIcons.upload, { size: 13 }) }), _jsx("input", { ref: fileInputRef, type: "file", multiple: true, hidden: true, onChange: e => void handleUploadSelection(e.target.files) }), _jsx(TermIconButton, { id: "sessivra-term-files-close", label: "\u5173\u95ED\u6587\u4EF6\u7BA1\u7406", className: "sessivra-term-icon-btn-sm", onClick: onClose, children: _jsx(TermIcons.closeX, { size: 13 }) })] }), createMode && (_jsxs("div", { className: "sessivra-term-files-inline-create", children: [_jsx("input", { id: "sessivra-term-files-create-input", "aria-label": createMode === 'dir' ? '新建文件夹名称' : '新建文件名称', className: "sessivra-term-input", style: { flex: 1, height: 26, fontSize: 12 }, value: createName, placeholder: createMode === 'dir' ? '输入文件夹名称…' : '输入文件名（如 .env）…', autoFocus: true, onChange: e => setCreateName(e.target.value), onKeyDown: e => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleConfirmCreate();
                            }
                            else if (e.key === 'Escape') {
                                setCreateMode(null);
                            }
                        } }), _jsx(TermIconButton, { id: "sessivra-term-files-create-confirm", label: createMode === 'dir' ? '确认新建文件夹' : '确认新建文件', tone: "info", className: "sessivra-term-icon-btn-sm", onClick: () => void handleConfirmCreate(), children: _jsx(TermIcons.check, { size: 13 }) }), _jsx(TermIconButton, { id: "sessivra-term-files-create-cancel", label: "\u53D6\u6D88\u65B0\u5EFA", className: "sessivra-term-icon-btn-sm", onClick: () => setCreateMode(null), children: _jsx(TermIcons.closeX, { size: 13 }) })] })), error && (_jsx("div", { className: "sessivra-term-files-error", role: "alert", children: error })), _jsx("div", { tabIndex: 0, role: "region", "aria-label": "\u6587\u4EF6\u5217\u8868", className: "sessivra-term-files-table-wrap", children: !listing ? (_jsx("div", { className: "sessivra-term-files-empty", children: loading ? '正在加载目录…' : '暂无目录内容' })) : listing.entries.length === 0 ? (_jsx("div", { className: "sessivra-term-files-empty", children: "\u5F53\u524D\u76EE\u5F55\u4E3A\u7A7A" })) : (_jsxs("table", { className: "sessivra-term-files-table", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "\u540D\u79F0" }), _jsx("th", { style: { width: 66 }, children: "\u5927\u5C0F" }), _jsx("th", { style: { width: 112 }, children: "\u64CD\u4F5C" })] }) }), _jsx("tbody", { children: listing.entries.map(entry => {
                                const { stem, ext } = entry.kind === 'dir'
                                    ? { stem: entry.name, ext: '' }
                                    : splitNameStemExt(entry.name);
                                const confirming = confirmDeletePath === entry.path;
                                return (_jsxs("tr", { children: [_jsx("th", { children: _jsx(TermTooltip, { label: `${entry.kind === 'dir' ? '目录' : entry.kind === 'symlink' ? '符号链接' : '文件'} · ${entry.path}`, side: "top", children: _jsxs("button", { type: "button", className: "sessivra-term-files-name-btn", onClick: () => {
                                                        if (entry.kind === 'dir') {
                                                            followSessionCwdRef.current = false;
                                                            void loadDir(entry.path);
                                                        }
                                                        else {
                                                            void handleOpenEditor(entry);
                                                        }
                                                    }, children: [_jsx("span", { className: "sessivra-term-files-entry-icon", "data-kind": entry.kind, "aria-hidden": "true", children: entry.kind === 'dir' ? (_jsx(TermIcons.folder, { size: 14 })) : entry.kind === 'symlink' ? (_jsx(TermIcons.symlink, { size: 14 })) : (_jsx(TermIcons.file, { size: 14 })) }), _jsxs("span", { className: "sessivra-term-filename", children: [_jsx("span", { children: stem }), ext] })] }) }) }), _jsx("td", { className: "sessivra-term-files-size", children: entry.kind === 'dir' ? '-' : formatBytes(entry.size) }), _jsx("td", { children: _jsxs("div", { className: "sessivra-term-files-row-actions", children: [entry.kind !== 'dir' && (_jsxs(_Fragment, { children: [_jsx(TermIconButton, { label: `在线编辑 ${entry.name}`, className: "sessivra-term-icon-btn-sm", onClick: () => void handleOpenEditor(entry), children: _jsx(TermIcons.edit, { size: 12 }) }), _jsx(TermIconButton, { label: `下载 ${entry.name}`, className: "sessivra-term-icon-btn-sm", onClick: () => void handleDownload(entry), children: _jsx(TermIcons.download, { size: 12 }) })] })), _jsx(TermIconButton, { label: `插入路径到终端 ${entry.name}`, className: "sessivra-term-icon-btn-sm", onClick: () => void store.writeInput(session.termSessionId, `${quotePathForShell(entry.path, session.shellDialect)} `), children: _jsx(TermIcons.terminalInsert, { size: 12 }) }), _jsx(TermIconButton, { label: confirming ? `再次点击确认删除 ${entry.name}` : `删除 ${entry.name}`, tone: confirming ? 'warning' : 'default', active: confirming, className: "sessivra-term-icon-btn-sm", onClick: () => void handleDeleteEntry(entry), children: _jsx(TermIcons.trash, { size: 12 }) })] }) })] }, entry.path));
                            }) })] })) }), _jsx(TermModal, { open: Boolean(editorState), onClose: () => setEditorState(null), title: editorState ? `编辑文件：${editorState.path}` : '编辑文件', statusBar: editorState?.error ? _jsx("span", { className: "sessivra-term-test-status", "data-ok": "false", children: editorState.error }) : undefined, footer: editorState && (_jsxs(_Fragment, { children: [_jsx(TermButton, { variant: "outline", size: "sm", onClick: () => setEditorState(null), children: "\u53D6\u6D88" }), _jsx(TermButton, { id: "sessivra-term-file-save-btn", variant: "primary", size: "sm", disabled: editorState.saving, onClick: () => void handleSaveEditor(), children: editorState.saving ? '保存中…' : '保存更改' })] })), children: editorState && (_jsx("textarea", { id: "sessivra-term-file-editor-textarea", "aria-label": "\u6587\u4EF6\u5185\u5BB9", className: "sessivra-term-textarea sessivra-term-file-editor-area", value: editorState.content, onChange: e => setEditorState(prev => (prev ? { ...prev, content: e.target.value } : null)) })) })] }));
}
