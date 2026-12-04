import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { SessionId } from '@deepseek-ai/dsh-session';
import { z } from 'zod';
import type { CliChatController } from './cli-chat.js';
import type { Collaboration } from './collaboration.js';
import { type Messenger } from './core.js';
import { type ReferenceTargets } from './reference-target.js';
export declare const listPeersInput: z.ZodObject<{
    scope: z.ZodDefault<z.ZodEnum<{
        all: "all";
        running: "running";
        related: "related";
    }>>;
    query: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const peerReadInput: z.ZodObject<{
    target: z.ZodOptional<z.ZodString>;
    afterSeq: z.ZodOptional<z.ZodNumber>;
    beforeSeq: z.ZodOptional<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
    query: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const watchIdleInput: z.ZodObject<{
    target: z.ZodOptional<z.ZodString>;
    selectionRevision: z.ZodOptional<z.ZodString>;
    ttl: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare class IdleWatcher {
    private readonly ctx;
    private readonly messenger;
    private readonly referenceTargets;
    private readonly isForeign;
    private readonly watches;
    private readonly transport;
    constructor(ctx: Context, messenger: Messenger, referenceTargets: ReferenceTargets, isForeign: (agent: Agent) => boolean);
    private sweep;
    private latestExcerpt;
    private resolveTargetCwd;
    watch(caller: Agent, args: {
        target?: string;
        selectionRevision?: string;
        ttl?: number;
        afterMessageId?: string;
    }, signal: AbortSignal): Promise<{
        status: "already-replied";
        target: string;
        targetStatus: import("@deepseek-ai/dsh-agent").AgentStatus | "cold";
        watchId?: undefined;
        expiresAt?: undefined;
    } | {
        latestExcerpt?: string | undefined;
        status: "already-idle";
        target: string;
        targetStatus: import("@deepseek-ai/dsh-agent").AgentStatus | "cold";
        watchId?: undefined;
        expiresAt?: undefined;
    } | {
        watchId: string;
        status: "watching";
        target: string;
        targetStatus: import("@deepseek-ai/dsh-agent").AgentStatus | "cold";
        expiresAt: number;
    }>;
    onReplySent(replyToMessageId: string): void;
    onAgentStatus(agent: Agent, status: string): void;
    onAgentDisposed(agent: Agent): void;
    clear(): void;
}
export declare function installPeerTools(ctx: Context, messenger: Messenger, collaboration: Collaboration, referenceTargets: ReferenceTargets, cliChat: CliChatController | undefined, isForeign: (agent: Agent) => boolean): {
    idleWatcher: IdleWatcher;
    listPeers: (caller: Agent, input: z.output<typeof listPeersInput>) => Promise<{
        sessionId: SessionId;
        total: number;
        truncated: boolean;
        items: {
            managedTask?: {
                id: string;
                title: string;
                status: string;
                label: string;
                revision: number;
                appliedRevision: number;
                pendingUpdate: boolean;
                queued: number;
                updatedAt: number;
            } | undefined;
            canMessageNow: boolean;
            canReadNow: boolean;
            howToMessage: "direct" | "reply_only" | "call_selected_target_then_send" | "ask_user_to_at_mention" | "read_only";
            inboundMode?: import("./core.js").Mode | undefined;
            status: "idle" | "running" | "cold";
            cliProvider: import("./cli-mention.js").CliChatProvider | null;
            parentId?: string | undefined;
            subagentKind?: "unknown" | "teammate" | "standalone" | undefined;
            subagentMode?: "unknown" | "external" | "continuable" | "one-shot" | undefined;
            openable?: boolean | undefined;
            workspace: string | null;
            relation: "subagent" | "child" | "teammate" | "peer" | "parent" | "referenced" | "paired-peer";
            subagent: boolean;
            alias?: string | undefined;
            id: string;
            label: string;
        }[];
    }>;
    readPeer: (caller: Agent, input: z.output<typeof peerReadInput>, signal: AbortSignal) => Promise<{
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
        target: string;
        targetStatus: import("@deepseek-ai/dsh-agent").AgentStatus | "cold";
        latestSeq: number;
    }>;
};
