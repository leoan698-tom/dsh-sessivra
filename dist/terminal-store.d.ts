import type { TerminalRemoteApi, TerminalTestDraftInput, TerminalUpsertProfileInput } from './terminal-contract.js';
import type { PendingTerminalApproval, TerminalProfile, TerminalScreenLine, TerminalSessionSummary } from './terminal-schema.js';
export type RightPaneMode = 'terminal' | 'docs';
export interface TerminalRawStreamState {
    seq: number;
    generation: number;
    totalChars: number;
    chunks: Array<{
        seq: number;
        data: string;
    }>;
}
export interface TerminalStoreState {
    profiles: TerminalProfile[];
    sessions: TerminalSessionSummary[];
    approvals: PendingTerminalApproval[];
    screens: Record<string, {
        revision: number;
        totalLines: number;
        lines: TerminalScreenLine[];
        cursor?: {
            lineNumber: number;
            col: number;
        };
    }>;
    rawStreams: Record<string, TerminalRawStreamState>;
    preferredSize?: {
        cols: number;
        rows: number;
    };
    activeTermId?: string;
    contextSessionId?: string;
    contextCwd?: string;
    open: boolean;
    openingDefault: boolean;
    fullscreen: boolean;
    widthRatio: number;
    activeRightTab: RightPaneMode;
    loading: boolean;
    error: string;
}
export type TerminalStore = ReturnType<typeof createTerminalStore>;
export declare function createTerminalStore(api: TerminalRemoteApi): {
    getSnapshot: () => TerminalStoreState;
    subscribe(listener: () => void): () => void;
    setContext(ctx: {
        sessionId?: string;
        cwd?: string;
    }): void;
    setOpen(open: boolean): void;
    toggleOpen(): void;
    ensureDefaultSession(ctx?: {
        sessionId?: string;
        cwd?: string;
    }): Promise<TerminalSessionSummary | undefined>;
    toggleForContext(ctx?: {
        sessionId?: string;
        cwd?: string;
    }): void;
    setFullscreen(fullscreen: boolean): void;
    setWidthRatio(ratio: number): void;
    setActiveRightTab(tab: RightPaneMode): void;
    selectTermSession(termSessionId: string): void;
    refreshProfiles(refreshBuiltins?: boolean): Promise<{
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
    }[]>;
    refreshScreen(termSessionId: string): Promise<void>;
    refreshAll(): Promise<void>;
    upsertProfile(input: TerminalUpsertProfileInput): Promise<{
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
    }>;
    deleteProfile(profileId: string): Promise<{
        deleted: boolean;
    }>;
    testConnection(profileId: string): Promise<import("./terminal-contract.js").TerminalConnectionTestResult>;
    testDraftConnection(draft: TerminalTestDraftInput): Promise<import("./terminal-contract.js").TerminalConnectionTestResult>;
    addAllowRule(profileId: string, pattern: string, match?: "prefix" | "exact" | "regex", note?: string): Promise<{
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
    }>;
    removeAllowRule(profileId: string, ruleId: string): Promise<{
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
    }>;
    openSession(profileId?: string, cwd?: string, reuseExisting?: boolean, sessionId?: string): Promise<TerminalSessionSummary>;
    writeInput(termSessionId: string, data: string): Promise<void>;
    runUserCommand(termSessionId: string, command: string): Promise<void>;
    resizeSession(termSessionId: string, cols: number, rows: number): Promise<void>;
    refreshRawOutput(termSessionId: string): Promise<void>;
    setControlMode(termSessionId: string, mode: "shared" | "user-locked"): Promise<void>;
    interruptSession(termSessionId: string): Promise<void>;
    closeSession(termSessionId: string): Promise<void>;
    decideApproval(approvalId: string, decision: "allow-once" | "allow-and-whitelist" | "reject", allowRule?: {
        pattern: string;
        match: "prefix" | "exact";
        note?: string;
    }): Promise<void>;
    sampleMetrics(termSessionId: string): Promise<import("./terminal-schema.js").TerminalMetricsSnapshot>;
    listFiles(termSessionId: string, path?: string): Promise<import("./terminal-schema.js").TerminalFileListResult>;
    readFile(termSessionId: string, path: string, maxBytes?: number): Promise<import("./terminal-schema.js").TerminalFileReadResult>;
    writeFile(termSessionId: string, path: string, content: string): Promise<{
        path: string;
        size: number;
    }>;
    uploadFile(termSessionId: string, dirPath: string, fileName: string, dataBase64: string): Promise<{
        path: string;
        size: number;
    }>;
    downloadFile(termSessionId: string, path: string, maxBytes?: number): Promise<import("./terminal-schema.js").TerminalFileDownloadResult>;
    mkdirPath(termSessionId: string, dirPath: string, name: string): Promise<{
        path: string;
    }>;
    deletePath(termSessionId: string, path: string): Promise<{
        deleted: boolean;
    }>;
    dispose(): void;
};
