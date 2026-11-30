import { spawn } from 'node:child_process';
import type { CliChatProvider } from './cli-mention.js';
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
export declare const wireSpawnHook: {
    spawn: typeof spawn;
};
declare function codex(exe: string, cwd: string, previous: string | undefined, prompt: string, bridge: Bridge, signal: AbortSignal, options?: CliTurnOptions): Promise<void>;
export declare const cliChatTurn: Record<CliChatProvider, typeof codex>;
export {};
