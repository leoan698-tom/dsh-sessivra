import type { Context } from '@deepseek-ai/cordis';
import { z } from 'zod';
import type { TerminalSecretsPatch } from './terminal-contract.js';
import type { TerminalSecretFlags } from './terminal-schema.js';
declare const vaultStateSchema: z.ZodObject<{
    keyMaterial: z.ZodOptional<z.ZodString>;
    entries: z.ZodRecord<z.ZodString, z.ZodObject<{
        iv: z.ZodString;
        tag: z.ZodString;
        ciphertext: z.ZodString;
    }, z.core.$strict>>;
}, z.core.$strict>;
type VaultState = z.infer<typeof vaultStateSchema>;
export declare const terminalVaultDomainSpec: {
    name: string;
    version: number;
    tables: {};
    global: {
        schema: z.ZodObject<{
            keyMaterial: z.ZodOptional<z.ZodString>;
            entries: z.ZodRecord<z.ZodString, z.ZodObject<{
                iv: z.ZodString;
                tag: z.ZodString;
                ciphertext: z.ZodString;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        initial: VaultState;
    };
};
export interface DecryptedTerminalSecrets {
    password?: string;
    privateKeyContent?: string;
    passphrase?: string;
}
export declare class TerminalVault {
    private readonly ctx;
    private domain?;
    private masterKey?;
    private askpassServer?;
    private askpassBaseUrl?;
    private askpassStartPromise?;
    private readonly tickets;
    private tempDir?;
    private askpassCmdPath?;
    private closed;
    private constructor();
    static open(ctx: Context): Promise<TerminalVault>;
    private init;
    private loadOrCreateMasterKey;
    private encryptJson;
    private decryptJson;
    secretFlags(profileId: string): TerminalSecretFlags;
    getSecrets(profileId: string): DecryptedTerminalSecrets;
    setSecrets(profileId: string, patch: TerminalSecretsPatch | undefined): Promise<TerminalSecretFlags>;
    deleteSecrets(profileId: string): Promise<void>;
    private ensureTempDir;
    private ensureAskpassServer;
    private handleAskpassRequest;
    private ensureAskpassExecutable;
    issueAskpassEnv(secrets: DecryptedTerminalSecrets): Promise<{
        env: Record<string, string>;
        revoke: () => void;
    }>;
    materializePrivateKey(content: string): Promise<{
        path: string;
        cleanup: () => Promise<void>;
    }>;
    close(): Promise<void>;
}
export {};
