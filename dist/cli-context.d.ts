import type { Context } from '@deepseek-ai/cordis';
import type { LlmCallConfig } from '@deepseek-ai/dsh-llm';
import type { SessionEvent } from '@deepseek-ai/dsh-session';
import { type CliChatProvider } from './cli-mention.js';
import { type MemoryEntry } from './session-memory-contract.js';
export interface SessionTranscriptEntry {
    seq: number;
    role: 'user' | 'assistant';
    actor: string;
    provider?: CliChatProvider | 'deepseek';
    time: number;
    text: string;
    changedFiles: string[];
}
export declare function extractChangedFiles(text: string): string[];
export declare function extractSessionEntries(events: readonly SessionEvent[], excludeUserMessageIds?: ReadonlySet<string>): SessionTranscriptEntry[];
export declare function collectDeltaEntries(events: readonly SessionEvent[], options: {
    targetProvider: CliChatProvider;
    watermark: number;
    excludeUserMessageIds?: ReadonlySet<string>;
}): {
    entries: SessionTranscriptEntry[];
    maxSeq: number;
    changedFiles: string[];
};
export declare function formatRawDelta(entries: readonly SessionTranscriptEntry[], changedFiles: readonly string[], maxEntryChars?: number): string;
export declare function buildHandoffDeltaBlock(ctx: Context, entries: readonly SessionTranscriptEntry[], changedFiles: readonly string[], options: {
    baseline?: LlmCallConfig;
    signal: AbortSignal;
    compressThreshold?: number;
    maxFallbackChars?: number;
}): Promise<{
    block: string;
    compressed: boolean;
}>;
export declare function memorySignature(entries: readonly MemoryEntry[]): string;
export declare function formatMemoryBlock(entries: readonly MemoryEntry[], maxChars?: number, options?: {
    activePaths?: readonly string[];
}): string;
export interface RateLimitDetection {
    isRateLimit: boolean;
    retryAfterMs: number;
    reason: string;
}
export declare function detectRateLimitError(message: string): RateLimitDetection;
export declare function readBoundedSessionHistory(events: readonly SessionEvent[], options?: {
    afterSeq?: number;
    beforeSeq?: number;
    limit?: number;
    query?: string;
}): {
    trust: string;
    totalMatched: number;
    returned: number;
    hasMoreBefore: boolean;
    hasMoreAfter: boolean;
    truncated: boolean;
    entries: {
        changedFiles?: string[] | undefined;
        seq: number;
        role: "assistant" | "user";
        actor: string;
        time: number;
        text: string;
        textTruncated: boolean;
    }[];
};
