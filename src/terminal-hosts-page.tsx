import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { TerminalConnectionTestResult, TerminalSecretsPatch } from './terminal-contract.js';
import {
  DEPLOY_ALLOWLIST_PRESETS,
  READONLY_ALLOWLIST_PRESETS,
  SECURITY_POLICY_META,
  type AllowRuleMatch,
  type SecurityPolicyLevel,
  type ShellDialect,
  type SshAuthType,
  type StrictHostKeyChecking,
  type TerminalAllowRule,
  type TerminalKind,
  type TerminalProfile,
} from './terminal-schema.js';
import type { TerminalStore } from './terminal-store.js';
import { terminalStyles } from './terminal-styles.js';
import {
  TermButton,
  TermModal,
  TermSegmentedTabs,
  TermStateDot,
  TermTag,
} from './terminal-ui-primitives.js';

type FilterTab = 'all' | 'ssh' | 'local' | 'active';

interface EditorDraft {
  id?: string;
  builtin?: boolean;
  name: string;
  group: string;
  kind: TerminalKind;
  shellDialect: ShellDialect;
  elevated: boolean;
  host: string;
  port: string;
  username: string;
  authType: SshAuthType;
  privateKeyPath: string;
  jumpHost: string;
  strictHostKeyChecking: StrictHostKeyChecking;
  executable: string;
  wslDistro: string;
  defaultCwd: string;
  password: string;
  clearPassword: boolean;
  hasPassword: boolean;
  privateKeyContent: string;
  clearPrivateKeyContent: boolean;
  hasPrivateKeyContent: boolean;
  passphrase: string;
  clearPassphrase: boolean;
  hasPassphrase: boolean;
  policyLevel: SecurityPolicyLevel;
  allowlist: TerminalAllowRule[];
}

function emptyDraft(): EditorDraft {
  return {
    name: '',
    group: '远程服务器',
    kind: 'ssh',
    shellDialect: 'bash',
    elevated: false,
    host: '',
    port: '22',
    username: 'root',
    authType: 'password',
    privateKeyPath: '',
    jumpHost: '',
    strictHostKeyChecking: 'accept-new',
    executable: '',
    wslDistro: '',
    defaultCwd: '',
    password: '',
    clearPassword: false,
    hasPassword: false,
    privateKeyContent: '',
    clearPrivateKeyContent: false,
    hasPrivateKeyContent: false,
    passphrase: '',
    clearPassphrase: false,
    hasPassphrase: false,
    policyLevel: 'guard-destructive',
    allowlist: [],
  };
}

function draftFromProfile(profile: TerminalProfile): EditorDraft {
  return {
    id: profile.id,
    builtin: profile.builtin,
    name: profile.name,
    group: profile.group,
    kind: profile.kind,
    shellDialect: profile.shellDialect,
    elevated: profile.elevated,
    host: profile.host ?? '',
    port: String(profile.port ?? 22),
    username: profile.username ?? '',
    authType: profile.authType ?? 'privateKey',
    privateKeyPath: profile.privateKeyPath ?? '',
    jumpHost: profile.jumpHost ?? '',
    strictHostKeyChecking: profile.strictHostKeyChecking ?? 'accept-new',
    executable: profile.executable ?? '',
    wslDistro: profile.wslDistro ?? '',
    defaultCwd: profile.defaultCwd ?? '',
    password: '',
    clearPassword: false,
    hasPassword: profile.hasPassword,
    privateKeyContent: '',
    clearPrivateKeyContent: false,
    hasPrivateKeyContent: profile.hasPrivateKeyContent,
    passphrase: '',
    clearPassphrase: false,
    hasPassphrase: profile.hasPassphrase,
    policyLevel: profile.securityPolicy.level,
    allowlist: [...profile.securityPolicy.allowlist],
  };
}

function kindLabel(profile: TerminalProfile): string {
  if (profile.kind === 'ssh') return 'SSH 远程';
  if (profile.kind === 'wsl') return 'WSL';
  if (profile.kind === 'local-admin' || profile.elevated) return '管理员提权';
  return '本机 Shell';
}

function policyTone(level: SecurityPolicyLevel): 'neutral' | 'info' | 'warning' | 'danger' {
  if (level === 'unrestricted') return 'danger';
  if (level === 'guard-destructive') return 'info';
  if (level === 'allowlist-only') return 'warning';
  return 'neutral';
}

