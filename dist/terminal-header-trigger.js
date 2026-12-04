import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useSyncExternalStore } from 'react';
import { terminalStyles } from './terminal-styles.js';
import { TermIcons, TermStateDot, TermTooltip } from './terminal-ui-primitives.js';
export function TerminalHeaderTrigger(props) {
    const snap = useSyncExternalStore(props.termStore.subscribe, props.termStore.getSnapshot, props.termStore.getSnapshot);
    const sessionCwd = props.useSessions(list => {
        const row = list.byId[props.sessionId];
        const proj = (row?.projectionValues ?? list.projectionsBySession?.[props.sessionId]?.values);
        const wd = proj?.workingDirectory;
        return typeof wd === 'string' && wd ? wd : row?.cwd;
    });
    const busySession = snap.sessions.find(s => s.controlMode === 'agent-busy');
    const pendingCount = snap.approvals.length;
    const active = snap.open && snap.activeRightTab === 'terminal';
    const tooltip = pendingCount > 0
        ? `终端 · ${pendingCount} 条命令待确认`
        : busySession
            ? `终端 · ${busySession.profileName} 执行中`
            : active
                ? '收起终端'
                : '打开终端';
    return (_jsxs(_Fragment, { children: [_jsx("style", { children: terminalStyles }), _jsx(TermTooltip, { label: tooltip, side: "bottom", children: _jsxs("button", { id: `sessivra-term-trigger-${props.sessionId}`, type: "button", className: "sessivra-term-trigger", "data-sessivra-term-trigger": "true", "data-active": active, "data-busy": Boolean(busySession), "data-approval": pendingCount > 0, "aria-label": tooltip, onPointerDown: event => event.stopPropagation(), onClick: event => {
                        event.stopPropagation();
                        props.termStore.toggleForContext({ sessionId: props.sessionId, cwd: sessionCwd });
                    }, children: [_jsx(TermIcons.terminal, { size: 15 }), (pendingCount > 0 || busySession) && (_jsx("span", { className: "sessivra-term-trigger-dot", "aria-hidden": "true", children: _jsx(TermStateDot, { state: pendingCount > 0 ? 'warning' : 'ongoing', size: 6 }) }))] }) })] }));
}
