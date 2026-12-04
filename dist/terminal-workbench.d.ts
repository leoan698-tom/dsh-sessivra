import React from 'react';
import type { TerminalStore } from './terminal-store.js';
export declare function TerminalWorkbench({ store, style, showSwitcherBar, onSwitchToDocs, onOpenHostManager, }: {
    store: TerminalStore;
    style: React.CSSProperties;
    showSwitcherBar?: boolean;
    onSwitchToDocs?: () => void;
    onOpenHostManager: () => void;
}): React.JSX.Element;
