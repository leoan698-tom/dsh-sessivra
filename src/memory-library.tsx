import React, { useEffect, useId, useState } from 'react';
import {
  MEMORY_ACTIVE_LIMIT,
  memoryKindLabels,
  memoryMaxLength,
  type MemoryKind,
  type MemoryLibraryEntry,
  type MemoryProposalDecision,
  type MemoryProposalView,
  type MemoryScope,
  type MemoryStateChange,
  type SessionMemoryApi,
} from './session-memory-contract.js';
import { deriveMemoryTitle, normalizeScopePath, validateMemoryContent } from './memory-guard.js';
import type { MessageOrigin } from './message-history.js';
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

const sourceLabel: Record<MemoryLibraryEntry['source'], string> = {
  legacy: '旧版会话记忆',
  reply: '回复下新增',
  library: '记忆库新增',
  proposal: '提案确认',
};
const kindChoices: readonly MemoryKind[] = ['fact', 'preference', 'decision', 'gotcha'];
type SessionChoice = { id: string; label: string; workspace?: string | null; projectId?: string };

function failure(error: unknown) {
  const text = String(error);
  if (text.includes('MEMORY_VERSION_CONFLICT')) return '已有更新，草稿仍在。可先复制草稿，再取消、刷新并重新打开。';
  if (text.includes('MEMORY_ACTIVE_LIMIT')) return `此范围已有 ${MEMORY_ACTIVE_LIMIT} 条启用记忆。请先停用一条。`;
  if (text.includes('MEMORY_SCOPE_UNAVAILABLE')) return '适用范围已不可用。请刷新后选择有效的项目或会话。';
  if (text.includes('MEMORY_SECRET_REJECTED')) return '检测到疑似密钥、私钥或凭据，已拒绝保存以防泄露。请改用终端保险箱或脱敏描述。';
  if (text.includes('MEMORY_INJECTION_SUSPECTED')) return '检测到疑似提示词注入或权限覆盖语句，已拒绝保存。';
  if (text.includes('MEMORY_INVALID_SCOPE_PATH')) return '关联路径必须为工作区相对路径，不能包含 .. 或盘符，且最多 16 个。';
  if (text.includes('MEMORY_PROPOSAL_NOT_FOUND')) return '该记忆提案已处理或不存在，请刷新查看最新状态。';
  if (text.includes('MEMORY_PROPOSAL_RATE_LIMITED')) return '本轮提案数量已达上限。';
  return error instanceof Error ? error.message : '操作失败，请重试。';
}

function targets(row: MemoryLibraryEntry, choices: SessionChoice[]) {
  return choices.filter(choice => choice.id === (row.scope?.kind === 'session' ? row.scope.sessionId : undefined) ||
    (row.shareProject ? choice.projectId === row.shareProject.id : choice.id === row.sessionId));
}

function parsePathsInput(raw: string): string[] {
  const parts = raw.split(/[,\n]/u).map(item => item.trim()).filter(Boolean);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const normalized = normalizeScopePath(part);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
    if (out.length > 16) throw new Error('MEMORY_INVALID_SCOPE_PATH');
  }
  return out;
}

