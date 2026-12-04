import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import { z } from 'zod';
import { TerminalManager } from './terminal-engine.js';
import { SessivraTerminalsRemote } from './terminal-service.js';

const terminalRules = [
  '当需要部署、连接远程服务器、操作 WSL、或运行需要特定 Shell（PowerShell / CMD / 管理员提权 / Bash）的命令时，必须优先使用 sessivra_term_* 受管终端工具，不要向用户索要明文密码或私钥，也不要让用户手动复制粘贴终端输出。',
  '1) 环境选择规则：先调用 sessivra_term_profiles 查看所有可用主机与本机环境：',
  '   - 访问远程服务器/IP/Linux 服务部署/远端 Docker 或 Nginx 时，匹配主机名、IP 或描述并打开对应 kind="ssh" 配置；若连接失败，工具会直接返回完整错误原因（认证失败/连接被拒绝/超时等），请如实向用户反馈，切勿编造结果或盲目改在本机执行。',
  '   - 操作本机 WSL Linux 环境时选择 kind="wsl"；在本机项目目录执行构建/脚本时选择 kind="local-shell"（Windows CMD/PowerShell/Git Bash）；需要本机 UAC 提权时选择 kind="local-admin"。',
  '2) 用 sessivra_term_open 打开或复用目标终端（打开本地终端时可传入当前工作区 cwd；SSH 远端禁止传入 Windows 本地路径）。',
  '3) 用 sessivra_term_exec 发送符合目标 shellDialect 语法的命令；若返回 status="running"，调用 sessivra_term_wait 继续等待直到 status="completed"，严禁误判为失败或重复执行。',
  '4) 若返回 status="waiting-input"（如 sudo 输入密码、口令或 y/n 确认）：终端已自动为用户解锁并弹出输入提示条。对于 sudo 密码/私密口令，必须明确提示用户“请在右侧终端窗口直接输入密码并按回车”（严禁在对话中向用户索要明文密码），随后可调用 sessivra_term_wait（或待用户告知已输入后）继续获取完成结果。',
  '5) 若命中安全策略需人工确认，等待用户在界面批准即可；若用户设为人工独占（USER_LOCKED_TERMINAL），提示用户解锁后再继续。',
].join('\n');

