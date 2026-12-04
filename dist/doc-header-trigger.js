import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { DocIcons, DocTooltip } from './doc-icons.js';
const triggerCss = `
.sessivra-doc-header-trigger{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:28px;height:28px;padding:0 6px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);font-size:12px;font-weight:500;cursor:pointer}
.sessivra-doc-header-trigger:hover,.sessivra-doc-header-trigger[data-active=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#1f2328)}
.sessivra-doc-header-badge{display:inline-flex;align-items:center;justify-content:center;min-width:15px;height:15px;padding:0 4px;border-radius:999px;background:#f59e0b;color:#fff;font-size:10px;font-weight:600;line-height:1}
.sessivra-doc-tooltip{position:fixed;z-index:1200;max-width:min(50vw,calc(100vw - 24px));padding:4px 8px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-tooltip-bg,#1f2328);color:var(--dsw-static-neutral-bluish-00,#fff);font-size:12px;line-height:18px;font-weight:500;white-space:nowrap;pointer-events:none;box-shadow:0 4px 14px rgba(0,0,0,.18)}
`;
export function DocHeaderTrigger(props) {
    const snap = useSyncExternalStore(props.docStore.subscribe, props.docStore.getSnapshot, props.docStore.getSnapshot);
    const running = props.useSession(state => state.running);
    const prevRunning = useRef(running);
    useEffect(() => {
        if (prevRunning.current && !running && snap.sessionId === props.sessionId) {
            void props.docStore.refresh(props.sessionId, { autoOpen: true });
        }
        prevRunning.current = running;
    }, [running, props.sessionId, props.docStore, snap.sessionId]);
    const isCurrent = snap.sessionId === props.sessionId;
    const sessionDocs = isCurrent ? snap.docs : [];
    const openComments = sessionDocs.reduce((sum, item) => sum + item.openComments, 0);
    const active = isCurrent && snap.open;
    const tooltipLabel = active ? '收起协作文档' : '打开协作文档';
    return (_jsxs(_Fragment, { children: [_jsx("style", { children: triggerCss }), _jsx(DocTooltip, { label: tooltipLabel, side: "bottom", children: _jsxs("button", { id: `sessivra-doc-trigger-${props.sessionId}`, type: "button", className: "sessivra-doc-header-trigger", "data-sessivra-doc-trigger": "true", "data-active": active, "aria-label": tooltipLabel, onPointerDown: event => event.stopPropagation(), onClick: event => {
                        event.stopPropagation();
                        if (snap.sessionId !== props.sessionId) {
                            props.docStore.setSession(props.sessionId);
                            props.docStore.setOpen(true);
                            props.onActivate?.();
                        }
                        else {
                            const nextOpen = !snap.open;
                            props.docStore.toggleOpen();
                            if (nextOpen)
                                props.onActivate?.();
                        }
                    }, children: [_jsx(DocIcons.doc, { size: 15 }), openComments > 0 ? (_jsx("span", { className: "sessivra-doc-header-badge", "aria-label": `${openComments} 条未解决批注`, children: openComments })) : sessionDocs.length > 0 ? (_jsx("span", { style: { fontSize: 10.5, opacity: 0.72 }, children: sessionDocs.length })) : null] }) })] }));
}
