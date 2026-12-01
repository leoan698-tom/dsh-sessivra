import type { Agent } from '@deepseek-ai/dsh-agent';
/** Superagent derives these session IDs from its durable store, independently of display titles. */
export declare function isRepositoryAgent(id?: string | null): boolean;
export declare function requireSessivraSession(id: string): void;
export declare function managedBySuperagent(header: {
    id: string;
    agentPreset?: string;
    parentSession?: string;
}): boolean;
/**
 * Compatibility helper for DSH 0.2.1-rc.5 / 0.2.2-rc.1 (`agents.roots()`) and
 * DSH 0.2.2-rc.5+ runtimes where `roots()` is absent on `ctx.agents`.
 */
export declare function liveRootAgents(agents: {
    list(): Agent[];
    roots?: () => Agent[];
}): Agent[];
