import React, { useEffect, useState, useSyncExternalStore } from 'react';
import type { SessionTarget } from '@deepseek-ai/dsh-api-session-controller/client';
import type { SessionStatusSnapshot, UseSessions } from '@deepseek-ai/dsh-client-ui-session/client';
import { treePresentation, type TreeStore } from './session-tree.js';
import { Icon } from './task-panel-visual.js';

const kinds = {
  approval: { label: '等待工具授权', anchor: 'data-approval-key' },
  'plan-review': { label: '等待方案确认', anchor: 'data-plan-review-key' },
  question: { label: '等待回答', anchor: 'data-question-key' },
} as const;
type Kind = keyof typeof kinds;
type Wait = { sessionId: string; key: string; kind: Kind; since: number };
type StatusSource = { getSnapshot(): SessionStatusSnapshot; subscribe(listener: () => void): () => void };
const empty: readonly Wait[] = [];

export function createSessionAttention() {
  let waits = empty;
  const listeners = new Set<() => void>();
  let navigation: AbortController | undefined;
  function update(snapshot: SessionStatusSnapshot) {
    const previous = new Map(waits.map(wait => [wait.sessionId, wait]));
    const next: Wait[] = [];
    for (const [sessionId, status] of snapshot) {
      const pending = status.pendingInteraction;
      if (!pending || pending.sessionId !== sessionId || !Object.hasOwn(kinds, pending.kind)) continue;
      const kind = pending.kind as Kind;
      const old = previous.get(sessionId);
      next.push(old?.key === pending.key && old.kind === kind ? old : { sessionId, key: pending.key, kind, since: Date.now() });
    }
    next.sort((a, b) => a.since - b.since || a.sessionId.localeCompare(b.sessionId));
    if (next.length === waits.length && next.every((wait, index) => wait === waits[index])) return;
    waits = next;
    for (const listener of listeners) listener();
  }
  return {
    connect(source: StatusSource) {
      const read = () => update(source.getSnapshot());
      const unsubscribe = source.subscribe(read);
      read();
      return () => { unsubscribe(); navigation?.abort(); update(new Map()); };
    },
    getSnapshot: () => waits,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    open(wait: Wait, target: SessionTarget, select: (target: SessionTarget) => void) {
      if (!waits.includes(wait)) return;
      navigation?.abort();
      navigation = new AbortController();
      const { signal } = navigation;
      select(target);
      void focusNativeWait(wait, signal, () => waits.includes(wait));
    },
  };
}

async function focusNativeWait(wait: Wait, signal: AbortSignal, isPending: () => boolean) {
  const deadline = Date.now() + 4000;
  const attribute = kinds[wait.kind].anchor;
  while (!signal.aborted && isPending() && Date.now() < deadline) {
    const chat = [...document.querySelectorAll<HTMLElement>('[data-conversation-session]')].find(element =>
      element.dataset.conversationSession === wait.sessionId && !element.closest('[data-sessivra-pane], [hidden], [inert]') &&
      element.getClientRects().length > 0);
    const card = chat && [...chat.querySelectorAll<HTMLElement>(`[${attribute}]`)].find(element =>
      element.getAttribute(attribute) === wait.key && element.getClientRects().length > 0);
    if (card) {
      card.scrollIntoView({ block: 'nearest' });
      const field = wait.kind === 'question' ? card.querySelector<HTMLElement>('textarea:not([disabled]), input:not([disabled])') : null;
      if (!field && !card.hasAttribute('tabindex')) card.tabIndex = -1;
      (field ?? card).focus({ preventScroll: true });
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 80));
  }
}

function elapsed(since: number, now: number) {
  const minutes = Math.max(0, Math.floor((now - since) / 60000));
  if (minutes === 0) return '刚发现';
  if (minutes < 60) return `已等 ${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `已等 ${hours} 小时` : `已等 ${Math.floor(hours / 24)} 天`;
}

export function SessionAttention({ attention, tree, useSessions, select }: {
  attention: ReturnType<typeof createSessionAttention>;
  tree: TreeStore;
  useSessions: UseSessions;
  select(target: SessionTarget): void;
}) {
  const waits = useSyncExternalStore(attention.subscribe, attention.getSnapshot);
  return waits.length > 0 && <WaitingRows {...{ waits, attention, tree, useSessions, select }} />;
}

function WaitingRows({ waits, attention, tree, useSessions, select }: Parameters<typeof SessionAttention>[0] & { waits: readonly Wait[] }) {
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
    const summary = summaries[sessionId as keyof typeof summaries];
    if (snapshot.hiddenSessions.has(sessionId) || (summary?.origin === 'subagent' && !node) || (!node && !summary)) return [];
    const name = (node && (node.subagent || snapshot.parents.has(sessionId)) ? treePresentation(node, undefined, snapshot.aliases.get(sessionId)).label : summary?.displayTitle ?? node?.label) || '未命名会话';
    let root = sessionId;
    while (snapshot.parents.has(root)) root = snapshot.parents.get(root)!;
    const parent = root === sessionId ? summary?.parentId : root;
    const parentName = parent && (summaries[parent as keyof typeof summaries]?.displayTitle ?? snapshot.nodes.get(parent)?.label);
    const target = node?.subagent
      ? node.openable ? { childSessionId: node.id, parentSessionId: node.parentId, mode: node.subagentMode } as SessionTarget : undefined
      : sessionId as SessionTarget;
    return [{ wait, name, parentName, target }];
  });
  if (!rows.length) return null;
  return <section aria-label="会话等待">
    <div className="st-groupname">会话等待 · {rows.length}</div>
    {rows.map(({ wait, name, parentName, target }) =>
      <button type="button" className="st-row" key={JSON.stringify([wait.sessionId, wait.key])}
        disabled={!target} onClick={() => target && attention.open(wait, target, select)}>
        <strong>{name}</strong>
        {parentName && <small>主会话 · {parentName}</small>}
        <small><span>{kinds[wait.kind].label}{!target && ' · 会话暂不可打开'}</span>
          <time dateTime={new Date(wait.since).toISOString()} title="从桌面首次看到此请求时计时">{elapsed(wait.since, now)}</time>
          <Icon name="chevron" size={14}/>
        </small>
      </button>)}
  </section>;
}
