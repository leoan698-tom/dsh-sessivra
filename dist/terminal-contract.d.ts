import { z } from 'zod';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import { terminalControlModeSchema, type PendingTerminalApproval, type TerminalFileDownloadResult, type TerminalFileListResult, type TerminalFileReadResult, type TerminalMetricsSnapshot, type TerminalProfile, type TerminalRawOutputSlice, type TerminalScreenSnapshot, type TerminalSessionSummary } from './terminal-schema.js';
export declare const terminalListProfilesInput: z.ZodObject<{
    refreshBuiltins: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const terminalSecretsPatchSchema: z.ZodObject<{
    password: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    privateKeyContent: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    passphrase: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, z.core.$strict>;
export type TerminalSecretsPatch = z.infer<typeof terminalSecretsPatchSchema>;
export declare const terminalUpsertProfileInput: z.ZodObject<{
    id: z.ZodOptional<z.ZodString>;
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
    securityPolicy: z.ZodOptional<z.ZodObject<{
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
    secrets: z.ZodOptional<z.ZodObject<{
        password: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        privateKeyContent: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        passphrase: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type TerminalUpsertProfileInput = z.infer<typeof terminalUpsertProfileInput>;
export declare const terminalDeleteProfileInput: z.ZodObject<{
    profileId: z.ZodString;
}, z.core.$strict>;
export declare const terminalTestDraftSchema: z.ZodObject<{
    id: z.ZodOptional<z.ZodString>;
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
    wslDistro: z.ZodOptional<z.ZodString>;
    defaultCwd: z.ZodOptional<z.ZodString>;
    secrets: z.ZodOptional<z.ZodObject<{
        password: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        privateKeyContent: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        passphrase: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type TerminalTestDraftInput = z.infer<typeof terminalTestDraftSchema>;
export declare const terminalTestConnectionInput: z.ZodObject<{
    profileId: z.ZodOptional<z.ZodString>;
    draft: z.ZodOptional<z.ZodObject<{
        id: z.ZodOptional<z.ZodString>;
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
        wslDistro: z.ZodOptional<z.ZodString>;
        defaultCwd: z.ZodOptional<z.ZodString>;
        secrets: z.ZodOptional<z.ZodObject<{
            password: z.ZodOptional<z.ZodNullable<z.ZodString>>;
            privateKeyContent: z.ZodOptional<z.ZodNullable<z.ZodString>>;
            passphrase: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const terminalAddAllowRuleInput: z.ZodObject<{
    profileId: z.ZodString;
    pattern: z.ZodString;
    match: z.ZodDefault<z.ZodEnum<{
        exact: "exact";
        prefix: "prefix";
        regex: "regex";
    }>>;
    note: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const terminalRemoveAllowRuleInput: z.ZodObject<{
    profileId: z.ZodString;
    ruleId: z.ZodString;
}, z.core.$strict>;
export declare const terminalOpenSessionInput: z.ZodObject<{
    profileId: z.ZodOptional<z.ZodString>;
    sessionId: z.ZodOptional<z.ZodString>;
    cwd: z.ZodOptional<z.ZodString>;
    title: z.ZodOptional<z.ZodString>;
    cols: z.ZodOptional<z.ZodNumber>;
    rows: z.ZodOptional<z.ZodNumber>;
    reuseExisting: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const terminalReadScreenInput: z.ZodObject<{
    termSessionId: z.ZodString;
    afterRevision: z.ZodOptional<z.ZodNumber>;
    maxLines: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const terminalReadRawInput: z.ZodObject<{
    termSessionId: z.ZodString;
    afterSeq: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const terminalWriteInput: z.ZodObject<{
    termSessionId: z.ZodString;
    data: z.ZodString;
    afterSeq: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const terminalRunUserCommandInput: z.ZodObject<{
    termSessionId: z.ZodString;
    command: z.ZodString;
    afterSeq: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const terminalSetControlModeInput: z.ZodObject<{
    termSessionId: z.ZodString;
    mode: z.ZodEnum<{
        shared: "shared";
        "user-locked": "user-locked";
    }>;
}, z.core.$strict>;
export declare const terminalResizeInput: z.ZodObject<{
    termSessionId: z.ZodString;
    cols: z.ZodNumber;
    rows: z.ZodNumber;
}, z.core.$strict>;
export declare const terminalSessionIdInput: z.ZodObject<{
    termSessionId: z.ZodString;
}, z.core.$strict>;
export declare const terminalDecideApprovalInput: z.ZodObject<{
    approvalId: z.ZodString;
    decision: z.ZodEnum<{
        reject: "reject";
        "allow-once": "allow-once";
        "allow-and-whitelist": "allow-and-whitelist";
    }>;
    allowRule: z.ZodOptional<z.ZodObject<{
        pattern: z.ZodString;
        match: z.ZodDefault<z.ZodEnum<{
            exact: "exact";
            prefix: "prefix";
        }>>;
        note: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type TerminalDecideApprovalInput = z.infer<typeof terminalDecideApprovalInput>;
export declare const terminalSampleMetricsInput: z.ZodObject<{
    termSessionId: z.ZodString;
}, z.core.$strict>;
export declare const terminalListFilesInput: z.ZodObject<{
    termSessionId: z.ZodString;
    path: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const terminalReadFileInput: z.ZodObject<{
    termSessionId: z.ZodString;
    path: z.ZodString;
    maxBytes: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const terminalWriteFileInput: z.ZodObject<{
    termSessionId: z.ZodString;
    path: z.ZodString;
    content: z.ZodString;
}, z.core.$strict>;
export declare const terminalUploadFileInput: z.ZodObject<{
    termSessionId: z.ZodString;
    dirPath: z.ZodString;
    fileName: z.ZodString;
    dataBase64: z.ZodString;
}, z.core.$strict>;
export declare const terminalDownloadFileInput: z.ZodObject<{
    termSessionId: z.ZodString;
    path: z.ZodString;
    maxBytes: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const terminalMkdirInput: z.ZodObject<{
    termSessionId: z.ZodString;
    dirPath: z.ZodString;
    name: z.ZodString;
}, z.core.$strict>;
export declare const terminalDeletePathInput: z.ZodObject<{
    termSessionId: z.ZodString;
    path: z.ZodString;
}, z.core.$strict>;
export interface TerminalConnectionTestResult {
    ok: boolean;
    latencyMs: number;
    message: string;
    remoteInfo?: string;
}
export interface TerminalRemoteApi {
    listProfiles(raw?: unknown): Promise<RemoteResult<{
        profiles: TerminalProfile[];
    }>>;
    upsertProfile(raw: unknown): Promise<RemoteResult<{
        profile: TerminalProfile;
    }>>;
    deleteProfile(raw: unknown): Promise<RemoteResult<{
        deleted: boolean;
    }>>;
    testConnection(raw: unknown): Promise<RemoteResult<TerminalConnectionTestResult>>;
    addAllowRule(raw: unknown): Promise<RemoteResult<{
        profile: TerminalProfile;
    }>>;
    removeAllowRule(raw: unknown): Promise<RemoteResult<{
        profile: TerminalProfile;
    }>>;
    listSessions(): Promise<RemoteResult<{
        sessions: TerminalSessionSummary[];
        approvals: PendingTerminalApproval[];
        controlModes: typeof terminalControlModeSchema._output[];
    }>>;
    openSession(raw: unknown): Promise<RemoteResult<{
        session: TerminalSessionSummary;
    }>>;
    readScreen(raw: unknown): Promise<RemoteResult<TerminalScreenSnapshot>>;
    readRawOutput?(raw: unknown): Promise<RemoteResult<TerminalRawOutputSlice>>;
    writeInput(raw: unknown): Promise<RemoteResult<{
        ok: boolean;
        screen?: TerminalScreenSnapshot;
        raw?: TerminalRawOutputSlice;
    }>>;
    runUserCommand(raw: unknown): Promise<RemoteResult<{
        ok: boolean;
        screen?: TerminalScreenSnapshot;
        raw?: TerminalRawOutputSlice;
    }>>;
    setControlMode(raw: unknown): Promise<RemoteResult<{
        session: TerminalSessionSummary;
    }>>;
    interruptSession(raw: unknown): Promise<RemoteResult<{
        session: TerminalSessionSummary;
    }>>;
    resizeSession(raw: unknown): Promise<RemoteResult<{
        ok: boolean;
    }>>;
    closeSession(raw: unknown): Promise<RemoteResult<{
        closed: boolean;
    }>>;
    decideApproval(raw: unknown): Promise<RemoteResult<{
        resolved: boolean;
        profile?: TerminalProfile;
    }>>;
    sampleMetrics?(raw: unknown): Promise<RemoteResult<TerminalMetricsSnapshot>>;
    listFiles?(raw: unknown): Promise<RemoteResult<TerminalFileListResult>>;
    readFile?(raw: unknown): Promise<RemoteResult<TerminalFileReadResult>>;
    writeFile?(raw: unknown): Promise<RemoteResult<{
        path: string;
        size: number;
    }>>;
    uploadFile?(raw: unknown): Promise<RemoteResult<{
        path: string;
        size: number;
    }>>;
    downloadFile?(raw: unknown): Promise<RemoteResult<TerminalFileDownloadResult>>;
    mkdirPath?(raw: unknown): Promise<RemoteResult<{
        path: string;
    }>>;
    deletePath?(raw: unknown): Promise<RemoteResult<{
        deleted: boolean;
    }>>;
}
