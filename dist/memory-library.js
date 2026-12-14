import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React, { useEffect, useId, useState } from 'react';
import { MEMORY_ACTIVE_LIMIT, memoryKindLabels, memoryMaxLength, } from './session-memory-contract.js';
import { deriveMemoryTitle, normalizeScopePath, validateMemoryContent } from './memory-guard.js';
import { dshTokensCss } from './task-panel-styles.js';
// Include standalone libraries, which have no extension hub ancestor to supply the tokens.
const styles = `
${dshTokensCss.replace(':where(', ':where(.sessivra-memory-library, ')}
.sessivra-memory-library { height:100%; min-height:0; overflow:auto; color:var(--text); background:var(--layer-1); font-size:13px; line-height:1.5 }
.sessivra-memory-library * { box-sizing:border-box }
.sessivra-memory-library .memory-library-body { max-width:920px; margin:auto; padding:24px clamp(12px,4vw,40px) 40px }
.sessivra-memory-library h1 { margin:0; font-size:18px; font-weight:600 }
.sessivra-memory-library h2 { margin:16px 0 10px; font-size:14px; font-weight:600 }
.sessivra-memory-library :is(button,summary,input,select,textarea) { min-width:0; max-width:100%; font:inherit; color:inherit }
.sessivra-memory-library :is(button,summary) {
  display:inline-flex; align-items:center; justify-content:center; gap:6px; padding:0 10px; min-height:32px;
  border:0; border-radius:var(--radius-sm); background-color:transparent; cursor:pointer; white-space:nowrap;
}
.sessivra-memory-library :is(button:enabled:hover,summary:hover,details[open] summary) { background-color:var(--hover); color:var(--text) }
.sessivra-memory-library button.st-primary { background-color:var(--fill); color:var(--on-fill); padding-inline:14px; font-weight:500 }
.sessivra-memory-library button.st-primary:enabled:hover { background-color:var(--fill-hover); color:var(--on-fill) }
.sessivra-memory-library button:disabled { cursor:default; opacity:.55 }
.sessivra-memory-library :focus-visible { outline:2px solid var(--focus); outline-offset:2px }
.sessivra-memory-library :is(input:not([type=radio]),select,textarea) {
  width:100%; padding:5px 10px; min-height:32px; border:0.5px solid var(--stroke);
  border-radius:var(--radius-sm); background-color:var(--layer-1);
}
.sessivra-memory-library select {
  appearance:none; padding-inline-end:28px; text-overflow:ellipsis;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='M2 4l4 4 4-4' fill='none' stroke='%23888' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat:no-repeat; background-position:right 10px center;
}
.sessivra-memory-library :is(.memory-toolbar,.memory-actions,.memory-meta,.memory-card-foot,.memory-row-actions,.memory-stale-banner,.memory-paths,.memory-scope-choices) {
  display:flex; align-items:center; flex-wrap:wrap; gap:8px;
}
.sessivra-memory-library .memory-toolbar { margin-bottom:16px; gap:10px }
.sessivra-memory-library .memory-toolbar .memory-actions { margin-inline-start:auto; gap:4px }
.sessivra-memory-library .memory-refresh { width:32px; padding:0; color:var(--secondary) }
.sessivra-memory-library .memory-filters { display:flex; position:relative; align-items:center; flex:1 1 310px; min-width:0; gap:6px }
.sessivra-memory-library .memory-search-box { position:relative; flex:1; min-width:0 }
.sessivra-memory-library .memory-search-box label { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap }
.sessivra-memory-library .memory-search-box svg { position:absolute; left:10px; top:50%; transform:translateY(-50%); pointer-events:none; color:var(--muted) }
.sessivra-memory-library .memory-search-box input[type=search] { padding-inline-start:32px }
.sessivra-memory-library .memory-filter-pop summary { list-style:none; color:var(--secondary) }
.sessivra-memory-library summary::-webkit-details-marker { display:none }
.sessivra-memory-library .memory-filter-panel {
  position:absolute; z-index:2; top:calc(100% + 6px); right:0; width:min(340px,100%); padding:14px;
  display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px;
  background-color:var(--paper); border:0.5px solid var(--stroke); border-radius:var(--radius-lg);
  box-shadow:0 6px 22px rgb(0 0 0 / 12%);
}
.sessivra-memory-library .memory-filter-panel button { grid-column:1/-1; justify-self:end; min-height:26px }
.sessivra-memory-library :is(.memory-count,.memory-hint,.memory-meta,.memory-field label,legend) { margin:0; font-size:12px; color:var(--secondary) }
.sessivra-memory-library .memory-count { overflow-wrap:anywhere; max-width:min(100%,24em) }
.sessivra-memory-library :is(.memory-field,form) { display:grid; gap:5px; min-width:0 }
.sessivra-memory-library form { gap:12px }
.sessivra-memory-library li form { margin-top:8px; padding-top:12px; border-top:0.5px solid var(--divider) }
.sessivra-memory-library fieldset { margin:0; padding:6px 10px 10px; min-inline-size:0; border:0.5px solid var(--divider); border-radius:var(--radius-sm) }
.sessivra-memory-library .memory-scope-choices { gap:5px 16px }
.sessivra-memory-library .memory-scope-choices label { display:flex; align-items:center; gap:5px }
.sessivra-memory-library textarea { resize:vertical; min-height:88px }
.sessivra-memory-library [role=alert] { color:var(--danger); font-size:12px; margin:0 0 8px }
.sessivra-memory-library ul { list-style:none; padding:0; margin:0; display:grid; gap:10px }
.sessivra-memory-library :is(.memory-card,.memory-create,.memory-proposal-item) {
  display:grid; grid-template-columns:minmax(0,1fr); gap:7px; min-width:0; padding:14px 16px; overflow-wrap:anywhere;
  background-color:var(--card-fill); border:0.5px solid var(--divider); border-radius:var(--radius-lg);
}
.sessivra-memory-library :is(.memory-create,.memory-proposal-item) { gap:10px; margin-bottom:10px; border-color:var(--stroke) }
.sessivra-memory-library .memory-text { margin:0; white-space:pre-wrap; font-size:13.5px; line-height:1.55; color:var(--text) }
.sessivra-memory-library .memory-title { margin:0; font-size:14px; font-weight:600 }
.sessivra-memory-library .memory-card[data-disabled] :is(.memory-title,.memory-text) { color:var(--secondary) }
.sessivra-memory-library :is(.memory-badge,.memory-paths code) { padding:1px 6px; border-radius:5px; background-color:var(--module-bg); color:var(--secondary); font-size:12px }
.sessivra-memory-library summary .memory-badge { border-radius:999px; background-color:var(--fill); color:var(--on-fill); font-size:11px }
.sessivra-memory-library .memory-stale-banner { padding:6px 10px; border-radius:var(--radius-sm); background-color:color-mix(in srgb,var(--warning) 9%,transparent); font-size:12px }
.sessivra-memory-library .memory-badge[data-tone=warn] { padding:0; background-color:transparent; color:var(--warning); font-weight:600 }
.sessivra-memory-library .memory-fresh-btn { margin-inline-start:auto; min-height:28px; border:0.5px solid var(--stroke); background-color:var(--layer-1) }
.sessivra-memory-library .memory-card-foot { justify-content:space-between; gap:2px 10px }
.sessivra-memory-library .memory-meta { flex:1 1 120px; min-width:0 }
.sessivra-memory-library .memory-row-actions { margin-inline-start:auto; gap:2px; color:var(--secondary); font-size:12px }
.sessivra-memory-library .memory-row-actions button { min-height:28px; padding-inline:7px }
.sessivra-memory-library .memory-row-actions button:last-child:hover { color:var(--danger) }
@media (hover: hover) {
  .sessivra-memory-library .memory-card:not(:hover):not(:focus-within) .memory-row-actions { opacity:0; pointer-events:none }
}
@media (any-pointer: coarse) {
  .sessivra-memory-library .memory-card:not(:hover):not(:focus-within) .memory-row-actions { opacity:1; pointer-events:auto }
  .sessivra-memory-library .memory-row-actions button { min-height:44px; min-width:44px }
}
`;
const sourceLabel = {
    legacy: '旧版会话记忆',
    reply: '回复下新增',
    library: '记忆库新增',
    proposal: '提案确认',
};
const kindChoices = ['fact', 'preference', 'decision', 'gotcha'];
function failure(error) {
    const text = String(error);
    if (text.includes('MEMORY_VERSION_CONFLICT'))
        return '已有更新，草稿仍在。可先复制草稿，再取消、刷新并重新打开。';
    if (text.includes('MEMORY_ACTIVE_LIMIT'))
        return `此范围已有 ${MEMORY_ACTIVE_LIMIT} 条启用记忆。请先停用一条。`;
    if (text.includes('MEMORY_SCOPE_UNAVAILABLE'))
        return '适用范围已不可用。请刷新后选择有效的项目或会话。';
    if (text.includes('MEMORY_SECRET_REJECTED'))
        return '检测到疑似密钥、私钥或凭据，已拒绝保存以防泄露。请改用终端保险箱或脱敏描述。';
    if (text.includes('MEMORY_INJECTION_SUSPECTED'))
        return '检测到疑似提示词注入或权限覆盖语句，已拒绝保存。';
    if (text.includes('MEMORY_INVALID_SCOPE_PATH'))
        return '关联路径必须为工作区相对路径，不能包含 .. 或盘符，且最多 16 个。';
    if (text.includes('MEMORY_PROPOSAL_NOT_FOUND'))
        return '该记忆提案已处理或不存在，请刷新查看最新状态。';
    if (text.includes('MEMORY_PROPOSAL_RATE_LIMITED'))
        return '本轮提案数量已达上限。';
    return error instanceof Error ? error.message : '操作失败，请重试。';
}
function targets(row, choices) {
    return choices.filter(choice => choice.id === (row.scope?.kind === 'session' ? row.scope.sessionId : undefined) ||
        (row.shareProject ? choice.projectId === row.shareProject.id : choice.id === row.sessionId));
}
function parsePathsInput(raw) {
    const parts = raw.split(/[,\n]/u).map(item => item.trim()).filter(Boolean);
    const out = [];
    const seen = new Set();
    for (const part of parts) {
        const normalized = normalizeScopePath(part);
        if (!normalized || seen.has(normalized))
            continue;
        seen.add(normalized);
        out.push(normalized);
        if (out.length > 16)
            throw new Error('MEMORY_INVALID_SCOPE_PATH');
    }
    return out;
}
export function MemoryLibrary({ api, sessions, open, jump }) {
    const id = useId();
    const [rows, setRows] = useState([]);
    const [proposals, setProposals] = useState([]);
    const [proposalScopes, setProposalScopes] = useState({});
    const [editingProposal, setEditingProposal] = useState();
    const [choices, setChoices] = useState([]);
    const [query, setQuery] = useState('');
    const [project, setProject] = useState('');
    const [source, setSource] = useState('');
    const [kindFilter, setKindFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [editing, setEditing] = useState();
    const [creating, setCreating] = useState(false);
    const [confirm, setConfirm] = useState();
    const [selected, setSelected] = useState('');
    const [scopeKind, setScopeKind] = useState('session');
    const [draft, setDraft] = useState('');
    const [titleDraft, setTitleDraft] = useState('');
    const [kindDraft, setKindDraft] = useState('fact');
    const [pathsDraft, setPathsDraft] = useState('');
    const [pathsError, setPathsError] = useState('');
    const [textError, setTextError] = useState('');
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');
    const [loaded, setLoaded] = useState(false);
    const textarea = React.useRef(null);
    const pathsInput = React.useRef(null);
    const errorAlert = React.useRef(null);
    const confirmation = React.useRef(null);
    const addButton = React.useRef(null);
    const focusBack = React.useRef();
    const filterPop = React.useRef(null);
    const filterCount = [project, kindFilter, statusFilter, source].filter(Boolean).length;
    useEffect(() => {
        const pop = filterPop.current;
        if (!pop)
            return;
        const doc = pop.ownerDocument;
        const onPointerDown = (event) => {
            if (pop.open && !event.composedPath().includes(pop))
                pop.open = false;
        };
        const onKeyDown = (event) => {
            if (!pop.open || event.key !== 'Escape' || event.defaultPrevented)
                return;
            event.preventDefault();
            pop.open = false;
            pop.querySelector('summary')?.focus();
        };
        doc.addEventListener('pointerdown', onPointerDown, true);
        doc.addEventListener('keydown', onKeyDown);
        return () => {
            doc.removeEventListener('pointerdown', onPointerDown, true);
            doc.removeEventListener('keydown', onKeyDown);
        };
    }, []);
    useEffect(() => {
        if (creating || editing || editingProposal)
            textarea.current?.focus();
        else if (confirm)
            confirmation.current?.focus();
        else if (focusBack.current !== undefined) {
            const control = document.getElementById(focusBack.current) ?? addButton.current;
            control?.focus();
            focusBack.current = undefined;
        }
    }, [creating, editing, editingProposal, confirm]);
    const refresh = React.useCallback(async () => {
        const [entriesResult, proposalsResult] = await Promise.all([
            api.listSessionMemories(),
            api.listMemoryProposals ? api.listMemoryProposals() : Promise.resolve({ ok: true, value: [] }),
        ]);
        if (!entriesResult.ok)
            throw new Error(entriesResult.error.message);
        if (!proposalsResult.ok)
            throw new Error(proposalsResult.error.message);
        setRows(entriesResult.value);
        setProposals(proposalsResult.value);
        setLoaded(true);
    }, [api]);
    useEffect(() => { void refresh().catch(err => setError(failure(err))); }, [refresh]);
    const projects = [...new Map(rows.flatMap(row => row.project ? [[row.project.id, row.project.label]] : [])).entries()];
    const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const visible = rows.filter(row => (!project || project === (row.project?.id ?? 'unassigned'))
        && (!source || row.source === source)
        && (!kindFilter || (row.kind ?? '') === kindFilter)
        && (!statusFilter
            || (statusFilter === 'enabled' && row.enabled && !row.stale)
            || (statusFilter === 'stale' && Boolean(row.stale))
            || (statusFilter === 'disabled' && !row.enabled))
        && terms.every(term => [
            row.text,
            row.title ?? '',
            ...(row.scopePaths ?? []),
            row.sessionTitle,
            row.scopeSessionTitle,
            row.project?.label,
            sourceLabel[row.source],
            row.kind ? memoryKindLabels[row.kind] : '',
        ].join(' ').toLocaleLowerCase().includes(term)));
    const perform = async (action) => {
        setBusy(true);
        setError('');
        setNotice('');
        try {
            setNotice(await action());
        }
        catch (err) {
            setError(failure(err));
            queueMicrotask(() => errorAlert.current?.focus());
        }
        finally {
            setBusy(false);
        }
    };
    const close = () => {
        if (creating || editing || editingProposal || confirm) {
            focusBack.current = editing ? id + '-edit-' + editing.id
                : editingProposal ? id + '-prop-edit-' + editingProposal.id
                    : confirm ? id + '-delete-' + confirm.id : '';
        }
        setCreating(false);
        setEditing(undefined);
        setEditingProposal(undefined);
        setConfirm(undefined);
        setPathsError('');
        setTextError('');
    };
    const start = () => void perform(async () => {
        const available = await sessions();
        setChoices(available);
        setSelected(available[0]?.id ?? '');
        close();
        setDraft('');
        setTitleDraft('');
        setKindDraft('fact');
        setPathsDraft('');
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
        setTitleDraft(row.title ?? '');
        setKindDraft(row.kind ?? 'fact');
        setPathsDraft((row.scopePaths ?? []).join(', '));
        setEditing(row);
        return '';
    });
    const startEditProposal = (proposal) => {
        close();
        setDraft(proposal.text);
        setTitleDraft(proposal.title);
        setKindDraft(proposal.kind);
        setPathsDraft((proposal.scopePaths ?? []).join(', '));
        setEditingProposal(proposal);
    };
    const validatePathsOnBlur = () => {
        if (!pathsDraft.trim()) {
            setPathsError('');
            return;
        }
        try {
            parsePathsInput(pathsDraft);
            setPathsError('');
        }
        catch (err) {
            setPathsError(failure(err));
        }
    };
    const validateDraftFields = () => {
        let parsedPaths = [];
        if (pathsDraft.trim()) {
            try {
                parsedPaths = parsePathsInput(pathsDraft);
                setPathsError('');
            }
            catch (err) {
                setPathsError(failure(err));
                pathsInput.current?.focus();
                return null;
            }
        }
        else {
            setPathsError('');
        }
        try {
            const validated = validateMemoryContent({
                text: draft,
                title: titleDraft.trim() || undefined,
                scopePaths: parsedPaths,
            });
            setTextError('');
            return validated;
        }
        catch (err) {
            const message = failure(err);
            setTextError(message);
            textarea.current?.focus();
            return null;
        }
    };
    const save = () => void perform(async () => {
        const validated = validateDraftFields();
        if (!validated)
            return '';
        if (editingProposal) {
            if (!api.decideMemoryProposal)
                throw new Error('当前客户端不支持确认提案。');
            const scopeChoice = proposalScopes[editingProposal.id] ?? editingProposal.suggestedScope;
            const scope = scopeChoice === 'project' && editingProposal.shareProject
                ? { kind: 'project', workspaceId: editingProposal.shareProject.id }
                : { kind: 'session', sessionId: editingProposal.sessionId };
            const decision = {
                proposalId: editingProposal.id,
                action: 'accept',
                scope,
                kind: kindDraft,
                title: validated.title ?? deriveMemoryTitle({ text: validated.text }, 120),
                text: validated.text,
                scopePaths: validated.scopePaths ?? [],
            };
            const result = await api.decideMemoryProposal(decision);
            if (!result.ok)
                throw new Error(result.error.message);
            close();
            await refresh();
            return result.value.entry ? `已确认保存提案 v${result.value.entry.revision}。` : '已处理提案。';
        }
        const workspaceId = editing?.shareProject?.id ?? (editing?.scope?.kind === 'project' ? editing.scope.workspaceId : undefined);
        const scope = !editing ? undefined : scopeKind === 'project'
            ? workspaceId ? { kind: 'project', workspaceId } : undefined
            : { kind: 'session', sessionId: selected };
        const result = await api.saveMemoryEntry(editing?.sessionId ?? selected, {
            text: validated.text,
            revision: editing?.revision ?? 0,
            kind: kindDraft,
            title: validated.title ?? '',
            scopePaths: validated.scopePaths ?? [],
            ...(editing ? { id: editing.id, ...(scope ? { scope } : {}), clearStale: Boolean(editing.stale) } : {}),
        });
        if (!result.ok)
            throw new Error(result.error.message);
        close();
        const updated = result.value;
        setRows(previous => previous.map(row => row.id === updated.id ? { ...row, ...updated } : row));
        try {
            await refresh();
        }
        catch (err) {
            setError(failure(err));
        }
        return `已保存 v${updated.revision}。`;
    });
    const decideProposal = (proposal, action) => void perform(async () => {
        if (!api.decideMemoryProposal)
            throw new Error('当前客户端不支持提案操作。');
        const scopeChoice = proposalScopes[proposal.id] ?? proposal.suggestedScope;
        const scope = action === 'accept'
            ? (scopeChoice === 'project' && proposal.shareProject
                ? { kind: 'project', workspaceId: proposal.shareProject.id }
                : { kind: 'session', sessionId: proposal.sessionId })
            : undefined;
        const result = await api.decideMemoryProposal({
            proposalId: proposal.id,
            action,
            ...(scope ? { scope } : {}),
        });
        if (!result.ok)
            throw new Error(result.error.message);
        setProposals(previous => previous.filter(item => item.id !== proposal.id));
        if (action === 'accept')
            await refresh();
        return action === 'accept' ? '已确认并写入记忆库。' : '已忽略该提案。';
    });
    const change = (row, action) => void perform(async () => {
        const result = await api.changeMemoryState(row.sessionId, { id: row.id, revision: row.revision, action });
        if (!result.ok)
            throw new Error(result.error.message);
        close();
        const updated = result.value;
        setRows(previous => previous.flatMap(entry => entry.id !== row.id ? [entry] : updated ? [{ ...entry, ...updated }] : []));
        return action === 'delete' ? '记忆已删除，历史回复中的快照保留。'
            : action === 'disable' ? '已停用，后续回复将不再载入这条记忆。'
                : action === 'mark_fresh' ? '已确认仍有效，已恢复参与自动载入。'
                    : '已恢复启用。';
    });
    const targetChoices = editing ? targets(editing, choices) : choices;
    const formHeading = editing ? '编辑记忆' : editingProposal ? '编辑并确认记忆提案' : '新增记忆';
    const editor = _jsxs("form", { "aria-label": formHeading, onSubmit: event => { event.preventDefault(); save(); }, children: [editing && _jsxs("fieldset", { children: [_jsx("legend", { children: "\u9002\u7528\u8303\u56F4" }), _jsxs("div", { className: "memory-scope-choices", children: [_jsxs("label", { children: [_jsx("input", { type: "radio", name: id + '-scope', checked: scopeKind === 'session', onChange: () => setScopeKind('session') }), "\u4EC5\u6307\u5B9A\u4F1A\u8BDD"] }), _jsxs("label", { children: [_jsx("input", { type: "radio", name: id + '-scope', checked: scopeKind === 'project', onChange: () => setScopeKind('project'), disabled: !editing.shareProject && scopeKind !== 'project' }), "\u6B64\u9879\u76EE", editing.shareProject ? ` · ${editing.shareProject.label}` : ''] })] })] }), (creating || (!editingProposal && scopeKind === 'session')) && _jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-session', children: "\u4F1A\u8BDD" }), _jsxs("select", { id: id + '-session', name: "sessionId", required: true, value: selected, onChange: event => setSelected(event.target.value), children: [selected && !targetChoices.some(choice => choice.id === selected) && _jsx("option", { value: selected, children: editing?.scopeSessionTitle ?? editing?.sessionTitle ?? selected }), !selected && _jsx("option", { value: "", children: "\u8BF7\u9009\u62E9\u4F1A\u8BDD" }), targetChoices.map(choice => _jsxs("option", { value: choice.id, children: [choice.label, choice.workspace ? ` · ${choice.workspace}` : ''] }, choice.id))] })] }), _jsxs("fieldset", { children: [_jsx("legend", { children: "\u8BB0\u5FC6\u5206\u7C7B" }), _jsx("div", { className: "memory-scope-choices", children: kindChoices.map(kind => (_jsxs("label", { children: [_jsx("input", { type: "radio", name: id + '-kind', checked: kindDraft === kind, onChange: () => setKindDraft(kind) }), memoryKindLabels[kind]] }, kind))) })] }), _jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-title', children: "\u77ED\u6807\u9898" }), _jsx("input", { id: id + '-title', name: "title", type: "text", maxLength: 120, value: titleDraft, "aria-describedby": id + '-title-help', onChange: event => setTitleDraft(event.target.value) }), _jsx("span", { id: id + '-title-help', className: "memory-hint", children: "\u53EF\u9009\uFF0C\u7528\u4E8E\u8D85\u8FC7 280 \u5B57\u6216\u9650\u5B9A\u8DEF\u5F84\u65F6\u5728\u76EE\u5F55\u7D22\u5F15\u4E2D\u5C55\u793A\u3002" })] }), _jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-paths', children: "\u5173\u8054\u8DEF\u5F84" }), _jsx("input", { ref: pathsInput, id: id + '-paths', name: "scopePaths", type: "text", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, value: pathsDraft, "aria-invalid": Boolean(pathsError) || undefined, "aria-describedby": pathsError ? `${id}-paths-help ${id}-paths-error` : `${id}-paths-help`, onChange: event => { setPathsDraft(event.target.value); if (pathsError)
                            setPathsError(''); }, onBlur: validatePathsOnBlur }), _jsx("span", { id: id + '-paths-help', className: "memory-hint", children: "\u53EF\u9009\u3002\u586B\u5199\u5DE5\u4F5C\u533A\u76F8\u5BF9\u8DEF\u5F84\u524D\u7F00\u5E76\u7528\u9017\u53F7\u5206\u9694\uFF08\u4F8B\u5982 src/cli-, docs/adr\uFF09\u3002" }), pathsError && _jsx("p", { id: id + '-paths-error', className: "memory-error", role: "alert", children: pathsError })] }), _jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-text', children: "\u8BB0\u5FC6\u6B63\u6587" }), _jsx("textarea", { ref: textarea, id: id + '-text', name: "text", maxLength: memoryMaxLength, required: true, value: draft, "aria-invalid": Boolean(textError) || undefined, "aria-describedby": textError ? `${id}-text-error` : undefined, onChange: event => { setDraft(event.target.value); if (textError)
                            setTextError(''); } }), textError && _jsx("p", { id: id + '-text-error', className: "memory-error", role: "alert", children: textError })] }), _jsxs("div", { className: "memory-actions", children: [_jsx("button", { type: "submit", className: "st-primary", disabled: busy || !draft.trim() || ((creating || (!editingProposal && scopeKind === 'session')) && !selected), children: editingProposal ? '确认保存' : '保存记忆' }), _jsx("button", { type: "button", disabled: busy, onClick: close, children: "\u53D6\u6D88" })] })] });
    return _jsxs("section", { className: "sessivra-memory-library", "aria-label": "\u8BB0\u5FC6\u5E93", children: [_jsx("style", { children: styles }), _jsxs("div", { className: "memory-library-body", children: [_jsxs("header", { className: "memory-toolbar", children: [_jsx("h1", { children: "\u8BB0\u5FC6\u5E93" }), _jsxs("search", { className: "memory-filters", "aria-label": "\u7B5B\u9009\u8BB0\u5FC6", children: [_jsxs("div", { className: "memory-search-box", children: [_jsxs("svg", { "aria-hidden": "true", width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", children: [_jsx("circle", { cx: "10.5", cy: "10.5", r: "6.5" }), _jsx("path", { d: "m16 16 5 5" })] }), _jsx("label", { htmlFor: id + '-query', children: "\u5173\u952E\u8BCD" }), _jsx("input", { id: id + '-query', type: "search", placeholder: "\u641C\u7D22\u8BB0\u5FC6\u2026", value: query, onChange: event => setQuery(event.target.value) })] }), _jsxs("details", { className: "memory-filter-pop", ref: filterPop, children: [_jsxs("summary", { children: [_jsxs("svg", { "aria-hidden": "true", width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", children: [_jsx("path", { d: "M3 7h4m6 0h8M3 17h8m6 0h4" }), _jsx("circle", { cx: "10", cy: "7", r: "3" }), _jsx("circle", { cx: "14", cy: "17", r: "3" })] }), "\u7B5B\u9009", filterCount > 0 && _jsx("span", { className: "memory-badge", children: filterCount })] }), _jsxs("div", { className: "memory-filter-panel", children: [_jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-project', children: "\u9879\u76EE" }), _jsxs("select", { id: id + '-project', value: project, onChange: event => setProject(event.target.value), children: [_jsx("option", { value: "", children: "\u5168\u90E8\u9879\u76EE" }), projects.map(([key, label]) => _jsx("option", { value: key, children: label }, key)), rows.some(row => !row.project) && _jsx("option", { value: "unassigned", children: "\u672A\u5F52\u5C5E\u9879\u76EE" })] })] }), _jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-kind', children: "\u5206\u7C7B" }), _jsxs("select", { id: id + '-kind', value: kindFilter, onChange: event => setKindFilter(event.target.value), children: [_jsx("option", { value: "", children: "\u5168\u90E8\u5206\u7C7B" }), kindChoices.map(kind => _jsx("option", { value: kind, children: memoryKindLabels[kind] }, kind))] })] }), _jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-status', children: "\u72B6\u6001" }), _jsxs("select", { id: id + '-status', value: statusFilter, onChange: event => setStatusFilter(event.target.value), children: [_jsx("option", { value: "", children: "\u5168\u90E8\u72B6\u6001" }), _jsx("option", { value: "enabled", children: "\u5DF2\u542F\u7528" }), _jsx("option", { value: "stale", children: "\u5F85\u590D\u6838" }), _jsx("option", { value: "disabled", children: "\u5DF2\u505C\u7528" })] })] }), _jsxs("div", { className: "memory-field", children: [_jsx("label", { htmlFor: id + '-source', children: "\u6765\u6E90" }), _jsxs("select", { id: id + '-source', value: source, onChange: event => setSource(event.target.value), children: [_jsx("option", { value: "", children: "\u5168\u90E8\u6765\u6E90" }), Object.entries(sourceLabel).map(([key, label]) => _jsx("option", { value: key, children: label }, key))] })] }), filterCount > 0 && _jsx("button", { type: "button", onClick: () => {
                                                            setProject('');
                                                            setKindFilter('');
                                                            setStatusFilter('');
                                                            setSource('');
                                                            filterPop.current?.querySelector('summary')?.focus();
                                                        }, children: "\u91CD\u7F6E" })] })] })] }), _jsx("p", { className: "memory-count", role: "status", children: notice || (loaded ? `${visible.length} 条${proposals.length ? ` · ${proposals.length} 待确认` : ''}` : error ? '' : '读取中…') }), _jsxs("div", { className: "memory-actions", children: [_jsx("button", { className: "memory-refresh", type: "button", "aria-label": "\u5237\u65B0", title: "\u5237\u65B0", disabled: busy, onClick: () => void perform(async () => { await refresh(); return '已刷新。'; }), children: _jsx("svg", { "aria-hidden": "true", width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M20 10a8 8 0 1 0-1 7M20 4v6h-6" }) }) }), _jsx("button", { ref: addButton, className: "st-primary", type: "button", disabled: busy, onClick: start, children: "\u65B0\u589E\u8BB0\u5FC6" })] })] }), error && _jsx("p", { ref: errorAlert, tabIndex: -1, role: "alert", children: error }), proposals.length > 0 && _jsxs("section", { "aria-label": "\u5F85\u786E\u8BA4\u8BB0\u5FC6\u63D0\u6848", children: [_jsxs("h2", { children: ["\u5F85\u786E\u8BA4\u8BB0\u5FC6\u63D0\u6848\uFF08", proposals.length, "\uFF09"] }), _jsx("ul", { children: proposals.map(proposal => {
                                    const scopeChoice = proposalScopes[proposal.id] ?? proposal.suggestedScope;
                                    return _jsxs("li", { className: "memory-proposal-item", children: [_jsxs("div", { className: "memory-meta", children: [_jsx("span", { className: "memory-badge", children: "[\u5F85\u786E\u8BA4\u63D0\u6848]" }), _jsx("span", { className: "memory-badge", children: memoryKindLabels[proposal.kind] }), _jsx("span", { children: proposal.sessionTitle }), proposal.project && _jsx("span", { children: proposal.project.label }), _jsx("span", { children: proposal.proposedBy === 'task-decision' ? '来自受管任务裁决' : '来自会话提案' })] }), _jsx("p", { className: "memory-title", children: proposal.title }), proposal.scopePaths?.length ? _jsx("div", { className: "memory-paths", children: proposal.scopePaths.map(p => _jsx("code", { children: p }, p)) }) : null, _jsx("p", { className: "memory-text", children: proposal.text }), proposal.rationale && _jsxs("p", { className: "memory-hint", children: ["\u7406\u7531\uFF1A", proposal.rationale] }), editingProposal?.id === proposal.id ? editor : _jsxs(_Fragment, { children: [_jsxs("fieldset", { children: [_jsx("legend", { children: "\u4FDD\u5B58\u8303\u56F4" }), _jsxs("div", { className: "memory-scope-choices", children: [_jsxs("label", { children: [_jsx("input", { type: "radio", name: `${id}-prop-scope-${proposal.id}`, checked: scopeChoice === 'session', onChange: () => setProposalScopes(prev => ({ ...prev, [proposal.id]: 'session' })) }), "\u4EC5\u6B64\u4F1A\u8BDD"] }), proposal.shareProject && _jsxs("label", { children: [_jsx("input", { type: "radio", name: `${id}-prop-scope-${proposal.id}`, checked: scopeChoice === 'project', onChange: () => setProposalScopes(prev => ({ ...prev, [proposal.id]: 'project' })) }), "\u6B64\u9879\u76EE\u5171\u4EAB \u00B7 ", proposal.shareProject.label] })] })] }), _jsxs("div", { className: "memory-actions", children: [_jsx("button", { type: "button", className: "st-primary", disabled: busy, "aria-label": `确认保存：${proposal.title}`, onClick: () => decideProposal(proposal, 'accept'), children: "\u786E\u8BA4\u4FDD\u5B58" }), _jsx("button", { id: id + '-prop-edit-' + proposal.id, type: "button", disabled: busy, "aria-label": `编辑后保存：${proposal.title}`, onClick: () => startEditProposal(proposal), children: "\u7F16\u8F91\u540E\u4FDD\u5B58" }), _jsx("button", { type: "button", disabled: busy, "aria-label": `忽略：${proposal.title}`, onClick: () => decideProposal(proposal, 'dismiss'), children: "\u5FFD\u7565" })] })] })] }, proposal.id);
                                }) })] }), creating && _jsx("div", { className: "memory-create", children: editor }), !visible.length && loaded && !creating && _jsx("p", { children: rows.length ? '没有符合筛选条件的记忆。' : '还没有记忆。可在这里新增，也可从回复下新增。' }), _jsx("ul", { children: visible.map(row => {
                            const rowLabel = deriveMemoryTitle(row, 40);
                            const sessionTitle = row.scopeSessionTitle ?? row.sessionTitle;
                            const projectLabel = row.project?.label;
                            return _jsxs("li", { className: "memory-card", "data-disabled": !row.enabled || undefined, children: [row.title && row.title.trim() !== row.text.trim() && _jsx("p", { className: "memory-title", children: row.title }), _jsx("p", { className: "memory-text", children: row.text }), row.scopePaths?.length ? _jsx("div", { className: "memory-paths", children: row.scopePaths.map(p => _jsx("code", { children: p }, p)) }) : null, row.stale && _jsxs("div", { className: "memory-stale-banner", children: [_jsx("span", { className: "memory-badge", "data-tone": "warn", children: "[\u5F85\u590D\u6838]" }), _jsx("span", { children: row.stale.reason }), _jsx("button", { type: "button", className: "memory-fresh-btn", disabled: busy, "aria-label": `确认仍有效：${rowLabel}`, onClick: () => change(row, 'mark_fresh'), children: "\u786E\u8BA4\u4ECD\u6709\u6548" })] }), editing?.id === row.id ? editor : confirm?.id === row.id
                                        ? _jsxs("div", { children: [_jsx("p", { children: "\u5220\u9664\u540E\uFF0C\u540E\u7EED\u56DE\u590D\u5C06\u505C\u6B62\u8F7D\u5165\u8FD9\u6761\u8BB0\u5FC6\u3002\u5386\u53F2\u5FEB\u7167\u4ECD\u53EF\u67E5\u770B\u3002" }), _jsxs("div", { className: "memory-actions", children: [_jsx("button", { ref: confirmation, type: "button", disabled: busy, "aria-label": `确认删除：${rowLabel}`, onClick: () => change(confirm, 'delete'), children: "\u786E\u8BA4\u5220\u9664" }), _jsx("button", { type: "button", disabled: busy, onClick: close, children: "\u53D6\u6D88" })] })] })
                                        : _jsxs("div", { className: "memory-card-foot", children: [_jsxs("div", { className: "memory-meta", children: [_jsx("span", { children: row.scope?.kind === 'project' ? `${projectLabel ?? '当前项目'} · 项目共享` : sessionTitle }), row.scope?.kind !== 'project' && projectLabel && projectLabel !== sessionTitle && projectLabel !== '未归属项目' && _jsx("span", { children: projectLabel }), !row.enabled && _jsx("span", { className: "memory-badge", children: "\u5DF2\u505C\u7528" })] }), _jsxs("div", { className: "memory-row-actions", children: [_jsx("button", { id: id + '-edit-' + row.id, type: "button", disabled: busy, "aria-label": `编辑：${rowLabel}`, onClick: () => edit(row), children: "\u7F16\u8F91" }), _jsx("button", { type: "button", disabled: busy, "aria-label": `${row.enabled ? '停用' : '恢复'}：${rowLabel}`, onClick: () => change(row, row.enabled ? 'disable' : 'restore'), children: row.enabled ? '停用' : '恢复' }), _jsx("button", { type: "button", disabled: busy, "aria-label": `${row.origin ? '查看来源回复' : '打开来源会话'}：${rowLabel}`, onClick: () => row.origin ? jump({ sessionId: row.sessionId, ...row.origin }) : open(row.sessionId), children: row.origin ? '来源' : '会话' }), _jsx("button", { id: id + '-delete-' + row.id, type: "button", disabled: busy, "aria-label": `删除：${rowLabel}`, onClick: () => { close(); setConfirm(row); }, children: "\u5220\u9664" })] })] })] }, row.id);
                        }) })] })] });
}
