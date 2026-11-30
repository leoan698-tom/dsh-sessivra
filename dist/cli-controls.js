import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { cliChatNames } from './cli-mention.js';
export function createCliSlashSource(load) {
    return {
        name: 'sessivra-cli-commands',
        trigger: '/',
        order: -30,
        showGroupTitle: true,
        async candidates(session, { query, quoted, signal }) {
            if (quoted || signal.aborted || !session?.sessionId)
                return [];
            const info = await load(session.sessionId).catch(() => null);
            if (!info?.activeProvider || signal.aborted)
                return [];
            const search = query.trim().toLowerCase();
            const label = cliChatNames[info.activeProvider];
            return info.commands
                .filter(cmd => cmd.name.toLowerCase().includes(search) || (cmd.description ?? '').toLowerCase().includes(search))
                .map(cmd => ({
                name: '/' + cmd.name + (cmd.hint ? ' ' + cmd.hint : ''),
                value: '/' + cmd.name + (cmd.hint ? ' ' : ''),
                section: `${label} 指令`,
                description: cmd.description,
            }));
        },
        onPick({ candidate }) {
            return { text: candidate.value, continue: candidate.value.endsWith(' ') };
        },
    };
}
export function CliSessionControls({ sessionId, api, }) {
    const [info, setInfo] = useState(null);
    const [saving, setSaving] = useState(false);
    const refresh = useCallback(async () => {
        if (!sessionId || typeof api.cliSessionConfig !== 'function')
            return;
        const res = await api.cliSessionConfig(sessionId).catch(() => null);
        if (res?.ok)
            setInfo(res.value);
    }, [api, sessionId]);
    useEffect(() => {
        void refresh();
        if (typeof window === 'undefined' || typeof window.setInterval !== 'function')
            return;
        const timer = window.setInterval(() => { void refresh(); }, 3000);
        return () => { window.clearInterval(timer); };
    }, [refresh]);
    if (!info?.activeProvider)
        return null;
    const providerName = cliChatNames[info.activeProvider];
    const modes = info.capabilities?.modes ?? [];
    const models = info.capabilities?.models ?? [];
    async function update(patch) {
        setSaving(true);
        try {
            const res = await api.setCliSessionConfig(sessionId, patch);
            if (res.ok)
                setInfo(res.value);
        }
        finally {
            setSaving(false);
        }
    }
    return (_jsxs("span", { className: "sessivra-cli-controls", style: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, marginInlineEnd: 6 }, onPointerDown: e => e.stopPropagation(), onClick: e => e.stopPropagation(), children: [_jsx("span", { style: { opacity: 0.75, fontWeight: 500 }, children: providerName }), modes.length > 0 && (_jsx("select", { "aria-label": `${providerName} 执行模式`, title: "\u5207\u6362 CLI \u6267\u884C\u6A21\u5F0F", value: info.settings.mode ?? 'default', disabled: saving, style: { fontSize: 12, padding: '1px 4px', borderRadius: 6, background: 'transparent', color: 'inherit' }, onChange: e => void update({ mode: e.target.value }), children: modes.map(m => (_jsx("option", { value: m.id, children: m.name }, m.id))) })), models.length > 0 && (_jsxs("select", { "aria-label": `${providerName} 子模型`, title: "\u5207\u6362 CLI \u5B50\u6A21\u578B", value: info.settings.subModel ?? '', disabled: saving, style: { fontSize: 12, padding: '1px 4px', borderRadius: 6, background: 'transparent', color: 'inherit', maxWidth: 140 }, onChange: e => void update({ subModel: e.target.value || null }), children: [_jsx("option", { value: "", children: "\u9ED8\u8BA4\u5B50\u6A21\u578B" }), models.map(m => (_jsx("option", { value: m.id, children: m.name }, m.id)))] }))] }));
}
