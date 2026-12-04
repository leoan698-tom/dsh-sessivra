import React from 'react';
import type { IDisposable, Terminal } from '@xterm/xterm';
import type { TerminalRawStreamState } from './terminal-store.js';
/** Keep program OSC palette overrides separate from dynamic DSH defaults. */
export declare class TerminalTheme implements IDisposable {
    private readonly terminal;
    private defaults;
    private readonly indexed;
    private readonly special;
    private readonly subscriptions;
    constructor(terminal: Terminal);
    update(background: string, foreground: string): void;
    get cursor(): string;
    dispose(): void;
    private apply;
}
/** Contrast-aware DOM cursor observer ported from DSH native sidebar-terminal. */
export declare function observeTerminalCursor(terminal: Terminal, node: HTMLElement, preferredCursor: () => string): IDisposable;
export declare function canUseNativeXterm(): boolean;
export declare function NativeXtermScreen({ termSessionId, active, isPty, writable, visible, rawStream, onWriteInput, onRunCommand, onResize, }: {
    termSessionId: string;
    active?: boolean;
    isPty: boolean;
    writable: boolean;
    visible: boolean;
    rawStream?: TerminalRawStreamState;
    onWriteInput: (data: string) => void;
    onRunCommand: (command: string) => void;
    onResize: (cols: number, rows: number) => void;
}): React.JSX.Element;
