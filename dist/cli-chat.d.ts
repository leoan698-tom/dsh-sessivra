import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { z } from 'zod';
import { type CliChatProvider } from './cli-mention.js';
import { type CliCommandCandidate, type CliSessionSettings } from './cli-commands.js';
import { type CliMcpMount } from './cli-chat-wire.js';
import { type CliRuntimeStats } from './cli-pool.js';
import { type CliCapabilities, type CliTaskCategory, type LocalCli } from './local-cli.js';
import type { MemoryEntry } from './session-memory-contract.js';
export declare const cliProviderId = "sessivra-cli";
declare const entry: z.ZodObject<{
    id: z.ZodString;
    cwd: z.ZodString;
    originalCwd: z.ZodOptional<z.ZodString>;
    sourceFile: z.ZodOptional<z.ZodString>;
    sourceUpdatedAt: z.ZodOptional<z.ZodNumber>;
    lastSelfWriteAt: z.ZodOptional<z.ZodNumber>;
    lastSyncedSeq: z.ZodOptional<z.ZodNumber>;
    lastMemorySignature: z.ZodOptional<z.ZodString>;
    lastSkillContractSignature: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type CliSessionBinding = z.infer<typeof entry>;
export interface CliSessionStateView {
    activeProvider: CliChatProvider | null;
    settings: CliSessionSettings;
    capabilities: CliCapabilities | null;
    commands: CliCommandCandidate[];
}
export interface CliMcpProvider {
    attach(agent: Agent, provider: CliChatProvider): Promise<{
        mount: CliMcpMount;
        release: () => void;
    }>;
    onTurnStart(agentId: string): void;
    onTurnEnd(agentId: string): void;
}
export interface CliDelegateInput {
    provider: CliChatProvider | 'auto';
    routedFromAuto?: boolean;
    routeReason?: string;
    taskType?: CliTaskCategory;
    prompt: string;
    sessionId?: string;
    allowFallback?: boolean;
}
export interface CliDelegateResult {
    provider: CliChatProvider;
    routedFrom?: 'auto';
    routeReason?: string;
    fallbacks?: {
        from: CliChatProvider;
        to: CliChatProvider;
        reason: string;
    }[];
    status: 'completed' | 'failed' | 'timed_out';
    sessionId?: string;
    exitCode: number | null;
    pooled: boolean;
    output: string;
    outputTruncated: boolean;
    changedFiles?: string[];
    turnRef?: string;
    diagnostic?: string;
}
export type CliSkillContractReader = (input: {
    cwd?: string;
    prompt: string;
    changedFiles?: readonly string[];
    taskType?: CliTaskCategory;
}) => Promise<{
    block: string;
    signature: string;
}>;
export type CliPostTurnSkillAuditor = (input: {
    sessionId: string;
    provider: CliChatProvider;
    turn: number;
    cwd: string;
    changedFiles: readonly string[];
    outputText?: string;
}) => Promise<void>;
export interface CliChatController {
    bindSession(dshSessionId: string, provider: CliChatProvider, binding: CliSessionBinding): Promise<void>;
    setPreferredProvider(dshSessionId: string, provider: CliChatProvider): Promise<void>;
    getBinding(dshSessionId: string, provider?: CliChatProvider): {
        provider: CliChatProvider;
        binding: CliSessionBinding;
    } | undefined;
    findSessionByExternalId(provider: CliChatProvider, externalId: string): string | undefined;
    sessionConfigView(dshSessionId: string): CliSessionStateView;
    updateSessionSettings(dshSessionId: string, patch: {
        subModel?: string | null;
        mode?: string | null;
        effort?: string | null;
    }): Promise<CliSessionStateView>;
    setMcpProvider(mcp: CliMcpProvider): void;
    setTaskSnapshot(reader: (agent: Agent) => string): void;
    setMemoryReader(reader: (sessionId: string) => MemoryEntry[]): void;
    setSkillContractReader(reader: CliSkillContractReader): void;
    setSkillCommandFilter(filter: (name: string) => boolean): void;
    setPostTurnSkillAuditor(auditor: CliPostTurnSkillAuditor): void;
    setForeignChecker(checker: (agent: Agent) => boolean): void;
    delegateTurn(agent: Agent, input: CliDelegateInput, signal: AbortSignal): Promise<CliDelegateResult>;
    runGroupMemberTurn(input: {
        poolKey: string;
        provider: CliChatProvider;
        cwd: string;
        previousSessionId?: string;
        prompt: string;
        subModel?: string;
        effort?: string;
        allowWrite: boolean;
        onSessionId?: (externalId: string) => Promise<void> | void;
        onTextDelta: (delta: string) => void;
        onReasoningDelta?: (delta: string) => void;
    }, signal: AbortSignal): Promise<{
        status: 'completed' | 'failed' | 'timed_out' | 'aborted';
        sessionId?: string;
        pooled: boolean;
        changedFiles?: string[];
        error?: string;
    }>;
    evictGroupMember(poolKey: string, provider?: CliChatProvider): Promise<void>;
    runtimeStats(): CliRuntimeStats;
}
export declare function installCliChat(ctx: Context, localCli: LocalCli, chatOptions?: {
    maxAutoRoundtrips?: number;
}): Promise<CliChatController>;
export {};
