import type { TerminalScreenLine } from './terminal-schema.js';
export interface SentinelMatch {
    kind: 'start' | 'done';
    commandId: string;
    exitCode?: number;
    cwd?: string;
}
export declare class TerminalBuffer {
    private lines;
    private baseLineNumber;
    private cols;
    private rows;
    private viewportTop;
    private cursorRow;
    private cursorCol;
    private currentStyle;
    private escapeState;
    private escapeBuf;
    private revisionValue;
    private listeners;
    private sentinelHandler?;
    private protocolReplyHandler?;
    setSentinelHandler(handler: ((match: SentinelMatch, lineNumber: number) => void) | undefined): void;
    setProtocolReplyHandler(handler: ((reply: string) => void) | undefined): void;
    getCursor(): {
        lineNumber: number;
        col: number;
    };
    resize(cols: number, rows: number): void;
    get revision(): number;
    private effectiveCount;
    get totalLines(): number;
    onChange(listener: () => void): () => void;
    private emitChange;
    append(chunk: string): void;
    private ensureRow;
    private activeAbsRow;
    private activeLine;
    private writeChar;
    private settleSentinelAtRow;
    private lineFeed;
    private reverseIndex;
    private moveCursorRow;
    private applyCsi;
    private projectLine;
    readLatest(maxLines?: number): {
        fromLine: number;
        lines: TerminalScreenLine[];
    };
    readRange(fromLine?: number, limit?: number): {
        fromLine: number;
        lines: TerminalScreenLine[];
        totalLines: number;
    };
    readTextRange(fromLine: number, maxBytes?: number): {
        text: string;
        truncated: boolean;
    };
    summarizeForModel(fromLine: number, exitCode: number | null, maxBytes?: number): {
        text: string;
        truncated: boolean;
    };
}
