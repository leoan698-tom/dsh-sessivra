import { z } from 'zod';
export const terminalKindSchema = z.enum(['ssh', 'local-shell', 'wsl', 'local-admin']);
export const shellDialectSchema = z.enum(['pwsh', 'powershell', 'cmd', 'bash', 'sh', 'zsh']);
export const securityPolicyLevelSchema = z.enum([
    'unrestricted',
    'guard-destructive',
    'allowlist-only',
    'confirm-all',
]);
export const allowRuleMatchSchema = z.enum(['prefix', 'exact', 'regex']);
export const terminalAllowRuleSchema = z.object({
    id: z.string().trim().min(1).max(160),
    pattern: z.string().trim().min(1).max(500),
    match: allowRuleMatchSchema,
    note: z.string().max(240).optional(),
}).strict();
export const terminalSecurityPolicySchema = z.object({
    level: securityPolicyLevelSchema.default('guard-destructive'),
    allowlist: z.array(terminalAllowRuleSchema).max(200).default([]),
}).strict();
export const sshAuthTypeSchema = z.enum(['password', 'privateKey', 'agent']);
export const strictHostKeyCheckingSchema = z.enum(['accept-new', 'yes', 'no']);
export const storedTerminalProfileSchema = z.object({
    id: z.string().trim().min(1).max(160),
    name: z.string().trim().min(1).max(120),
    group: z.string().trim().max(80).default('默认分组'),
    kind: terminalKindSchema,
    shellDialect: shellDialectSchema,
    elevated: z.boolean().default(false),
    builtin: z.boolean().optional(),
    host: z.string().trim().max(255).optional(),
    port: z.number().int().min(1).max(65535).optional(),
    username: z.string().trim().max(120).optional(),
    authType: sshAuthTypeSchema.optional(),
    privateKeyPath: z.string().trim().max(500).optional(),
    jumpHost: z.string().trim().max(255).optional(),
    strictHostKeyChecking: strictHostKeyCheckingSchema.optional(),
    executable: z.string().trim().max(500).optional(),
    args: z.array(z.string().max(500)).max(32).optional(),
    wslDistro: z.string().trim().max(120).optional(),
    defaultCwd: z.string().trim().max(500).optional(),
    env: z.record(z.string().max(120), z.string().max(2000)).optional(),
    securityPolicy: terminalSecurityPolicySchema.default({ level: 'guard-destructive', allowlist: [] }),
    createdAt: z.number().int(),
    updatedAt: z.number().int(),
}).strict();
export const terminalSecretFlagsSchema = z.object({
    hasPassword: z.boolean(),
    hasPrivateKeyContent: z.boolean(),
    hasPassphrase: z.boolean(),
}).strict();
export const terminalProfileSchema = storedTerminalProfileSchema.extend({
    hasPassword: z.boolean(),
    hasPrivateKeyContent: z.boolean(),
    hasPassphrase: z.boolean(),
}).strict();
export const terminalControlModeSchema = z.enum(['shared', 'agent-busy', 'user-locked']);
export const terminalSessionStateSchema = z.enum(['connecting', 'running', 'exited', 'error']);
export const DEPLOY_ALLOWLIST_PRESETS = [
    { pattern: 'git status', match: 'prefix', note: 'Git 状态检查' },
    { pattern: 'git pull', match: 'prefix', note: 'Git 拉取更新' },
    { pattern: 'npm run', match: 'prefix', note: 'NPM 构建与脚本' },
    { pattern: 'pnpm', match: 'prefix', note: 'PNPM 命令' },
    { pattern: 'docker compose', match: 'prefix', note: 'Docker Compose 编排' },
    { pattern: 'pm2', match: 'prefix', note: 'PM2 进程管理' },
    { pattern: 'systemctl status', match: 'prefix', note: '服务状态查询' },
];
export const READONLY_ALLOWLIST_PRESETS = [
    { pattern: 'ls', match: 'prefix', note: '目录列表' },
    { pattern: 'pwd', match: 'exact', note: '当前路径' },
    { pattern: 'cat', match: 'prefix', note: '读取文件内容' },
    { pattern: 'tail', match: 'prefix', note: '查看日志尾部' },
    { pattern: 'ps', match: 'prefix', note: '进程列表' },
    { pattern: 'df', match: 'prefix', note: '磁盘空间' },
    { pattern: 'free', match: 'prefix', note: '内存占用' },
    { pattern: 'journalctl', match: 'prefix', note: '系统日志查询' },
];
export const SECURITY_POLICY_META = {
    'unrestricted': {
        label: '完全放行',
        description: 'AI 可直接执行所有命令，不做弹窗拦截（仅建议本地测试环境）。',
    },
    'guard-destructive': {
        label: '高危拦截 + 白名单',
        description: '默认放行常规命令；命中删库/删根/重启/格式化等高危命令时拦截确认，白名单命中的除外。',
    },
    'allowlist-only': {
        label: '严格白名单',
        description: '仅命中白名单规则的命令自动放行；其余命令均需你点击确认（适合生产服务器）。',
    },
    'confirm-all': {
        label: '每步确认',
        description: 'AI 发出的每一条命令都必须经由你确认后才执行。',
    },
};
