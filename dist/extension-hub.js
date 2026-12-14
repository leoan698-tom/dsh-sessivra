import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useId, useRef, useState } from 'react';
import { ALL_HUB_TABS, hubTabLabels, } from './skill-governance-contract.js';
import { dshTokensCss } from './task-panel-styles.js';
export const extensionHubTitle = '扩展中心';
const overlayCss = `
html[data-eh-dragging], html[data-eh-dragging] * {
  cursor: grabbing !important;
  -webkit-user-select: none !important;
  user-select: none !important;
}
.eh-drag-ghost, .eh-context-menu, .eh-drop-zone {
  box-sizing: border-box;
  position: fixed;
  --paper: var(--dsw-alias-bg-base, Canvas);
  --text: var(--dsw-alias-label-primary, CanvasText);
  --stroke: var(--dsw-alias-border-l3, color-mix(in srgb, CanvasText 16%, transparent));
  --secondary: var(--dsw-alias-label-secondary, GrayText);
  --hover: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, CanvasText 6%, transparent));
}
.eh-drag-ghost {
  pointer-events: none;
  z-index: 9999;
  transform: scale(1.02);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border-radius: 10px;
  border: 0.5px solid var(--stroke);
  background: var(--paper);
  color: var(--text);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.14);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
}
.eh-drag-ghost-hint { color: var(--secondary); font-size: 12px; }
.eh-drop-zone {
  pointer-events: none;
  z-index: 9998;
  border-radius: 12px;
  border: 1.5px dashed var(--focus, #3578db);
  background: color-mix(in srgb, var(--focus, #3578db) 10%, transparent);
  transition: opacity 120ms ease;
}
.eh-context-menu {
  z-index: 10000;
  min-width: 148px;
  padding: 4px;
  border-radius: 10px;
  border: 0.5px solid var(--stroke);
  background: var(--paper);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.16);
}
.eh-context-menu [role="menuitem"] {
  display: block;
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 13px;
  text-align: start;
  cursor: pointer;
}
.eh-context-menu [role="menuitem"]:is(:hover, :focus-visible) { background: var(--hover); }
`;
const hubCss = `
${overlayCss}
${dshTokensCss}
.eh-root, .eh-pinned {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
  border-start-start-radius: var(--dsw-radius-xl, 16px);
  background: var(--paper);
  color: var(--text);
  font-family: var(--dsw-font-family, inherit);
  font-size: 14px;
  line-height: 1.55;
  text-align: start;
}
.eh-root *, .eh-root *::before, .eh-root *::after,
.eh-pinned *, .eh-pinned *::before, .eh-pinned *::after {
  box-sizing: border-box;
}
.eh-shell {
  width: 100%;
  max-width: 1056px;
  margin: 0 auto;
  padding: 28px clamp(24px, 4vw, 48px) 48px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}
[data-platform=darwin] :is(.eh-root, .eh-pinned) .eh-shell {
  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
}
.eh-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 16px;
}
.eh-head h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 500;
  line-height: 28px;
  color: var(--text);
}
.eh-sub {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--secondary);
}
.eh-tablist [role=tab], .eh-pinned-handle {
  cursor: grab;
  -webkit-user-select: none;
  user-select: none;
  touch-action: none;
}
.eh-pinned-handle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 20px;
  font-weight: 500;
  line-height: 28px;
}
.eh-pinned-handle svg { opacity: 0.35; }
.eh-pinned-handle:is(:hover, :focus) svg { opacity: 1; }
.eh-tablist {
  display: flex;
  overflow-x: auto;
  gap: 4px;
  border-bottom: 0.5px solid var(--divider);
  scrollbar-width: none;
}
@supports not (scrollbar-width: none) {
  .eh-tablist::-webkit-scrollbar { display: none; width: 0; height: 0; }
}
.eh-tablist [role=tab] {
  position: relative;
  flex: none;
  min-height: 36px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  background: transparent;
  color: var(--secondary);
  font: inherit;
  font-size: 13.5px;
  font-weight: 500;
  white-space: nowrap;
}
.eh-tablist [role=tab]:hover:not(:disabled) {
  color: var(--text);
  background: var(--hover);
}
.eh-tablist [role=tab][aria-selected=true] {
  color: var(--text);
}
.eh-tablist [role=tab][aria-selected=true]::after {
  content: "";
  position: absolute;
  inset: auto 8px 0;
  border-block-end: 2px solid currentColor;
  pointer-events: none;
}
.eh-root button:focus-visible, .eh-pinned button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.eh-panel {
  min-width: 0;
}
.eh-panel-inner {
  min-width: 0;
  display: grid;
  gap: 16px;
}

/* Harmonize sibling child modules mounted inside Extension Hub or Pinned Shell */
.eh-panel-inner .sessivra-memory-library {
  background: transparent;
  height: auto;
  overflow: visible;
}
.eh-panel-inner .sessivra-memory-library .memory-library-body {
  max-width: none;
  padding: 0;
}
.eh-panel-inner .sessivra-term-page {
  background: transparent;
  height: auto;
  overflow: visible;
  border-radius: 0;
}
.eh-panel-inner .sessivra-term-shell {
  max-width: none;
  padding: 0;
}
.eh-panel-inner .sessivra-import {
  height: auto;
}
.eh-panel-inner .sessivra-import > .import-frame,
.eh-panel-inner .sessivra-import .import-frame {
  max-width: none;
  padding-inline: 0;
  padding-top: 0;
}
.eh-panel-inner .sessivra-bookmark-library {
  height: auto;
}
.eh-panel-inner .sessivra-bookmark-library header {
  padding-inline: 0;
  border-bottom-width: 0.5px;
}
.eh-panel-inner :is(
  .sessivra-memory-library header > h1,
  .sessivra-term-head h2,
  .sessivra-import .import-header h1,
  .sessivra-bookmark-library header > h1
) {
  font-size: 15px;
  font-weight: 500;
  line-height: 22px;
}
:is(.eh-root, .eh-pinned) .eh-panel-inner :is(
  .st-cli-head > .st-actions,
  .sessivra-term-head > .sessivra-term-head-actions,
  .sessivra-import .import-header:not([data-archive="true"]) > .import-actions,
  .sessivra-bookmark-library header > .bookmark-filter
) { margin-inline-start: auto; }
.eh-sr-only,
:is(.eh-root, .eh-pinned) .eh-panel-inner :is(
  .st-cli-head > h3,
  .sessivra-memory-library header > h1,
  .sessivra-term-head h2,
  .sessivra-term-head p,
  .sessivra-import .import-header:not([data-archive="true"]) h1,
  .sessivra-import .import-header:not([data-archive="true"]) p.muted,
  .sessivra-bookmark-library header > h1
) {
  position: absolute;
  clip-path: inset(50%);
  overflow: hidden;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  white-space: nowrap;
}
`;
const sidebarSelector = '[aria-label="全局面板"], [aria-label="Global panels"], [data-eh-sidebar]';
const unpinLabel = '收回至扩展中心';
function placeOverlay(el, x, y) {
    const win = el.ownerDocument.defaultView;
    const rect = el.getBoundingClientRect();
    el.style.left = Math.max(4, Math.min(x, win.innerWidth - rect.width - 4)) + 'px';
    el.style.top = Math.max(4, Math.min(y, win.innerHeight - rect.height - 4)) + 'px';
}
function openMenu(trigger, x, y, label, select) {
    const doc = trigger.ownerDocument;
    const menu = doc.createElement('div');
    menu.className = 'eh-context-menu';
    menu.setAttribute('role', 'menu');
    const item = doc.createElement('button');
    item.type = 'button';
    item.setAttribute('role', 'menuitem');
    item.textContent = label;
    menu.append(item);
    doc.body.append(menu);
    placeOverlay(menu, x, y);
    item.focus();
    function close() {
        menu.remove();
        doc.removeEventListener('pointerdown', outside, true);
        doc.removeEventListener('keydown', key, true);
    }
    function outside(e) {
        if (!menu.contains(e.target))
            close();
    }
    function key(e) {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            close();
            trigger.focus();
        }
        else if (e.key === 'Tab') {
            close();
            trigger.focus();
        }
    }
    item.onclick = () => {
        close();
        trigger.focus();
        select();
    };
    doc.addEventListener('pointerdown', outside, true);
    doc.addEventListener('keydown', key, true);
    return close;
}
function trackDrag(trigger, start, tab, mode, suppressClick, destination, drop, cancel) {
    const doc = trigger.ownerDocument;
    const win = doc.defaultView;
    const { pointerId, clientX: startX, clientY: startY } = start;
    let ghost;
    let zone;
    let resetTimer;
    suppressClick.current = false;
    try {
        trigger.setPointerCapture?.(pointerId);
    }
    catch {
        // Document listeners also work when capture is unavailable.
    }
    function move(e) {
        if (e.pointerId !== pointerId)
            return;
        const dx = e.clientX - startX;
        if (!ghost) {
            if (Math.hypot(dx, e.clientY - startY) < 6)
                return;
            suppressClick.current = true;
            doc.documentElement.dataset.ehDragging = mode;
            ghost = doc.createElement('div');
            ghost.className = 'eh-drag-ghost';
            ghost.setAttribute('aria-hidden', 'true');
            const hint = doc.createElement('span');
            hint.className = 'eh-drag-ghost-hint';
            ghost.append(hubTabLabels[tab], hint);
            doc.body.append(ghost);
        }
        const target = destination(e.clientX, dx);
        ghost.lastElementChild.textContent = mode === 'unpin' ? '松开收回至扩展中心'
            : target.overTarget ? '松开移至左侧栏' : '拖到左侧栏固定';
        placeOverlay(ghost, e.clientX + 12, e.clientY - 18);
        if (target.zone) {
            if (!zone) {
                zone = doc.createElement('div');
                zone.className = 'eh-drop-zone';
                doc.body.append(zone);
            }
            const { left, top, width, height } = target.zone;
            Object.assign(zone.style, {
                left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px',
            });
        }
        else {
            zone?.remove();
            zone = undefined;
        }
    }
    let disposed = false;
    function cleanup() {
        if (disposed)
            return;
        disposed = true;
        doc.removeEventListener('pointermove', move, true);
        doc.removeEventListener('pointerup', finish, true);
        doc.removeEventListener('pointercancel', finish, true);
        doc.removeEventListener('keydown', key, true);
        if (trigger.hasPointerCapture?.(pointerId))
            trigger.releasePointerCapture(pointerId);
        if (ghost) {
            ghost.remove();
            ghost = undefined;
            zone?.remove();
            delete doc.documentElement.dataset.ehDragging;
        }
    }
    function finish(e) {
        if (e.pointerId !== pointerId)
            return;
        const accepted = ghost && e.type === 'pointerup' && destination(e.clientX, e.clientX - startX).overTarget;
        cleanup();
        if (suppressClick.current) {
            resetTimer = win.setTimeout(() => { suppressClick.current = false; }, 0);
        }
        if (accepted)
            drop();
    }
    function key(e) {
        if (e.key !== 'Escape')
            return;
        e.preventDefault();
        e.stopPropagation();
        cleanup();
        resetTimer = win.setTimeout(() => { suppressClick.current = false; }, 0);
        cancel?.();
    }
    doc.addEventListener('pointermove', move, true);
    doc.addEventListener('pointerup', finish, true);
    doc.addEventListener('pointercancel', finish, true);
    doc.addEventListener('keydown', key, true);
    return () => {
        cleanup();
        win.clearTimeout(resetTimer);
    };
}
export function installSidebarPinInteractions(opts) {
    const doc = opts.doc ?? (typeof document !== 'undefined' ? document : undefined);
    if (!doc?.defaultView)
        return () => { };
    const win = doc.defaultView;
    // Sidebar items remain available even when neither React panel is mounted.
    const style = doc.createElement('style');
    style.textContent = overlayCss;
    doc.head.append(style);
    const suppressSidebarClick = { current: false };
    let stopDrag;
    let closeMenu;
    function matchPinnedSidebarTab(target) {
        if (!(target instanceof win.Element))
            return;
        const sidebar = target.closest(sidebarSelector);
        if (!sidebar)
            return;
        const native = target.closest('button[aria-label^="从侧边栏取消固定"], button[aria-label^="Unpin "]');
        const item = native ?? target.closest('[data-eh-pinned-tab], button, [role="button"], a, li');
        if (!item || !sidebar.contains(item))
            return;
        const tab = opts.getPinnedTabs().find(t => native
            ? native.getAttribute('aria-label')?.includes(hubTabLabels[t])
            : item.dataset.ehPinnedTab === t || item.textContent?.trim() === hubTabLabels[t]);
        if (tab)
            return { tab, nativeUnpin: !!native, item, sidebar };
    }
    function click(e) {
        const match = matchPinnedSidebarTab(e.target);
        if (!match?.nativeUnpin && !suppressSidebarClick.current)
            return;
        suppressSidebarClick.current = false;
        e.preventDefault();
        e.stopPropagation();
        if (match?.nativeUnpin)
            opts.onUnpin(match.tab);
    }
    function down(e) {
        if (e.button !== 0)
            return;
        if (e.pointerType === 'touch' && e.isPrimary === false)
            return;
        const match = matchPinnedSidebarTab(e.target);
        if (!match || match.nativeUnpin)
            return;
        stopDrag?.();
        stopDrag = trackDrag(match.item, e, match.tab, 'unpin', suppressSidebarClick, x => {
            const right = match.sidebar.getBoundingClientRect().right;
            const overTarget = x > right + 16;
            return { overTarget, zone: overTarget ? {
                    left: right + 16, top: 8, width: Math.max(win.innerWidth - right - 24, 160),
                    height: Math.max(win.innerHeight - 16, 120),
                } : undefined };
        }, () => opts.onUnpin(match.tab));
    }
    function context(e) {
        const match = matchPinnedSidebarTab(e.target);
        if (!match)
            return;
        e.preventDefault();
        e.stopPropagation();
        closeMenu?.();
        closeMenu = openMenu(match.item, e.clientX, e.clientY, unpinLabel, () => opts.onUnpin(match.tab));
    }
    doc.addEventListener('click', click, true);
    doc.addEventListener('pointerdown', down, true);
    doc.addEventListener('contextmenu', context, true);
    return () => {
        doc.removeEventListener('click', click, true);
        doc.removeEventListener('pointerdown', down, true);
        doc.removeEventListener('contextmenu', context, true);
        stopDrag?.();
        closeMenu?.();
        style.remove();
        delete doc.documentElement.dataset.ehDragging;
    };
}
function useTabActions(mode, change) {
    const [announcement, announce] = useState('');
    const suppressClickRef = useRef(false);
    const stopDrag = useRef(undefined);
    const closeMenu = useRef(undefined);
    useEffect(() => () => {
        stopDrag.current?.();
        closeMenu.current?.();
    }, []);
    function apply(tab) {
        announce(`已将「${hubTabLabels[tab]}」${mode === 'pin' ? '移至左侧栏' : unpinLabel}`);
        change(tab);
    }
    function menu(trigger, tab, x, y) {
        closeMenu.current?.();
        closeMenu.current = openMenu(trigger, x, y, mode === 'pin' ? '移至左侧栏' : unpinLabel, () => apply(tab));
    }
    function context(e, tab) {
        e.preventDefault();
        menu(e.currentTarget, tab, e.clientX, e.clientY);
    }
    function keyboardMenu(e, trigger, tab) {
        if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10'))
            return false;
        e.preventDefault();
        const rect = trigger.getBoundingClientRect();
        menu(trigger, tab, rect.left, rect.bottom);
        return true;
    }
    function drag(e, tab, destination) {
        if (e.button !== 0)
            return;
        if (e.pointerType === 'touch' && e.isPrimary === false)
            return;
        stopDrag.current?.();
        stopDrag.current = trackDrag(e.currentTarget, e.nativeEvent, tab, mode, suppressClickRef, destination, () => apply(tab), () => announce(`已取消拖动「${hubTabLabels[tab]}」`));
    }
    return { announcement, suppressClickRef, apply, context, keyboardMenu, drag };
}
export function PinnedModuleShell({ tab, onUnpin, children, }) {
    const { announcement, drag, context, keyboardMenu, apply } = useTabActions('unpin', onUnpin);
    return (_jsxs("section", { className: "eh-pinned", "aria-label": hubTabLabels[tab], children: [_jsx("style", { children: hubCss }), _jsx("div", { className: "eh-sr-only", "aria-live": "polite", children: announcement }), _jsxs("div", { className: "eh-shell", children: [_jsx("header", { className: "eh-head", children: _jsxs("button", { type: "button", className: "eh-pinned-handle", title: "\u5411\u53F3\u62D6\u52A8\u6216\u53F3\u952E\u6536\u56DE\u81F3\u6269\u5C55\u4E2D\u5FC3", "aria-haspopup": "menu", "aria-keyshortcuts": "Alt+ArrowRight", onPointerDown: e => drag(e, tab, (_, dx) => ({ overTarget: dx >= 28 })), onContextMenu: e => context(e, tab), onKeyDown: e => {
                                if (keyboardMenu(e, e.currentTarget, tab))
                                    return;
                                if (e.altKey && e.key === 'ArrowRight') {
                                    e.preventDefault();
                                    apply(tab);
                                }
                            }, children: [_jsxs("svg", { "aria-hidden": "true", width: "12", height: "18", viewBox: "0 0 12 18", fill: "currentColor", children: [_jsx("circle", { cx: "3", cy: "3", r: "1.5" }), _jsx("circle", { cx: "9", cy: "3", r: "1.5" }), _jsx("circle", { cx: "3", cy: "9", r: "1.5" }), _jsx("circle", { cx: "9", cy: "9", r: "1.5" }), _jsx("circle", { cx: "3", cy: "15", r: "1.5" }), _jsx("circle", { cx: "9", cy: "15", r: "1.5" })] }), _jsx("span", { children: hubTabLabels[tab] })] }) }), _jsx("div", { className: "eh-panel-inner", children: children })] })] }));
}
export function ExtensionHubPanel({ pinnedTabs, requestedTab, onPinChange, renderModule, }) {
    const uid = useId();
    const rootRef = useRef(null);
    const { announcement, suppressClickRef, drag, context, keyboardMenu, apply } = useTabActions('pin', tab => onPinChange(tab, true));
    function pinDestination(clientX) {
        const sidebarEl = document.querySelector(sidebarSelector);
        const sidebarRect = sidebarEl?.getBoundingClientRect();
        const ehLeft = rootRef.current?.getBoundingClientRect().left ?? 0;
        const overTarget = sidebarRect ? clientX <= sidebarRect.right + 16
            : ehLeft > 40 ? clientX < ehLeft + 12 : clientX < 80;
        return { overTarget, zone: overTarget ? sidebarRect ?? {
                left: 8, top: 8, width: Math.max(ehLeft - 16, 68), height: Math.max(window.innerHeight - 16, 120),
            } : undefined };
    }
    const pinnedSet = new Set(pinnedTabs);
    const availableTabs = ALL_HUB_TABS.filter(tab => !pinnedSet.has(tab));
    const [selectedTab, setSelectedTab] = useState(() => requestedTab && !pinnedSet.has(requestedTab) ? requestedTab : (availableTabs[0] ?? 'skills'));
    const tabRefs = useRef({});
    const requestedAvailable = requestedTab && availableTabs.includes(requestedTab) ? requestedTab : undefined;
    useEffect(() => {
        if (requestedAvailable)
            setSelectedTab(requestedAvailable);
    }, [requestedAvailable]);
    const activeTab = availableTabs.includes(selectedTab) ? selectedTab : availableTabs[0];
    const onTabKeyDown = (e) => {
        if (!availableTabs.length || !activeTab)
            return;
        const focused = availableTabs.find(tab => tabRefs.current[tab] === e.target) ?? activeTab;
        const trigger = tabRefs.current[focused];
        if (trigger && keyboardMenu(e, trigger, focused))
            return;
        if (e.altKey && e.key === 'ArrowLeft') {
            e.preventDefault();
            apply(activeTab);
            return;
        }
        const idx = availableTabs.indexOf(focused);
        let nextIdx = idx;
        if (e.key === 'ArrowRight')
            nextIdx = (idx + 1) % availableTabs.length;
        else if (e.key === 'ArrowLeft')
            nextIdx = (idx - 1 + availableTabs.length) % availableTabs.length;
        else if (e.key === 'Home')
            nextIdx = 0;
        else if (e.key === 'End')
            nextIdx = availableTabs.length - 1;
        else
            return;
        e.preventDefault();
        const nextTab = availableTabs[nextIdx];
        setSelectedTab(nextTab);
        tabRefs.current[nextTab]?.focus();
    };
    if (!availableTabs.length || !activeTab) {
        return (_jsxs("section", { ref: rootRef, className: "eh-root", "aria-label": extensionHubTitle, children: [_jsx("style", { children: hubCss }), _jsx("div", { className: "eh-sr-only", "aria-live": "polite", children: announcement }), _jsx("div", { className: "eh-shell", children: _jsx("header", { className: "eh-head", children: _jsxs("div", { children: [_jsx("h2", { children: extensionHubTitle }), _jsx("p", { className: "eh-sub", children: "\u6240\u6709\u9875\u7B7E\u5DF2\u56FA\u5B9A\u5728\u5DE6\u4FA7\u680F\uFF0C\u62D6\u56DE\u53F3\u4FA7\u6216\u53F3\u952E\u5373\u53EF\u6536\u56DE\u3002" })] }) }) })] }));
    }
    return (_jsxs("section", { ref: rootRef, className: "eh-root", "aria-label": extensionHubTitle, children: [_jsx("style", { children: hubCss }), _jsx("div", { className: "eh-sr-only", "aria-live": "polite", children: announcement }), _jsxs("div", { className: "eh-shell", children: [_jsx("header", { className: "eh-head", children: _jsx("h2", { children: extensionHubTitle }) }), _jsx("div", { className: "eh-tablist", role: "tablist", "aria-label": "\u6269\u5C55\u4E2D\u5FC3\u529F\u80FD", onKeyDown: onTabKeyDown, children: availableTabs.map(tabId => (_jsx("button", { ref: el => { tabRefs.current[tabId] = el; }, id: `${uid}-tab-${tabId}`, type: "button", role: "tab", "aria-selected": activeTab === tabId, tabIndex: activeTab === tabId ? 0 : -1, title: "\u62D6\u5230\u5DE6\u4FA7\u680F\u53EF\u72EC\u7ACB\u56FA\u5B9A\uFF08\u53F3\u952E\u4E5F\u53EF\u64CD\u4F5C\uFF09", "aria-haspopup": "menu", "aria-keyshortcuts": "Alt+ArrowLeft", onPointerDown: e => drag(e, tabId, pinDestination), onContextMenu: e => context(e, tabId), onClick: () => {
                                if (suppressClickRef.current) {
                                    suppressClickRef.current = false;
                                    return;
                                }
                                setSelectedTab(tabId);
                            }, children: hubTabLabels[tabId] }, tabId))) }), _jsx("div", { className: "eh-panel", role: "tabpanel", id: `${uid}-panel-${activeTab}`, "aria-labelledby": `${uid}-tab-${activeTab}`, children: _jsx("div", { className: "eh-panel-inner", children: renderModule(activeTab) }) })] })] }));
}
