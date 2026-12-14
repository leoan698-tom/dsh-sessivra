const css = `
.sessivra-skill-receipt {
  min-width: 0;
  margin: 4px 0 8px;
  padding: 7px 11px;
  border: 0.5px solid var(--dsw-alias-border-l3, color-mix(in srgb, CanvasText 14%, transparent));
  border-radius: var(--dsw-radius-md, 10px);
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-secondary, inherit);
  font-size: 12.5px;
  line-height: 1.5;
}
.sessivra-skill-receipt.sessivra-skill-warn {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 45%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 6%, transparent);
}
.sessivra-skill-receipt summary {
  cursor: pointer;
  color: var(--dsw-alias-label-primary, inherit);
  font-weight: 500;
}
.sessivra-skill-receipt p { margin: 6px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.sessivra-skill-receipt button {
  display: inline-flex;
  align-items: center;
  height: 26px;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary, inherit);
  background: transparent;
  border: 0.5px solid var(--dsw-alias-border-l3, color-mix(in srgb, CanvasText 18%, transparent));
  border-radius: var(--dsw-radius-sm, 7px);
  padding: 0 9px;
  margin-inline-end: 6px;
  margin-top: 8px;
  cursor: pointer;
}
.sessivra-skill-receipt button:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, CanvasText 6%, transparent));
}
.sessivra-skill-receipt :focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, Highlight);
  outline-offset: 2px;
}
`;
function summaryText(receipt) {
    const parts = [];
    if (receipt.loadedSkills.length)
        parts.push(`已加载 ${receipt.loadedSkills.join(', ')}`);
    if (receipt.gateBlocks.length)
        parts.push(`拦截 ${receipt.gateBlocks.length} 次`);
    if (receipt.autoExemptedBindings.length)
        parts.push(`自动跳过 ${receipt.autoExemptedBindings.length} 项`);
    if (receipt.postRubrics.length)
        parts.push(`核查 ${receipt.postRubrics.length} 项`);
    if (receipt.cliViolations.length)
        parts.push(`待核对 ${receipt.cliViolations.length} 项`);
    return `技能检查 · ${parts.join(' · ') || '已通过'}`;
}
function renderReceiptCard(doc, api, sessionId, receipt, exemptIds, options) {
    const card = doc.createElement('details');
    card.className = receipt.cliViolations.length
        ? 'sessivra-skill-receipt sessivra-skill-warn'
        : 'sessivra-skill-receipt';
    card.open = false;
    const summary = doc.createElement('summary');
    summary.textContent = summaryText(receipt);
    card.append(summary);
    if (receipt.loadedSkills.length) {
        const p = doc.createElement('p');
        p.textContent = `已加载技能：${receipt.loadedSkills.join('、')}`;
        card.append(p);
    }
    if (receipt.postRubrics.length) {
        const p = doc.createElement('p');
        p.textContent = `自动核查：${receipt.postRubrics.join('、')}`;
        card.append(p);
    }
    for (const blk of receipt.gateBlocks) {
        const p = doc.createElement('p');
        p.textContent = `前置拦截「${blk.bindingName}」：需先加载 ${blk.missingSkills.join(', ')}`;
        card.append(p);
    }
    for (const v of receipt.cliViolations) {
        const p = doc.createElement('p');
        p.textContent = `待核对「${v.bindingName}」：修改 ${v.matchedFiles.join(', ')} 时未检测到 ${v.requiredSkills.join(', ')}`;
        card.append(p);
    }
    const status = doc.createElement('p');
    status.setAttribute('role', 'status');
    const actions = doc.createElement('div');
    const bindingRefs = [
        ...receipt.gateBlocks.map(b => ({ id: b.bindingId, name: b.bindingName })),
        ...receipt.cliViolations.map(v => ({ id: v.bindingId, name: v.bindingName })),
    ];
    const seenBindingIds = new Set();
    for (const b of bindingRefs) {
        if (seenBindingIds.has(b.id))
            continue;
        seenBindingIds.add(b.id);
        const isExempt = exemptIds.has(b.id);
        const exemptBtn = doc.createElement('button');
        exemptBtn.type = 'button';
        exemptBtn.textContent = isExempt ? `恢复「${b.name}」` : `本会话跳过「${b.name}」`;
        exemptBtn.onclick = async () => {
            exemptBtn.disabled = true;
            try {
                const res = await api.setSessionGateExemption({ sessionId, bindingId: b.id, exempt: !isExempt });
                if (!res.ok)
                    throw new Error(res.error.message);
                status.textContent = isExempt ? '已恢复该规则。' : '本会话已跳过该规则。';
                options.onRefresh();
            }
            catch (err) {
                status.textContent = err instanceof Error ? err.message : '操作失败';
                exemptBtn.disabled = false;
            }
        };
        actions.append(exemptBtn);
    }
    if (receipt.cliViolations.length && options.onRequestFix) {
        const fixBtn = doc.createElement('button');
        fixBtn.type = 'button';
        fixBtn.textContent = '按规范重试';
        fixBtn.onclick = () => {
            const prompt = receipt.cliViolations
                .map(v => `请先读取技能 ${v.requiredSkills.join(', ')}（可调用 session_skill_contract），并按其规范复核修正本轮改动文件：${v.matchedFiles.join(', ')}`)
                .join('\n');
            options.onRequestFix?.(sessionId, prompt);
        };
        actions.append(fixBtn);
    }
    if (options.onOpenGovernance) {
        const govBtn = doc.createElement('button');
        govBtn.type = 'button';
        govBtn.textContent = '查看技能';
        govBtn.onclick = () => options.onOpenGovernance?.();
        actions.append(govBtn);
    }
    card.append(actions, status);
    return card;
}
export function mountSkillTurnReceipts(host, api, options = {}) {
    if (typeof api.sessionSkillReceipts !== 'function')
        return undefined;
    const doc = host.ownerDocument;
    const win = doc.defaultView;
    if (!win)
        return undefined;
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
            let req = views.get(chat);
            if (req?.key !== key) {
                const nextReq = { key, view: undefined };
                views.set(chat, nextReq);
                req = nextReq;
                void api.sessionSkillReceipts({ sessionId, turns }).then(res => {
                    if (!mounted || views.get(chat) !== nextReq || !res.ok)
                        return;
                    nextReq.view = res.value;
                    schedule();
                }).catch(() => { });
            }
            const view = req.view;
            if (!view)
                continue;
            const exemptSet = new Set(view.exemptBindingIds);
            for (const [index, tail] of tails.entries()) {
                const turn = turns[index];
                const receipt = view.receipts[turn];
                if (!receipt)
                    continue;
                const cardKey = JSON.stringify([sessionId, turn, receipt.updatedAt, view.exemptBindingIds]);
                const existing = cards.get(tail);
                if (existing?.key === cardKey && existing.element.parentElement === tail.parentElement) {
                    seen.add(tail);
                    continue;
                }
                existing?.element.remove();
                const card = renderReceiptCard(doc, api, sessionId, receipt, exemptSet, {
                    onOpenGovernance: options.onOpenGovernance,
                    onRequestFix: options.onRequestFix,
                    onRefresh: () => {
                        views.delete(chat);
                        schedule();
                    },
                });
                tail.after(card);
                cards.set(tail, { key: cardKey, element: card });
                seen.add(tail);
            }
        }
        for (const [tail, card] of cards) {
            if (!seen.has(tail)) {
                card.element.remove();
                cards.delete(tail);
            }
        }
        for (const chat of views.keys()) {
            if (!chats.has(chat))
                views.delete(chat);
        }
    };
    const schedule = () => {
        if (frame)
            return;
        frame = typeof win.requestAnimationFrame === 'function'
            ? win.requestAnimationFrame(scan)
            : win.setTimeout(scan, 0);
    };
    const observer = new win.MutationObserver(schedule);
    observer.observe(host, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['data-conversation-session', 'data-turn-tail', 'data-actions-reveal'],
    });
    schedule();
    return () => {
        mounted = false;
        observer.disconnect();
        if (typeof win.cancelAnimationFrame === 'function')
            win.cancelAnimationFrame(frame);
        else
            win.clearTimeout(frame);
        for (const { element } of cards.values())
            element.remove();
        style.remove();
    };
}
