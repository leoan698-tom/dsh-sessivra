import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cloneElement, useCallback, useEffect, useLayoutEffect, useRef, useState, } from 'react';
const activeTooltipHiders = new Set();
export function canStealDomFocus() {
    if (typeof document === 'undefined')
        return false;
    return typeof document.hasFocus === 'function' ? document.hasFocus() : true;
}
export function focusIfWindowActive(el) {
    if (el && canStealDomFocus()) {
        el.focus({ preventScroll: true });
    }
}
export function dismissAllDocTooltips() {
    for (const hide of activeTooltipHiders) {
        hide();
    }
}
function isFocusVisibleTarget(el) {
    try {
        return typeof el.matches === 'function' && el.matches(':focus-visible');
    }
    catch {
        return false;
    }
}
function assignRef(ref, value) {
    if (!ref)
        return;
    if (typeof ref === 'function') {
        ref(value);
    }
    else if (typeof ref === 'object') {
        ref.current = value;
    }
}
export function DocTooltip({ label, side = 'top', delayMs = 100, disabled = false, children, }) {
    const anchorRef = useRef(null);
    const timerRef = useRef(undefined);
    const pointerDownRef = useRef(false);
    const [open, setOpen] = useState(false);
    const hide = useCallback(() => {
        if (timerRef.current) {
            clearTimeout(timerRef.current);
            timerRef.current = undefined;
        }
        setOpen(false);
    }, []);
    const show = useCallback(() => {
        if (disabled || !label)
            return;
        if (timerRef.current)
            clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
            setOpen(true);
        }, delayMs);
    }, [delayMs, disabled, label]);
    useEffect(() => {
        activeTooltipHiders.add(hide);
        return () => {
            activeTooltipHiders.delete(hide);
        };
    }, [hide]);
    useEffect(() => {
        if (disabled)
            hide();
    }, [disabled, hide]);
    useEffect(() => () => {
        if (timerRef.current)
            clearTimeout(timerRef.current);
    }, []);
    useEffect(() => {
        if (!open || typeof window === 'undefined')
            return;
        const onScroll = () => hide();
        const onPointerOrBlur = () => hide();
        const onKeyDown = (e) => {
            if (e.key === 'Escape')
                hide();
        };
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('pointerdown', onPointerOrBlur, true);
        window.addEventListener('mousedown', onPointerOrBlur, true);
        window.addEventListener('blur', onPointerOrBlur);
        window.addEventListener('keydown', onKeyDown, true);
        return () => {
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('pointerdown', onPointerOrBlur, true);
            window.removeEventListener('mousedown', onPointerOrBlur, true);
            window.removeEventListener('blur', onPointerOrBlur);
            window.removeEventListener('keydown', onKeyDown, true);
        };
    }, [open, hide]);
    useLayoutEffect(() => {
        if (!open || disabled || !label || typeof document === 'undefined' || !document.body || !anchorRef.current) {
            return;
        }
        const bubble = document.createElement('div');
        bubble.className = 'sessivra-doc-tooltip';
        bubble.setAttribute('data-sessivra-tooltip', 'true');
        bubble.setAttribute('role', 'tooltip');
        bubble.textContent = label;
        bubble.style.left = '-9999px';
        bubble.style.top = '-9999px';
        document.body.appendChild(bubble);
        const rect = anchorRef.current.getBoundingClientRect();
        const bw = bubble.offsetWidth || 80;
        const bh = bubble.offsetHeight || 26;
        const gap = 8;
        const margin = 8;
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        let actualSide = side;
        if (side === 'top' && rect.top - bh - gap < margin && rect.bottom + bh + gap <= vh - margin) {
            actualSide = 'bottom';
        }
        else if (side === 'bottom' && rect.bottom + bh + gap > vh - margin && rect.top - bh - gap >= margin) {
            actualSide = 'top';
        }
        else if (side === 'left' && rect.left - bw - gap < margin && rect.right + bw + gap <= vw - margin) {
            actualSide = 'right';
        }
        else if (side === 'right' && rect.right + bw + gap > vw - margin && rect.left - bw - gap >= margin) {
            actualSide = 'left';
        }
        let left = 0;
        let top = 0;
        if (actualSide === 'top') {
            left = rect.left + rect.width / 2 - bw / 2;
            top = rect.top - bh - gap;
        }
        else if (actualSide === 'bottom') {
            left = rect.left + rect.width / 2 - bw / 2;
            top = rect.bottom + gap;
        }
        else if (actualSide === 'left') {
            left = rect.left - bw - gap;
            top = rect.top + rect.height / 2 - bh / 2;
        }
        else {
            left = rect.right + gap;
            top = rect.top + rect.height / 2 - bh / 2;
        }
        left = Math.max(margin, Math.min(vw - bw - margin, left));
        top = Math.max(margin, Math.min(vh - bh - margin, top));
        bubble.setAttribute('data-side', actualSide);
        bubble.style.left = `${Math.round(left)}px`;
        bubble.style.top = `${Math.round(top)}px`;
        return () => {
            bubble.remove();
        };
    }, [open, disabled, side, label]);
    const childProps = children.props;
    const origRef = children.ref;
    return cloneElement(children, {
        ref: (node) => {
            anchorRef.current = node;
            assignRef(origRef, node);
        },
        onMouseEnter: (e) => {
            childProps.onMouseEnter?.(e);
            pointerDownRef.current = false;
            show();
        },
        onMouseLeave: (e) => {
            childProps.onMouseLeave?.(e);
            hide();
        },
        onPointerDown: (e) => {
            childProps.onPointerDown?.(e);
            pointerDownRef.current = true;
            hide();
        },
        onClick: (e) => {
            childProps.onClick?.(e);
            hide();
        },
        onFocus: (e) => {
            childProps.onFocus?.(e);
            if (pointerDownRef.current) {
                pointerDownRef.current = false;
                return;
            }
            if (!canStealDomFocus() || !isFocusVisibleTarget(e.currentTarget)) {
                return;
            }
            show();
        },
        onBlur: (e) => {
            childProps.onBlur?.(e);
            pointerDownRef.current = false;
            hide();
        },
    });
}
const svgBase = (size) => ({
    'aria-hidden': true,
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.45,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
});
export const DocIcons = {
    doc: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("path", { d: "M4 2.5h5.5L12.5 5.5v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1Z" }), _jsx("path", { d: "M9.5 2.5v3h3M5.5 8.5h5M5.5 11h3.5" })] })),
    sheet: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2.2", y: "2.5", width: "11.6", height: "11", rx: "1.6" }), _jsx("path", { d: "M2.2 6h11.6M2.2 9.8h11.6M6.8 6v7.5" })] })),
    outline: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("circle", { cx: "3", cy: "4.2", r: "0.8", fill: "currentColor", stroke: "none" }), _jsx("path", { d: "M5.5 4.2h8" }), _jsx("circle", { cx: "4.8", cy: "8", r: "0.8", fill: "currentColor", stroke: "none" }), _jsx("path", { d: "M7.2 8h6.3" }), _jsx("circle", { cx: "3", cy: "11.8", r: "0.8", fill: "currentColor", stroke: "none" }), _jsx("path", { d: "M5.5 11.8h6.5" })] })),
    chevronDown: ({ size = 11 }) => (_jsx("svg", { ...svgBase(size), strokeWidth: "1.6", children: _jsx("path", { d: "M4 6l4 4 4-4" }) })),
    modeRich: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("path", { d: "M10.8 2.4a1.4 1.4 0 0 1 2 2L5.6 11.6l-2.9.7.7-2.9 7.4-7Z" }), _jsx("path", { d: "M3 13.8h10" })] })),
    modeSuggest: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2.5", y: "2.5", width: "11", height: "11", rx: "1.8" }), _jsx("path", { d: "M5.5 6h5M8 4v4M5.5 11h5" })] })),
    modeReview: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("path", { d: "M1.8 8s2.3-4.2 6.2-4.2S14.2 8 14.2 8s-2.3 4.2-6.2 4.2S1.8 8 1.8 8Z" }), _jsx("circle", { cx: "8", cy: "8", r: "1.7" })] })),
    modeSource: ({ size = 15 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M5.2 4.5 2 8l3.2 3.5M10.8 4.5 14 8l-3.2 3.5M9 3.2l-2 9.6" }) })),
    exportFile: ({ size = 15 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M8 10V2.6M5.2 5.3 8 2.5l2.8 2.8M3 10.5v2a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-2" }) })),
    history: ({ size = 15 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M3.2 8a4.9 4.9 0 1 0 1.3-3.4L2.7 6.3M2.5 3.3v3h3M8 5.2V8l2 1.2" }) })),
    review: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("path", { d: "M3 3h10a1 1 0 0 1 1 1v6.2a1 1 0 0 1-1 1H6.5L3.3 13.7v-2.5H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" }), _jsx("path", { d: "M5.6 7l1.6 1.6 3.2-3.2" })] })),
    expand: ({ size = 15 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M10 2.5h3.5V6M6 13.5H2.5V10M13.5 2.5 9.5 6.5M2.5 13.5l4-4" }) })),
    compress: ({ size = 15 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M13.5 6H10V2.5M2.5 10H6v3.5M10 6l3.5-3.5M6 10l-3.5 3.5" }) })),
    close: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M4 4l8 8M12 4l-8 8" }) })),
    plus: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M8 3.2v9.6M3.2 8h9.6" }) })),
    tabPlus: ({ size = 15 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M2.2 12.5V5a1.4 1.4 0 0 1 1.4-1.4h3l1.4 1.9h4.4A1.4 1.4 0 0 1 13.8 6.9v5.6M8 7.5v3.6M6.2 9.3h3.6" }) })),
    importFolder: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("path", { d: "M2.2 4.4A1.4 1.4 0 0 1 3.6 3h2.7l1.3 1.7h4.8A1.4 1.4 0 0 1 13.8 6.1v5.8a1.4 1.4 0 0 1-1.4 1.4H3.6a1.4 1.4 0 0 1-1.4-1.4V4.4Z" }), _jsx("path", { d: "M8 7v4M6.3 9.3 8 11l1.7-1.7" })] })),
    saveDisk: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("path", { d: "M3.4 2.5h7.3l2.8 2.8v7.3a.9.9 0 0 1-.9.9H3.4a.9.9 0 0 1-.9-.9V3.4a.9.9 0 0 1 .9-.9Z" }), _jsx("path", { d: "M5.5 2.5v3.3h4.4V2.5M5 13.5V9.6h6v3.9" })] })),
    heading: ({ size = 15 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M2.5 3.6v8.8M2.5 8h5M7.5 3.6v8.8M10.3 8.8a1.55 1.55 0 0 1 3 .4c0 1.2-3 2.3-3 3.2h3.2" }) })),
    table: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2.2", y: "2.8", width: "11.6", height: "10.4", rx: "1.5" }), _jsx("path", { d: "M2.2 6.3h11.6M2.2 9.7h11.6M6.5 2.8v10.4" })] })),
    bulletList: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("circle", { cx: "3.2", cy: "4.4", r: "0.9", fill: "currentColor", stroke: "none" }), _jsx("circle", { cx: "3.2", cy: "8", r: "0.9", fill: "currentColor", stroke: "none" }), _jsx("circle", { cx: "3.2", cy: "11.6", r: "0.9", fill: "currentColor", stroke: "none" }), _jsx("path", { d: "M6 4.4h7.5M6 8h7.5M6 11.6h7.5" })] })),
    checkList: ({ size = 15 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M2.4 4.5l1.3 1.3 2.2-2.2M7.8 4.7h5.7M2.6 9.6h2.8v2.8H2.6zM7.8 11h5.7" }) })),
    codeBlock: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2", y: "2.5", width: "12", height: "11", rx: "1.8" }), _jsx("path", { d: "M6.2 6 4.2 8l2 2M9.8 6l2 2-2 2" })] })),
    flowchart: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2", y: "2.8", width: "4.4", height: "3.6", rx: "0.9" }), _jsx("rect", { x: "9.6", y: "9.6", width: "4.4", height: "3.6", rx: "0.9" }), _jsx("path", { d: "M6.4 4.6h2.6a1.1 1.1 0 0 1 1.1 1.1v2.2M8.7 6.8l1.4 1.5 1.4-1.5" })] })),
    image: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2.2", y: "2.8", width: "11.6", height: "10.4", rx: "1.5" }), _jsx("circle", { cx: "5.6", cy: "6", r: "1" }), _jsx("path", { d: "M2.7 11.8l3.3-3.2 2.4 2.2 2-1.8 3 2.8" })] })),
    comment: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("path", { d: "M3 2.8h10a1 1 0 0 1 1 1v6.2a1 1 0 0 1-1 1H6.4L3.2 13.6V11H3a1 1 0 0 1-1-1V3.8a1 1 0 0 1 1-1Z" }), _jsx("path", { d: "M8 5.2v3.4M6.3 6.9h3.4" })] })),
    magicPen: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("path", { d: "M11.2 2.3a1.4 1.4 0 0 1 2 2L6 11.5l-3 .7.7-3 7.5-6.9Z" }), _jsx("path", { d: "M9.6 3.9 11.6 5.9" }), _jsx("path", { d: "M3 3.5h2M4 2.5v2" })] })),
    arrowUp: ({ size = 13 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M8 12.5v-9M4.5 7 8 3.5 11.5 7" }) })),
    arrowDown: ({ size = 13 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M8 3.5v9M4.5 9 8 12.5 11.5 9" }) })),
    trash: ({ size = 13 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M3 4.5h10M6 4.5V3a.8.8 0 0 1 .8-.8h2.4a.8.8 0 0 1 .8.8v1.5M4.5 4.5l.6 8a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8" }) })),
    check: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M3.2 8.3l3.1 3.1 6.5-6.6" }) })),
    reopen: ({ size = 13 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M3.5 6.4H6.8V3.1M3.8 6A4.8 4.8 0 1 1 3.4 9.2" }) })),
    sendUp: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M8 12.5v-9M4.5 7 8 3.5 11.5 7" }) })),
    codeEye: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5" }) })),
    edit: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M10.8 2.6a1.4 1.4 0 0 1 2 2L5.5 12l-2.8.6.6-2.8 7.5-7.2Z" }) })),
    diffCompare: ({ size = 14 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2.2", y: "2.4", width: "11.6", height: "11.2", rx: "1.6" }), _jsx("path", { d: "M5.5 6.1h5M8 3.9v4.4M5.5 10.9h5" })] })),
    restore: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M5.4 4.3 2.5 7.2l2.9 2.9M2.8 7.2h6.5a3.7 3.7 0 1 1 0 7.3H6.8" }) })),
    sigmaSum: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M12.2 3.2H4.2L8.4 8l-4.2 4.8h8" }) })),
    avgBar: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M4.2 3.8h7.6M5 6.8l6 6M11 6.8l-6 6" }) })),
    branchIf: ({ size = 14 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("path", { d: "M5.8 4.4 9.2 7.8 5.8 11.2 2.4 7.8Z" }), _jsx("path", { d: "M9.2 7.8h4.2M11.6 6l1.8 1.8-1.8 1.8" })] })),
    sortAsc: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M2.5 4.5h3.5M2.5 8h5M2.5 11.5h6.5M12.4 12V4M10.4 6l2-2 2 2" }) })),
    sortDesc: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M2.5 4.5h3.5M2.5 8h5M2.5 11.5h6.5M12.4 4v8M10.4 10l2 2 2-2" }) })),
    addRow: ({ size = 14 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2", y: "3.2", width: "9", height: "4.6", rx: "1" }), _jsx("path", { d: "M12.6 9.5v4M10.6 11.5h4M2 11.5h6.2" })] })),
    addCol: ({ size = 14 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2.8", y: "2.2", width: "4.6", height: "9", rx: "1" }), _jsx("path", { d: "M12.2 9.5v4M10.2 11.5h4M10.2 3.5v3.5" })] })),
    delRow: ({ size = 14 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2", y: "3.2", width: "9", height: "4.6", rx: "1" }), _jsx("path", { d: "M10.4 11.5h4M2 11.5h6.2" })] })),
    delCol: ({ size = 14 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2.8", y: "2.2", width: "4.6", height: "9", rx: "1" }), _jsx("path", { d: "M10.2 11.5h4M10.2 3.5v3.5" })] })),
    board: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2", y: "2.5", width: "12", height: "11", rx: "1.6" }), _jsx("rect", { x: "3.8", y: "4.5", width: "3.4", height: "2.8", rx: "0.7" }), _jsx("rect", { x: "8.8", y: "8.7", width: "3.4", height: "2.8", rx: "0.7" }), _jsx("path", { d: "M7.2 5.9h1.8a1 1 0 0 1 1 1v1.8" })] })),
    cursorSelect: ({ size = 15 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M3.5 2.5l8.8 5.2-3.9 1.2-1.8 4.1-3.1-10.5Z" }) })),
    stickyNote: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("path", { d: "M3 2.5h10v7.5L9.8 13.5H3V2.5Z" }), _jsx("path", { d: "M9.5 13.5v-3.5H13" })] })),
    cardNode: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2.2", y: "3.2", width: "11.6", height: "9.6", rx: "1.8" }), _jsx("path", { d: "M4.6 6.4h6.8M4.6 9.3h4.2" })] })),
    diamondNode: ({ size = 15 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M8 2.2 13.8 8 8 13.8 2.2 8 8 2.2Z" }) })),
    frameGroup: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2.2", y: "2.5", width: "11.6", height: "11", rx: "1.6", strokeDasharray: "2.2 1.8" }), _jsx("path", { d: "M4.5 5.3h4.5" })] })),
    textNode: ({ size = 15 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M3.2 4h9.6M8 4v8.5M5.8 12.5h4.4" }) })),
    edgeConnect: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("circle", { cx: "3.8", cy: "11.8", r: "1.6" }), _jsx("circle", { cx: "12.2", cy: "4.2", r: "1.6" }), _jsx("path", { d: "M5.2 10.6C7.5 8.5 8.5 7.5 10.8 5.4" })] })),
    autoLayout: ({ size = 15 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2", y: "6", width: "3.5", height: "4", rx: "0.8" }), _jsx("rect", { x: "10.5", y: "2.5", width: "3.5", height: "4", rx: "0.8" }), _jsx("rect", { x: "10.5", y: "9.5", width: "3.5", height: "4", rx: "0.8" }), _jsx("path", { d: "M5.5 8h2.5M8 4.5v7M8 4.5h2.5M8 11.5h2.5" })] })),
    fitView: ({ size = 14 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("path", { d: "M2.5 5.5V2.5h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3" }), _jsx("rect", { x: "5.5", y: "5.5", width: "5", height: "5", rx: "0.8" })] })),
    zoomIn: ({ size = 14 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("circle", { cx: "7.2", cy: "7.2", r: "4.4" }), _jsx("path", { d: "M10.5 10.5 13.8 13.8M7.2 5.2v4M5.2 7.2h4" })] })),
    zoomOut: ({ size = 14 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("circle", { cx: "7.2", cy: "7.2", r: "4.4" }), _jsx("path", { d: "M10.5 10.5 13.8 13.8M5.2 7.2h4" })] })),
    undo: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M5.5 4.2 2.4 7.3l3.1 3.1M2.8 7.3h6.4a3.6 3.6 0 0 1 0 7.2H6.5" }) })),
    redo: ({ size = 14 }) => (_jsx("svg", { ...svgBase(size), children: _jsx("path", { d: "M10.5 4.2 13.6 7.3l-3.1 3.1M13.2 7.3H6.8a3.6 3.6 0 0 0 0 7.2h2.7" }) })),
    convertTab: ({ size = 14 }) => (_jsxs("svg", { ...svgBase(size), children: [_jsx("rect", { x: "2", y: "2.5", width: "6.2", height: "6.2", rx: "1.2" }), _jsx("rect", { x: "7.8", y: "7.3", width: "6.2", height: "6.2", rx: "1.2" }), _jsx("path", { d: "M10 4.5h3v3M13 4.5l-2.5 2.5" })] })),
};
