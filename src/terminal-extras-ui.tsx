import React, { useEffect, useRef, useState } from 'react';
import type {
  TerminalFileEntry,
  TerminalFileListResult,
  TerminalMetricsSnapshot,
  TerminalSessionSummary,
} from './terminal-schema.js';
import type { TerminalStore } from './terminal-store.js';
import { TermButton, TermIconButton, TermIcons, TermModal, TermTooltip } from './terminal-ui-primitives.js';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} K`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} M`;
  const gb = mb / 1024;
  return `${gb.toFixed(1)} G`;
}

function formatRate(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s';
  return `${formatBytes(bytesPerSec)}/s`;
}

function formatCompactRate(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0B/s';
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)}B/s`;
  const kb = bytesPerSec / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)}K/s`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)}M/s`;
  return `${(mb / 1024).toFixed(1)}G/s`;
}

function splitNameStemExt(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return { stem: name, ext: '' };
  return { stem: name.slice(0, dot), ext: name.slice(dot) };
}

function quotePathForShell(path: string, dialect: TerminalSessionSummary['shellDialect']): string {
  if (dialect === 'cmd') {
    return /[\s&()^]/.test(path) ? `"${path.replace(/"/g, '')}"` : path;
  }
  if (dialect === 'pwsh' || dialect === 'powershell') {
    return `'${path.replace(/'/g, "''")}'`;
  }
  return `'${path.replace(/'/g, "'\\''")}'`;
}

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function triggerBase64Download(fileName: string, dataBase64: string): void {
  const binary = atob(dataBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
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

export function WaitingInputBanner({
  session,
  onInterrupt,
}: {
  session: TerminalSessionSummary;
  onInterrupt(): void;
}) {
  if (!session.waitingInput) return null;
  const promptText = session.waitingInputPrompt?.trim();
  return (
    <div id="sessivra-term-waiting-banner" className="sessivra-term-waiting-banner" role="status" aria-live="polite">
      <div className="sessivra-term-waiting-text">
        <span className="sessivra-term-waiting-icon" aria-hidden="true">
          <TermIcons.alert size={14} />
        </span>
        {promptText && <code className="sessivra-term-waiting-prompt">{promptText}</code>}
        <span className="sessivra-term-waiting-hint">请直接在下方终端输入并按回车（勿在对话中发送密码）</span>
      </div>
      <TermIconButton
        id="sessivra-term-waiting-interrupt"
        label="中断当前命令 (Ctrl+C)"
        tone="warning"
        className="sessivra-term-icon-btn-sm"
        onClick={onInterrupt}
      >
        <TermIcons.interrupt size={14} />
      </TermIconButton>
    </div>
  );
}

export function TerminalMonitorBar({
  store,
  session,
  active,
}: {
  store: TerminalStore;
  session: TerminalSessionSummary;
  active: boolean;
}) {
  const [metrics, setMetrics] = useState<TerminalMetricsSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [topOpen, setTopOpen] = useState(false);
  const inFlightRef = useRef(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const sampleOnce = async () => {
    if (inFlightRef.current || session.state !== 'running') return;
    inFlightRef.current = true;
    setLoading(true);
    try {
      const snap = await store.sampleMetrics(session.termSessionId);
      setMetrics(snap);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    setMetrics(null);
    setError('');
    setTopOpen(false);
    if (!active || session.state !== 'running') return;
    void sampleOnce();
    const timer = setInterval(() => {
      void sampleOnce();
    }, 5000);
    return () => clearInterval(timer);
  }, [active, session.termSessionId, session.state]);

  useEffect(() => {
    if (!topOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setTopOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTopOpen(false);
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

  return (
    <div id="sessivra-term-monitor-bar" ref={wrapRef} className="sessivra-term-monitor-bar">
      <div className="sessivra-term-monitor-metrics">
        {metrics ? (
          <>
            <TermTooltip label={`CPU 使用率 ${cpu.toFixed(1)}%`} side="bottom">
              <span className="sessivra-term-metric" data-warn={cpu >= 85}>
                <span className="sessivra-term-metric-k">CPU</span>
                <span className="sessivra-term-metric-bar" aria-hidden="true">
                  <span className="sessivra-term-metric-fill" style={{ width: `${Math.min(100, cpu)}%` }} />
                </span>
                <span className="sessivra-term-metric-v">{cpu.toFixed(1)}%</span>
              </span>
            </TermTooltip>
            <TermTooltip
              label={`内存已用 ${formatBytes(metrics.memUsedBytes)} / 总计 ${formatBytes(metrics.memTotalBytes)} (${memPct.toFixed(1)}%)`}
              side="bottom"
            >
              <span className="sessivra-term-metric sessivra-term-metric-mem" data-warn={memPct >= 88}>
                <span className="sessivra-term-metric-k">MEM</span>
                <span className="sessivra-term-metric-v">
                  <span className="sessivra-term-mem-long">
                    {formatBytes(metrics.memUsedBytes)}/{formatBytes(metrics.memTotalBytes)} ({Math.round(memPct)}%)
                  </span>
                  <span className="sessivra-term-mem-short" aria-hidden="true">
                    {Math.round(memPct)}%
                  </span>
                </span>
              </span>
            </TermTooltip>
            {diskPct !== undefined && (
              <TermTooltip
                label={`磁盘 ${metrics.diskMount ? `(${metrics.diskMount}) ` : ''}${
                  metrics.diskUsedBytes !== undefined && metrics.diskTotalBytes !== undefined
                    ? `${formatBytes(metrics.diskUsedBytes)} / ${formatBytes(metrics.diskTotalBytes)} · `
                    : ''
                }${Math.round(diskPct)}%`}
                side="bottom"
              >
                <span className="sessivra-term-metric" data-warn={diskPct >= 90}>
                  <span className="sessivra-term-metric-k">DISK</span>
                  <span className="sessivra-term-metric-v">{Math.round(diskPct)}%</span>
                </span>
              </TermTooltip>
            )}
            <TermTooltip
              label={`网络上行 ${formatRate(metrics.txBytesPerSec)} · 下行 ${formatRate(metrics.rxBytesPerSec)}`}
              side="bottom"
            >
              <span className="sessivra-term-metric sessivra-term-metric-net">
                <span className="sessivra-term-metric-k">NET</span>
                <span className="sessivra-term-metric-v">
                  ↑{formatCompactRate(metrics.txBytesPerSec)} ↓{formatCompactRate(metrics.rxBytesPerSec)}
                </span>
              </span>
            </TermTooltip>
          </>
        ) : (
          <span className="sessivra-term-monitor-placeholder">
            {error ? `监控失败：${error}` : loading ? '正在采集主机指标…' : '等待采集…'}
          </span>
        )}
      </div>

      <div className="sessivra-term-monitor-actions">
        <TermIconButton
          id="sessivra-term-top-toggle"
          label="查看 Top 进程"
          active={topOpen}
          className="sessivra-term-icon-btn-sm"
          onClick={() => setTopOpen(v => !v)}
        >
          <TermIcons.activity size={13} />
        </TermIconButton>
        <TermIconButton
          id="sessivra-term-monitor-refresh"
          label="立即刷新监控"
          className="sessivra-term-icon-btn-sm"
          disabled={loading}
          onClick={() => void sampleOnce()}
        >
          <TermIcons.refresh size={13} />
        </TermIconButton>
      </div>

      {topOpen && (
        <div id="sessivra-term-top-popover" className="sessivra-term-top-popover" role="dialog" aria-label="Top 进程">
          <div className="sessivra-term-top-head">
            <span>Top 进程 ({session.profileName})</span>
            <TermIconButton label="关闭进程浮层" className="sessivra-term-icon-btn-sm" onClick={() => setTopOpen(false)}>
              <TermIcons.closeX size={12} />
            </TermIconButton>
          </div>
          {!metrics || metrics.topProcesses.length === 0 ? (
            <div className="sessivra-term-top-empty">暂无进程样本</div>
          ) : (
            <div className="sessivra-term-top-table-wrap" tabIndex={0} role="region" aria-label="Top 进程表">
              <table className="sessivra-term-top-table">
                <thead>
                  <tr>
                    <th>PID</th>
                    <th>进程</th>
                    <th>CPU</th>
                    <th>MEM</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.topProcesses.map(proc => (
                    <tr key={`${proc.pid}-${proc.command}`}>
                      <td>{proc.pid}</td>
                      <th title={proc.command}>{proc.command}</th>
                      <td>{proc.cpuPercent.toFixed(1)}%</td>
                      <td>{proc.memPercent.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function TerminalFilesDrawer({
  store,
  session,
  heightPercent,
  onHeightPercentChange,
  onClose,
}: {
  store: TerminalStore;
  session: TerminalSessionSummary;
  heightPercent: number;
  onHeightPercentChange(nextPercent: number): void;
  onClose(): void;
}) {
  const [listing, setListing] = useState<TerminalFileListResult | null>(null);
  const [pathInput, setPathInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [createMode, setCreateMode] = useState<'dir' | 'file' | null>(null);
  const [createName, setCreateName] = useState('');
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const [editorState, setEditorState] = useState<{
    path: string;
    content: string;
    saving: boolean;
    error: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const prevTermIdRef = useRef('');
  const prevSessionCwdRef = useRef(session.cwd);
  const followSessionCwdRef = useRef(true);

  const loadDir = async (targetPath?: string) => {
    if (session.state !== 'running') return;
    setLoading(true);
    setError('');
    setConfirmDeletePath(null);
    try {
      const res = await store.listFiles(session.termSessionId, targetPath);
      setListing(res);
      setPathInput(res.cwd);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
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

  const handleOpenEditor = async (entry: TerminalFileEntry) => {
    setError('');
    try {
      const res = await store.readFile(session.termSessionId, entry.path);
      setEditorState({ path: res.path, content: res.content, saving: false, error: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDownload = async (entry: TerminalFileEntry) => {
    setError('');
    try {
      const res = await store.downloadFile(session.termSessionId, entry.path);
      triggerBase64Download(res.fileName, res.dataBase64);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUploadSelection = async (files: FileList | null) => {
    if (!files || files.length === 0 || !listing) return;
    setLoading(true);
    setError('');
    try {
      for (const file of Array.from(files)) {
        const buf = await file.arrayBuffer();
        const dataBase64 = bufferToBase64(buf);
        await store.uploadFile(session.termSessionId, listing.cwd, file.name, dataBase64);
      }
      await loadDir(listing.cwd);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmCreate = async () => {
    if (!listing || !createMode) return;
    const clean = createName.trim();
    if (!clean) return;
    setError('');
    try {
      if (createMode === 'dir') {
        await store.mkdirPath(session.termSessionId, listing.cwd, clean);
        setCreateMode(null);
        setCreateName('');
        await loadDir(listing.cwd);
      } else {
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
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteEntry = async (entry: TerminalFileEntry) => {
    if (confirmDeletePath !== entry.path) {
      setConfirmDeletePath(entry.path);
      return;
    }
    setError('');
    try {
      await store.deletePath(session.termSessionId, entry.path);
      setConfirmDeletePath(null);
      await loadDir(listing?.cwd);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveEditor = async () => {
    if (!editorState) return;
    setEditorState(prev => (prev ? { ...prev, saving: true, error: '' } : null));
    try {
      await store.writeFile(session.termSessionId, editorState.path, editorState.content);
      setEditorState(null);
      await loadDir(listing?.cwd);
    } catch (err) {
      setEditorState(prev => (prev ? { ...prev, saving: false, error: err instanceof Error ? err.message : String(err) } : null));
    }
  };

  const startResizeDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const parent = drawerRef.current?.parentElement;
    if (!parent) return;
    event.preventDefault();
    const rect = parent.getBoundingClientRect();
    const onMove = (moveEvt: PointerEvent) => {
      if (rect.height <= 0) return;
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

  return (
    <section
      id="sessivra-term-files-drawer"
      ref={drawerRef}
      className="sessivra-term-files-drawer"
      style={{ height: `${heightPercent}%` }}
      aria-label="文件管理"
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="调整文件管理面板高度"
        className="sessivra-term-files-resizer"
        onPointerDown={startResizeDrag}
      />
      <div className="sessivra-term-files-toolbar">
        <TermIconButton
          id="sessivra-term-files-up"
          label="上级目录"
          className="sessivra-term-icon-btn-sm"
          disabled={loading || !listing?.parentPath}
          onClick={() => {
            if (!listing?.parentPath) return;
            followSessionCwdRef.current = false;
            void loadDir(listing.parentPath);
          }}
        >
          <TermIcons.arrowUp size={13} />
        </TermIconButton>
        <TermIconButton
          id="sessivra-term-files-sync"
          label="同步终端当前目录"
          className="sessivra-term-icon-btn-sm"
          disabled={loading}
          onClick={() => {
            followSessionCwdRef.current = true;
            void loadDir(session.cwd);
          }}
        >
          <TermIcons.syncCwd size={13} />
        </TermIconButton>
        <form
          className="sessivra-term-files-path-form"
          onSubmit={e => {
            e.preventDefault();
            followSessionCwdRef.current = false;
            void loadDir(pathInput);
          }}
        >
          <input
            id="sessivra-term-files-path"
            aria-label="当前路径"
            className="sessivra-term-input sessivra-term-files-path-input"
            value={pathInput}
            onChange={e => setPathInput(e.target.value)}
            placeholder="输入目录路径并回车"
          />
        </form>
        <TermIconButton
          id="sessivra-term-files-refresh"
          label="刷新目录"
          className="sessivra-term-icon-btn-sm"
          disabled={loading}
          onClick={() => void loadDir(listing?.cwd ?? pathInput)}
        >
          <TermIcons.refresh size={13} />
        </TermIconButton>
        <TermIconButton
          id="sessivra-term-files-mkdir"
          label="新建文件夹"
          active={createMode === 'dir'}
          className="sessivra-term-icon-btn-sm"
          disabled={!listing}
          onClick={() => {
            setCreateMode(m => (m === 'dir' ? null : 'dir'));
            setCreateName('');
          }}
        >
          <TermIcons.folderPlus size={13} />
        </TermIconButton>
        <TermIconButton
          id="sessivra-term-files-newfile"
          label="新建文件"
          active={createMode === 'file'}
          className="sessivra-term-icon-btn-sm"
          disabled={!listing}
          onClick={() => {
            setCreateMode(m => (m === 'file' ? null : 'file'));
            setCreateName('');
          }}
        >
          <TermIcons.filePlus size={13} />
        </TermIconButton>
        <TermIconButton
          id="sessivra-term-files-upload"
          label="上传文件到当前目录"
          className="sessivra-term-icon-btn-sm"
          disabled={!listing || loading}
          onClick={() => fileInputRef.current?.click()}
        >
          <TermIcons.upload size={13} />
        </TermIconButton>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          onChange={e => void handleUploadSelection(e.target.files)}
        />
        <TermIconButton
          id="sessivra-term-files-close"
          label="关闭文件管理"
          className="sessivra-term-icon-btn-sm"
          onClick={onClose}
        >
          <TermIcons.closeX size={13} />
        </TermIconButton>
      </div>

      {createMode && (
        <div className="sessivra-term-files-inline-create">
          <input
            id="sessivra-term-files-create-input"
            aria-label={createMode === 'dir' ? '新建文件夹名称' : '新建文件名称'}
            className="sessivra-term-input"
            style={{ flex: 1, height: 26, fontSize: 12 }}
            value={createName}
            placeholder={createMode === 'dir' ? '输入文件夹名称…' : '输入文件名（如 .env）…'}
            autoFocus
            onChange={e => setCreateName(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleConfirmCreate();
              } else if (e.key === 'Escape') {
                setCreateMode(null);
              }
            }}
          />
          <TermIconButton
            id="sessivra-term-files-create-confirm"
            label={createMode === 'dir' ? '确认新建文件夹' : '确认新建文件'}
            tone="info"
            className="sessivra-term-icon-btn-sm"
            onClick={() => void handleConfirmCreate()}
          >
            <TermIcons.check size={13} />
          </TermIconButton>
          <TermIconButton
            id="sessivra-term-files-create-cancel"
            label="取消新建"
            className="sessivra-term-icon-btn-sm"
            onClick={() => setCreateMode(null)}
          >
            <TermIcons.closeX size={13} />
          </TermIconButton>
        </div>
      )}

      {error && (
        <div className="sessivra-term-files-error" role="alert">
          {error}
        </div>
      )}

      <div tabIndex={0} role="region" aria-label="文件列表" className="sessivra-term-files-table-wrap">
        {!listing ? (
          <div className="sessivra-term-files-empty">{loading ? '正在加载目录…' : '暂无目录内容'}</div>
        ) : listing.entries.length === 0 ? (
          <div className="sessivra-term-files-empty">当前目录为空</div>
        ) : (
          <table className="sessivra-term-files-table">
            <thead>
              <tr>
                <th>名称</th>
                <th style={{ width: 66 }}>大小</th>
                <th style={{ width: 112 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {listing.entries.map(entry => {
                const { stem, ext } = entry.kind === 'dir'
                  ? { stem: entry.name, ext: '' }
                  : splitNameStemExt(entry.name);
                const confirming = confirmDeletePath === entry.path;
                return (
                  <tr key={entry.path}>
                    <th>
                      <TermTooltip
                        label={`${entry.kind === 'dir' ? '目录' : entry.kind === 'symlink' ? '符号链接' : '文件'} · ${entry.path}`}
                        side="top"
                      >
                        <button
                          type="button"
                          className="sessivra-term-files-name-btn"
                          onClick={() => {
                            if (entry.kind === 'dir') {
                              followSessionCwdRef.current = false;
                              void loadDir(entry.path);
                            } else {
                              void handleOpenEditor(entry);
                            }
                          }}
                        >
                          <span className="sessivra-term-files-entry-icon" data-kind={entry.kind} aria-hidden="true">
                            {entry.kind === 'dir' ? (
                              <TermIcons.folder size={14} />
                            ) : entry.kind === 'symlink' ? (
                              <TermIcons.symlink size={14} />
                            ) : (
                              <TermIcons.file size={14} />
                            )}
                          </span>
                          <span className="sessivra-term-filename">
                            <span>{stem}</span>
                            {ext}
                          </span>
                        </button>
                      </TermTooltip>
                    </th>
                    <td className="sessivra-term-files-size">{entry.kind === 'dir' ? '-' : formatBytes(entry.size)}</td>
                    <td>
                      <div className="sessivra-term-files-row-actions">
                        {entry.kind !== 'dir' && (
                          <>
                            <TermIconButton
                              label={`在线编辑 ${entry.name}`}
                              className="sessivra-term-icon-btn-sm"
                              onClick={() => void handleOpenEditor(entry)}
                            >
                              <TermIcons.edit size={12} />
                            </TermIconButton>
                            <TermIconButton
                              label={`下载 ${entry.name}`}
                              className="sessivra-term-icon-btn-sm"
                              onClick={() => void handleDownload(entry)}
                            >
                              <TermIcons.download size={12} />
                            </TermIconButton>
                          </>
                        )}
                        <TermIconButton
                          label={`插入路径到终端 ${entry.name}`}
                          className="sessivra-term-icon-btn-sm"
                          onClick={() => void store.writeInput(session.termSessionId, `${quotePathForShell(entry.path, session.shellDialect)} `)}
                        >
                          <TermIcons.terminalInsert size={12} />
                        </TermIconButton>
                        <TermIconButton
                          label={confirming ? `再次点击确认删除 ${entry.name}` : `删除 ${entry.name}`}
                          tone={confirming ? 'warning' : 'default'}
                          active={confirming}
                          className="sessivra-term-icon-btn-sm"
                          onClick={() => void handleDeleteEntry(entry)}
                        >
                          <TermIcons.trash size={12} />
                        </TermIconButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <TermModal
        open={Boolean(editorState)}
        onClose={() => setEditorState(null)}
        title={editorState ? `编辑文件：${editorState.path}` : '编辑文件'}
        statusBar={editorState?.error ? <span className="sessivra-term-test-status" data-ok="false">{editorState.error}</span> : undefined}
        footer={
          editorState && (
            <>
              <TermButton variant="outline" size="sm" onClick={() => setEditorState(null)}>
                取消
              </TermButton>
              <TermButton
                id="sessivra-term-file-save-btn"
                variant="primary"
                size="sm"
                disabled={editorState.saving}
                onClick={() => void handleSaveEditor()}
              >
                {editorState.saving ? '保存中…' : '保存更改'}
              </TermButton>
            </>
          )
        }
      >
        {editorState && (
          <textarea
            id="sessivra-term-file-editor-textarea"
            aria-label="文件内容"
            className="sessivra-term-textarea sessivra-term-file-editor-area"
            value={editorState.content}
            onChange={e => setEditorState(prev => (prev ? { ...prev, content: e.target.value } : null))}
          />
        )}
      </TermModal>
    </section>
  );
}
