import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { CliChatProvider } from './cli-mention.js';
import type { CliMcpProvider } from './cli-chat.js';
import type { CliMcpMount } from './cli-chat-wire.js';
export declare const MCP_ALLOWED_TOOLS: ReadonlySet<string>;
export declare class CliMcpHub implements CliMcpProvider {
    private readonly ctx;
    private server;
    private startPromise;
    private closed;
    private readonly hubAbort;
    private readonly attachments;
    private readonly activeTurns;
    constructor(ctx: Context);
    onTurnStart(agentId: string): void;
    onTurnEnd(agentId: string): void;
    endpointUrl(): Promise<string>;
    attach(agent: Agent, provider: CliChatProvider): Promise<{
        mount: CliMcpMount;
        release: () => void;
    }>;
    close(): Promise<void>;
    private resolveBearer;
    private executeTool;
    private handleRequest;
}
