import type { SshAuthType, TerminalFileDownloadResult, TerminalFileListResult, TerminalFileReadResult, TerminalMetricsSnapshot, TerminalProfile } from './terminal-schema.js';
import type { TerminalVault } from './terminal-vault.js';
export interface TerminalOpsTarget {
    termSessionId: string;
    profile: TerminalProfile;
    cwd: string;
    vault?: TerminalVault;
    sshExecutable: string;
    formatSshError?: (err: unknown, authType: SshAuthType, hasExplicitKey: boolean) => string;
}
interface BinaryProbeResult {
    stdout: Buffer;
    stderr: string;
}
export declare const REMOTE_MUX_BOOTSTRAP: string;
export declare function runBinaryProbe(command: string, args: string[], options: {
    env?: NodeJS.ProcessEnv;
    timeoutMs: number;
    stdinBuffer?: Buffer;
    maxStdoutBytes?: number;
}): Promise<BinaryProbeResult>;
export declare class TerminalOpsService {
    private readonly prevLocalCpu;
    private readonly prevRemoteCpu;
    private readonly prevNet;
    private readonly sshMuxes;
    private readonly muxSpawnCounts;
    clearSession(termSessionId: string): void;
    disposeAll(): Promise<void>;
    getMuxStats(termSessionId: string): {
        active: boolean;
        spawnCount: number;
        requestCount: number;
    };
    private prepareSshInvocation;
    private getOrCreateMux;
    private mapRemoteShellError;
    private runRemoteShell;
    private computeNetRate;
    sampleMetrics(target: TerminalOpsTarget): Promise<TerminalMetricsSnapshot>;
    private sampleLocalMetrics;
    private samplePosixMetrics;
    listFiles(target: TerminalOpsTarget, rawPath?: string): Promise<TerminalFileListResult>;
    private listPosixFiles;
    readFile(target: TerminalOpsTarget, filePath: string, maxBytes?: number): Promise<TerminalFileReadResult>;
    writeFile(target: TerminalOpsTarget, filePath: string, content: string): Promise<{
        path: string;
        size: number;
    }>;
    uploadFile(target: TerminalOpsTarget, dirPath: string, fileName: string, dataBase64: string): Promise<{
        path: string;
        size: number;
    }>;
    downloadFile(target: TerminalOpsTarget, filePath: string, maxBytes?: number): Promise<TerminalFileDownloadResult>;
    mkdirPath(target: TerminalOpsTarget, dirPath: string, name: string): Promise<{
        path: string;
    }>;
    deletePath(target: TerminalOpsTarget, targetPath: string): Promise<{
        deleted: boolean;
    }>;
}
export {};
