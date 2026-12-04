import type { Context } from '@deepseek-ai/cordis';
import { z } from 'zod';
import type { TerminalConnectionTestResult, TerminalDecideApprovalInput, TerminalSecretsPatch, TerminalTestDraftInput, TerminalUpsertProfileInput } from './terminal-contract.js';
import { type AllowRuleMatch, type PendingTerminalApproval, type ShellDialect, type SshAuthType, type StoredTerminalProfile, type TerminalFileDownloadResult, type TerminalFileListResult, type TerminalFileReadResult, type TerminalMetricsSnapshot, type TerminalProfile, type TerminalRawOutputSlice, type TerminalScreenSnapshot, type TerminalSessionSummary } from './terminal-schema.js';
import { type DecryptedTerminalSecrets } from './terminal-vault.js';
export declare const WAITING_INPUT_RE: RegExp;
declare const profilesDomainSchema: z.ZodObject<{
    profiles: z.ZodRecord<z.ZodString, z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        group: z.ZodDefault<z.ZodString>;
        kind: z.ZodEnum<{
            ssh: "ssh";
            "local-shell": "local-shell";
            wsl: "wsl";
            "local-admin": "local-admin";
        }>;
        shellDialect: z.ZodEnum<{
            cmd: "cmd";
            pwsh: "pwsh";
            powershell: "powershell";
            bash: "bash";
            sh: "sh";
            zsh: "zsh";
        }>;
        elevated: z.ZodDefault<z.ZodBoolean>;
        builtin: z.ZodOptional<z.ZodBoolean>;
        host: z.ZodOptional<z.ZodString>;
        port: z.ZodOptional<z.ZodNumber>;
        username: z.ZodOptional<z.ZodString>;
        authType: z.ZodOptional<z.ZodEnum<{
            agent: "agent";
            password: "password";
            privateKey: "privateKey";
        }>>;
        privateKeyPath: z.ZodOptional<z.ZodString>;
        jumpHost: z.ZodOptional<z.ZodString>;
        strictHostKeyChecking: z.ZodOptional<z.ZodEnum<{
            "accept-new": "accept-new";
            yes: "yes";
            no: "no";
        }>>;
        executable: z.ZodOptional<z.ZodString>;
        args: z.ZodOptional<z.ZodArray<z.ZodString>>;
        wslDistro: z.ZodOptional<z.ZodString>;
        defaultCwd: z.ZodOptional<z.ZodString>;
        env: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
        securityPolicy: z.ZodDefault<z.ZodObject<{
            level: z.ZodDefault<z.ZodEnum<{
                unrestricted: "unrestricted";
                "guard-destructive": "guard-destructive";
                "allowlist-only": "allowlist-only";
                "confirm-all": "confirm-all";
            }>>;
            allowlist: z.ZodDefault<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                pattern: z.ZodString;
                match: z.ZodEnum<{
                    exact: "exact";
                    prefix: "prefix";
                    regex: "regex";
                }>;
                note: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>>;
        }, z.core.$strict>>;
        createdAt: z.ZodNumber;
        updatedAt: z.ZodNumber;
    }, z.core.$strict>>;
    customizedBuiltins: z.ZodRecord<z.ZodString, z.ZodObject<{
        id: z.ZodOptional<z.ZodString>;
        name: z.ZodOptional<z.ZodString>;
        group: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        kind: z.ZodOptional<z.ZodEnum<{
            ssh: "ssh";
            "local-shell": "local-shell";
            wsl: "wsl";
            "local-admin": "local-admin";
        }>>;
        shellDialect: z.ZodOptional<z.ZodEnum<{
            cmd: "cmd";
            pwsh: "pwsh";
            powershell: "powershell";
            bash: "bash";
            sh: "sh";
            zsh: "zsh";
        }>>;
        elevated: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        builtin: z.ZodOptional<z.ZodOptional<z.ZodBoolean>>;
        host: z.ZodOptional<z.ZodOptional<z.ZodString>>;
        port: z.ZodOptional<z.ZodOptional<z.ZodNumber>>;
        username: z.ZodOptional<z.ZodOptional<z.ZodString>>;
        authType: z.ZodOptional<z.ZodOptional<z.ZodEnum<{
            agent: "agent";
            password: "password";
            privateKey: "privateKey";
        }>>>;
        privateKeyPath: z.ZodOptional<z.ZodOptional<z.ZodString>>;
        jumpHost: z.ZodOptional<z.ZodOptional<z.ZodString>>;
        strictHostKeyChecking: z.ZodOptional<z.ZodOptional<z.ZodEnum<{
            "accept-new": "accept-new";
            yes: "yes";
            no: "no";
        }>>>;
        executable: z.ZodOptional<z.ZodOptional<z.ZodString>>;
        args: z.ZodOptional<z.ZodOptional<z.ZodArray<z.ZodString>>>;
        wslDistro: z.ZodOptional<z.ZodOptional<z.ZodString>>;
        defaultCwd: z.ZodOptional<z.ZodOptional<z.ZodString>>;
        env: z.ZodOptional<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>>;
        securityPolicy: z.ZodOptional<z.ZodDefault<z.ZodObject<{
            level: z.ZodDefault<z.ZodEnum<{
                unrestricted: "unrestricted";
                "guard-destructive": "guard-destructive";
                "allowlist-only": "allowlist-only";
                "confirm-all": "confirm-all";
            }>>;
            allowlist: z.ZodDefault<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                pattern: z.ZodString;
                match: z.ZodEnum<{
                    exact: "exact";
                    prefix: "prefix";
                    regex: "regex";
                }>;
                note: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>>;
        }, z.core.$strict>>>;
        createdAt: z.ZodOptional<z.ZodNumber>;
        updatedAt: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>;
type ProfilesDomainState = z.infer<typeof profilesDomainSchema>;
export declare const terminalProfilesDomainSpec: {
    name: string;
    version: number;
    tables: {};
    global: {
        schema: z.ZodObject<{
            profiles: z.ZodRecord<z.ZodString, z.ZodObject<{
                id: z.ZodString;
                name: z.ZodString;
                group: z.ZodDefault<z.ZodString>;
                kind: z.ZodEnum<{
                    ssh: "ssh";
                    "local-shell": "local-shell";
                    wsl: "wsl";
                    "local-admin": "local-admin";
                }>;
                shellDialect: z.ZodEnum<{
                    cmd: "cmd";
                    pwsh: "pwsh";
                    powershell: "powershell";
                    bash: "bash";
                    sh: "sh";
                    zsh: "zsh";
                }>;
                elevated: z.ZodDefault<z.ZodBoolean>;
                builtin: z.ZodOptional<z.ZodBoolean>;
                host: z.ZodOptional<z.ZodString>;
                port: z.ZodOptional<z.ZodNumber>;
                username: z.ZodOptional<z.ZodString>;
                authType: z.ZodOptional<z.ZodEnum<{
                    agent: "agent";
                    password: "password";
                    privateKey: "privateKey";
                }>>;
                privateKeyPath: z.ZodOptional<z.ZodString>;
                jumpHost: z.ZodOptional<z.ZodString>;
                strictHostKeyChecking: z.ZodOptional<z.ZodEnum<{
                    "accept-new": "accept-new";
                    yes: "yes";
                    no: "no";
                }>>;
                executable: z.ZodOptional<z.ZodString>;
                args: z.ZodOptional<z.ZodArray<z.ZodString>>;
                wslDistro: z.ZodOptional<z.ZodString>;
                defaultCwd: z.ZodOptional<z.ZodString>;
                env: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
                securityPolicy: z.ZodDefault<z.ZodObject<{
                    level: z.ZodDefault<z.ZodEnum<{
                        unrestricted: "unrestricted";
                        "guard-destructive": "guard-destructive";
                        "allowlist-only": "allowlist-only";
                        "confirm-all": "confirm-all";
                    }>>;
                    allowlist: z.ZodDefault<z.ZodArray<z.ZodObject<{
                        id: z.ZodString;
                        pattern: z.ZodString;
                        match: z.ZodEnum<{
                            exact: "exact";
                            prefix: "prefix";
                            regex: "regex";
                        }>;
                        note: z.ZodOptional<z.ZodString>;
                    }, z.core.$strict>>>;
                }, z.core.$strict>>;
                createdAt: z.ZodNumber;
                updatedAt: z.ZodNumber;
            }, z.core.$strict>>;
            customizedBuiltins: z.ZodRecord<z.ZodString, z.ZodObject<{
                id: z.ZodOptional<z.ZodString>;
                name: z.ZodOptional<z.ZodString>;
                group: z.ZodOptional<z.ZodDefault<z.ZodString>>;
                kind: z.ZodOptional<z.ZodEnum<{
                    ssh: "ssh";
                    "local-shell": "local-shell";
                    wsl: "wsl";
                    "local-admin": "local-admin";
                }>>;
                shellDialect: z.ZodOptional<z.ZodEnum<{
                    cmd: "cmd";
                    pwsh: "pwsh";
                    powershell: "powershell";
                    bash: "bash";
                    sh: "sh";
                    zsh: "zsh";
                }>>;
                elevated: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                builtin: z.ZodOptional<z.ZodOptional<z.ZodBoolean>>;
                host: z.ZodOptional<z.ZodOptional<z.ZodString>>;
                port: z.ZodOptional<z.ZodOptional<z.ZodNumber>>;
                username: z.ZodOptional<z.ZodOptional<z.ZodString>>;
                authType: z.ZodOptional<z.ZodOptional<z.ZodEnum<{
                    agent: "agent";
                    password: "password";
                    privateKey: "privateKey";
                }>>>;
                privateKeyPath: z.ZodOptional<z.ZodOptional<z.ZodString>>;
                jumpHost: z.ZodOptional<z.ZodOptional<z.ZodString>>;
                strictHostKeyChecking: z.ZodOptional<z.ZodOptional<z.ZodEnum<{
                    "accept-new": "accept-new";
                    yes: "yes";
                    no: "no";
                }>>>;
                executable: z.ZodOptional<z.ZodOptional<z.ZodString>>;
                args: z.ZodOptional<z.ZodOptional<z.ZodArray<z.ZodString>>>;
                wslDistro: z.ZodOptional<z.ZodOptional<z.ZodString>>;
                defaultCwd: z.ZodOptional<z.ZodOptional<z.ZodString>>;
                env: z.ZodOptional<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>>;
                securityPolicy: z.ZodOptional<z.ZodDefault<z.ZodObject<{
                    level: z.ZodDefault<z.ZodEnum<{
                        unrestricted: "unrestricted";
                        "guard-destructive": "guard-destructive";
                        "allowlist-only": "allowlist-only";
                        "confirm-all": "confirm-all";
                    }>>;
                    allowlist: z.ZodDefault<z.ZodArray<z.ZodObject<{
                        id: z.ZodString;
                        pattern: z.ZodString;
                        match: z.ZodEnum<{
                            exact: "exact";
                            prefix: "prefix";
                            regex: "regex";
                        }>;
                        note: z.ZodOptional<z.ZodString>;
                    }, z.core.$strict>>>;
                }, z.core.$strict>>>;
                createdAt: z.ZodOptional<z.ZodNumber>;
                updatedAt: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        initial: ProfilesDomainState;
    };
};
export interface ExecCommandResult {
    termSessionId: string;
    commandId: string;
    status: 'completed' | 'running' | 'waiting-input' | 'rejected' | 'error';
    exitCode: number | null;
    cwd: string;
    durationMs: number;
    output: string;
    truncated: boolean;
    waitingInputPrompt?: string;
    error?: string;
    guidance?: string;
}
export declare function resolveDraftSecrets(base: DecryptedTerminalSecrets, patch?: TerminalSecretsPatch): DecryptedTerminalSecrets;
export declare function formatSshProbeError(err: unknown, authType: SshAuthType, hasExplicitKey: boolean): string;
export declare function wrapCommandWithSentinels(commandId: string, command: string, dialect: ShellDialect, isPty?: boolean): string;
export declare class TerminalManager {
    private readonly ctx;
    private profilesDomain?;
    private vault?;
    private builtins;
    private builtinsLoaded;
    private readonly sessions;
    private readonly pendingApprovals;
    private readonly ops;
    private closed;
    private constructor();
    static create(ctx: Context): Promise<TerminalManager>;
    private init;
    discoverBuiltins(forceRefresh?: boolean): Promise<StoredTerminalProfile[]>;
    private mergeBuiltin;
    private toPublicProfile;
    listProfiles(refreshBuiltins?: boolean): Promise<TerminalProfile[]>;
    getProfile(profileId: string): TerminalProfile | undefined;
    upsertProfile(input: TerminalUpsertProfileInput): Promise<TerminalProfile>;
    deleteProfile(profileId: string): Promise<boolean>;
    addAllowRule(profileId: string, pattern: string, match?: AllowRuleMatch, note?: string): Promise<TerminalProfile>;
    removeAllowRule(profileId: string, ruleId: string): Promise<TerminalProfile>;
    private syncSessionPolicy;
    private summarizeSession;
    listSessions(): {
        sessions: TerminalSessionSummary[];
        approvals: PendingTerminalApproval[];
    };
    testConnection(profileId: string): Promise<TerminalConnectionTestResult>;
    testDraftConnection(draft: TerminalTestDraftInput): Promise<TerminalConnectionTestResult>;
    private probeConnectionTarget;
    private defaultLocalProfile;
    private normalizeCwd;
    private defaultTabTitle;
    private resolveInitialCwd;
    private applyDetectedCwd;
    private extractOscCwd;
    private syncInteractivePromptCwd;
    private clearPromptWatch;
    private latestPromptCandidate;
    private evaluatePromptState;
    private armPromptWatch;
    private summarizeBufferTailForError;
    private formatSessionExitError;
    private handleTransportExit;
    openSession(input: {
        profileId?: string;
        sessionId?: string;
        cwd?: string;
        title?: string;
        cols?: number;
        rows?: number;
        reuseExisting?: boolean;
    }): Promise<TerminalSessionSummary>;
    private waitForSessionReady;
    private handleSentinel;
    private spawnTransport;
    private spawnElevatedPipeTransport;
    private pushRawChunk;
    private stripLegacySentinelNoise;
    private splitTrailingEndSentinelPrefix;
    private flushActiveRawCarry;
    private appendRawOutput;
    readRawOutput(termSessionId: string, afterSeq?: number): TerminalRawOutputSlice;
    readScreen(termSessionId: string, afterRevision?: number, maxLines?: number): TerminalScreenSnapshot;
    readRange(termSessionId: string, fromLine?: number, limit?: number): {
        fromLine: number;
        lines: import("./terminal-schema.js").TerminalScreenLine[];
        totalLines: number;
    };
    private drainOutput;
    writeUserInput(termSessionId: string, data: string): void;
    writeUserInputAndRead(termSessionId: string, data: string, afterSeq?: number): Promise<{
        screen: TerminalScreenSnapshot;
        raw: TerminalRawOutputSlice;
    }>;
    runUserCommand(termSessionId: string, command: string): void;
    runUserCommandAndRead(termSessionId: string, command: string, afterSeq?: number): Promise<{
        screen: TerminalScreenSnapshot;
        raw: TerminalRawOutputSlice;
    }>;
    setControlMode(termSessionId: string, mode: 'shared' | 'user-locked'): TerminalSessionSummary;
    interruptSession(termSessionId: string): Promise<TerminalSessionSummary>;
    resizeSession(termSessionId: string, cols: number, rows: number): void;
    closeSession(termSessionId: string): Promise<boolean>;
    decideApproval(input: TerminalDecideApprovalInput): Promise<{
        resolved: boolean;
        profile?: TerminalProfile;
    }>;
    private requestApproval;
    execCommand(termSessionId: string, command: string, waitMs?: number, signal?: AbortSignal): Promise<ExecCommandResult>;
    waitCommand(termSessionId: string, commandId?: string, waitMs?: number, signal?: AbortSignal): Promise<ExecCommandResult>;
    private waitForCommandState;
    private getOpsTarget;
    sampleMetrics(termSessionId: string): Promise<TerminalMetricsSnapshot>;
    listFiles(termSessionId: string, path?: string): Promise<TerminalFileListResult>;
    readFile(termSessionId: string, path: string, maxBytes?: number): Promise<TerminalFileReadResult>;
    writeFile(termSessionId: string, path: string, content: string): Promise<{
        path: string;
        size: number;
    }>;
    uploadFile(termSessionId: string, dirPath: string, fileName: string, dataBase64: string): Promise<{
        path: string;
        size: number;
    }>;
    downloadFile(termSessionId: string, path: string, maxBytes?: number): Promise<TerminalFileDownloadResult>;
    mkdirPath(termSessionId: string, dirPath: string, name: string): Promise<{
        path: string;
    }>;
    deletePath(termSessionId: string, path: string): Promise<{
        deleted: boolean;
    }>;
    close(): Promise<void>;
}
export {};
