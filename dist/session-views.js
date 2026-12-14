import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { MAIN_PANE, mainLayout, paneIds, dockPane, removePane, resizeSplit, splitGeometry, nearestEdge, edgePreview } from './split-layout.js';
import { CompactHeaders } from './compact-headers.js';
import { promotePane } from './split-layout.js';
import { DocPane } from './doc-pane.js';
import { TerminalWorkbench } from './terminal-workbench.js';
import { TermIconButton, TermIcons } from './terminal-ui-primitives.js';
import { terminalStyles } from './terminal-styles.js';
import { mountTurnBookmarks } from './turn-bookmarks.js';
import { mountSessionMemory } from './session-memory-card.js';
import { mountSkillTurnReceipts } from './skill-turn-card.js';
// Reuse the same content factory as the Host's embedded subagent chat. Each
// occurrence inherits the explicit SessionProvider, including its composer.
export function SessionViewContent(props) {
    const session = props.useSession(value => value);
    const conversation = props.useConversation(value => value);
    const blank = props.useSessions(value => value.byId[props.sessionId]?.blank);
    const active = conversation.activeTargets.size > 0 || (!session.blank && !session.awaitingFirstTurn) || session.running;
    const pending = session.subagent?.address.mode === 'continuable' && session.subagent.parentAvailable === undefined;
    const settling = (!active && session.openState === 'loading' && blank !== true) || pending;
    const hero = !active && (session.openState === 'open' || blank === true);
    return _jsx(_Fragment, { children: props.renderFactorySlot('conversation.content', { variant: 'embedded', phase: settling ? 'settling' : hero ? 'hero' : 'active', hero }) });
}
export function createSessionViews(sessions) {
    let snapshot = [];
    const listeners = new Set();
    const emit = () => { for (const listener of listeners)
        listener(); };
    const close = (id) => {
        const removed = snapshot.find(pane => pane.id === id);
        snapshot = snapshot.filter(pane => pane.id !== id);
        removed?.reference.release();
        emit();
    };
    return {
        getSnapshot: () => snapshot,
        subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
        open(target, label) {
            const id = typeof target === 'string' ? target : target.childSessionId;
            if (snapshot.some(pane => pane.id === id))
                return id;
            const reference = sessions.retain(target, { source: 'sessivraView' });
            snapshot = [...snapshot, { id, label, reference, ready: false }];
            emit();
            void reference.ready.then(() => {
                snapshot = snapshot.map(pane => pane.reference === reference ? { ...pane, ready: true } : pane);
                emit();
            }, () => {
                snapshot = snapshot.map(pane => pane.reference === reference ? { ...pane, error: '会话打开失败，请关闭后重新打开' } : pane);
                emit();
            });
            return id;
        },
        close,
        dispose() { const old = snapshot; snapshot = []; old.forEach(pane => pane.reference.release()); emit(); listeners.clear(); },
    };
}
const noopSubscribe = () => () => { };
const emptyDocState = undefined;
const emptyTermState = undefined;
const styles = `
[data-sessivra-views]{display:flex!important;flex-direction:column;position:relative!important;min-height:0;isolation:isolate;overflow:hidden}
[data-sessivra-views]>[data-conversation-content]{position:absolute!important;left:var(--sessivra-main-left,0px)!important;top:var(--sessivra-main-top,0px)!important;width:var(--sessivra-main-width,100%)!important;height:var(--sessivra-main-height,0px)!important;min-width:0!important;min-height:0!important;max-width:none!important;box-sizing:border-box;z-index:1;overflow:hidden}
[data-sessivra-views][data-sessivra-split=true] [data-sessivra-main-header]{position:absolute!important;left:var(--sessivra-main-left,0px);top:var(--sessivra-header-top,0px);width:var(--sessivra-main-width,100%);min-width:0;box-sizing:border-box;z-index:4}
[data-sessivra-visible=true]{background:var(--dsw-alias-interactive-bg-hover)!important}
/* DSH rc.1's native TurnNavigator owns the outline, previews and history jumps. */
@container (width >= 112px){
  [data-conversation-scroll] .SNx2jG_slot>.SNx2jG_frame{display:block;left:2px;right:auto;width:14px}
}
[data-conversation-scroll] .SNx2jG_mark::before{left:0;right:auto;width:12px;transform-origin:left center}
[data-conversation-scroll] .SNx2jG_mark:focus-visible::after{width:14px;inset:0}
[data-conversation-scroll] .SNx2jG_frame>.SNx2jG_preview{left:calc(100% + 6px);right:auto;width:min(300px,calc(100cqw - 8px))}
.sessivra-pane:focus-visible,.sessivra-pane-close:focus-visible,.sessivra-divider:focus-visible{outline:2px solid var(--dsw-focus-ring-color);outline-offset:-2px}
.sessivra-canvas{flex:1;min-height:0;min-width:0;position:relative;pointer-events:none;z-index:2}
.sessivra-pane{position:absolute;box-sizing:border-box;min-width:0;min-height:0;display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l2);overflow:hidden;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);pointer-events:auto}
.sessivra-pane-header{position:relative;flex:none;min-width:0;min-height:40px;cursor:grab}
.sessivra-pane-native-header{min-width:0}
.sessivra-pane-header>.sessivra-pane-close{position:absolute;right:clamp(0px,calc(100% - 28px),8px);top:10px;width:min(28px,100%)}
.sessivra-pane-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;font-size:13px;font-weight:500}
.sessivra-pane-close{display:flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;padding:0;border:0;border-radius:var(--dsw-radius-sm,4px);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.sessivra-pane-close:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.sessivra-pane-body{display:flex;flex:1;min-height:0;min-width:0;flex-direction:column}
.sessivra-views-notice{position:absolute;top:8px;right:8px;z-index:6;pointer-events:auto;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:8px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px}
.sessivra-divider{position:absolute;pointer-events:auto;background:var(--dsw-alias-border-l2);touch-action:none;user-select:none;z-index:3}
.sessivra-divider[data-axis=x]{cursor:col-resize}.sessivra-divider[data-axis=y]{cursor:row-resize}
.sessivra-divider:hover,.sessivra-divider:focus-visible,.sessivra-divider[data-resizing=true]{background:var(--dsw-focus-ring-color)}
.sessivra-drop-preview{position:absolute;z-index:5;pointer-events:none;border:3px solid #3b82f6;box-sizing:border-box;background:transparent;border-radius:4px;box-shadow:0 0 0 1px rgb(59 130 246 / 20%)}
`;
const position = (rect) => ({ left: rect.x, top: rect.y, width: rect.width, height: rect.height });
// Flatten the split tree into stable sibling occurrences. Reparenting a pane in
// the layout changes only its geometry, never its React parent or draft DOM.
// Native main content stays mounted under its original Host-owned parent.
export function SessionViews(props) {
    const panes = useSyncExternalStore(props.views.subscribe, props.views.getSnapshot, props.views.getSnapshot);
    useSyncExternalStore(props.store.subscribe, props.store.getSnapshot, props.store.getSnapshot);
    const docSnap = useSyncExternalStore(props.docStore ? props.docStore.subscribe : noopSubscribe, props.docStore ? props.docStore.getSnapshot : () => emptyDocState, props.docStore ? props.docStore.getSnapshot : () => emptyDocState);
    const termSnap = useSyncExternalStore(props.termStore ? props.termStore.subscribe : noopSubscribe, props.termStore ? props.termStore.getSnapshot : () => emptyTermState, props.termStore ? props.termStore.getSnapshot : () => emptyTermState);
    const listedCurrent = props.useSessions(list => Object.values(list.byId).find(row => (row.retainedBy.mainView ?? 0) > 0)?.id);
    const [nativeCurrent, setNativeCurrent] = useState();
    const current = listedCurrent ?? nativeCurrent;
    const currentSessionCwd = props.useSessions(list => {
        if (!current)
            return undefined;
        const sid = current;
        const row = list.byId[sid];
        const proj = (row?.projectionValues ?? list.projectionsBySession?.[sid]?.values);
        const wd = proj?.workingDirectory;
        return typeof wd === 'string' && wd ? wd : row?.cwd;
    });
    const panel = props.usePanelInfo(info => info.activePanelId);
    const [host, setHost] = useState();
    const { fish, memoryApi, skillApi, openSkillGovernance, sendToSession } = props;
    useEffect(() => host && fish && panel === null ? mountTurnBookmarks(host, fish) : undefined, [host, fish, panel]);
    useEffect(() => host && memoryApi && panel === null ? mountSessionMemory(host, memoryApi) : undefined, [host, memoryApi, panel]);
    useEffect(() => host && skillApi && panel === null
        ? mountSkillTurnReceipts(host, skillApi, {
            onOpenGovernance: openSkillGovernance,
            onRequestFix: sendToSession ? (sid, text) => { void sendToSession(sid, text); } : undefined,
        })
        : undefined, [host, skillApi, openSkillGovernance, sendToSession, panel]);
    const [canvas, setCanvas] = useState(null);
    const [size, setSize] = useState({ width: 0, height: 0, x: 0, y: 0, header: 0 });
    const [layout, setLayout] = useState(mainLayout);
    const [notice, setNotice] = useState('');
    const [preview, setPreview] = useState();
    const drag = useRef({ consumed: false });
    const resize = useRef();
    const docResize = useRef();
    const pointerDock = useRef();
    const suppressClick = useRef(0);
    const splitSerial = useRef(0);
    const promotion = useRef();
    const [promoting, setPromoting] = useState();
    useEffect(() => {
        props.docStore?.setSession(current);
    }, [props.docStore, current]);
    const treeNodeCwd = current ? props.store.getSnapshot().nodes.get(current)?.workspace ?? undefined : undefined;
    const resolvedTermCwd = currentSessionCwd ?? treeNodeCwd;
    useEffect(() => {
        if (!props.termStore)
            return;
        props.termStore.setContext({ sessionId: current, cwd: resolvedTermCwd });
    }, [props.termStore, current, resolvedTermCwd]);
    const docOpen = Boolean(props.docStore && docSnap?.open && current);
    const termOpen = Boolean(props.termStore && termSnap?.open);
    const bothRightOpen = docOpen && termOpen;
    const activeRight = bothRightOpen
        ? (termSnap?.activeRightTab === 'docs' ? 'doc' : 'term')
        : docOpen
            ? 'doc'
            : termOpen
                ? 'term'
                : null;
    const rightOpen = activeRight !== null;
    const rightFullscreen = (activeRight === 'doc' && Boolean(docSnap?.fullscreen))
        || (activeRight === 'term' && Boolean(termSnap?.fullscreen));
    const rightRatio = activeRight === 'term' ? (termSnap?.widthRatio ?? 0.46) : (docSnap?.widthRatio ?? 0.48);
    const rightGap = rightOpen && !rightFullscreen ? Math.min(6, size.width) : 0;
    const minRight = activeRight === 'term' && size.width >= 560 ? 300 : 240;
    const rightWidth = rightFullscreen
        ? size.width
        : rightOpen && size.width > 0
            ? Math.max(minRight, Math.min(Math.max(minRight, size.width - 240), Math.round((size.width - rightGap) * rightRatio)))
            : 0;
    const chatWidth = rightFullscreen ? 0 : Math.max(0, size.width - rightWidth - rightGap);
    const splitActive = panes.length > 0 || rightOpen;
    const labelFor = (id) => props.store.getSnapshot().nodes.get(id === MAIN_PANE ? current ?? '' : id)?.label ?? panes.find(pane => pane.id === id)?.label ?? '会话';
    const close = (id) => {
        if (id !== MAIN_PANE) {
            props.views.close(id);
            return;
        }
        const replacement = panes.find(pane => pane.ready && !pane.error) ?? panes[0];
        if (!replacement) {
            props.startSession();
            return;
        }
        promotion.current = { closed: current ?? '', replacement: replacement.id };
        setPromoting(replacement.id);
    };
    useEffect(() => {
        if (!promoting || promotion.current?.replacement !== promoting)
            return;
        // Unmount the old occurrence before navigation binds its shared native
        // editor to the main composer. Keep its Session retained throughout.
        const node = props.store.getSnapshot().nodes.get(promoting);
        props.selectSession((node?.subagent ? { parentSessionId: node.parentId, childSessionId: node.id, mode: node.subagentMode } : promoting));
        const timer = window.setTimeout(() => {
            if (promotion.current?.replacement !== promoting)
                return;
            promotion.current = undefined;
            setPromoting(undefined);
            setNotice('会话切换未完成，请重试关闭视图');
        }, 10000);
        return () => window.clearTimeout(timer);
    }, [promoting, props.selectSession, props.store]);
    const geometry = useMemo(() => splitGeometry(layout, chatWidth, size.height), [layout, chatWidth, size.height]);
    const focus = (id) => queueMicrotask(() => [...document.querySelectorAll('[data-sessivra-pane]')].find(element => element.dataset.sessivraPane === id)?.focus());
    const dock = (id, destination, edge) => {
        const source = id === current ? MAIN_PANE : id;
        if (source === destination)
            return;
        if (!paneIds(layout).includes(destination))
            return;
        if (source !== MAIN_PANE) {
            const existing = panes.find(pane => pane.id === source);
            const node = props.store.getSnapshot().nodes.get(source);
            if (!existing && (!node || (node.subagent && !node.openable)))
                return;
            try {
                if (!existing && node)
                    props.views.open((node.subagent ? { parentSessionId: node.parentId, childSessionId: node.id, mode: node.subagentMode } : node.id), node.label);
            }
            catch (error) {
                setNotice(error instanceof Error ? error.message : '无法打开视图');
                return;
            }
        }
        const splitId = `split-${++splitSerial.current}`;
        setLayout(previous => dockPane(previous, source, destination, edge, splitId));
        setNotice('');
        focus(source);
    };
    useEffect(() => {
        let mounted;
        const scan = () => {
            const content = [...document.querySelectorAll('[data-conversation-content]')].find(element => !element.closest('[data-sessivra-pane]') && element.parentElement?.hasAttribute('data-phase'));
            setNativeCurrent(content?.dataset.conversationSession);
            if (mounted?.isConnected && content?.parentElement === mounted)
                return;
            mounted = content?.parentElement ?? undefined;
            setHost(previous => previous === mounted ? previous : mounted);
        };
        const observer = new MutationObserver(scan);
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-conversation-session'] });
        scan();
        return () => observer.disconnect();
    }, []);
    useLayoutEffect(() => {
        if (!host || panel !== null)
            return;
        host.dataset.sessivraViews = 'true';
        return () => {
            delete host.dataset.sessivraViews;
            for (const name of ['left', 'top', 'width', 'height'])
                host.style.removeProperty(`--sessivra-main-${name}`);
        };
    }, [host, panel]);
    useLayoutEffect(() => {
        if (!host || panel !== null)
            return;
        const header = host.querySelector(':scope > [data-slot="conversation.header"] header') ?? host.querySelector(':scope > header');
        host.dataset.sessivraSplit = String(splitActive);
        if (header) {
            header.dataset.sessivraMainHeader = '';
            header.dataset.viewSource = MAIN_PANE;
            header.draggable = panes.length > 0;
        }
        return () => {
            delete host.dataset.sessivraSplit;
            if (header) {
                delete header.dataset.sessivraMainHeader;
                delete header.dataset.viewSource;
                header.removeAttribute('draggable');
            }
        };
    }, [host, panel, panes.length, splitActive, current]);
    useEffect(() => {
        const visible = new Set(panel === null ? [current, ...panes.map(pane => pane.id)] : []);
        const marked = new Set();
        const sync = () => {
            for (const row of document.querySelectorAll('[data-row-key],[data-session-id]')) {
                const id = row.dataset.rowKey?.replace(/^session:/, '') ?? row.dataset.sessionId;
                if (id && visible.has(id)) {
                    if (row.dataset.sessivraVisible !== 'true')
                        row.dataset.sessivraVisible = 'true';
                    marked.add(row);
                }
                else if (marked.delete(row))
                    delete row.dataset.sessivraVisible;
            }
        };
        sync();
        const observer = new MutationObserver(sync);
        observer.observe(document.body, { subtree: true, childList: true });
        return () => { observer.disconnect(); for (const row of marked)
            delete row.dataset.sessivraVisible; };
    }, [current, panes, panel]);
    useLayoutEffect(() => {
        if (!canvas || !host)
            return;
        const measure = () => {
            const rect = canvas.getBoundingClientRect(), outer = host.getBoundingClientRect();
            const next = { width: rect.width, height: rect.height, x: rect.left - outer.left - host.clientLeft, y: rect.top - outer.top - host.clientTop, header: host.querySelector('[data-sessivra-main-header]')?.getBoundingClientRect().height ?? 0 };
            setSize(previous => Object.keys(next).every(key => next[key] === previous[key]) ? previous : next);
        };
        measure();
        const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
        observer?.observe(canvas);
        observer?.observe(host);
        const header = host.querySelector('[data-sessivra-main-header]');
        if (header)
            observer?.observe(header);
        window.addEventListener('resize', measure);
        return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
    }, [canvas, host, panes.length, current]);
    useLayoutEffect(() => {
        if (!host || panel !== null)
            return;
        const rect = geometry.panes.get(MAIN_PANE);
        if (!rect)
            return;
        const header = splitActive ? Math.min(size.header, rect.height) : 0;
        host.style.setProperty('--sessivra-header-top', `${rect.y + size.y}px`);
        for (const [name, value] of Object.entries({ left: rect.x + size.x, top: rect.y + size.y + header, width: rect.width, height: rect.height - header }))
            host.style.setProperty(`--sessivra-main-${name}`, `${value}px`);
        return () => { host.style.removeProperty('--sessivra-header-top'); };
    }, [host, panel, geometry, size.x, size.y, size.header, splitActive]);
    // Close/selection collapse only the removed leaf's parent, not the whole layout.
    useEffect(() => {
        const retained = new Set(panes.map(pane => pane.id));
        setLayout(previous => paneIds(previous).filter(id => id !== MAIN_PANE && !retained.has(id)).reduce((next, id) => removePane(next, id) ?? mainLayout(), previous));
    }, [panes]);
    useLayoutEffect(() => {
        if (current && promotion.current?.replacement === current) {
            setLayout(previous => promotePane(previous, current));
            promotion.current = undefined;
            setPromoting(undefined);
        }
        else if (promotion.current && current !== promotion.current.closed) {
            promotion.current = undefined;
            setPromoting(undefined);
        }
        if (current)
            props.views.close(current);
    }, [current, props.views]);
    useEffect(() => {
        if (!host || !canvas || panel !== null)
            return;
        const hit = (event) => {
            const bounds = canvas.getBoundingClientRect(), x = event.clientX - bounds.left, y = event.clientY - bounds.top;
            const entry = [...geometry.panes].find(([, rect]) => x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height);
            return entry ? { target: entry[0], edge: nearestEdge(entry[1], x, y) } : undefined;
        };
        const composerAt = (event) => {
            const element = document.elementFromPoint?.(event.clientX, event.clientY) ?? (event.target instanceof Element ? event.target : null);
            const composer = element?.closest('[data-composer-card],[data-composer-input]');
            if (!composer || !host.contains(composer))
                return undefined;
            const pane = composer.closest('[data-sessivra-pane]');
            return pane?.dataset.sessivraPane ?? current;
        };
        const place = (source, event) => {
            const target = composerAt(event);
            if (target) {
                const id = source === MAIN_PANE ? current : source;
                const label = id && (props.store.getSnapshot().nodes.get(id)?.label ?? panes.find(pane => pane.id === id)?.label);
                if (!id || !label || !props.referenceDrop.insert(target, id, label))
                    setNotice('当前输入框暂时无法插入引用，请稍后重试');
                else
                    setNotice('');
                return true;
            }
            const location = hit(event);
            if (!location)
                return false;
            dock(source, location.target, location.edge);
            return true;
        };
        const sourceAt = (event) => {
            const element = event.target instanceof Element ? event.target.closest('[data-view-source],[data-session-id],[data-row-key]') : null;
            const id = element?.dataset.viewSource ?? element?.dataset.sessionId ?? element?.dataset.rowKey?.replace(/^session:/, '');
            return id && (id === MAIN_PANE || props.store.getSnapshot().nodes.has(id) || panes.some(pane => pane.id === id)) ? id : undefined;
        };
        const pointerDown = (event) => {
            if (event.button !== 0 || (event.target instanceof Element && event.target.closest('[data-sessivra-doc-pane],[data-sessivra-term-workbench],button:not([data-view-source]),input,select,textarea,[contenteditable=true]')))
                return;
            const source = sourceAt(event);
            pointerDock.current = source ? { source, x: event.clientX, y: event.clientY, overCanvas: false } : undefined;
        };
        const pointerMove = (event) => {
            const active = pointerDock.current;
            if (!active || !(event.buttons & 1) || Math.hypot(event.clientX - active.x, event.clientY - active.y) < 8)
                return;
            const location = hit(event);
            active.overCanvas = Boolean(location);
            if (location && !composerAt(event))
                setPreview(previous => previous?.target === location.target && previous.edge === location.edge ? previous : location);
            else
                setPreview(undefined);
        };
        const pointerUp = (event) => {
            const active = pointerDock.current;
            pointerDock.current = undefined;
            if (!active?.overCanvas || Math.hypot(event.clientX - active.x, event.clientY - active.y) < 8)
                return;
            const location = hit(event);
            if (!location)
                return;
            event.preventDefault();
            suppressClick.current = performance.now() + 200;
            place(active.source, event);
            drag.current = { consumed: true };
            setPreview(undefined);
        };
        const pointerCancel = () => { pointerDock.current = undefined; setPreview(undefined); };
        const click = (event) => { if (performance.now() < suppressClick.current) {
            event.preventDefault();
            event.stopPropagation();
            suppressClick.current = 0;
        } };
        const start = (event) => {
            // A single fast pointer movement can cross straight into the canvas before
            // Windows begins its native drag loop. Keep that gesture in pointer mode;
            // otherwise Electron can lose both drop and dragend. Native sidebar-only
            // drags still take the unchanged Host drag path.
            if (pointerDock.current?.overCanvas) {
                event.preventDefault();
                event.stopPropagation();
                drag.current = { consumed: false };
                return;
            }
            pointerDock.current = undefined;
            const element = event.target instanceof Element ? event.target.closest('[data-view-source],[data-session-id],[data-row-key]') : null;
            const id = element?.dataset.viewSource ?? element?.dataset.sessionId ?? element?.dataset.rowKey?.replace(/^session:/, '');
            drag.current = { source: id && (id === MAIN_PANE || props.store.getSnapshot().nodes.has(id) || panes.some(pane => pane.id === id)) ? id : undefined, consumed: false };
        };
        const over = (event) => {
            if (!drag.current.source)
                return;
            const location = hit(event);
            if (!location) {
                setPreview(undefined);
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            if (event.dataTransfer)
                event.dataTransfer.dropEffect = event.dataTransfer.effectAllowed === 'copy' ? 'copy' : 'move';
            if (composerAt(event))
                setPreview(undefined);
            else
                setPreview(previous => previous?.target === location.target && previous.edge === location.edge ? previous : location);
        };
        const drop = (event) => {
            const location = hit(event), source = drag.current.source;
            if (!source || !location)
                return;
            event.preventDefault();
            event.stopPropagation();
            drag.current.consumed = true;
            place(source, event);
            setPreview(undefined);
        };
        const end = (event) => {
            // Native Windows/Electron drags may deliver dragstart and dragend without
            // a final dragover/drop. Resolve the actual release point in our canvas.
            // Escape clears source, and releases outside the Host never dock.
            if (!drag.current.consumed && drag.current.source) {
                const location = hit(event), underPointer = document.elementFromPoint?.(event.clientX, event.clientY);
                if (location && (!underPointer || host.contains(underPointer)))
                    place(drag.current.source, event);
            }
            // Let the Host's own dragend clear its native sorting state.
            drag.current = { consumed: false };
            setPreview(undefined);
        };
        const leave = (event) => { if (!(event.relatedTarget instanceof Node) || !host.contains(event.relatedTarget))
            setPreview(undefined); };
        const escape = (event) => { if (event.key === 'Escape') {
            drag.current.source = undefined;
            pointerDock.current = undefined;
            setPreview(undefined);
        } };
        document.addEventListener('pointerdown', pointerDown, true);
        document.addEventListener('pointermove', pointerMove, true);
        document.addEventListener('pointerup', pointerUp, true);
        document.addEventListener('pointercancel', pointerCancel, true);
        document.addEventListener('click', click, true);
        document.addEventListener('dragstart', start, true);
        document.addEventListener('dragend', end, true);
        document.addEventListener('keydown', escape);
        host.addEventListener('dragover', over, true);
        host.addEventListener('drop', drop, true);
        host.addEventListener('dragleave', leave);
        return () => { document.removeEventListener('pointerdown', pointerDown, true); document.removeEventListener('pointermove', pointerMove, true); document.removeEventListener('pointerup', pointerUp, true); document.removeEventListener('pointercancel', pointerCancel, true); document.removeEventListener('click', click, true); document.removeEventListener('dragstart', start, true); document.removeEventListener('dragend', end, true); document.removeEventListener('keydown', escape); host.removeEventListener('dragover', over, true); host.removeEventListener('drop', drop, true); host.removeEventListener('dragleave', leave); };
    }, [host, canvas, panel, current, panes, layout, geometry, props.store, props.views, props.referenceDrop]);
    const setRatio = (id, ratio) => setLayout(previous => resizeSplit(previous, id, ratio));
    const cancelResize = () => { if (resize.current) {
        setRatio(resize.current.id, resize.current.ratio);
        resize.current = undefined;
    } };
    const previewSource = drag.current.source ?? pointerDock.current?.source;
    if (!host || panel !== null)
        return null;
    return createPortal(_jsxs(_Fragment, { children: [_jsx("style", { children: styles }), _jsx(CompactHeaders, { host: host, Menu: props.Menu, labelFor: labelFor, close: close, headerViews: props.headerViews, current: current }), _jsxs("div", { ref: setCanvas, className: "sessivra-canvas", "data-sessivra-canvas": "true", children: [notice && _jsx("div", { className: "sessivra-views-notice", role: "status", children: notice }), panes.map(pane => {
                        const rect = geometry.panes.get(pane.id);
                        if (!rect)
                            return null;
                        return _jsxs("section", { className: "sessivra-pane", style: position(rect), "data-sessivra-pane": pane.id, "aria-label": `会话视图：${pane.label}`, tabIndex: -1, children: [_jsxs("header", { className: "sessivra-pane-header", draggable: true, "data-view-source": pane.id, onDragStart: event => { event.dataTransfer.setData('text/plain', pane.id); event.dataTransfer.effectAllowed = 'move'; }, children: [_jsx("div", { className: "sessivra-pane-native-header", children: pane.ready && !pane.error ? _jsx(props.SessionProvider, { session: pane.reference, children: props.renderSlot('sessivra.conversation.header', {}) }) : _jsx("span", { className: "sessivra-pane-title", children: pane.label }) }), (!pane.ready || pane.error) && _jsx("button", { className: "sessivra-pane-close", type: "button", "aria-label": `关闭视图：${pane.label}`, title: "\u5173\u95ED\u89C6\u56FE", onPointerDown: event => event.stopPropagation(), onClick: () => close(pane.id), children: _jsx("svg", { "aria-hidden": "true", width: "14", height: "14", viewBox: "0 0 16 16", children: _jsx("path", { d: "m4 4 8 8M12 4l-8 8", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round" }) }) })] }), _jsx("div", { className: "sessivra-pane-body", children: promoting === pane.id ? null : pane.error ? _jsx("p", { role: "alert", children: pane.error }) : !pane.ready ? _jsx("p", { role: "status", children: "\u6B63\u5728\u6253\u5F00\u4F1A\u8BDD\u2026" }) : _jsx(props.SessionProvider, { session: pane.reference, children: props.renderSlot('sessivra.conversation.pane', {}) }) })] }, pane.id);
                    }), geometry.dividers.map(({ node, rect, parent }, index) => _jsx("div", { role: "separator", tabIndex: 0, "aria-label": `调整分隔线 ${index + 1}`, "aria-orientation": node.axis === 'x' ? 'vertical' : 'horizontal', "aria-valuemin": 10, "aria-valuemax": 90, "aria-valuenow": Math.round(node.ratio * 100), className: "sessivra-divider", "data-axis": node.axis, "data-split-id": node.id, style: position(rect), onPointerDown: event => {
                            if (event.button !== 0 || !canvas)
                                return;
                            event.preventDefault();
                            event.currentTarget.focus();
                            event.currentTarget.setPointerCapture?.(event.pointerId);
                            const bounds = canvas.getBoundingClientRect();
                            resize.current = { id: node.id, pointer: event.pointerId, axis: node.axis, start: node.axis === 'x' ? bounds.left + parent.x : bounds.top + parent.y, length: Math.max(1, (node.axis === 'x' ? parent.width : parent.height) - 6), ratio: node.ratio };
                        }, onPointerMove: event => { const active = resize.current; if (active?.pointer === event.pointerId)
                            setRatio(active.id, ((active.axis === 'x' ? event.clientX : event.clientY) - active.start - 3) / active.length); }, onPointerUp: event => { if (resize.current?.pointer === event.pointerId) {
                            resize.current = undefined;
                            event.currentTarget.releasePointerCapture?.(event.pointerId);
                        } }, onPointerCancel: cancelResize, onLostPointerCapture: () => { resize.current = undefined; }, onKeyDown: event => {
                            if (event.key === 'Escape') {
                                cancelResize();
                                return;
                            }
                            const keys = node.axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
                            if (keys.includes(event.key) || ['Home', 'End'].includes(event.key)) {
                                event.preventDefault();
                                setRatio(node.id, event.key === 'Home' ? .1 : event.key === 'End' ? .9 : node.ratio + (event.key === keys[0] ? -1 : 1) * (event.shiftKey ? .1 : .02));
                            }
                        } }, node.id)), preview && preview.target !== (previewSource === current ? MAIN_PANE : previewSource) && geometry.panes.has(preview.target) && _jsx("div", { className: "sessivra-drop-preview", "aria-hidden": "true", "data-drop-edge": preview.edge, "data-drop-target": preview.target, style: position(edgePreview(geometry.panes.get(preview.target), preview.edge)) }), !current && props.termStore && !termOpen && (_jsxs("div", { className: "sessivra-term-hero-pill", children: [_jsx("style", { children: terminalStyles }), _jsx(TermIconButton, { label: termSnap?.approvals.length
                                    ? `打开终端（${termSnap.approvals.length} 条待确认）`
                                    : '打开终端', tone: termSnap?.approvals.length ? 'warning' : 'default', onClick: () => props.termStore?.toggleForContext({ sessionId: current, cwd: resolvedTermCwd }), children: _jsx(TermIcons.terminal, { size: 15 }) })] })), rightOpen && !rightFullscreen && (_jsx("div", { role: "separator", tabIndex: 0, "aria-label": activeRight === 'term' ? '调整终端工作台宽度' : '调整协作文档宽度', "aria-orientation": "vertical", "aria-valuemin": 25, "aria-valuemax": 75, "aria-valuenow": Math.round(rightRatio * 100), className: "sessivra-divider", "data-axis": "x", "data-doc-divider": "true", style: position({ x: chatWidth, y: 0, width: rightGap, height: size.height }), onPointerDown: event => {
                            if (event.button !== 0 || !canvas)
                                return;
                            event.preventDefault();
                            event.currentTarget.focus();
                            event.currentTarget.setPointerCapture?.(event.pointerId);
                            docResize.current = { pointer: event.pointerId, startRatio: rightRatio };
                        }, onPointerMove: event => {
                            if (!docResize.current || docResize.current.pointer !== event.pointerId || !canvas)
                                return;
                            const bounds = canvas.getBoundingClientRect();
                            const ratio = (bounds.right - event.clientX) / Math.max(1, bounds.width);
                            if (activeRight === 'term')
                                props.termStore?.setWidthRatio(ratio);
                            else
                                props.docStore?.setWidthRatio(ratio);
                        }, onPointerUp: event => {
                            if (docResize.current?.pointer === event.pointerId) {
                                docResize.current = undefined;
                                event.currentTarget.releasePointerCapture?.(event.pointerId);
                            }
                        }, onPointerCancel: () => {
                            if (docResize.current) {
                                if (activeRight === 'term')
                                    props.termStore?.setWidthRatio(docResize.current.startRatio);
                                else
                                    props.docStore?.setWidthRatio(docResize.current.startRatio);
                                docResize.current = undefined;
                            }
                        }, onLostPointerCapture: () => { docResize.current = undefined; }, onKeyDown: event => {
                            const setWidth = (next) => {
                                if (activeRight === 'term')
                                    props.termStore?.setWidthRatio(next);
                                else
                                    props.docStore?.setWidthRatio(next);
                            };
                            if (event.key === 'ArrowLeft') {
                                event.preventDefault();
                                setWidth(rightRatio + (event.shiftKey ? 0.1 : 0.02));
                            }
                            else if (event.key === 'ArrowRight') {
                                event.preventDefault();
                                setWidth(rightRatio - (event.shiftKey ? 0.1 : 0.02));
                            }
                            else if (event.key === 'Home') {
                                event.preventDefault();
                                setWidth(0.75);
                            }
                            else if (event.key === 'End') {
                                event.preventDefault();
                                setWidth(0.25);
                            }
                        } })), activeRight === 'doc' && props.docStore && (_jsx(DocPane, { store: props.docStore, Menu: props.Menu, style: position({
                            x: rightFullscreen ? 0 : chatWidth + rightGap,
                            y: 0,
                            width: rightWidth,
                            height: size.height,
                        }), sendToSession: props.sendToSession ?? (async () => false) })), activeRight === 'term' && props.termStore && (_jsx(TerminalWorkbench, { store: props.termStore, style: position({ x: rightFullscreen ? 0 : chatWidth + rightGap, y: 0, width: rightWidth, height: size.height }), showSwitcherBar: bothRightOpen, onSwitchToDocs: () => props.termStore?.setActiveRightTab('docs'), onOpenHostManager: () => props.openTermHosts?.() }))] })] }), host);
}
