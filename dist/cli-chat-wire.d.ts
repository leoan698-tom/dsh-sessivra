import { spawn } from 'node:child_process';
import type { CliChatProvider } from './cli-mention.js';
import { type CliPoolEntrySnapshot } from './cli-pool.js';
import type { CliCapabilities } from './local-cli.js';
export type CliQuestion = {
    id: string;
    header?: string;
    question: string;
    detail?: string;
    options?: {
        label: string;
        description?: string;
    }[];
};
export interface CliImageInput {
    mediaType: string;
    base64: string;
    hostPath?: string;
}
export interface CliMcpMount {
    name: string;
    command: string;
    args: string[];
    env: Record<string, string>;
}
export interface CliTurnOptions {
    subModel?: string;
    mode?: string;
    effort?: string;
    images?: CliImageInput[];
    codexAction?: {
        kind: 'compact';
    } | {
        kind: 'review';
        instructions?: string;
    } | {
        kind: 'skill';
        name: string;
        path?: string;
    };
    mcp?: CliMcpMount;
    onSteerReady?: (steer: ((input: string) => Promise<boolean>) | undefined) => void;
    onCapabilities?: (caps: Partial<CliCapabilities>) => void;
}
export type Bridge = {
    session: (id: string) => Promise<void>;
    write: (text: string) => void;
    reasoning?: (text: string) => void;
    approve: (tool: string, reason: string, meta?: {
        mcpServer?: string;
        toolName?: string;
    }) => Promise<boolean>;
    ask: (questions: CliQuestion[]) => Promise<Record<string, string[]>>;
};
export type CliTurnInput = {
    prompt: string;
    bridge: Bridge;
    signal: AbortSignal;
    options?: CliTurnOptions;
};
export type CliTurnResult = {
    sessionId?: string;
    pooled: boolean;
    exitCode: number;
};
export type CliWireError = Error & {
    exitCode?: number;
    stderr?: string;
};
export declare const wireSpawnHook: {
    spawn: typeof spawn;
};
export interface WarmWireSession {
    readonly provider: CliChatProvider;
    readonly externalSessionId: string | undefined;
    isAlive(): boolean;
    runTurn(input: CliTurnInput): Promise<{
        sessionId?: string;
        exitCode: number;
    }>;
    close(): Promise<void>;
}
declare const defaultCodex: (exe: string, cwd: string, previous: string | undefined, prompt: string, bridge: Bridge, signal: AbortSignal, options?: CliTurnOptions) => Promise<void>;
export declare const cliChatTurn: Record<CliChatProvider, typeof defaultCodex>;
export type PooledCliTurnInput = {
    dshSessionId: string;
    provider: CliChatProvider;
    exe: string;
    cwd: string;
    previous?: string;
    prompt: string;
    bridge: Bridge;
    signal: AbortSignal;
    options?: CliTurnOptions;
    acquireMcp?: () => Promise<{
        mount: CliMcpMount;
        release: () => void;
    } | undefined>;
};
/**
 * Maintains warm persistent protocol sessions keyed by `[dshSessionId, provider]`
 * to avoid cold spawn + handshake overhead on consecutive turns.
 */
export declare function createCliConnectionPool(config?: {
    idleTtlMs?: number;
    maxEntries?: number;
}): {
    runTurn(input: PooledCliTurnInput): Promise<CliTurnResult>;
    evict(dshSessionId: string, provider?: CliChatProvider): Promise<void>;
    snapshots(): CliPoolEntrySnapshot[];
    closeAll(): Promise<void>;
};
export type CliConnectionPool = ReturnType<typeof createCliConnectionPool>;
export {};
