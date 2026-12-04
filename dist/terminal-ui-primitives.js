import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React, { useEffect, useRef } from 'react';
let lib = {};
export function registerTerminalPrimitives(primitives) {
    if (primitives && typeof primitives === 'object') {
        lib = primitives;
    }
}
export const TermButton = React.forwardRef(function TermButton({ variant = 'ghost', size = 'sm', icon, className, children, type = 'button', ...rest }, ref) {
    const NativeButton = typeof lib.Button === 'function' ? lib.Button : undefined;
    if (NativeButton) {
        return (_jsx(NativeButton, { ref: ref, variant: variant, size: size, icon: icon, className: className, type: type, ...rest, children: children }));
    }
    return (_jsxs("button", { ref: ref, type: type, className: ['sessivra-term-fb-btn', className].filter(Boolean).join(' '), "data-variant": variant, "data-size": size, ...rest, children: [icon, children] }));
});
export function TermTag({ tone = 'outline', className, children }) {
    const NativeTag = typeof lib.Tag === 'function' ? lib.Tag : undefined;
    if (NativeTag) {
        return _jsx(NativeTag, { tone: tone, className: className, children: children });
    }
    return (_jsx("span", { className: ['sessivra-term-fb-tag', className].filter(Boolean).join(' '), "data-tone": tone, children: children }));
}
export function TermPill({ active, className, children, onClick, type = 'button', ...rest }) {
    const NativePill = typeof lib.Pill === 'function' ? lib.Pill : undefined;
    if (NativePill) {
        return (_jsx(NativePill, { active: active, className: className, onClick: onClick, type: type, ...rest, children: children }));
    }
    if (!onClick) {
        return (_jsx("span", { className: ['sessivra-term-fb-pill', className].filter(Boolean).join(' '), "data-active": Boolean(active), children: children }));
    }
    return (_jsx("button", { type: type, className: ['sessivra-term-fb-pill', className].filter(Boolean).join(' '), "data-active": Boolean(active), onClick: onClick, ...rest, children: children }));
}
export function TermStateDot({ state, size = 10, className, }) {
    const NativeStateDot = typeof lib.StateDot === 'function' ? lib.StateDot : undefined;
    if (NativeStateDot) {
        return _jsx(NativeStateDot, { state: state, size: size, className: className });
    }
    return (_jsx("span", { "aria-hidden": "true", className: ['sessivra-term-fb-dot', className].filter(Boolean).join(' '), "data-state": state, style: { width: size, height: size } }));
}
export function TermSegmentedTabs({ items, value, onChange, label, className, }) {
    const NativeTabs = typeof lib.SegmentedTabs === 'function' ? lib.SegmentedTabs : undefined;
    if (NativeTabs) {
        return _jsx(NativeTabs, { items: items, value: value, onChange: onChange, label: label, className: className });
    }
    return (_jsx("div", { role: "tablist", "aria-label": label, className: ['sessivra-term-fb-tabs', className].filter(Boolean).join(' '), children: items.map(item => {
            const selected = item.value === value;
            return (_jsx("button", { id: item.id, type: "button", role: "tab", "aria-selected": selected, "aria-controls": item.panelId, className: "sessivra-term-fb-tab", "data-selected": selected, onClick: () => onChange(item.value), children: item.label }, item.value));
        }) }));
}
export function TermTooltip({ label, side = 'bottom', children, }) {
    const NativeTooltip = typeof lib.Tooltip === 'function' ? lib.Tooltip : undefined;
    if (NativeTooltip) {
        return _jsx(NativeTooltip, { label: label, side: side, portal: true, children: children });
    }
    return React.cloneElement(children, { title: label });
}
export function TermIconButton({ label, side = 'bottom', active = false, tone = 'default', className, children, onClick, ...rest }) {
    return (_jsx(TermTooltip, { label: label, side: side, children: _jsx("button", { type: "button", "aria-label": label, "data-active": active, "data-tone": tone, className: ['sessivra-term-icon-btn', className].filter(Boolean).join(' '), onClick: onClick, ...rest, children: children }) }));
}
function primitiveIcon(name, fallback) {
    return ({ size = 15 }) => {
        const NativeIcon = typeof lib[name] === 'function' ? lib[name] : undefined;
        return NativeIcon ? _jsx(NativeIcon, { size: size }) : fallback({ size });
    };
}
export const TermIcons = {
    terminal: ({ size = 15 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("rect", { x: "1.5", y: "2.5", width: "13", height: "11", rx: "2" }), _jsx("path", { d: "m4.5 6 2.5 2-2.5 2M8.5 10.5h3", strokeLinecap: "round", strokeLinejoin: "round" })] })),
    plus: primitiveIcon('IconPlusOutlineRegular', ({ size = 15 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true", children: _jsx("path", { d: "M8 3.2v9.6M3.2 8h9.6", strokeLinecap: "round" }) }))),
    chevronDown: primitiveIcon('IconChevronDownOutlineRegular', ({ size = 14 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true", children: _jsx("path", { d: "m4.2 6.2 3.8 3.8 3.8-3.8", strokeLinecap: "round", strokeLinejoin: "round" }) }))),
    settings: primitiveIcon('IconSettingsOutlineRegular', ({ size = 15 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("circle", { cx: "8", cy: "8", r: "2.2" }), _jsx("path", { d: "M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1", strokeLinecap: "round" })] }))),
    fullscreen: primitiveIcon('IconFullscreenOutlineRegular', ({ size = 15 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: _jsx("path", { d: "M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10", strokeLinecap: "round", strokeLinejoin: "round" }) }))),
    exitFullscreen: ({ size = 15 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: _jsx("path", { d: "M6 2.5V6H2.5M10 6h3.5M10 2.5V6M13.5 10H10v3.5M6 13.5V10H2.5", strokeLinecap: "round", strokeLinejoin: "round" }) })),
    collapseRight: ({ size = 15 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("rect", { x: "2", y: "2.5", width: "12", height: "11", rx: "2" }), _jsx("path", { d: "M10 2.5v11M5 6l2 2-2 2", strokeLinecap: "round", strokeLinejoin: "round" })] })),
    lockOpen: ({ size = 15 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("rect", { x: "3", y: "7", width: "10", height: "6.5", rx: "1.6" }), _jsx("path", { d: "M5.5 7V5.2a2.5 2.5 0 0 1 4.8-.9", strokeLinecap: "round" })] })),
    lockClosed: ({ size = 15 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("rect", { x: "3", y: "7", width: "10", height: "6.5", rx: "1.6" }), _jsx("path", { d: "M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7", strokeLinecap: "round" })] })),
    interrupt: ({ size = 15 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("circle", { cx: "8", cy: "8", r: "5.5" }), _jsx("rect", { x: "6", y: "6", width: "4", height: "4", rx: "0.6", fill: "currentColor", stroke: "none" })] })),
    doc: primitiveIcon('IconBrowseOutlineRegular', ({ size = 15 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("rect", { x: "2.5", y: "1.8", width: "11", height: "12.4", rx: "1.8" }), _jsx("path", { d: "M5 6h6M5 9.2h3.8", strokeLinecap: "round" })] }))),
    activity: ({ size = 15 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: _jsx("path", { d: "M1.5 8.5h2.4l1.7-4.5 2.7 7.8 2-4.8 1.5 1.5h2.7", strokeLinecap: "round", strokeLinejoin: "round" }) })),
    folder: ({ size = 15 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: _jsx("path", { d: "M1.8 4.2c0-.8.6-1.4 1.4-1.4h3l1.3 1.5h5.3c.8 0 1.4.6 1.4 1.4v6.1c0 .8-.6 1.4-1.4 1.4H3.2c-.8 0-1.4-.6-1.4-1.4V4.2Z", strokeLinejoin: "round" }) })),
    file: ({ size = 15 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("path", { d: "M3.8 2.2h5.4l3 3v8.6a1 1 0 0 1-1 1H3.8a1 1 0 0 1-1-1V3.2a1 1 0 0 1 1-1Z", strokeLinejoin: "round" }), _jsx("path", { d: "M9 2.3v3h3", strokeLinejoin: "round" })] })),
    symlink: ({ size = 15 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("path", { d: "M3.8 2.2h5.4l3 3v8.6a1 1 0 0 1-1 1H3.8a1 1 0 0 1-1-1V3.2a1 1 0 0 1 1-1Z", strokeLinejoin: "round" }), _jsx("path", { d: "M5.8 10.8c0-1.5 1-2.5 2.9-2.5h1.1M8.5 6.9l1.4 1.4-1.4 1.4", strokeLinecap: "round", strokeLinejoin: "round" })] })),
    arrowUp: ({ size = 14 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true", children: _jsx("path", { d: "M8 13V3.5M4 7.2 8 3.2l4 4", strokeLinecap: "round", strokeLinejoin: "round" }) })),
    syncCwd: ({ size = 14 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("circle", { cx: "8", cy: "8", r: "4.5" }), _jsx("path", { d: "M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2", strokeLinecap: "round" })] })),
    refresh: ({ size = 14 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("path", { d: "M13 6.8A5.2 5.2 0 0 0 3.3 5.5M3 9.2a5.2 5.2 0 0 0 9.7 1.3", strokeLinecap: "round" }), _jsx("path", { d: "M13.2 3.5v3.4h-3.4M2.8 12.5V9.1h3.4", strokeLinecap: "round", strokeLinejoin: "round" })] })),
    folderPlus: ({ size = 14 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("path", { d: "M1.8 4.4c0-.7.6-1.3 1.3-1.3h2.8l1.2 1.4h5.8c.7 0 1.3.6 1.3 1.3v6c0 .7-.6 1.3-1.3 1.3H3.1c-.7 0-1.3-.6-1.3-1.3V4.4Z", strokeLinejoin: "round" }), _jsx("path", { d: "M8 6.8v3.8M6.1 8.7h3.8", strokeLinecap: "round" })] })),
    filePlus: ({ size = 14 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("path", { d: "M3.5 2.2h6l3 3v8.6a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1V3.2a1 1 0 0 1 1-1Z", strokeLinejoin: "round" }), _jsx("path", { d: "M8 7v4M6 9h4", strokeLinecap: "round" })] })),
    upload: ({ size = 14 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: _jsx("path", { d: "M8 10.5V3M4.8 6 8 2.8 11.2 6M2.8 11.5v1.3c0 .6.4 1 1 1h8.4c.6 0 1-.4 1-1v-1.3", strokeLinecap: "round", strokeLinejoin: "round" }) })),
    download: ({ size = 14 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: _jsx("path", { d: "M8 2.8v7.5M4.8 7.5 8 10.7l3.2-3.2M2.8 11.5v1.3c0 .6.4 1 1 1h8.4c.6 0 1-.4 1-1v-1.3", strokeLinecap: "round", strokeLinejoin: "round" }) })),
    edit: ({ size = 14 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: _jsx("path", { d: "M10.8 2.6 13.4 5.2 5.4 13.2H2.8v-2.6l8-8Z", strokeLinejoin: "round" }) })),
    trash: ({ size = 14 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: _jsx("path", { d: "M2.8 4.2h10.4M6 2.5h4M5 4.2l.5 8.8c0 .5.4.9.9.9h3.2c.5 0 .9-.4.9-.9l.5-8.8", strokeLinecap: "round", strokeLinejoin: "round" }) })),
    terminalInsert: ({ size = 14 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: _jsx("path", { d: "m3.2 5 3 3-3 3M7.5 11h5.3", strokeLinecap: "round", strokeLinejoin: "round" }) })),
    closeX: ({ size = 14 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true", children: _jsx("path", { d: "M4 4l8 8M12 4l-8 8", strokeLinecap: "round" }) })),
    alert: ({ size = 14 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("path", { d: "M8 2.3 14.2 13a.8.8 0 0 1-.7 1.2H2.5a.8.8 0 0 1-.7-1.2L8 2.3Z", strokeLinejoin: "round" }), _jsx("path", { d: "M8 6.4v3.4", strokeLinecap: "round" }), _jsx("circle", { cx: "8", cy: "11.8", r: "0.7", fill: "currentColor", stroke: "none" })] })),
    check: ({ size = 14 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: _jsx("path", { d: "M3.2 8.4 6.5 11.7 12.8 4.6", strokeLinecap: "round", strokeLinejoin: "round" }) })),
    server: ({ size = 14 }) => (_jsxs("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("rect", { x: "2.3", y: "2.5", width: "11.4", height: "4.4", rx: "1" }), _jsx("rect", { x: "2.3", y: "9.1", width: "11.4", height: "4.4", rx: "1" }), _jsx("circle", { cx: "4.6", cy: "4.7", r: "0.65", fill: "currentColor", stroke: "none" }), _jsx("circle", { cx: "4.6", cy: "11.3", r: "0.65", fill: "currentColor", stroke: "none" })] })),
    shield: ({ size = 14 }) => (_jsx("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: _jsx("path", { d: "M8 2 13 4v3.8c0 3.1-2.1 5.3-5 6.2-2.9-.9-5-3.1-5-6.2V4L8 2Z", strokeLinejoin: "round" }) })),
};
export function TermModal({ open, onClose, title, description, children, statusBar, footer, }) {
    const NativeModal = typeof lib.Modal === 'function' ? lib.Modal : undefined;
    const dialogRef = useRef(null);
    useEffect(() => {
        if (!open || NativeModal)
            return;
        const onKeyDown = (event) => {
            if (event.key === 'Escape')
                onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [open, onClose, NativeModal]);
    if (!open)
        return null;
    const modalInner = (_jsxs(_Fragment, { children: [_jsxs("div", { className: "sessivra-term-modal-head", children: [_jsxs("div", { className: "sessivra-term-modal-head-text", children: [_jsx("h2", { className: "sessivra-term-modal-title", children: title }), description && _jsx("p", { className: "sessivra-term-modal-desc", children: description })] }), _jsx("button", { type: "button", className: "sessivra-term-modal-close", "aria-label": "\u5173\u95ED", onClick: onClose, children: _jsx("svg", { width: "14", height: "14", viewBox: "0 0 14 14", fill: "none", "aria-hidden": "true", children: _jsx("path", { d: "M3 3L11 11M11 3L3 11", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round" }) }) })] }), _jsx("div", { className: "sessivra-term-modal-body", children: children }), _jsx("div", { className: "sessivra-term-modal-live", role: "status", "aria-live": "polite", "aria-atomic": "true", children: statusBar }), footer && _jsx("div", { className: "sessivra-term-modal-foot", children: footer })] }));
    if (NativeModal) {
        return (_jsx(NativeModal, { open: open, onClose: onClose, title: title, headless: true, className: "sessivra-term-modal-dialog", children: modalInner }));
    }
    return (_jsx("div", { className: "sessivra-term-fb-modal-mask", onClick: onClose, role: "presentation", children: _jsx("div", { ref: dialogRef, role: "dialog", "aria-modal": "true", "aria-label": title, className: "sessivra-term-modal-dialog sessivra-term-fb-modal", onClick: event => event.stopPropagation(), children: modalInner }) }));
}
