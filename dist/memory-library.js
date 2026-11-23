import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React, { useEffect, useId, useState } from 'react';
import { memoryMaxLength } from './session-memory-contract.js';
const styles = `
.sessivra-memory-library{height:100%;min-height:0;overflow:auto;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);font-size:13px}
.sessivra-memory-library .memory-library-body{max-width:920px;margin:auto;padding:24px clamp(12px,4vw,40px) 40px;box-sizing:border-box}
.sessivra-memory-library header,.sessivra-memory-library .memory-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.sessivra-memory-library h1{margin:0;font-size:21px;font-weight:600}
.sessivra-memory-library .memory-filters{margin:18px 0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));gap:10px}
.sessivra-memory-library .memory-field,.sessivra-memory-library form{display:grid;gap:5px;min-width:0}
.sessivra-memory-library form{gap:10px}
.sessivra-memory-library fieldset{margin:0;padding:8px 10px;min-inline-size:0;border:1px solid var(--dsw-alias-border-l2,#888);border-radius:6px}
.sessivra-memory-library .memory-scope-choices{display:flex;flex-wrap:wrap;gap:5px 16px}
.sessivra-memory-library .memory-scope-choices label{display:flex;align-items:center;gap:5px}
.sessivra-memory-library button,.sessivra-memory-library input,.sessivra-memory-library select,.sessivra-memory-library textarea{font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2,#888);border-radius:6px;padding:7px;max-width:100%;min-width:0;box-sizing:border-box}
.sessivra-memory-library button{cursor:pointer}
.sessivra-memory-library button:disabled{cursor:default;opacity:.6}
.sessivra-memory-library button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.sessivra-memory-library :focus-visible{outline:2px solid var(--dsw-focus-ring-color,#3578db);outline-offset:2px}
.sessivra-memory-library textarea{resize:vertical;min-height:88px}
.sessivra-memory-library ul{list-style:none;padding:0;margin:0;display:grid;gap:10px}
.sessivra-memory-library li,.sessivra-memory-library .memory-create{padding:14px;border:1px solid var(--dsw-alias-border-l2,#888);border-radius:8px}
.sessivra-memory-library .memory-actions{justify-content:flex-start}
.sessivra-memory-library .memory-text{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55;margin:8px 0 12px}
.sessivra-memory-library .memory-meta{display:flex;gap:5px 14px;flex-wrap:wrap;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.sessivra-memory-library [role=status]{min-height:1.2em}
`;
const sourceLabel = { legacy: '旧版会话记忆', reply: '回复下新增', library: '记忆库新增' };
function failure(error) {
    const text = String(error);
    if (text.includes('MEMORY_VERSION_CONFLICT'))
        return '已有更新，草稿仍在。可先复制草稿，再取消、刷新并重新打开。';
    if (text.includes('MEMORY_ACTIVE_LIMIT'))
        return '此范围已有 12 条启用记忆。请先停用一条。';
    if (text.includes('MEMORY_SCOPE_UNAVAILABLE'))
        return '适用范围已不可用。请刷新后选择有效的项目或会话。';
    return error instanceof Error ? error.message : '操作失败，请重试。';
}
function targets(row, choices) {
    return choices.filter(choice => choice.id === (row.scope?.kind === 'session' ? row.scope.sessionId : undefined) ||
        (row.shareProject ? choice.projectId === row.shareProject.id : choice.id === row.sessionId));
}
export function MemoryLibrary({ api, sessions, open, jump }) {
    const id = useId();
    const [rows, setRows] = useState([]);
    const [choices, setChoices] = useState([]);
    const [query, setQuery] = useState('');
    const [project, setProject] = useState('');
    const [source, setSource] = useState('');
    const [editing, setEditing] = useState();
    const [creating, setCreating] = useState(false);
    const [confirm, setConfirm] = useState();
    const [selected, setSelected] = useState('');
    const [scopeKind, setScopeKind] = useState('session');
    const [draft, setDraft] = useState('');
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');
    const [loaded, setLoaded] = useState(false);
    const textarea = React.useRef(null);
    const confirmation = React.useRef(null);
    const addButton = React.useRef(null);
    const focusBack = React.useRef();
    useEffect(() => {
        if (creating || editing)
            textarea.current?.focus();
        else if (confirm)
            confirmation.current?.focus();
        else if (focusBack.current !== undefined) {
            const control = document.getElementById(focusBack.current) ?? addButton.current;
            control?.focus();
            focusBack.current = undefined;
        }
    }, [creating, editing, confirm]);
    const refresh = React.useCallback(async () => {
        const result = await api.listSessionMemories();
        if (!result.ok)
            throw new Error(result.error.message);
        setRows(result.value);
        setLoaded(true);
    }, [api]);
    useEffect(() => { void refresh().catch(error => setError(failure(error))); }, [refresh]);
    const projects = [...new Map(rows.flatMap(row => row.project ? [[row.project.id, row.project.label]] : [])).entries()];
    const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const visible = rows.filter(row => (!project || project === (row.project?.id ?? 'unassigned')) &&
        (!source || row.source === source) &&
        terms.every(term => [row.text, row.sessionTitle, row.scopeSessionTitle, row.project?.label, sourceLabel[row.source]].join(' ').toLocaleLowerCase().includes(term)));
    const perform = async (action) => {
        setBusy(true);
        setError('');
        setNotice('');
        try {
            setNotice(await action());
        }
        catch (error) {
            setError(failure(error));
        }
        finally {
            setBusy(false);
        }
    };
    const close = () => {
        if (creating || editing || confirm)
            focusBack.current = editing ? id + '-edit-' + editing.id : confirm ? id + '-delete-' + confirm.id : '';
        setCreating(false);
        setEditing(undefined);
        setConfirm(undefined);
    };
    const start = () => void perform(async () => {
        const available = await sessions();
        setChoices(available);
        setSelected(available[0]?.id ?? '');
        close();
        setDraft('');
        setCreating(true);
        return '';
    });
    const edit = (row) => void perform(async () => {
        const available = await sessions();
        const target = targets(row, available);
        setChoices(available);
        setSelected(row.scope?.kind === 'session' ? row.scope.sessionId :
            target.find(choice => choice.id === row.sessionId)?.id ?? target[0]?.id ?? (!row.shareProject ? row.sessionId : ''));
        setScopeKind(row.scope?.kind ?? 'session');
        close();
        setDraft(row.text);
        setEditing(row);
        return '';
    });
    const save = () => void perform(async () => {
        const workspaceId = editing?.shareProject?.id ?? (editing?.scope?.kind === 'project' ? editing.scope.workspaceId : undefined);
        const scope = !editing ? undefined : scopeKind === 'project'
            ? workspaceId ? { kind: 'project', workspaceId } : undefined
            : { kind: 'session', sessionId: selected };
        const result = await api.saveMemoryEntry(editing?.sessionId ?? selected, {
            text: draft, revision: editing?.revision ?? 0, ...(editing ? { id: editing.id, scope } : {}),
        });
        if (!result.ok)
            throw new Error(result.error.message);
        close();
        const updated = result.value;
        setRows(previous => previous.map(row => row.id === updated.id ? { ...row, ...updated } : row));
        try {
            await refresh();
        }
        catch (error) {
            setError(failure(error));
        }
        return `已保存 v${updated.revision}。`;
    });
    const change = (row, action) => void perform(async () => {
        const result = await api.changeMemoryState(row.sessionId, { id: row.id, revision: row.revision, action });
        if (!result.ok)
            throw new Error(result.error.message);
        close();
        const updated = result.value;
        setRows(previous => previous.flatMap(entry => entry.id !== row.id ? [entry] : updated ? [{ ...entry, ...updated }] : []));
        return action === 'delete' ? '记忆已删除，历史回复中的快照保留。'
            : action === 'disable' ? '已停用，后续回复将不再载入这条记忆。' : '已恢复启用。';
    });
    const targetChoices = editing ? targets(editing, choices) : choices;
    const editor = _jsxs("form", { "aria-label": editing ? '编辑记忆' : '新增记忆', onSubmit: event => { event.preventDefault(); save(); }, children: [editing && _jsxs("fieldset", { children: [_jsx("legend", { children: "\u9002\u7528\u8303\u56F4" }), _jsxs("div", { className: "memory-scope-choices", children: [_jsxs("label", { children: [_jsx("input", { type: "radio", name: id + '-scope', checked: scopeKind === 'session', onChange: () => setScopeKind('session') }), "\u4EC5\u6307\u5B9A\u4F1A\u8BDD"] }), _jsxs("label", { children: [_jsx("input", { type: "radio", name: id + '-scope', checked: scopeKind === 'project', onChange: () => setScopeKind('project'), disabled: !editing.shareProject && scopeKind !== 'project' }), "\u6B64\u9879\u76EE", editing.shareProject ? ` · ${editing.shareProject.label}` : ''] })] })] }), (creating || scopeKind === 'session') && _jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-session', children: "\u4F1A\u8BDD" }), _jsxs("select", { id: id + '-session', required: true, value: selected, onChange: event => setSelected(event.target.value), children: [selected && !targetChoices.some(choice => choice.id === selected) && _jsx("option", { value: selected, children: editing?.scopeSessionTitle ?? editing?.sessionTitle ?? selected }), !selected && _jsx("option", { value: "", children: "\u8BF7\u9009\u62E9\u4F1A\u8BDD" }), targetChoices.map(choice => _jsxs("option", { value: choice.id, children: [choice.label, choice.workspace ? ` · ${choice.workspace}` : ''] }, choice.id))] })] }), _jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-text', children: "\u8BB0\u5FC6\u6B63\u6587" }), _jsx("textarea", { ref: textarea, id: id + '-text', maxLength: memoryMaxLength, required: true, value: draft, onChange: event => setDraft(event.target.value) })] }), _jsxs("div", { className: "memory-actions", children: [_jsx("button", { type: "submit", disabled: busy || !draft.trim() || ((creating || scopeKind === 'session') && !selected), children: "\u4FDD\u5B58\u8BB0\u5FC6" }), _jsx("button", { type: "button", disabled: busy, onClick: close, children: "\u53D6\u6D88" })] })] });
    return _jsxs("section", { className: "sessivra-memory-library", "aria-label": "\u8BB0\u5FC6\u5E93", children: [_jsx("style", { children: styles }), _jsxs("div", { className: "memory-library-body", children: [_jsxs("header", { children: [_jsx("h1", { children: "\u8BB0\u5FC6\u5E93" }), _jsxs("div", { className: "memory-actions", children: [_jsx("button", { type: "button", disabled: busy, onClick: () => void perform(async () => { await refresh(); return '已刷新。'; }), children: "\u5237\u65B0" }), _jsx("button", { ref: addButton, type: "button", disabled: busy, onClick: start, children: "\u65B0\u589E\u8BB0\u5FC6" })] })] }), _jsxs("div", { className: "memory-filters", role: "search", "aria-label": "\u7B5B\u9009\u8BB0\u5FC6", children: [_jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-query', children: "\u5173\u952E\u8BCD" }), _jsx("input", { id: id + '-query', type: "search", value: query, onChange: event => setQuery(event.target.value) })] }), _jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-project', children: "\u9879\u76EE" }), _jsxs("select", { id: id + '-project', value: project, onChange: event => setProject(event.target.value), children: [_jsx("option", { value: "", children: "\u5168\u90E8\u9879\u76EE" }), projects.map(([key, label]) => _jsx("option", { value: key, children: label }, key)), rows.some(row => !row.project) && _jsx("option", { value: "unassigned", children: "\u672A\u5F52\u5C5E\u9879\u76EE" })] })] }), _jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-source', children: "\u6765\u6E90" }), _jsxs("select", { id: id + '-source', value: source, onChange: event => setSource(event.target.value), children: [_jsx("option", { value: "", children: "\u5168\u90E8\u6765\u6E90" }), Object.entries(sourceLabel).map(([key, label]) => _jsx("option", { value: key, children: label }, key))] })] })] }), _jsx("p", { role: "status", children: notice || (loaded ? `${visible.length} 条记忆` : error ? '' : '正在读取记忆…') }), error && _jsx("p", { role: "alert", children: error }), creating && _jsx("div", { className: "memory-create", children: editor }), !visible.length && loaded && !creating && _jsx("p", { children: rows.length ? '没有符合筛选条件的记忆。' : '还没有记忆。可在这里新增，也可从回复下新增。' }), _jsx("ul", { children: visible.map(row => _jsxs("li", { children: [_jsxs("div", { className: "memory-meta", children: [_jsx("span", { children: row.scope?.kind === 'project' ? `此项目 · ${row.project?.label}` : `仅此会话 · ${row.scopeSessionTitle ?? row.sessionTitle}` }), row.scope?.kind !== 'project' && _jsx("span", { children: row.project?.label ?? '未归属项目' }), _jsx("span", { children: sourceLabel[row.source] }), _jsxs("span", { children: [row.enabled ? '已启用' : '已停用', " \u00B7 v", row.revision] }), _jsxs("span", { children: ["\u6700\u8FD1\u8F7D\u5165 ", row.lastUsedAt ? new Date(row.lastUsedAt).toLocaleString() : '无记录'] })] }), _jsx("p", { className: "memory-text", children: row.text }), editing?.id === row.id ? editor : confirm?.id === row.id
                                    ? _jsxs("div", { children: [_jsx("p", { children: "\u5220\u9664\u540E\uFF0C\u540E\u7EED\u56DE\u590D\u5C06\u505C\u6B62\u8F7D\u5165\u8FD9\u6761\u8BB0\u5FC6\u3002\u5386\u53F2\u5FEB\u7167\u4ECD\u53EF\u67E5\u770B\u3002" }), _jsxs("div", { className: "memory-actions", children: [_jsx("button", { ref: confirmation, type: "button", disabled: busy, onClick: () => change(confirm, 'delete'), children: "\u786E\u8BA4\u5220\u9664" }), _jsx("button", { type: "button", disabled: busy, onClick: close, children: "\u53D6\u6D88" })] })] })
                                    : _jsxs("div", { className: "memory-actions", children: [_jsx("button", { id: id + '-edit-' + row.id, type: "button", disabled: busy, onClick: () => edit(row), children: "\u7F16\u8F91" }), _jsx("button", { type: "button", disabled: busy, onClick: () => change(row, row.enabled ? 'disable' : 'restore'), children: row.enabled ? '停用' : '恢复' }), _jsx("button", { id: id + '-delete-' + row.id, type: "button", disabled: busy, onClick: () => { close(); setConfirm(row); }, children: "\u5220\u9664" }), _jsx("button", { type: "button", disabled: busy, onClick: () => row.origin ? jump({ sessionId: row.sessionId, ...row.origin }) : open(row.sessionId), children: row.origin ? '查看来源回复' : '打开来源会话' })] })] }, row.id)) })] })] });
}
