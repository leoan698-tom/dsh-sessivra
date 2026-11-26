import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState, useSyncExternalStore } from 'react';
import { treePresentation } from './session-tree.js';
import { Icon } from './task-panel-visual.js';
const kinds = {
    approval: { label: '等待工具授权', anchor: 'data-approval-key' },
    'plan-review': { label: '等待方案确认', anchor: 'data-plan-review-key' },
    question: { label: '等待回答', anchor: 'data-question-key' },
};
const empty = [];
export function createSessionAttention() {
    let waits = empty;
    const listeners = new Set();
    let navigation;
    function update(snapshot) {
        const previous = new Map(waits.map(wait => [wait.sessionId, wait]));
        const next = [];
        for (const [sessionId, status] of snapshot) {
            const pending = status.pendingInteraction;
            if (!pending || pending.sessionId !== sessionId || !Object.hasOwn(kinds, pending.kind))
                continue;
            const kind = pending.kind;
            const old = previous.get(sessionId);
            next.push(old?.key === pending.key && old.kind === kind ? old : { sessionId, key: pending.key, kind, since: Date.now() });
        }
        next.sort((a, b) => a.since - b.since || a.sessionId.localeCompare(b.sessionId));
        if (next.length === waits.length && next.every((wait, index) => wait === waits[index]))
            return;
        waits = next;
        for (const listener of listeners)
            listener();
    }
    return {
        connect(source) {
            const read = () => update(source.getSnapshot());
            const unsubscribe = source.subscribe(read);
            read();
            return () => { unsubscribe(); navigation?.abort(); update(new Map()); };
        },
        getSnapshot: () => waits,
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        open(wait, target, select) {
            if (!waits.includes(wait))
                return;
            navigation?.abort();
            navigation = new AbortController();
            const { signal } = navigation;
            select(target);
            void focusNativeWait(wait, signal, () => waits.includes(wait));
        },
    };
}
async function focusNativeWait(wait, signal, isPending) {
    const deadline = Date.now() + 4000;
    const attribute = kinds[wait.kind].anchor;
    while (!signal.aborted && isPending() && Date.now() < deadline) {
        const chat = [...document.querySelectorAll('[data-conversation-session]')].find(element => element.dataset.conversationSession === wait.sessionId && !element.closest('[data-sessivra-pane], [hidden], [inert]') &&
            element.getClientRects().length > 0);
        const card = chat && [...chat.querySelectorAll(`[${attribute}]`)].find(element => element.getAttribute(attribute) === wait.key && element.getClientRects().length > 0);
        if (card) {
            card.scrollIntoView({ block: 'nearest' });
            const field = wait.kind === 'question' ? card.querySelector('textarea:not([disabled]), input:not([disabled])') : null;
            if (!field && !card.hasAttribute('tabindex'))
                card.tabIndex = -1;
            (field ?? card).focus({ preventScroll: true });
            return;
        }
        await new Promise(resolve => setTimeout(resolve, 80));
    }
}
function elapsed(since, now) {
    const minutes = Math.max(0, Math.floor((now - since) / 60000));
    if (minutes === 0)
        return '刚发现';
    if (minutes < 60)
        return `已等 ${minutes} 分钟`;
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? `已等 ${hours} 小时` : `已等 ${Math.floor(hours / 24)} 天`;
}
export function SessionAttention({ attention, tree, useSessions, select }) {
    const waits = useSyncExternalStore(attention.subscribe, attention.getSnapshot);
    return waits.length > 0 && _jsx(WaitingRows, { waits, attention, tree, useSessions, select });
}
function WaitingRows({ waits, attention, tree, useSessions, select }) {
    const snapshot = useSyncExternalStore(tree.subscribe, tree.getSnapshot);
    const summaries = useSessions(state => state.byId);
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 30000);
        return () => clearInterval(timer);
    }, []);
    const rows = waits.flatMap(wait => {
        const { sessionId } = wait;
        const node = snapshot.nodes.get(sessionId);
        const summary = summaries[sessionId];
        if (snapshot.hiddenSessions.has(sessionId) || (summary?.origin === 'subagent' && !node) || (!node && !summary))
            return [];
        const name = (node && (node.subagent || snapshot.parents.has(sessionId)) ? treePresentation(node, undefined, snapshot.aliases.get(sessionId)).label : summary?.displayTitle ?? node?.label) || '未命名会话';
        let root = sessionId;
        while (snapshot.parents.has(root))
            root = snapshot.parents.get(root);
        const parent = root === sessionId ? summary?.parentId : root;
        const parentName = parent && (summaries[parent]?.displayTitle ?? snapshot.nodes.get(parent)?.label);
        const target = node?.subagent
            ? node.openable ? { childSessionId: node.id, parentSessionId: node.parentId, mode: node.subagentMode } : undefined
            : sessionId;
        return [{ wait, name, parentName, target }];
    });
    if (!rows.length)
        return null;
    return _jsxs("section", { "aria-label": "\u4F1A\u8BDD\u7B49\u5F85", children: [_jsxs("div", { className: "st-groupname", children: ["\u4F1A\u8BDD\u7B49\u5F85 \u00B7 ", rows.length] }), rows.map(({ wait, name, parentName, target }) => _jsxs("button", { type: "button", className: "st-row", disabled: !target, onClick: () => target && attention.open(wait, target, select), children: [_jsx("strong", { children: name }), parentName && _jsxs("small", { children: ["\u4E3B\u4F1A\u8BDD \u00B7 ", parentName] }), _jsxs("small", { children: [_jsxs("span", { children: [kinds[wait.kind].label, !target && ' · 会话暂不可打开'] }), _jsx("time", { dateTime: new Date(wait.since).toISOString(), title: "\u4ECE\u684C\u9762\u9996\u6B21\u770B\u5230\u6B64\u8BF7\u6C42\u65F6\u8BA1\u65F6", children: elapsed(wait.since, now) }), _jsx(Icon, { name: "chevron", size: 14 })] })] }, JSON.stringify([wait.sessionId, wait.key])))] });
}
