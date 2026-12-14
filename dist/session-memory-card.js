import { MEMORY_ACTIVE_LIMIT, memoryKindLabels, memoryMaxLength, } from './session-memory-contract.js';
const css = `
.sessivra-memory {min-width:0;margin:.25rem 0 .65rem;padding:.35rem .65rem;border-inline-start:2px solid var(--dsw-alias-border-l2,#999);color:var(--dsw-alias-label-primary);font-size:.8125rem}
.sessivra-memory.sessivra-memory-proposal {border-inline-start-style:dashed}
.sessivra-memory summary,.sessivra-memory button {cursor:pointer}
.sessivra-memory p {margin:.35rem 0;white-space:pre-wrap;overflow-wrap:anywhere}
.sessivra-memory form:not([hidden]) {display:grid;gap:.35rem;margin:.35rem 0}
.sessivra-memory textarea {box-sizing:border-box;width:100%;min-height:4rem;resize:vertical;font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2,#999);border-radius:.25rem;padding:.45rem}
.sessivra-memory button {font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2,#999);border-radius:.25rem;padding:.2rem .55rem;margin-inline-end:.3rem}
.sessivra-memory fieldset {margin:.35rem 0;padding:.35rem .5rem;border:1px solid var(--dsw-alias-border-l2,#999);border-radius:.25rem}
.sessivra-memory .sessivra-memory-scopes {display:flex;gap:.75rem;flex-wrap:wrap}
.sessivra-memory .sessivra-memory-scopes label {display:flex;align-items:center;gap:.3rem}
.sessivra-memory code {font-size:.75rem;padding:.05rem .3rem;border:1px solid var(--dsw-alias-border-l2,#999);border-radius:.2rem;margin-inline-end:.25rem}
.sessivra-memory :focus-visible {outline:2px solid var(--dsw-focus-ring-color,#3578db);outline-offset:2px}
`;
function unwrap(result) {
    if (!result.ok)
        throw new Error(result.error.message);
    return result.value;
}
function memorySaveError(error) {
    const text = String(error);
    if (text.includes('MEMORY_VERSION_CONFLICT'))
        return '记忆已在别处更新。请复制草稿，取消后重新打开。';
    if (text.includes('MEMORY_ACTIVE_LIMIT'))
        return `此范围已有 ${MEMORY_ACTIVE_LIMIT} 条启用记忆。请先在记忆库停用一条。`;
    if (text.includes('MEMORY_SECRET_REJECTED'))
        return '检测到疑似密钥或私钥，已拒绝保存。';
    if (text.includes('MEMORY_INJECTION_SUSPECTED'))
        return '检测到疑似提示词注入内容，已拒绝保存。';
    if (text.includes('MEMORY_INVALID_SCOPE_PATH'))
        return '关联路径格式无效，已拒绝保存。';
    if (text.includes('MEMORY_PROPOSAL_NOT_FOUND'))
        return '该提案已被处理。';
    return '保存失败，草稿仍在。请重试。';
}
let editorId = 0;
function memoryCard(doc, api, sessionId, turn, observed, isStale = false) {
    const card = doc.createElement('details');
    card.className = 'sessivra-memory';
    const summary = doc.createElement('summary');
    summary.textContent = observed
        ? `本轮记忆 · v${observed.revision}${isStale ? ' · [待复核]' : ''}`
        : '添加会话记忆';
    card.append(summary);
    if (observed) {
        const body = doc.createElement('p');
        body.textContent = observed.text;
        card.append(body);
    }
    const status = doc.createElement('p');
    status.setAttribute('role', 'status');
    const form = doc.createElement('form');
    form.hidden = true;
    form.setAttribute('aria-label', '编辑会话记忆');
    const label = doc.createElement('label');
    const scope = doc.createElement('p');
    scope.hidden = true;
    const input = doc.createElement('textarea');
    input.id = `sessivra-memory-editor-${++editorId}`;
    label.htmlFor = input.id;
    label.textContent = '记忆正文';
    input.required = true;
    input.maxLength = memoryMaxLength;
    const actions = doc.createElement('div');
    const save = doc.createElement('button');
    save.type = 'submit';
    save.textContent = '保存记忆';
    const cancel = doc.createElement('button');
    cancel.type = 'button';
    cancel.textContent = '取消';
    actions.append(save, cancel);
    form.append(scope, label, input, actions);
    const edit = doc.createElement('button');
    edit.type = 'button';
    edit.textContent = observed ? '编辑当前记忆' : '填写记忆';
    card.append(edit, form, status);
    let revision = 0;
    let ownerId = sessionId;
    const closeEditor = () => {
        form.hidden = true;
        edit.hidden = false;
        edit.focus();
    };
    edit.onclick = async () => {
        edit.disabled = true;
        status.textContent = '正在读取当前版本…';
        try {
            const view = observed ? unwrap(await api.sessionMemory(sessionId, [])) : undefined;
            const current = observed && view?.records.find(entry => entry.id === observed.id);
            if (!card.isConnected)
                return;
            if (observed && !current) {
                status.textContent = '这条记忆已删除或移出当前会话范围。此处显示历史快照。';
                return;
            }
            ownerId = observed ? view?.owners?.[observed.id] ?? sessionId : sessionId;
            scope.hidden = !current || current.scope?.kind !== 'project';
            scope.textContent = scope.hidden ? '' : '项目共享记忆。同项目会话会使用保存后的版本。';
            revision = current?.revision ?? 0;
            input.value = current?.text ?? '';
            status.textContent = '';
            form.hidden = false;
            edit.hidden = true;
            input.focus();
        }
        catch {
            status.textContent = '暂时无法打开记忆，请重试。';
        }
        finally {
            edit.disabled = false;
        }
    };
    cancel.onclick = () => { status.textContent = ''; closeEditor(); };
    form.onsubmit = async (event) => {
        event.preventDefault();
        if (save.disabled)
            return;
        const text = input.value.trim();
        if (!text) {
            status.textContent = '请输入记忆内容。';
            input.focus();
            return;
        }
        save.disabled = cancel.disabled = input.readOnly = true;
        status.textContent = '正在保存…';
        try {
            const updated = unwrap(await api.saveMemoryEntry(ownerId, {
                revision,
                text,
                ...(observed ? { id: observed.id, clearStale: true } : { turn }),
            }));
            status.textContent = updated.enabled ? `已保存 v${updated.revision}，下轮生效。` : `已保存 v${updated.revision}。该记忆已停用。`;
            closeEditor();
        }
        catch (error) {
            status.textContent = memorySaveError(error);
        }
        finally {
            save.disabled = cancel.disabled = input.readOnly = false;
        }
    };
    return card;
}
function proposalCard(doc, api, proposal, onChanged) {
    const card = doc.createElement('details');
    card.className = 'sessivra-memory sessivra-memory-proposal';
    const fromCapabilityCorrection = Boolean(proposal.rationale?.includes('能力标尺'));
    card.open = !fromCapabilityCorrection;
    const summary = doc.createElement('summary');
    summary.textContent = `[待确认提案] ${memoryKindLabels[proposal.kind]} · ${proposal.title}`;
    card.append(summary);
    const body = doc.createElement('p');
    body.textContent = proposal.text;
    card.append(body);
    if (proposal.scopePaths?.length) {
        const pathRow = doc.createElement('p');
        for (const path of proposal.scopePaths) {
            const code = doc.createElement('code');
            code.textContent = path;
            pathRow.append(code);
        }
        card.append(pathRow);
    }
    if (proposal.rationale) {
        const why = doc.createElement('p');
        why.textContent = `来源/理由：${proposal.rationale}`;
        card.append(why);
    }
    let selectedScope = proposal.suggestedScope;
    if (proposal.workspaceId) {
        const fieldset = doc.createElement('fieldset');
        const legend = doc.createElement('legend');
        legend.textContent = '保存范围';
        const choices = doc.createElement('div');
        choices.className = 'sessivra-memory-scopes';
        const radioName = `sessivra-prop-scope-${++editorId}`;
        for (const [value, labelText] of [['session', '仅此会话'], ['project', '此项目共享']]) {
            const lbl = doc.createElement('label');
            const radio = doc.createElement('input');
            radio.type = 'radio';
            radio.name = radioName;
            radio.checked = selectedScope === value;
            radio.onchange = () => { if (radio.checked)
                selectedScope = value; };
            lbl.append(radio, labelText);
            choices.append(lbl);
        }
        fieldset.append(legend, choices);
        card.append(fieldset);
    }
    const actions = doc.createElement('div');
    const acceptBtn = doc.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.textContent = '确认保存';
    acceptBtn.setAttribute('aria-label', `确认保存：${proposal.title}`);
    const editBtn = doc.createElement('button');
    editBtn.type = 'button';
    editBtn.textContent = '编辑后保存';
    editBtn.setAttribute('aria-label', `编辑后保存：${proposal.title}`);
    const dismissBtn = doc.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.textContent = '忽略';
    dismissBtn.setAttribute('aria-label', `忽略：${proposal.title}`);
    actions.append(acceptBtn, editBtn, dismissBtn);
    if (fromCapabilityCorrection && api.setSessionProposalMute) {
        const muteBtn = doc.createElement('button');
        muteBtn.type = 'button';
        muteBtn.textContent = '本会话静音此类提示';
        muteBtn.onclick = async () => {
            muteBtn.disabled = true;
            await api.setSessionProposalMute?.({ sessionId: proposal.sessionId, muted: true }).catch(() => { });
            void submitDecision('dismiss');
        };
        actions.append(muteBtn);
    }
    card.append(actions);
    const form = doc.createElement('form');
    form.hidden = true;
    form.setAttribute('aria-label', `编辑记忆提案：${proposal.title}`);
    const lbl = doc.createElement('label');
    const input = doc.createElement('textarea');
    input.id = `sessivra-proposal-editor-${++editorId}`;
    lbl.htmlFor = input.id;
    lbl.textContent = '记忆正文';
    input.required = true;
    input.maxLength = memoryMaxLength;
    input.value = proposal.text;
    const formActions = doc.createElement('div');
    const saveBtn = doc.createElement('button');
    saveBtn.type = 'submit';
    saveBtn.textContent = '确认保存';
    const cancelBtn = doc.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = '取消';
    formActions.append(saveBtn, cancelBtn);
    form.append(lbl, input, formActions);
    card.append(form);
    const status = doc.createElement('p');
    status.setAttribute('role', 'status');
    card.append(status);
    const resolveScope = () => (selectedScope === 'project' && proposal.workspaceId
        ? { kind: 'project', workspaceId: proposal.workspaceId }
        : { kind: 'session', sessionId: proposal.sessionId });
    const setDisabled = (disabled) => {
        acceptBtn.disabled = editBtn.disabled = dismissBtn.disabled = saveBtn.disabled = cancelBtn.disabled = disabled;
        input.readOnly = disabled;
    };
    const submitDecision = async (action, editedText) => {
        if (!api.decideMemoryProposal) {
            status.textContent = '当前客户端版本不支持提案确认。';
            return;
        }
        setDisabled(true);
        status.textContent = action === 'accept' ? '正在保存…' : '正在忽略…';
        try {
            const res = unwrap(await api.decideMemoryProposal({
                proposalId: proposal.id,
                action,
                ...(action === 'accept' ? { scope: resolveScope() } : {}),
                ...(editedText !== undefined ? { text: editedText } : {}),
            }));
            status.textContent = action === 'accept'
                ? `已保存 v${res.entry?.revision ?? 1}，下轮生效。`
                : '已忽略该提案。';
            onChanged();
        }
        catch (error) {
            status.textContent = memorySaveError(error);
            setDisabled(false);
        }
    };
    acceptBtn.onclick = () => void submitDecision('accept');
    dismissBtn.onclick = () => void submitDecision('dismiss');
    editBtn.onclick = () => {
        form.hidden = false;
        actions.hidden = true;
        input.focus();
    };
    cancelBtn.onclick = () => {
        form.hidden = true;
        actions.hidden = false;
        editBtn.focus();
    };
    form.onsubmit = event => {
        event.preventDefault();
        const text = input.value.trim();
        if (!text) {
            status.textContent = '请输入记忆内容。';
            input.focus();
            return;
        }
        void submitDecision('accept', text);
    };
    return card;
}
export function mountSessionMemory(host, api) {
    const doc = host.ownerDocument;
    const win = doc.defaultView;
    if (!win)
        return;
    const style = doc.createElement('style');
    style.textContent = css;
    host.append(style);
    const cards = new Map();
    const views = new Map();
    let frame = 0;
    let mounted = true;
    const scan = () => {
        frame = 0;
        const chats = new Set();
        const seen = new Set();
        for (const chat of host.querySelectorAll('[data-conversation-content][data-conversation-session]')) {
            const sessionId = chat.dataset.conversationSession;
            if (!sessionId)
                continue;
            const tails = [...chat.querySelectorAll('[data-turn-tail][data-actions-reveal]')]
                .filter(tail => tail.closest('[data-conversation-content]') === chat && /^\d+$/.test(tail.dataset.turnTail ?? ''));
            if (!tails.length)
                continue;
            chats.add(chat);
            const turns = tails.map(tail => Number(tail.dataset.turnTail));
            const key = JSON.stringify([sessionId, turns]);
            let loading = views.get(chat);
            if (loading?.key !== key) {
                const request = { key, view: undefined };
                views.set(chat, request);
                loading = request;
                const load = async () => {
                    const all = unwrap(await api.sessionMemory(sessionId, turns.slice(0, 100)));
                    for (let offset = 100; offset < turns.length && mounted && views.get(chat) === request; offset += 100) {
                        const page = unwrap(await api.sessionMemory(sessionId, turns.slice(offset, offset + 100)));
                        Object.assign(all.snapshots, page.snapshots);
                    }
                    return all;
                };
                void load().then(view => {
                    if (!mounted || views.get(chat) !== request)
                        return;
                    request.view = view;
                    schedule();
                }).catch(() => { });
            }
            const turnSet = new Set(turns);
            const lastTurn = turns[turns.length - 1];
            const staleIds = new Set((loading.view?.records ?? []).filter(r => r.stale).map(r => r.id));
            const allProposals = loading.view?.proposals ?? [];
            for (const [index, tail] of tails.entries()) {
                const turn = turns[index];
                const observed = loading.view?.snapshots[turn] ?? [];
                const turnProposals = allProposals.filter(p => p.turn === turn || (turn === lastTurn && (p.turn === undefined || !turnSet.has(p.turn))));
                const staleFlags = observed.map(s => (staleIds.has(s.id) ? '1' : '0')).join('');
                const proposalSig = turnProposals.map(p => p.id).join(',');
                const cardKey = JSON.stringify([sessionId, turn, staleFlags, proposalSig]);
                const card = cards.get(tail);
                const canManage = loading.view && index === tails.length - 1;
                if (card?.key === cardKey && card.element.parentElement === tail.parentElement) {
                    if (loading.view)
                        card.add.hidden = !canManage;
                    seen.add(tail);
                    continue;
                }
                if (!observed.length && !turnProposals.length && !canManage)
                    continue;
                card?.element.remove();
                const element = doc.createElement('div');
                const add = memoryCard(doc, api, sessionId, turn);
                add.hidden = !canManage;
                const proposalNodes = turnProposals.map(p => proposalCard(doc, api, p, () => {
                    views.delete(chat);
                    schedule();
                }));
                element.append(...observed.map(snapshot => memoryCard(doc, api, sessionId, turn, snapshot, staleIds.has(snapshot.id))), ...proposalNodes, add);
                tail.after(element);
                cards.set(tail, { key: cardKey, element, add });
                seen.add(tail);
            }
        }
        for (const [tail, card] of cards)
            if (!seen.has(tail)) {
                card.element.remove();
                cards.delete(tail);
            }
        for (const chat of views.keys())
            if (!chats.has(chat))
                views.delete(chat);
    };
    const schedule = () => { if (!frame)
        frame = win.requestAnimationFrame(scan); };
    const observer = new win.MutationObserver(schedule);
    observer.observe(host, { subtree: true, childList: true, attributes: true,
        attributeFilter: ['data-conversation-session', 'data-turn-tail', 'data-actions-reveal'] });
    schedule();
    return () => {
        mounted = false;
        observer.disconnect();
        win.cancelAnimationFrame(frame);
        for (const { element } of cards.values())
            element.remove();
        style.remove();
    };
}
