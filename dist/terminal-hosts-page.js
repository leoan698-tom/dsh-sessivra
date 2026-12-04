import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { DEPLOY_ALLOWLIST_PRESETS, READONLY_ALLOWLIST_PRESETS, SECURITY_POLICY_META, } from './terminal-schema.js';
import { terminalStyles } from './terminal-styles.js';
import { TermButton, TermModal, TermSegmentedTabs, TermStateDot, TermTag, } from './terminal-ui-primitives.js';
function emptyDraft() {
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
function draftFromProfile(profile) {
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
function kindLabel(profile) {
    if (profile.kind === 'ssh')
        return 'SSH 远程';
    if (profile.kind === 'wsl')
        return 'WSL';
    if (profile.kind === 'local-admin' || profile.elevated)
        return '管理员提权';
    return '本机 Shell';
}
function policyTone(level) {
    if (level === 'unrestricted')
        return 'danger';
    if (level === 'guard-destructive')
        return 'info';
    if (level === 'allowlist-only')
        return 'warning';
    return 'neutral';
}
export function TerminalHostsPage({ store, onOpenWorkbench, onOpenHostManager, }) {
    void onOpenHostManager;
    const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
    const [tab, setTab] = useState('all');
    const [draft, setDraft] = useState(null);
    const [showAdvanced, setShowAdvanced] = useState(false);
    const advancedFieldsRef = useRef(null);
    const [newRulePattern, setNewRulePattern] = useState('');
    const [newRuleMatch, setNewRuleMatch] = useState('prefix');
    const [saving, setSaving] = useState(false);
    const [testingDraft, setTestingDraft] = useState(false);
    const [draftTestResult, setDraftTestResult] = useState(null);
    const [invalidField, setInvalidField] = useState(null);
    const draftTestReqIdRef = useRef(0);
    const [testingId, setTestingId] = useState();
    const [testResults, setTestResults] = useState({});
    const [confirmDeleteId, setConfirmDeleteId] = useState(null);
    const [banner, setBanner] = useState(null);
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
    const patchConnectionDraft = (next) => {
        resetDraftTestState();
        setDraft(next);
    };
    const buildSecretsPayload = (target) => {
        const secretsPayload = {};
        if (target.clearPassword)
            secretsPayload.password = null;
        else if (target.password)
            secretsPayload.password = target.password;
        if (target.clearPrivateKeyContent)
            secretsPayload.privateKeyContent = null;
        else if (target.privateKeyContent.trim())
            secretsPayload.privateKeyContent = target.privateKeyContent.trim();
        if (target.clearPassphrase)
            secretsPayload.passphrase = null;
        else if (target.passphrase)
            secretsPayload.passphrase = target.passphrase;
        return secretsPayload;
    };
    useEffect(() => {
        void store.refreshAll();
    }, [store]);
    useEffect(() => {
        setConfirmDeleteId(null);
    }, [tab]);
    useEffect(() => {
        if (!confirmDeleteId)
            return;
        const timer = setTimeout(() => setConfirmDeleteId(null), 4500);
        return () => clearTimeout(timer);
    }, [confirmDeleteId]);
    useEffect(() => {
        if (!showAdvanced)
            return;
        const el = advancedFieldsRef.current;
        if (!el || typeof el.scrollIntoView !== 'function')
            return;
        const prefersReduced = typeof window !== 'undefined'
            && typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        try {
            el.scrollIntoView({
                behavior: prefersReduced ? 'instant' : 'smooth',
                block: 'nearest',
                container: 'nearest',
            });
        }
        catch {
            el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'nearest' });
        }
    }, [showAdvanced]);
    const filteredProfiles = snap.profiles.filter(profile => {
        if (tab === 'ssh')
            return profile.kind === 'ssh';
        if (tab === 'local')
            return profile.kind !== 'ssh';
        if (tab === 'active')
            return snap.sessions.some(s => s.profileId === profile.id && s.state === 'running');
        return true;
    });
    const handleTest = async (profileId) => {
        setTestingId(profileId);
        try {
            const result = await store.testConnection(profileId);
            setTestResults(prev => ({ ...prev, [profileId]: result }));
        }
        catch (err) {
            setTestResults(prev => ({
                ...prev,
                [profileId]: { ok: false, latencyMs: 0, message: err instanceof Error ? err.message : String(err) },
            }));
        }
        finally {
            setTestingId(undefined);
        }
    };
    const handleOpenTerminal = async (profile) => {
        try {
            await store.openSession(profile.id, profile.defaultCwd || undefined, true);
            onOpenWorkbench();
        }
        catch (err) {
            setBanner({ tone: 'error', text: `打开终端失败：${err instanceof Error ? err.message : String(err)}` });
        }
    };
    const handleTestDraft = async () => {
        if (!draft || testingDraft || saving)
            return;
        let resolvedPort;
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
            }
            else {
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
        }
        catch (err) {
            if (reqId === draftTestReqIdRef.current) {
                setDraftTestResult({
                    ok: false,
                    latencyMs: 0,
                    message: err instanceof Error ? err.message : String(err),
                });
            }
        }
        finally {
            if (reqId === draftTestReqIdRef.current) {
                setTestingDraft(false);
            }
        }
    };
    const handleSaveDraft = async (event) => {
        event.preventDefault();
        if (!draft || saving)
            return;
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
        }
        catch (err) {
            setBanner({ tone: 'error', text: `保存失败：${err instanceof Error ? err.message : String(err)}` });
        }
        finally {
            setSaving(false);
        }
    };
    const addDraftRule = (pattern, match, note) => {
        const clean = pattern.trim();
        if (!clean || !draft)
            return;
        if (draft.allowlist.some(r => r.pattern === clean && r.match === match))
            return;
        setDraft({
            ...draft,
            allowlist: [
                ...draft.allowlist,
                { id: `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, pattern: clean, match, ...(note ? { note } : {}) },
            ],
        });
    };
    return (_jsxs("div", { className: "sessivra-term-page", "data-sessivra-terminal-hosts": "true", children: [_jsx("style", { children: terminalStyles }), _jsxs("div", { className: "sessivra-term-shell", children: [_jsxs("header", { className: "sessivra-term-head", children: [_jsxs("div", { children: [_jsx("h2", { children: "\u7EC8\u7AEF\u7BA1\u7406" }), _jsx("p", { children: "\u96C6\u4E2D\u4FDD\u7BA1\u8FDC\u7A0B SSH \u670D\u52A1\u5668\u51ED\u636E\u3001\u672C\u673A Shell / WSL / \u7BA1\u7406\u5458\u73AF\u5883\u53CA AI \u6267\u884C\u5B89\u5168\u7B56\u7565\u4E0E\u767D\u540D\u5355\u3002" })] }), _jsxs("div", { className: "sessivra-term-head-actions", children: [_jsx(TermButton, { variant: "outline", size: "md", onClick: () => void store.refreshProfiles(true), disabled: snap.loading, children: "\u5237\u65B0\u672C\u673A\u73AF\u5883" }), _jsx(TermButton, { variant: "primary", size: "md", onClick: () => {
                                            setNewRulePattern('');
                                            setShowAdvanced(false);
                                            resetDraftTestState();
                                            setDraft(emptyDraft());
                                        }, children: "+ \u65B0\u589E\u8FDC\u7A0B\u4E3B\u673A" })] })] }), banner && (_jsxs("div", { className: "sessivra-term-banner", "data-tone": banner.tone, role: "status", children: [_jsx("span", { children: banner.text }), _jsx(TermButton, { size: "sm", variant: "ghost", onClick: () => setBanner(null), children: "\u5173\u95ED" })] })), snap.approvals.length > 0 && (_jsxs("div", { className: "sessivra-term-banner", "data-tone": "warn", role: "alert", children: [_jsxs("span", { children: ["\u5F53\u524D\u6709 ", snap.approvals.length, " \u6761 AI \u7EC8\u7AEF\u547D\u4EE4\u7B49\u5F85\u5B89\u5168\u786E\u8BA4\u3002"] }), _jsx(TermButton, { size: "sm", variant: "outline", onClick: () => { store.setOpen(true); onOpenWorkbench(); }, children: "\u524D\u5F80\u53F3\u4FA7\u7EC8\u7AEF\u786E\u8BA4" })] })), _jsx("div", { className: "sessivra-term-toolbar", children: _jsx(TermSegmentedTabs, { label: "\u7EC8\u7AEF\u73AF\u5883\u7B5B\u9009", value: tab, onChange: setTab, items: [
                                { value: 'all', label: `全部 (${snap.profiles.length})`, id: 'term-tab-all', panelId: 'term-grid-panel' },
                                { value: 'ssh', label: `远程 SSH (${snap.profiles.filter(p => p.kind === 'ssh').length})`, id: 'term-tab-ssh', panelId: 'term-grid-panel' },
                                { value: 'local', label: `本机与 WSL (${snap.profiles.filter(p => p.kind !== 'ssh').length})`, id: 'term-tab-local', panelId: 'term-grid-panel' },
                                { value: 'active', label: `运行中 (${snap.sessions.filter(s => s.state === 'running').length})`, id: 'term-tab-active', panelId: 'term-grid-panel' },
                            ] }) }), _jsx("section", { id: "term-grid-panel", className: "sessivra-term-grid", "aria-label": "\u7EC8\u7AEF\u914D\u7F6E\u5217\u8868", children: filteredProfiles.map(profile => {
                            const activeSession = snap.sessions.find(s => s.profileId === profile.id && s.state === 'running');
                            const probe = testResults[profile.id];
                            const targetText = profile.kind === 'ssh'
                                ? `${profile.username ?? 'user'}@${profile.host ?? 'unknown'}:${profile.port ?? 22}`
                                : profile.kind === 'wsl'
                                    ? `WSL · ${profile.wslDistro ?? 'Default'}`
                                    : profile.executable ?? profile.shellDialect;
                            const policyMeta = SECURITY_POLICY_META[profile.securityPolicy.level];
                            return (_jsxs("article", { className: "sessivra-term-card", "data-profile-id": profile.id, children: [_jsxs("div", { children: [_jsxs("div", { className: "sessivra-term-card-top", children: [_jsxs("div", { style: { minWidth: 0 }, children: [_jsx("div", { className: "sessivra-term-card-title", children: profile.name }), _jsx("div", { className: "sessivra-term-card-sub", title: targetText, children: targetText })] }), activeSession && (_jsxs(TermTag, { tone: activeSession.controlMode === 'agent-busy' ? 'info' : 'success', children: [_jsx(TermStateDot, { state: activeSession.controlMode === 'agent-busy' ? 'ongoing' : 'done', size: 8 }), activeSession.controlMode === 'agent-busy' ? 'AI 执行中' : '运行中'] }))] }), _jsxs("div", { className: "sessivra-term-card-tags", style: { marginTop: 10 }, children: [_jsx(TermTag, { tone: "neutral", children: kindLabel(profile) }), _jsx(TermTag, { tone: "outline", children: profile.shellDialect }), _jsxs(TermTag, { tone: policyTone(profile.securityPolicy.level), children: [policyMeta.label, profile.securityPolicy.allowlist.length > 0 ? ` · ${profile.securityPolicy.allowlist.length}条白名单` : ''] }), (profile.hasPassword || profile.hasPrivateKeyContent) && (_jsx(TermTag, { tone: "success", children: "\u5DF2\u52A0\u5BC6\u5B58\u5BC6" }))] })] }), probe && (_jsxs("div", { className: "sessivra-term-probe-result", "data-ok": probe.ok, children: [probe.ok ? '✓ ' : '✕ ', probe.message, " (", probe.latencyMs, "ms)", probe.remoteInfo ? ` · ${probe.remoteInfo}` : ''] })), _jsxs("div", { className: "sessivra-term-card-foot", children: [_jsxs("div", { className: "sessivra-term-card-actions", children: [_jsx(TermButton, { id: `sessivra-term-card-test-${profile.id}`, "aria-label": `${testingId === profile.id ? '测试中…' : '测试连接'} ${profile.name}`, size: "sm", variant: "outline", disabled: testingId === profile.id, onClick: () => void handleTest(profile.id), children: testingId === profile.id ? '测试中…' : '测试连接' }), _jsx(TermButton, { id: `sessivra-term-card-edit-${profile.id}`, "aria-label": `策略与配置 ${profile.name}`, size: "sm", variant: "ghost", onClick: () => {
                                                            setNewRulePattern('');
                                                            setShowAdvanced(Boolean(profile.defaultCwd || profile.jumpHost));
                                                            resetDraftTestState();
                                                            setDraft(draftFromProfile(profile));
                                                        }, children: "\u7B56\u7565\u4E0E\u914D\u7F6E" }), !profile.builtin && (confirmDeleteId === profile.id ? (_jsxs(_Fragment, { children: [_jsx(TermButton, { id: `sessivra-term-card-delete-${profile.id}`, "aria-label": `确认删除 ${profile.name}`, size: "sm", variant: "outline", className: "sessivra-term-btn-danger-confirm", onClick: () => {
                                                                    setConfirmDeleteId(null);
                                                                    void store.deleteProfile(profile.id);
                                                                }, children: "\u786E\u8BA4\u5220\u9664" }), _jsx(TermButton, { id: `sessivra-term-card-delete-cancel-${profile.id}`, "aria-label": `取消删除 ${profile.name}`, size: "sm", variant: "ghost", onClick: () => setConfirmDeleteId(null), children: "\u53D6\u6D88" })] })) : (_jsx(TermButton, { id: `sessivra-term-card-delete-${profile.id}`, "aria-label": `删除 ${profile.name}`, size: "sm", variant: "ghost", onClick: () => setConfirmDeleteId(profile.id), children: "\u5220\u9664" })))] }), _jsx(TermButton, { id: `sessivra-term-card-open-${profile.id}`, "aria-label": `打开终端 ${profile.name}`, size: "sm", variant: "primary", onClick: () => void handleOpenTerminal(profile), children: "\u6253\u5F00\u7EC8\u7AEF" })] })] }, profile.id));
                        }) })] }), _jsx(TermModal, { open: Boolean(draft), onClose: closeDraftModal, title: draft?.id ? `编辑终端：${draft.name}` : '新建终端连接', description: "\u51ED\u636E\u4EC5\u52A0\u5BC6\u4FDD\u5B58\u5728\u672C\u5730\u4FDD\u9669\u7BB1\uFF0CAI \u4F1A\u8BDD\u5168\u7A0B\u53EA\u901A\u8FC7\u540D\u79F0\u8C03\u7528\u3002", statusBar: draft && draftTestResult && (_jsxs("div", { id: "sessivra-term-modal-test-result", className: "sessivra-term-probe-result sessivra-term-modal-probe", "data-ok": draftTestResult.ok, children: [draftTestResult.ok ? '✓ ' : '✕ ', draftTestResult.message, (draftTestResult.ok || draftTestResult.latencyMs > 0) ? ` (${draftTestResult.latencyMs}ms)` : '', draftTestResult.remoteInfo ? ` · ${draftTestResult.remoteInfo}` : ''] })), footer: draft && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "sessivra-term-modal-foot-left", children: [_jsx(TermButton, { id: "sessivra-term-modal-test-btn", type: "button", variant: "outline", size: "md", disabled: testingDraft || saving, "aria-busy": testingDraft || undefined, onClick: () => void handleTestDraft(), children: testingDraft ? '测试中…' : '测试连接' }), testingDraft && (_jsx("progress", { className: "sessivra-term-spinner", "aria-label": "\u6B63\u5728\u6D4B\u8BD5\u8FDE\u63A5" }))] }), _jsxs("div", { className: "sessivra-term-modal-foot-right", children: [_jsx(TermButton, { type: "button", variant: "ghost", size: "md", onClick: closeDraftModal, children: "\u53D6\u6D88" }), _jsx(TermButton, { variant: "primary", size: "md", type: "submit", form: "sessivra-term-editor-form", disabled: saving, children: saving ? '保存中…' : '保存配置' })] })] })), children: draft && (_jsxs("form", { id: "sessivra-term-editor-form", className: "sessivra-term-form", onSubmit: e => void handleSaveDraft(e), children: [_jsxs("div", { className: "sessivra-term-grid-2col", children: [_jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { htmlFor: "term-name", children: "\u540D\u79F0" }), _jsx("input", { id: "term-name", "data-modal-autofocus": true, className: "sessivra-term-input", value: draft.name, placeholder: "\u4F8B\u5982\uFF1A\u751F\u4EA7 API \u670D\u52A1\u5668", required: true, onChange: e => setDraft({ ...draft, name: e.target.value }) })] }), _jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { htmlFor: "term-kind", children: "\u8FDE\u63A5\u7C7B\u578B" }), _jsxs("select", { id: "term-kind", className: "sessivra-term-select", value: draft.kind, disabled: Boolean(draft.builtin), onChange: e => {
                                                const nextKind = e.target.value;
                                                patchConnectionDraft({
                                                    ...draft,
                                                    kind: nextKind,
                                                    shellDialect: nextKind === 'local-shell' || nextKind === 'local-admin' ? 'pwsh' : 'bash',
                                                    elevated: nextKind === 'local-admin',
                                                });
                                            }, children: [_jsx("option", { value: "ssh", children: "SSH \u8FDC\u7A0B\u8FDE\u63A5" }), _jsx("option", { value: "wsl", children: "WSL \u5B50\u7CFB\u7EDF" }), _jsx("option", { value: "local-shell", children: "\u672C\u5730\u7EC8\u7AEF" }), _jsx("option", { value: "local-admin", children: "\u672C\u5730\u7BA1\u7406\u5458\u7EC8\u7AEF (UAC)" })] })] }), draft.kind === 'ssh' ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { htmlFor: "term-host", children: "\u4E3B\u673A" }), _jsx("input", { id: "term-host", className: "sessivra-term-input", value: draft.host, placeholder: "192.168.1.50 \u6216\u57DF\u540D", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, "aria-invalid": invalidField === 'host' || undefined, "aria-describedby": invalidField === 'host' ? 'sessivra-term-modal-test-result' : undefined, required: true, onChange: e => patchConnectionDraft({ ...draft, host: e.target.value }) })] }), _jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { htmlFor: "term-port", children: "\u7AEF\u53E3" }), _jsx("input", { id: "term-port", type: "number", min: 1, max: 65535, className: "sessivra-term-input", value: draft.port, "aria-invalid": invalidField === 'port' || undefined, "aria-describedby": invalidField === 'port' ? 'sessivra-term-modal-test-result' : undefined, onChange: e => patchConnectionDraft({ ...draft, port: e.target.value }) })] }), _jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { htmlFor: "term-user", children: "\u7528\u6237\u540D" }), _jsx("input", { id: "term-user", className: "sessivra-term-input", value: draft.username, autoCorrect: "off", autoCapitalize: "none", spellCheck: false, "aria-invalid": invalidField === 'username' || undefined, "aria-describedby": invalidField === 'username' ? 'sessivra-term-modal-test-result' : undefined, required: true, onChange: e => patchConnectionDraft({ ...draft, username: e.target.value }) })] }), _jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { htmlFor: "term-auth", children: "\u8BA4\u8BC1\u65B9\u6CD5" }), _jsxs("select", { id: "term-auth", className: "sessivra-term-select", value: draft.authType, onChange: e => patchConnectionDraft({ ...draft, authType: e.target.value }), children: [_jsx("option", { value: "password", children: "\u5BC6\u7801" }), _jsx("option", { value: "privateKey", children: "\u516C\u94A5\uFF08\u79C1\u94A5\uFF09" }), _jsx("option", { value: "agent", children: "SSH Agent" })] })] }), draft.authType === 'password' && (_jsxs("div", { className: "sessivra-term-field sessivra-term-col-full", children: [_jsx("label", { htmlFor: "term-password", children: "\u5BC6\u7801" }), _jsxs("div", { style: { display: 'flex', gap: 8 }, children: [_jsx("input", { id: "term-password", type: "password", autoComplete: "new-password", className: "sessivra-term-input", value: draft.password, placeholder: draft.hasPassword && !draft.clearPassword ? '已加密保存（留空保持不变）' : '输入登录密码', "aria-invalid": invalidField === 'password' || undefined, "aria-describedby": invalidField === 'password' ? 'sessivra-term-modal-test-result' : undefined, onChange: e => patchConnectionDraft({ ...draft, password: e.target.value, clearPassword: false }) }), draft.hasPassword && (_jsx(TermButton, { size: "sm", variant: "outline", onClick: () => patchConnectionDraft({ ...draft, password: '', clearPassword: !draft.clearPassword }), children: draft.clearPassword ? '撤销清除' : '清除已存密码' }))] })] })), draft.authType === 'privateKey' && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { htmlFor: "term-key-path", children: "\u79C1\u94A5\u6587\u4EF6" }), _jsx("input", { id: "term-key-path", className: "sessivra-term-input", value: draft.privateKeyPath, placeholder: "C:\\Users\\you\\.ssh\\id_ed25519", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, "aria-invalid": invalidField === 'privateKeyPath' || undefined, "aria-describedby": invalidField === 'privateKeyPath' ? 'sessivra-term-modal-test-result' : undefined, onChange: e => patchConnectionDraft({ ...draft, privateKeyPath: e.target.value }) })] }), _jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { htmlFor: "term-passphrase", children: "\u79C1\u94A5\u5BC6\u7801" }), _jsx("input", { id: "term-passphrase", type: "password", autoComplete: "new-password", className: "sessivra-term-input", value: draft.passphrase, placeholder: draft.hasPassphrase && !draft.clearPassphrase ? '已加密保存（留空保持不变）' : '无密码可留空', onChange: e => patchConnectionDraft({ ...draft, passphrase: e.target.value, clearPassphrase: false }) })] }), _jsxs("div", { className: "sessivra-term-field sessivra-term-col-full", children: [_jsx("label", { htmlFor: "term-key-content", children: "\u79C1\u94A5\u5185\u5BB9\uFF08\u5982\u4E0D\u7528\u672C\u5730\u6587\u4EF6\u53EF\u76F4\u63A5\u7C98\u8D34\uFF09" }), _jsx("textarea", { id: "term-key-content", className: "sessivra-term-textarea", value: draft.privateKeyContent, placeholder: draft.hasPrivateKeyContent && !draft.clearPrivateKeyContent ? '私钥已加密保存（留空保持不变）' : '-----BEGIN OPENSSH PRIVATE KEY-----', onChange: e => patchConnectionDraft({ ...draft, privateKeyContent: e.target.value, clearPrivateKeyContent: false }) })] })] })), _jsx("div", { className: "sessivra-term-col-full", children: _jsx("button", { type: "button", className: "sessivra-term-adv-toggle", "aria-expanded": showAdvanced, onClick: () => setShowAdvanced(prev => !prev), children: showAdvanced ? '▾ 高级选项' : '▸ 高级选项（默认路径 / 代理跳板）' }) }), showAdvanced && (_jsxs("div", { ref: advancedFieldsRef, className: "sessivra-term-grid-2col sessivra-term-col-full", style: { scrollMarginBlockEnd: 12 }, children: [_jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { htmlFor: "term-cwd", children: "\u9ED8\u8BA4\u8DEF\u5F84" }), _jsx("input", { id: "term-cwd", className: "sessivra-term-input", value: draft.defaultCwd, placeholder: "/srv/app\uFF08\u7559\u7A7A\u4F7F\u7528\u767B\u5F55\u5BB6\u76EE\u5F55\uFF09", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, onChange: e => patchConnectionDraft({ ...draft, defaultCwd: e.target.value }) })] }), _jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { htmlFor: "term-jump", children: "\u4EE3\u7406 / \u8DF3\u677F\u673A" }), _jsx("input", { id: "term-jump", className: "sessivra-term-input", value: draft.jumpHost, placeholder: "user@bastion:22", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, onChange: e => patchConnectionDraft({ ...draft, jumpHost: e.target.value }) })] })] }))] })) : (_jsxs(_Fragment, { children: [draft.kind === 'local-shell' && !draft.builtin && (_jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { htmlFor: "term-dialect", children: "\u7EC8\u7AEF\u7A0B\u5E8F" }), _jsxs("select", { id: "term-dialect", className: "sessivra-term-select", value: draft.shellDialect, onChange: e => patchConnectionDraft({ ...draft, shellDialect: e.target.value }), children: [_jsx("option", { value: "pwsh", children: "PowerShell 7" }), _jsx("option", { value: "powershell", children: "Windows PowerShell" }), _jsx("option", { value: "cmd", children: "CMD \u547D\u4EE4\u63D0\u793A\u7B26" }), _jsx("option", { value: "bash", children: "Git Bash" })] })] })), draft.kind === 'wsl' && !draft.builtin && (_jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { htmlFor: "term-wsl-distro", children: "WSL \u53D1\u884C\u7248" }), _jsx("input", { id: "term-wsl-distro", className: "sessivra-term-input", value: draft.wslDistro, placeholder: "Ubuntu", onChange: e => patchConnectionDraft({ ...draft, wslDistro: e.target.value }) })] })), _jsxs("div", { className: `sessivra-term-field${(draft.kind === 'local-shell' || draft.kind === 'wsl') && !draft.builtin
                                                ? ''
                                                : ' sessivra-term-col-full'}`, children: [_jsx("label", { htmlFor: "term-cwd", children: "\u8D77\u59CB\u76EE\u5F55" }), _jsx("input", { id: "term-cwd", className: "sessivra-term-input", value: draft.defaultCwd, placeholder: "\u7559\u7A7A\u8DDF\u968F\u5F53\u524D\u4F1A\u8BDD\u5DE5\u4F5C\u533A", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, onChange: e => patchConnectionDraft({ ...draft, defaultCwd: e.target.value }) })] })] }))] }), _jsxs("div", { className: "sessivra-term-section", children: [_jsxs("div", { className: "sessivra-term-field", children: [_jsx("label", { children: "AI \u547D\u4EE4\u5B89\u5168\u7B56\u7565\u7B49\u7EA7" }), _jsx("div", { className: "sessivra-term-policy-grid", role: "radiogroup", "aria-label": "\u5B89\u5168\u7B56\u7565\u7B49\u7EA7", children: ['guard-destructive', 'allowlist-only', 'confirm-all', 'unrestricted'].map(level => {
                                                const meta = SECURITY_POLICY_META[level];
                                                const selected = draft.policyLevel === level;
                                                return (_jsxs("button", { type: "button", role: "radio", "aria-checked": selected, className: "sessivra-term-policy-option", "data-selected": selected, onClick: () => setDraft({ ...draft, policyLevel: level }), children: [_jsx("input", { type: "radio", checked: selected, readOnly: true, tabIndex: -1 }), _jsxs("div", { children: [_jsx("div", { style: { fontWeight: 600, fontSize: 13 }, children: meta.label }), _jsx("div", { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }, children: meta.description })] })] }, level));
                                            }) })] }), _jsxs("div", { className: "sessivra-term-field", children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }, children: [_jsx("label", { children: "\u547D\u4EE4\u767D\u540D\u5355\uFF08\u547D\u4E2D\u5219\u76F4\u63A5\u653E\u884C\uFF09" }), _jsxs("div", { style: { display: 'flex', gap: 6, flexWrap: 'wrap' }, children: [_jsx(TermButton, { size: "sm", variant: "outline", onClick: () => {
                                                                for (const p of DEPLOY_ALLOWLIST_PRESETS)
                                                                    addDraftRule(p.pattern, p.match, p.note);
                                                            }, children: "+ \u5E38\u7528\u90E8\u7F72\u767D\u540D\u5355" }), _jsx(TermButton, { size: "sm", variant: "outline", onClick: () => {
                                                                for (const p of READONLY_ALLOWLIST_PRESETS)
                                                                    addDraftRule(p.pattern, p.match, p.note);
                                                            }, children: "+ \u5E38\u7528\u5DE1\u68C0\u767D\u540D\u5355" })] })] }), _jsxs("div", { style: { display: 'flex', gap: 6 }, children: [_jsxs("select", { "aria-label": "\u767D\u540D\u5355\u5339\u914D\u6A21\u5F0F", className: "sessivra-term-select", style: { width: 96, flex: 'none' }, value: newRuleMatch, onChange: e => setNewRuleMatch(e.target.value), children: [_jsx("option", { value: "prefix", children: "\u524D\u7F00" }), _jsx("option", { value: "exact", children: "\u7CBE\u786E" }), _jsx("option", { value: "regex", children: "\u6B63\u5219" })] }), _jsx("input", { "aria-label": "\u65B0\u589E\u767D\u540D\u5355\u547D\u4EE4\u6A21\u5F0F", className: "sessivra-term-input", value: newRulePattern, placeholder: "\u4F8B\u5982\uFF1Adocker compose \u6216 systemctl restart api", onChange: e => setNewRulePattern(e.target.value), onKeyDown: e => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            addDraftRule(newRulePattern, newRuleMatch);
                                                            setNewRulePattern('');
                                                        }
                                                    } }), _jsx(TermButton, { size: "sm", variant: "outline", onClick: () => {
                                                        addDraftRule(newRulePattern, newRuleMatch);
                                                        setNewRulePattern('');
                                                    }, children: "\u6DFB\u52A0" })] }), draft.allowlist.length > 0 && (_jsx("div", { className: "sessivra-term-allow-list", children: draft.allowlist.map(rule => (_jsxs("div", { className: "sessivra-term-allow-item", children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }, children: [_jsx(TermTag, { tone: "neutral", children: rule.match === 'prefix' ? '前缀' : rule.match === 'exact' ? '精确' : '正则' }), _jsx("span", { className: "sessivra-term-allow-pattern", children: rule.pattern }), rule.note && _jsx("span", { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)' }, children: rule.note })] }), _jsx(TermButton, { size: "sm", variant: "ghost", "aria-label": `删除规则 ${rule.pattern}`, onClick: () => setDraft({ ...draft, allowlist: draft.allowlist.filter(r => r.id !== rule.id) }), children: "\u79FB\u9664" })] }, rule.id))) }))] })] })] })) })] }));
}