export function TerminalHostsPage({
  store,
  onOpenWorkbench,
  onOpenHostManager,
}: {
  store: TerminalStore;
  onOpenWorkbench: () => void;
  onOpenHostManager?: () => void;
}) {
  void onOpenHostManager;
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [tab, setTab] = useState<FilterTab>('all');
  const [draft, setDraft] = useState<EditorDraft | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const advancedFieldsRef = useRef<HTMLDivElement>(null);
  const [newRulePattern, setNewRulePattern] = useState('');
  const [newRuleMatch, setNewRuleMatch] = useState<AllowRuleMatch>('prefix');
  const [saving, setSaving] = useState(false);
  const [testingDraft, setTestingDraft] = useState(false);
  const [draftTestResult, setDraftTestResult] = useState<TerminalConnectionTestResult | null>(null);
  const [invalidField, setInvalidField] = useState<'host' | 'port' | 'username' | 'password' | 'privateKeyPath' | null>(null);
  const draftTestReqIdRef = useRef(0);
  const [testingId, setTestingId] = useState<string>();
  const [testResults, setTestResults] = useState<Record<string, TerminalConnectionTestResult>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: 'info' | 'warn' | 'error'; text: string } | null>(null);

  const resetDraftTestState = () => {
    draftTestReqIdRef.current += 1;
    setTestingDraft(false);
    setDraftTestResult(null);
    setInvalidField(null);
  };

  const closeDraftModal = () => {
    resetDraftTestState();
    setDraft(null);
  };

  const patchConnectionDraft = (next: EditorDraft) => {
    resetDraftTestState();
    setDraft(next);
  };

  const buildSecretsPayload = (target: EditorDraft): TerminalSecretsPatch => {
    const secretsPayload: TerminalSecretsPatch = {};
    if (target.clearPassword) secretsPayload.password = null;
    else if (target.password) secretsPayload.password = target.password;

    if (target.clearPrivateKeyContent) secretsPayload.privateKeyContent = null;
    else if (target.privateKeyContent.trim()) secretsPayload.privateKeyContent = target.privateKeyContent.trim();

    if (target.clearPassphrase) secretsPayload.passphrase = null;
    else if (target.passphrase) secretsPayload.passphrase = target.passphrase;
    return secretsPayload;
  };

  useEffect(() => {
    void store.refreshAll();
  }, [store]);

  useEffect(() => {
    setConfirmDeleteId(null);
  }, [tab]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = setTimeout(() => setConfirmDeleteId(null), 4500);
    return () => clearTimeout(timer);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!showAdvanced) return;
    const el = advancedFieldsRef.current;
    if (!el || typeof el.scrollIntoView !== 'function') return;
    const prefersReduced = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      el.scrollIntoView({
        behavior: prefersReduced ? 'instant' : 'smooth',
        block: 'nearest',
        container: 'nearest',
      } as ScrollIntoViewOptions);
    } catch {
      el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'nearest' });
    }
  }, [showAdvanced]);

  const filteredProfiles = snap.profiles.filter(profile => {
    if (tab === 'ssh') return profile.kind === 'ssh';
    if (tab === 'local') return profile.kind !== 'ssh';
    if (tab === 'active') return snap.sessions.some(s => s.profileId === profile.id && s.state === 'running');
    return true;
  });

  const handleTest = async (profileId: string) => {
    setTestingId(profileId);
    try {
      const result = await store.testConnection(profileId);
      setTestResults(prev => ({ ...prev, [profileId]: result }));
    } catch (err) {
      setTestResults(prev => ({
        ...prev,
        [profileId]: { ok: false, latencyMs: 0, message: err instanceof Error ? err.message : String(err) },
      }));
    } finally {
      setTestingId(undefined);
    }
  };

  const handleOpenTerminal = async (profile: TerminalProfile) => {
    try {
      await store.openSession(profile.id, profile.defaultCwd || undefined, true);
      onOpenWorkbench();
    } catch (err) {
      setBanner({ tone: 'error', text: `打开终端失败：${err instanceof Error ? err.message : String(err)}` });
    }
  };

  const handleTestDraft = async () => {
    if (!draft || testingDraft || saving) return;

    let resolvedPort: number | undefined;
    if (draft.kind === 'ssh') {
      if (!draft.host.trim()) {
        setInvalidField('host');
        setDraftTestResult({ ok: false, latencyMs: 0, message: '请先填写 SSH 主机地址（IP 或域名）' });
        document.getElementById('term-host')?.focus();
        return;
      }
      const rawPort = draft.port.trim();
      if (rawPort !== '') {
        const parsed = Number.parseInt(rawPort, 10);
        if (!/^\d+$/.test(rawPort) || parsed < 1 || parsed > 65535) {
          setInvalidField('port');
          setDraftTestResult({ ok: false, latencyMs: 0, message: '端口号需在 1 ~ 65535 之间' });
          document.getElementById('term-port')?.focus();
          return;
        }
        resolvedPort = parsed;
      } else {
        resolvedPort = 22;
      }
      if (!draft.username.trim()) {
        setInvalidField('username');
        setDraftTestResult({ ok: false, latencyMs: 0, message: '请先填写 SSH 登录用户名' });
        document.getElementById('term-user')?.focus();
        return;
      }
      if (draft.authType === 'password' && !draft.password && (!draft.hasPassword || draft.clearPassword)) {
        setInvalidField('password');
        setDraftTestResult({ ok: false, latencyMs: 0, message: '请先输入登录密码后再测试连接' });
        document.getElementById('term-password')?.focus();
        return;
      }
    }

    const reqId = ++draftTestReqIdRef.current;
    setInvalidField(null);
    setDraftTestResult(null);
    setTestingDraft(true);
    try {
      const secretsPayload = buildSecretsPayload(draft);
      const result = await store.testDraftConnection({
        ...(draft.id ? { id: draft.id } : {}),
        kind: draft.kind,
        shellDialect: draft.shellDialect,
        elevated: draft.elevated || draft.kind === 'local-admin',
        ...(draft.kind === 'ssh' ? {
          host: draft.host.trim(),
          port: resolvedPort ?? 22,
          username: draft.username.trim(),
          authType: draft.authType,
          ...(draft.privateKeyPath.trim() ? { privateKeyPath: draft.privateKeyPath.trim() } : {}),
          ...(draft.jumpHost.trim() ? { jumpHost: draft.jumpHost.trim() } : {}),
          strictHostKeyChecking: draft.strictHostKeyChecking,
        } : {}),
        ...(draft.executable.trim() ? { executable: draft.executable.trim() } : {}),
        ...(draft.wslDistro.trim() ? { wslDistro: draft.wslDistro.trim() } : {}),
        ...(draft.defaultCwd.trim() ? { defaultCwd: draft.defaultCwd.trim() } : {}),
        ...(Object.keys(secretsPayload).length > 0 ? { secrets: secretsPayload } : {}),
      });
      if (reqId === draftTestReqIdRef.current) {
        setDraftTestResult(result);
      }
    } catch (err) {
      if (reqId === draftTestReqIdRef.current) {
        setDraftTestResult({
          ok: false,
          latencyMs: 0,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      if (reqId === draftTestReqIdRef.current) {
        setTestingDraft(false);
      }
    }
  };

  const handleSaveDraft = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    try {
      const secretsPayload = buildSecretsPayload(draft);
      const parsedPort = Number.parseInt(draft.port, 10);
      await store.upsertProfile({
        ...(draft.id ? { id: draft.id } : {}),
        name: draft.name.trim() || (draft.host ? `${draft.username}@${draft.host}` : '未命名终端'),
        group: draft.group.trim() || (draft.kind === 'ssh' ? '远程服务器' : '本机与 WSL'),
        kind: draft.kind,
        shellDialect: draft.shellDialect,
        elevated: draft.elevated || draft.kind === 'local-admin',
        ...(draft.kind === 'ssh' ? {
          host: draft.host.trim(),
          port: Number.isFinite(parsedPort) && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : 22,
          username: draft.username.trim(),
          authType: draft.authType,
          ...(draft.privateKeyPath.trim() ? { privateKeyPath: draft.privateKeyPath.trim() } : {}),
          ...(draft.jumpHost.trim() ? { jumpHost: draft.jumpHost.trim() } : {}),
          strictHostKeyChecking: draft.strictHostKeyChecking,
        } : {}),
        ...(draft.executable.trim() ? { executable: draft.executable.trim() } : {}),
        ...(draft.wslDistro.trim() ? { wslDistro: draft.wslDistro.trim() } : {}),
        ...(draft.defaultCwd.trim() ? { defaultCwd: draft.defaultCwd.trim() } : {}),
        securityPolicy: {
          level: draft.policyLevel,
          allowlist: draft.allowlist,
        },
        ...(Object.keys(secretsPayload).length > 0 ? { secrets: secretsPayload } : {}),
      });
      closeDraftModal();
      setBanner({ tone: 'info', text: '终端配置与安全策略已加密保存，AI 全程仅通过别名调用，不会接触任何明文凭据。' });
    } catch (err) {
      setBanner({ tone: 'error', text: `保存失败：${err instanceof Error ? err.message : String(err)}` });
    } finally {
      setSaving(false);
    }
  };

  const addDraftRule = (pattern: string, match: AllowRuleMatch, note?: string) => {
    const clean = pattern.trim();
    if (!clean || !draft) return;
    if (draft.allowlist.some(r => r.pattern === clean && r.match === match)) return;
    setDraft({
      ...draft,
      allowlist: [
        ...draft.allowlist,
        { id: `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, pattern: clean, match, ...(note ? { note } : {}) },
      ],
    });
  };

  return (
    <div className="sessivra-term-page" data-sessivra-terminal-hosts="true">
      <style>{terminalStyles}</style>
      <div className="sessivra-term-shell">
        <header className="sessivra-term-head">
          <div>
            <h2>终端管理</h2>
            <p>集中保管远程 SSH 服务器凭据、本机 Shell / WSL / 管理员环境及 AI 执行安全策略与白名单。</p>
          </div>
          <div className="sessivra-term-head-actions">
            <TermButton
              variant="outline"
              size="md"
              onClick={() => void store.refreshProfiles(true)}
              disabled={snap.loading}
            >
              刷新本机环境
            </TermButton>
            <TermButton
              variant="primary"
              size="md"
              onClick={() => {
                setNewRulePattern('');
                setShowAdvanced(false);
                resetDraftTestState();
                setDraft(emptyDraft());
              }}
            >
              + 新增远程主机
            </TermButton>
          </div>
        </header>

        {banner && (
          <div className="sessivra-term-banner" data-tone={banner.tone} role="status">
            <span>{banner.text}</span>
            <TermButton size="sm" variant="ghost" onClick={() => setBanner(null)}>关闭</TermButton>
          </div>
        )}

        {snap.approvals.length > 0 && (
          <div className="sessivra-term-banner" data-tone="warn" role="alert">
            <span>当前有 {snap.approvals.length} 条 AI 终端命令等待安全确认。</span>
            <TermButton size="sm" variant="outline" onClick={() => { store.setOpen(true); onOpenWorkbench(); }}>
              前往右侧终端确认
            </TermButton>
          </div>
        )}

        <div className="sessivra-term-toolbar">
          <TermSegmentedTabs<FilterTab>
            label="终端环境筛选"
            value={tab}
            onChange={setTab}
            items={[
              { value: 'all', label: `全部 (${snap.profiles.length})`, id: 'term-tab-all', panelId: 'term-grid-panel' },
              { value: 'ssh', label: `远程 SSH (${snap.profiles.filter(p => p.kind === 'ssh').length})`, id: 'term-tab-ssh', panelId: 'term-grid-panel' },
              { value: 'local', label: `本机与 WSL (${snap.profiles.filter(p => p.kind !== 'ssh').length})`, id: 'term-tab-local', panelId: 'term-grid-panel' },
              { value: 'active', label: `运行中 (${snap.sessions.filter(s => s.state === 'running').length})`, id: 'term-tab-active', panelId: 'term-grid-panel' },
            ]}
          />
        </div>

        <section id="term-grid-panel" className="sessivra-term-grid" aria-label="终端配置列表">
          {filteredProfiles.map(profile => {
            const activeSession = snap.sessions.find(s => s.profileId === profile.id && s.state === 'running');
            const probe = testResults[profile.id];
            const targetText = profile.kind === 'ssh'
              ? `${profile.username ?? 'user'}@${profile.host ?? 'unknown'}:${profile.port ?? 22}`
              : profile.kind === 'wsl'
                ? `WSL · ${profile.wslDistro ?? 'Default'}`
                : profile.executable ?? profile.shellDialect;
            const policyMeta = SECURITY_POLICY_META[profile.securityPolicy.level];

            return (
              <article key={profile.id} className="sessivra-term-card" data-profile-id={profile.id}>
                <div>
                  <div className="sessivra-term-card-top">
                    <div style={{ minWidth: 0 }}>
                      <div className="sessivra-term-card-title">{profile.name}</div>
                      <div className="sessivra-term-card-sub" title={targetText}>{targetText}</div>
                    </div>
                    {activeSession && (
                      <TermTag tone={activeSession.controlMode === 'agent-busy' ? 'info' : 'success'}>
                        <TermStateDot state={activeSession.controlMode === 'agent-busy' ? 'ongoing' : 'done'} size={8} />
                        {activeSession.controlMode === 'agent-busy' ? 'AI 执行中' : '运行中'}
                      </TermTag>
                    )}
                  </div>

                  <div className="sessivra-term-card-tags" style={{ marginTop: 10 }}>
                    <TermTag tone="neutral">{kindLabel(profile)}</TermTag>
                    <TermTag tone="outline">{profile.shellDialect}</TermTag>
                    <TermTag tone={policyTone(profile.securityPolicy.level)}>
                      {policyMeta.label}
                      {profile.securityPolicy.allowlist.length > 0 ? ` · ${profile.securityPolicy.allowlist.length}条白名单` : ''}
                    </TermTag>
                    {(profile.hasPassword || profile.hasPrivateKeyContent) && (
                      <TermTag tone="success">已加密存密</TermTag>
                    )}
                  </div>
                </div>

                {probe && (
                  <div className="sessivra-term-probe-result" data-ok={probe.ok}>
                    {probe.ok ? '✓ ' : '✕ '}
                    {probe.message} ({probe.latencyMs}ms)
                    {probe.remoteInfo ? ` · ${probe.remoteInfo}` : ''}
                  </div>
                )}

                <div className="sessivra-term-card-foot">
                  <div className="sessivra-term-card-actions">
                    <TermButton
                      id={`sessivra-term-card-test-${profile.id}`}
                      aria-label={`${testingId === profile.id ? '测试中…' : '测试连接'} ${profile.name}`}
                      size="sm"
                      variant="outline"
                      disabled={testingId === profile.id}
                      onClick={() => void handleTest(profile.id)}
                    >
                      {testingId === profile.id ? '测试中…' : '测试连接'}
                    </TermButton>
                    <TermButton
                      id={`sessivra-term-card-edit-${profile.id}`}
                      aria-label={`策略与配置 ${profile.name}`}
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setNewRulePattern('');
                        setShowAdvanced(Boolean(profile.defaultCwd || profile.jumpHost));
                        resetDraftTestState();
                        setDraft(draftFromProfile(profile));
                      }}
                    >
                      策略与配置
                    </TermButton>
                    {!profile.builtin && (
                      confirmDeleteId === profile.id ? (
                        <>
                          <TermButton
                            id={`sessivra-term-card-delete-${profile.id}`}
                            aria-label={`确认删除 ${profile.name}`}
                            size="sm"
                            variant="outline"
                            className="sessivra-term-btn-danger-confirm"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void store.deleteProfile(profile.id);
                            }}
                          >
                            确认删除
                          </TermButton>
                          <TermButton
                            id={`sessivra-term-card-delete-cancel-${profile.id}`}
                            aria-label={`取消删除 ${profile.name}`}
                            size="sm"
                            variant="ghost"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            取消
                          </TermButton>
                        </>
                      ) : (
                        <TermButton
                          id={`sessivra-term-card-delete-${profile.id}`}
                          aria-label={`删除 ${profile.name}`}
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmDeleteId(profile.id)}
                        >
                          删除
                        </TermButton>
                      )
                    )}
                  </div>
                  <TermButton
                    id={`sessivra-term-card-open-${profile.id}`}
                    aria-label={`打开终端 ${profile.name}`}
                    size="sm"
                    variant="primary"
                    onClick={() => void handleOpenTerminal(profile)}
                  >
                    打开终端
                  </TermButton>
                </div>
              </article>
            );
          })}
        </section>
      </div>

      <TermModal
        open={Boolean(draft)}
        onClose={closeDraftModal}
        title={draft?.id ? `编辑终端：${draft.name}` : '新建终端连接'}
        description="凭据仅加密保存在本地保险箱，AI 会话全程只通过名称调用。"
        statusBar={draft && draftTestResult && (
          <div
            id="sessivra-term-modal-test-result"
            className="sessivra-term-probe-result sessivra-term-modal-probe"
            data-ok={draftTestResult.ok}
          >
            {draftTestResult.ok ? '✓ ' : '✕ '}
            {draftTestResult.message}
            {(draftTestResult.ok || draftTestResult.latencyMs > 0) ? ` (${draftTestResult.latencyMs}ms)` : ''}
            {draftTestResult.remoteInfo ? ` · ${draftTestResult.remoteInfo}` : ''}
          </div>
        )}
        footer={draft && (
          <>
            <div className="sessivra-term-modal-foot-left">
              <TermButton
                id="sessivra-term-modal-test-btn"
                type="button"
                variant="outline"
                size="md"
                disabled={testingDraft || saving}
                aria-busy={testingDraft || undefined}
                onClick={() => void handleTestDraft()}
              >
                {testingDraft ? '测试中…' : '测试连接'}
              </TermButton>
              {testingDraft && (
                <progress className="sessivra-term-spinner" aria-label="正在测试连接" />
              )}
            </div>
            <div className="sessivra-term-modal-foot-right">
              <TermButton type="button" variant="ghost" size="md" onClick={closeDraftModal}>取消</TermButton>
              <TermButton variant="primary" size="md" type="submit" form="sessivra-term-editor-form" disabled={saving}>
                {saving ? '保存中…' : '保存配置'}
              </TermButton>
            </div>
          </>
        )}
      >
        {draft && (
          <form id="sessivra-term-editor-form" className="sessivra-term-form" onSubmit={e => void handleSaveDraft(e)}>
            <div className="sessivra-term-grid-2col">
              <div className="sessivra-term-field">
                <label htmlFor="term-name">名称</label>
                <input
                  id="term-name"
                  data-modal-autofocus
                  className="sessivra-term-input"
                  value={draft.name}
                  placeholder="例如：生产 API 服务器"
                  required
                  onChange={e => setDraft({ ...draft, name: e.target.value })}
                />
              </div>
              <div className="sessivra-term-field">
                <label htmlFor="term-kind">连接类型</label>
                <select
                  id="term-kind"
                  className="sessivra-term-select"
                  value={draft.kind}
                  disabled={Boolean(draft.builtin)}
                  onChange={e => {
                    const nextKind = e.target.value as TerminalKind;
                    patchConnectionDraft({
                      ...draft,
                      kind: nextKind,
                      shellDialect: nextKind === 'local-shell' || nextKind === 'local-admin' ? 'pwsh' : 'bash',
                      elevated: nextKind === 'local-admin',
                    });
                  }}
                >
                  <option value="ssh">SSH 远程连接</option>
                  <option value="wsl">WSL 子系统</option>
                  <option value="local-shell">本地终端</option>
                  <option value="local-admin">本地管理员终端 (UAC)</option>
                </select>
              </div>

              {draft.kind === 'ssh' ? (
                <>
                  <div className="sessivra-term-field">
                    <label htmlFor="term-host">主机</label>
                    <input
                      id="term-host"
                      className="sessivra-term-input"
                      value={draft.host}
                      placeholder="192.168.1.50 或域名"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={invalidField === 'host' || undefined}
                      aria-describedby={invalidField === 'host' ? 'sessivra-term-modal-test-result' : undefined}
                      required
                      onChange={e => patchConnectionDraft({ ...draft, host: e.target.value })}
                    />
                  </div>
                  <div className="sessivra-term-field">
                    <label htmlFor="term-port">端口</label>
                    <input
                      id="term-port"
                      type="number"
                      min={1}
                      max={65535}
                      className="sessivra-term-input"
                      value={draft.port}
                      aria-invalid={invalidField === 'port' || undefined}
                      aria-describedby={invalidField === 'port' ? 'sessivra-term-modal-test-result' : undefined}
                      onChange={e => patchConnectionDraft({ ...draft, port: e.target.value })}
                    />
                  </div>

                  <div className="sessivra-term-field">
                    <label htmlFor="term-user">用户名</label>
                    <input
                      id="term-user"
                      className="sessivra-term-input"
                      value={draft.username}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={invalidField === 'username' || undefined}
                      aria-describedby={invalidField === 'username' ? 'sessivra-term-modal-test-result' : undefined}
                      required
                      onChange={e => patchConnectionDraft({ ...draft, username: e.target.value })}
                    />
                  </div>
                  <div className="sessivra-term-field">
                    <label htmlFor="term-auth">认证方法</label>
                    <select
                      id="term-auth"
                      className="sessivra-term-select"
                      value={draft.authType}
                      onChange={e => patchConnectionDraft({ ...draft, authType: e.target.value as SshAuthType })}
                    >
                      <option value="password">密码</option>
                      <option value="privateKey">公钥（私钥）</option>
                      <option value="agent">SSH Agent</option>
                    </select>
                  </div>

                  {draft.authType === 'password' && (
                    <div className="sessivra-term-field sessivra-term-col-full">
                      <label htmlFor="term-password">密码</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          id="term-password"
                          type="password"
                          autoComplete="new-password"
                          className="sessivra-term-input"
                          value={draft.password}
                          placeholder={draft.hasPassword && !draft.clearPassword ? '已加密保存（留空保持不变）' : '输入登录密码'}
                          aria-invalid={invalidField === 'password' || undefined}
                          aria-describedby={invalidField === 'password' ? 'sessivra-term-modal-test-result' : undefined}
                          onChange={e => patchConnectionDraft({ ...draft, password: e.target.value, clearPassword: false })}
                        />
                        {draft.hasPassword && (
                          <TermButton
                            size="sm"
                            variant="outline"
                            onClick={() => patchConnectionDraft({ ...draft, password: '', clearPassword: !draft.clearPassword })}
                          >
                            {draft.clearPassword ? '撤销清除' : '清除已存密码'}
                          </TermButton>
                        )}
                      </div>
                    </div>
                  )}

                  {draft.authType === 'privateKey' && (
                    <>
                      <div className="sessivra-term-field">
                        <label htmlFor="term-key-path">私钥文件</label>
                        <input
                          id="term-key-path"
                          className="sessivra-term-input"
                          value={draft.privateKeyPath}
                          placeholder="C:\Users\you\.ssh\id_ed25519"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          aria-invalid={invalidField === 'privateKeyPath' || undefined}
                          aria-describedby={invalidField === 'privateKeyPath' ? 'sessivra-term-modal-test-result' : undefined}
                          onChange={e => patchConnectionDraft({ ...draft, privateKeyPath: e.target.value })}
                        />
                      </div>
                      <div className="sessivra-term-field">
                        <label htmlFor="term-passphrase">私钥密码</label>
                        <input
                          id="term-passphrase"
                          type="password"
                          autoComplete="new-password"
                          className="sessivra-term-input"
                          value={draft.passphrase}
                          placeholder={draft.hasPassphrase && !draft.clearPassphrase ? '已加密保存（留空保持不变）' : '无密码可留空'}
                          onChange={e => patchConnectionDraft({ ...draft, passphrase: e.target.value, clearPassphrase: false })}
                        />
                      </div>
                      <div className="sessivra-term-field sessivra-term-col-full">
                        <label htmlFor="term-key-content">私钥内容（如不用本地文件可直接粘贴）</label>
                        <textarea
                          id="term-key-content"
                          className="sessivra-term-textarea"
                          value={draft.privateKeyContent}
                          placeholder={draft.hasPrivateKeyContent && !draft.clearPrivateKeyContent ? '私钥已加密保存（留空保持不变）' : '-----BEGIN OPENSSH PRIVATE KEY-----'}
                          onChange={e => patchConnectionDraft({ ...draft, privateKeyContent: e.target.value, clearPrivateKeyContent: false })}
                        />
                      </div>
                    </>
                  )}

                  <div className="sessivra-term-col-full">
                    <button
                      type="button"
                      className="sessivra-term-adv-toggle"
                      aria-expanded={showAdvanced}
                      onClick={() => setShowAdvanced(prev => !prev)}
                    >
                      {showAdvanced ? '▾ 高级选项' : '▸ 高级选项（默认路径 / 代理跳板）'}
                    </button>
                  </div>

                  {showAdvanced && (
                    <div
                      ref={advancedFieldsRef}
                      className="sessivra-term-grid-2col sessivra-term-col-full"
                      style={{ scrollMarginBlockEnd: 12 }}
                    >
                      <div className="sessivra-term-field">
                        <label htmlFor="term-cwd">默认路径</label>
                        <input
                          id="term-cwd"
                          className="sessivra-term-input"
                          value={draft.defaultCwd}
                          placeholder="/srv/app（留空使用登录家目录）"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          onChange={e => patchConnectionDraft({ ...draft, defaultCwd: e.target.value })}
                        />
                      </div>
                      <div className="sessivra-term-field">
                        <label htmlFor="term-jump">代理 / 跳板机</label>
                        <input
                          id="term-jump"
                          className="sessivra-term-input"
                          value={draft.jumpHost}
                          placeholder="user@bastion:22"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          onChange={e => patchConnectionDraft({ ...draft, jumpHost: e.target.value })}
                        />
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {draft.kind === 'local-shell' && !draft.builtin && (
                    <div className="sessivra-term-field">
                      <label htmlFor="term-dialect">终端程序</label>
                      <select
                        id="term-dialect"
                        className="sessivra-term-select"
                        value={draft.shellDialect}
                        onChange={e => patchConnectionDraft({ ...draft, shellDialect: e.target.value as ShellDialect })}
                      >
                        <option value="pwsh">PowerShell 7</option>
                        <option value="powershell">Windows PowerShell</option>
                        <option value="cmd">CMD 命令提示符</option>
                        <option value="bash">Git Bash</option>
                      </select>
                    </div>
                  )}
                  {draft.kind === 'wsl' && !draft.builtin && (
                    <div className="sessivra-term-field">
                      <label htmlFor="term-wsl-distro">WSL 发行版</label>
                      <input
                        id="term-wsl-distro"
                        className="sessivra-term-input"
                        value={draft.wslDistro}
                        placeholder="Ubuntu"
                        onChange={e => patchConnectionDraft({ ...draft, wslDistro: e.target.value })}
                      />
                    </div>
                  )}
                  <div
                    className={`sessivra-term-field${
                      (draft.kind === 'local-shell' || draft.kind === 'wsl') && !draft.builtin
                        ? ''
                        : ' sessivra-term-col-full'
                    }`}
                  >
                    <label htmlFor="term-cwd">起始目录</label>
                    <input
                      id="term-cwd"
                      className="sessivra-term-input"
                      value={draft.defaultCwd}
                      placeholder="留空跟随当前会话工作区"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      onChange={e => patchConnectionDraft({ ...draft, defaultCwd: e.target.value })}
                    />
                  </div>
                </>
              )}
            </div>

            <div className="sessivra-term-section">
              <div className="sessivra-term-field">
                <label>AI 命令安全策略等级</label>
                <div className="sessivra-term-policy-grid" role="radiogroup" aria-label="安全策略等级">
                  {(['guard-destructive', 'allowlist-only', 'confirm-all', 'unrestricted'] as const).map(level => {
                    const meta = SECURITY_POLICY_META[level];
                    const selected = draft.policyLevel === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className="sessivra-term-policy-option"
                        data-selected={selected}
                        onClick={() => setDraft({ ...draft, policyLevel: level })}
                      >
                        <input type="radio" checked={selected} readOnly tabIndex={-1} />
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>{meta.label}</div>
                          <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>{meta.description}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sessivra-term-field">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <label>命令白名单（命中则直接放行）</label>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <TermButton
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      for (const p of DEPLOY_ALLOWLIST_PRESETS) addDraftRule(p.pattern, p.match, p.note);
                    }}
                  >
                    + 常用部署白名单
                  </TermButton>
                  <TermButton
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      for (const p of READONLY_ALLOWLIST_PRESETS) addDraftRule(p.pattern, p.match, p.note);
                    }}
                  >
                    + 常用巡检白名单
                  </TermButton>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <select
                  aria-label="白名单匹配模式"
                  className="sessivra-term-select"
                  style={{ width: 96, flex: 'none' }}
                  value={newRuleMatch}
                  onChange={e => setNewRuleMatch(e.target.value as AllowRuleMatch)}
                >
                  <option value="prefix">前缀</option>
                  <option value="exact">精确</option>
                  <option value="regex">正则</option>
                </select>
                <input
                  aria-label="新增白名单命令模式"
                  className="sessivra-term-input"
                  value={newRulePattern}
                  placeholder="例如：docker compose 或 systemctl restart api"
                  onChange={e => setNewRulePattern(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addDraftRule(newRulePattern, newRuleMatch);
                      setNewRulePattern('');
                    }
                  }}
                />
                <TermButton
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    addDraftRule(newRulePattern, newRuleMatch);
                    setNewRulePattern('');
                  }}
                >
                  添加
                </TermButton>
              </div>

              {draft.allowlist.length > 0 && (
                <div className="sessivra-term-allow-list">
                  {draft.allowlist.map(rule => (
                    <div key={rule.id} className="sessivra-term-allow-item">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <TermTag tone="neutral">{rule.match === 'prefix' ? '前缀' : rule.match === 'exact' ? '精确' : '正则'}</TermTag>
                        <span className="sessivra-term-allow-pattern">{rule.pattern}</span>
                        {rule.note && <span style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)' }}>{rule.note}</span>}
                      </div>
                      <TermButton
                        size="sm"
                        variant="ghost"
                        aria-label={`删除规则 ${rule.pattern}`}
                        onClick={() => setDraft({ ...draft, allowlist: draft.allowlist.filter(r => r.id !== rule.id) })}
                      >
                        移除
                      </TermButton>
                    </div>
                  ))}
                </div>
              )}
              </div>
            </div>
          </form>
        )}
      </TermModal>
    </div>
  );
}