export function MemoryLibrary({ api, sessions, open, jump }: {
  api: SessionMemoryApi;
  sessions(): Promise<SessionChoice[]>;
  open(sessionId: string): void;
  jump(origin: MessageOrigin): void;
}) {
  const id = useId();
  const [rows, setRows] = useState<MemoryLibraryEntry[]>([]);
  const [proposals, setProposals] = useState<MemoryProposalView[]>([]);
  const [proposalScopes, setProposalScopes] = useState<Record<string, 'session' | 'project'>>({});
  const [editingProposal, setEditingProposal] = useState<MemoryProposalView>();
  const [choices, setChoices] = useState<SessionChoice[]>([]);
  const [query, setQuery] = useState('');
  const [project, setProject] = useState('');
  const [source, setSource] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [editing, setEditing] = useState<MemoryLibraryEntry>();
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<MemoryLibraryEntry>();
  const [selected, setSelected] = useState('');
  const [scopeKind, setScopeKind] = useState<MemoryScope['kind']>('session');
  const [draft, setDraft] = useState('');
  const [titleDraft, setTitleDraft] = useState('');
  const [kindDraft, setKindDraft] = useState<MemoryKind>('fact');
  const [pathsDraft, setPathsDraft] = useState('');
  const [pathsError, setPathsError] = useState('');
  const [textError, setTextError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const textarea = React.useRef<HTMLTextAreaElement>(null);
  const pathsInput = React.useRef<HTMLInputElement>(null);
  const errorAlert = React.useRef<HTMLParagraphElement>(null);
  const confirmation = React.useRef<HTMLButtonElement>(null);
  const addButton = React.useRef<HTMLButtonElement>(null);
  const focusBack = React.useRef<string>();
  const filterPop = React.useRef<HTMLDetailsElement>(null);
  const filterCount = [project, kindFilter, statusFilter, source].filter(Boolean).length;

  useEffect(() => {
    const pop = filterPop.current;
    if (!pop) return;
    const doc = pop.ownerDocument;
    const onPointerDown = (event: PointerEvent) => {
      if (pop.open && !event.composedPath().includes(pop)) pop.open = false;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!pop.open || event.key !== 'Escape' || event.defaultPrevented) return;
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
    if (creating || editing || editingProposal) textarea.current?.focus();
    else if (confirm) confirmation.current?.focus();
    else if (focusBack.current !== undefined) {
      const control = document.getElementById(focusBack.current) ?? addButton.current;
      control?.focus();
      focusBack.current = undefined;
    }
  }, [creating, editing, editingProposal, confirm]);

  const refresh = React.useCallback(async () => {
    const [entriesResult, proposalsResult] = await Promise.all([
      api.listSessionMemories(),
      api.listMemoryProposals ? api.listMemoryProposals() : Promise.resolve({ ok: true as const, value: [] as MemoryProposalView[] }),
    ]);
    if (!entriesResult.ok) throw new Error(entriesResult.error.message);
    if (!proposalsResult.ok) throw new Error(proposalsResult.error.message);
    setRows(entriesResult.value);
    setProposals(proposalsResult.value);
    setLoaded(true);
  }, [api]);

  useEffect(() => { void refresh().catch(err => setError(failure(err))); }, [refresh]);

  const projects = [...new Map(rows.flatMap(row => row.project ? [[row.project.id, row.project.label] as const] : [])).entries()];
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const visible = rows.filter(row =>
    (!project || project === (row.project?.id ?? 'unassigned'))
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
    ].join(' ').toLocaleLowerCase().includes(term)),
  );

  const perform = async (action: () => Promise<string>) => {
    setBusy(true); setError(''); setNotice('');
    try { setNotice(await action()); }
    catch (err) {
      setError(failure(err));
      queueMicrotask(() => errorAlert.current?.focus());
    }
    finally { setBusy(false); }
  };

  const close = () => {
    if (creating || editing || editingProposal || confirm) {
      focusBack.current = editing ? id + '-edit-' + editing.id
        : editingProposal ? id + '-prop-edit-' + editingProposal.id
        : confirm ? id + '-delete-' + confirm.id : '';
    }
    setCreating(false); setEditing(undefined); setEditingProposal(undefined); setConfirm(undefined);
    setPathsError(''); setTextError('');
  };

  const start = () => void perform(async () => {
    const available = await sessions();
    setChoices(available); setSelected(available[0]?.id ?? '');
    close(); setDraft(''); setTitleDraft(''); setKindDraft('fact'); setPathsDraft(''); setCreating(true);
    return '';
  });

  const edit = (row: MemoryLibraryEntry) => void perform(async () => {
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

  const startEditProposal = (proposal: MemoryProposalView) => {
    close();
    setDraft(proposal.text);
    setTitleDraft(proposal.title);
    setKindDraft(proposal.kind);
    setPathsDraft((proposal.scopePaths ?? []).join(', '));
    setEditingProposal(proposal);
  };

  const validatePathsOnBlur = () => {
    if (!pathsDraft.trim()) { setPathsError(''); return; }
    try {
      parsePathsInput(pathsDraft);
      setPathsError('');
    } catch (err) {
      setPathsError(failure(err));
    }
  };

  const validateDraftFields = (): { text: string; title?: string; scopePaths?: string[] } | null => {
    let parsedPaths: string[] = [];
    if (pathsDraft.trim()) {
      try {
        parsedPaths = parsePathsInput(pathsDraft);
        setPathsError('');
      } catch (err) {
        setPathsError(failure(err));
        pathsInput.current?.focus();
        return null;
      }
    } else {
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
    } catch (err) {
      const message = failure(err);
      setTextError(message);
      textarea.current?.focus();
      return null;
    }
  };

  const save = () => void perform(async () => {
    const validated = validateDraftFields();
    if (!validated) return '';
    if (editingProposal) {
      if (!api.decideMemoryProposal) throw new Error('当前客户端不支持确认提案。');
      const scopeChoice = proposalScopes[editingProposal.id] ?? editingProposal.suggestedScope;
      const scope: MemoryScope = scopeChoice === 'project' && editingProposal.shareProject
        ? { kind: 'project', workspaceId: editingProposal.shareProject.id }
        : { kind: 'session', sessionId: editingProposal.sessionId };
      const decision: MemoryProposalDecision = {
        proposalId: editingProposal.id,
        action: 'accept',
        scope,
        kind: kindDraft,
        title: validated.title ?? deriveMemoryTitle({ text: validated.text }, 120),
        text: validated.text,
        scopePaths: validated.scopePaths ?? [],
      };
      const result = await api.decideMemoryProposal(decision);
      if (!result.ok) throw new Error(result.error.message);
      close();
      await refresh();
      return result.value.entry ? `已确认保存提案 v${result.value.entry.revision}。` : '已处理提案。';
    }

    const workspaceId = editing?.shareProject?.id ?? (editing?.scope?.kind === 'project' ? editing.scope.workspaceId : undefined);
    const scope: MemoryScope | undefined = !editing ? undefined : scopeKind === 'project'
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
    if (!result.ok) throw new Error(result.error.message);
    close();
    const updated = result.value;
    setRows(previous => previous.map(row => row.id === updated.id ? { ...row, ...updated } : row));
    try { await refresh(); } catch (err) { setError(failure(err)); }
    return `已保存 v${updated.revision}。`;
  });

  const decideProposal = (proposal: MemoryProposalView, action: 'accept' | 'dismiss') => void perform(async () => {
    if (!api.decideMemoryProposal) throw new Error('当前客户端不支持提案操作。');
    const scopeChoice = proposalScopes[proposal.id] ?? proposal.suggestedScope;
    const scope: MemoryScope | undefined = action === 'accept'
      ? (scopeChoice === 'project' && proposal.shareProject
        ? { kind: 'project', workspaceId: proposal.shareProject.id }
        : { kind: 'session', sessionId: proposal.sessionId })
      : undefined;
    const result = await api.decideMemoryProposal({
      proposalId: proposal.id,
      action,
      ...(scope ? { scope } : {}),
    });
    if (!result.ok) throw new Error(result.error.message);
    setProposals(previous => previous.filter(item => item.id !== proposal.id));
    if (action === 'accept') await refresh();
    return action === 'accept' ? '已确认并写入记忆库。' : '已忽略该提案。';
  });

  const change = (row: MemoryLibraryEntry, action: MemoryStateChange['action']) => void perform(async () => {
    const result = await api.changeMemoryState(row.sessionId, { id: row.id, revision: row.revision, action });
    if (!result.ok) throw new Error(result.error.message);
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
  const editor = <form aria-label={formHeading} onSubmit={event => { event.preventDefault(); save(); }}>
    {editing && <fieldset><legend>适用范围</legend><div className="memory-scope-choices">
      <label><input type="radio" name={id + '-scope'} checked={scopeKind === 'session'} onChange={() => setScopeKind('session')}/>仅指定会话</label>
      <label><input type="radio" name={id + '-scope'} checked={scopeKind === 'project'} onChange={() => setScopeKind('project')}
        disabled={!editing.shareProject && scopeKind !== 'project'}/>此项目{editing.shareProject ? ` · ${editing.shareProject.label}` : ''}</label>
    </div></fieldset>}
    {(creating || (!editingProposal && scopeKind === 'session')) && <div className="memory-field"><label htmlFor={id + '-session'}>会话</label>
      <select id={id + '-session'} name="sessionId" required value={selected} onChange={event => setSelected(event.target.value)}>
        {selected && !targetChoices.some(choice => choice.id === selected) && <option value={selected}>{editing?.scopeSessionTitle ?? editing?.sessionTitle ?? selected}</option>}
        {!selected && <option value="">请选择会话</option>}
        {targetChoices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}{choice.workspace ? ` · ${choice.workspace}` : ''}</option>)}
      </select></div>}
    <fieldset><legend>记忆分类</legend><div className="memory-scope-choices">
      {kindChoices.map(kind => (
        <label key={kind}>
          <input type="radio" name={id + '-kind'} checked={kindDraft === kind} onChange={() => setKindDraft(kind)}/>
          {memoryKindLabels[kind]}
        </label>
      ))}
    </div></fieldset>
    <div className="memory-field">
      <label htmlFor={id + '-title'}>短标题</label>
      <input id={id + '-title'} name="title" type="text" maxLength={120} value={titleDraft}
        aria-describedby={id + '-title-help'}
        onChange={event => setTitleDraft(event.target.value)}/>
      <span id={id + '-title-help'} className="memory-hint">可选，用于超过 280 字或限定路径时在目录索引中展示。</span>
    </div>
    <div className="memory-field">
      <label htmlFor={id + '-paths'}>关联路径</label>
      <input ref={pathsInput} id={id + '-paths'} name="scopePaths" type="text"
        autoCorrect="off" autoCapitalize="none" spellCheck={false}
        value={pathsDraft}
        aria-invalid={Boolean(pathsError) || undefined}
        aria-describedby={pathsError ? `${id}-paths-help ${id}-paths-error` : `${id}-paths-help`}
        onChange={event => { setPathsDraft(event.target.value); if (pathsError) setPathsError(''); }}
        onBlur={validatePathsOnBlur}/>
      <span id={id + '-paths-help'} className="memory-hint">可选。填写工作区相对路径前缀并用逗号分隔（例如 src/cli-, docs/adr）。</span>
      {pathsError && <p id={id + '-paths-error'} className="memory-error" role="alert">{pathsError}</p>}
    </div>
    <div className="memory-field">
      <label htmlFor={id + '-text'}>记忆正文</label>
      <textarea ref={textarea} id={id + '-text'} name="text" maxLength={memoryMaxLength} required value={draft}
        aria-invalid={Boolean(textError) || undefined}
        aria-describedby={textError ? `${id}-text-error` : undefined}
        onChange={event => { setDraft(event.target.value); if (textError) setTextError(''); }}/>
      {textError && <p id={id + '-text-error'} className="memory-error" role="alert">{textError}</p>}
    </div>
    <div className="memory-actions">
      <button type="submit" className="st-primary" disabled={busy || !draft.trim() || ((creating || (!editingProposal && scopeKind === 'session')) && !selected)}>
        {editingProposal ? '确认保存' : '保存记忆'}
      </button>
      <button type="button" disabled={busy} onClick={close}>取消</button>
    </div>
  </form>;

  return <section className="sessivra-memory-library" aria-label="记忆库"><style>{styles}</style>
    <div className="memory-library-body">
      <header className="memory-toolbar">
        <h1>记忆库</h1>
        <search className="memory-filters" aria-label="筛选记忆">
          <div className="memory-search-box">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>
            </svg>
            <label htmlFor={id + '-query'}>关键词</label>
            <input id={id + '-query'} type="search" placeholder="搜索记忆…" value={query} onChange={event => setQuery(event.target.value)}/>
          </div>
          <details className="memory-filter-pop" ref={filterPop}>
            <summary>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M3 7h4m6 0h8M3 17h8m6 0h4"/><circle cx="10" cy="7" r="3"/><circle cx="14" cy="17" r="3"/>
              </svg>
              筛选
              {filterCount > 0 && <span className="memory-badge">{filterCount}</span>}
            </summary>
            <div className="memory-filter-panel">
              <div className="memory-field"><label htmlFor={id + '-project'}>项目</label>
                <select id={id + '-project'} value={project} onChange={event => setProject(event.target.value)}>
                  <option value="">全部项目</option>{projects.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  {rows.some(row => !row.project) && <option value="unassigned">未归属项目</option>}
                </select></div>
              <div className="memory-field"><label htmlFor={id + '-kind'}>分类</label>
                <select id={id + '-kind'} value={kindFilter} onChange={event => setKindFilter(event.target.value)}>
                  <option value="">全部分类</option>
                  {kindChoices.map(kind => <option key={kind} value={kind}>{memoryKindLabels[kind]}</option>)}
                </select></div>
              <div className="memory-field"><label htmlFor={id + '-status'}>状态</label>
                <select id={id + '-status'} value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
                  <option value="">全部状态</option>
                  <option value="enabled">已启用</option>
                  <option value="stale">待复核</option>
                  <option value="disabled">已停用</option>
                </select></div>
              <div className="memory-field"><label htmlFor={id + '-source'}>来源</label>
                <select id={id + '-source'} value={source} onChange={event => setSource(event.target.value)}>
                  <option value="">全部来源</option>{Object.entries(sourceLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select></div>
              {filterCount > 0 && <button type="button" onClick={() => {
                setProject(''); setKindFilter(''); setStatusFilter(''); setSource('');
                filterPop.current?.querySelector('summary')?.focus();
              }}>重置</button>}
            </div>
          </details>
        </search>
        <p className="memory-count" role="status">{notice || (loaded ? `${visible.length} 条${proposals.length ? ` · ${proposals.length} 待确认` : ''}` : error ? '' : '读取中…')}</p>
        <div className="memory-actions">
          <button className="memory-refresh" type="button" aria-label="刷新" title="刷新" disabled={busy}
            onClick={() => void perform(async () => { await refresh(); return '已刷新。'; })}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6"/>
            </svg>
          </button>
          <button ref={addButton} className="st-primary" type="button" disabled={busy} onClick={start}>新增记忆</button>
        </div>
      </header>
      {error && <p ref={errorAlert} tabIndex={-1} role="alert">{error}</p>}

      {proposals.length > 0 && <section aria-label="待确认记忆提案">
        <h2>待确认记忆提案（{proposals.length}）</h2>
        <ul>{proposals.map(proposal => {
          const scopeChoice = proposalScopes[proposal.id] ?? proposal.suggestedScope;
          return <li key={proposal.id} className="memory-proposal-item">
            <div className="memory-meta">
              <span className="memory-badge">[待确认提案]</span>
              <span className="memory-badge">{memoryKindLabels[proposal.kind]}</span>
              <span>{proposal.sessionTitle}</span>
              {proposal.project && <span>{proposal.project.label}</span>}
              <span>{proposal.proposedBy === 'task-decision' ? '来自受管任务裁决' : '来自会话提案'}</span>
            </div>
            <p className="memory-title">{proposal.title}</p>
            {proposal.scopePaths?.length ? <div className="memory-paths">{proposal.scopePaths.map(p => <code key={p}>{p}</code>)}</div> : null}
            <p className="memory-text">{proposal.text}</p>
            {proposal.rationale && <p className="memory-hint">理由：{proposal.rationale}</p>}
            {editingProposal?.id === proposal.id ? editor : <>
              <fieldset><legend>保存范围</legend><div className="memory-scope-choices">
                <label>
                  <input type="radio" name={`${id}-prop-scope-${proposal.id}`} checked={scopeChoice === 'session'}
                    onChange={() => setProposalScopes(prev => ({ ...prev, [proposal.id]: 'session' }))}/>
                  仅此会话
                </label>
                {proposal.shareProject && <label>
                  <input type="radio" name={`${id}-prop-scope-${proposal.id}`} checked={scopeChoice === 'project'}
                    onChange={() => setProposalScopes(prev => ({ ...prev, [proposal.id]: 'project' }))}/>
                  此项目共享 · {proposal.shareProject.label}
                </label>}
              </div></fieldset>
              <div className="memory-actions">
                <button type="button" className="st-primary" disabled={busy} aria-label={`确认保存：${proposal.title}`}
                  onClick={() => decideProposal(proposal, 'accept')}>确认保存</button>
                <button id={id + '-prop-edit-' + proposal.id} type="button" disabled={busy}
                  aria-label={`编辑后保存：${proposal.title}`}
                  onClick={() => startEditProposal(proposal)}>编辑后保存</button>
                <button type="button" disabled={busy} aria-label={`忽略：${proposal.title}`}
                  onClick={() => decideProposal(proposal, 'dismiss')}>忽略</button>
              </div>
            </>}
          </li>;
        })}</ul>
      </section>}

      {creating && <div className="memory-create">{editor}</div>}
      {!visible.length && loaded && !creating && <p>{rows.length ? '没有符合筛选条件的记忆。' : '还没有记忆。可在这里新增，也可从回复下新增。'}</p>}
      <ul>{visible.map(row => {
        const rowLabel = deriveMemoryTitle(row, 40);
        const sessionTitle = row.scopeSessionTitle ?? row.sessionTitle;
        const projectLabel = row.project?.label;
        return <li key={row.id} className="memory-card" data-disabled={!row.enabled || undefined}>
          {row.title && row.title.trim() !== row.text.trim() && <p className="memory-title">{row.title}</p>}
          <p className="memory-text">{row.text}</p>
          {row.scopePaths?.length ? <div className="memory-paths">{row.scopePaths.map(p => <code key={p}>{p}</code>)}</div> : null}
          {row.stale && <div className="memory-stale-banner">
            <span className="memory-badge" data-tone="warn">[待复核]</span>
            <span>{row.stale.reason}</span>
            <button type="button" className="memory-fresh-btn" disabled={busy} aria-label={`确认仍有效：${rowLabel}`} onClick={() => change(row, 'mark_fresh')}>确认仍有效</button>
          </div>}
          {editing?.id === row.id ? editor : confirm?.id === row.id
            ? <div><p>删除后，后续回复将停止载入这条记忆。历史快照仍可查看。</p>
              <div className="memory-actions">
                <button ref={confirmation} type="button" disabled={busy} aria-label={`确认删除：${rowLabel}`} onClick={() => change(confirm, 'delete')}>确认删除</button>
                <button type="button" disabled={busy} onClick={close}>取消</button>
              </div></div>
            : <div className="memory-card-foot">
              <div className="memory-meta">
                <span>{row.scope?.kind === 'project' ? `${projectLabel ?? '当前项目'} · 项目共享` : sessionTitle}</span>
                {row.scope?.kind !== 'project' && projectLabel && projectLabel !== sessionTitle && projectLabel !== '未归属项目' && <span>{projectLabel}</span>}
                {!row.enabled && <span className="memory-badge">已停用</span>}
              </div>
              <div className="memory-row-actions">
                <button id={id + '-edit-' + row.id} type="button" disabled={busy} aria-label={`编辑：${rowLabel}`} onClick={() => edit(row)}>编辑</button>
                <button type="button" disabled={busy} aria-label={`${row.enabled ? '停用' : '恢复'}：${rowLabel}`} onClick={() => change(row, row.enabled ? 'disable' : 'restore')}>{row.enabled ? '停用' : '恢复'}</button>
                <button type="button" disabled={busy} aria-label={`${row.origin ? '查看来源回复' : '打开来源会话'}：${rowLabel}`} onClick={() => row.origin ? jump({ sessionId: row.sessionId, ...row.origin }) : open(row.sessionId)}>
                  {row.origin ? '来源' : '会话'}</button>
                <button id={id + '-delete-' + row.id} type="button" disabled={busy} aria-label={`删除：${rowLabel}`} onClick={() => { close(); setConfirm(row); }}>删除</button>
              </div>
            </div>}
        </li>;
      })}</ul>
    </div>
  </section>;
}
