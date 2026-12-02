import type { Context } from '@deepseek-ai/cordis';
import { z } from 'zod';
import { externalProvider, type externalCliSchema } from './external-cli.js';
export type CliProvider = z.output<typeof externalProvider>;
export declare const cliTaskCategories: readonly ["coding", "review", "research", "frontend", "general"];
export declare const cliTaskCategorySchema: z.ZodEnum<{
    coding: "coding";
    review: "review";
    research: "research";
    frontend: "frontend";
    general: "general";
}>;
export type CliTaskCategory = z.output<typeof cliTaskCategorySchema>;
export type CliRoutingPolicy = {
    maxConcurrentPerCli: number;
    fallbackOrder: CliProvider[];
    taskRoutes: Record<CliTaskCategory, CliProvider>;
};
export type CliRouteResolution = {
    provider: CliProvider;
    category: CliTaskCategory;
    reason: string;
    candidates: CliProvider[];
};
type Config = z.output<typeof externalCliSchema>;
type Auth = 'signed-in' | 'signed-out' | 'unknown';
export type EffectiveCliConfig = {
    executable: string;
    timeoutSeconds: number;
    approvalTimeoutSeconds: number;
    dispatchApproval: 'ask' | 'direct';
    concurrentWriteSeconds: number;
    source: 'patch' | 'desktop';
};
export type CliCapabilities = {
    loadSession?: boolean;
    resumeSession?: boolean;
    listSessions?: boolean;
    imageInput?: boolean;
    efforts?: string[];
    models?: {
        id: string;
        name: string;
    }[];
    modes?: {
        id: string;
        name: string;
        description?: string;
    }[];
    commands?: {
        name: string;
        description?: string;
    }[];
};
export type LocalCliStatus = {
    provider: CliProvider;
    installed: boolean;
    version: string | null;
    auth: Auth;
    dispatchConfigured: boolean;
    loginRunning: boolean;
    launchFailed: boolean;
    authUnverified?: boolean;
    rateLimitedUntil?: number;
    rateLimitReason?: string;
};
export type CliChatProviderStatus = {
    provider: CliProvider;
    auth: Auth;
    loginRunning: boolean;
    rateLimitedUntil?: number;
    rateLimitReason?: string;
};
export type LocalCliDetail = {
    provider: CliProvider;
    enabled: boolean;
    lockedByPatch: boolean;
    dispatchApproval: 'ask' | 'direct';
    timeoutSeconds: number;
    authMethod: string | null;
    loginCommand: string;
    capabilities: CliCapabilities;
};
declare const statusRecord: z.ZodObject<{
    provider: z.ZodEnum<{
        claude: "claude";
        codex: "codex";
        grok: "grok";
        agy: "agy";
    }>;
    installed: z.ZodBoolean;
    version: z.ZodNullable<z.ZodString>;
    auth: z.ZodEnum<{
        unknown: "unknown";
        "signed-in": "signed-in";
        "signed-out": "signed-out";
    }>;
    dispatchConfigured: z.ZodBoolean;
    authUnverified: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>;
declare const desktopPref: z.ZodObject<{
    enabled: z.ZodBoolean;
    executable: z.ZodOptional<z.ZodString>;
    timeoutSeconds: z.ZodDefault<z.ZodNumber>;
    dispatchApproval: z.ZodDefault<z.ZodEnum<{
        ask: "ask";
        direct: "direct";
    }>>;
    concurrentWriteSeconds: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
declare const detailRecord: z.ZodObject<{
    authMethod: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    capabilities: z.ZodDefault<z.ZodObject<{
        loadSession: z.ZodOptional<z.ZodBoolean>;
        resumeSession: z.ZodOptional<z.ZodBoolean>;
        listSessions: z.ZodOptional<z.ZodBoolean>;
        imageInput: z.ZodOptional<z.ZodBoolean>;
        efforts: z.ZodOptional<z.ZodArray<z.ZodString>>;
        models: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            name: z.ZodString;
        }, z.core.$strip>>>;
        modes: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            name: z.ZodString;
            description: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>>;
        commands: z.ZodOptional<z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            description: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const cliPreferenceInput: z.ZodObject<{
    provider: z.ZodEnum<{
        claude: "claude";
        codex: "codex";
        grok: "grok";
        agy: "agy";
    }>;
    enabled: z.ZodOptional<z.ZodBoolean>;
    executable: z.ZodOptional<z.ZodString>;
    dispatchApproval: z.ZodOptional<z.ZodEnum<{
        ask: "ask";
        direct: "direct";
    }>>;
    timeoutSeconds: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const cliRoutingPolicySchema: z.ZodObject<{
    maxConcurrentPerCli: z.ZodDefault<z.ZodNumber>;
    fallbackOrder: z.ZodDefault<z.ZodArray<z.ZodEnum<{
        claude: "claude";
        codex: "codex";
        grok: "grok";
        agy: "agy";
    }>>>;
    taskRoutes: z.ZodDefault<z.ZodObject<{
        coding: z.ZodDefault<z.ZodEnum<{
            claude: "claude";
            codex: "codex";
            grok: "grok";
            agy: "agy";
        }>>;
        review: z.ZodDefault<z.ZodEnum<{
            claude: "claude";
            codex: "codex";
            grok: "grok";
            agy: "agy";
        }>>;
        research: z.ZodDefault<z.ZodEnum<{
            claude: "claude";
            codex: "codex";
            grok: "grok";
            agy: "agy";
        }>>;
        frontend: z.ZodDefault<z.ZodEnum<{
            claude: "claude";
            codex: "codex";
            grok: "grok";
            agy: "agy";
        }>>;
        general: z.ZodDefault<z.ZodEnum<{
            claude: "claude";
            codex: "codex";
            grok: "grok";
            agy: "agy";
        }>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const cliRoutingPolicyPatchSchema: z.ZodObject<{
    maxConcurrentPerCli: z.ZodOptional<z.ZodNumber>;
    fallbackOrder: z.ZodOptional<z.ZodArray<z.ZodEnum<{
        claude: "claude";
        codex: "codex";
        grok: "grok";
        agy: "agy";
    }>>>;
    taskRoutes: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
        coding: "coding";
        review: "review";
        research: "research";
        frontend: "frontend";
        general: "general";
    }> & z.core.$partial, z.ZodEnum<{
        claude: "claude";
        codex: "codex";
        grok: "grok";
        agy: "agy";
    }>>>;
}, z.core.$strict>;
export declare const DEFAULT_CLI_ROUTING_POLICY: CliRoutingPolicy;
/** Classifies a free-form task prompt into a routing category when no explicit taskType is supplied. */
export declare function inferTaskCategory(prompt: string): CliTaskCategory;
type CachedStatus = z.output<typeof statusRecord>;
type DesktopPrefs = Partial<Record<CliProvider, z.output<typeof desktopPref>>>;
type StoredDetails = Partial<Record<CliProvider, z.output<typeof detailRecord>>>;
type StoredDomain = {
    rows: CachedStatus[];
    desktop?: DesktopPrefs;
    details?: StoredDetails;
    routing?: CliRoutingPolicy;
};
export declare const cliLoginCommands: Record<CliProvider, string>;
export declare function openLocalCli(ctx: Context, config: Config): Promise<LocalCli>;
export declare function isExecutableFile(path: string): Promise<boolean>;
export declare function findCli(provider: CliProvider, configured?: string): Promise<string | null>;
export declare class LocalCli {
    private config;
    private cached;
    private save?;
    private desktop;
    private detailsMap;
    private saveDomain?;
    private routing;
    private scan?;
    private logins;
    private failures;
    private rateLimits;
    private saving;
    private listeners;
    private closed;
    private readonly lifetime;
    constructor(config: Config, cached?: CachedStatus[], save?: ((rows: CachedStatus[]) => Promise<void>) | undefined, desktop?: DesktopPrefs, detailsMap?: StoredDetails, saveDomain?: ((data: StoredDomain) => Promise<void>) | undefined, routing?: CliRoutingPolicy);
    close(): Promise<void>;
    onChange(listener: () => void): () => void;
    private notify;
    effectiveConfig(provider: CliProvider): EffectiveCliConfig | undefined;
    routingPolicy(): CliRoutingPolicy;
    setRoutingPolicy(raw: z.input<typeof cliRoutingPolicyPatchSchema>): Promise<CliRoutingPolicy>;
    resolveRoute(opts?: {
        preferred?: CliProvider | 'auto';
        taskType?: CliTaskCategory;
        prompt?: string;
        activeCounts?: Partial<Record<CliProvider, number>>;
        exclude?: ReadonlySet<CliProvider>;
    }): CliRouteResolution | null;
    chatProviders(): CliProvider[];
    markRateLimited(provider: CliProvider, reason: string, cooldownMs?: number): void;
    clearRateLimit(provider: CliProvider): void;
    rateLimitFor(provider: CliProvider): {
        until: number;
        remainingMs: number;
        reason: string;
    } | null;
    chatProviderStatuses(): CliChatProviderStatus[];
    knownSignedOut(provider: CliProvider): boolean;
    capabilitiesFor(provider: CliProvider): CliCapabilities;
    recordCapabilities(provider: CliProvider, update: Partial<CliCapabilities>): void;
    details(): LocalCliDetail[];
    configure(raw: z.input<typeof cliPreferenceInput>): Promise<LocalCliDetail[]>;
    enableAllInstalled(): Promise<LocalCliDetail[]>;
    status(refresh?: boolean): Promise<LocalCliStatus[]>;
    private persist;
    private commit;
    private detect;
    login(raw: CliProvider): Promise<'started' | 'already-running' | 'terminal-required' | 'missing'>;
}
export {};
