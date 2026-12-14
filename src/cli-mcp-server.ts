import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ContentBlock, ToolCallId } from '@deepseek-ai/dsh-llm';
import type { CliChatProvider } from './cli-mention.js';
import type { CliMcpProvider } from './cli-chat.js';
import type { CliMcpMount } from './cli-chat-wire.js';

export const MCP_ALLOWED_TOOLS: ReadonlySet<string> = new Set([
  'session_message_directory',
  'session_list_peers',
  'session_peer_read',
  'session_watch_idle',
  'session_message_selected_target',
  'session_message_send',
  'session_message_reply',
  'session_message_status',
  'session_message_ack',
  'session_progress',
  'session_history_read',
  'session_memory_list',
  'session_memory_read',
  'session_memory_propose',
  'session_skill_contract',
  'doc_list',
  'doc_create',
  'doc_read',
  'doc_update',
  'doc_suggest',
  'doc_sheet_patch',
  'doc_board_patch',
  'doc_manage_tab',
  'doc_comment',
  'doc_reply_comment',
  'doc_resolve_comment',
  'sessivra_term_profiles',
  'sessivra_term_open',
  'sessivra_term_exec',
  'sessivra_term_wait',
  'sessivra_term_read',
  'sessivra_term_control',
  'session_create_child',
  'session_task_create_child',
  'session_task_assign',
  'session_task_get',
  'session_task_list',
  'session_task_update',
  'session_task_report',
  'session_task_question',
  'session_task_escalate',
  'session_task_merge_questions',
  'session_task_decide',
  'session_task_review',
  'session_task_control',
  'session_task_reconcile',
]);

interface AttachmentRecord {
  tokenBuf: Buffer;
  agent: Agent;
  provider: CliChatProvider;
}

interface RawExecOutcome {
  isError: boolean;
  content?: readonly ContentBlock[];
  error?: { message: string };
}

const MAX_BODY_BYTES = 1024 * 1024;
const STDIO_SCRIPT_PATH = fileURLToPath(new URL('./cli-mcp-stdio.js', import.meta.url));

