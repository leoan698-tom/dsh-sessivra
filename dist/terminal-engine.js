import { randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { defineDomain } from '@deepseek-ai/dsh-storage-domain';
import { z } from 'zod';
import { persistWithContentionRetry } from './storage-write.js';
import { TerminalBuffer } from './terminal-buffer.js';
import { deriveSuggestedAllowRule, evaluateTerminalCommand } from './terminal-policy.js';
import { TerminalOpsService } from './terminal-ops.js';
import { storedTerminalProfileSchema, } from './terminal-schema.js';
import { TerminalVault } from './terminal-vault.js';
const execFileAsync = promisify(execFile);
const ADMIN_WORKER_PATH = fileURLToPath(new URL('./elevated-shell-worker.js', import.meta.url));
export const WAITING_INPUT_RE = /(?:(?:\[sudo[^\]]*\][^\r\n]*|(?:enter\s+)?(?:password|passphrase|pin)(?:\s+for\s+[^\r\n:：]+)?|[^\r\n]*'s\s+password|(?:请输入)?[^\r\n]{0,20}(?:密码|口令))\s*[:：]|\[(?:y\/n|yes\/no)\]|\((?:y\/n|yes\/no(?:\/\[fingerprint\])?)\)\??|continue\?\s*|press any key[^\r\n]*|请按任意键继续[^\r\n]*)\s*$/i;
const RAW_BUFFER_MAX_BYTES = 512 * 1024;
const HOST_ANSWERED_QUERY_RE = /\x1b\[(?:>0?|0)?c|\x1b\[\??[56]n/g;
const OSC7_CWD_RE = /\x1b\]7;file:\/\/[^/\x07\x1b]*([^\x07\x1b]+)(?:\x07|\x1b\\)/g;
const OSC99_CWD_RE = /\x1b\]9;9;"?([^"\x07\x1b]+)"?(?:\x07|\x1b\\)/g;
const POSIX_PROMPT_CWD_RE = /^(?:\([^)\r\n]+\)\s*)?[A-Za-z0-9._-]+@[A-Za-z0-9._-]+:(~(?:\/[^\r\n$#]*)?|\/[^\r\n$#]*)[$#]\s*$/;
const WIN_PROMPT_CWD_RE = /^(?:PS\s+)?([A-Za-z]:\\[^\r\n>]*?)>\s*$/;
const profilesDomainSchema = z.object({
    profiles: z.record(z.string(), storedTerminalProfileSchema),
    customizedBuiltins: z.record(z.string(), storedTerminalProfileSchema.partial()),
}).strict();
export const terminalProfilesDomainSpec = defineDomain({
    name: 'dsh_sessivra_terminal_profiles',
    version: 1,
    tables: {},
    global: {
        schema: profilesDomainSchema,
        initial: { profiles: {}, customizedBuiltins: {} },
    },
});
export function resolveDraftSecrets(base, patch) {
    const next = { ...base };
    if (patch?.password !== undefined) {
        if (patch.password === null)
            delete next.password;
        else if (typeof patch.password === 'string' && patch.password.length > 0)
            next.password = patch.password;
    }
    if (patch?.privateKeyContent !== undefined) {
        if (patch.privateKeyContent === null)
            delete next.privateKeyContent;
        else if (typeof patch.privateKeyContent === 'string' && patch.privateKeyContent.trim().length > 0) {
            next.privateKeyContent = patch.privateKeyContent.trim();
        }
    }
    if (patch?.passphrase !== undefined) {
        if (patch.passphrase === null)
            delete next.passphrase;
        else if (typeof patch.passphrase === 'string' && patch.passphrase.length > 0)
            next.passphrase = patch.passphrase;
    }
    return next;
}
function readExecStream(value) {
    if (Buffer.isBuffer(value))
        return decodeProbeOutput(value);
    if (typeof value === 'string')
        return value.replace(/^\uFEFF/, '');
    return '';
}
function extractExecErrorDetail(err) {
    const rec = (err && typeof err === 'object' ? err : {});
    const stderr = readExecStream(rec.stderr)
        .replace(/^Warning: Permanently added .* to the list of known hosts\.\s*\r?\n?/gim, '')
        .trim();
    const stdout = readExecStream(rec.stdout).trim();
    const rawMessage = typeof rec.message === 'string'
        ? rec.message
            .replace(/^Command failed:[^\r\n]*[\r\n]*/i, '')
            .replace(/^Warning: Permanently added .* to the list of known hosts\.\s*\r?\n?/gim, '')
            .trim()
        : '';
    return {
        stderr,
        stdout,
        code: rec.code,
        killed: Boolean(rec.killed),
        signal: typeof rec.signal === 'string' ? rec.signal : undefined,
        rawMessage,
    };
}
export function formatSshProbeError(err, authType, hasExplicitKey) {
    const info = extractExecErrorDetail(err);
    const detail = [info.stderr, info.rawMessage].filter(Boolean).join('\n').trim();
    if (/remote host identification has changed|host key verification failed/i.test(detail)) {
        return '主机指纹校验失败：目标服务器密钥不匹配（Host key verification failed）';
    }
    if (/incorrect passphrase|bad passphrase|load key .* invalid format|error in libcrypto/i.test(detail)) {
        return '私钥加载失败：请检查私钥格式或私钥密码是否正确';
    }
    if (/permission denied/i.test(detail)) {
        if (authType === 'password') {
            return '认证失败：用户名或密码不正确（Permission denied）';
        }
        if (authType === 'privateKey') {
            return hasExplicitKey
                ? '认证失败：用户名或所选私钥不被服务器接受（Permission denied）'
                : '认证失败：未配置私钥或默认 ~/.ssh 密钥不被服务器接受（Permission denied）';
        }
        return '认证失败：SSH Agent 未提供有效密钥或账户无权限（Permission denied）';
    }
    if (/connection refused/i.test(detail)) {
        return '连接被拒绝：请检查主机 IP 或端口号是否正确（Connection refused）';
    }
    if (/could not resolve hostname|name or service not known|no such host|getaddrinfo/i.test(detail)) {
        return '无法解析主机地址：请检查域名或 IP 拼写是否正确';
    }
    if (/network is unreachable|no route to host|host is down/i.test(detail)) {
        return '网络不可达：目标主机离线或路由不通';
    }
    if (info.killed || info.signal === 'SIGTERM' || /connection timed out|operation timed out|etimedout/i.test(detail)) {
        return '连接超时：目标主机未响应或端口被防火墙拦截';
    }
    if (/kex_exchange_identification|connection reset|connection closed by/i.test(detail)) {
        return '连接被远端中断：SSH 握手未完成（请检查端口是否为 SSH 服务或账户限制）';
    }
    const singleLine = detail.replace(/\s+/g, ' ').trim();
    return singleLine ? `SSH 连接测试失败：${singleLine}` : 'SSH 连接测试失败';
}
function decodeProbeOutput(buf) {
    if (buf.includes(0)) {
        return buf.toString('utf16le').replace(/^\uFEFF/, '').replace(/\0/g, '');
    }
    return buf.toString('utf8').replace(/^\uFEFF/, '');
}
async function runProbeProcess(command, args, options) {
    return new Promise((resolve, reject) => {
        let settled = false;
        let timedOut = false;
        let exitGraceTimer;
        let killGraceTimer;
        const outChunks = [];
        const errChunks = [];
        const outTrack = { bytes: 0 };
        const errTrack = { bytes: 0 };
        const maxBytes = 64 * 1024;
        const child = spawn(command, args, {
            env: options.env,
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true,
        });
        const collect = (chunks, track, chunk) => {
            if (track.bytes >= maxBytes)
                return;
            const remaining = maxBytes - track.bytes;
            const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
            chunks.push(slice);
            track.bytes += slice.length;
        };
        const finish = (code, signal, spawnErr) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timeoutTimer);
            if (exitGraceTimer)
                clearTimeout(exitGraceTimer);
            if (killGraceTimer)
                clearTimeout(killGraceTimer);
            child.stdout?.destroy();
            child.stderr?.destroy();
            const stdout = decodeProbeOutput(Buffer.concat(outChunks));
            const stderr = decodeProbeOutput(Buffer.concat(errChunks));
            if (spawnErr) {
                reject(Object.assign(spawnErr, { stdout, stderr }));
                return;
            }
            if (timedOut) {
                reject(Object.assign(new Error('PROBE_TIMEOUT'), { killed: true, signal: 'SIGTERM', stdout, stderr }));
                return;
            }
            if (code === 0) {
                resolve({ stdout, stderr });
                return;
            }
            reject(Object.assign(new Error(`EXIT_${code ?? 'null'}`), {
                code: code ?? undefined,
                killed: false,
                signal: signal ?? undefined,
                stdout,
                stderr,
            }));
        };
        child.stdout?.on('data', (chunk) => collect(outChunks, outTrack, chunk));
        child.stderr?.on('data', (chunk) => collect(errChunks, errTrack, chunk));
        child.once('error', err => finish(null, null, err));
        child.once('exit', (code, signal) => {
            exitGraceTimer = setTimeout(() => finish(code, signal), 250);
            exitGraceTimer.unref?.();
        });
        child.once('close', (code, signal) => finish(code, signal));
        const timeoutTimer = setTimeout(() => {
            timedOut = true;
            try {
                child.kill('SIGTERM');
            }
            catch {
                // ignore kill errors
            }
            killGraceTimer = setTimeout(() => {
                try {
                    child.kill('SIGKILL');
                }
                catch {
                    // ignore
                }
                finish(null, 'SIGTERM');
            }, 300);
            killGraceTimer.unref?.();
        }, options.timeoutMs);
        timeoutTimer.unref?.();
    });
}
function resolveSshExecutable() {
    if (process.platform === 'win32') {
        const sysRoot = process.env.SystemRoot || 'C:\\Windows';
        const candidate = join(sysRoot, 'System32', 'OpenSSH', 'ssh.exe');
        if (existsSync(candidate))
            return candidate;
        return 'ssh.exe';
    }
    return existsSync('/usr/bin/ssh') ? '/usr/bin/ssh' : 'ssh';
}
function resolveWindowsPwsh() {
    const pwsh7 = 'C:\\Program Files\\PowerShell\\7\\pwsh.exe';
    if (existsSync(pwsh7))
        return { executable: pwsh7, dialect: 'pwsh' };
    const sysRoot = process.env.SystemRoot || 'C:\\Windows';
    return {
        executable: join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
        dialect: 'powershell',
    };
}
function resolveLocalExecutable(dialect) {
    if (process.platform === 'win32') {
        const sysRoot = process.env.SystemRoot || 'C:\\Windows';
        if (dialect === 'cmd')
            return join(sysRoot, 'System32', 'cmd.exe');
        if (dialect === 'bash' || dialect === 'sh') {
            const gitBash = 'C:\\Program Files\\Git\\bin\\bash.exe';
            if (existsSync(gitBash))
                return gitBash;
        }
        if (dialect === 'powershell') {
            return join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
        }
        return resolveWindowsPwsh().executable;
    }
    if (dialect === 'zsh' && existsSync('/bin/zsh'))
        return '/bin/zsh';
    if (dialect === 'bash' && existsSync('/bin/bash'))
        return '/bin/bash';
    return '/bin/sh';
}
export function wrapCommandWithSentinels(commandId, command, dialect, isPty = false) {
    if (dialect === 'pwsh' || dialect === 'powershell') {
        const nl = isPty ? '\r' : '\r\n';
        const beginStmt = `Write-Output ""; Write-Output ("__SV_BEGIN_" + "${commandId}" + "__")`;
        const endStmt = `$__sv_ec = if ($null -ne $LASTEXITCODE) { $LASTEXITCODE } elseif ($?) { 0 } else { 1 }; Write-Output ""; Write-Output ("__SV_END_" + "${commandId}" + "__:" + $__sv_ec + ":" + (Get-Location).Path)`;
        if (!/[\r\n#]/.test(command)) {
            return `${beginStmt}; ${command}; ${endStmt}${nl}`;
        }
        return [beginStmt, command, endStmt, ''].join(nl);
    }
    if (dialect === 'cmd') {
        const nl = isPty ? '\r' : '\r\n';
        const clean = command.replace(/\r?\n/g, ' & ');
        return [
            `@echo. & @echo __SV_BEGIN^_${commandId}__`,
            clean,
            `@echo. & @echo __SV_END^_${commandId}__:%ERRORLEVEL%:%CD%`,
            '',
        ].join(nl);
    }
    // bash / sh / zsh: wrap on a single parse line so interactive tools (sudo/read)
    // never flush or consume the trailing __SV_END__ sentinel from PTY stdin, while
    // avoiding literal-newline continuation prompts (`> `) on single-line commands.
    const nl = isPty ? '\r' : '\n';
    if (!/[\r\n#]/.test(command)) {
        return `printf '\\n__SV_BEGIN_%s__\\n' '${commandId}'; ${command}; __sv_ec=$?; printf '\\n__SV_END_%s__:%d:%s\\n' '${commandId}' "$__sv_ec" "$PWD"${nl}`;
    }
    return `{ printf '\\n__SV_BEGIN_%s__\\n' '${commandId}'; ${command}\n}; __sv_ec=$?; printf '\\n__SV_END_%s__:%d:%s\\n' '${commandId}' "$__sv_ec" "$PWD"${nl}`;
}
function newlineForDialect(dialect) {
    return dialect === 'cmd' || dialect === 'pwsh' || dialect === 'powershell' ? '\r\n' : '\n';
}
function killProcessTree(child) {
    if (!child.pid)
        return Promise.resolve();
    if (process.platform === 'win32') {
        return new Promise(resolve => {
            let settled = false;
            const done = () => {
                if (settled)
                    return;
                settled = true;
                resolve();
            };
            const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
                windowsHide: true,
                stdio: 'ignore',
            });
            killer.once('close', done);
            killer.once('error', done);
            killer.unref();
            setTimeout(done, 1500).unref?.();
        });
    }
    try {
        child.kill('SIGKILL');
    }
    catch {
        // already exited
    }
    return Promise.resolve();
}
async function killChildSubprocessesWindows(parentPid) {
    if (process.platform !== 'win32' || !parentPid)
        return;
    try {
        const cmd = `Get-CimInstance Win32_Process -Filter "ParentProcessId=${parentPid}" | ForEach-Object { & taskkill.exe /PID $_.ProcessId /T /F 2>$null | Out-Null }`;
        await execFileAsync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', cmd], {
            windowsHide: true,
            timeout: 4000,
        });
    }
    catch {
        // ignore
    }
}
const openProfilesDomain = (ctx) => ctx.storageDomain.open(terminalProfilesDomainSpec);
export class TerminalManager {
    ctx;
    profilesDomain;
    vault;
    builtins = [];
    builtinsLoaded = false;
    sessions = new Map();
    pendingApprovals = new Map();
    ops = new TerminalOpsService();
    closed = false;
    constructor(ctx) {
        this.ctx = ctx;
    }
    static async create(ctx) {
        const manager = new TerminalManager(ctx);
        await manager.init();
        return manager;
    }
    async init() {
        this.profilesDomain = await openProfilesDomain(this.ctx);
        this.vault = await TerminalVault.open(this.ctx);
        await this.discoverBuiltins(false);
    }
    async discoverBuiltins(forceRefresh = false) {
        if (this.builtinsLoaded && !forceRefresh)
            return this.builtins;
        const now = Date.now();
        const discovered = [];
        if (process.platform === 'win32') {
            const pwshInfo = resolveWindowsPwsh();
            discovered.push({
                id: 'builtin-local-pwsh',
                name: pwshInfo.dialect === 'pwsh' ? 'PowerShell 7 (本机)' : 'Windows PowerShell (本机)',
                group: '本机与 WSL',
                kind: 'local-shell',
                shellDialect: pwshInfo.dialect,
                elevated: false,
                builtin: true,
                executable: pwshInfo.executable,
                args: ['-NoLogo', '-NoProfile', '-NoExit', '-Command', '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $OutputEncoding = [System.Text.UTF8Encoding]::new($false)'],
                securityPolicy: { level: 'guard-destructive', allowlist: [] },
                createdAt: now,
                updatedAt: now,
            });
            const sysRoot = process.env.SystemRoot || 'C:\\Windows';
            const cmdExe = join(sysRoot, 'System32', 'cmd.exe');
            discovered.push({
                id: 'builtin-local-cmd',
                name: 'CMD 命令提示符 (本机)',
                group: '本机与 WSL',
                kind: 'local-shell',
                shellDialect: 'cmd',
                elevated: false,
                builtin: true,
                executable: cmdExe,
                args: [],
                securityPolicy: { level: 'guard-destructive', allowlist: [] },
                createdAt: now,
                updatedAt: now,
            });
            const gitBash = 'C:\\Program Files\\Git\\bin\\bash.exe';
            if (existsSync(gitBash)) {
                discovered.push({
                    id: 'builtin-local-gitbash',
                    name: 'Git Bash (本机)',
                    group: '本机与 WSL',
                    kind: 'local-shell',
                    shellDialect: 'bash',
                    elevated: false,
                    builtin: true,
                    executable: gitBash,
                    args: ['--login', '-i'],
                    securityPolicy: { level: 'guard-destructive', allowlist: [] },
                    createdAt: now,
                    updatedAt: now,
                });
            }
            discovered.push({
                id: 'builtin-local-admin',
                name: '管理员 PowerShell (UAC 提权)',
                group: '本机与 WSL',
                kind: 'local-admin',
                shellDialect: pwshInfo.dialect,
                elevated: true,
                builtin: true,
                executable: pwshInfo.executable,
                args: [],
                securityPolicy: { level: 'guard-destructive', allowlist: [] },
                createdAt: now,
                updatedAt: now,
            });
            const wslExe = join(sysRoot, 'System32', 'wsl.exe');
            if (existsSync(wslExe)) {
                try {
                    const { stdout } = await execFileAsync(wslExe, ['--list', '--quiet'], {
                        encoding: 'buffer',
                        timeout: 3000,
                        windowsHide: true,
                    });
                    const distros = decodeProbeOutput(stdout)
                        .split(/\r?\n/)
                        .map(s => s.trim())
                        .filter(Boolean);
                    for (const distro of distros.slice(0, 8)) {
                        const slug = distro.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
                        discovered.push({
                            id: `builtin-wsl-${slug}`,
                            name: `WSL · ${distro}`,
                            group: '本机与 WSL',
                            kind: 'wsl',
                            shellDialect: 'bash',
                            elevated: false,
                            builtin: true,
                            executable: wslExe,
                            wslDistro: distro,
                            args: ['-d', distro, '--exec', 'bash', '-i'],
                            securityPolicy: { level: 'guard-destructive', allowlist: [] },
                            createdAt: now,
                            updatedAt: now,
                        });
                    }
                }
                catch {
                    // WSL not initialized or unavailable
                }
            }
        }
        else {
            const sh = existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh';
            discovered.push({
                id: 'builtin-local-shell',
                name: existsSync('/bin/bash') ? 'Bash (本机)' : 'Shell (本机)',
                group: '本机与 WSL',
                kind: 'local-shell',
                shellDialect: existsSync('/bin/bash') ? 'bash' : 'sh',
                elevated: false,
                builtin: true,
                executable: sh,
                args: ['-i'],
                securityPolicy: { level: 'guard-destructive', allowlist: [] },
                createdAt: now,
                updatedAt: now,
            });
        }
        this.builtins = discovered;
        this.builtinsLoaded = true;
        return discovered;
    }
    mergeBuiltin(builtin) {
        const patch = this.profilesDomain?.global.get().customizedBuiltins[builtin.id];
        if (!patch)
            return builtin;
        const normalizedArgs = builtin.id === 'builtin-local-cmd'
            && patch.args?.length === 1
            && patch.args[0] === '/Q'
            ? []
            : patch.args;
        return storedTerminalProfileSchema.parse({
            ...builtin,
            ...patch,
            ...(normalizedArgs !== undefined ? { args: normalizedArgs } : {}),
            id: builtin.id,
            builtin: true,
        });
    }
    toPublicProfile(stored) {
        const flags = this.vault?.secretFlags(stored.id) ?? {
            hasPassword: false,
            hasPrivateKeyContent: false,
            hasPassphrase: false,
        };
        return { ...stored, ...flags };
    }
    async listProfiles(refreshBuiltins = false) {
        await this.discoverBuiltins(refreshBuiltins);
        const state = this.profilesDomain?.global.get() ?? { profiles: {}, customizedBuiltins: {} };
        const custom = Object.values(state.profiles).sort((a, b) => a.createdAt - b.createdAt);
        const mergedBuiltins = this.builtins.map(b => this.mergeBuiltin(b));
        return [...custom, ...mergedBuiltins].map(item => this.toPublicProfile(item));
    }
    getProfile(profileId) {
        const state = this.profilesDomain?.global.get();
        if (state?.profiles[profileId]) {
            return this.toPublicProfile(state.profiles[profileId]);
        }
        const builtin = this.builtins.find(b => b.id === profileId);
        if (builtin)
            return this.toPublicProfile(this.mergeBuiltin(builtin));
        return undefined;
    }
    async upsertProfile(input) {
        if (!this.profilesDomain || !this.vault)
            throw new Error('TERMINAL_MANAGER_NOT_READY');
        const now = Date.now();
        const state = this.profilesDomain.global.get();
        const builtin = input.id ? this.builtins.find(b => b.id === input.id) : undefined;
        if (builtin) {
            const merged = this.mergeBuiltin(builtin);
            const updated = storedTerminalProfileSchema.parse({
                ...merged,
                name: input.name || merged.name,
                group: input.group || merged.group,
                defaultCwd: input.defaultCwd,
                executable: input.executable ?? merged.executable,
                args: input.args ?? merged.args,
                securityPolicy: input.securityPolicy ?? merged.securityPolicy,
                updatedAt: now,
            });
            await persistWithContentionRetry(() => this.profilesDomain.global.set({
                ...this.profilesDomain.global.get(),
                customizedBuiltins: {
                    ...this.profilesDomain.global.get().customizedBuiltins,
                    [builtin.id]: updated,
                },
            }));
            this.syncSessionPolicy(builtin.id, updated.securityPolicy);
            return this.toPublicProfile(updated);
        }
        const id = input.id || `term-${randomUUID().slice(0, 8)}`;
        const existing = state.profiles[id];
        const defaultLevel = input.kind === 'ssh' ? 'guard-destructive' : 'guard-destructive';
        const stored = storedTerminalProfileSchema.parse({
            id,
            name: input.name,
            group: input.group || (input.kind === 'ssh' ? '远程服务器' : '自定义终端'),
            kind: input.kind,
            shellDialect: input.shellDialect,
            elevated: input.elevated || input.kind === 'local-admin',
            builtin: false,
            host: input.host,
            port: input.port ?? (input.kind === 'ssh' ? 22 : undefined),
            username: input.username,
            authType: input.authType ?? (input.kind === 'ssh' ? 'privateKey' : undefined),
            privateKeyPath: input.privateKeyPath,
            jumpHost: input.jumpHost,
            strictHostKeyChecking: input.strictHostKeyChecking ?? (input.kind === 'ssh' ? 'accept-new' : undefined),
            executable: input.executable,
            args: input.args,
            wslDistro: input.wslDistro,
            defaultCwd: input.defaultCwd,
            env: input.env,
            securityPolicy: input.securityPolicy ?? existing?.securityPolicy ?? { level: defaultLevel, allowlist: [] },
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
        });
        await this.vault.setSecrets(id, input.secrets);
        await persistWithContentionRetry(() => this.profilesDomain.global.set({
            ...this.profilesDomain.global.get(),
            profiles: {
                ...this.profilesDomain.global.get().profiles,
                [id]: stored,
            },
        }));
        this.syncSessionPolicy(id, stored.securityPolicy);
        return this.toPublicProfile(stored);
    }
    async deleteProfile(profileId) {
        if (!this.profilesDomain || !this.vault)
            return false;
        if (this.builtins.some(b => b.id === profileId)) {
            throw new Error('BUILTIN_PROFILE_CANNOT_BE_DELETED');
        }
        const state = this.profilesDomain.global.get();
        if (!state.profiles[profileId])
            return false;
        const profiles = { ...state.profiles };
        delete profiles[profileId];
        await persistWithContentionRetry(() => this.profilesDomain.global.set({
            ...this.profilesDomain.global.get(),
            profiles,
        }));
        await this.vault.deleteSecrets(profileId);
        return true;
    }
    async addAllowRule(profileId, pattern, match = 'prefix', note) {
        const profile = this.getProfile(profileId);
        if (!profile)
            throw new Error('TERMINAL_PROFILE_NOT_FOUND');
        const trimmed = pattern.trim();
        if (!trimmed)
            throw new Error('INVALID_ALLOW_PATTERN');
        const duplicate = profile.securityPolicy.allowlist.find(r => r.pattern === trimmed && r.match === match);
        if (duplicate)
            return profile;
        const nextPolicy = {
            level: profile.securityPolicy.level,
            allowlist: [
                ...profile.securityPolicy.allowlist,
                { id: `rule-${randomUUID().slice(0, 8)}`, pattern: trimmed, match, ...(note ? { note } : {}) },
            ],
        };
        return this.upsertProfile({
            id: profile.id,
            name: profile.name,
            group: profile.group,
            kind: profile.kind,
            shellDialect: profile.shellDialect,
            elevated: profile.elevated,
            host: profile.host,
            port: profile.port,
            username: profile.username,
            authType: profile.authType,
            privateKeyPath: profile.privateKeyPath,
            jumpHost: profile.jumpHost,
            strictHostKeyChecking: profile.strictHostKeyChecking,
            executable: profile.executable,
            args: profile.args,
            wslDistro: profile.wslDistro,
            defaultCwd: profile.defaultCwd,
            env: profile.env,
            securityPolicy: nextPolicy,
        });
    }
    async removeAllowRule(profileId, ruleId) {
        const profile = this.getProfile(profileId);
        if (!profile)
            throw new Error('TERMINAL_PROFILE_NOT_FOUND');
        const nextPolicy = {
            level: profile.securityPolicy.level,
            allowlist: profile.securityPolicy.allowlist.filter(r => r.id !== ruleId),
        };
        return this.upsertProfile({
            id: profile.id,
            name: profile.name,
            group: profile.group,
            kind: profile.kind,
            shellDialect: profile.shellDialect,
            elevated: profile.elevated,
            host: profile.host,
            port: profile.port,
            username: profile.username,
            authType: profile.authType,
            privateKeyPath: profile.privateKeyPath,
            jumpHost: profile.jumpHost,
            strictHostKeyChecking: profile.strictHostKeyChecking,
            executable: profile.executable,
            args: profile.args,
            wslDistro: profile.wslDistro,
            defaultCwd: profile.defaultCwd,
            env: profile.env,
            securityPolicy: nextPolicy,
        });
    }
    syncSessionPolicy(profileId, policy) {
        for (const session of this.sessions.values()) {
            if (session.profileId === profileId) {
                session.updatedAt = Date.now();
                // reflected dynamically via getProfile in summarizeSession
                void policy;
            }
        }
    }
    summarizeSession(session) {
        const latestProfile = this.getProfile(session.profileId);
        return {
            termSessionId: session.termSessionId,
            profileId: session.profileId,
            profileName: latestProfile?.name ?? session.profileName,
            kind: session.kind,
            shellDialect: session.shellDialect,
            elevated: session.elevated,
            isPty: session.isPty,
            title: session.title,
            cwd: session.cwd,
            state: session.state,
            controlMode: session.controlMode,
            ...(session.waitingInput ? { waitingInput: true } : {}),
            ...(session.waitingInputPrompt ? { waitingInputPrompt: session.waitingInputPrompt } : {}),
            ...(session.activeCommand ? {
                activeCommandId: session.activeCommand.commandId,
                activeCommandText: session.activeCommand.commandText,
                activeCommandStartedAt: session.activeCommand.startedAt,
            } : {}),
            lastExitCode: session.lastExitCode,
            revision: session.buffer.revision,
            totalLines: session.buffer.totalLines,
            cols: session.cols,
            rows: session.rows,
            securityPolicy: latestProfile?.securityPolicy ?? { level: 'guard-destructive', allowlist: [] },
            ...(session.error ? { error: session.error } : {}),
            createdAt: session.createdAt,
            updatedAt: session.updatedAt,
        };
    }
    listSessions() {
        return {
            sessions: [...this.sessions.values()].map(s => this.summarizeSession(s)),
            approvals: [...this.pendingApprovals.values()].map(a => a.info),
        };
    }
    async testConnection(profileId) {
        const profile = this.getProfile(profileId);
        if (!profile)
            throw new Error('TERMINAL_PROFILE_NOT_FOUND');
        const secrets = this.vault ? this.vault.getSecrets(profile.id) : {};
        return this.probeConnectionTarget(profile, secrets);
    }
    async testDraftConnection(draft) {
        const existing = draft.id ? this.getProfile(draft.id) : undefined;
        const baseSecrets = draft.id && this.vault
            ? (() => {
                try {
                    return this.vault.getSecrets(draft.id);
                }
                catch {
                    return {};
                }
            })()
            : {};
        const secrets = resolveDraftSecrets(baseSecrets, draft.secrets);
        return this.probeConnectionTarget({
            kind: draft.kind,
            shellDialect: draft.shellDialect,
            elevated: draft.elevated || draft.kind === 'local-admin',
            host: draft.host,
            port: draft.port,
            username: draft.username,
            authType: draft.authType,
            privateKeyPath: draft.privateKeyPath,
            jumpHost: draft.jumpHost,
            strictHostKeyChecking: draft.strictHostKeyChecking ?? existing?.strictHostKeyChecking,
            executable: draft.executable ?? existing?.executable,
            wslDistro: draft.wslDistro,
            defaultCwd: draft.defaultCwd,
        }, secrets);
    }
    async probeConnectionTarget(target, secrets) {
        const started = Date.now();
        if (target.kind === 'local-shell' || target.kind === 'local-admin') {
            const exe = target.executable || (process.platform === 'win32' ? resolveLocalExecutable(target.shellDialect) : '/bin/sh');
            if ((exe.includes('\\') || exe.includes('/')) && !existsSync(exe)) {
                return { ok: false, latencyMs: Date.now() - started, message: `未找到可执行文件：${exe}` };
            }
            if (target.defaultCwd && !existsSync(target.defaultCwd)) {
                return { ok: false, latencyMs: Date.now() - started, message: `起始目录不存在：${target.defaultCwd}` };
            }
            const isAdmin = target.elevated || target.kind === 'local-admin';
            return {
                ok: true,
                latencyMs: Date.now() - started,
                message: isAdmin ? '本机管理员终端环境已就绪（启动时将请求一次 UAC 授权）' : '本机终端环境可用',
                remoteInfo: `${process.platform} (${target.shellDialect})`,
            };
        }
        if (target.kind === 'wsl') {
            const wslExe = target.executable || 'wsl.exe';
            try {
                const args = [...(target.wslDistro ? ['-d', target.wslDistro] : []), '--exec', 'uname', '-a'];
                const { stdout } = await runProbeProcess(wslExe, args, { timeoutMs: 6000 });
                return {
                    ok: true,
                    latencyMs: Date.now() - started,
                    message: 'WSL 分发版连通正常',
                    remoteInfo: String(stdout).trim(),
                };
            }
            catch (err) {
                const info = extractExecErrorDetail(err);
                const detail = (info.stderr || info.rawMessage).replace(/\s+/g, ' ').trim();
                return {
                    ok: false,
                    latencyMs: Date.now() - started,
                    message: detail ? `WSL 连通检查失败：${detail}` : 'WSL 连通检查失败',
                };
            }
        }
        // SSH connection probe
        const host = target.host?.trim() ?? '';
        const username = target.username?.trim() ?? '';
        if (!host && !username) {
            return { ok: false, latencyMs: 0, message: '请先填写 SSH 主机地址与用户名' };
        }
        if (!host) {
            return { ok: false, latencyMs: 0, message: '请先填写 SSH 主机地址（IP 或域名）' };
        }
        if (!username) {
            return { ok: false, latencyMs: 0, message: '请先填写 SSH 登录用户名' };
        }
        const authType = target.authType ?? (secrets.password ? 'password' : 'privateKey');
        if (authType === 'password' && !secrets.password) {
            return { ok: false, latencyMs: 0, message: '请先输入登录密码后再测试连接' };
        }
        if (authType === 'privateKey' && target.privateKeyPath && !existsSync(target.privateKeyPath)) {
            return { ok: false, latencyMs: 0, message: `未找到私钥文件：${target.privateKeyPath}` };
        }
        if (!this.vault)
            throw new Error('TERMINAL_VAULT_NOT_READY');
        let keyCleanup;
        let askpass;
        let hasExplicitKey = false;
        try {
            let keyPath = authType === 'privateKey' ? target.privateKeyPath : undefined;
            if (authType === 'privateKey' && !keyPath && secrets.privateKeyContent) {
                const mat = await this.vault.materializePrivateKey(secrets.privateKeyContent);
                keyPath = mat.path;
                keyCleanup = mat.cleanup;
            }
            hasExplicitKey = Boolean(keyPath);
            askpass = await this.vault.issueAskpassEnv({
                password: authType === 'password' ? secrets.password : undefined,
                passphrase: authType === 'privateKey' ? secrets.passphrase : undefined,
            });
            const authArgs = authType === 'password'
                ? [
                    '-o', 'PreferredAuthentications=keyboard-interactive,password',
                    '-o', 'PubkeyAuthentication=no',
                    '-o', 'NumberOfPasswordPrompts=1',
                ]
                : authType === 'privateKey'
                    ? [
                        ...(secrets.passphrase ? ['-o', 'NumberOfPasswordPrompts=1'] : ['-o', 'BatchMode=yes']),
                        '-o', 'PasswordAuthentication=no',
                        '-o', 'KbdInteractiveAuthentication=no',
                        ...(keyPath ? ['-i', keyPath, '-o', 'IdentitiesOnly=yes'] : []),
                    ]
                    : [
                        '-o', 'BatchMode=yes',
                        '-o', 'PasswordAuthentication=no',
                        '-o', 'KbdInteractiveAuthentication=no',
                    ];
            const sshExe = target.executable || resolveSshExecutable();
            const args = [
                '-T',
                '-o', 'ConnectTimeout=10',
                '-o', `StrictHostKeyChecking=${target.strictHostKeyChecking ?? 'accept-new'}`,
                ...authArgs,
                ...(target.jumpHost ? ['-J', target.jumpHost] : []),
                '-p', String(target.port ?? 22),
                '-l', username,
                '--',
                host,
                'uname -srm && id -un',
            ];
            const { stdout } = await runProbeProcess(sshExe, args, {
                env: { ...process.env, ...askpass.env },
                timeoutMs: 14_000,
            });
            return {
                ok: true,
                latencyMs: Date.now() - started,
                message: 'SSH 连接与认证成功',
                remoteInfo: String(stdout).trim().replace(/\r?\n/g, ' · '),
            };
        }
        catch (err) {
            const info = extractExecErrorDetail(err);
            if (!info.killed
                && typeof info.code === 'number'
                && info.code > 0
                && info.code !== 255
                && !/ssh:|permission denied|connection |host key|could not resolve|kex_|timed out|passphrase|libcrypto/i.test(info.stderr)) {
                return {
                    ok: true,
                    latencyMs: Date.now() - started,
                    message: 'SSH 连接与认证成功',
                    ...(info.stdout.trim() ? { remoteInfo: info.stdout.trim().replace(/\r?\n/g, ' · ') } : {}),
                };
            }
            return {
                ok: false,
                latencyMs: Date.now() - started,
                message: formatSshProbeError(err, authType, hasExplicitKey),
            };
        }
        finally {
            askpass?.revoke();
            await keyCleanup?.();
        }
    }
    async defaultLocalProfile() {
        const all = await this.listProfiles(false);
        if (process.platform === 'win32') {
            const cmd = all.find(p => p.id === 'builtin-local-cmd');
            if (cmd)
                return cmd;
            const pwsh = all.find(p => p.id === 'builtin-local-pwsh');
            if (pwsh)
                return pwsh;
        }
        else {
            const bash = all.find(p => p.id === 'builtin-local-bash');
            if (bash)
                return bash;
        }
        const local = all.find(p => p.kind === 'local-shell');
        if (local)
            return local;
        const first = all[0];
        if (!first)
            throw new Error('NO_TERMINAL_PROFILE_AVAILABLE');
        return first;
    }
    normalizeCwd(dir) {
        const cleaned = dir.trim().replace(/[\\/]+$/, '');
        return process.platform === 'win32' ? cleaned.toLowerCase() : cleaned;
    }
    defaultTabTitle(profile) {
        if (profile.id === 'builtin-local-cmd')
            return 'cmd.exe';
        if (profile.id === 'builtin-local-pwsh')
            return profile.shellDialect === 'pwsh' ? 'pwsh.exe' : 'powershell.exe';
        if (profile.id === 'builtin-local-bash')
            return 'bash';
        if (profile.id === 'builtin-local-admin')
            return '管理员 PowerShell';
        if (profile.kind === 'wsl')
            return profile.wslDistro || 'WSL';
        return profile.name;
    }
    async resolveInitialCwd(input, profile) {
        if (profile.kind === 'ssh') {
            const requested = input.cwd?.trim();
            if (requested && !/^[A-Za-z]:[\\/]/.test(requested) && !requested.startsWith('\\\\')) {
                return requested;
            }
            return profile.defaultCwd || '~';
        }
        if (input.cwd && existsSync(input.cwd)) {
            return input.cwd;
        }
        if (input.sessionId) {
            const agent = this.ctx.agents?.get(input.sessionId);
            if (agent?.session) {
                const wdService = this.ctx.get('workingDirectory');
                const resolved = wdService?.get?.(agent.session) || agent.session.header?.cwd;
                if (resolved && existsSync(resolved))
                    return resolved;
            }
            const controller = this.ctx.get('sessionController');
            if (controller?.list) {
                try {
                    const { items } = await controller.list({}, new AbortController().signal);
                    const item = items.find(i => i.sessionId === input.sessionId);
                    const wd = typeof item?.projections?.values?.workingDirectory === 'string'
                        ? item.projections.values.workingDirectory
                        : item?.cwd;
                    if (wd && existsSync(wd))
                        return wd;
                }
                catch {
                    // ignore session controller lookup errors
                }
            }
            const query = this.ctx.get('sessionQuery');
            if (query?.listSessions) {
                try {
                    const items = await query.listSessions();
                    const found = items.find(s => s.header.id === input.sessionId)?.header.cwd;
                    if (found && existsSync(found))
                        return found;
                }
                catch {
                    // ignore
                }
            }
        }
        if (profile.defaultCwd)
            return profile.defaultCwd;
        const hostCwd = process.cwd();
        if (!/[\\/]\.dsh[\\/]profiles([\\/]|$)/i.test(hostCwd))
            return hostCwd;
        const wdDefault = this.ctx.get('workingDirectory')?.defaultDirectory;
        return wdDefault && existsSync(wdDefault) ? wdDefault : homedir();
    }
    applyDetectedCwd(session, rawCwd) {
        const trimmed = rawCwd.trim();
        if (!trimmed)
            return;
        let next = trimmed;
        if (session.kind === 'ssh' || session.kind === 'wsl') {
            if (next === '~' || next.startsWith('~/')) {
                if (session.remoteHome) {
                    next = next === '~'
                        ? session.remoteHome
                        : session.remoteHome === '/'
                            ? `/${next.slice(2)}`
                            : `${session.remoteHome}/${next.slice(2)}`;
                }
                else if (next === '~' && session.cwd.startsWith('/')) {
                    return;
                }
            }
            else if (!next.startsWith('/')) {
                return;
            }
        }
        else if (process.platform === 'win32') {
            if (/^\/[A-Za-z]:\//.test(next)) {
                next = next.slice(1).replace(/\//g, '\\');
            }
            if (!existsSync(next))
                return;
        }
        else if (!existsSync(next)) {
            return;
        }
        if (next && next !== session.cwd) {
            session.cwd = next;
            session.updatedAt = Date.now();
        }
    }
    extractOscCwd(session, chunk) {
        if (!chunk.includes('\x1b]'))
            return;
        let latest;
        OSC7_CWD_RE.lastIndex = 0;
        for (let m = OSC7_CWD_RE.exec(chunk); m !== null; m = OSC7_CWD_RE.exec(chunk)) {
            if (m[1]) {
                try {
                    latest = decodeURIComponent(m[1]);
                }
                catch {
                    latest = m[1];
                }
            }
        }
        OSC99_CWD_RE.lastIndex = 0;
        for (let m = OSC99_CWD_RE.exec(chunk); m !== null; m = OSC99_CWD_RE.exec(chunk)) {
            if (m[1])
                latest = m[1];
        }
        if (latest)
            this.applyDetectedCwd(session, latest);
    }
    syncInteractivePromptCwd(session) {
        if (session.state !== 'running')
            return;
        if (session.activeCommand && !session.activeCommand.settled)
            return;
        const cursorLine = session.buffer.getCursor().lineNumber;
        const snap = session.buffer.readLatest(6);
        const activeLine = snap.lines.find(l => l.lineNumber === cursorLine)
            ?? snap.lines.filter(l => l.text.trim().length > 0).at(-1);
        const text = activeLine?.text;
        if (!text)
            return;
        const re = session.kind === 'ssh' || session.kind === 'wsl'
            || session.shellDialect === 'bash' || session.shellDialect === 'sh' || session.shellDialect === 'zsh'
            ? POSIX_PROMPT_CWD_RE
            : WIN_PROMPT_CWD_RE;
        const match = re.exec(text);
        if (match?.[1]) {
            this.applyDetectedCwd(session, match[1]);
        }
    }
    clearPromptWatch(session) {
        if (session.promptWatchTimer) {
            clearTimeout(session.promptWatchTimer);
            session.promptWatchTimer = undefined;
        }
        session.waitingInput = false;
        session.waitingInputPrompt = undefined;
    }
    latestPromptCandidate(session) {
        const nonEmpty = session.buffer
            .readLatest(8)
            .lines
            .map(l => l.text.trimEnd())
            .filter(t => t.trim().length > 0);
        const tailLine = nonEmpty.at(-1)?.trim();
        if (!tailLine)
            return undefined;
        return WAITING_INPUT_RE.test(tailLine) ? tailLine : undefined;
    }
    evaluatePromptState(session) {
        const active = session.activeCommand;
        if (!active || active.settled) {
            if (session.waitingInput || session.waitingInputPrompt) {
                session.waitingInput = false;
                session.waitingInputPrompt = undefined;
                session.updatedAt = Date.now();
            }
            return false;
        }
        const promptLine = this.latestPromptCandidate(session);
        if (promptLine && Date.now() - session.lastOutputAt >= 550) {
            const changed = !session.waitingInput || session.waitingInputPrompt !== promptLine;
            session.waitingInput = true;
            session.waitingInputPrompt = promptLine;
            if (changed)
                session.updatedAt = Date.now();
            if (active.lastPromptRevision !== session.buffer.revision) {
                for (const notify of active.waiters)
                    notify();
            }
            return true;
        }
        if (!promptLine && session.waitingInput) {
            session.waitingInput = false;
            session.waitingInputPrompt = undefined;
            session.updatedAt = Date.now();
        }
        return false;
    }
    armPromptWatch(session) {
        if (session.promptWatchTimer) {
            clearTimeout(session.promptWatchTimer);
            session.promptWatchTimer = undefined;
        }
        if (!session.activeCommand || session.activeCommand.settled) {
            if (session.waitingInput || session.waitingInputPrompt) {
                session.waitingInput = false;
                session.waitingInputPrompt = undefined;
            }
            return;
        }
        session.promptWatchTimer = setTimeout(() => {
            session.promptWatchTimer = undefined;
            this.evaluatePromptState(session);
        }, 600);
        session.promptWatchTimer.unref?.();
    }
    summarizeBufferTailForError(session) {
        const lines = session.buffer
            .readLatest(18)
            .lines
            .map(l => l.text.trim())
            .filter(Boolean)
            .filter(l => !/^Warning: Permanently added /i.test(l));
        return lines.slice(-6).join(' | ');
    }
    formatSessionExitError(session, profile, exitCode) {
        const rawTail = this.summarizeBufferTailForError(session);
        if (profile.kind === 'ssh') {
            const secrets = this.vault ? (() => {
                try {
                    return this.vault.getSecrets(profile.id);
                }
                catch {
                    return {};
                }
            })() : {};
            const authType = profile.authType ?? (secrets.password ? 'password' : 'privateKey');
            const hasExplicitKey = Boolean(profile.privateKeyPath || secrets.privateKeyContent);
            const formatted = formatSshProbeError(Object.assign(new Error(rawTail || `SSH process exited with code ${exitCode ?? 'unknown'}`), {
                stderr: rawTail,
                code: exitCode ?? undefined,
            }), authType, hasExplicitKey);
            return rawTail && !formatted.includes(rawTail) ? `${formatted} (${rawTail})` : formatted;
        }
        if (rawTail) {
            return `终端进程异常退出（退出码 ${exitCode ?? '未知'}）：${rawTail}`;
        }
        return `终端进程已退出（退出码 ${exitCode ?? '未知'}）`;
    }
    handleTransportExit(session, profile, exitCode) {
        const isAbnormal = exitCode !== null && exitCode !== 0;
        if (isAbnormal && !session.error) {
            session.error = this.formatSessionExitError(session, profile, exitCode);
        }
        if (session.state !== 'error') {
            session.state = isAbnormal || session.error ? 'error' : 'exited';
        }
        session.lastExitCode = exitCode;
        if (session.controlMode === 'agent-busy')
            session.controlMode = 'shared';
        this.clearPromptWatch(session);
        this.flushActiveRawCarry(session);
        session.updatedAt = Date.now();
        if (session.activeCommand && !session.activeCommand.settled) {
            session.activeCommand.settled = true;
            session.activeCommand.exitCode = exitCode;
            session.activeCommand.exitError = session.error || `终端进程已退出（退出码 ${exitCode ?? '未知'}）`;
            for (const notify of session.activeCommand.waiters)
                notify();
        }
        for (const notify of session.exitWaiters)
            notify();
    }
    async openSession(input) {
        if (this.closed)
            throw new Error('TERMINAL_MANAGER_CLOSED');
        await this.discoverBuiltins(false);
        const profile = input.profileId ? this.getProfile(input.profileId) : await this.defaultLocalProfile();
        if (!profile)
            throw new Error(`TERMINAL_PROFILE_NOT_FOUND:${input.profileId}`);
        const initialCwd = await this.resolveInitialCwd(input, profile);
        if (input.reuseExisting !== false) {
            const targetNorm = this.normalizeCwd(initialCwd);
            for (const existing of this.sessions.values()) {
                if (existing.profileId === profile.id && existing.state === 'running' && existing.controlMode === 'shared') {
                    if (profile.kind !== 'local-shell' || (!input.cwd && !input.sessionId) || this.normalizeCwd(existing.cwd) === targetNorm) {
                        return this.summarizeSession(existing);
                    }
                }
            }
        }
        const cols = Math.max(20, Math.min(500, Math.floor(input.cols ?? 80)));
        const rows = Math.max(4, Math.min(200, Math.floor(input.rows ?? 24)));
        const termSessionId = `term-${randomUUID().slice(0, 8)}`;
        const now = Date.now();
        const buffer = new TerminalBuffer();
        buffer.resize(cols, rows);
        const session = {
            termSessionId,
            profileId: profile.id,
            profileName: profile.name,
            kind: profile.kind,
            shellDialect: profile.shellDialect,
            elevated: profile.elevated,
            isPty: false,
            title: input.title || this.defaultTabTitle(profile),
            cwd: initialCwd,
            state: 'connecting',
            controlMode: 'shared',
            waitingInput: false,
            lastExitCode: null,
            createdAt: now,
            updatedAt: now,
            lastOutputAt: now,
            cols,
            rows,
            rawChunks: [],
            rawBytes: 0,
            rawBaseSeq: 1,
            rawSeq: 0,
            buffer,
            exitWaiters: new Set(),
        };
        buffer.setSentinelHandler((match, lineNumber) => this.handleSentinel(session, match, lineNumber));
        buffer.setProtocolReplyHandler(reply => {
            if (session.state === 'running' || session.state === 'connecting') {
                session.transport?.write(reply);
            }
        });
        const unsubPromptWatch = buffer.onChange(() => {
            this.syncInteractivePromptCwd(session);
            this.armPromptWatch(session);
        });
        const prevCleanup = session.cleanup;
        session.cleanup = async () => {
            unsubPromptWatch();
            this.clearPromptWatch(session);
            await prevCleanup?.();
        };
        this.sessions.set(termSessionId, session);
        try {
            await this.spawnTransport(session, profile, initialCwd);
            await this.waitForSessionReady(session, profile);
            if (session.state !== 'running') {
                const reason = session.error || this.formatSessionExitError(session, profile, session.lastExitCode);
                await this.closeSession(termSessionId);
                throw new Error(reason);
            }
            return this.summarizeSession(session);
        }
        catch (error) {
            const errMsg = error instanceof Error ? error.message : String(error);
            session.state = 'error';
            session.error = errMsg;
            session.updatedAt = Date.now();
            await this.closeSession(termSessionId).catch(() => undefined);
            throw new Error(errMsg);
        }
    }
    async waitForSessionReady(session, profile) {
        const maxWaitMs = profile.kind === 'ssh' ? 12_500 : profile.kind === 'wsl' ? 4_000 : 280;
        const postOutputSettleMs = profile.kind === 'ssh' ? 180 : profile.kind === 'wsl' ? 80 : 15;
        const hasReadyOutput = () => {
            const lines = session.buffer.readLatest(20).lines.map(l => l.text.trim()).filter(Boolean);
            if (profile.kind !== 'ssh')
                return lines.length > 0;
            const nonBanner = lines.filter(l => !/^Warning: Permanently added /i.test(l));
            return nonBanner.length > 0;
        };
        if (session.state !== 'running')
            return;
        if (hasReadyOutput() && profile.kind !== 'ssh')
            return;
        await new Promise(resolve => {
            let settled = false;
            let settleTimer;
            const done = () => {
                if (settled)
                    return;
                settled = true;
                clearTimeout(deadline);
                if (settleTimer)
                    clearTimeout(settleTimer);
                unsub();
                session.exitWaiters.delete(done);
                resolve();
            };
            const maybeScheduleSettle = () => {
                if (session.state !== 'running') {
                    done();
                    return;
                }
                if (hasReadyOutput()) {
                    if (settleTimer)
                        clearTimeout(settleTimer);
                    settleTimer = setTimeout(done, postOutputSettleMs);
                    settleTimer.unref?.();
                }
            };
            const unsub = session.buffer.onChange(maybeScheduleSettle);
            const deadline = setTimeout(done, maxWaitMs);
            deadline.unref?.();
            session.exitWaiters.add(done);
            if (hasReadyOutput())
                maybeScheduleSettle();
        });
    }
    handleSentinel(session, match, lineNumber) {
        const active = session.activeCommand;
        if (!active || active.commandId !== match.commandId)
            return;
        if (match.kind === 'start') {
            active.startedSentinelSeen = true;
            if (typeof lineNumber === 'number')
                active.startLine = lineNumber;
            return;
        }
        if (match.kind === 'done' && !active.settled) {
            active.settled = true;
            active.exitCode = match.exitCode ?? 0;
            if (match.cwd) {
                active.cwd = match.cwd.trim();
                session.cwd = active.cwd;
            }
            session.lastExitCode = active.exitCode;
            session.controlMode = 'shared';
            this.clearPromptWatch(session);
            session.updatedAt = Date.now();
            for (const notify of active.waiters)
                notify();
        }
    }
    async spawnTransport(session, profile, initialCwd) {
        if (profile.kind === 'local-admin' && process.platform === 'win32') {
            await this.spawnElevatedPipeTransport(session, profile, initialCwd);
            return;
        }
        let command = '';
        let args = [];
        let spawnCwd = existsSync(initialCwd) ? initialCwd : process.cwd();
        const extraEnv = {
            TERM: 'xterm-256color',
            PAGER: 'cat',
            GIT_PAGER: 'cat',
            ...(profile.env ?? {}),
        };
        const cleanupTasks = [];
        if (profile.kind === 'ssh') {
            const host = profile.host?.trim() ?? '';
            const username = profile.username?.trim() ?? '';
            if (!host || !username) {
                throw new Error('SSH 配置不完整：缺少主机地址或用户名');
            }
            if (!this.vault)
                throw new Error('TERMINAL_VAULT_NOT_READY');
            const secrets = this.vault.getSecrets(profile.id);
            const authType = profile.authType ?? (secrets.password ? 'password' : 'privateKey');
            if (authType === 'password' && !secrets.password) {
                throw new Error(`SSH 主机「${profile.name}」使用密码认证但尚未保存密码，请在主机管理中补充密码`);
            }
            if (authType === 'privateKey' && profile.privateKeyPath && !existsSync(profile.privateKeyPath)) {
                throw new Error(`未找到私钥文件：${profile.privateKeyPath}`);
            }
            let keyPath = authType === 'privateKey' ? profile.privateKeyPath : undefined;
            if (authType === 'privateKey' && !keyPath && secrets.privateKeyContent) {
                const mat = await this.vault.materializePrivateKey(secrets.privateKeyContent);
                keyPath = mat.path;
                cleanupTasks.push(() => mat.cleanup());
            }
            const askpass = await this.vault.issueAskpassEnv({
                password: authType === 'password' ? secrets.password : undefined,
                passphrase: authType === 'privateKey' ? secrets.passphrase : undefined,
            });
            cleanupTasks.push(() => askpass.revoke());
            Object.assign(extraEnv, askpass.env);
            const authArgs = authType === 'password'
                ? [
                    '-o', 'PreferredAuthentications=keyboard-interactive,password',
                    '-o', 'PubkeyAuthentication=no',
                    '-o', 'NumberOfPasswordPrompts=1',
                ]
                : authType === 'privateKey'
                    ? [
                        ...(secrets.passphrase ? ['-o', 'NumberOfPasswordPrompts=1'] : ['-o', 'BatchMode=yes']),
                        '-o', 'PasswordAuthentication=no',
                        '-o', 'KbdInteractiveAuthentication=no',
                        ...(keyPath ? ['-i', keyPath, '-o', 'IdentitiesOnly=yes'] : []),
                    ]
                    : [
                        '-o', 'BatchMode=yes',
                        '-o', 'PasswordAuthentication=no',
                        '-o', 'KbdInteractiveAuthentication=no',
                    ];
            command = resolveSshExecutable();
            const remoteInit = profile.defaultCwd
                ? `cd ${JSON.stringify(profile.defaultCwd)} && exec \${SHELL:-/bin/sh} -i`
                : undefined;
            args = [
                '-tt',
                '-o', 'ServerAliveInterval=30',
                '-o', 'ServerAliveCountMax=3',
                '-o', 'ConnectTimeout=10',
                '-o', `StrictHostKeyChecking=${profile.strictHostKeyChecking ?? 'accept-new'}`,
                ...authArgs,
                ...(profile.jumpHost ? ['-J', profile.jumpHost] : []),
                '-p', String(profile.port ?? 22),
                '-l', username,
                '--',
                host,
                ...(remoteInit ? [remoteInit] : []),
            ];
            spawnCwd = process.cwd();
        }
        else if (profile.kind === 'wsl') {
            command = profile.executable || 'wsl.exe';
            const wslArgs = [...(profile.wslDistro ? ['-d', profile.wslDistro] : [])];
            if (profile.defaultCwd)
                wslArgs.push('--cd', profile.defaultCwd);
            wslArgs.push('--exec', 'bash', '-i');
            args = wslArgs;
        }
        else {
            command = profile.executable || resolveLocalExecutable(profile.shellDialect);
            args = profile.args ?? (profile.shellDialect === 'cmd'
                ? []
                : profile.shellDialect === 'pwsh' || profile.shellDialect === 'powershell'
                    ? ['-NoLogo', '-NoProfile', '-NoExit']
                    : ['-i']);
        }
        const subprocess = this.ctx.get('subprocess');
        if (subprocess && typeof subprocess.spawnTerminal === 'function') {
            let ptyHandle;
            const allocController = new AbortController();
            const allocTimer = setTimeout(() => allocController.abort(), 15_000);
            allocTimer.unref?.();
            try {
                ptyHandle = await subprocess.spawnTerminal({
                    argv: [command, ...args],
                    cwd: spawnCwd,
                    cols: session.cols,
                    rows: session.rows,
                    terminalType: 'xterm-256color',
                    env: { ...process.env, ...extraEnv },
                    graceMs: 3000,
                    signal: allocController.signal,
                });
                clearTimeout(allocTimer);
                if (!ptyHandle
                    || !ptyHandle.output
                    || typeof ptyHandle.write !== 'function'
                    || typeof ptyHandle.terminate !== 'function'
                    || !ptyHandle.done) {
                    throw new Error('UNSUPPORTED_SUBPROCESS_TERMINAL_HANDLE');
                }
                const handleOutput = ptyHandle.output;
                const handleDone = ptyHandle.done;
                const handleWrite = ptyHandle.write.bind(ptyHandle);
                const handleResize = ptyHandle.resize?.bind(ptyHandle);
                const handleTerminate = ptyHandle.terminate.bind(ptyHandle);
                const outputDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
                const prevCleanup = session.cleanup;
                session.cleanup = async () => {
                    await prevCleanup?.();
                    for (const fn of cleanupTasks)
                        await fn();
                };
                session.transport = {
                    write: data => {
                        void Promise.resolve(handleWrite(data)).catch(() => undefined);
                    },
                    resize: (cols, rows) => {
                        void Promise.resolve(handleResize?.(cols, rows)).catch(() => undefined);
                    },
                    interrupt: async () => {
                        await handleWrite('\x03');
                    },
                    close: async () => {
                        await handleTerminate();
                    },
                };
                handleOutput.on('data', (chunk) => {
                    const text = typeof chunk === 'string'
                        ? chunk
                        : outputDecoder.decode(chunk, { stream: true });
                    if (!text)
                        return;
                    session.lastOutputAt = Date.now();
                    session.updatedAt = session.lastOutputAt;
                    this.appendRawOutput(session, text, false);
                    session.buffer.append(text);
                });
                handleOutput.once('end', () => {
                    const tail = outputDecoder.decode();
                    if (!tail)
                        return;
                    session.lastOutputAt = Date.now();
                    session.updatedAt = session.lastOutputAt;
                    this.appendRawOutput(session, tail, false);
                    session.buffer.append(tail);
                });
                void handleDone.then(outcome => {
                    this.handleTransportExit(session, profile, outcome?.exitCode ?? null);
                }, err => {
                    session.state = 'error';
                    session.error = err instanceof Error ? err.message : String(err);
                    this.handleTransportExit(session, profile, session.lastExitCode);
                });
                session.isPty = true;
                session.state = 'running';
                session.updatedAt = Date.now();
                return;
            }
            catch {
                clearTimeout(allocTimer);
                session.isPty = false;
                session.transport = undefined;
                await Promise.resolve(ptyHandle?.terminate?.()).catch(() => undefined);
                // Fallback cleanly to Node child_process pipes if ConPTY is unavailable
            }
        }
        const child = spawn(command, args, {
            cwd: spawnCwd,
            env: { ...process.env, ...extraEnv },
            stdio: ['pipe', 'pipe', 'pipe'],
            windowsHide: true,
        });
        session.isPty = false;
        session.state = 'running';
        session.updatedAt = Date.now();
        const stdoutDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        const stderrDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        child.stdout?.on('data', (chunk) => {
            const text = stdoutDecoder.decode(chunk, { stream: true });
            if (!text)
                return;
            session.lastOutputAt = Date.now();
            session.updatedAt = session.lastOutputAt;
            this.appendRawOutput(session, text, true);
            session.buffer.append(text);
        });
        child.stdout?.once('end', () => {
            const tail = stdoutDecoder.decode();
            if (!tail)
                return;
            session.lastOutputAt = Date.now();
            session.updatedAt = session.lastOutputAt;
            this.appendRawOutput(session, tail, true);
            session.buffer.append(tail);
        });
        child.stderr?.on('data', (chunk) => {
            const text = stderrDecoder.decode(chunk, { stream: true });
            if (!text)
                return;
            session.lastOutputAt = Date.now();
            session.updatedAt = session.lastOutputAt;
            this.appendRawOutput(session, text, true);
            session.buffer.append(text);
        });
        child.stderr?.once('end', () => {
            const tail = stderrDecoder.decode();
            if (!tail)
                return;
            session.lastOutputAt = Date.now();
            session.updatedAt = session.lastOutputAt;
            this.appendRawOutput(session, tail, true);
            session.buffer.append(tail);
        });
        child.once('error', err => {
            session.state = 'error';
            session.error = err.message;
            this.handleTransportExit(session, profile, null);
        });
        child.once('exit', code => {
            this.handleTransportExit(session, profile, code);
        });
        const prevPipeCleanup = session.cleanup;
        session.cleanup = async () => {
            await prevPipeCleanup?.();
            for (const fn of cleanupTasks)
                await fn();
        };
        session.transport = {
            write: data => {
                if (child.stdin?.writable)
                    child.stdin.write(data);
            },
            interrupt: async () => {
                if (child.stdin?.writable)
                    child.stdin.write('\x03');
                if (process.platform === 'win32') {
                    if (child.pid)
                        await killChildSubprocessesWindows(child.pid);
                }
                else {
                    try {
                        child.kill('SIGINT');
                    }
                    catch {
                        // ignore
                    }
                }
            },
            close: async () => {
                const closed = child.exitCode === null
                    ? new Promise(resolve => {
                        let done = false;
                        const finish = () => {
                            if (done)
                                return;
                            done = true;
                            resolve();
                        };
                        child.once('close', finish);
                        setTimeout(finish, 1500).unref?.();
                    })
                    : Promise.resolve();
                try {
                    child.stdin?.destroy();
                    child.stdout?.destroy();
                    child.stderr?.destroy();
                }
                catch {
                    // ignore
                }
                await Promise.all([killProcessTree(child), closed]);
                if (process.platform === 'win32') {
                    await new Promise(resolve => setTimeout(resolve, 30));
                }
            },
        };
    }
    async spawnElevatedPipeTransport(session, profile, initialCwd) {
        const id = randomUUID().slice(0, 10);
        const pipePath = `\\\\.\\pipe\\sessivra-admin-${id}`;
        const authToken = randomUUID();
        const launchDir = await mkdtemp(join(tmpdir(), 'sessivra-uac-'));
        const launcherPath = join(launchDir, 'launch-admin.ps1');
        const pwshExe = profile.executable || resolveWindowsPwsh().executable;
        const cwd = existsSync(initialCwd) ? initialCwd : homedir();
        let workerSocket;
        let authenticated = false;
        const pipeServer = createServer(socket => {
            if (workerSocket) {
                socket.destroy();
                return;
            }
            workerSocket = socket;
            socket.setEncoding('utf8');
            let rem = '';
            socket.on('data', chunk => {
                rem += chunk;
                let idx = rem.indexOf('\n');
                while (idx !== -1) {
                    const raw = rem.slice(0, idx).trim();
                    rem = rem.slice(idx + 1);
                    if (raw) {
                        try {
                            const frame = JSON.parse(raw);
                            if (!authenticated) {
                                if (frame.type === 'auth' && frame.token === authToken) {
                                    authenticated = true;
                                }
                                else {
                                    socket.destroy();
                                }
                            }
                            else if (frame.type === 'data' && typeof frame.text === 'string') {
                                session.lastOutputAt = Date.now();
                                session.updatedAt = session.lastOutputAt;
                                this.appendRawOutput(session, frame.text, true);
                                session.buffer.append(frame.text);
                            }
                            else if (frame.type === 'exit') {
                                this.handleTransportExit(session, profile, frame.code ?? null);
                            }
                        }
                        catch {
                            // ignore
                        }
                    }
                    idx = rem.indexOf('\n');
                }
            });
        });
        await new Promise((resolve, reject) => {
            pipeServer.once('error', reject);
            pipeServer.listen(pipePath, () => resolve());
        });
        const scriptBody = [
            `$env:SESSIVRA_ADMIN_PIPE = ${JSON.stringify(pipePath)}`,
            `$env:SESSIVRA_ADMIN_TOKEN = ${JSON.stringify(authToken)}`,
            `$env:SESSIVRA_ADMIN_SHELL = ${JSON.stringify(pwshExe)}`,
            `$env:SESSIVRA_ADMIN_CWD = ${JSON.stringify(cwd)}`,
            `& ${JSON.stringify(process.execPath)} ${JSON.stringify(ADMIN_WORKER_PATH)}`,
        ].join('\r\n');
        await writeFile(launcherPath, scriptBody, 'utf8');
        const psLaunch = `Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -ArgumentList @('-NoLogo','-NoProfile','-ExecutionPolicy','Bypass','-File',${JSON.stringify(launcherPath)})`;
        await execFileAsync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', psLaunch], {
            windowsHide: true,
            timeout: 30_000,
        });
        await new Promise((resolve, reject) => {
            const deadline = setTimeout(() => reject(new Error('ADMIN_TERMINAL_HANDSHAKE_TIMEOUT')), 20_000);
            const check = setInterval(() => {
                if (authenticated) {
                    clearTimeout(deadline);
                    clearInterval(check);
                    resolve();
                }
            }, 40);
        });
        session.state = 'running';
        session.updatedAt = Date.now();
        const prevAdminCleanup = session.cleanup;
        session.cleanup = async () => {
            await prevAdminCleanup?.();
            await rm(launchDir, { recursive: true, force: true }).catch(() => undefined);
        };
        session.transport = {
            write: data => {
                if (workerSocket && !workerSocket.destroyed) {
                    workerSocket.write(`${JSON.stringify({ type: 'input', data })}\n`);
                }
            },
            interrupt: async () => {
                if (workerSocket && !workerSocket.destroyed) {
                    workerSocket.write(`${JSON.stringify({ type: 'interrupt' })}\n`);
                }
            },
            close: async () => {
                if (workerSocket && !workerSocket.destroyed) {
                    workerSocket.write(`${JSON.stringify({ type: 'close' })}\n`);
                    workerSocket.destroy();
                }
                await new Promise(resolve => pipeServer.close(() => resolve()));
            },
        };
    }
    pushRawChunk(session, data, fromPipe = false) {
        let normalized = data;
        if (fromPipe && !session.isPty) {
            normalized = normalized.replace(/(?<!\r)\n/g, '\r\n');
        }
        if (!normalized)
            return;
        const bytes = Buffer.byteLength(normalized, 'utf8');
        const seq = ++session.rawSeq;
        session.rawChunks.push({ seq, data: normalized, bytes });
        session.rawBytes += bytes;
        while (session.rawBytes > RAW_BUFFER_MAX_BYTES && session.rawChunks.length > 1) {
            const removed = session.rawChunks.shift();
            session.rawBytes -= removed.bytes;
        }
        session.rawBaseSeq = session.rawChunks[0]?.seq ?? session.rawSeq + 1;
    }
    stripLegacySentinelNoise(text) {
        return text
            .replace(/(?:@echo\.\s*&\s*)?@echo\s+__SV_(?:BEGIN|END)\^?_[A-Za-z0-9_-]+__[^\r\n]*(?:\r?\n)?/g, '')
            .replace(/Write-Output\s+""\s*;\s*Write-Output\s+\("__SV_[^\r\n]*(?:\r?\n)?/g, '')
            .replace(/\$__sv_ec\s*=\s*if\b[^\r\n]*(?:\r?\n)?/g, '')
            .replace(/(?:\{\s*)?printf\s+'\\n__SV_[^\r\n]*(?:\r?\n)?/g, '')
            .replace(/(?:\};\s*)?__sv_ec=\$\?(?:;\s*printf\s+'\\n__SV_[^\r\n]*)?(?:\r?\n)?/g, '')
            .replace(/\r?\n?__SV_(?:BEGIN|END)_[A-Za-z0-9_-]+__(?::[^\r\n]*)?(?:\r?\n)?/g, '');
    }
    splitTrailingEndSentinelPrefix(text, commandId) {
        const marker = `__SV_END_${commandId}__:`;
        const fullIdx = text.lastIndexOf(marker);
        if (fullIdx !== -1 && text.indexOf('\n', fullIdx) === -1 && text.indexOf('\r', fullIdx) === -1) {
            let cut = fullIdx;
            if (cut > 0 && text[cut - 1] === '\n') {
                cut--;
                if (cut > 0 && text[cut - 1] === '\r')
                    cut--;
            }
            return { emit: text.slice(0, cut), carry: text.slice(cut) };
        }
        for (let len = marker.length - 1; len >= 1; len--) {
            const prefix = marker.slice(0, len);
            if (!text.endsWith(prefix))
                continue;
            let cut = text.length - len;
            if (len === 1 && cut > 0 && text[cut - 1] !== '\n' && text[cut - 1] !== '\r') {
                continue;
            }
            if (cut > 0 && text[cut - 1] === '\n') {
                cut--;
                if (cut > 0 && text[cut - 1] === '\r')
                    cut--;
            }
            return { emit: text.slice(0, cut), carry: text.slice(cut) };
        }
        return { emit: text, carry: '' };
    }
    flushActiveRawCarry(session) {
        const active = session.activeCommand;
        if (!active)
            return;
        if (active.rawCarry) {
            const cleaned = this.stripLegacySentinelNoise(active.rawCarry);
            active.rawCarry = '';
            this.pushRawChunk(session, cleaned, false);
        }
        active.rawPhase = 'done';
    }
    appendRawOutput(session, chunk, fromPipe = false) {
        this.extractOscCwd(session, chunk);
        const cleaned = chunk.replace(HOST_ANSWERED_QUERY_RE, '');
        if (!cleaned)
            return;
        const active = session.activeCommand;
        if (!active || active.rawPhase === 'done') {
            this.pushRawChunk(session, cleaned, fromPipe);
            return;
        }
        const csiInline = '(?:\\x1b\\[[0-9;?]*[mKhl])*';
        const lineTerm = '(?:\\r?\\n|\\x1b\\[\\d+(?:;\\d+)?[Hf])';
        let streamInput = '';
        if (active.rawPhase === 'await-begin') {
            active.rawCarry += cleaned;
            const beginRe = new RegExp(`(?:\\r?\\n)?__SV_BEGIN_${active.commandId}__${csiInline}${lineTerm}`);
            const beginMatch = beginRe.exec(active.rawCarry);
            if (!beginMatch) {
                if (active.rawCarry.length > 16_384) {
                    const fallback = this.stripLegacySentinelNoise(active.rawCarry);
                    active.rawCarry = '';
                    active.rawPhase = 'streaming';
                    this.pushRawChunk(session, fallback, fromPipe);
                }
                return;
            }
            streamInput = active.rawCarry.slice(beginMatch.index + beginMatch[0].length);
            active.rawCarry = '';
            active.rawPhase = 'streaming';
            if (!streamInput)
                return;
        }
        else {
            streamInput = cleaned;
        }
        const combined = active.rawCarry + streamInput;
        active.rawCarry = '';
        const endRe = new RegExp(`(?:\\r?\\n)?__SV_END_${active.commandId}__:-?\\d+:[^\\r\\n\\x1b]*${csiInline}(?:\\r?\\n|(?=\\x1b\\[\\d+(?:;\\d+)?[Hf]))`);
        const endMatch = endRe.exec(combined);
        if (endMatch) {
            active.rawPhase = 'done';
            const before = combined.slice(0, endMatch.index);
            const after = combined.slice(endMatch.index + endMatch[0].length);
            const stripped = this.stripLegacySentinelNoise(before + after);
            this.pushRawChunk(session, stripped, fromPipe);
            return;
        }
        const { emit, carry } = this.splitTrailingEndSentinelPrefix(combined, active.commandId);
        active.rawCarry = carry;
        if (emit) {
            this.pushRawChunk(session, this.stripLegacySentinelNoise(emit), fromPipe);
        }
    }
    readRawOutput(termSessionId, afterSeq) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        const summary = this.summarizeSession(session);
        if (!afterSeq) {
            const chunks = session.rawChunks.map(c => ({ seq: c.seq, data: c.data }));
            return {
                session: summary,
                fromSeq: 0,
                seq: session.rawSeq,
                reset: false,
                data: chunks.map(c => c.data).join(''),
                chunks,
            };
        }
        if (afterSeq >= session.rawSeq) {
            return {
                session: summary,
                fromSeq: afterSeq,
                seq: session.rawSeq,
                reset: false,
                data: '',
                chunks: [],
            };
        }
        if (afterSeq < session.rawBaseSeq - 1) {
            const chunks = session.rawChunks.map(c => ({ seq: c.seq, data: c.data }));
            return {
                session: summary,
                fromSeq: session.rawBaseSeq - 1,
                seq: session.rawSeq,
                reset: true,
                data: chunks.map(c => c.data).join(''),
                chunks,
            };
        }
        const chunks = session.rawChunks.filter(c => c.seq > afterSeq).map(c => ({ seq: c.seq, data: c.data }));
        return {
            session: summary,
            fromSeq: afterSeq,
            seq: session.rawSeq,
            reset: false,
            data: chunks.map(c => c.data).join(''),
            chunks,
        };
    }
    readScreen(termSessionId, afterRevision, maxLines = 400) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        if (afterRevision !== undefined && session.buffer.revision === afterRevision) {
            return {
                session: this.summarizeSession(session),
                revision: session.buffer.revision,
                totalLines: session.buffer.totalLines,
                fromLine: session.buffer.totalLines + 1,
                lines: [],
                cursor: session.buffer.getCursor(),
            };
        }
        const page = session.buffer.readLatest(maxLines);
        return {
            session: this.summarizeSession(session),
            revision: session.buffer.revision,
            totalLines: session.buffer.totalLines,
            fromLine: page.fromLine,
            lines: page.lines,
            cursor: session.buffer.getCursor(),
        };
    }
    readRange(termSessionId, fromLine, limit = 200) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        return session.buffer.readRange(fromLine, limit);
    }
    async drainOutput(session, prevRev, maxWaitMs = 40) {
        if (session.buffer.revision > prevRev) {
            await new Promise(resolve => {
                const timer = setTimeout(resolve, 8);
                timer.unref?.();
            });
            return;
        }
        await new Promise(resolve => {
            let settled = false;
            let coalesceTimer;
            const done = () => {
                if (settled)
                    return;
                settled = true;
                clearTimeout(deadline);
                if (coalesceTimer)
                    clearTimeout(coalesceTimer);
                unsub();
                session.exitWaiters.delete(done);
                resolve();
            };
            const unsub = session.buffer.onChange(() => {
                if (session.buffer.revision > prevRev) {
                    if (coalesceTimer)
                        clearTimeout(coalesceTimer);
                    coalesceTimer = setTimeout(done, 8);
                    coalesceTimer.unref?.();
                }
            });
            const deadline = setTimeout(done, maxWaitMs);
            deadline.unref?.();
            session.exitWaiters.add(done);
        });
    }
    writeUserInput(termSessionId, data) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        if (session.state !== 'running' || !session.transport) {
            throw new Error(session.error || `TERMINAL_SESSION_NOT_RUNNING: 终端已断开（状态 ${session.state}）`);
        }
        if (session.controlMode === 'agent-busy' && !session.waitingInput) {
            throw new Error('TERMINAL_AGENT_BUSY_USE_INTERRUPT');
        }
        session.transport.write(data);
        if (session.waitingInput && /[\r\n]/.test(data)) {
            session.waitingInput = false;
            session.waitingInputPrompt = undefined;
        }
        session.updatedAt = Date.now();
    }
    async writeUserInputAndRead(termSessionId, data, afterSeq) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        const prevRev = session.buffer.revision;
        this.writeUserInput(termSessionId, data);
        const waitMs = /[\r\n]/.test(data) ? 60 : 35;
        await this.drainOutput(session, prevRev, waitMs);
        return {
            screen: this.readScreen(termSessionId, undefined, 450),
            raw: this.readRawOutput(termSessionId, afterSeq),
        };
    }
    runUserCommand(termSessionId, command) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        const nl = session.isPty ? '\r' : newlineForDialect(session.shellDialect);
        this.writeUserInput(termSessionId, `${command}${nl}`);
    }
    async runUserCommandAndRead(termSessionId, command, afterSeq) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        const prevRev = session.buffer.revision;
        this.runUserCommand(termSessionId, command);
        await this.drainOutput(session, prevRev, 80);
        return {
            screen: this.readScreen(termSessionId, undefined, 450),
            raw: this.readRawOutput(termSessionId, afterSeq),
        };
    }
    setControlMode(termSessionId, mode) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        if (session.controlMode === 'agent-busy') {
            throw new Error('TERMINAL_AGENT_BUSY_USE_INTERRUPT');
        }
        session.controlMode = mode;
        session.updatedAt = Date.now();
        return this.summarizeSession(session);
    }
    async interruptSession(termSessionId) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        if (session.transport) {
            await session.transport.interrupt();
        }
        this.clearPromptWatch(session);
        this.flushActiveRawCarry(session);
        if (session.activeCommand && !session.activeCommand.settled) {
            session.activeCommand.settled = true;
            session.activeCommand.exitCode = 130;
            for (const notify of session.activeCommand.waiters)
                notify();
        }
        session.controlMode = 'user-locked';
        session.updatedAt = Date.now();
        return this.summarizeSession(session);
    }
    resizeSession(termSessionId, cols, rows) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        const clampedCols = Math.max(20, Math.min(500, Math.floor(cols)));
        const clampedRows = Math.max(4, Math.min(200, Math.floor(rows)));
        if (session.cols === clampedCols && session.rows === clampedRows)
            return;
        session.cols = clampedCols;
        session.rows = clampedRows;
        session.updatedAt = Date.now();
        session.buffer.resize(clampedCols, clampedRows);
        session.transport?.resize?.(clampedCols, clampedRows);
    }
    async closeSession(termSessionId) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            return false;
        this.sessions.delete(termSessionId);
        this.ops.clearSession(termSessionId);
        this.clearPromptWatch(session);
        for (const [approvalId, record] of this.pendingApprovals) {
            if (record.info.termSessionId === termSessionId) {
                this.pendingApprovals.delete(approvalId);
                record.resolve({ approved: false });
            }
        }
        if (session.activeCommand && !session.activeCommand.settled) {
            session.activeCommand.settled = true;
            session.activeCommand.exitCode = null;
            for (const notify of session.activeCommand.waiters)
                notify();
        }
        await session.transport?.close().catch(() => undefined);
        await session.cleanup?.().catch(() => undefined);
        return true;
    }
    async decideApproval(input) {
        const pending = this.pendingApprovals.get(input.approvalId);
        if (!pending)
            return { resolved: false };
        this.pendingApprovals.delete(input.approvalId);
        let updatedProfile;
        if (input.decision === 'allow-and-whitelist') {
            const ruleSpec = input.allowRule ?? deriveSuggestedAllowRule(pending.info.command);
            const note = input.allowRule?.note;
            updatedProfile = await this.addAllowRule(pending.info.profileId, ruleSpec.pattern, ruleSpec.match, note ?? '审批时加入白名单');
        }
        pending.resolve({ approved: input.decision !== 'reject' });
        return { resolved: true, ...(updatedProfile ? { profile: updatedProfile } : {}) };
    }
    async requestApproval(session, command, reason, suggestedPattern, signal) {
        const approvalId = `term-appr-${randomUUID().slice(0, 8)}`;
        return new Promise(resolve => {
            const onAbort = () => {
                if (this.pendingApprovals.delete(approvalId)) {
                    resolve(false);
                }
            };
            signal.addEventListener('abort', onAbort, { once: true });
            this.pendingApprovals.set(approvalId, {
                info: {
                    id: approvalId,
                    termSessionId: session.termSessionId,
                    profileId: session.profileId,
                    profileName: session.profileName,
                    command,
                    reason,
                    suggestedPattern,
                    createdAt: Date.now(),
                },
                resolve: ({ approved }) => {
                    signal.removeEventListener('abort', onAbort);
                    resolve(approved);
                },
            });
        });
    }
    async execCommand(termSessionId, command, waitMs = 30_000, signal = new AbortController().signal) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        if (session.state !== 'running' || !session.transport) {
            const profile = this.getProfile(session.profileId);
            const detail = session.error || (profile ? this.formatSessionExitError(session, profile, session.lastExitCode) : 'TERMINAL_SESSION_NOT_RUNNING');
            throw new Error(detail);
        }
        if (session.controlMode === 'user-locked') {
            throw new Error('USER_LOCKED_TERMINAL: 用户当前将该终端设为独占，请提示用户点击「交还共享」或打开新终端。');
        }
        if (session.controlMode === 'agent-busy' && session.activeCommand && !session.activeCommand.settled) {
            throw new Error(`TERMINAL_COMMAND_IN_PROGRESS:${session.activeCommand.commandId}`);
        }
        const profile = this.getProfile(session.profileId);
        const policy = profile?.securityPolicy ?? { level: 'guard-destructive', allowlist: [] };
        const evalResult = evaluateTerminalCommand(command, policy);
        if (evalResult.decision === 'ask') {
            const approved = await this.requestApproval(session, command, evalResult.reason ?? '安全策略要求人工确认', evalResult.suggestedAllowPattern, signal);
            if (!approved) {
                return {
                    termSessionId,
                    commandId: '',
                    status: 'rejected',
                    exitCode: null,
                    cwd: session.cwd,
                    durationMs: 0,
                    output: '操作已被用户拒绝或取消。',
                    truncated: false,
                };
            }
        }
        const commandId = `cmd_${randomUUID().replace(/-/g, '').slice(0, 8)}`;
        const startLine = session.buffer.totalLines;
        const active = {
            commandId,
            commandText: command,
            startLine,
            startedAt: Date.now(),
            startedSentinelSeen: false,
            rawPhase: 'await-begin',
            rawCarry: '',
            settled: false,
            waiters: new Set(),
        };
        this.clearPromptWatch(session);
        session.activeCommand = active;
        session.controlMode = 'agent-busy';
        session.updatedAt = Date.now();
        const wrapped = wrapCommandWithSentinels(commandId, command, session.shellDialect, session.isPty);
        this.pushRawChunk(session, `${command.replace(/\r?\n/g, '\r\n')}\r\n`, false);
        session.transport.write(wrapped);
        return this.waitForCommandState(session, active, waitMs, signal);
    }
    async waitCommand(termSessionId, commandId, waitMs = 30_000, signal = new AbortController().signal) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        const active = session.activeCommand;
        if (!active || (commandId && active.commandId !== commandId)) {
            if (session.error)
                throw new Error(session.error);
            throw new Error('TERMINAL_COMMAND_NOT_FOUND');
        }
        return this.waitForCommandState(session, active, waitMs, signal);
    }
    async waitForCommandState(session, active, waitMs, signal) {
        const boundedWait = Math.max(100, Math.min(120_000, waitMs));
        if (!active.settled && !signal.aborted) {
            await new Promise(resolve => {
                let done = false;
                let silenceTimer;
                const finish = () => {
                    if (done)
                        return;
                    done = true;
                    clearTimeout(waitTimer);
                    if (silenceTimer)
                        clearTimeout(silenceTimer);
                    active.waiters.delete(finish);
                    unsubBuffer();
                    signal.removeEventListener('abort', finish);
                    resolve();
                };
                const checkWaitingInput = () => {
                    if (done || active.settled)
                        return;
                    if (active.lastPromptRevision === session.buffer.revision)
                        return;
                    if (this.evaluatePromptState(session)) {
                        finish();
                    }
                };
                const scheduleSilenceCheck = () => {
                    if (silenceTimer)
                        clearTimeout(silenceTimer);
                    silenceTimer = setTimeout(checkWaitingInput, 620);
                    silenceTimer.unref?.();
                };
                const unsubBuffer = session.buffer.onChange(() => {
                    scheduleSilenceCheck();
                });
                active.waiters.add(finish);
                signal.addEventListener('abort', finish, { once: true });
                const waitTimer = setTimeout(finish, boundedWait);
                waitTimer.unref?.();
                scheduleSilenceCheck();
            });
        }
        const durationMs = Date.now() - active.startedAt;
        if (active.settled) {
            const exitCode = active.exitCode ?? 0;
            const summary = session.buffer.summarizeForModel(active.startLine, exitCode);
            this.clearPromptWatch(session);
            if (session.controlMode === 'agent-busy') {
                session.controlMode = 'shared';
            }
            if (active.exitError) {
                return {
                    termSessionId: session.termSessionId,
                    commandId: active.commandId,
                    status: 'error',
                    exitCode: active.exitCode ?? null,
                    cwd: session.cwd,
                    durationMs,
                    output: summary.text || active.exitError,
                    truncated: summary.truncated,
                    error: active.exitError,
                    guidance: '终端连接或进程已中断，请检查 error 字段并向用户报告具体原因。',
                };
            }
            return {
                termSessionId: session.termSessionId,
                commandId: active.commandId,
                status: 'completed',
                exitCode,
                cwd: session.cwd,
                durationMs,
                output: summary.text,
                truncated: summary.truncated,
            };
        }
        const promptLine = this.latestPromptCandidate(session);
        const isPrompt = Boolean(promptLine);
        if (isPrompt && promptLine) {
            session.waitingInput = true;
            session.waitingInputPrompt = promptLine;
            active.lastPromptRevision = session.buffer.revision;
            session.updatedAt = Date.now();
        }
        const tail = session.buffer.readTextRange(active.startLine, 4096);
        return {
            termSessionId: session.termSessionId,
            commandId: active.commandId,
            status: isPrompt ? 'waiting-input' : 'running',
            exitCode: null,
            cwd: session.cwd,
            durationMs,
            output: tail.text,
            truncated: tail.truncated,
            ...(promptLine ? { waitingInputPrompt: promptLine } : {}),
            guidance: isPrompt
                ? '命令正在等待密码或交互确认，已解锁右侧终端输入并自动展示提示条。请提示用户在右侧终端直接输入密码/确认内容并按回车（严禁让用户在聊天中发送明文密码），然后调用 sessivra_term_wait 等待命令继续完成。'
                : '命令仍在执行中，请调用 sessivra_term_wait 继续等待完成，切勿误判为报错或重复发送命令。',
        };
    }
    getOpsTarget(termSessionId) {
        const session = this.sessions.get(termSessionId);
        if (!session)
            throw new Error(`TERMINAL_SESSION_NOT_FOUND:${termSessionId}`);
        if (session.state !== 'running') {
            throw new Error(session.error || 'TERMINAL_SESSION_NOT_RUNNING');
        }
        const profile = this.getProfile(session.profileId);
        if (!profile)
            throw new Error(`TERMINAL_PROFILE_NOT_FOUND:${session.profileId}`);
        return {
            termSessionId,
            profile,
            cwd: session.cwd,
            vault: this.vault,
            sshExecutable: resolveSshExecutable(),
            formatSshError: formatSshProbeError,
        };
    }
    async sampleMetrics(termSessionId) {
        return this.ops.sampleMetrics(this.getOpsTarget(termSessionId));
    }
    async listFiles(termSessionId, path) {
        const res = await this.ops.listFiles(this.getOpsTarget(termSessionId), path);
        const session = this.sessions.get(termSessionId);
        if (session && (!path || path.trim() === '~') && res.cwd) {
            session.remoteHome = res.cwd;
            if (session.cwd === '~') {
                session.cwd = res.cwd;
                session.updatedAt = Date.now();
            }
        }
        return res;
    }
    async readFile(termSessionId, path, maxBytes) {
        return this.ops.readFile(this.getOpsTarget(termSessionId), path, maxBytes);
    }
    async writeFile(termSessionId, path, content) {
        return this.ops.writeFile(this.getOpsTarget(termSessionId), path, content);
    }
    async uploadFile(termSessionId, dirPath, fileName, dataBase64) {
        return this.ops.uploadFile(this.getOpsTarget(termSessionId), dirPath, fileName, dataBase64);
    }
    async downloadFile(termSessionId, path, maxBytes) {
        return this.ops.downloadFile(this.getOpsTarget(termSessionId), path, maxBytes);
    }
    async mkdirPath(termSessionId, dirPath, name) {
        return this.ops.mkdirPath(this.getOpsTarget(termSessionId), dirPath, name);
    }
    async deletePath(termSessionId, path) {
        return this.ops.deletePath(this.getOpsTarget(termSessionId), path);
    }
    async close() {
        this.closed = true;
        for (const [id, record] of this.pendingApprovals) {
            this.pendingApprovals.delete(id);
            record.resolve({ approved: false });
        }
        const ids = [...this.sessions.keys()];
        await Promise.all(ids.map(id => this.closeSession(id)));
        await this.ops.disposeAll().catch(() => undefined);
        await this.vault?.close().catch(() => undefined);
        await this.profilesDomain?.close().catch(() => undefined);
        this.vault = undefined;
        this.profilesDomain = undefined;
    }
}
