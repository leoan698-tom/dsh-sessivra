import React from 'react';
import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-api-remotes/client';
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { SessionMemoryApi } from './session-memory-contract.js';
import {
  ALL_HUB_TABS,
  hubTabLabels,
  type HubTabId,
  type SkillGovernanceApi,
} from './skill-governance-contract.js';
import { ExtensionHubPanel, extensionHubTitle, installSidebarPinInteractions, PinnedModuleShell } from './extension-hub.js';
import { LocalCliPage } from './local-cli-page.js';
import type { GroupChatRemoteApi } from './group-chat-contract.js';
import { GroupChatPanel, groupChatPanelTitle } from './group-chat-panel.js';
import { SkillGovernancePanel, type GovernanceSessionOption } from './skill-governance-panel.js';
import { MemoryLibrary } from './memory-library.js';
import { TaskPanel, taskPanelTitle, type TaskHistoryApi, type TaskPanelApi } from './task-panel.js';
import { createMessageNavigator, MessageJumpNotice } from './message-navigation.js';
import { BookmarkLibrary } from './bookmark-library.js';
import { createBookmarkMentionSource } from './bookmark-mention.js';
import { cliUserText, createCliMentionSource } from './cli-mention.js';
import { CliSessionControls, createCliSlashSource } from './cli-controls.js';
import { installCliToolOutput } from './cli-tool-output.js';
import { compactNativeReferences, createSidebarMentionSource, type MentionRegistry } from './mention-menu.js';
import { bookmarkUserText, type SentBookmark } from './bookmark-user-text.js';
import { SentBookmarkChip } from './sent-bookmark.js';
import type { HistoryResults, MessageLocation, MessageOrigin, ResolvedMessage } from './message-history.js';
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client';
import { remoteContribution } from './contract.js';
import { createLegacyRecipientSource } from './recipient-source.js';
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client';
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client';
import type { UseSessions } from '@deepseek-ai/dsh-client-ui-session/client';
import { Button, FISH_LOGO_PATH, FISH_LOGO_VIEWBOX, MarkdownText, Menu, MenuItemButton, Modal, Pill, SegmentedTabs, StateDot, Tag, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives';
import { registerTerminalPrimitives } from './terminal-ui-primitives.js';
import { createImportCatalogState, ImportPanel } from './import-panel.js';
import { isImportedSession, type ImportApi } from './import-contract.js';
import { createSessionTreeStore, type TreeApi } from './session-tree.js';
import { createSessionAttention, SessionAttention } from './session-attention.js';
import { NativeSessionTreeHost } from './session-tree-host.js';
import type { SessionActions } from './session-actions.js';
import { createSessionDialogStore, SessionDialogOutlet } from './session-dialog.js';
import { createWorkspaceArchiveSource, NativeTeamSearch, ParentUnavailableComposer, selectParentUnavailable, type WorkspaceViewSlots } from './session-navigation.js';
import { createSessionViews, SessionViews, SessionViewContent } from './session-views.js';
import { mirrorNativePaneHeader } from './native-pane-header.js';
import { createHeaderViews, wireHeaderViews } from './header-views.js';
import { createSessionReferenceDrop, SessionReferenceDropInput } from './session-reference-drop.js';
import { createDocStore, type DocRemoteApi, type DocStore } from './doc-store.js';
import { DocHeaderTrigger } from './doc-header-trigger.js';
import type { TerminalRemoteApi } from './terminal-contract.js';
import { createTerminalStore, type TerminalStore } from './terminal-store.js';
import { TerminalHeaderTrigger } from './terminal-header-trigger.js';
import { TerminalHostsPage } from './terminal-hosts-page.js';
import { turnBookmarksChanged } from './turn-bookmarks.js';
import { SessionPolicyModal, type PeerChoice, type SessionPolicyApi } from './session-policy-modal.js';
import type { Policy, SessionPolicyView } from './core.js';

interface Api {
  selectRecipient(sourceId: string, targetId: string, label: string): Promise<RemoteResult<unknown>>;
  sessionPolicyView?(id: string): Promise<RemoteResult<SessionPolicyView>>;
  policy?(id: string, input: Omit<Policy, 'workspace'>): Promise<RemoteResult<Policy>>;
  approveHeld?(id: string): Promise<RemoteResult<{ id: string; status: string; reason?: string }>>;
  rejectHeld?(id: string): Promise<RemoteResult<{ id: string; status: string; reason?: string }>>;
}
const reportLabels = { code: { copyLabel: '复制代码', copiedLabel: '已复制' }, footnotes: '脚注' };
const renderReport = (text: string) => <MarkdownText text={text} labels={reportLabels}/>;
const bookmarkFish = { path: FISH_LOGO_PATH, ...FISH_LOGO_VIEWBOX };

declare module '@deepseek-ai/dsh-typert-protocol' { interface TypertRemoteNamespaceMap { sessionMessenger: Api; sessivraTaskPanel: TaskPanelApi & TaskHistoryApi & SessionMemoryApi & SkillGovernanceApi; sessionCollaboration: TreeApi; sessivraImport: ImportApi; sessivraDocs: DocRemoteApi; sessivraTerminals: TerminalRemoteApi; sessivraGroupChat: GroupChatRemoteApi; } }
declare module '@deepseek-ai/dsh-api-session-controller/client' { interface SessionReferenceSourceMap { sessivraDoc: unknown } }
export const inject = ['slots', 'remote'];
export async function apply(ctx: Context) {
  registerTerminalPrimitives({ Button, Modal, Menu, MenuItemButton, Pill, SegmentedTabs, StateDot, Tag, Tooltip });
  await ctx.remote.$mount(remoteContribution);
  if (typeof document !== 'undefined' && document.body) ctx.effect(() => installCliToolOutput(document), 'sessivra: collapse CLI tool output');
  await ctx.inject(['remote.sessionMessenger'], remoteCtx => {
    remoteCtx.inject(['uiWorkspace', 'sessions', 'conversation', 'remote.sessionCollaboration'], treeCtx => {
      // Extend native session rows; never occupy sidebar.workspaces, whose owner
      // also supplies the native header, search, view options and directory flow.
      const treeSlots = treeCtx.slots as unknown as WorkspaceViewSlots & { inject(name: string, register: () => unknown): void; register(entry: object, component: React.ComponentType<never>): () => void };
      treeCtx.inject(['remote.sessivraGroupChat', 'layout'], groupCtx => {
        const groupApi = groupCtx.remote?.sessivraGroupChat;
        if (!groupApi) return;
        const groupPanelId = 'sessivra-group-chat' as MainPanelId;
        const groupSlots = groupCtx.slots as unknown as typeof treeSlots;
        groupSlots.inject('sidebar.panellist', () =>
          groupSlots.register(
            { name: 'sidebar.panellist', id: groupPanelId, order: 20.5, label: () => groupChatPanelTitle },
            ({ size }: { size: number }) => (
              <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <path d="M16 11c1.66 0 3-1.34 3-3s-1.34-3-3-3M8 11c1.66 0 3-1.34 3-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3ZM2 19c0-2.76 2.69-5 6-5s6 2.24 6 5M14 14.3c.6-.2 1.28-.3 2-.3 3.31 0 6 2.24 6 5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ),
          ),
        );
        groupSlots.inject('main', () =>
          groupSlots.register({ name: 'main', key: groupPanelId }, function MountedGroupChat() {
            return (
              <GroupChatPanel
                api={groupApi}
                renderMarkdown={renderReport}
                pickDirectory={() => treeCtx.uiWorkspace.pickDirectory()}
              />
            );
          }),
        );
      });
      const store = createSessionTreeStore(treeCtx.remote.sessionCollaboration);
      const dialogs = createSessionDialogStore();
      const sessions = treeCtx.sessions as unknown as ISessions;
      const messengerApi = remoteCtx.remote.sessionMessenger as Api | undefined;
      const policyApi: SessionPolicyApi | undefined = messengerApi
        && typeof messengerApi.sessionPolicyView === 'function'
        && typeof messengerApi.policy === 'function'
        && typeof messengerApi.approveHeld === 'function'
        && typeof messengerApi.rejectHeld === 'function'
        ? {
          sessionPolicyView: id => messengerApi.sessionPolicyView!(id),
          policy: (id, input) => messengerApi.policy!(id, input),
          approveHeld: id => messengerApi.approveHeld!(id),
          rejectHeld: id => messengerApi.rejectHeld!(id),
        }
        : undefined;
      const peerChoices = (): PeerChoice[] => {
        const treeNodes = store.getSnapshot().nodes;
        const listSnapshot = sessions.list?.getSnapshot?.();
        const byId = listSnapshot?.byId ?? {};
        const seen = new Set<string>();
        const choices: PeerChoice[] = [];
        for (const [id, node] of treeNodes) {
          if (node.subagent) continue;
          seen.add(id);
          choices.push({ id, label: node.label, workspace: node.workspace });
        }
        for (const id of listSnapshot?.ids ?? []) {
          if (seen.has(id)) continue;
          const summary = byId[id as keyof typeof byId] as { displayTitle?: string; cwd?: string; origin?: string; blank?: boolean } | undefined;
          if (!summary || summary.origin === 'subagent' || summary.blank) continue;
          seen.add(id);
          choices.push({ id, label: summary.displayTitle || '未命名会话', workspace: summary.cwd ?? null });
        }
        return choices;
      };
      const attention = createSessionAttention();
      treeCtx.inject(['uiSession'], statusCtx => {
        const status = statusCtx.uiSession?.sessionStatus;
        if (status) statusCtx.effect(() => attention.connect(status), 'sessivra: session attention');
      });
      const archiveView = createWorkspaceArchiveSource(treeSlots);
      treeCtx.inject(['inputTriggers', 'workspaces'], mentionCtx => {
        const host = mentionCtx as unknown as { inputTriggers: MentionRegistry; workspaces: { list: { getSnapshot(): ReturnType<Parameters<typeof createSidebarMentionSource>[2]> } } };
        const registry = host.inputTriggers;
        const source = createSidebarMentionSource(sessions, store, () => host.workspaces.list.getSnapshot(), archiveView.getSnapshot);
        mentionCtx.effect(() => compactNativeReferences(registry), 'sessivra: compact native file candidates');
        mentionCtx.effect(() => registry.registerSource(source), 'sessivra: sidebar mention candidates');
      });
      const views = createSessionViews(sessions);
      const referenceDrop = createSessionReferenceDrop();
      const headerViews = createHeaderViews();
      let activeDocStore: DocStore | undefined;
      const docStoreListeners = new Set<() => void>();
      const setActiveDocStore = (next: DocStore | undefined) => {
        if (activeDocStore === next) return;
        activeDocStore = next;
        for (const listener of docStoreListeners) listener();
      };
      const subscribeDocStore = (listener: () => void) => {
        docStoreListeners.add(listener);
        return () => { docStoreListeners.delete(listener); };
      };
      let activeTermStore: TerminalStore | undefined;
      const termStoreListeners = new Set<() => void>();
      const setActiveTermStore = (next: TerminalStore | undefined) => {
        if (activeTermStore === next) return;
        activeTermStore = next;
        for (const listener of termStoreListeners) listener();
      };
      const subscribeTermStore = (listener: () => void) => {
        termStoreListeners.add(listener);
        return () => { termStoreListeners.delete(listener); };
      };
      const sendToSession = async (sessionId: string, prompt: string) => {
        try {
          const result = await sessions.using(
            sessionId as Parameters<ISessions['using']>[0],
            { source: 'sessivraDoc' },
            async reference => {
              const session = reference.binding.session;
              const handle = typeof session.beginSubmission === 'function'
                ? session.beginSubmission({ mode: 'queue', text: prompt, attachments: [] })
                : undefined;
              const sent = await session.prompt([{ type: 'text', text: prompt }], 'queue', undefined, handle?.requestId);
              if (!sent.ok) {
                handle?.abandon();
                return false;
              }
              return true;
            },
          );
          return Boolean(result);
        } catch {
          return false;
        }
      };
      treeCtx.inject(['remote.sessivraDocs'], docCtx => {
        const docsApi = docCtx.remote?.sessivraDocs;
        if (!docsApi) return;
        const docStore = createDocStore(docsApi);
        setActiveDocStore(docStore);
        docCtx.effect(() => () => {
          if (activeDocStore === docStore) setActiveDocStore(undefined);
          docStore.dispose();
        }, 'sessivra: docs store');
        const docSlots = docCtx.slots as unknown as typeof treeSlots;
        docSlots.inject('conversation.session.header.utilities', () =>
          docSlots.register(
            {
              name: 'conversation.session.header.utilities',
              id: 'sessivra-doc-trigger',
              order: 50,
              inject: () => ({ docStore, onActivate: () => activeTermStore?.setActiveRightTab('docs') }),
            },
            DocHeaderTrigger,
          ),
        );
      });
      let requested: { key: number; task?: string; source?: ResolvedMessage } = { key: 0 };
      let showTask: ((id:string) => void) | undefined;
      let searchHistory: ((query: string) => Promise<HistoryResults>) | undefined;
      let openMessage: ((location: MessageLocation) => void) | undefined;
      let memoryApi: SessionMemoryApi | undefined;
      let skillApi: SkillGovernanceApi | undefined;
      let syncImported: ((id: string) => Promise<void>) | undefined;
      let taskAction: { Button: typeof Button; open(location: MessageLocation, signal: AbortSignal): Promise<void> } | undefined;

      // Unified Extension Hub (扩展中心) state & reactive left-sidebar pinning
      const hubListeners = new Set<() => void>();
      let hubLayoutService: { selectPanel(id: MainPanelId | null): void } | undefined;
      let hubPinnedTabs: HubTabId[] = [];
      let hubRequestedTab: HubTabId | undefined;
      let hubImportSelection: { key: number; id?: string } = { key: 0 };
      let hubSnapshot = { pinnedTabs: hubPinnedTabs, requestedTab: hubRequestedTab, revision: 0 };
      let hubTaskApi: (TaskPanelApi & TaskHistoryApi & SessionMemoryApi & SkillGovernanceApi) | undefined;
      let hubTermStore: TerminalStore | undefined;
      let hubImportApi: ImportApi | undefined;
      let hubImportCatalog: ReturnType<typeof createImportCatalogState> | undefined;
      let hubLoadBookmarks: ((sessionId: string, turns: number[]) => Promise<Extract<Awaited<ReturnType<TaskHistoryApi['bookmarkedTurns']>>, { ok: true }>['value']>) | undefined;
      let hubJumpBookmark: ((origin: MessageOrigin) => void) | undefined;
      let hubOpenSession: ((id: string) => void) | undefined;
      let hubOpenOrigin: ((origin: MessageOrigin) => void) | undefined;

      const hubId = 'sessivra-hub' as MainPanelId;
      const pinnedPanelIds: Record<HubTabId, MainPanelId> = {
        skills: 'sessivra-skill-governance' as MainPanelId,
        memory: 'sessivra-memory-library' as MainPanelId,
        cli: 'sessivra-local-cli' as MainPanelId,
        terminals: 'sessivra-terminals' as MainPanelId,
        import: 'sessivra-import' as MainPanelId,
        bookmarks: 'sessivra-bookmarks' as MainPanelId,
      };

      const notifyHub = () => {
        hubSnapshot = {
          pinnedTabs: [...hubPinnedTabs],
          requestedTab: hubRequestedTab,
          revision: hubSnapshot.revision + 1,
        };
        for (const fn of hubListeners) fn();
      };
      const subscribeHub = (fn: () => void) => {
        hubListeners.add(fn);
        return () => { hubListeners.delete(fn); };
      };
      const getHubSnapshot = () => hubSnapshot;

      function MountedSkillsModule({ api: panelApi, currentSession }: { api: SkillGovernanceApi & TaskPanelApi; currentSession?: string }) {
        const [participants, setParticipants] = React.useState<GovernanceSessionOption[]>([]);
        React.useEffect(() => {
          let active = true;
          void panelApi.participants().then(res => {
            if (active && res.ok) setParticipants(res.value);
          }).catch(() => {});
          return () => { active = false; };
        }, [panelApi]);
        return <SkillGovernancePanel api={panelApi} sessions={participants} initialSession={currentSession} />;
      }

      const renderHubModule = (tab: HubTabId, currentSession?: string): React.ReactNode => {
        if (tab === 'skills' && hubTaskApi) {
          return <MountedSkillsModule api={hubTaskApi} currentSession={currentSession} />;
        }
        if (tab === 'memory' && hubTaskApi) {
          return (
            <MemoryLibrary
              api={hubTaskApi}
              sessions={async () => {
                const result = await hubTaskApi!.participants();
                if (!result.ok) throw new Error(result.error.message);
                return result.value.filter(row => row.memoryEligible);
              }}
              open={id => hubOpenSession?.(id)}
              jump={origin => hubOpenOrigin?.(origin)}
            />
          );
        }
        if (tab === 'cli' && hubTaskApi) {
          return <LocalCliPage api={hubTaskApi} />;
        }
        if (tab === 'terminals' && hubTermStore) {
          return (
            <TerminalHostsPage
              store={hubTermStore}
              onOpenWorkbench={() => {
                hubTermStore?.setOpen(true);
                hubLayoutService?.selectPanel(null);
              }}
              onOpenHostManager={() => openHubModule('terminals')}
            />
          );
        }
        if (tab === 'import' && hubImportApi && hubImportCatalog) {
          return (
            <ImportPanel
              key={hubImportSelection.key}
              api={hubImportApi}
              archiveId={hubImportSelection.id}
              catalog={hubImportCatalog}
              pickDirectory={() => treeCtx.uiWorkspace.pickDirectory()}
              back={() => openHubModule('import')}
              open={async id => {
                await syncImported?.(id);
                await sessions.refresh();
                treeCtx.uiWorkspace.openSession(id as Parameters<typeof treeCtx.uiWorkspace.openSession>[0]);
              }}
            />
          );
        }
        if (tab === 'bookmarks' && hubLoadBookmarks && hubJumpBookmark) {
          return <BookmarkLibrary load={hubLoadBookmarks} jump={hubJumpBookmark} Menu={Menu} />;
        }
        return <p style={{ padding: 12, fontSize: 13 }}>正在初始化「{hubTabLabels[tab]}」…</p>;
      };

      const hubTabIcon = (tab: HubTabId, size: number) => {
        if (tab === 'terminals') {
          return (
            <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2.5" />
              <path d="m7 9 3.5 3L7 15M12.5 15h4.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          );
        }
        if (tab === 'import') {
          return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/></svg>;
        }
        if (tab === 'memory') {
          return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/></svg>;
        }
        if (tab === 'bookmarks') {
          return <svg width={size} height={size} viewBox={`-1 -1 ${bookmarkFish.width + 2} ${bookmarkFish.height + 2}`} fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d={bookmarkFish.path}/></svg>;
        }
        if (tab === 'cli') {
          return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="m8 10 3 2.5L8 15M12.5 15h3.5"/></svg>;
        }
        return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 3 5 6v5c0 4.8 3 8.4 7 10 4-1.6 7-5.2 7-10V6z"/></svg>;
      };

      let mountedHubEntry: { disposeSidebar: () => void; disposeMain: () => void } | undefined;
      const mountedPinnedEntries = new Map<HubTabId, { disposeSidebar: () => void; disposeMain: () => void }>();

      const handleHubPinChange = (tab: HubTabId, pinned: boolean) => {
        const set = new Set(hubPinnedTabs);
        if (pinned) set.add(tab);
        else set.delete(tab);
        hubPinnedTabs = ALL_HUB_TABS.filter(t => set.has(t));
        syncHubSlots();
        if (pinned) {
          hubLayoutService?.selectPanel(pinnedPanelIds[tab]);
        } else {
          hubRequestedTab = tab;
          notifyHub();
          hubLayoutService?.selectPanel(hubId);
        }
        void hubTaskApi?.setHubTabPinned?.({ tab, pinned }).catch(() => {});
      };

      const syncHubSlots = () => {
        if (!hubLayoutService) return;
        const pinnedSet = new Set(hubPinnedTabs);

        // Dispose unpinned individual entries first so IDs never collide
        for (const [tab, handles] of mountedPinnedEntries) {
          if (!pinnedSet.has(tab)) {
            handles.disposeSidebar();
            handles.disposeMain();
            mountedPinnedEntries.delete(tab);
          }
        }

        // Register/dispose aggregate Extension Hub (auto-hides when all 6 are pinned out)
        if (hubPinnedTabs.length < ALL_HUB_TABS.length) {
          if (!mountedHubEntry) {
            const disposeSidebar = treeSlots.register(
              { name: 'sidebar.panellist', id: hubId, order: 21, label: () => extensionHubTitle },
              ({ size }: { size: number }) => (
                <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>
                </svg>
              ),
            );
            const disposeMain = treeSlots.register({ name: 'main', key: hubId }, function MountedHub(props: { useSessions: UseSessions }) {
              const currentSession = props.useSessions(s => Object.values(s.byId).find(row => row.retainedBy.mainView)?.id);
              const snap = React.useSyncExternalStore(subscribeHub, getHubSnapshot, getHubSnapshot);
              return (
                <ExtensionHubPanel
                  pinnedTabs={snap.pinnedTabs}
                  requestedTab={snap.requestedTab}
                  onPinChange={handleHubPinChange}
                  renderModule={tab => renderHubModule(tab, currentSession)}
                />
              );
            });
            mountedHubEntry = { disposeSidebar, disposeMain };
          }
        } else if (mountedHubEntry) {
          mountedHubEntry.disposeSidebar();
          mountedHubEntry.disposeMain();
          mountedHubEntry = undefined;
        }

        // Register newly pinned individual left-sidebar entries
        hubPinnedTabs.forEach((tab, idx) => {
          if (mountedPinnedEntries.has(tab)) return;
          const panelKey = pinnedPanelIds[tab];
          const disposeSidebar = treeSlots.register(
            { name: 'sidebar.panellist', id: panelKey, order: 21.1 + idx * 0.1, label: () => hubTabLabels[tab] },
            ({ size }: { size: number }) => hubTabIcon(tab, size),
          );
          const disposeMain = treeSlots.register({ name: 'main', key: panelKey }, function MountedPinned(props: { useSessions: UseSessions }) {
            const currentSession = props.useSessions(s => Object.values(s.byId).find(row => row.retainedBy.mainView)?.id);
            React.useSyncExternalStore(subscribeHub, getHubSnapshot, getHubSnapshot);
            return (
              <PinnedModuleShell tab={tab} onUnpin={t => handleHubPinChange(t, false)}>
                {renderHubModule(tab, currentSession)}
              </PinnedModuleShell>
            );
          });
          mountedPinnedEntries.set(tab, { disposeSidebar, disposeMain });
        });

        notifyHub();
      };

      const openHubModule = (tab: HubTabId, opts?: { archiveId?: string }) => {
        if (tab === 'import') {
          hubImportSelection = { key: hubImportSelection.key + 1, id: opts?.archiveId };
        }
        if (hubPinnedTabs.includes(tab)) {
          notifyHub();
          hubLayoutService?.selectPanel(pinnedPanelIds[tab]);
        } else {
          hubRequestedTab = tab;
          notifyHub();
          hubLayoutService?.selectPanel(hubId);
        }
      };

      treeCtx.inject(['layout'], layoutCtx => {
        hubLayoutService = layoutCtx.layout;
        syncHubSlots();
        const disposeSidebarDrag = installSidebarPinInteractions({
          getPinnedTabs: () => hubPinnedTabs,
          onUnpin: t => handleHubPinChange(t, false),
        });
        layoutCtx.effect(() => () => {
          disposeSidebarDrag();
          hubLayoutService = undefined;
          mountedHubEntry?.disposeSidebar();
          mountedHubEntry?.disposeMain();
          mountedHubEntry = undefined;
          for (const handles of mountedPinnedEntries.values()) {
            handles.disposeSidebar();
            handles.disposeMain();
          }
          mountedPinnedEntries.clear();
        }, 'sessivra: extension hub layout');
      });

      const SessionViewsWithDocs = (props: Omit<Parameters<typeof SessionViews>[0], 'docStore' | 'termStore' | 'openTermHosts' | 'skillApi' | 'openSkillGovernance' | 'memoryApi'>) => {
        const docStore = React.useSyncExternalStore(subscribeDocStore, () => activeDocStore, () => activeDocStore);
        const termStore = React.useSyncExternalStore(subscribeTermStore, () => activeTermStore, () => activeTermStore);
        React.useSyncExternalStore(subscribeHub, getHubSnapshot, getHubSnapshot);
        return (
          <SessionViews
            {...props}
            docStore={docStore}
            termStore={termStore}
            memoryApi={memoryApi}
            skillApi={skillApi}
            openSkillGovernance={() => openHubModule('skills')}
            openTermHosts={() => openHubModule('terminals')}
          />
        );
      };

      treeCtx.inject(['remote.sessivraTerminals', 'layout'], termCtx => {
        const termApi = termCtx.remote?.sessivraTerminals;
        if (!termApi) return;
        const termStore = createTerminalStore(termApi);
        hubTermStore = termStore;
        setActiveTermStore(termStore);
        notifyHub();
        termCtx.effect(() => () => {
          if (hubTermStore === termStore) hubTermStore = undefined;
          if (activeTermStore === termStore) setActiveTermStore(undefined);
          termStore.dispose();
          notifyHub();
        }, 'sessivra: terminal store');
        const termSlots = termCtx.slots as unknown as typeof treeSlots;
        termSlots.inject('conversation.session.header.utilities', () =>
          termSlots.register(
            { name: 'conversation.session.header.utilities', id: 'sessivra-term-trigger', order: 48, inject: () => ({ termStore }) },
            TerminalHeaderTrigger,
          ),
        );
      });

      treeCtx.inject(['remote.sessivraImport', 'layout'], importCtx => {
        const catalog = createImportCatalogState();
        const api = importCtx.remote.sessivraImport;
        hubImportApi = api;
        hubImportCatalog = catalog;
        notifyHub();
        syncImported = async id => {
          if (!isImportedSession(id) || typeof api.syncSession !== 'function') return;
          const res = await api.syncSession(id).catch(() => null);
          if (res?.ok && res.value.updated) await sessions.refresh();
        };
        importCtx.effect(() => () => {
          syncImported = undefined;
          if (hubImportApi === api) {
            hubImportApi = undefined;
            hubImportCatalog = undefined;
            notifyHub();
          }
        });
        treeSlots.inject('sidebar.workspaces.session.menu.item', () => treeSlots.register({
          name: 'sidebar.workspaces.session.menu.item', id: 'sessivra-import-archive', order: 500,
        }, ({ sessionId, useMenuOpenState }: { sessionId: string; useMenuOpenState: () => readonly [boolean, (open: boolean) => void] }) => {
          const [, setOpen] = useMenuOpenState();
          if (!/^sessivra-import-[a-f0-9]{32}$/.test(sessionId)) return null;
          return <>
            <MenuItemButton onSelect={() => { setOpen(false); void syncImported?.(sessionId); }}>同步外部新消息</MenuItemButton>
            <MenuItemButton onSelect={() => { setOpen(false); openHubModule('import', { archiveId: sessionId }); }}>查看导入原档</MenuItemButton>
          </>;
        }));
      });
      treeCtx.inject(['remote.sessivraTaskPanel','layout'], panelCtx => {
        const panelId = 'sessivra-tasks' as MainPanelId;
        const listeners = new Set<()=>void>();
        const api = panelCtx.remote.sessivraTaskPanel;
        memoryApi = api;
        skillApi = api;
        hubTaskApi = api;
        panelCtx.effect(() => () => {
          memoryApi = undefined;
          skillApi = undefined;
          if (hubTaskApi === api) hubTaskApi = undefined;
          notifyHub();
        });
        const show = (selection: Omit<typeof requested, 'key'>) => {
          requested = { key: requested.key + 1, ...selection };
          panelCtx.layout.selectPanel(panelId);
          for (const notify of listeners) notify();
        };
        showTask = id => show({ task: id });
        const locateMessage = async (location: MessageLocation, expected = '') => {
          const result = await api.locateMessage(location, expected);
          if (!result.ok) throw new Error(result.error.message);
          return result.value;
        };
        const navigator = createMessageNavigator(sessions, target => panelCtx.uiWorkspace.openSession(target), locateMessage);
        searchHistory = async query => {
          const result = await api.searchHistory(query);
          if (!result.ok) throw new Error(result.error.message);
          return result.value;
        };
        openMessage = location => { void navigator.jump(location); };
        taskAction = { Button, async open(location, signal) {
          const source = await locateMessage(location);
          signal.throwIfAborted();
          navigator.dismiss();
          show({ source });
        } };
        panelCtx.effect(() => () => { showTask=undefined; searchHistory=undefined; openMessage=undefined; taskAction=undefined; navigator.dismiss(); });
        const panelSlots = panelCtx.slots as unknown as typeof treeSlots;
        const loadBookmarks = async (sessionId: string, turns: number[]) => {
          const result = await api.bookmarkedTurns(sessionId, turns);
          if (!result.ok) throw new Error(result.error.message);
          return result.value;
        };
        const jumpBookmark = ({ sessionId, seq, messageId }: MessageOrigin) => { void navigator.jump({ sessionId, seq }, messageId, true); };
        hubLoadBookmarks = loadBookmarks;
        hubJumpBookmark = jumpBookmark;
        hubOpenSession = id => panelCtx.uiWorkspace.openSession(id as Parameters<typeof panelCtx.uiWorkspace.openSession>[0]);
        hubOpenOrigin = origin => { void navigator.jump({ sessionId: origin.sessionId, seq: origin.seq }, origin.messageId); };
        notifyHub();
        void api?.hubLayoutView?.()?.then(res => {
          if (res.ok) {
            hubPinnedTabs = ALL_HUB_TABS.filter(t => res.value.pinnedTabs.includes(t));
            syncHubSlots();
          }
        }).catch(() => {});
        panelCtx.inject(['inputTriggers'], mentionCtx => {
          const cli = createCliMentionSource(async () => {
            if (typeof api.cliChatStatuses === 'function') {
              const statuses = await api.cliChatStatuses();
              if (statuses.ok) return statuses.value;
            }
            const result = await api.cliChatProviders();
            return result.ok ? result.value : [];
          });
          const slash = createCliSlashSource(async sessionId => {
            if (typeof api.cliSessionConfig !== 'function') return null;
            const result = await api.cliSessionConfig(sessionId);
            return result.ok ? result.value : null;
          });
          const registry = (mentionCtx as unknown as { inputTriggers: MentionRegistry }).inputTriggers;
          mentionCtx.effect(() => registry.registerSource(cli), 'sessivra: CLI chat mentions');
          mentionCtx.effect(() => registry.registerSource(slash), 'sessivra: CLI slash commands');
          const source = createBookmarkMentionSource(loadBookmarks, async (origin, turn) => {
            const result = await api.bookmarkReference(origin, turn);
            if (!result.ok) throw new Error(result.error.message);
            return result.value;
          });
          const { inputTriggers } = mentionCtx as unknown as { inputTriggers: { registerSource(value: typeof source): () => void } };
          mentionCtx.effect(() => {
            const dispose = inputTriggers.registerSource(source);
            const warm = () => { void source.warm(); };
            const timer = window.setTimeout(warm, 800);
            window.addEventListener(turnBookmarksChanged, warm);
            window.addEventListener('storage', warm);
            return () => { clearTimeout(timer); window.removeEventListener(turnBookmarksChanged, warm); window.removeEventListener('storage', warm); dispose(); };
          }, 'sessivra: bookmark mentions');
        });
        panelCtx.inject(['uiConversation'], textCtx => {
          const { uiConversation } = textCtx as unknown as { uiConversation: { userText: { register(rule: typeof bookmarkUserText | typeof cliUserText): () => void } } };
          textCtx.effect(() => uiConversation.userText.register(cliUserText), 'sessivra: display sent CLI selection');
          panelSlots.inject('conversation.user.text.node', () => panelSlots.register({
            name: 'conversation.user.text.node', key: cliUserText.id, priority: 100,
          }, ({ node }: { node: { data: { label: string } } }) =>
            <strong>{node.data.label}</strong>));
          textCtx.effect(() => uiConversation.userText.register(bookmarkUserText), 'sessivra: display sent bookmark references');
          panelSlots.inject('conversation.user.text.node', () => panelSlots.register({
            name: 'conversation.user.text.node', key: bookmarkUserText.id, priority: 100,
          }, ({ node }: { node: { data: SentBookmark } }) =>
            <SentBookmarkChip quote={node.data} jump={jumpBookmark} locateLegacy={async quote => {
              const result = await api.locateLegacyBookmark(quote);
              if (!result.ok) throw new Error(result.error.message);
              return result.value;
            }}/>));
        });
        panelSlots.inject('shell.overlay', () => panelSlots.register({
          name: 'shell.overlay', id: 'sessivra-message-origin',
          inject: () => ({ navigator, Button }),
        }, MessageJumpNotice));
        panelSlots.inject('conversation.session.header.actions', () => panelSlots.register({
          name: 'conversation.session.header.actions', id: 'sessivra-cli-header-controls',
        }, ({ sessionId }: { sessionId: string }) => <CliSessionControls sessionId={sessionId} api={api}/>));
        panelSlots.inject('sidebar.panellist', () => panelSlots.register({
          name:'sidebar.panellist', id:panelId, order:20, label:()=>taskPanelTitle,
        }, ({size}:{size:number}) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m3 6 2 2 4-5M12 6h9M3 14l2 2 4-5M12 14h9M12 20h9"/></svg>));
        panelSlots.inject('main', () => panelSlots.register({ name:'main', key:panelId }, function Mounted(props: {useSessions: UseSessions}) {
          const current = props.useSessions(s=>Object.values(s.byId).find(row=>row.retainedBy.mainView)?.id);
          const selection = React.useSyncExternalStore(listener=>{listeners.add(listener);return()=>{listeners.delete(listener);};},()=>requested);
          React.useEffect(() => () => {
            if (requested === selection && selection.source) requested = { key: selection.key + 1 };
          }, [selection]);
          const initialSession = selection.source ? selection.source.child?.parentSessionId ?? selection.source.origin.sessionId : current;
          return <TaskPanel key={selection.key} initialSession={initialSession} initialTask={selection.task} source={selection.source}
            sessionAttention={<SessionAttention attention={attention} tree={store} useSessions={props.useSessions} select={target => panelCtx.uiWorkspace.openSession(target)}/>}
            openOrigin={origin => { void navigator.jump({ sessionId: origin.sessionId, seq: origin.seq }, origin.messageId); }}
            api={api} renderMarkdown={renderReport} open={id=>{
            const node=store.getSnapshot().nodes.get(id);
            if(node?.subagent && !node.openable) throw new Error('会话当前不可打开');
            panelCtx.uiWorkspace.openSession((node?.subagent ? {parentSessionId:node.parentId,childSessionId:id,mode:node.subagentMode} : id) as Parameters<typeof treeCtx.uiWorkspace.openSession>[0]);
          }}/>;
        }));
      });
      treeSlots.inject('conversation.session.header.actions', () => wireHeaderViews(treeCtx.slots, headerViews));
      treeSlots.inject('conversation.input.overlay', () => treeSlots.register({
        name: 'conversation.input.overlay', id: 'sessivra-reference-drop',
        inject: (sessionId: Parameters<ISessions['binding']>[0]) => {
          const binding = sessions.binding(sessionId);
          if (!binding) throw new Error('会话输入框尚未就绪');
          return { referenceDrop, sessionInput: treeCtx.conversation.input.for(binding.ctx) };
        },
      }, SessionReferenceDropInput));
      treeCtx.effect(() => () => views.dispose(), 'sessivra: session views');
      treeSlots.inject('shell.overlay', () => treeSlots.register({
        name: 'shell.overlay', id: 'sessivra-session-views',
        children: { 'sessivra.conversation.pane': { kind: 'single', scope: 'session' }, 'sessivra.conversation.header': { kind: 'single', scope: 'session' } },
        inject: () => ({ views, store, referenceDrop, headerViews, sendToSession, Menu, fish: bookmarkFish, memoryApi, selectSession: (target: Parameters<typeof treeCtx.uiWorkspace.openSession>[0]) => treeCtx.uiWorkspace.openSession(target), startSession: () => treeCtx.uiWorkspace.startSession() }),
      }, SessionViewsWithDocs));
      treeSlots.inject('sessivra.conversation.pane', () => treeSlots.register({ name: 'sessivra.conversation.pane' }, SessionViewContent));
      treeSlots.inject('sessivra.conversation.header', () => mirrorNativePaneHeader(treeCtx.slots));
      const openSession = (session: import('./collaboration.js').TreeSession) => {
        if (session.subagent && !session.openable) return;
        const target = (session.subagent
          ? { parentSessionId: session.parentId, childSessionId: session.id, mode: session.subagentMode }
          : session.id) as Parameters<typeof treeCtx.uiWorkspace.openSession>[0];
        if (!session.subagent && syncImported && isImportedSession(session.id)) {
          void syncImported(session.id).finally(() => { treeCtx.uiWorkspace.openSession(target); });
          return;
        }
        treeCtx.uiWorkspace.openSession(target);
      };
      treeCtx.effect(() => () => store.dispose(), 'session-messenger: native tree');
      treeCtx.effect(() => () => dialogs.dispose(), 'session-messenger: session dialogs');
      treeSlots.inject('shell.overlay', () => treeSlots.register({
        name: 'shell.overlay', id: 'sessivra-session-dialogs', inject: () => ({ dialogs }),
      }, SessionDialogOutlet));
      treeSlots.inject('shell.overlay', () => treeSlots.register({
        name: 'shell.overlay', id: 'sessivra-team-search', inject: () => ({ store, openSession, searchHistory, openMessage, taskAction, hooks: { archiveFilter: archiveView } }),
      }, NativeTeamSearch));
      treeSlots.inject('conversation.composer', () => treeSlots.register({
        // Chain seats use ascending priority; the native read-only entry is -10.
        name: 'conversation.composer', id: 'sessivra-parent-unavailable', priority: -20,
        select: selectParentUnavailable, inject: () => ({ store, openSession, Button }),
      }, ParentUnavailableComposer));
      if (policyApi) {
        const policyDialogKey = Symbol('sessivra-session-policy-modal');
        treeSlots.inject('sidebar.workspaces.session.menu.item', () => treeSlots.register({
          name: 'sidebar.workspaces.session.menu.item', id: 'sessivra-session-policy', order: 490,
        }, ({ sessionId, useMenuOpenState }: { sessionId: string; useMenuOpenState: () => readonly [boolean, (open: boolean) => void] }) => {
          const [, setOpen] = useMenuOpenState();
          if (typeof MenuItemButton !== 'function') return null;
          const node = store.getSnapshot().nodes.get(sessionId);
          if (node?.subagent) return null;
          const listSummary = sessions.list?.getSnapshot?.().byId?.[sessionId as keyof ReturnType<ISessions['list']['getSnapshot']>['byId']] as { displayTitle?: string } | undefined;
          const label = node?.label || listSummary?.displayTitle || '未命名会话';
          return (
            <MenuItemButton
              onSelect={() => {
                setOpen(false);
                dialogs.show(
                  policyDialogKey,
                  <SessionPolicyModal
                    sessionId={sessionId}
                    sessionLabel={label}
                    api={policyApi}
                    peerChoices={peerChoices()}
                    Modal={Modal}
                    Button={Button}
                    onClose={() => dialogs.hide(policyDialogKey)}
                    onSaved={() => void store.refresh()}
                  />,
                );
              }}
            >
              通信与收件设置
            </MenuItemButton>
          );
        }));
      }
      treeSlots.inject('sidebar.workspaces.session.row.action', () => treeSlots.register({
        name: 'sidebar.workspaces.session.row.action', id: 'messenger-session-children', order: 300,
        inject: () => ({
          store, openTask:(id:string)=>showTask?.(id),
          controls: { Menu, Modal, Button },
          dialogs,
          policyApi,
          peerChoices,
          sessionActions: {
            rename: async (id, title) => {
              const result = await sessions.using(id as Parameters<ISessions['using']>[0], { source: 'workspaceOperation' }, reference => reference.binding.session.rename(title));
              if (!result.ok) throw new Error(result.error.message);
            },
            pin: (id, pinned) => pinned ? treeCtx.uiWorkspace.pinSession(id as Parameters<typeof treeCtx.uiWorkspace.pinSession>[0]) : treeCtx.uiWorkspace.unpinSession(id as Parameters<typeof treeCtx.uiWorkspace.unpinSession>[0]),
            archive: id => treeCtx.uiWorkspace.archiveSession(id as Parameters<typeof treeCtx.uiWorkspace.archiveSession>[0]),
          } satisfies SessionActions,
          openSession,
        }),
      }, NativeSessionTreeHost));
    });
    remoteCtx.inject(['inputTriggers'], triggerCtx => {
      const inputTriggers = (triggerCtx as unknown as { inputTriggers: { registerSource(source: ReturnType<typeof createLegacyRecipientSource>): () => void } }).inputTriggers;
      // This empty source exists solely to migrate pre-upgrade draft chips.
      triggerCtx.effect(() => inputTriggers.registerSource(createLegacyRecipientSource()), 'session-messenger: legacy draft codec');
    });
  });
}
