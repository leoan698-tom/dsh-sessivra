import { spawn } from 'node:child_process';
import { isIP } from 'node:net';
import { isAbsolute, join } from 'node:path';
import { z } from 'zod';
const hostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const filePath = z.string().refine(value => isAbsolute(value) && !/["%$\p{Cc}\p{Cf}]/u.test(value));
export const sshActionsSchema = z.record(z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/), z.object({
    host: z.string().max(253).refine(value => isIP(value) !== 0 || hostname.test(value)),
    user: z.string().regex(/^[a-z_][a-z0-9_.-]{0,63}$/i),
    port: z.number().int().min(1).max(65535).default(22),
    identityFile: filePath,
    knownHostsFile: filePath,
    command: z.string().trim().min(1).max(8192).regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u),
    timeoutSeconds: z.number().int().min(1).max(1800).default(600),
}).strict());
function capture(stream) {
    const limit = 8192;
    const chunks = [];
    let retained = 0;
    let truncated = false;
    stream.on('data', (chunk) => {
        const remaining = limit - retained;
        if (chunk.length > remaining)
            truncated = true;
        if (!remaining)
            return;
        const kept = chunk.subarray(0, remaining);
        chunks.push(kept);
        retained += kept.length;
    });
    return () => ({ text: Buffer.concat(chunks).toString('utf8'), truncated });
}
export function runSsh(action, signal) {
    signal.throwIfAborted();
    const systemRoot = process.env.SystemRoot;
    if (process.platform === 'win32' && (!systemRoot || !isAbsolute(systemRoot))) {
        throw new Error('SSH_SYSTEM_ROOT_UNAVAILABLE');
    }
    const executable = process.platform === 'win32'
        ? join(systemRoot, 'System32', 'OpenSSH', 'ssh.exe')
        : '/usr/bin/ssh';
    const deadline = AbortSignal.timeout(action.timeoutSeconds * 1000);
    const child = spawn(executable, [
        '-F', 'none', '-n', '-T',
        '-o', 'BatchMode=yes',
        '-o', 'StrictHostKeyChecking=yes',
        '-o', 'GlobalKnownHostsFile=none',
        '-o', `UserKnownHostsFile="${action.knownHostsFile.replaceAll('\\', '/')}"`,
        '-o', 'PreferredAuthentications=publickey',
        '-o', 'IdentitiesOnly=yes',
        '-i', action.identityFile,
        '-o', 'ClearAllForwardings=yes',
        '-o', 'ConnectTimeout=10',
        '-p', String(action.port), '-l', action.user, '--', action.host, action.command,
    ], {
        stdio: ['ignore', 'pipe', 'pipe'],
        signal: AbortSignal.any([signal, deadline]),
        killSignal: 'SIGKILL',
        windowsHide: true,
    });
    const stdout = capture(child.stdout);
    const stderr = capture(child.stderr);
    return new Promise((resolve, reject) => {
        let startError;
        child.on('error', (error) => {
            if (error.code !== 'ABORT_ERR')
                startError = error;
        });
        child.once('close', (exitCode, exitSignal) => {
            if (startError) {
                reject(new Error('SSH_CLIENT_START_FAILED', { cause: startError }));
                return;
            }
            const status = signal.aborted ? 'cancelled' : deadline.aborted ? 'timed-out'
                : exitCode === null || exitCode === 255 ? 'remote-outcome-unknown'
                    : exitCode === 0 ? 'succeeded' : 'failed';
            resolve({ status, exitCode, exitSignal, stdout: stdout(), stderr: stderr() });
        });
    });
}
