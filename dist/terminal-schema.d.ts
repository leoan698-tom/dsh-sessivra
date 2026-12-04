import { z } from 'zod';
export declare const terminalKindSchema: z.ZodEnum<{
    ssh: "ssh";
    "local-shell": "local-shell";
    wsl: "wsl";
    "local-admin": "local-admin";
}>;
export type TerminalKind = z.infer<typeof terminalKindSchema>;
export declare const shellDialectSchema: z.ZodEnum<{
    cmd: "cmd";
    pwsh: "pwsh";
    powershell: "powershell";
    bash: "bash";
    sh: "sh";
    zsh: "zsh";
}>;
export type ShellDialect = z.infer<typeof shellDialectSchema>;
export declare const securityPolicyLevelSchema: z.ZodEnum<{
    unrestricted: "unrestricted";
    "guard-destructive": "guard-destructive";
    "allowlist-only": "allowlist-only";
    "confirm-all": "confirm-all";
}>;
export type SecurityPolicyLevel = z.infer<typeof securityPolicyLevelSchema>;
export declare const allowRuleMatchSchema: z.ZodEnum<{
    exact: "exact";
    prefix: "prefix";
    regex: "regex";
}>;
export type AllowRuleMatch = z.infer<typeof allowRuleMatchSchema>;
export declare const terminalAllowRuleSchema: z.ZodObject<{
    id: z.ZodString;
    pattern: z.ZodString;
    match: z.ZodEnum<{
        exact: "exact";
        prefix: "prefix";
        regex: "regex";
    }>;
    note: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type TerminalAllowRule = z.infer<typeof terminalAllowRuleSchema>;
export declare const terminalSecurityPolicySchema: z.ZodObject<{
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
}, z.core.$strict>;
export type TerminalSecurityPolicy = z.infer<typeof terminalSecurityPolicySchema>;
export declare const sshAuthTypeSchema: z.ZodEnum<{
    agent: "agent";
    password: "password";
    privateKey: "privateKey";
}>;
export type SshAuthType = z.infer<typeof sshAuthTypeSchema>;
export declare const strictHostKeyCheckingSchema: z.ZodEnum<{
    "accept-new": "accept-new";
    yes: "yes";
    no: "no";
}>;
export type StrictHostKeyChecking = z.infer<typeof strictHostKeyCheckingSchema>;
export declare const storedTerminalProfileSchema: z.ZodObject<{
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
}, z.core.$strict>;
export type StoredTerminalProfile = z.infer<typeof storedTerminalProfileSchema>;
export declare const terminalSecretFlagsSchema: z.ZodObject<{
    hasPassword: z.ZodBoolean;
    hasPrivateKeyContent: z.ZodBoolean;
    hasPassphrase: z.ZodBoolean;
}, z.core.$strict>;
export type TerminalSecretFlags = z.infer<typeof terminalSecretFlagsSchema>;
export declare const terminalProfileSchema: z.ZodObject<{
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
    hasPassword: z.ZodBoolean;
    hasPrivateKeyContent: z.ZodBoolean;
    hasPassphrase: z.ZodBoolean;
}, z.core.$strict>;
export type TerminalProfile = z.infer<typeof terminalProfileSchema>;
export declare const terminalControlModeSchema: z.ZodEnum<{
    shared: "shared";
    "agent-busy": "agent-busy";
    "user-locked": "user-locked";
}>;
export type TerminalControlMode = z.infer<typeof terminalControlModeSchema>;
export declare const terminalSessionStateSchema: z.ZodEnum<{
    error: "error";
    running: "running";
    connecting: "connecting";
    exited: "exited";
}>;
export type TerminalSessionState = z.infer<typeof terminalSessionStateSchema>;
export interface TerminalStyleSpan {
    text: string;
    fg?: string;
    bg?: string;
    bold?: boolean;
    dim?: boolean;
}
export interface TerminalScreenLine {
    lineNumber: number;
    text: string;
    spans: TerminalStyleSpan[];
}
export interface TerminalSessionSummary {
    termSessionId: string;
    profileId: string;
    profileName: string;
    kind: TerminalKind;
    shellDialect: ShellDialect;
    elevated: boolean;
    isPty?: boolean;
    title: string;
    cwd: string;
    state: TerminalSessionState;
    controlMode: TerminalControlMode;
    waitingInput?: boolean;
    waitingInputPrompt?: string;
    activeCommandId?: string;
    activeCommandText?: string;
    activeCommandStartedAt?: number;
    lastExitCode: number | null;
    revision: number;
    totalLines: number;
    cols?: number;
    rows?: number;
    securityPolicy: TerminalSecurityPolicy;
    error?: string;
    createdAt: number;
    updatedAt: number;
}
export interface TerminalProcessItem {
    pid: number;
    command: string;
    cpuPercent: number;
    memPercent: number;
    rssBytes?: number;
}
export interface TerminalMetricsSnapshot {
    sampledAt: number;
    cpuPercent: number;
    memUsedBytes: number;
    memTotalBytes: number;
    memPercent: number;
    diskUsedBytes?: number;
    diskTotalBytes?: number;
    diskPercent?: number;
    diskMount?: string;
    rxBytesPerSec: number;
    txBytesPerSec: number;
    topProcesses: TerminalProcessItem[];
}
export interface TerminalFileEntry {
    name: string;
    path: string;
    kind: 'dir' | 'file' | 'symlink';
    size: number;
    mtimeMs: number;
    mode?: string;
}
export interface TerminalFileListResult {
    cwd: string;
    parentPath: string | null;
    sep: '/' | '\\';
    entries: TerminalFileEntry[];
}
export interface TerminalFileReadResult {
    path: string;
    content: string;
    size: number;
}
export interface TerminalFileDownloadResult {
    fileName: string;
    size: number;
    dataBase64: string;
}
export interface TerminalScreenSnapshot {
    session: TerminalSessionSummary;
    revision: number;
    totalLines: number;
    fromLine: number;
    lines: TerminalScreenLine[];
    cursor?: {
        lineNumber: number;
        col: number;
    };
}
export interface TerminalRawOutputSlice {
    session: TerminalSessionSummary;
    fromSeq?: number;
    seq: number;
    reset: boolean;
    data: string;
    chunks?: Array<{
        seq: number;
        data: string;
    }>;
}
export interface PendingTerminalApproval {
    id: string;
    termSessionId: string;
    profileId: string;
    profileName: string;
    command: string;
    reason: string;
    suggestedPattern?: string;
    createdAt: number;
}
export declare const DEPLOY_ALLOWLIST_PRESETS: ReadonlyArray<{
    pattern: string;
    match: AllowRuleMatch;
    note: string;
}>;
export declare const READONLY_ALLOWLIST_PRESETS: ReadonlyArray<{
    pattern: string;
    match: AllowRuleMatch;
    note: string;
}>;
export declare const SECURITY_POLICY_META: Record<SecurityPolicyLevel, {
    label: string;
    description: string;
}>;
