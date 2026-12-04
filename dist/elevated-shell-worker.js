import { spawn } from 'node:child_process';
import { connect } from 'node:net';
const pipePath = process.env.SESSIVRA_ADMIN_PIPE;
const token = process.env.SESSIVRA_ADMIN_TOKEN;
const shellExe = process.env.SESSIVRA_ADMIN_SHELL || 'powershell.exe';
const cwd = process.env.SESSIVRA_ADMIN_CWD || process.cwd();
if (!pipePath || !token) {
    process.exit(1);
}
const socket = connect(pipePath);
function send(frame) {
    if (socket.destroyed)
        return;
    socket.write(`${JSON.stringify(frame)}\n`);
}
socket.once('connect', () => {
    send({ type: 'auth', token });
    const isPwsh = /pwsh/i.test(shellExe);
    const args = isPwsh
        ? ['-NoLogo', '-NoProfile', '-NoExit', '-Command', '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $OutputEncoding = [System.Text.UTF8Encoding]::new($false)']
        : ['-NoLogo', '-NoProfile', '-NoExit', '-Command', '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $OutputEncoding = [System.Text.UTF8Encoding]::new($false)'];
    const child = spawn(shellExe, args, {
        cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        env: { ...process.env, NO_COLOR: '1', PAGER: 'cat', GIT_PAGER: 'cat' },
    });
    child.stdout?.on('data', (chunk) => {
        send({ type: 'data', stream: 'stdout', text: chunk.toString('utf8') });
    });
    child.stderr?.on('data', (chunk) => {
        send({ type: 'data', stream: 'stderr', text: chunk.toString('utf8') });
    });
    child.once('exit', (code, signal) => {
        send({ type: 'exit', code, signal });
        socket.end();
    });
    let remainder = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => {
        remainder += chunk;
        let idx = remainder.indexOf('\n');
        while (idx !== -1) {
            const line = remainder.slice(0, idx).trim();
            remainder = remainder.slice(idx + 1);
            if (line) {
                try {
                    const msg = JSON.parse(line);
                    if (msg.type === 'input' && typeof msg.data === 'string') {
                        child.stdin?.write(msg.data);
                    }
                    else if (msg.type === 'interrupt') {
                        child.kill('SIGINT');
                    }
                    else if (msg.type === 'close') {
                        child.kill();
                    }
                }
                catch {
                    // ignore malformed frames
                }
            }
            idx = remainder.indexOf('\n');
        }
    });
    socket.once('close', () => {
        try {
            child.kill();
        }
        catch {
            // ignore
        }
        process.exit(0);
    });
});
socket.once('error', () => {
    process.exit(1);
});
