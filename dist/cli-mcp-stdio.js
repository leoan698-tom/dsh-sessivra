const mcpUrl = process.env.SESSIVRA_MCP_URL ?? '';
const mcpToken = process.env.SESSIVRA_MCP_TOKEN ?? '';
let useContentLength = false;
let framingDetected = false;
let rawBuffer = Buffer.alloc(0);
let rpcChain = Promise.resolve();
function enqueueRpc(msg) {
    rpcChain = rpcChain.then(() => handleRpc(msg)).catch(() => { });
}
function writeReply(payload) {
    const json = JSON.stringify({ jsonrpc: '2.0', ...payload });
    if (useContentLength) {
        const bytes = Buffer.byteLength(json, 'utf8');
        process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${json}`);
    }
    else {
        process.stdout.write(`${json}\n`);
    }
}
async function postHub(method, params) {
    if (!mcpUrl || !mcpToken) {
        throw new Error('SESSIVRA_MCP_ENV_MISSING');
    }
    const response = await fetch(mcpUrl, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${mcpToken}`,
        },
        body: JSON.stringify({ method, params }),
    });
    const data = (await response.json().catch(() => ({})));
    if (!response.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : `MCP_HTTP_${response.status}`);
    }
    return data;
}
async function handleRpc(msg) {
    if (msg.id === undefined)
        return;
    const id = msg.id;
    try {
        switch (msg.method) {
            case 'initialize': {
                const requestedVersion = typeof msg.params?.protocolVersion === 'string'
                    ? msg.params.protocolVersion
                    : '2024-11-05';
                writeReply({
                    id,
                    result: {
                        protocolVersion: requestedVersion,
                        capabilities: { tools: {} },
                        serverInfo: { name: 'sessivra', version: '0.3.0' },
                    },
                });
                return;
            }
            case 'ping':
                writeReply({ id, result: {} });
                return;
            case 'resources/list':
                writeReply({ id, result: { resources: [] } });
                return;
            case 'resources/templates/list':
                writeReply({ id, result: { resourceTemplates: [] } });
                return;
            case 'prompts/list':
                writeReply({ id, result: { prompts: [] } });
                return;
            case 'tools/list': {
                const res = await postHub('tools/list');
                writeReply({ id, result: { tools: Array.isArray(res.tools) ? res.tools : [] } });
                return;
            }
            case 'tools/call': {
                const res = await postHub('tools/call', msg.params ?? {});
                writeReply({
                    id,
                    result: {
                        content: Array.isArray(res.content) ? res.content : [{ type: 'text', text: JSON.stringify(res) }],
                        ...(res.isError ? { isError: true } : {}),
                    },
                });
                return;
            }
            default:
                writeReply({ id, error: { code: -32601, message: `Method not found: ${String(msg.method ?? '')}` } });
        }
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (msg.method === 'tools/call') {
            writeReply({
                id,
                result: {
                    isError: true,
                    content: [{ type: 'text', text: message }],
                },
            });
        }
        else {
            writeReply({ id, error: { code: -32000, message } });
        }
    }
}
function drainFrames() {
    while (rawBuffer.length > 0) {
        if (!framingDetected) {
            const preview = rawBuffer.subarray(0, Math.min(rawBuffer.length, 32)).toString('utf8').trimStart();
            if (!preview)
                return;
            useContentLength = /^content-length:/i.test(preview);
            framingDetected = true;
        }
        if (useContentLength) {
            const headerEnd = rawBuffer.indexOf('\r\n\r\n');
            if (headerEnd === -1)
                return;
            const headerText = rawBuffer.subarray(0, headerEnd).toString('utf8');
            const match = /content-length:\s*(\d+)/i.exec(headerText);
            if (!match) {
                rawBuffer = rawBuffer.subarray(headerEnd + 4);
                continue;
            }
            const length = Number.parseInt(match[1], 10);
            const totalNeeded = headerEnd + 4 + length;
            if (rawBuffer.length < totalNeeded)
                return;
            const jsonText = rawBuffer.subarray(headerEnd + 4, totalNeeded).toString('utf8');
            rawBuffer = rawBuffer.subarray(totalNeeded);
            try {
                const parsed = JSON.parse(jsonText);
                enqueueRpc(parsed);
            }
            catch {
                /* Ignore malformed JSON frame. */
            }
        }
        else {
            const nlIndex = rawBuffer.indexOf(0x0a);
            if (nlIndex === -1)
                return;
            const line = rawBuffer.subarray(0, nlIndex).toString('utf8').trim();
            rawBuffer = rawBuffer.subarray(nlIndex + 1);
            if (!line)
                continue;
            try {
                const parsed = JSON.parse(line);
                enqueueRpc(parsed);
            }
            catch {
                /* Ignore malformed JSON line. */
            }
        }
    }
}
process.stdin.on('data', (chunk) => {
    rawBuffer = Buffer.concat([rawBuffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
    drainFrames();
});
process.stdin.on('end', () => {
    drainFrames();
    void rpcChain.finally(() => {
        process.exit(0);
    });
});
export {};