function sendJson(res: ServerResponse, statusCode: number, body: unknown) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += buf.length;
    if (total > MAX_BODY_BYTES) throw new Error('PAYLOAD_TOO_LARGE');
    chunks.push(buf);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export class CliMcpHub implements CliMcpProvider {
  private server: Server | undefined;
  private startPromise: Promise<string> | undefined;
  private closed = false;
  private readonly hubAbort = new AbortController();
  private readonly attachments = new Map<string, AttachmentRecord>();
  private readonly activeTurns = new Map<string, number>();

  constructor(private readonly ctx: Context) {}

  onTurnStart(agentId: string): void {
    this.activeTurns.set(agentId, (this.activeTurns.get(agentId) ?? 0) + 1);
  }

  onTurnEnd(agentId: string): void {
    const prev = this.activeTurns.get(agentId) ?? 0;
    if (prev <= 1) this.activeTurns.delete(agentId);
    else this.activeTurns.set(agentId, prev - 1);
  }

  async endpointUrl(): Promise<string> {
    if (this.closed) throw new Error('MCP_HUB_CLOSED');
    if (!this.startPromise) {
      this.startPromise = new Promise<string>((resolve, reject) => {
        const srv = createServer((req, res) => {
          void this.handleRequest(req, res).catch(error => {
            if (!res.headersSent) {
              sendJson(res, 500, { error: error instanceof Error ? error.message : 'MCP_INTERNAL_ERROR' });
            } else {
              res.end();
            }
          });
        });
        srv.once('error', err => {
          this.startPromise = undefined;
          reject(err);
        });
        srv.listen(0, '127.0.0.1', () => {
          if (this.closed) {
            srv.close();
            reject(new Error('MCP_HUB_CLOSED'));
            return;
          }
          const addr = srv.address();
          if (!addr || typeof addr === 'string') {
            srv.close();
            reject(new Error('MCP_PORT_BIND_FAILED'));
            return;
          }
          this.server = srv;
          resolve(`http://127.0.0.1:${addr.port}/mcp`);
        });
      });
    }
    return this.startPromise;
  }

  async attach(agent: Agent, provider: CliChatProvider): Promise<{ mount: CliMcpMount; release: () => void }> {
    const url = await this.endpointUrl();
    if (this.closed) throw new Error('MCP_HUB_CLOSED');
    const tokenBytes = randomBytes(32);
    const token = tokenBytes.toString('hex');
    this.attachments.set(token, { tokenBuf: tokenBytes, agent, provider });
    const mount: CliMcpMount = {
      name: 'sessivra',
      command: process.execPath,
      args: [STDIO_SCRIPT_PATH],
      env: {
        SESSIVRA_MCP_URL: url,
        SESSIVRA_MCP_TOKEN: token,
      },
    };
    let released = false;
    return {
      mount,
      release: () => {
        if (released) return;
        released = true;
        this.attachments.delete(token);
      },
    };
  }

  async close(): Promise<void> {
    this.closed = true;
    this.hubAbort.abort();
    this.attachments.clear();
    this.activeTurns.clear();
    const pending = this.startPromise;
    this.startPromise = undefined;
    if (pending) await pending.catch(() => {});
    const srv = this.server;
    this.server = undefined;
    if (srv) {
      srv.closeAllConnections?.();
      await new Promise<void>(resolve => { srv.close(() => resolve()); });
    }
  }

  private resolveBearer(header: string | undefined): AttachmentRecord | undefined {
    if (!header?.startsWith('Bearer ')) return undefined;
    const raw = header.slice('Bearer '.length).trim();
    if (!/^[a-f0-9]{64}$/.test(raw)) return undefined;
    const found = this.attachments.get(raw);
    if (!found) return undefined;
    const provided = Buffer.from(raw, 'hex');
    if (provided.length !== found.tokenBuf.length || !timingSafeEqual(provided, found.tokenBuf)) return undefined;
    return found;
  }

  private async executeTool(agent: Agent, name: string, rawArgs: unknown, signal: AbortSignal): Promise<RawExecOutcome> {
    const toolsAny = this.ctx.tools as unknown as {
      setExecutor?: unknown;
      execute(input: unknown): Promise<unknown>;
    };
    const callId = `mcp-${randomUUID()}` as ToolCallId;
    const safeArgs = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {};
    if (typeof toolsAny.setExecutor === 'function') {
      const batch = await toolsAny.execute({
        calls: [{ type: 'tool-call', id: callId, name, arguments: JSON.stringify(safeArgs) }],
        agent,
        signal,
      }) as { results: { result: RawExecOutcome }[] };
      return batch.results[0]?.result ?? { isError: true, error: { message: 'EMPTY_BATCH_RESULT' } };
    }
    return await toolsAny.execute({
      callId,
      name,
      arguments: safeArgs,
      agent,
      signal,
    }) as RawExecOutcome;
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== 'POST' || req.url !== '/mcp') {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return;
    }
    const attachment = this.resolveBearer(req.headers.authorization);
    if (!attachment) {
      sendJson(res, 401, { error: 'INVALID_OR_REVOKED_MCP_TOKEN' });
      return;
    }
    if (this.ctx.agents.get(attachment.agent.id) !== attachment.agent) {
      sendJson(res, 403, { error: 'AGENT_NOT_ACTIVE' });
      return;
    }

    let body: { method?: unknown; params?: Record<string, unknown> };
    try {
      body = (await readBody(req)) as { method?: unknown; params?: Record<string, unknown> };
    } catch (error) {
      const code = error instanceof Error && error.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      sendJson(res, code, { error: 'INVALID_JSON_BODY' });
      return;
    }

    if (body.method === 'tools/list') {
      const schemas = this.ctx.tools.schemas(attachment.agent);
      const tools = schemas
        .filter(schema => MCP_ALLOWED_TOOLS.has(schema.name))
        .map(schema => ({
          name: schema.name,
          description: schema.description ?? '',
          inputSchema: schema.parameters ?? { type: 'object', properties: {} },
        }));
      sendJson(res, 200, { tools });
      return;
    }

    if (body.method === 'tools/call') {
      if ((this.activeTurns.get(attachment.agent.id) ?? 0) <= 0) {
        sendJson(res, 403, { error: 'NO_ACTIVE_CLI_TURN' });
        return;
      }
      const toolName = typeof body.params?.name === 'string' ? body.params.name : '';
      if (!toolName || !MCP_ALLOWED_TOOLS.has(toolName)) {
        sendJson(res, 403, { error: 'TOOL_NOT_ALLOWED' });
        return;
      }
      const abortCtrl = new AbortController();
      const onClose = () => abortCtrl.abort();
      res.once('close', onClose);
      const signal = AbortSignal.any([abortCtrl.signal, this.hubAbort.signal, AbortSignal.timeout(120_000)]);
      try {
        const outcome = await this.executeTool(attachment.agent, toolName, body.params?.arguments, signal);
        const content = (outcome.content ?? []).map(block => (
          block.type === 'text' ? { type: 'text' as const, text: block.text } : { type: 'text' as const, text: JSON.stringify(block) }
        ));
        if (!content.length && outcome.isError && outcome.error?.message) {
          content.push({ type: 'text', text: outcome.error.message });
        }
        if (!content.length) {
          content.push({ type: 'text', text: '{}' });
        }
        sendJson(res, 200, { isError: Boolean(outcome.isError), content });
      } finally {
        res.off('close', onClose);
      }
      return;
    }

    sendJson(res, 400, { error: 'UNSUPPORTED_MCP_METHOD' });
  }
}