export async function installTerminals(
  ctx: Context,
  isForeign: (agent: Agent) => boolean,
): Promise<TerminalManager> {
  const manager = await TerminalManager.create(ctx);
  new SessivraTerminalsRemote(ctx, manager);
  ctx.effect(() => () => manager.close());

  const caller = (agent: Agent | undefined) => {
    if (!agent) throw new Error('CALLER_REQUIRED');
    if (isForeign(agent)) throw new Error('SUPERAGENT_OWNS_SESSION');
    return agent;
  };

  const register = <S extends z.ZodType>(
    name: string,
    description: string,
    parameters: ToolDefinition['parameters'],
    schema: S,
    run: (args: z.output<S>, exec: Parameters<ToolDefinition['execute']>[1]) => Promise<unknown>,
  ) => {
    ctx.effect(() =>
      ctx.tools.register({
        name,
        description,
        parameters,
        output: {
          schema: {},
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        },
        execute: async (raw, exec) => run(schema.parse(raw), exec),
      }),
    );
  };

  register(
    'sessivra_term_profiles',
    'List configured managed terminal profiles (remote SSH servers, local PowerShell/CMD/Git Bash, WSL distros, and elevated Admin PowerShell) plus active terminal sessions. Never contains plaintext passwords or private keys.',
    {
      type: 'object',
      properties: {
        refreshBuiltins: { type: 'boolean', description: 'Set true to re-probe local shells and WSL distros.' },
      },
    },
    z.object({ refreshBuiltins: z.boolean().optional() }).strict(),
    async (args, exec) => {
      caller(exec.agent);
      const profiles = await manager.listProfiles(Boolean(args.refreshBuiltins));
      const { sessions, approvals } = manager.listSessions();
      return {
        profiles: profiles.map(p => ({
          id: p.id,
          name: p.name,
          group: p.group,
          kind: p.kind,
          shellDialect: p.shellDialect,
          elevated: p.elevated,
          ...(p.host !== undefined ? { host: p.host } : {}),
          ...(p.port !== undefined ? { port: p.port } : {}),
          ...(p.username !== undefined ? { username: p.username } : {}),
          ...(p.wslDistro !== undefined ? { wslDistro: p.wslDistro } : {}),
          ...(p.defaultCwd !== undefined ? { defaultCwd: p.defaultCwd } : {}),
          securityLevel: p.securityPolicy.level,
          allowlistCount: p.securityPolicy.allowlist.length,
        })),
        activeSessions: sessions,
        pendingApprovals: approvals.length,
      };
    },
  );

  register(
    'sessivra_term_open',
    'Open or reuse a managed terminal session by profileId (remote SSH server, WSL distro, CMD, PowerShell, or Admin PowerShell). Secrets stay in Host vault. Returns exact connection/auth error details if connecting fails.',
    {
      type: 'object',
      properties: {
        profileId: { type: 'string', description: 'Profile ID from sessivra_term_profiles.' },
        cwd: { type: 'string', description: 'Optional working directory override.' },
        title: { type: 'string', description: 'Optional display title for the terminal tab.' },
        reuseExisting: { type: 'boolean', description: 'Reuse an existing shared running session of the same profile (default true).' },
      },
      required: ['profileId'],
    },
    z.object({
      profileId: z.string().trim().min(1).max(160),
      cwd: z.string().trim().max(500).optional(),
      title: z.string().trim().min(1).max(120).optional(),
      reuseExisting: z.boolean().optional(),
    }).strict(),
    async (args, exec) => {
      const agent = caller(exec.agent);
      const profiles = await manager.listProfiles(false);
      const targetProfile = profiles.find(p => p.id === args.profileId);
      const allowLocalCwd = !targetProfile || targetProfile.kind === 'local-shell' || targetProfile.kind === 'local-admin';
      const wdService = ctx.get('workingDirectory') as { get?(session: unknown): string } | undefined;
      const inferredCwd = args.cwd ?? (allowLocalCwd ? (wdService?.get?.(agent.session) ?? agent.session?.header?.cwd) : undefined);
      return manager.openSession({
        ...args,
        sessionId: agent.id,
        ...(inferredCwd ? { cwd: inferredCwd } : {}),
      });
    },
  );

  register(
    'sessivra_term_exec',
    'Execute a command in an open managed terminal session and monitor it deterministically. Returns status="completed" with exact exitCode, status="waiting-input" if a password/sudo/y-n prompt appears (terminal input is unlocked for the user—ask them to type in the right terminal, then call sessivra_term_wait), or status="running" (call sessivra_term_wait). Respects per-host security policy and allowlist.',
    {
      type: 'object',
      properties: {
        termSessionId: { type: 'string', description: 'Session ID returned by sessivra_term_open.' },
        command: { type: 'string', description: 'Shell command matching the target shellDialect.' },
        waitMs: { type: 'integer', description: 'Max milliseconds to wait in this call before returning status="running" (default 30000, max 120000).' },
      },
      required: ['termSessionId', 'command'],
    },
    z.object({
      termSessionId: z.string().trim().min(1).max(160),
      command: z.string().min(1).max(32768),
      waitMs: z.number().int().min(100).max(120_000).optional(),
    }).strict(),
    async (args, exec) => {
      caller(exec.agent);
      return manager.execCommand(args.termSessionId, args.command, args.waitMs ?? 30_000, exec.signal);
    },
  );

  register(
    'sessivra_term_wait',
    'Continue monitoring an already running command in a managed terminal session until completion, interactive input prompt, or wait timeout.',
    {
      type: 'object',
      properties: {
        termSessionId: { type: 'string' },
        commandId: { type: 'string', description: 'Optional commandId returned by sessivra_term_exec.' },
        waitMs: { type: 'integer', description: 'Milliseconds to wait (default 30000, max 120000).' },
      },
      required: ['termSessionId'],
    },
    z.object({
      termSessionId: z.string().trim().min(1).max(160),
      commandId: z.string().trim().min(1).max(160).optional(),
      waitMs: z.number().int().min(100).max(120_000).optional(),
    }).strict(),
    async (args, exec) => {
      caller(exec.agent);
      return manager.waitCommand(args.termSessionId, args.commandId, args.waitMs ?? 30_000, exec.signal);
    },
  );

  register(
    'sessivra_term_read',
    'Read paginated lines from the virtual terminal screen buffer without executing anything.',
    {
      type: 'object',
      properties: {
        termSessionId: { type: 'string' },
        fromLine: { type: 'integer', description: 'Optional 1-based line number to start from (omit to read the latest lines).' },
        limit: { type: 'integer', description: 'Number of lines to read (default 120, max 500).' },
      },
      required: ['termSessionId'],
    },
    z.object({
      termSessionId: z.string().trim().min(1).max(160),
      fromLine: z.number().int().min(1).optional(),
      limit: z.number().int().min(1).max(500).optional(),
    }).strict(),
    async (args, exec) => {
      caller(exec.agent);
      const page = manager.readRange(args.termSessionId, args.fromLine, args.limit ?? 120);
      return {
        termSessionId: args.termSessionId,
        fromLine: page.fromLine,
        totalLines: page.totalLines,
        text: page.lines.map(l => `${l.lineNumber}: ${l.text}`).join('\n'),
      };
    },
  );

  register(
    'sessivra_term_control',
    'Send a control action to a managed terminal session: interrupt (Ctrl+C), send interactive stdin text, or close the session.',
    {
      type: 'object',
      properties: {
        termSessionId: { type: 'string' },
        action: { type: 'string', enum: ['interrupt', 'send_stdin', 'close'] },
        text: { type: 'string', description: 'Text to write when action="send_stdin" (include \\n if Enter is needed).' },
      },
      required: ['termSessionId', 'action'],
    },
    z.object({
      termSessionId: z.string().trim().min(1).max(160),
      action: z.enum(['interrupt', 'send_stdin', 'close']),
      text: z.string().max(4096).optional(),
    }).strict(),
    async (args, exec) => {
      caller(exec.agent);
      if (args.action === 'interrupt') {
        const session = await manager.interruptSession(args.termSessionId);
        return { action: 'interrupt', session };
      }
      if (args.action === 'close') {
        const closed = await manager.closeSession(args.termSessionId);
        return { action: 'close', closed };
      }
      if (!args.text) throw new Error('TEXT_REQUIRED_FOR_SEND_STDIN');
      manager.writeUserInput(args.termSessionId, args.text);
      return { action: 'send_stdin', ok: true };
    },
  );

  ctx.inject(['systemPrompt'], c => {
    c.effect(() =>
      c.systemPrompt.section({
        name: 'sessivra-terminals-rules',
        order: 2825,
        interpolate: false,
        text: ({ agent }) => (agent && isForeign(agent) ? '' : terminalRules),
      }),
    );
  });

  return manager;
}
