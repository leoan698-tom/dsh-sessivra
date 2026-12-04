import type { Context } from '@deepseek-ai/cordis';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type { TerminalManager } from './terminal-engine.js';
export declare class SessivraTerminalsRemote extends TypertRemoteService {
    private readonly manager;
    constructor(ctx: Context, manager: TerminalManager);
    private owner;
    listProfiles(raw?: unknown): Promise<{
        profiles: {
            id: string;
            name: string;
            group: string;
            kind: "ssh" | "local-shell" | "wsl" | "local-admin";
            shellDialect: "cmd" | "pwsh" | "powershell" | "bash" | "sh" | "zsh";
            elevated: boolean;
            securityPolicy: {
                level: "unrestricted" | "guard-destructive" | "allowlist-only" | "confirm-all";
                allowlist: {
                    id: string;
                    pattern: string;
                    match: "exact" | "prefix" | "regex";
                    note?: string | undefined;
                }[];
            };
            createdAt: number;
            updatedAt: number;
            hasPassword: boolean;
            hasPrivateKeyContent: boolean;
            hasPassphrase: boolean;
            builtin?: boolean | undefined;
            host?: string | undefined;
            port?: number | undefined;
            username?: string | undefined;
            authType?: "agent" | "password" | "privateKey" | undefined;
            privateKeyPath?: string | undefined;
            jumpHost?: string | undefined;
            strictHostKeyChecking?: "accept-new" | "yes" | "no" | undefined;
            executable?: string | undefined;
            args?: string[] | undefined;
            wslDistro?: string | undefined;
            defaultCwd?: string | undefined;
            env?: Record<string, string> | undefined;
        }[];
    }>;
    upsertProfile(raw: unknown): Promise<{
        profile: {
            id: string;
            name: string;
            group: string;
            kind: "ssh" | "local-shell" | "wsl" | "local-admin";
            shellDialect: "cmd" | "pwsh" | "powershell" | "bash" | "sh" | "zsh";
            elevated: boolean;
            securityPolicy: {
                level: "unrestricted" | "guard-destructive" | "allowlist-only" | "confirm-all";
                allowlist: {
                    id: string;
                    pattern: string;
                    match: "exact" | "prefix" | "regex";
                    note?: string | undefined;
                }[];
            };
            createdAt: number;
            updatedAt: number;
            hasPassword: boolean;
            hasPrivateKeyContent: boolean;
            hasPassphrase: boolean;
            builtin?: boolean | undefined;
            host?: string | undefined;
            port?: number | undefined;
            username?: string | undefined;
            authType?: "agent" | "password" | "privateKey" | undefined;
            privateKeyPath?: string | undefined;
            jumpHost?: string | undefined;
            strictHostKeyChecking?: "accept-new" | "yes" | "no" | undefined;
            executable?: string | undefined;
            args?: string[] | undefined;
            wslDistro?: string | undefined;
            defaultCwd?: string | undefined;
            env?: Record<string, string> | undefined;
        };
    }>;
    deleteProfile(raw: unknown): Promise<{
        deleted: boolean;
    }>;
    testConnection(raw: unknown): Promise<import("./terminal-contract.js").TerminalConnectionTestResult>;
    addAllowRule(raw: unknown): Promise<{
        profile: {
            id: string;
            name: string;
            group: string;
            kind: "ssh" | "local-shell" | "wsl" | "local-admin";
            shellDialect: "cmd" | "pwsh" | "powershell" | "bash" | "sh" | "zsh";
            elevated: boolean;
            securityPolicy: {
                level: "unrestricted" | "guard-destructive" | "allowlist-only" | "confirm-all";
                allowlist: {
                    id: string;
                    pattern: string;
                    match: "exact" | "prefix" | "regex";
                    note?: string | undefined;
                }[];
            };
            createdAt: number;
            updatedAt: number;
            hasPassword: boolean;
            hasPrivateKeyContent: boolean;
            hasPassphrase: boolean;
            builtin?: boolean | undefined;
            host?: string | undefined;
            port?: number | undefined;
            username?: string | undefined;
            authType?: "agent" | "password" | "privateKey" | undefined;
            privateKeyPath?: string | undefined;
            jumpHost?: string | undefined;
            strictHostKeyChecking?: "accept-new" | "yes" | "no" | undefined;
            executable?: string | undefined;
            args?: string[] | undefined;
            wslDistro?: string | undefined;
            defaultCwd?: string | undefined;
            env?: Record<string, string> | undefined;
        };
    }>;
    removeAllowRule(raw: unknown): Promise<{
        profile: {
            id: string;
            name: string;
            group: string;
            kind: "ssh" | "local-shell" | "wsl" | "local-admin";
            shellDialect: "cmd" | "pwsh" | "powershell" | "bash" | "sh" | "zsh";
            elevated: boolean;
            securityPolicy: {
                level: "unrestricted" | "guard-destructive" | "allowlist-only" | "confirm-all";
                allowlist: {
                    id: string;
                    pattern: string;
                    match: "exact" | "prefix" | "regex";
                    note?: string | undefined;
                }[];
            };
            createdAt: number;
            updatedAt: number;
            hasPassword: boolean;
            hasPrivateKeyContent: boolean;
            hasPassphrase: boolean;
            builtin?: boolean | undefined;
            host?: string | undefined;
            port?: number | undefined;
            username?: string | undefined;
            authType?: "agent" | "password" | "privateKey" | undefined;
            privateKeyPath?: string | undefined;
            jumpHost?: string | undefined;
            strictHostKeyChecking?: "accept-new" | "yes" | "no" | undefined;
            executable?: string | undefined;
            args?: string[] | undefined;
            wslDistro?: string | undefined;
            defaultCwd?: string | undefined;
            env?: Record<string, string> | undefined;
        };
    }>;
    listSessions(): {
        controlModes: readonly ["shared", "agent-busy", "user-locked"];
        sessions: import("./terminal-schema.js").TerminalSessionSummary[];
        approvals: import("./terminal-schema.js").PendingTerminalApproval[];
    };
    openSession(raw: unknown): Promise<{
        session: import("./terminal-schema.js").TerminalSessionSummary;
    }>;
    readScreen(raw: unknown): import("./terminal-schema.js").TerminalScreenSnapshot;
    readRawOutput(raw: unknown): import("./terminal-schema.js").TerminalRawOutputSlice;
    writeInput(raw: unknown): Promise<{
        ok: boolean;
        screen: import("./terminal-schema.js").TerminalScreenSnapshot;
        raw: import("./terminal-schema.js").TerminalRawOutputSlice;
    }>;
    runUserCommand(raw: unknown): Promise<{
        ok: boolean;
        screen: import("./terminal-schema.js").TerminalScreenSnapshot;
        raw: import("./terminal-schema.js").TerminalRawOutputSlice;
    }>;
    setControlMode(raw: unknown): {
        session: import("./terminal-schema.js").TerminalSessionSummary;
    };
    interruptSession(raw: unknown): Promise<{
        session: import("./terminal-schema.js").TerminalSessionSummary;
    }>;
    resizeSession(raw: unknown): {
        ok: boolean;
    };
    closeSession(raw: unknown): Promise<{
        closed: boolean;
    }>;
    decideApproval(raw: unknown): Promise<{
        resolved: boolean;
        profile?: import("./terminal-schema.js").TerminalProfile;
    }>;
    sampleMetrics(raw: unknown): Promise<import("./terminal-schema.js").TerminalMetricsSnapshot>;
    listFiles(raw: unknown): Promise<import("./terminal-schema.js").TerminalFileListResult>;
    readFile(raw: unknown): Promise<import("./terminal-schema.js").TerminalFileReadResult>;
    writeFile(raw: unknown): Promise<{
        path: string;
        size: number;
    }>;
    uploadFile(raw: unknown): Promise<{
        path: string;
        size: number;
    }>;
    downloadFile(raw: unknown): Promise<import("./terminal-schema.js").TerminalFileDownloadResult>;
    mkdirPath(raw: unknown): Promise<{
        path: string;
    }>;
    deletePath(raw: unknown): Promise<{
        deleted: boolean;
    }>;
}
