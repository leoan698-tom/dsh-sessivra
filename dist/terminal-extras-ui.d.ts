import React from 'react';
import type { TerminalSessionSummary } from './terminal-schema.js';
import type { TerminalStore } from './terminal-store.js';
export declare function WaitingInputBanner({ session, onInterrupt, }: {
    session: TerminalSessionSummary;
    onInterrupt(): void;
}): React.JSX.Element | null;
export declare function TerminalMonitorBar({ store, session, active, }: {
    store: TerminalStore;
    session: TerminalSessionSummary;
    active: boolean;
}): React.JSX.Element;
export declare function TerminalFilesDrawer({ store, session, heightPercent, onHeightPercentChange, onClose, }: {
    store: TerminalStore;
    session: TerminalSessionSummary;
    heightPercent: number;
    onHeightPercentChange(nextPercent: number): void;
    onClose(): void;
}): React.JSX.Element;
