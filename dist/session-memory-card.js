import { memoryMaxLength } from './session-memory-contract.js';
const css = `
.sessivra-memory {min-width:0;margin:.25rem 0 .65rem;padding:.35rem .65rem;border-inline-start:2px solid var(--dsw-alias-border-l2,#999);color:var(--dsw-alias-label-primary);font-size:.8125rem}
.sessivra-memory summary,.sessivra-memory button {cursor:pointer}
.sessivra-memory p {margin:.35rem 0;white-space:pre-wrap;overflow-wrap:anywhere}
.sessivra-memory form:not([hidden]) {display:grid;gap:.35rem;margin:.35rem 0}
.sessivra-memory textarea {box-sizing:border-box;width:100%;min-height:4rem;resize:vertical;font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2,#999);border-radius:.25rem;padding:.45rem}
.sessivra-memory button {font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2,#999);border-radius:.25rem;padding:.2rem .55rem;margin-inline-end:.3rem}
.sessivra-memory :focus-visible {outline:2px solid var(--dsw-focus-ring-color,#3578db);outline-offset:2px}
`;
function unwrap(result) {
    if (!result.ok)
        throw new Error(result.error.message);
    return result.value;
}
let editorId = 0;
function memoryCard(doc, api, sessionId, turn, observed) {
    const card = doc.createElement('details');
    card.className = 'sessivra-memory';
    const summary = doc.createElement('summary');
    summary.textContent = observed ? `本轮记忆 · v${observed.revision}` : '添加会话记忆';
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
            const updated = unwrap(await api.saveMemoryEntry(ownerId, { revision, text, ...(observed ? { id: observed.id } : { turn }) }));
            status.textContent = updated.enabled ? `已保存 v${updated.revision}，下轮生效。` : `已保存 v${updated.revision}。该记忆已停用。`;
            closeEditor();
        }
        catch (error) {
            status.textContent = String(error).includes('MEMORY_VERSION_CONFLICT')
                ? '记忆已在别处更新。请复制草稿，取消后重新打开。'
                : String(error).includes('MEMORY_ACTIVE_LIMIT') ? '本会话已有 12 条启用记忆。请先在记忆库停用一条。' : '保存失败，草稿仍在。请重试。';
        }
        finally {
            save.disabled = cancel.disabled = input.readOnly = false;
        }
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
            for (const [index, tail] of tails.entries()) {
                const turn = turns[index];
                const cardKey = JSON.stringify([sessionId, turn]);
                const card = cards.get(tail);
                const observed = loading.view?.snapshots[turn] ?? [];
                const canManage = loading.view && index === tails.length - 1;
                if (card?.key === cardKey && card.element.parentElement === tail.parentElement) {
                    if (loading.view)
                        card.add.hidden = !canManage;
                    seen.add(tail);
                    continue;
                }
                if (!observed.length && !canManage)
                    continue;
                card?.element.remove();
                const element = doc.createElement('div');
                const add = memoryCard(doc, api, sessionId, turn);
                add.hidden = !canManage;
                element.append(...observed.map(snapshot => memoryCard(doc, api, sessionId, turn, snapshot)), add);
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
