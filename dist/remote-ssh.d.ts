import { z } from 'zod';
export declare const sshActionsSchema: z.ZodRecord<z.ZodString, z.ZodObject<{
    host: z.ZodString;
    user: z.ZodString;
    port: z.ZodDefault<z.ZodNumber>;
    identityFile: z.ZodString;
    knownHostsFile: z.ZodString;
    command: z.ZodString;
    timeoutSeconds: z.ZodDefault<z.ZodNumber>;
}, z.core.$strict>>;
export type SshAction = z.output<typeof sshActionsSchema>[string];
type SshResult = {
    status: 'succeeded' | 'failed' | 'cancelled' | 'timed-out' | 'remote-outcome-unknown';
    exitCode: number | null;
    exitSignal: NodeJS.Signals | null;
    stdout: {
        text: string;
        truncated: boolean;
    };
    stderr: {
        text: string;
        truncated: boolean;
    };
};
export declare function runSsh(action: SshAction, signal: AbortSignal): Promise<SshResult>;
export {};
