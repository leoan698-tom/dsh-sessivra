import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef, useSyncExternalStore } from 'react';
const triggerCss = `
.sessivra-doc-header-trigger{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);font-size:12px;font-weight:500;cursor:pointer}
.sessivra-doc-header-trigger:hover,.sessivra-doc-header-trigger[data-active=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#1f2328)}
.sessivra-doc-header-badge{display:inline-flex;align-items:center;justify-content:center;min-width:15px;height:15px;padding:0 4px;border-radius:999px;background:#f59e0b;color:#fff;font-size:10px;font-weight:600;line-height:1}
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
    return (_jsxs(_Fragment, { children: [_jsx("style", { children: triggerCss }), _jsxs("button", { type: "button", className: "sessivra-doc-header-trigger", "data-sessivra-doc-trigger": "true", "data-active": active, title: active ? '收起协作文档' : '打开协作文档', "aria-label": active ? '收起协作文档' : '打开协作文档', "aria-pressed": active, onPointerDown: event => event.stopPropagation(), onClick: event => {
                    event.stopPropagation();
                    if (snap.sessionId !== props.sessionId) {
                        props.docStore.setSession(props.sessionId);
                        props.docStore.setOpen(true);
                    }
                    else {
                        props.docStore.toggleOpen();
                    }
                }, children: [_jsxs("svg", { "aria-hidden": "true", width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M4 2.5h5.5L12.5 5.5v8a1 1 0 0 1-1 1h-7.5a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1Z" }), _jsx("path", { d: "M9.5 2.5v3h3M5.5 8h5M5.5 10.5h3.5" })] }), _jsx("span", { children: "\u6587\u6863" }), openComments > 0 ? (_jsx("span", { className: "sessivra-doc-header-badge", "aria-label": `${openComments} 条未解决批注`, children: openComments })) : sessionDocs.length > 0 ? (_jsx("span", { style: { fontSize: 11, opacity: 0.7 }, children: sessionDocs.length })) : null] })] }));
}
