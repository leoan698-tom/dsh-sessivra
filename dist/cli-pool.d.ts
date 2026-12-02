import type { CliChatProvider } from './cli-mention.js';
/** Normalizes a workspace path into a canonical lock key safe for Windows case-insensitivity. */
export declare function normalizeWorkspaceLockKey(cwd: string): string;
export type CwdLockHolder = {
    sessionId: string;
    provider: CliChatProvider;
    acquiredAt: number;
};
export type CwdLockSnapshot = {
    cwdKey: string;
    cwd: string;
    holder: CwdLockHolder;
    waiters: number;
};
export type CliPoolEntrySnapshot = {
    key: string;
    sessionId: string;
    provider: CliChatProvider;
    externalSessionId?: string;
    cwd: string;
    turnsServed: number;
    idleMs: number;
};
export type CliRuntimeStats = {
    poolSize: number;
    poolEntries: CliPoolEntrySnapshot[];
    cwdLocks: CwdLockSnapshot[];
    activeByProvider: Record<CliChatProvider, number>;
    waitingByProvider: Record<CliChatProvider, number>;
};
/**
 * Per-workspace FIFO write mutex preventing concurrent external CLI turns
 * from mutating files in the exact same working directory simultaneously.
 */
export declare class CwdWriteMutex {
    private readonly locks;
    acquire(cwd: string, holder: {
        sessionId: string;
        provider: CliChatProvider;
    }, signal: AbortSignal, onContention?: (activeHolder: CwdLockHolder) => void): Promise<() => void>;
    private makeRelease;
    snapshots(): CwdLockSnapshot[];
    closeAll(): void;
}
/**
 * Per-provider concurrency limiter enforcing `maxConcurrentPerCli` across all
 * Mode A and Mode B CLI executions.
 */
export declare class CliConcurrencyGate {
    private readonly getLimit;
    private readonly active;
    private readonly queues;
    constructor(getLimit: (provider: CliChatProvider) => number);
    acquire(provider: CliChatProvider, _sessionId: string, signal: AbortSignal): Promise<() => void>;
    private makeRelease;
    private drain;
    activeCounts(): Record<CliChatProvider, number>;
    waitingCounts(): Record<CliChatProvider, number>;
    closeAll(): void;
}
