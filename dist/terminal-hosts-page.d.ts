import React from 'react';
import type { TerminalStore } from './terminal-store.js';
export declare function TerminalHostsPage({ store, onOpenWorkbench, onOpenHostManager, }: {
    store: TerminalStore;
    onOpenWorkbench: () => void;
    onOpenHostManager?: () => void;
}): React.JSX.Element;
