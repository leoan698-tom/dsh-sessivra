import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState } from 'react';
const names = { claude: 'Claude Code', codex: 'Codex', grok: 'Grok Build', agy: 'Antigravity' };
const commands = { claude: 'claude auth login', codex: 'codex login', grok: 'grok login --oauth', agy: 'agy acp --login' };
const taskCategories = [
    { id: 'coding', label: '代码实现 (coding)' },
    { id: 'review', label: '代码审查 (review)' },
    { id: 'research', label: '调研检索 (research)' },
    { id: 'frontend', label: '前端界面 (frontend)' },
    { id: 'general', label: '通用任务 (general)' },
];
const allProviders = ['claude', 'codex', 'grok', 'agy'];
export function LocalCliPage({ api }) {
    const [rows, setRows] = useState();
    const [details, setDetails] = useState({});
    const [routingPolicy, setRoutingPolicy] = useState();
    const [runtimeStats, setRuntimeStats] = useState();
    const [routingNote, setRoutingNote] = useState();
    const [savingRouting, setSavingRouting] = useState(false);
    const [checking, setChecking] = useState(false);
    const [failed, setFailed] = useState(false);
    const [starting, setStarting] = useState();
    const [updating, setUpdating] = useState();
    const [loginNote, setLoginNote] = useState();
    const scan = useRef(false);
    const syncDetails = useCallback(async () => {
        if (api.cliDetails) {
            const res = await api.cliDetails().catch(() => null);
            if (res?.ok)
                setDetails(Object.fromEntries(res.value.map(item => [item.provider, item])));
        }
        if (api.cliRoutingView) {
            const view = await api.cliRoutingView().catch(() => null);
            if (view?.ok) {
                setRoutingPolicy(view.value.policy);
                setRuntimeStats(view.value.runtime);
            }
        }
    }, [api]);
    const refresh = useCallback(async (force = false) => {
        if (scan.current)
            return;
        scan.current = true;
        if (force)
            setChecking(true);
        try {
            const result = await (force ? api.refreshCliStatus() : api.cliStatus());
            if (!result.ok)
                throw new Error();
            setRows(result.value);
            await syncDetails();
            setFailed(false);
        }
        catch {
            setFailed(true);
        }
        finally {
            scan.current = false;
            setChecking(false);
        }
    }, [api, syncDetails]);
    useEffect(() => {
        void refresh();
    }, [refresh]);
    const loginRunning = rows?.some(row => row.loginRunning);
    useEffect(() => {
        if (!loginRunning)
            return;
        const timer = setInterval(() => void refresh(), 4000);
        return () => clearInterval(timer);
    }, [loginRunning, refresh]);
    async function login(provider) {
        setStarting(provider);
        setLoginNote(undefined);
        try {
            const result = await api.cliLogin(provider);
            if (!result.ok)
                throw new Error();
            const text = {
                started: '请在 CLI 打开的终端或浏览器中完成授权。',
                'already-running': '此 CLI 已有登录窗口，请在该窗口继续。',
                'terminal-required': '请在本机终端运行 ' + commands[provider] + '，完成后重新检测。',
                missing: '没有找到可执行文件，请检查安装后重新检测。',
            }[result.value];
            setLoginNote({ provider, text });
        }
        catch {
            setLoginNote({ provider, text: '无法打开登录窗口。可在本机终端运行 ' + commands[provider] + '。' });
        }
        finally {
            setStarting(undefined);
            void refresh();
        }
    }
    async function toggleEnable(provider, enabled) {
        if (!api.configureCli)
            return;
        setUpdating(provider);
        try {
            const res = await api.configureCli({ provider, enabled });
            if (!res.ok)
                throw new Error(res.error.message);
            setDetails(Object.fromEntries(res.value.map(item => [item.provider, item])));
            await refresh();
        }
        catch (e) {
            setLoginNote({ provider, text: e instanceof Error ? e.message : '更新桌面启用状态失败。' });
        }
        finally {
            setUpdating(undefined);
        }
    }
    async function changeApproval(provider, dispatchApproval) {
        if (!api.configureCli)
            return;
        setUpdating(provider);
        try {
            const res = await api.configureCli({ provider, dispatchApproval });
            if (!res.ok)
                throw new Error(res.error.message);
            setDetails(Object.fromEntries(res.value.map(item => [item.provider, item])));
        }
        catch (e) {
            setLoginNote({ provider, text: e instanceof Error ? e.message : '更新审批策略失败。' });
        }
        finally {
            setUpdating(undefined);
        }
    }
    async function saveAdvanced(provider, form) {
        if (!api.configureCli)
            return;
        setUpdating(provider);
        try {
            const executable = String(form.get('executable') ?? '').trim();
            const timeoutRaw = Number(form.get('timeoutSeconds') ?? 0);
            const res = await api.configureCli({
                provider,
                executable,
                ...(Number.isInteger(timeoutRaw) && timeoutRaw >= 1 && timeoutRaw <= 1800 ? { timeoutSeconds: timeoutRaw } : {}),
            });
            if (!res.ok)
                throw new Error(res.error.message);
            setDetails(Object.fromEntries(res.value.map(item => [item.provider, item])));
            await refresh();
        }
        catch (e) {
            setLoginNote({ provider, text: e instanceof Error ? e.message : '保存高级设置失败。' });
        }
        finally {
            setUpdating(undefined);
        }
    }
    async function enableAll() {
        if (!api.enableInstalledClis)
            return;
        setUpdating('all');
        try {
            const res = await api.enableInstalledClis();
            if (!res.ok)
                throw new Error(res.error.message);
            setDetails(Object.fromEntries(res.value.map(item => [item.provider, item])));
            await refresh();
        }
        catch {
            setFailed(true);
        }
        finally {
            setUpdating(undefined);
        }
    }
    async function saveRouting(form) {
        if (!api.setCliRoutingPolicy)
            return;
        setSavingRouting(true);
        setRoutingNote(undefined);
        try {
            const maxConcRaw = Number(form.get('maxConcurrentPerCli') ?? 2);
            const maxConcurrentPerCli = Number.isInteger(maxConcRaw) && maxConcRaw >= 1 && maxConcRaw <= 16 ? maxConcRaw : 2;
            const fallbackRaw = String(form.get('fallbackOrder') ?? '')
                .split(/[\s,，>-]+/)
                .map(s => s.trim().toLowerCase())
                .filter((s) => allProviders.includes(s));
            const taskRoutes = {};
            for (const cat of taskCategories) {
                const picked = String(form.get(`route_${cat.id}`) ?? '');
                if (allProviders.includes(picked)) {
                    taskRoutes[cat.id] = picked;
                }
            }
            const res = await api.setCliRoutingPolicy({
                maxConcurrentPerCli,
                ...(fallbackRaw.length ? { fallbackOrder: fallbackRaw } : {}),
                taskRoutes,
            });
            if (!res.ok)
                throw new Error(res.error.message);
            setRoutingPolicy(res.value.policy);
            setRuntimeStats(res.value.runtime);
            setRoutingNote('已保存自动路由与并发策略');
        }
        catch (e) {
            setRoutingNote(e instanceof Error ? e.message : '保存路由策略失败');
        }
        finally {
            setSavingRouting(false);
        }
    }
    const canEnableAll = Boolean(api.enableInstalledClis && rows?.some(row => row.installed && !row.dispatchConfigured));
    return _jsxs("section", { className: "st-cli", "aria-labelledby": "st-cli-title", "aria-busy": checking, children: [_jsxs("div", { className: "st-cli-head", children: [_jsx("h3", { id: "st-cli-title", children: "\u672C\u673A CLI" }), _jsxs("div", { className: "st-actions", children: [runtimeStats && _jsxs("span", { className: "st-cli-runtime", id: "st-cli-runtime-summary", children: ["\u5E38\u9A7B\u8FDE\u63A5\u6C60\uFF1A", runtimeStats.poolSize, " \u00B7 \u76EE\u5F55\u5199\u9501\uFF1A", runtimeStats.cwdLocks.length] }), canEnableAll && _jsx("button", { type: "button", className: "st-primary", disabled: !!updating || checking, onClick: () => void enableAll(), children: updating === 'all' ? '启用中…' : '一键启用已安装 CLI' }), _jsx("button", { type: "button", onClick: () => void refresh(true), disabled: checking, children: checking ? '检测中…' : '重新检测' })] })] }), failed && _jsx("p", { role: "alert", children: "\u672C\u673A\u68C0\u6D4B\u5931\u8D25\uFF0C\u8BF7\u91CD\u65B0\u68C0\u6D4B\u3002" }), rows && _jsx("ul", { className: "st-cli-list", "aria-live": "polite", children: rows.map(row => {
                    const detail = details[row.provider];
                    const rateLimited = Boolean(row.rateLimitedUntil && row.rateLimitedUntil > Date.now());
                    const label = !row.installed ? '未安装' : row.loginRunning ? '等待授权' :
                        rateLimited ? '限流冷却中' :
                            row.auth === 'signed-in' ? row.authUnverified ? '上次检测已登录' : '已登录' :
                                row.auth === 'signed-out' ? '未登录' : '登录状态待确认';
                    const dispatchNote = detail?.lockedByPatch ? '配置文件已启用' : row.dispatchConfigured ? '已在桌面启用' : '尚未启用桌面调用';
                    const methodNote = row.auth === 'signed-in' && detail?.authMethod ? `登录方式：${detail.authMethod}` : undefined;
                    const limitNote = rateLimited && row.rateLimitReason ? `暂不可用：${row.rateLimitReason}` : undefined;
                    const activeCount = runtimeStats?.activeByProvider[row.provider] ?? 0;
                    const concNote = row.dispatchConfigured && routingPolicy ? `并发：${activeCount}/${routingPolicy.maxConcurrentPerCli}` : undefined;
                    return _jsxs("li", { children: [_jsxs("div", { className: "st-cli-row", children: [_jsxs("div", { children: [_jsx("strong", { children: names[row.provider] }), row.installed && _jsx("small", { children: [row.version, dispatchNote, methodNote, concNote, limitNote].filter(Boolean).join(' · ') })] }), _jsx("span", { className: "st-cli-state", "data-ready": row.auth === 'signed-in' && !rateLimited, children: label }), row.installed && api.configureCli && !detail?.lockedByPatch && _jsxs("label", { className: "st-cli-toggle", children: [_jsx("input", { type: "checkbox", "aria-label": names[row.provider] + ' 在桌面启用', checked: detail ? detail.enabled : row.dispatchConfigured, disabled: !!updating, onChange: e => void toggleEnable(row.provider, e.target.checked) }), "\u5728\u684C\u9762\u542F\u7528"] }), row.installed && api.configureCli && detail?.enabled && !detail.lockedByPatch && _jsxs("select", { "aria-label": names[row.provider] + ' 派发审批', value: detail.dispatchApproval, disabled: !!updating, onChange: e => void changeApproval(row.provider, e.target.value), children: [_jsx("option", { value: "ask", children: "\u9010\u6B21\u8BE2\u95EE\u5BA1\u6279" }), _jsx("option", { value: "direct", children: "\u76F4\u63A5\u6D3E\u53D1" })] }), row.installed && row.auth === 'signed-out' && _jsx("button", { type: "button", "aria-label": names[row.provider] + ' 授权登录', disabled: !!starting || row.loginRunning, onClick: () => void login(row.provider), children: starting === row.provider ? '正在打开…' : '授权登录' })] }), (row.launchFailed || loginNote?.provider === row.provider) &&
                                _jsx("p", { className: "st-cli-note", children: row.launchFailed && row.auth !== 'signed-in' ? '登录窗口已退出。可以重新授权或重新检测。' : loginNote?.text }), api.configureCli && !detail?.lockedByPatch && _jsxs("details", { className: "st-cli-advanced", children: [_jsx("summary", { children: "\u9AD8\u7EA7\u8BBE\u7F6E" }), _jsxs("form", { onSubmit: e => { e.preventDefault(); void saveAdvanced(row.provider, new FormData(e.currentTarget)); }, children: [_jsxs("label", { children: ["\u53EF\u6267\u884C\u8DEF\u5F84\u8986\u76D6\uFF08\u53EF\u9009\uFF09", _jsx("input", { name: "executable", placeholder: "\u7559\u7A7A\u4F7F\u7528\u81EA\u52A8\u63A2\u6D4B\u8DEF\u5F84" })] }), _jsxs("label", { children: ["\u5355\u56DE\u5408\u8D85\u65F6\uFF08\u79D2\uFF09", _jsx("input", { name: "timeoutSeconds", type: "number", min: 1, max: 1800, defaultValue: detail?.timeoutSeconds ?? 600 })] }), _jsx("button", { type: "submit", disabled: !!updating, children: "\u4FDD\u5B58" })] })] })] }, row.provider);
                }) }), routingPolicy && api.setCliRoutingPolicy && _jsxs("section", { className: "st-cli-routing", "aria-labelledby": "st-cli-routing-title", children: [_jsx("div", { className: "st-cli-head", children: _jsx("h4", { id: "st-cli-routing-title", children: "\u81EA\u52A8\u8DEF\u7531\u3001\u9650\u6D41\u964D\u7EA7\u4E0E\u5E76\u53D1\u4E0A\u9650" }) }), _jsxs("form", { id: "st-cli-routing-panel", "aria-labelledby": "st-cli-routing-title", onSubmit: e => { e.preventDefault(); void saveRouting(new FormData(e.currentTarget)); }, children: [_jsxs("fieldset", { children: [_jsx("legend", { children: "\u4EFB\u52A1\u7C7B\u578B\u9ED8\u8BA4\u8DEF\u7531\u5668\u4E0E\u5E76\u53D1\u9650\u5236" }), _jsxs("div", { className: "st-cli-routing-grid", children: [taskCategories.map(cat => _jsxs("div", { className: "st-cli-field", children: [_jsx("label", { htmlFor: `st-cli-route-${cat.id}`, children: cat.label }), _jsx("select", { id: `st-cli-route-${cat.id}`, name: `route_${cat.id}`, defaultValue: routingPolicy.taskRoutes[cat.id], children: allProviders.map(p => _jsx("option", { value: p, children: names[p] }, p)) })] }, cat.id)), _jsxs("div", { className: "st-cli-field", children: [_jsx("label", { htmlFor: "st-cli-max-concurrent", children: "\u5355 CLI \u5E76\u53D1\u4E0A\u9650 (1-16)" }), _jsx("input", { id: "st-cli-max-concurrent", name: "maxConcurrentPerCli", type: "number", min: 1, max: 16, defaultValue: routingPolicy.maxConcurrentPerCli })] }), _jsxs("div", { className: "st-cli-field", children: [_jsx("label", { htmlFor: "st-cli-fallback-order", children: "\u9650\u6D41\u964D\u7EA7\u987A\u5E8F\uFF08\u9017\u53F7\u5206\u9694\uFF09" }), _jsx("input", { id: "st-cli-fallback-order", name: "fallbackOrder", defaultValue: routingPolicy.fallbackOrder.join(', ') })] })] })] }), _jsxs("div", { className: "st-actions", children: [_jsx("button", { type: "submit", id: "st-cli-save-routing", className: "st-primary", disabled: savingRouting, children: savingRouting ? '保存中…' : '保存路由策略' }), routingNote && _jsx("span", { role: "status", "aria-live": "polite", className: "st-cli-note", children: routingNote })] })] }, JSON.stringify(routingPolicy))] })] });
}
