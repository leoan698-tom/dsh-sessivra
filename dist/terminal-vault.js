import { createCipheriv, createDecipheriv, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { execFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { defineDomain } from '@deepseek-ai/dsh-storage-domain';
import { z } from 'zod';
import { persistWithContentionRetry } from './storage-write.js';
const execFileAsync = promisify(execFile);
const encryptedRecordSchema = z.object({
    iv: z.string().min(1),
    tag: z.string().min(1),
    ciphertext: z.string().min(1),
}).strict();
const vaultStateSchema = z.object({
    keyMaterial: z.string().optional(),
    entries: z.record(z.string(), encryptedRecordSchema),
}).strict();
export const terminalVaultDomainSpec = defineDomain({
    name: 'dsh_sessivra_terminal_vault',
    version: 1,
    tables: {},
    global: {
        schema: vaultStateSchema,
        initial: { entries: {} },
    },
});
const ASKPASS_SCRIPT_PATH = fileURLToPath(new URL('./ssh-askpass.js', import.meta.url));
const ASKPASS_TTL_MS = 25_000;
function runDpapiScript(script, inputB64) {
    return execFileAsync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
        env: { ...process.env, SESSIVRA_DPAPI_IN: inputB64 },
        windowsHide: true,
        timeout: 8000,
    }).then(({ stdout }) => stdout.trim());
}
async function dpapiProtect(rawKey) {
    if (process.platform !== 'win32')
        return undefined;
    try {
        const out = await runDpapiScript('Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String($env:SESSIVRA_DPAPI_IN); $p=[System.Security.Cryptography.ProtectedData]::Protect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Convert]::ToBase64String($p)', rawKey.toString('base64'));
        return out ? `dpapi:${out}` : undefined;
    }
    catch {
        return undefined;
    }
}
async function dpapiUnprotect(payload) {
    if (process.platform !== 'win32' || !payload.startsWith('dpapi:'))
        return undefined;
    try {
        const out = await runDpapiScript('Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String($env:SESSIVRA_DPAPI_IN); $u=[System.Security.Cryptography.ProtectedData]::Unprotect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Convert]::ToBase64String($u)', payload.slice('dpapi:'.length));
        const buf = Buffer.from(out, 'base64');
        return buf.length === 32 ? buf : undefined;
    }
    catch {
        return undefined;
    }
}
async function restrictWindowsFileAcl(filePath) {
    if (process.platform !== 'win32') {
        await chmod(filePath, 0o600).catch(() => undefined);
        return;
    }
    const user = process.env.USERNAME || userInfo().username;
    if (!user)
        return;
    await execFileAsync('icacls.exe', [filePath, '/inheritance:r', '/grant:r', `${user}:(R,W)`], {
        windowsHide: true,
        timeout: 5000,
    }).catch(() => undefined);
}
async function readJsonBody(req) {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buf.length;
        if (bytes > 16 * 1024)
            throw new Error('ASKPASS_BODY_TOO_LARGE');
        chunks.push(buf);
    }
    if (chunks.length === 0)
        return {};
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function sendJson(res, statusCode, body) {
    const payload = JSON.stringify(body);
    res.writeHead(statusCode, {
        'content-type': 'application/json; charset=utf-8',
        'content-length': Buffer.byteLength(payload),
    });
    res.end(payload);
}
const openVaultDomain = (ctx) => ctx.storageDomain.open(terminalVaultDomainSpec);
export class TerminalVault {
    ctx;
    domain;
    masterKey;
    askpassServer;
    askpassBaseUrl;
    askpassStartPromise;
    tickets = new Map();
    tempDir;
    askpassCmdPath;
    closed = false;
    constructor(ctx) {
        this.ctx = ctx;
    }
    static async open(ctx) {
        const vault = new TerminalVault(ctx);
        await vault.init();
        return vault;
    }
    async init() {
        this.domain = await openVaultDomain(this.ctx);
        this.masterKey = await this.loadOrCreateMasterKey();
    }
    async loadOrCreateMasterKey() {
        const hasProfileContext = Boolean(this.ctx.get('profileContext'));
        if (hasProfileContext) {
            const dshHome = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh');
            const keyFile = join(dshHome, '.sessivra-terminal-vault.key');
            try {
                const raw = (await readFile(keyFile, 'utf8')).trim();
                const unwrapped = await dpapiUnprotect(raw);
                if (unwrapped)
                    return unwrapped;
                if (raw.startsWith('raw:')) {
                    const buf = Buffer.from(raw.slice(4), 'base64');
                    if (buf.length === 32)
                        return buf;
                }
            }
            catch {
                // create new key below
            }
            const key = randomBytes(32);
            await mkdir(dshHome, { recursive: true });
            const protectedPayload = await dpapiProtect(key);
            const serialized = protectedPayload ?? `raw:${key.toString('base64')}`;
            await writeFile(keyFile, serialized, { mode: 0o600 });
            await restrictWindowsFileAcl(keyFile);
            return key;
        }
        const state = this.domain.global.get();
        if (state.keyMaterial) {
            const existing = Buffer.from(state.keyMaterial, 'base64');
            if (existing.length === 32)
                return existing;
        }
        const generated = randomBytes(32);
        await persistWithContentionRetry(() => this.domain.global.set({
            ...this.domain.global.get(),
            keyMaterial: generated.toString('base64'),
        }));
        return generated;
    }
    encryptJson(secrets) {
        const key = this.masterKey;
        if (!key)
            throw new Error('TERMINAL_VAULT_NOT_INITIALIZED');
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', key, iv);
        const plaintext = Buffer.from(JSON.stringify(secrets), 'utf8');
        const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
        const tag = cipher.getAuthTag();
        return {
            iv: iv.toString('base64'),
            tag: tag.toString('base64'),
            ciphertext: ciphertext.toString('base64'),
        };
    }
    decryptJson(record) {
        const key = this.masterKey;
        if (!key)
            throw new Error('TERMINAL_VAULT_NOT_INITIALIZED');
        const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(record.iv, 'base64'));
        decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
        const plain = Buffer.concat([
            decipher.update(Buffer.from(record.ciphertext, 'base64')),
            decipher.final(),
        ]);
        return JSON.parse(plain.toString('utf8'));
    }
    secretFlags(profileId) {
        const entry = this.domain?.global.get().entries[profileId];
        if (!entry)
            return { hasPassword: false, hasPrivateKeyContent: false, hasPassphrase: false };
        try {
            const data = this.decryptJson(entry);
            return {
                hasPassword: Boolean(data.password),
                hasPrivateKeyContent: Boolean(data.privateKeyContent),
                hasPassphrase: Boolean(data.passphrase),
            };
        }
        catch {
            return { hasPassword: false, hasPrivateKeyContent: false, hasPassphrase: false };
        }
    }
    getSecrets(profileId) {
        const entry = this.domain?.global.get().entries[profileId];
        if (!entry)
            return {};
        return this.decryptJson(entry);
    }
    async setSecrets(profileId, patch) {
        if (!patch || !this.domain)
            return this.secretFlags(profileId);
        const prev = (() => {
            try {
                return this.getSecrets(profileId);
            }
            catch {
                return {};
            }
        })();
        const next = { ...prev };
        if (patch.password !== undefined) {
            if (patch.password === null || patch.password === '')
                delete next.password;
            else
                next.password = patch.password;
        }
        if (patch.privateKeyContent !== undefined) {
            if (patch.privateKeyContent === null || patch.privateKeyContent === '')
                delete next.privateKeyContent;
            else
                next.privateKeyContent = patch.privateKeyContent;
        }
        if (patch.passphrase !== undefined) {
            if (patch.passphrase === null || patch.passphrase === '')
                delete next.passphrase;
            else
                next.passphrase = patch.passphrase;
        }
        const current = this.domain.global.get();
        const entries = { ...current.entries };
        if (!next.password && !next.privateKeyContent && !next.passphrase) {
            delete entries[profileId];
        }
        else {
            entries[profileId] = this.encryptJson(next);
        }
        await persistWithContentionRetry(() => this.domain.global.set({
            ...this.domain.global.get(),
            entries,
        }));
        return {
            hasPassword: Boolean(next.password),
            hasPrivateKeyContent: Boolean(next.privateKeyContent),
            hasPassphrase: Boolean(next.passphrase),
        };
    }
    async deleteSecrets(profileId) {
        if (!this.domain)
            return;
        const current = this.domain.global.get();
        if (!current.entries[profileId])
            return;
        const entries = { ...current.entries };
        delete entries[profileId];
        await persistWithContentionRetry(() => this.domain.global.set({
            ...this.domain.global.get(),
            entries,
        }));
    }
    async ensureTempDir() {
        if (this.tempDir)
            return this.tempDir;
        this.tempDir = await mkdtemp(join(tmpdir(), 'sessivra-term-'));
        return this.tempDir;
    }
    async ensureAskpassServer() {
        if (this.closed)
            throw new Error('TERMINAL_VAULT_CLOSED');
        if (this.askpassBaseUrl)
            return this.askpassBaseUrl;
        if (!this.askpassStartPromise) {
            this.askpassStartPromise = new Promise((resolve, reject) => {
                const server = createServer((req, res) => {
                    void this.handleAskpassRequest(req, res).catch(() => {
                        if (!res.headersSent)
                            sendJson(res, 500, { error: 'ASKPASS_INTERNAL_ERROR' });
                        else
                            res.end();
                    });
                });
                server.once('error', err => {
                    this.askpassStartPromise = undefined;
                    reject(err);
                });
                server.listen(0, '127.0.0.1', () => {
                    const addr = server.address();
                    if (!addr || typeof addr === 'string') {
                        server.close();
                        this.askpassStartPromise = undefined;
                        reject(new Error('ASKPASS_LISTEN_FAILED'));
                        return;
                    }
                    this.askpassServer = server;
                    this.askpassBaseUrl = `http://127.0.0.1:${addr.port}`;
                    resolve(this.askpassBaseUrl);
                });
            });
        }
        return this.askpassStartPromise;
    }
    async handleAskpassRequest(req, res) {
        if (req.method !== 'POST' || !req.url) {
            sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
            return;
        }
        const parsedUrl = new URL(req.url, 'http://127.0.0.1');
        const id = parsedUrl.searchParams.get('id') ?? '';
        const token = req.headers['x-sessivra-askpass-token'];
        const ticket = this.tickets.get(id);
        if (!ticket || typeof token !== 'string') {
            sendJson(res, 403, { error: 'INVALID_TICKET' });
            return;
        }
        if (Date.now() > ticket.expiresAt) {
            this.tickets.delete(id);
            sendJson(res, 403, { error: 'EXPIRED_TICKET' });
            return;
        }
        const provided = Buffer.from(token, 'utf8');
        if (provided.length !== ticket.tokenBuf.length || !timingSafeEqual(provided, ticket.tokenBuf)) {
            sendJson(res, 403, { error: 'INVALID_TOKEN' });
            return;
        }
        const body = await readJsonBody(req);
        const prompt = (body.prompt ?? '').toLowerCase();
        let secret;
        if (prompt.includes('passphrase') && ticket.passphrase && !ticket.usedPassphrase) {
            ticket.usedPassphrase = true;
            secret = ticket.passphrase;
        }
        else if (ticket.password && !ticket.usedPassword) {
            ticket.usedPassword = true;
            secret = ticket.password;
        }
        else if (ticket.passphrase && !ticket.usedPassphrase) {
            ticket.usedPassphrase = true;
            secret = ticket.passphrase;
        }
        if (!secret) {
            sendJson(res, 404, { error: 'NO_SECRET_AVAILABLE' });
            return;
        }
        sendJson(res, 200, { secret });
    }
    async ensureAskpassExecutable() {
        if (this.askpassCmdPath)
            return this.askpassCmdPath;
        const dir = await this.ensureTempDir();
        if (process.platform === 'win32') {
            const cmdPath = join(dir, 'askpass.cmd');
            const content = `@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${process.execPath}" "${ASKPASS_SCRIPT_PATH}" %*\r\n`;
            await writeFile(cmdPath, content, 'utf8');
            this.askpassCmdPath = cmdPath;
            return cmdPath;
        }
        const shPath = join(dir, 'askpass.sh');
        const content = `#!/bin/sh\nexport ELECTRON_RUN_AS_NODE=1\nexec "${process.execPath}" "${ASKPASS_SCRIPT_PATH}" "$@"\n`;
        await writeFile(shPath, content, { mode: 0o700 });
        this.askpassCmdPath = shPath;
        return shPath;
    }
    async issueAskpassEnv(secrets) {
        if (!secrets.password && !secrets.passphrase) {
            return { env: {}, revoke: () => undefined };
        }
        const baseUrl = await this.ensureAskpassServer();
        const executable = await this.ensureAskpassExecutable();
        const ticketId = randomUUID();
        const token = randomBytes(24).toString('hex');
        this.tickets.set(ticketId, {
            tokenBuf: Buffer.from(token, 'utf8'),
            password: secrets.password,
            passphrase: secrets.passphrase,
            expiresAt: Date.now() + ASKPASS_TTL_MS,
            usedPassword: false,
            usedPassphrase: false,
        });
        const timer = setTimeout(() => this.tickets.delete(ticketId), ASKPASS_TTL_MS + 1000);
        timer.unref?.();
        return {
            env: {
                SSH_ASKPASS: executable,
                SSH_ASKPASS_REQUIRE: 'force',
                DISPLAY: 'sessivra:0',
                SESSIVRA_ASKPASS_URL: `${baseUrl}/askpass?id=${encodeURIComponent(ticketId)}`,
                SESSIVRA_ASKPASS_TOKEN: token,
            },
            revoke: () => {
                clearTimeout(timer);
                this.tickets.delete(ticketId);
            },
        };
    }
    async materializePrivateKey(content) {
        const dir = await this.ensureTempDir();
        const keyPath = join(dir, `key-${randomUUID()}.pem`);
        const normalized = content.replace(/\r\n/g, '\n').trimEnd() + '\n';
        await writeFile(keyPath, normalized, { encoding: 'utf8', mode: 0o600 });
        await restrictWindowsFileAcl(keyPath);
        return {
            path: keyPath,
            cleanup: async () => {
                await rm(keyPath, { force: true }).catch(() => undefined);
            },
        };
    }
    async close() {
        this.closed = true;
        this.tickets.clear();
        if (this.askpassServer) {
            await new Promise(resolve => this.askpassServer.close(() => resolve()));
            this.askpassServer = undefined;
            this.askpassBaseUrl = undefined;
        }
        if (this.tempDir) {
            await rm(this.tempDir, { recursive: true, force: true }).catch(() => undefined);
            this.tempDir = undefined;
        }
        await this.domain?.close().catch(() => undefined);
        this.domain = undefined;
    }
}
