import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { cpus, freemem, homedir, totalmem } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
const MAX_LIST_ENTRIES = 500;
const DEFAULT_READ_MAX_BYTES = 256 * 1024;
const DEFAULT_DOWNLOAD_MAX_BYTES = 16 * 1024 * 1024;
const SLEEP = (ms) => new Promise(r => setTimeout(r, ms));
export function runBinaryProbe(command, args, options) {
    return new Promise((resolvePromise, reject) => {
        let settled = false;
        let timedOut = false;
        let exitGraceTimer;
        let killGraceTimer;
        const outChunks = [];
        const errChunks = [];
        let outBytes = 0;
        let errBytes = 0;
        let outOverflow = false;
        const maxOut = options.maxStdoutBytes ?? 2 * 1024 * 1024;
        const maxErr = 64 * 1024;
        const child = spawn(command, args, {
            env: options.env,
            stdio: [options.stdinBuffer ? 'pipe' : 'ignore', 'pipe', 'pipe'],
            windowsHide: true,
        });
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
            const stdout = Buffer.concat(outChunks);
            const stderr = Buffer.concat(errChunks).toString('utf8').replace(/^\uFEFF/, '').trim();
            if (spawnErr) {
                reject(Object.assign(spawnErr, { stdout, stderr }));
                return;
            }
            if (timedOut) {
                reject(Object.assign(new Error('OPS_PROBE_TIMEOUT'), { killed: true, signal: 'SIGTERM', stdout, stderr }));
                return;
            }
            if (outOverflow) {
                reject(Object.assign(new Error('FILE_TOO_LARGE'), { code: 45, stdout, stderr }));
                return;
            }
            if (code === 0) {
                resolvePromise({ stdout, stderr });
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
        child.stdout?.on('data', (chunk) => {
            if (outBytes + chunk.length > maxOut) {
                outOverflow = true;
                try {
                    child.kill('SIGTERM');
                }
                catch {
                    // ignore
                }
                return;
            }
            outChunks.push(chunk);
            outBytes += chunk.length;
        });
        child.stderr?.on('data', (chunk) => {
            if (errBytes >= maxErr)
                return;
            const slice = chunk.subarray(0, maxErr - errBytes);
            errChunks.push(slice);
            errBytes += slice.length;
        });
        child.once('error', err => finish(null, null, err));
        child.once('exit', (code, signal) => {
            exitGraceTimer = setTimeout(() => finish(code, signal), 250);
            exitGraceTimer.unref?.();
        });
        child.once('close', (code, signal) => finish(code, signal));
        if (options.stdinBuffer && child.stdin) {
            child.stdin.on('error', () => undefined);
            child.stdin.end(options.stdinBuffer);
        }
        const timeoutTimer = setTimeout(() => {
            timedOut = true;
            try {
                child.kill('SIGTERM');
            }
            catch {
                // ignore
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
function readCpuTotals() {
    let idle = 0;
    let total = 0;
    for (const cpu of cpus()) {
        const t = cpu.times;
        idle += t.idle;
        total += t.user + t.nice + t.sys + t.idle + t.irq;
    }
    return { idle, total };
}
function normalizePosixPath(p) {
    const parts = [];
    for (const seg of p.split('/')) {
        if (!seg || seg === '.')
            continue;
        if (seg === '..') {
            parts.pop();
        }
        else {
            parts.push(seg);
        }
    }
    return '/' + parts.join('/');
}
function sanitizeLeafName(name) {
    const trimmed = name.trim();
    if (!trimmed || trimmed === '.' || trimmed === '..' || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
        throw new Error('INVALID_FILE_NAME');
    }
    return trimmed;
}
function isProtectedLocalPath(target) {
    const resolved = resolve(target).replace(/[\\/]+$/, '').toLowerCase();
    const home = resolve(homedir()).replace(/[\\/]+$/, '').toLowerCase();
    if (!resolved || resolved === home || /^[a-z]:$/.test(resolved) || resolved === '/')
        return true;
    if (resolved === 'c:\\windows' || resolved === 'c:\\users')
        return true;
    return false;
}
function b64(value) {
    return Buffer.from(value, 'utf8').toString('base64');
}
function posixB64DecodeExpr(varName) {
    return `"$(printf '%s' "$${varName}" | base64 -d 2>/dev/null || printf '%s' "$${varName}" | base64 -D 2>/dev/null)"`;
}
export class TerminalOpsService {
    prevLocalCpu = new Map();
    prevRemoteCpu = new Map();
    prevNet = new Map();
    clearSession(termSessionId) {
        this.prevLocalCpu.delete(termSessionId);
        this.prevRemoteCpu.delete(termSessionId);
        this.prevNet.delete(termSessionId);
    }
    async runRemoteShell(target, script, args, options = {}) {
        const profile = target.profile;
        if (profile.kind === 'wsl') {
            const wslExe = profile.executable || 'wsl.exe';
            const wslArgs = [
                ...(profile.wslDistro ? ['-d', profile.wslDistro] : []),
                '--exec',
                'sh',
                '-c',
                script,
                'sessivra-ops',
                ...args,
            ];
            return runBinaryProbe(wslExe, wslArgs, {
                timeoutMs: options.timeoutMs ?? 12_000,
                stdinBuffer: options.stdinBuffer,
                maxStdoutBytes: options.maxStdoutBytes,
            });
        }
        if (profile.kind !== 'ssh') {
            throw new Error('UNSUPPORTED_REMOTE_KIND');
        }
        if (!profile.host || !profile.username) {
            throw new Error('SSH_PROFILE_INCOMPLETE');
        }
        if (!target.vault)
            throw new Error('TERMINAL_VAULT_NOT_READY');
        const secrets = target.vault.getSecrets(profile.id);
        const authType = profile.authType ?? (secrets.password ? 'password' : 'privateKey');
        let keyCleanup;
        let askpass;
        let hasExplicitKey = false;
        try {
            let keyPath = authType === 'privateKey' ? profile.privateKeyPath : undefined;
            if (authType === 'privateKey' && !keyPath && secrets.privateKeyContent) {
                const mat = await target.vault.materializePrivateKey(secrets.privateKeyContent);
                keyPath = mat.path;
                keyCleanup = mat.cleanup;
            }
            hasExplicitKey = Boolean(keyPath);
            askpass = await target.vault.issueAskpassEnv({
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
            // Encode the inline script + positional args as base64 so any remote login shell (bash/zsh/fish/sh) works safely.
            const encodedArgs = args.map(a => `'${b64(a)}'`).join(' ');
            const remoteCmd = `sh -c 's=$(printf %s "$0" | base64 -d 2>/dev/null || printf %s "$0" | base64 -D); exec sh -c "$s" sessivra-ops "$@"' '${b64(script)}' ${encodedArgs}`.trim();
            const sshArgs = [
                '-T',
                '-o', 'ConnectTimeout=10',
                '-o', `StrictHostKeyChecking=${profile.strictHostKeyChecking ?? 'accept-new'}`,
                ...authArgs,
                ...(profile.jumpHost ? ['-J', profile.jumpHost] : []),
                '-p', String(profile.port ?? 22),
                '-l', profile.username,
                '--',
                profile.host,
                remoteCmd,
            ];
            return await runBinaryProbe(target.sshExecutable, sshArgs, {
                env: { ...process.env, ...askpass.env },
                timeoutMs: options.timeoutMs ?? 15_000,
                stdinBuffer: options.stdinBuffer,
                maxStdoutBytes: options.maxStdoutBytes,
            });
        }
        catch (err) {
            const code = err.code;
            const stderr = String(err.stderr ?? '');
            if (code === 44)
                throw new Error('PATH_NOT_FOUND');
            if (code === 45)
                throw new Error('FILE_TOO_LARGE');
            if (code === 46)
                throw new Error('CANNOT_DELETE_PROTECTED_PATH');
            if (code === 255 || /permission denied|connection |host key|could not resolve|timed out|passphrase/i.test(stderr)) {
                const msg = target.formatSshError?.(err, authType, hasExplicitKey);
                if (msg)
                    throw new Error(msg);
            }
            throw new Error(stderr || (err instanceof Error ? err.message : String(err)));
        }
        finally {
            askpass?.revoke();
            await keyCleanup?.();
        }
    }
    computeNetRate(key, rxBytes, txBytes, nowMs) {
        const prev = this.prevNet.get(key);
        this.prevNet.set(key, { atMs: nowMs, rxBytes, txBytes });
        if (!prev || nowMs <= prev.atMs || rxBytes < prev.rxBytes || txBytes < prev.txBytes) {
            return { rxBytesPerSec: 0, txBytesPerSec: 0 };
        }
        const elapsedSec = Math.max(0.2, (nowMs - prev.atMs) / 1000);
        return {
            rxBytesPerSec: Math.round((rxBytes - prev.rxBytes) / elapsedSec),
            txBytesPerSec: Math.round((txBytes - prev.txBytes) / elapsedSec),
        };
    }
    async sampleMetrics(target) {
        if (target.profile.kind === 'ssh' || target.profile.kind === 'wsl') {
            return this.samplePosixMetrics(target);
        }
        return this.sampleLocalMetrics(target);
    }
    async sampleLocalMetrics(target) {
        const now = Date.now();
        let prev = this.prevLocalCpu.get(target.termSessionId);
        if (!prev) {
            prev = readCpuTotals();
            await SLEEP(100);
        }
        const curr = readCpuTotals();
        this.prevLocalCpu.set(target.termSessionId, curr);
        const dTotal = Math.max(1, curr.total - prev.total);
        const dIdle = Math.max(0, curr.idle - prev.idle);
        const cpuPercent = Math.max(0, Math.min(100, Number((((dTotal - dIdle) / dTotal) * 100).toFixed(1))));
        const memTotalBytes = totalmem();
        const memUsedBytes = Math.max(0, memTotalBytes - freemem());
        const memPercent = memTotalBytes > 0 ? Number(((memUsedBytes / memTotalBytes) * 100).toFixed(1)) : 0;
        let diskUsedBytes;
        let diskTotalBytes;
        let diskPercent;
        const checkDir = target.cwd && existsSync(target.cwd) ? target.cwd : homedir();
        try {
            const fsStat = await statfs(checkDir);
            const bsize = Number(fsStat.bsize) || 4096;
            const total = Number(fsStat.blocks) * bsize;
            const avail = Number(fsStat.bavail) * bsize;
            if (total > 0) {
                diskTotalBytes = total;
                diskUsedBytes = Math.max(0, total - avail);
                diskPercent = Number(((diskUsedBytes / total) * 100).toFixed(1));
            }
        }
        catch {
            // ignore statfs errors
        }
        let rxBytes = 0;
        let txBytes = 0;
        let topProcesses = [];
        if (process.platform === 'win32') {
            const psScript = [
                '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;',
                '$rx=0L; $tx=0L;',
                'try { foreach($s in Get-NetAdapterStatistics -ErrorAction SilentlyContinue){ $rx += [int64]$s.ReceivedBytes; $tx += [int64]$s.SentBytes } } catch {}',
                `$totMem=${memTotalBytes};`,
                '$procs = @(Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 8 | ForEach-Object { $mp = if($totMem -gt 0){[math]::Round(($_.WorkingSet64/$totMem)*100,1)}else{0}; [pscustomobject]@{ pid=[int]$_.Id; command=$_.ProcessName; cpuPercent=[math]::Round(($_.CPU -as [double]),1); memPercent=$mp; rssBytes=[int64]$_.WorkingSet64 } });',
                '[pscustomobject]@{ rx=$rx; tx=$tx; procs=$procs } | ConvertTo-Json -Compress -Depth 3',
            ].join(' ');
            try {
                const { stdout } = await runBinaryProbe('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', psScript], {
                    timeoutMs: 6000,
                });
                const parsed = JSON.parse(stdout.toString('utf8').trim());
                rxBytes = Number(parsed.rx) || 0;
                txBytes = Number(parsed.tx) || 0;
                topProcesses = Array.isArray(parsed.procs) ? parsed.procs.slice(0, 8) : [];
            }
            catch {
                // graceful fallback
            }
        }
        else {
            try {
                const netRaw = await readFile('/proc/net/dev', 'utf8');
                for (const line of netRaw.split(/\r?\n/)) {
                    const m = /^\s*([^:]+):\s*(\d+)(?:\s+\d+){7}\s+(\d+)/.exec(line);
                    if (m && m[1] !== 'lo') {
                        rxBytes += Number(m[2]) || 0;
                        txBytes += Number(m[3]) || 0;
                    }
                }
            }
            catch {
                // ignore non-linux
            }
            try {
                const { stdout } = await runBinaryProbe('ps', ['-eo', 'pid=,pcpu=,pmem=,rss=,comm='], { timeoutMs: 4000 });
                topProcesses = stdout
                    .toString('utf8')
                    .split(/\r?\n/)
                    .map(line => line.trim())
                    .filter(Boolean)
                    .map(line => {
                    const m = /^(\d+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(.+)$/.exec(line);
                    if (!m)
                        return null;
                    return {
                        pid: Number(m[1]),
                        cpuPercent: Number(m[2]),
                        memPercent: Number(m[3]),
                        rssBytes: Number(m[4]) * 1024,
                        command: m[5],
                    };
                })
                    .filter((item) => item !== null)
                    .sort((a, b) => b.cpuPercent - a.cpuPercent)
                    .slice(0, 8);
            }
            catch {
                // ignore ps failure
            }
        }
        const { rxBytesPerSec, txBytesPerSec } = this.computeNetRate(target.termSessionId, rxBytes, txBytes, now);
        return {
            sampledAt: now,
            cpuPercent,
            memUsedBytes,
            memTotalBytes,
            memPercent,
            diskUsedBytes,
            diskTotalBytes,
            diskPercent,
            diskMount: checkDir,
            rxBytesPerSec,
            txBytesPerSec,
            topProcesses,
        };
    }
    async samplePosixMetrics(target) {
        const hasPrevCpu = this.prevRemoteCpu.has(target.termSessionId);
        const cwdB64 = b64(target.cwd && !/^[A-Za-z]:[\\/]/.test(target.cwd) ? target.cwd : '~');
        const script = [
            'set +e',
            `T_B64="${cwdB64}"`,
            `T_DIR=${posixB64DecodeExpr('T_B64')}`,
            '[ -z "$T_DIR" ] || [ "$T_DIR" = "~" ] && T_DIR="$HOME"',
            '[ ! -d "$T_DIR" ] && T_DIR="$HOME"',
            'echo "===CPU1==="',
            'head -n 1 /proc/stat 2>/dev/null',
            hasPrevCpu ? '' : 'sleep 0.12 2>/dev/null',
            hasPrevCpu ? '' : 'echo "===CPU2==="',
            hasPrevCpu ? '' : 'head -n 1 /proc/stat 2>/dev/null',
            'echo "===MEM==="',
            'grep -E "^(MemTotal|MemFree|MemAvailable|Buffers|Cached):" /proc/meminfo 2>/dev/null',
            'echo "===DISK==="',
            'df -Pk "$T_DIR" 2>/dev/null | tail -n 1',
            'echo "===NET==="',
            'cat /proc/net/dev 2>/dev/null',
            'echo "===PS==="',
            '(ps -eo pid=,pcpu=,pmem=,rss=,comm= --sort=-pcpu 2>/dev/null || ps -eo pid=,pcpu=,pmem=,rss=,comm= 2>/dev/null) | head -n 8',
        ].filter(Boolean).join('\n');
        const { stdout } = await this.runRemoteShell(target, script, [], { timeoutMs: 12_000 });
        const text = stdout.toString('utf8');
        const now = Date.now();
        const section = (name) => {
            const marker = `===` + name + `===`;
            const idx = text.indexOf(marker);
            if (idx < 0)
                return [];
            const rest = text.slice(idx + marker.length).replace(/^\r?\n/, '');
            const nextIdx = rest.indexOf('===');
            const body = nextIdx >= 0 ? rest.slice(0, nextIdx) : rest;
            return body.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        };
        const parseProcStat = (line) => {
            if (!line || !line.startsWith('cpu'))
                return undefined;
            const nums = line.replace(/^cpu\s+/, '').trim().split(/\s+/).map(Number);
            if (nums.length < 4 || nums.some(Number.isNaN))
                return undefined;
            const idle = (nums[3] ?? 0) + (nums[4] ?? 0);
            const total = nums.reduce((acc, n) => acc + n, 0);
            return { idle, total };
        };
        const cpu1 = parseProcStat(section('CPU1')[0]);
        const cpu2 = parseProcStat(section('CPU2')[0]);
        let cpuPercent = 0;
        if (cpu1 && cpu2) {
            const dt = Math.max(1, cpu2.total - cpu1.total);
            const di = Math.max(0, cpu2.idle - cpu1.idle);
            cpuPercent = Math.max(0, Math.min(100, Number((((dt - di) / dt) * 100).toFixed(1))));
            this.prevRemoteCpu.set(target.termSessionId, cpu2);
        }
        else if (cpu1) {
            const prev = this.prevRemoteCpu.get(target.termSessionId);
            this.prevRemoteCpu.set(target.termSessionId, cpu1);
            if (prev && cpu1.total > prev.total) {
                const dt = cpu1.total - prev.total;
                const di = Math.max(0, cpu1.idle - prev.idle);
                cpuPercent = Math.max(0, Math.min(100, Number((((dt - di) / dt) * 100).toFixed(1))));
            }
        }
        const memMap = new Map();
        for (const line of section('MEM')) {
            const m = /^(\w+):\s+(\d+)/.exec(line);
            if (m)
                memMap.set(m[1], Number(m[2]) * 1024);
        }
        const memTotalBytes = memMap.get('MemTotal') ?? 0;
        const memAvailBytes = memMap.get('MemAvailable')
            ?? ((memMap.get('MemFree') ?? 0) + (memMap.get('Buffers') ?? 0) + (memMap.get('Cached') ?? 0));
        const memUsedBytes = Math.max(0, memTotalBytes - memAvailBytes);
        const memPercent = memTotalBytes > 0 ? Number(((memUsedBytes / memTotalBytes) * 100).toFixed(1)) : 0;
        let diskUsedBytes;
        let diskTotalBytes;
        let diskPercent;
        let diskMount;
        const diskLine = section('DISK')[0];
        if (diskLine) {
            const parts = diskLine.split(/\s+/);
            if (parts.length >= 6) {
                const totalKb = Number(parts[1]);
                const usedKb = Number(parts[2]);
                const pct = Number(parts[4].replace('%', ''));
                if (!Number.isNaN(totalKb) && !Number.isNaN(usedKb)) {
                    diskTotalBytes = totalKb * 1024;
                    diskUsedBytes = usedKb * 1024;
                    diskPercent = !Number.isNaN(pct) ? pct : diskTotalBytes > 0 ? Number(((diskUsedBytes / diskTotalBytes) * 100).toFixed(1)) : 0;
                    diskMount = parts[5];
                }
            }
        }
        let rxBytes = 0;
        let txBytes = 0;
        for (const line of section('NET')) {
            const m = /^([^:]+):\s*(\d+)(?:\s+\d+){7}\s+(\d+)/.exec(line);
            if (m && m[1] !== 'lo') {
                rxBytes += Number(m[2]) || 0;
                txBytes += Number(m[3]) || 0;
            }
        }
        const { rxBytesPerSec, txBytesPerSec } = this.computeNetRate(target.termSessionId, rxBytes, txBytes, now);
        const topProcesses = [];
        for (const line of section('PS')) {
            const m = /^(\d+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(.+)$/.exec(line);
            if (!m)
                continue;
            topProcesses.push({
                pid: Number(m[1]),
                cpuPercent: Number(m[2]),
                memPercent: Number(m[3]),
                rssBytes: Number(m[4]) * 1024,
                command: m[5],
            });
        }
        return {
            sampledAt: now,
            cpuPercent,
            memUsedBytes,
            memTotalBytes,
            memPercent,
            diskUsedBytes,
            diskTotalBytes,
            diskPercent,
            diskMount,
            rxBytesPerSec,
            txBytesPerSec,
            topProcesses: topProcesses.slice(0, 8),
        };
    }
    async listFiles(target, rawPath) {
        if (target.profile.kind === 'ssh' || target.profile.kind === 'wsl') {
            return this.listPosixFiles(target, rawPath);
        }
        const requested = rawPath?.trim() || (target.cwd && existsSync(target.cwd) ? target.cwd : homedir());
        const resolved = resolve(requested);
        const dirents = await readdir(resolved, { withFileTypes: true });
        const entries = [];
        for (const d of dirents.slice(0, MAX_LIST_ENTRIES)) {
            const full = join(resolved, d.name);
            let kind = d.isDirectory() ? 'dir' : d.isSymbolicLink() ? 'symlink' : 'file';
            let size = 0;
            let mtimeMs = 0;
            try {
                const st = await stat(full);
                if (st.isDirectory())
                    kind = 'dir';
                size = st.isDirectory() ? 0 : st.size;
                mtimeMs = st.mtimeMs;
            }
            catch {
                // broken symlink or inaccessible
            }
            entries.push({ name: d.name, path: full, kind, size, mtimeMs });
        }
        entries.sort((a, b) => {
            if (a.kind === 'dir' && b.kind !== 'dir')
                return -1;
            if (a.kind !== 'dir' && b.kind === 'dir')
                return 1;
            return a.name.localeCompare(b.name);
        });
        const parent = dirname(resolved);
        const parentPath = parent && parent !== resolved ? parent : null;
        const sep = process.platform === 'win32' ? '\\' : '/';
        return { cwd: resolved, parentPath, sep, entries };
    }
    async listPosixFiles(target, rawPath) {
        const initial = rawPath?.trim()
            || (target.cwd && !/^[A-Za-z]:[\\/]/.test(target.cwd) ? target.cwd : '~');
        const pathB64 = b64(initial === '~' ? '' : initial);
        const script = [
            'set -e',
            `T_B64="${pathB64}"`,
            `TARGET=""`,
            `if [ -n "$T_B64" ]; then TARGET=$(printf '%s' "$T_B64" | base64 -d 2>/dev/null || printf '%s' "$T_B64" | base64 -D 2>/dev/null); fi`,
            'if [ -z "$TARGET" ] || [ "$TARGET" = "~" ]; then TARGET="$HOME"; fi',
            'if [ ! -d "$TARGET" ]; then exit 44; fi',
            'cd "$TARGET"',
            'CUR=$(pwd)',
            'if command -v python3 >/dev/null 2>&1; then',
            '  python3 -c "import os,json,stat; cwd=os.getcwd(); items=[]',
            'for n in os.listdir(cwd):',
            '  p=os.path.join(cwd,n); k=\'file\'; sz=0; mt=0; md=\'\'',
            '  try:',
            '    ls=os.lstat(p); is_lnk=stat.S_ISLNK(ls.st_mode); st=os.stat(p) if os.path.exists(p) else ls; is_dir=stat.S_ISDIR(st.st_mode)',
            '    k=\'dir\' if is_dir else (\'symlink\' if is_lnk else \'file\'); sz=0 if is_dir else st.st_size; mt=int(st.st_mtime*1000); md=oct(st.st_mode & 0o777)[2:]',
            '  except Exception: pass',
            '  items.append({\'name\':n,\'path\':p,\'kind\':k,\'size\':sz,\'mtimeMs\':mt,\'mode\':md})',
            'items.sort(key=lambda x:(0 if x[\'kind\']==\'dir\' else 1, x[\'name\'].lower()))',
            'par=os.path.dirname(cwd) if cwd!=\'/\' else None',
            'print(\'__JSON__:\'+json.dumps({\'cwd\':cwd,\'parentPath\':par,\'sep\':\'/\',\'entries\':items[:500]}))"',
            'else',
            '  echo "__CWD__:$CUR"',
            '  for f in "$CUR"/* "$CUR"/.[!.]* "$CUR"/..?*; do',
            '    [ -e "$f" ] || [ -L "$f" ] || continue',
            '    n=$(basename "$f")',
            '    k="file"; sz=0',
            '    if [ -d "$f" ]; then k="dir"; elif [ -L "$f" ]; then k="symlink"; fi',
            '    if [ "$k" != "dir" ] && [ -r "$f" ]; then sz=$(wc -c < "$f" 2>/dev/null || echo 0); fi',
            '    printf "__ENT__\\t%s\\t%s\\t%s\\n" "$k" "$sz" "$n"',
            '  done',
            'fi',
        ].join('\n');
        const { stdout } = await this.runRemoteShell(target, script, [], { timeoutMs: 12_000 });
        const text = stdout.toString('utf8');
        const jsonLine = text.split(/\r?\n/).find(l => l.startsWith('__JSON__:'));
        if (jsonLine) {
            return JSON.parse(jsonLine.slice('__JSON__:'.length));
        }
        const lines = text.split(/\r?\n/);
        const cwdLine = lines.find(l => l.startsWith('__CWD__:'));
        const cwd = normalizePosixPath(cwdLine ? cwdLine.slice('__CWD__:'.length).trim() : '/');
        const entries = [];
        for (const line of lines) {
            if (!line.startsWith('__ENT__\t'))
                continue;
            const [, kindRaw = 'file', sizeRaw = '0', name = ''] = line.split('\t');
            if (!name)
                continue;
            const kind = (kindRaw === 'dir' || kindRaw === 'symlink' ? kindRaw : 'file');
            entries.push({
                name,
                path: cwd === '/' ? `/${name}` : `${cwd}/${name}`,
                kind,
                size: Number(sizeRaw) || 0,
                mtimeMs: 0,
            });
        }
        entries.sort((a, b) => {
            if (a.kind === 'dir' && b.kind !== 'dir')
                return -1;
            if (a.kind !== 'dir' && b.kind === 'dir')
                return 1;
            return a.name.localeCompare(b.name);
        });
        const parent = cwd === '/' ? null : normalizePosixPath(cwd.replace(/\/[^/]+$/, '') || '/');
        return { cwd, parentPath: parent, sep: '/', entries: entries.slice(0, MAX_LIST_ENTRIES) };
    }
    async readFile(target, filePath, maxBytes = DEFAULT_READ_MAX_BYTES) {
        if (target.profile.kind === 'ssh' || target.profile.kind === 'wsl') {
            const pB64 = b64(filePath);
            const script = [
                'set -e',
                `P_B64="${pB64}"`,
                `P=${posixB64DecodeExpr('P_B64')}`,
                '[ -f "$P" ] || exit 44',
                'SZ=$(wc -c < "$P")',
                `[ "$SZ" -le ${maxBytes} ] || exit 45`,
                'cat -- "$P"',
            ].join('\n');
            const { stdout } = await this.runRemoteShell(target, script, [], { maxStdoutBytes: maxBytes + 1024 });
            if (stdout.includes(0))
                throw new Error('BINARY_FILE_NOT_EDITABLE');
            return { path: filePath, content: stdout.toString('utf8'), size: stdout.length };
        }
        const resolved = resolve(filePath);
        const st = await stat(resolved);
        if (!st.isFile())
            throw new Error('PATH_NOT_FOUND');
        if (st.size > maxBytes)
            throw new Error('FILE_TOO_LARGE');
        const buf = await readFile(resolved);
        if (buf.includes(0))
            throw new Error('BINARY_FILE_NOT_EDITABLE');
        return { path: resolved, content: buf.toString('utf8'), size: buf.length };
    }
    async writeFile(target, filePath, content) {
        const buf = Buffer.from(content, 'utf8');
        if (target.profile.kind === 'ssh' || target.profile.kind === 'wsl') {
            const pB64 = b64(filePath);
            const script = [
                'set -e',
                `P_B64="${pB64}"`,
                `P=${posixB64DecodeExpr('P_B64')}`,
                'cat > "$P"',
            ].join('\n');
            await this.runRemoteShell(target, script, [], { stdinBuffer: buf });
            return { path: filePath, size: buf.length };
        }
        const resolved = resolve(filePath);
        await writeFile(resolved, buf);
        return { path: resolved, size: buf.length };
    }
    async uploadFile(target, dirPath, fileName, dataBase64) {
        const cleanName = sanitizeLeafName(fileName);
        const buf = Buffer.from(dataBase64, 'base64');
        if (buf.length > DEFAULT_DOWNLOAD_MAX_BYTES)
            throw new Error('FILE_TOO_LARGE');
        if (target.profile.kind === 'ssh' || target.profile.kind === 'wsl') {
            const normDir = dirPath.trim() === '/' ? '/' : dirPath.trim().replace(/\/+$/, '');
            const fullPath = normDir === '/' ? `/${cleanName}` : `${normDir}/${cleanName}`;
            const pB64 = b64(fullPath);
            const script = [
                'set -e',
                `P_B64="${pB64}"`,
                `P=${posixB64DecodeExpr('P_B64')}`,
                'cat > "$P"',
            ].join('\n');
            await this.runRemoteShell(target, script, [], { stdinBuffer: buf, timeoutMs: 25_000 });
            return { path: fullPath, size: buf.length };
        }
        const resolvedDir = resolve(dirPath);
        const fullPath = join(resolvedDir, cleanName);
        await writeFile(fullPath, buf);
        return { path: fullPath, size: buf.length };
    }
    async downloadFile(target, filePath, maxBytes = DEFAULT_DOWNLOAD_MAX_BYTES) {
        if (target.profile.kind === 'ssh' || target.profile.kind === 'wsl') {
            const pB64 = b64(filePath);
            const script = [
                'set -e',
                `P_B64="${pB64}"`,
                `P=${posixB64DecodeExpr('P_B64')}`,
                '[ -f "$P" ] || exit 44',
                'SZ=$(wc -c < "$P")',
                `[ "$SZ" -le ${maxBytes} ] || exit 45`,
                'cat -- "$P"',
            ].join('\n');
            const { stdout } = await this.runRemoteShell(target, script, [], {
                timeoutMs: 25_000,
                maxStdoutBytes: maxBytes + 1024,
            });
            const fileName = filePath.split('/').filter(Boolean).pop() || 'download.bin';
            return { fileName, size: stdout.length, dataBase64: stdout.toString('base64') };
        }
        const resolved = resolve(filePath);
        const st = await stat(resolved);
        if (!st.isFile())
            throw new Error('PATH_NOT_FOUND');
        if (st.size > maxBytes)
            throw new Error('FILE_TOO_LARGE');
        const buf = await readFile(resolved);
        return { fileName: basename(resolved), size: buf.length, dataBase64: buf.toString('base64') };
    }
    async mkdirPath(target, dirPath, name) {
        const cleanName = sanitizeLeafName(name);
        if (target.profile.kind === 'ssh' || target.profile.kind === 'wsl') {
            const normDir = dirPath.trim() === '/' ? '/' : dirPath.trim().replace(/\/+$/, '');
            const fullPath = normDir === '/' ? `/${cleanName}` : `${normDir}/${cleanName}`;
            const pB64 = b64(fullPath);
            const script = [
                'set -e',
                `P_B64="${pB64}"`,
                `P=${posixB64DecodeExpr('P_B64')}`,
                'mkdir -p -- "$P"',
            ].join('\n');
            await this.runRemoteShell(target, script, []);
            return { path: fullPath };
        }
        const fullPath = join(resolve(dirPath), cleanName);
        await mkdir(fullPath, { recursive: true });
        return { path: fullPath };
    }
    async deletePath(target, targetPath) {
        if (target.profile.kind === 'ssh' || target.profile.kind === 'wsl') {
            const normalized = normalizePosixPath(targetPath.trim());
            if (normalized === '/' || normalized === '/root' || normalized === '/home') {
                throw new Error('CANNOT_DELETE_PROTECTED_PATH');
            }
            const pB64 = b64(normalized);
            const script = [
                'set -e',
                `P_B64="${pB64}"`,
                `P=${posixB64DecodeExpr('P_B64')}`,
                '[ -n "$P" ] && [ "$P" != "/" ] && [ "$P" != "$HOME" ] || exit 46',
                'rm -rf -- "$P"',
            ].join('\n');
            await this.runRemoteShell(target, script, []);
            return { deleted: true };
        }
        if (isProtectedLocalPath(targetPath)) {
            throw new Error('CANNOT_DELETE_PROTECTED_PATH');
        }
        await rm(resolve(targetPath), { recursive: true, force: false });
        return { deleted: true };
    }
}
