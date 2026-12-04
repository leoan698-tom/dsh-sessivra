import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { deriveSuggestedAllowRule } from './terminal-policy.js';
import { type PendingTerminalApproval, type TerminalProfile, type TerminalStyleSpan } from './terminal-schema.js';
import type { TerminalStore } from './terminal-store.js';
import { terminalStyles } from './terminal-styles.js';
import { TerminalFilesDrawer, TerminalMonitorBar, WaitingInputBanner } from './terminal-extras-ui.js';
import { TermButton, TermIconButton, TermIcons, TermStateDot, TermTooltip } from './terminal-ui-primitives.js';
import { canUseNativeXterm, NativeXtermScreen } from './terminal-xterm.js';

const PTY_KEY_MAP: Record<string, string> = {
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

const PTY_CTRL_MAP: Record<string, string> = {
  a: '\x01',
  d: '\x04',
  e: '\x05',
  l: '\x0c',
  u: '\x15',
  w: '\x17',
};

function renderStyledSpans(spans: TerminalStyleSpan[], keyPrefix: string) {
  return spans.map((span, idx) => (
    <span
      key={`${keyPrefix}-${idx}`}
      className="sessivra-term-span"
      data-fg={span.fg}
      data-bold={span.bold}
      data-dim={span.dim}
    >
      {span.text}
    </span>
  ));
}

function splitSpansAtCol(spans: TerminalStyleSpan[], col: number): {
  before: TerminalStyleSpan[];
  atChar: string;
  atStyle?: TerminalStyleSpan;
  after: TerminalStyleSpan[];
} {
  const before: TerminalStyleSpan[] = [];
  const after: TerminalStyleSpan[] = [];
  let atChar = '\u00a0';
  let atStyle: TerminalStyleSpan | undefined;
  let offset = 0;

  for (const span of spans) {
    const start = offset;
    const end = offset + span.text.length;
    offset = end;

    if (end <= col) {
      before.push(span);
    } else if (start > col) {
      after.push(span);
    } else {
      const localIdx = col - start;
      const beforePart = span.text.slice(0, localIdx);
      const hitChar = span.text[localIdx] ?? '\u00a0';
      const afterPart = span.text.slice(localIdx + 1);
      if (beforePart) before.push({ ...span, text: beforePart });
      atChar = hitChar === '' ? '\u00a0' : hitChar;
      atStyle = span;
      if (afterPart) after.push({ ...span, text: afterPart });
    }
  }

  if (col > offset) {
    before.push({ text: ' '.repeat(col - offset) });
  }
  return { before, atChar, atStyle, after };
}

function ApprovalCard({
  approval,
  onDecide,
}: {
  approval: PendingTerminalApproval;
  onDecide(
    approvalId: string,
    decision: 'allow-once' | 'allow-and-whitelist' | 'reject',
    rule?: { pattern: string; match: 'prefix' | 'exact' },
  ): Promise<void>;
}) {
  const suggested = approval.suggestedPattern ?? deriveSuggestedAllowRule(approval.command).pattern;
  const [pattern, setPattern] = useState(suggested);
  const [busy, setBusy] = useState(false);

  const act = async (decision: 'allow-once' | 'allow-and-whitelist' | 'reject') => {
    if (busy) return;
    setBusy(true);
    try {
      await onDecide(
        approval.id,
        decision,
        decision === 'allow-and-whitelist' ? { pattern: pattern.trim() || suggested, match: 'prefix' } : undefined,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sessivra-term-approval" data-approval-id={approval.id} role="alert">
      <div className="sessivra-term-approval-head">
        <span>⚠ {approval.profileName} · {approval.reason}</span>
      </div>
      <pre className="sessivra-term-approval-cmd">{approval.command}</pre>
      <div className="sessivra-term-approval-actions">
        <input
          aria-label="白名单前缀规则"
          className="sessivra-term-input"
          style={{ flex: '1 1 160px', height: 28, padding: '0 8px', fontFamily: 'var(--ds-font-family-code)', fontSize: 12 }}
          value={pattern}
          onChange={e => setPattern(e.target.value)}
        />
        <TermButton size="sm" variant="primary" disabled={busy} onClick={() => void act('allow-once')}>
          批准本次
        </TermButton>
        <TermButton size="sm" variant="outline" disabled={busy} onClick={() => void act('allow-and-whitelist')}>
          批准并加白名单
        </TermButton>
        <TermButton size="sm" variant="ghost" disabled={busy} onClick={() => void act('reject')}>
          拒绝
        </TermButton>
      </div>
    </div>
  );
}

export function TerminalWorkbench({
  store,
  style,
  showSwitcherBar,
  onSwitchToDocs,
  onOpenHostManager,
}: {
  store: TerminalStore;
  style: React.CSSProperties;
  showSwitcherBar?: boolean;
  onSwitchToDocs?: () => void;
  onOpenHostManager: () => void;
}) {
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cmdInput, setCmdInput] = useState('');
  const cmdInputRef = useRef('');
  const [caretPos, setCaretPos] = useState(0);
  const [inputFocused, setInputFocused] = useState(false);
  const [composing, setComposing] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [busyAction, setBusyAction] = useState(false);
  const [monitorOpen, setMonitorOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [filesHeightPct, setFilesHeightPct] = useState(38);
  const [openError, setOpenError] = useState('');
  const viewportRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLSpanElement>(null);
  const imeInputRef = useRef<HTMLTextAreaElement>(null);
  const pickerWrapRef = useRef<HTMLDivElement>(null);
  const tabsScrollRef = useRef<HTMLDivElement>(null);
  const activeTabRef = useRef<HTMLButtonElement | null>(null);

  const activeSession = snap.sessions.find(s => s.termSessionId === snap.activeTermId) ?? snap.sessions[0];
  const screen = activeSession ? snap.screens[activeSession.termSessionId] : undefined;
  const useNativeXterm = canUseNativeXterm();
  const activeApprovals = snap.approvals.filter(
    a => !activeSession || a.termSessionId === activeSession.termSessionId,
  );
  const shownApprovals = activeApprovals.length > 0 ? activeApprovals : snap.approvals.slice(0, 1);

  const canTypeInline = Boolean(
    activeSession
    && activeSession.state === 'running'
    && (activeSession.controlMode !== 'agent-busy' || activeSession.waitingInput === true),
  );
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
    if (useNativeXterm) return;
    const el = viewportRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [useNativeXterm, screen?.revision, activeSession?.termSessionId, cmdInput]);

  useEffect(() => {
    if (useNativeXterm || !canTypeInline || pickerOpen) return;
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
    if (!el || typeof el.scrollIntoView !== 'function') return;
    try {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' } as ScrollIntoViewOptions);
    } catch {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [activeSession?.termSessionId]);

  const setCmdInputSync = (nextOrUpdater: string | ((prev: string) => string)) => {
    const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(cmdInputRef.current) : nextOrUpdater;
    cmdInputRef.current = next;
    setCmdInput(next);
    return next;
  };

  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const cur = cursorRef.current;
    const ime = imeInputRef.current;
    if (!vp || !cur || !ime) return;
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
    if (imeInputRef.current) imeInputRef.current.value = '';
  }, [activeSession?.termSessionId, isPtySession]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (pickerWrapRef.current && !pickerWrapRef.current.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPickerOpen(false);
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

  const handleOpenProfile = async (profile: TerminalProfile) => {
    setPickerOpen(false);
    setOpenError('');
    try {
      await store.openSession(profile.id, profile.defaultCwd || undefined, false);
    } catch (err) {
      setOpenError(err instanceof Error ? err.message : String(err));
    }
  };

  const syncCaret = () => {
    const input = imeInputRef.current;
    if (!input || isPtySession) return;
    setCaretPos(input.selectionStart ?? input.value.length);
  };

  const handleTerminalKeyDown = (
    event: React.KeyboardEvent<HTMLElement>,
    source: 'textarea' | 'viewport',
  ) => {
    if (!activeSession || !canTypeInline) return;
    if (composing || event.nativeEvent.isComposing || event.key === 'Process' || event.keyCode === 229) return;

    if (event.ctrlKey && !event.altKey && !event.metaKey) {
      const lower = event.key.toLowerCase();
      if (lower === 'c') {
        const sel = typeof window !== 'undefined' ? window.getSelection() : null;
        if (sel && !sel.isCollapsed) return;
        event.preventDefault();
        if (!isPtySession) {
          setCmdInputSync('');
          setCaretPos(0);
        } else if (imeInputRef.current) {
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
        void store.writeInput(activeSession.termSessionId, PTY_CTRL_MAP[lower]!);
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
        } else {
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
      } else if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
        event.preventDefault();
        const next = setCmdInputSync(prev => prev + event.key);
        setCaretPos(next.length);
      }
    }
  };

  const handleTerminalPaste = (event: React.ClipboardEvent<HTMLElement>) => {
    if (!activeSession || !canTypeInline) return;
    const text = event.clipboardData.getData('text');
    if (!text) return;
    if (isPtySession || /[\r\n]/.test(text)) {
      event.preventDefault();
      void store.writeInput(activeSession.termSessionId, text.replace(/\r?\n/g, '\r'));
    }
  };

  const handleViewportClick = () => {
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    if (sel && !sel.isCollapsed) return;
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

  const imeTextarea = canTypeInline && activeSession ? (
    <textarea
      key={`${activeSession.termSessionId}-${isPtySession ? 'pty' : 'line'}`}
      ref={imeInputRef}
      rows={1}
      className="sessivra-term-ime-input"
      aria-label="终端命令输入"
      value={isPtySession ? undefined : cmdInput}
      autoComplete="off"
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      onFocus={() => setInputFocused(true)}
      onBlur={() => setInputFocused(false)}
      onCompositionStart={() => setComposing(true)}
      onCompositionEnd={e => {
        setComposing(false);
        if (isPtySession) {
          const text = e.currentTarget.value.replace(/\r?\n/g, '\r');
          e.currentTarget.value = '';
          if (text) void store.writeInput(activeSession.termSessionId, text);
        }
      }}
      onChange={e => {
        if (isPtySession) {
          if (composing || (e.nativeEvent as InputEvent | undefined)?.isComposing) return;
          const text = e.target.value.replace(/\r?\n/g, '\r');
          e.target.value = '';
          if (text) void store.writeInput(activeSession.termSessionId, text);
        } else {
          setCmdInputSync(e.target.value);
          setCaretPos(e.target.selectionStart ?? e.target.value.length);
        }
      }}
      onSelect={syncCaret}
      onKeyUp={syncCaret}
      onKeyDown={e => handleTerminalKeyDown(e, 'textarea')}
      onPaste={handleTerminalPaste}
    />
  ) : null;

  const lockActionLabel = !activeSession
    ? '控制锁'
    : activeSession.waitingInput
      ? '等待用户输入（已解锁键入）· 点击中断命令 (Ctrl+C)'
      : activeSession.controlMode === 'agent-busy'
        ? 'AI 正在执行 · 点击中断并接管 (Ctrl+C)'
        : activeSession.controlMode === 'user-locked'
          ? '人工独占（禁止 AI 输入）· 点击恢复共享'
          : '空闲共享（AI 可协同）· 点击设为人工独占';

  return (
    <aside
      className="sessivra-term-workbench"
      data-sessivra-term-workbench="true"
      data-fullscreen={snap.fullscreen}
      style={style}
      aria-label="终端"
    >
      <style>{terminalStyles}</style>

      <div className="sessivra-term-tabbar">
        <div className="sessivra-term-tabs-left" ref={pickerWrapRef}>
          <div ref={tabsScrollRef} className="sessivra-term-tabs-scroll" role="tablist" aria-label="已打开的终端标签">
            {snap.sessions.map((session, idx) => {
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
              const moveTab = (nextIdx: number) => {
                const target = snap.sessions[nextIdx];
                if (!target) return;
                store.selectTermSession(target.termSessionId);
                requestAnimationFrame(() => {
                  const el = document.getElementById(`sessivra-term-tab-${target.termSessionId}`);
                  el?.focus();
                });
              };
              return (
                <div
                  key={session.termSessionId}
                  className="sessivra-term-tab"
                  data-active={active}
                >
                  <TermTooltip label={`${session.title} · ${session.cwd}`} side="bottom">
                    <button
                      id={`sessivra-term-tab-${session.termSessionId}`}
                      ref={el => { if (active) activeTabRef.current = el; }}
                      type="button"
                      role="tab"
                      tabIndex={active ? 0 : -1}
                      aria-selected={active}
                      aria-controls={useNativeXterm ? `sessivra-term-panel-${session.termSessionId}` : undefined}
                      className="sessivra-term-tab-trigger"
                      onClick={() => store.selectTermSession(session.termSessionId)}
                      onKeyDown={e => {
                        if (e.key === 'ArrowRight') {
                          e.preventDefault();
                          moveTab((idx + 1) % snap.sessions.length);
                        } else if (e.key === 'ArrowLeft') {
                          e.preventDefault();
                          moveTab((idx - 1 + snap.sessions.length) % snap.sessions.length);
                        } else if (e.key === 'Home') {
                          e.preventDefault();
                          moveTab(0);
                        } else if (e.key === 'End') {
                          e.preventDefault();
                          moveTab(snap.sessions.length - 1);
                        } else if (e.key === 'Delete') {
                          e.preventDefault();
                          void store.closeSession(session.termSessionId);
                        }
                      }}
                    >
                      <svg className="sessivra-term-tab-icon" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path d="M3 4L7 8L3 12" stroke="currentColor" strokeWidth="1.4" />
                        <path d="M9 12H13" stroke="currentColor" strokeWidth="1.4" />
                      </svg>
                      {dotState !== 'done' && <TermStateDot state={dotState} size={6} />}
                      <span className="sessivra-term-tab-label">{session.title}</span>
                    </button>
                  </TermTooltip>
                  <button
                    id={`sessivra-term-tab-close-${session.termSessionId}`}
                    type="button"
                    className="sessivra-term-tab-close"
                    aria-label={`关闭 ${session.title}`}
                    onClick={e => {
                      e.stopPropagation();
                      void store.closeSession(session.termSessionId);
                    }}
                  >
                    <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                      <path d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                    </svg>
                  </button>
                </div>
              );
            })}
          </div>

          <TermIconButton
            id="sessivra-term-workbench-new"
            label="新建终端"
            onClick={() => void store.openSession(undefined, snap.contextCwd, false, snap.contextSessionId)}
          >
            <TermIcons.plus size={15} />
          </TermIconButton>
          <TermIconButton
            id="sessivra-term-workbench-picker"
            label="选择远程主机或其他终端环境"
            active={pickerOpen}
            onClick={() => setPickerOpen(prev => !prev)}
          >
            <TermIcons.chevronDown size={14} />
          </TermIconButton>

          {pickerOpen && (
            <div className="sessivra-term-picker-menu" role="menu" aria-label="选择终端配置">
              {sshProfiles.length > 0 && <div className="sessivra-term-picker-group">远程 SSH 主机</div>}
              {sshProfiles.map(profile => {
                const sshDesc = `SSH · ${profile.username ? `${profile.username}@` : ''}${profile.host ?? ''}:${profile.port ?? 22}`;
                return (
                  <TermTooltip key={profile.id} label={sshDesc} side="right">
                    <button
                      type="button"
                      role="menuitem"
                      className="sessivra-term-picker-item"
                      onClick={() => void handleOpenProfile(profile)}
                    >
                      <span className="sessivra-term-picker-item-icon" data-kind="ssh" aria-hidden="true">
                        <TermIcons.server size={14} />
                      </span>
                      <span className="sessivra-term-picker-item-label">{profile.name}</span>
                    </button>
                  </TermTooltip>
                );
              })}
              <div className="sessivra-term-picker-group">本机与 WSL 环境</div>
              {localProfiles.map(profile => {
                const localDesc = profile.kind === 'wsl'
                  ? `WSL · ${profile.wslDistro || 'Linux'}`
                  : profile.elevated
                    ? `管理员权限 · ${profile.shellDialect}`
                    : `本机终端 · ${profile.shellDialect}`;
                return (
                  <TermTooltip key={profile.id} label={localDesc} side="right">
                    <button
                      type="button"
                      role="menuitem"
                      className="sessivra-term-picker-item"
                      onClick={() => void handleOpenProfile(profile)}
                    >
                      <span
                        className="sessivra-term-picker-item-icon"
                        data-kind={profile.elevated ? 'admin' : 'local'}
                        aria-hidden="true"
                      >
                        {profile.elevated ? <TermIcons.shield size={14} /> : <TermIcons.terminal size={14} />}
                      </span>
                      <span className="sessivra-term-picker-item-label">{profile.name}</span>
                    </button>
                  </TermTooltip>
                );
              })}
              <div style={{ paddingTop: 6, borderTop: '1px solid var(--dsw-alias-border-l2)', marginTop: 4 }}>
                <TermButton
                  size="sm"
                  variant="outline"
                  style={{ width: '100%' }}
                  onClick={() => {
                    setPickerOpen(false);
                    onOpenHostManager();
                  }}
                >
                  配置远程主机与安全策略…
                </TermButton>
              </div>
            </div>
          )}
        </div>

        <div className="sessivra-term-tabbar-actions">
          {showSwitcherBar && onSwitchToDocs && (
            <TermIconButton id="sessivra-term-workbench-docs" label="切换到协作文档" onClick={onSwitchToDocs}>
              <TermIcons.doc size={15} />
            </TermIconButton>
          )}
          {activeSession && (
            <>
              <TermIconButton
                id="sessivra-term-workbench-monitor"
                label={monitorOpen ? '关闭资源监控' : '资源监控'}
                active={monitorOpen}
                onClick={() => setMonitorOpen(v => !v)}
              >
                <TermIcons.activity size={15} />
              </TermIconButton>
              <TermIconButton
                id="sessivra-term-workbench-files"
                label={filesOpen ? '收起文件管理' : '文件管理'}
                active={filesOpen}
                onClick={() => setFilesOpen(v => !v)}
              >
                <TermIcons.folder size={15} />
              </TermIconButton>
            </>
          )}
          {activeSession && (
            <TermIconButton
              id="sessivra-term-workbench-lock"
              label={lockActionLabel}
              active={activeSession.controlMode !== 'shared'}
              tone={
                activeSession.controlMode === 'agent-busy'
                  ? 'info'
                  : activeSession.controlMode === 'user-locked'
                    ? 'warning'
                    : 'default'
              }
              disabled={busyAction}
              onClick={() => {
                setBusyAction(true);
                const run = activeSession.controlMode === 'agent-busy'
                  ? store.interruptSession(activeSession.termSessionId)
                  : store.setControlMode(
                      activeSession.termSessionId,
                      activeSession.controlMode === 'user-locked' ? 'shared' : 'user-locked',
                    );
                void run.finally(() => setBusyAction(false));
              }}
            >
              {activeSession.controlMode === 'agent-busy' ? (
                <TermIcons.interrupt size={15} />
              ) : activeSession.controlMode === 'user-locked' ? (
                <TermIcons.lockClosed size={15} />
              ) : (
                <TermIcons.lockOpen size={15} />
              )}
            </TermIconButton>
          )}
          <TermIconButton id="sessivra-term-workbench-settings" label="终端与远程主机管理" onClick={onOpenHostManager}>
            <TermIcons.settings size={15} />
          </TermIconButton>
          <TermIconButton
            id="sessivra-term-workbench-fullscreen"
            label={snap.fullscreen ? '退出全屏' : '全屏'}
            active={snap.fullscreen}
            onClick={() => store.setFullscreen(!snap.fullscreen)}
          >
            {snap.fullscreen ? <TermIcons.exitFullscreen size={15} /> : <TermIcons.fullscreen size={15} />}
          </TermIconButton>
          <TermIconButton id="sessivra-term-workbench-collapse" label="收起终端" onClick={() => store.setOpen(false)}>
            <TermIcons.collapseRight size={15} />
          </TermIconButton>
        </div>
      </div>

      {activeSession && monitorOpen && (
        <TerminalMonitorBar
          store={store}
          session={activeSession}
          active={snap.open && snap.activeRightTab === 'terminal'}
        />
      )}

      {openError && (
        <div id="sessivra-term-open-error" className="sessivra-term-open-error" role="alert">
          <span>{openError}</span>
          <TermIconButton label="关闭错误提示" className="sessivra-term-icon-btn-sm" onClick={() => setOpenError('')}>
            <TermIcons.closeX size={12} />
          </TermIconButton>
        </div>
      )}

      {activeSession && activeSession.waitingInput && (
        <WaitingInputBanner
          session={activeSession}
          onInterrupt={() => void store.interruptSession(activeSession.termSessionId)}
        />
      )}

      {shownApprovals.map(approval => (
        <ApprovalCard
          key={approval.id}
          approval={approval}
          onDecide={(approvalId, decision, rule) => store.decideApproval(approvalId, decision, rule)}
        />
      ))}

      <div className="sessivra-term-screen-stage">
      {!activeSession ? (
        <div className="sessivra-term-empty">
          <span>{snap.error ? `终端启动失败：${snap.error}` : '正在启动终端…'}</span>
          {snap.error && (
            <TermButton size="sm" variant="outline" onClick={() => void store.ensureDefaultSession()}>
              重试
            </TermButton>
          )}
        </div>
      ) : useNativeXterm ? (
        <>
          {snap.sessions.map(session => {
            const isTabActive = activeSession?.termSessionId === session.termSessionId;
            const sessionPty = session.isPty === true;
            const sessionWritable = session.state === 'running'
              && (session.controlMode !== 'agent-busy' || session.waitingInput === true);
            return (
              <NativeXtermScreen
                key={session.termSessionId}
                termSessionId={session.termSessionId}
                active={isTabActive}
                isPty={sessionPty}
                writable={sessionWritable}
                visible={snap.open && snap.activeRightTab === 'terminal' && isTabActive}
                rawStream={snap.rawStreams?.[session.termSessionId]}
                onWriteInput={data => void store.writeInput(session.termSessionId, data)}
                onRunCommand={cmd => void store.runUserCommand(session.termSessionId, cmd)}
                onResize={(cols, rows) => void store.resizeSession(session.termSessionId, cols, rows)}
              />
            );
          })}
        </>
      ) : (
        <div
          ref={viewportRef}
          tabIndex={0}
          className="sessivra-term-viewport"
          aria-label="终端输出屏幕"
          onClick={handleViewportClick}
          onFocus={e => {
            if (e.target === viewportRef.current && canTypeInline) {
              setInputFocused(true);
              focusTerminalInput();
            }
          }}
          onBlur={e => {
            if (e.target === viewportRef.current && !viewportRef.current?.contains(e.relatedTarget as Node | null)) {
              setInputFocused(false);
            }
          }}
          onKeyDown={e => {
            if (e.target === imeInputRef.current) return;
            handleTerminalKeyDown(e, 'viewport');
          }}
          onPaste={e => {
            if (e.target === imeInputRef.current) return;
            handleTerminalPaste(e);
          }}
        >
          {isPtySession ? (
            <>
              {historyLines.map(line => {
                const isCursorLine = canTypeInline && line.lineNumber === ptyCursorLineNumber;
                if (!isCursorLine) {
                  return (
                    <div key={line.lineNumber} className="sessivra-term-line">
                      {line.spans.length === 0 ? ' ' : renderStyledSpans(line.spans, `l-${line.lineNumber}`)}
                    </div>
                  );
                }
                const cursorCol = Math.max(0, screen?.cursor?.col ?? line.text.length);
                const split = splitSpansAtCol(line.spans, cursorCol);
                return (
                  <div key={line.lineNumber} className="sessivra-term-line sessivra-term-active-line">
                    {renderStyledSpans(split.before, `lb-${line.lineNumber}`)}
                    <span
                      ref={cursorRef}
                      className="sessivra-term-cursor"
                      data-focused={inputFocused}
                      data-fg={split.atStyle?.fg}
                      data-bold={split.atStyle?.bold}
                      data-dim={split.atStyle?.dim}
                    >
                      {split.atChar}
                    </span>
                    {renderStyledSpans(split.after, `la-${line.lineNumber}`)}
                  </div>
                );
              })}
              {canTypeInline && !historyLines.some(line => line.lineNumber === ptyCursorLineNumber) && (
                <div className="sessivra-term-line sessivra-term-active-line">
                  <span ref={cursorRef} className="sessivra-term-cursor" data-focused={inputFocused}>{'\u00a0'}</span>
                </div>
              )}
            </>
          ) : (
            <>
              {historyLines.map(line => (
                <div key={line.lineNumber} className="sessivra-term-line">
                  {line.spans.length === 0 ? ' ' : renderStyledSpans(line.spans, `h-${line.lineNumber}`)}
                </div>
              ))}
              <div className="sessivra-term-line sessivra-term-active-line">
                {lastLine && renderStyledSpans(lastLine.spans, `last-${lastLine.lineNumber}`)}
                {canTypeInline && (
                  <>
                    {beforeCursor && <span className="sessivra-term-span">{beforeCursor}</span>}
                    <span ref={cursorRef} className="sessivra-term-cursor" data-focused={inputFocused}>{atCursor}</span>
                    {afterCursor && <span className="sessivra-term-span">{afterCursor}</span>}
                  </>
                )}
              </div>
            </>
          )}
          {imeTextarea}
        </div>
      )}
      </div>

      {activeSession && filesOpen && (
        <TerminalFilesDrawer
          store={store}
          session={activeSession}
          heightPercent={filesHeightPct}
          onHeightPercentChange={setFilesHeightPct}
          onClose={() => setFilesOpen(false)}
        />
      )}
    </aside>
  );
}
