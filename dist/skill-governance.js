import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { cp, lstat, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { defineDomain } from '@deepseek-ai/dsh-storage-domain';
import { resolveAgentsHome, resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import { z } from 'zod';
import { inferTaskCategory } from './local-cli.js';
import { normalizeScopePath, validateMemoryContent } from './memory-guard.js';
import { managedBySuperagent } from './session-ownership.js';
import { persistWithContentionRetry } from './storage-write.js';
import { ALL_HUB_TABS, CAPABILITY_SKILL_MAX_LINES, SKILL_NATIVE_BUDGET_DEFAULT, SKILL_NATIVE_BUDGET_MAX, SKILL_NATIVE_BUDGET_MIN, SKILL_REVIEW_WINDOW_DAYS_DEFAULT, compareDuplicateSkillsInput, divertSkillExceptionInput, extractSkillRubricInput, hubTabId, hubTabPinInput, quarantineSkillInput, restoreQuarantinedSkillInput, sessionGateExemptionInput, sessionProposalMuteInput, sessionSkillReceiptsQuery, skillActionBinding, skillActionBindingDelete, skillActionBindingInput, skillBudgetPatch, skillExposureMode, skillFunctionalKind, skillGovernanceQuery, skillNameInput, skillPolicyPatch, skillProvenance, skillTaskCategory, skillTaskRubricQuery, syncSkillUpstreamInput, } from './skill-governance-contract.js';
const execFileAsync = promisify(execFile);
const SKILL_NAME_GRAMMAR = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_UPSTREAM_BYTES = 256 * 1024;
const SKIP_UI_PATH_PARTS = ['/dist/', '/node_modules/', '/coverage/', '/.gemini/', '/scratch/', '/tests/', '/.next/', '/build/', '/out/'];
const FILE_WRITE_TOOLS = new Set([
    'write', 'edit', 'multi_edit', 'write_file', 'edit_file',
    'replace_file_content', 'multi_replace_file_content', 'patch', 'apply_patch',
    'doc_save_workspace', 'terminal_write_file',
]);
const FILE_READ_TOOLS = new Set(['read', 'read_file', 'view_file']);
const SHELL_TOOLS = new Set(['bash', 'shell', 'exec', 'run_command', 'sessivra_term_exec']);
const storedPolicySchema = z.object({
    provenance: skillProvenance.optional(),
    functionalKind: skillFunctionalKind.optional(),
    exposure: skillExposureMode.optional(),
    boundWorkspaces: z.array(z.string()).max(16).optional(),
    workspaceMarkers: z.array(z.string()).max(16).optional(),
    scopePaths: z.array(z.string()).max(16).optional(),
    upstreamUrl: z.string().max(600).optional(),
    baselineDigest: z.string().max(128).optional(),
    reviewWindowDays: z.number().int().min(1).max(365).optional(),
    rubricItems: z.array(z.string()).max(10).optional(),
    createdAt: z.number().int().nonnegative().optional(),
}).strict();
const storedUpstreamCheckSchema = z.object({
    url: z.string().max(600),
    status: z.enum(['unknown', 'up-to-date', 'update-available', 'diverged', 'error']),
    checkedAt: z.number().int().nonnegative().optional(),
    remoteDigest: z.string().max(128).optional(),
    baselineDigest: z.string().max(128).optional(),
    localModified: z.boolean().optional(),
    error: z.string().max(300).optional(),
}).strict();
const storedTelemetrySchema = z.object({
    gateBlocks: z.number().int().nonnegative().default(0),
    postInjections: z.number().int().nonnegative().default(0),
    lastUsedAt: z.number().int().nonnegative().optional(),
}).strict();
const storedTaskContractSchema = z.object({
    taskId: z.string().max(160),
    assigneeId: z.string().max(256),
    cwd: z.string().max(500).optional(),
    category: skillTaskCategory,
    requiredSkills: z.array(z.string().max(160)).max(16),
    rubricItems: z.array(z.string().max(300)).max(16),
    updatedAt: z.number().int().nonnegative(),
}).strict();
const ownGet = (record, key) => record && Object.hasOwn(record, key) ? record[key] : undefined;
const governanceStateSchema = z.object({
    maxModelExposed: z.number().int().min(SKILL_NATIVE_BUDGET_MIN).max(SKILL_NATIVE_BUDGET_MAX).default(SKILL_NATIVE_BUDGET_DEFAULT),
    policies: z.record(z.string(), storedPolicySchema).default(() => ({})),
    customBindings: z.array(skillActionBinding).max(64).default(() => []),
    builtinOverrides: z.record(z.string(), skillActionBinding).default(() => ({})),
    upstreamChecks: z.record(z.string(), storedUpstreamCheckSchema).default(() => ({})),
    telemetry: z.record(z.string(), storedTelemetrySchema).default(() => ({})),
    pinnedHubTabs: z.array(hubTabId).max(6).default(() => []),
    baselineInitialized: z.boolean().default(false),
    knownGlobalSkills: z.array(z.string()).max(1024).default(() => []),
    taskContracts: z.record(z.string(), storedTaskContractSchema).default(() => ({})),
}).strict();
const governanceDomainSpec = defineDomain({
    name: 'dsh_sessivra_skill_governance',
    version: 1,
    tables: {},
    global: {
        schema: governanceStateSchema,
        initial: {
            maxModelExposed: SKILL_NATIVE_BUDGET_DEFAULT,
            policies: {},
            customBindings: [],
            builtinOverrides: {},
            upstreamChecks: {},
            telemetry: {},
            pinnedHubTabs: [],
            baselineInitialized: false,
            knownGlobalSkills: [],
            taskContracts: {},
        },
    },
});
const BUILTIN_BINDINGS = [
    {
        id: 'builtin-frontend-mwg',
        name: '修改前端文件 (.tsx/.css) 前加载 modern-web-guidance',
        enabled: true,
        enforcement: 'pre-deny',
        trigger: {
            toolKind: 'file-write',
            pathGlobs: ['*.tsx', '*.css'],
            taskCategories: ['frontend'],
        },
        requiredSkills: ['modern-web-guidance'],
        satisfiedByCommandSubstring: 'modern-web-guidance',
        injectSummary: '修改 .tsx/.css 前先通过 modern-web-guidance 查询对应规范，并在回复末尾说明所应用的规则。',
        builtin: true,
    },
    {
        id: 'builtin-frontend-ui-rubric',
        name: '前端界面与无障碍检查',
        enabled: true,
        enforcement: 'post-inject',
        trigger: {
            toolKind: 'file-write',
            pathGlobs: ['*.tsx', '*.css'],
            taskCategories: ['frontend'],
        },
        requiredSkills: ['ui-ux-pro-max'],
        injectSummary: [
            '[前端界面检查项]',
            '1. 优先复用 @deepseek-ai/dsh-client-ui-primitives 与 --dsw-alias-* 主题变量，禁止在组件内硬编码破坏亮暗主题的纯色 hex。',
            '2. 表单输入/选择框必须有显式关联 <label htmlFor> 与清晰 :focus-visible 焦点环，且不在输入中触发干扰性报错。',
            '3. Tablist 保持单行可滚动（arrow key 切换）且用 border 指示选中；表格使用语义 <table>/<th>/<th scope> 并支持容器宽度自适应。',
            '4. 状态与校验反馈使用 role="status" / role="alert"，纯图标按钮必带准确 aria-label，空态/加载态/禁用态完备。',
        ].join('\n'),
        builtin: true,
    },
    {
        id: 'builtin-terminal-ops',
        name: '终端与凭据安全检查',
        enabled: true,
        enforcement: 'post-inject',
        trigger: {
            toolKind: 'tool-name',
            toolPatterns: ['sessivra_term_*'],
        },
        requiredSkills: [],
        injectSummary: [
            '[终端安全要求]',
            '- 严禁将密码、SSH 私钥或口令明文写入聊天上下文或记忆库，凭据仅经宿主保险箱与 SSH_ASKPASS 鉴权。',
            '- 长任务执行需区分 running / waiting-input / completed，人工独占模式下禁止强行注入命令。',
        ].join('\n'),
        builtin: true,
    },
];
const DEFAULT_CAPABILITY_RUBRICS = {
    'ui-ux-pro-max': [
        '对比度 >= 4.5:1 且保留 :focus-visible 焦点轮廓与纯图标 aria-label',
        '复用宿主 --dsw-alias-* 语义色与 primitives 组件，避免组件内硬编码颜色',
        '表格与筛选标签组支持窄容器自适应与换行，不出现横向溢出截断',
    ],
    ponytail: [
        '仅作完成整个任务所需的最小工作改动，复用现有辅助函数与类型定义',
        '非平凡新逻辑必须保留最小化单测或断言验证，不省略边界校验与错误处理',
    ],
    caveman: [
        '先给结论与动作，裁剪寒暄与空话，保留所有文件路径、命令、错误码与数字原文',
    ],
};
const DISTILLED_MARKERS = new Set([
    'enterprise-prototype-align',
    'self-rationalization-guard',
    'skill-architect',
    'skill-evidence-distill',
    'trace-to-skill',
    'memory-type-system',
    'smart-memory-guard',
    'execution-state-schema',
    'skill-state-execution',
    'wikiskill',
    'wikiskill-evolve',
]);
const PROJECT_SPECIFIC_MARKERS = {
    'enterprise-prototype-align': ['元聚邻', 'enterprise-prototype', 'prototype-align'],
};
const CAPABILITY_NAME_HINTS = new Set([
    'ponytail',
    'caveman',
    'ui-ux-pro-max',
    'writing-for-agents',
    'writing-beats',
    'writing-fragments',
    'writing-shape',
    'codebase-design',
    'improve-codebase-architecture',
]);
function normalizePathSlashes(raw) {
    return raw.replace(/\\/gu, '/').replace(/\/+$/u, '');
}
function normalizeForCompare(raw) {
    const norm = normalizePathSlashes(raw);
    return process.platform === 'win32' ? norm.toLowerCase() : norm;
}
function isWithinDir(root, target) {
    const rel = relative(normalizePathSlashes(root), normalizePathSlashes(target));
    return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`) && !rel.startsWith('../'));
}
function parseFrontmatter(raw) {
    const normalized = raw.replace(/\r\n/gu, '\n');
    if (!normalized.startsWith('---\n')) {
        return { meta: {}, body: normalized };
    }
    const endIdx = normalized.indexOf('\n---\n', 4);
    const altEnd = endIdx >= 0 ? endIdx : normalized.indexOf('\n---', 4);
    if (altEnd < 0)
        return { meta: {}, body: normalized };
    const headerBlock = normalized.slice(4, altEnd);
    const body = normalized.slice(altEnd + 4).replace(/^\n+/u, '');
    const meta = {};
    const lines = headerBlock.split('\n');
    let currentKey = null;
    let blockMode = null;
    let buffer = [];
    const flush = () => {
        if (currentKey) {
            const joined = blockMode === 'literal' ? buffer.join('\n') : buffer.join(' ');
            meta[currentKey] = joined.trim().replace(/^["']|["']$/gu, '');
        }
        currentKey = null;
        blockMode = null;
        buffer = [];
    };
    for (const line of lines) {
        if (/^[a-zA-Z0-9_-]+\s*:/u.test(line)) {
            flush();
            const colon = line.indexOf(':');
            currentKey = line.slice(0, colon).trim();
            const rest = line.slice(colon + 1).trim();
            if (rest === '>' || rest === '>-') {
                blockMode = 'folded';
            }
            else if (rest === '|' || rest === '|-') {
                blockMode = 'literal';
            }
            else if (rest) {
                meta[currentKey] = rest.replace(/^["']|["']$/gu, '');
                currentKey = null;
            }
        }
        else if (currentKey && (/^\s+/u.test(line) || line === '')) {
            buffer.push(line.trim());
        }
    }
    flush();
    return { meta, body };
}
async function readSkillFile(filePath, fallbackName) {
    try {
        const [raw, info] = await Promise.all([
            readFile(filePath, 'utf8'),
            stat(filePath).catch(() => null),
        ]);
        const normalized = raw.replace(/\r\n/gu, '\n');
        const { meta, body } = parseFrontmatter(normalized);
        const name = (meta.name || fallbackName).trim();
        const description = (meta.description || body.split('\n').find(l => l.trim() && !l.startsWith('#')) || name).trim();
        const provRaw = meta.provenance?.trim();
        const kindRaw = meta.kind?.trim();
        const upstreamRaw = [meta.upstream, meta.upstreamUrl, meta['upstream-url'], meta.source, meta.url, meta.repository]
            .find(v => typeof v === 'string' && /^https?:\/\//iu.test(v.trim()));
        return {
            name,
            description,
            ...(meta['when-to-use'] || meta.whenToUse ? { whenToUse: meta['when-to-use'] || meta.whenToUse } : {}),
            ...(upstreamRaw ? { upstreamUrl: upstreamRaw.trim() } : {}),
            ...(provRaw === 'bundled' || provRaw === 'external' || provRaw === 'self-distilled' ? { provenance: provRaw } : {}),
            ...(kindRaw === 'operational' || kindRaw === 'capability' ? { kind: kindRaw } : {}),
            body,
            lineCount: normalized.split('\n').length,
            contentDigest: createHash('sha256').update(normalized, 'utf8').digest('hex'),
            ...(info ? { createdAt: Math.round(Math.min(info.birthtimeMs || info.mtimeMs, info.mtimeMs)) } : {}),
        };
    }
    catch {
        return null;
    }
}
function normalizeGitRemoteUrl(rawUrl) {
    const trimmed = rawUrl.trim();
    if (!trimmed)
        return undefined;
    if (/^https?:\/\//iu.test(trimmed))
        return trimmed.replace(/\.git$/iu, '');
    const ssh = /^git@([^:]+):(.+?)(?:\.git)?$/u.exec(trimmed);
    if (ssh?.[1] && ssh?.[2])
        return `https://${ssh[1]}/${ssh[2]}`;
    return undefined;
}
async function readGitOriginUrl(skillDir) {
    const cfg = await readFile(join(skillDir, '.git', 'config'), 'utf8').catch(() => '');
    if (!cfg)
        return undefined;
    const section = /\[remote\s+"origin"\]([\s\S]*?)(?:\n\[|$)/u.exec(cfg);
    const block = section?.[1] ?? cfg;
    const match = /^\s*url\s*=\s*(.+)$/mu.exec(block);
    return match?.[1] ? normalizeGitRemoteUrl(match[1]) : undefined;
}
const gitTrackedCache = new Map();
async function isGitTrackedFile(skillDir, skillPath) {
    const cached = gitTrackedCache.get(skillPath);
    if (cached !== undefined)
        return cached;
    try {
        await execFileAsync('git', ['-C', skillDir, 'ls-files', '--error-unmatch', basename(skillPath)], { timeout: 1500 });
        gitTrackedCache.set(skillPath, true);
        return true;
    }
    catch {
        gitTrackedCache.set(skillPath, false);
        return false;
    }
}
async function inspectSkillDirectory(skillDir, skillPath, isProjectLocal) {
    const entries = await readdir(skillDir, { withFileTypes: true }).catch(() => []);
    let isGitRepo = false;
    let hasCompanionFiles = false;
    for (const item of entries) {
        if (item.name === '.git') {
            isGitRepo = true;
            continue;
        }
        if (item.name === 'SKILL.md' || item.name === 'SKILL.routed.md')
            continue;
        hasCompanionFiles = true;
    }
    const [gitOriginUrl, gitTracked] = await Promise.all([
        isGitRepo ? readGitOriginUrl(skillDir) : Promise.resolve(undefined),
        isProjectLocal ? isGitTrackedFile(skillDir, skillPath) : Promise.resolve(false),
    ]);
    return { isGitRepo, hasCompanionFiles, gitTracked, ...(gitOriginUrl ? { gitOriginUrl } : {}) };
}
async function scanSkillDir(dir, sourceLabel, isProjectLocal) {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    const out = [];
    for (const entry of entries) {
        if (!entry.isDirectory() && !entry.isSymbolicLink())
            continue;
        if (entry.name.startsWith('.'))
            continue;
        const skillDir = join(dir, entry.name);
        const skillPath = join(skillDir, 'SKILL.md');
        const parsed = await readSkillFile(skillPath, entry.name);
        if (!parsed)
            continue;
        const meta = await inspectSkillDirectory(skillDir, skillPath, isProjectLocal);
        out.push({
            folderName: entry.name,
            path: skillPath,
            dir: skillDir,
            parsed,
            location: {
                path: skillPath,
                dir: skillDir,
                source: sourceLabel,
                isProjectLocal,
                gitTracked: meta.gitTracked,
                hasCompanionFiles: meta.hasCompanionFiles,
                isGitRepo: meta.isGitRepo,
            },
            ...(meta.gitOriginUrl ? { gitOriginUrl: meta.gitOriginUrl } : {}),
        });
    }
    return out;
}
function buildUnifiedDiff(leftLabel, leftText, rightLabel, rightText) {
    const a = leftText.replace(/\r\n/gu, '\n').split('\n');
    const b = rightText.replace(/\r\n/gu, '\n').split('\n');
    if (a.length === b.length && a.every((line, i) => line === b[i])) {
        return `--- ${leftLabel}\n+++ ${rightLabel}\n(无内容差异)`;
    }
    const n = Math.min(a.length, 400);
    const m = Math.min(b.length, 400);
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i -= 1) {
        for (let j = m - 1; j >= 0; j -= 1) {
            dp[i][j] = a[i] === b[j] ? (dp[i + 1][j + 1] + 1) : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }
    const ops = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
        if (a[i] === b[j]) {
            ops.push({ kind: ' ', line: a[i] });
            i += 1;
            j += 1;
        }
        else if (dp[i + 1][j] >= dp[i][j + 1]) {
            ops.push({ kind: '-', line: a[i] });
            i += 1;
        }
        else {
            ops.push({ kind: '+', line: b[j] });
            j += 1;
        }
    }
    while (i < n)
        ops.push({ kind: '-', line: a[i++] });
    while (j < m)
        ops.push({ kind: '+', line: b[j++] });
    const out = [`--- ${leftLabel}`, `+++ ${rightLabel}`];
    let idx = 0;
    while (idx < ops.length) {
        if (ops[idx].kind === ' ') {
            idx += 1;
            continue;
        }
        const start = Math.max(0, idx - 2);
        let end = idx;
        while (end < ops.length && ops.slice(end, end + 4).some(o => o.kind !== ' ')) {
            end += 1;
        }
        const stop = Math.min(ops.length, end + 2);
        out.push(`@@ -${start + 1} +${start + 1} @@`);
        for (let k = start; k < stop; k += 1) {
            const op = ops[k];
            out.push(`${op.kind} ${op.line}`);
        }
        idx = stop;
        if (out.length > 180) {
            out.push('... (差异过长已截断)');
            break;
        }
    }
    return out.join('\n');
}
function extractHeuristicRubricItems(body, fallbackDescription) {
    const lines = body.replace(/\r\n/gu, '\n').split('\n');
    const candidates = [];
    const imperativeRe = /\b(do|don't|never|must|always|avoid|prefer|ensure|use)\b|禁止|严禁|必须|优先|避免|确保|不要/iu;
    for (const raw of lines) {
        const line = raw.trim().replace(/^[-*+]\s+|^\d+\.\s+|^#+\s+/u, '').replace(/\*\*/gu, '').replace(/`/gu, '').trim();
        if (!line || line.length < 8 || line.length > 180)
            continue;
        if (line.startsWith('```') || line.startsWith('---') || line.startsWith('|'))
            continue;
        if (imperativeRe.test(line)) {
            candidates.push(line.slice(0, 160));
        }
    }
    const unique = [...new Set(candidates)].slice(0, 7);
    if (unique.length >= 2)
        return unique;
    for (const raw of lines) {
        const line = raw.trim().replace(/^[-*+]\s+|^\d+\.\s+/u, '').replace(/\*\*/gu, '').trim();
        if (line.length >= 10 && line.length <= 160 && !line.startsWith('#') && !line.startsWith('```') && !unique.includes(line)) {
            unique.push(line);
        }
        if (unique.length >= 5)
            break;
    }
    if (!unique.length && fallbackDescription.trim()) {
        unique.push(fallbackDescription.trim().slice(0, 160));
    }
    return unique.slice(0, 7);
}
const HEURISTIC_FILE_PATTERNS = [
    { pattern: /\bmanifest\.json\b|chrome\.runtime|content_scripts/iu, globs: ['manifest.json'], label: 'Chrome 扩展清单' },
    { pattern: /\bfirestore\.rules\b/iu, globs: ['firestore.rules'], label: 'Firestore 安全规则' },
    { pattern: /\bDockerfile\b|docker-compose\.ya?ml/iu, globs: ['Dockerfile', 'docker-compose.yml'], label: '容器配置' },
    { pattern: /\.sql\b|\bmigration\b|\bschema\.prisma\b/iu, globs: ['*.sql', '*.prisma'], label: '数据库脚本与模型' },
    { pattern: /\.proto\b/iu, globs: ['*.proto'], label: 'Protobuf 接口定义' },
    { pattern: /\.github\/workflows/iu, globs: ['.github/workflows/*.yml'], label: 'GitHub Actions 工作流' },
];
function unquoteString(value) {
    if (value.length >= 2 && ((value[0] === '"' && value.at(-1) === '"') || (value[0] === '\'' && value.at(-1) === '\''))) {
        return value.slice(1, -1);
    }
    return value;
}
function asObject(value) {
    if (value && typeof value === 'object' && !Array.isArray(value))
        return value;
    if (typeof value === 'string' && value.trim()) {
        try {
            const parsed = JSON.parse(value);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
                return parsed;
        }
        catch {
            return {};
        }
    }
    return {};
}
function extractTargetPaths(args) {
    const obj = asObject(args);
    const candidates = [
        obj.Path, obj.path, obj.filePath, obj.AbsolutePath, obj.TargetFile,
        obj.target_file, obj.file_path, obj.filename,
    ];
    const paths = [];
    for (const item of candidates) {
        if (typeof item === 'string' && item.trim()) {
            paths.push(normalizePathSlashes(unquoteString(item.trim())));
        }
    }
    if (Array.isArray(obj.files)) {
        for (const item of obj.files) {
            if (typeof item === 'string' && item.trim()) {
                paths.push(normalizePathSlashes(unquoteString(item.trim())));
            }
        }
    }
    return paths;
}
function extractCommandText(args) {
    const obj = asObject(args);
    const raw = obj.CommandLine ?? obj.command ?? obj.cmd ?? obj.script ?? '';
    return typeof raw === 'string' ? raw : '';
}
function classifyToolCall(toolName, args) {
    const lower = toolName.toLowerCase();
    const targetPaths = extractTargetPaths(args);
    const commandText = extractCommandText(args);
    const obj = asObject(args);
    let mcpServer = '';
    if (lower === 'call_mcp_tool') {
        mcpServer = typeof obj.ServerName === 'string' ? obj.ServerName : '';
    }
    else if (lower.startsWith('mcp__')) {
        mcpServer = lower.split('__')[1] ?? '';
    }
    else if (lower.startsWith('mcp_')) {
        mcpServer = lower.split('_')[1] ?? '';
    }
    let toolKind = 'tool-name';
    if (FILE_WRITE_TOOLS.has(lower))
        toolKind = 'file-write';
    else if (FILE_READ_TOOLS.has(lower))
        toolKind = 'file-read';
    else if (SHELL_TOOLS.has(lower))
        toolKind = 'shell';
    else if (mcpServer)
        toolKind = 'mcp';
    return { toolKind, toolName, targetPaths, commandText, mcpServer };
}
function shouldSkipTargetPath(rawPath) {
    const lower = `/${normalizePathSlashes(rawPath).toLowerCase()}`;
    return SKIP_UI_PATH_PARTS.some(part => lower.includes(part));
}
function matchesSingleGlob(filePath, glob) {
    const normFile = normalizePathSlashes(filePath).toLowerCase();
    const normGlob = normalizePathSlashes(glob).toLowerCase().replace(/^\.\//u, '');
    if (!normGlob)
        return false;
    if (normGlob.startsWith('*.')) {
        return normFile.endsWith(normGlob.slice(1));
    }
    const escaped = normGlob
        .replace(/[.+^${}()|[\]\\]/gu, '\\$&')
        .replace(/\*\*/gu, '.*')
        .replace(/\*/gu, '[^/]*');
    const re = new RegExp(`(?:^|/)${escaped}$`, 'iu');
    return re.test(normFile);
}
function matchesPathGlobs(targetPaths, pathGlobs) {
    if (!pathGlobs?.length)
        return true;
    if (!targetPaths.length)
        return false;
    for (const path of targetPaths) {
        if (shouldSkipTargetPath(path))
            continue;
        for (const glob of pathGlobs) {
            if (matchesSingleGlob(path, glob))
                return true;
        }
    }
    return false;
}
function matchesToolPatterns(toolName, mcpServer, patterns) {
    if (!patterns?.length)
        return true;
    const lowerTool = toolName.toLowerCase();
    const lowerMcp = mcpServer.toLowerCase();
    for (const pat of patterns) {
        const norm = pat.trim().toLowerCase();
        if (!norm)
            continue;
        if (norm.endsWith('*')) {
            const prefix = norm.slice(0, -1);
            if (lowerTool.startsWith(prefix) || (lowerMcp && lowerMcp.startsWith(prefix)))
                return true;
        }
        else if (lowerTool === norm || (lowerMcp && lowerMcp === norm)) {
            return true;
        }
    }
    return false;
}
function bindingMatchesExecution(binding, call) {
    if (!binding.enabled)
        return false;
    const { trigger } = binding;
    if (trigger.toolKind === 'tool-name') {
        if (!matchesToolPatterns(call.toolName, call.mcpServer, trigger.toolPatterns))
            return false;
    }
    else if (trigger.toolKind !== call.toolKind) {
        return false;
    }
    if (trigger.pathGlobs?.length && !matchesPathGlobs(call.targetPaths, trigger.pathGlobs))
        return false;
    if (trigger.toolPatterns?.length && trigger.toolKind !== 'tool-name') {
        if (!matchesToolPatterns(call.toolName, call.mcpServer, trigger.toolPatterns))
            return false;
    }
    if (trigger.commandPattern) {
        try {
            if (!new RegExp(trigger.commandPattern, 'i').test(call.commandText))
                return false;
        }
        catch {
            if (!call.commandText.toLowerCase().includes(trigger.commandPattern.toLowerCase()))
                return false;
        }
    }
    return true;
}
function normalizeToken(token) {
    return token
        .replace(/evaluator$/u, 'evaluate')
        .replace(/auditor$/u, 'audit')
        .replace(/review$/u, 'audit')
        .replace(/evolve$/u, '')
        .replace(/schema$/u, '')
        .replace(/guard$/u, '');
}
function nameSignature(name) {
    const tokens = name
        .toLowerCase()
        .split('-')
        .map(normalizeToken)
        .filter(t => t && t !== 'skill');
    return [...new Set(tokens)].sort().join('-');
}
function descriptionTokens(text) {
    const words = text.toLowerCase().match(/[a-z0-9\u4e00-\u9fff]{2,}/gu) ?? [];
    return new Set(words.filter(w => w !== 'the' && w !== 'and' && w !== 'for' && w !== 'with' && w !== 'use' && w !== 'when'));
}
function jaccardSimilarity(a, b) {
    if (!a.size || !b.size)
        return 0;
    let inter = 0;
    for (const item of a)
        if (b.has(item))
            inter += 1;
    return inter / (a.size + b.size - inter);
}
function computeDuplicateGroups(entries) {
    const bySig = new Map();
    for (const entry of entries) {
        const sig = nameSignature(entry.name);
        if (!sig)
            continue;
        const list = bySig.get(sig) ?? [];
        list.push(entry);
        bySig.set(sig, list);
    }
    const groups = [];
    const similarMap = new Map();
    const link = (a, b) => {
        if (a === b)
            return;
        if (!similarMap.has(a))
            similarMap.set(a, new Set());
        if (!similarMap.has(b))
            similarMap.set(b, new Set());
        similarMap.get(a).add(b);
        similarMap.get(b).add(a);
    };
    for (const [sig, items] of bySig.entries()) {
        if (items.length < 2)
            continue;
        const names = items.map(i => i.name).sort();
        groups.push({
            key: `name:${sig}`,
            skills: names,
            reason: '名称相近',
        });
        for (const a of names)
            for (const b of names)
                link(a, b);
    }
    // Also check high-overlap prefix pairs (e.g. X and X-evolve or shared prefix >= 2 tokens with >= 0.55 description overlap)
    const descCache = new Map(entries.map(e => [e.name, descriptionTokens(`${e.name} ${e.description}`)]));
    for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
            const left = entries[i];
            const right = entries[j];
            if (similarMap.get(left.name)?.has(right.name))
                continue;
            const prefixMatch = left.name.startsWith(`${right.name}-`) || right.name.startsWith(`${left.name}-`);
            const sim = jaccardSimilarity(descCache.get(left.name), descCache.get(right.name));
            if ((prefixMatch && sim >= 0.35) || sim >= 0.65) {
                link(left.name, right.name);
                groups.push({
                    key: `sim:${[left.name, right.name].sort().join('+')}`,
                    skills: [left.name, right.name].sort(),
                    reason: prefixMatch ? '名称与描述相近' : `描述相似度 ${(sim * 100).toFixed(0)}%`,
                });
            }
        }
    }
    return {
        groups,
        similarMap: new Map([...similarMap.entries()].map(([k, v]) => [k, [...v].sort()])),
    };
}
function isPrivateOrLoopbackHost(hostname) {
    const lower = hostname.toLowerCase().replace(/^\[|\]$/gu, '');
    if (lower === 'localhost' || lower.endsWith('.local') || lower.endsWith('.internal'))
        return true;
    const ipKind = isIP(lower);
    if (ipKind === 4) {
        const parts = lower.split('.').map(Number);
        const a = parts[0] ?? 0;
        const b = parts[1] ?? 0;
        if (a === 0 || a === 10 || a === 127)
            return true;
        if (a === 169 && b === 254)
            return true;
        if (a === 172 && b >= 16 && b <= 31)
            return true;
        if (a === 192 && b === 168)
            return true;
        if (a === 100 && b >= 64 && b <= 127)
            return true;
    }
    else if (ipKind === 6) {
        if (lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80'))
            return true;
    }
    return false;
}
export function normalizeUpstreamUrl(rawUrl, allowLoopbackForTest = false) {
    const trimmed = rawUrl.trim();
    let parsed;
    try {
        parsed = new URL(trimmed);
    }
    catch {
        throw new Error('SKILL_UPSTREAM_INVALID_URL');
    }
    if (parsed.username || parsed.password)
        throw new Error('SKILL_UPSTREAM_INVALID_URL');
    const isLoopbackTest = allowLoopbackForTest && (parsed.hostname === '127.0.0.1' || parsed.hostname === '::1' || parsed.hostname === 'localhost');
    if (parsed.protocol !== 'https:' && !(isLoopbackTest && parsed.protocol === 'http:')) {
        throw new Error('SKILL_UPSTREAM_INVALID_URL');
    }
    if (!isLoopbackTest && isPrivateOrLoopbackHost(parsed.hostname)) {
        throw new Error('SKILL_UPSTREAM_INVALID_URL');
    }
    if (parsed.hostname === 'github.com') {
        const match = /^\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/u.exec(parsed.pathname);
        if (match) {
            return `https://raw.githubusercontent.com/${match[1]}/${match[2]}/${match[3]}/${match[4]}`;
        }
    }
    return parsed.toString();
}
function scanSessionEventsForAudit(events, rejected) {
    const stats = new Map();
    const ensure = (name) => {
        let row = stats.get(name);
        if (!row) {
            row = { exposures: 0, explicit: 0, loads: 0, reworks: 0 };
            stats.set(name, row);
        }
        return row;
    };
    const exposedInSession = new Set();
    const loadedInSession = new Set();
    const loadedInTurn = new Set();
    let currentTurn = -1;
    let userTurnCountSinceLoad = 0;
    for (const event of events) {
        if (event.type === 'turn/start') {
            currentTurn = event.data.turn;
            loadedInTurn.clear();
        }
        else if (event.type === 'user/message') {
            const src = event.data.source;
            if (src.kind === 'skill-catalog' && Array.isArray(src.entries)) {
                for (const item of src.entries) {
                    if (typeof item?.name === 'string' && !exposedInSession.has(item.name)) {
                        exposedInSession.add(item.name);
                        ensure(item.name).exposures += 1;
                    }
                }
            }
            else if (src.kind === 'skill-invocation' && typeof src.name === 'string') {
                const row = ensure(src.name);
                row.explicit += 1;
                row.lastUsedAt = Math.max(row.lastUsedAt ?? 0, event.time);
                loadedInSession.add(src.name);
                loadedInTurn.add(src.name);
                userTurnCountSinceLoad = 0;
            }
            else if (src.kind === 'user') {
                const text = event.data.content
                    .flatMap(b => b.type === 'text' ? [b.text] : [])
                    .join('\n')
                    .toLowerCase();
                if (loadedInSession.size > 0 && userTurnCountSinceLoad < 2 && /不对|重做|重新|搞错|不要|没遵守|漏了|wrong|redo|missed/iu.test(text)) {
                    for (const skillName of loadedInSession) {
                        ensure(skillName).reworks += 1;
                    }
                }
                userTurnCountSinceLoad += 1;
            }
        }
        else if (event.type === 'tool/call' && event.data.name === 'skill') {
            const parsed = asObject(event.data.arguments);
            if (typeof parsed.name === 'string' && parsed.name.trim()) {
                const skillName = parsed.name.trim();
                const row = ensure(skillName);
                row.loads += 1;
                row.lastUsedAt = Math.max(row.lastUsedAt ?? 0, event.time);
                loadedInSession.add(skillName);
                loadedInTurn.add(skillName);
                userTurnCountSinceLoad = 0;
            }
        }
        else if (event.type === 'tool/call' && FILE_READ_TOOLS.has(event.data.name.toLowerCase())) {
            const paths = extractTargetPaths(event.data.arguments);
            for (const p of paths) {
                const m = /[/\\]skills[/\\]([a-z0-9-]+)[/\\]SKILL(?:\.routed)?\.md$/iu.exec(p);
                if (m?.[1]) {
                    const skillName = m[1];
                    const row = ensure(skillName);
                    row.loads += 1;
                    row.lastUsedAt = Math.max(row.lastUsedAt ?? 0, event.time);
                    loadedInSession.add(skillName);
                    loadedInTurn.add(skillName);
                    userTurnCountSinceLoad = 0;
                }
            }
        }
        void currentTurn;
    }
    if (rejected) {
        for (const skillName of loadedInSession) {
            ensure(skillName).reworks += 1;
        }
    }
    return stats;
}
function sessionSatisfiedSkills(events) {
    const skills = new Set();
    const commands = [];
    const failedCallIds = new Set();
    let usedContractTool = false;
    for (const event of events) {
        if (event.type === 'tool/result' && event.data.message.isError) {
            failedCallIds.add(event.data.message.toolCallId);
        }
    }
    for (const event of events) {
        if (event.type === 'user/message') {
            const src = event.data.source;
            if (src.kind === 'skill-invocation' && typeof src.name === 'string') {
                skills.add(src.name);
            }
        }
        else if (event.type === 'tool/call') {
            if (failedCallIds.has(event.data.callId))
                continue;
            const tname = event.data.name.toLowerCase();
            if (tname === 'skill') {
                const parsed = asObject(event.data.arguments);
                if (typeof parsed.name === 'string' && parsed.name.trim())
                    skills.add(parsed.name.trim());
            }
            else if (tname === 'session_skill_contract') {
                usedContractTool = true;
            }
            else if (FILE_READ_TOOLS.has(tname)) {
                for (const p of extractTargetPaths(event.data.arguments)) {
                    const m = /[/\\]skills[/\\]([a-z0-9-]+)[/\\]SKILL(?:\.routed)?\.md$/iu.exec(p);
                    if (m?.[1])
                        skills.add(m[1]);
                }
            }
            else if (SHELL_TOOLS.has(tname)) {
                const cmd = extractCommandText(event.data.arguments);
                if (cmd)
                    commands.push(cmd.toLowerCase());
            }
        }
    }
    return { skills, commands, usedContractTool };
}
function inferPromptExtensions(prompt) {
    const out = [];
    const lower = prompt.toLowerCase();
    if (/\btsx\b|\.tsx|react|组件|前端|界面|页面|弹窗|表格|样式|css\b/u.test(lower)) {
        out.push('src/component.tsx', 'src/style.css');
    }
    if (/终端|ssh|sessivra_term/u.test(lower)) {
        out.push('src/terminal.ts');
    }
    return out;
}
export async function installSkillGovernance(ctx, deps) {
    const domain = await ctx.storageDomain.open(governanceDomainSpec);
    let writes = Promise.resolve();
    const enqueue = (work) => {
        const saved = writes.then(work);
        writes = saved.catch(() => { });
        return saved;
    };
    ctx.effect(() => async () => {
        await writes;
        await domain.close();
    });
    const state = () => domain.global.get();
    const saveState = (next) => enqueue(() => persistWithContentionRetry(() => domain.global.set(next)));
    const rawLookupOptions = new WeakSet();
    const injectedPerSession = new WeakMap();
    const runtimeSatisfiedPerSession = new WeakMap();
    let invalidateRegistry;
    const sessionExemptBindings = new Map();
    const mutedProposalSessions = new Set();
    const sessionReceiptsMap = new Map();
    const turnStrikesMap = new Map();
    const lastCapabilityTouch = new Map();
    const proposedTurns = new Set();
    const quarantineDirRoot = deps.quarantineDir ?? join(resolveDshHome(), 'sessivra-quarantine');
    const getReceipt = (sessionId, turn) => {
        let byTurn = sessionReceiptsMap.get(sessionId);
        if (!byTurn) {
            byTurn = new Map();
            sessionReceiptsMap.set(sessionId, byTurn);
        }
        let rec = byTurn.get(turn);
        if (!rec) {
            rec = {
                turn,
                loadedSkills: [],
                gateBlocks: [],
                autoExemptedBindings: [],
                postRubrics: [],
                cliViolations: [],
                updatedAt: Date.now(),
            };
            byTurn.set(turn, rec);
        }
        rec.updatedAt = Date.now();
        return rec;
    };
    const currentTurnOf = (agent) => {
        let turn = 0;
        for (const ev of agent.session.snapshotEvents()) {
            if (ev.type === 'turn/start')
                turn = ev.data.turn;
        }
        return turn > 0 ? turn : 1;
    };
    const isForeign = (agent) => {
        if (!agent)
            return false;
        if (managedBySuperagent(agent.session.header))
            return true;
        return deps.isForeign ? deps.isForeign(agent) : false;
    };
    const mergedBindings = () => {
        const s = state();
        const builtins = BUILTIN_BINDINGS.map(b => ownGet(s.builtinOverrides, b.id) ?? b);
        return [...builtins, ...s.customBindings];
    };
    const collectDshRawSkills = async (cwd, signal) => {
        const registry = ctx.get('skills');
        if (!registry)
            return [];
        const lookup = { cwd, signal };
        rawLookupOptions.add(lookup);
        try {
            const snap = await registry.snapshot(lookup);
            return snap.skills;
        }
        catch {
            return [];
        }
    };
    const allowedSkillRootsForWrite = (cwd) => {
        if (deps.skillRoots?.length) {
            return deps.skillRoots.map(r => r.dir);
        }
        const roots = [
            join(resolveDshHome(), 'skills'),
            join(resolveAgentsHome(), 'skills'),
            join(homedir(), '.codex', 'skills'),
        ];
        if (cwd) {
            roots.unshift(join(cwd, '.dsh', 'skills'), join(cwd, '.agents', 'skills'));
        }
        return roots;
    };
    const readWorkspaceContextText = async (cwd) => {
        if (!cwd)
            return '';
        const parts = [cwd, basename(cwd)];
        for (const fname of ['package.json', 'CONTEXT.md', 'AGENTS.md']) {
            const content = await readFile(join(cwd, fname), 'utf8').catch(() => '');
            if (content)
                parts.push(content.slice(0, 4096));
        }
        return parts.join('\n').toLowerCase();
    };
    const discoverSkills = async (cwd, signal) => {
        const map = new Map();
        const ensure = (name, description) => {
            let existing = map.get(name);
            if (!existing) {
                existing = {
                    name,
                    description,
                    sources: new Set(),
                    cliProviders: new Set(),
                    locations: [],
                    isProjectLocal: false,
                    lineCount: 0,
                };
                map.set(name, existing);
            }
            else if (!existing.description && description) {
                existing.description = description;
            }
            return existing;
        };
        const roots = deps.skillRoots?.length
            ? [...deps.skillRoots]
            : [
                ...(cwd ? [
                    { dir: join(cwd, '.dsh', 'skills'), provenanceHint: 'self-distilled', isProjectLocal: true },
                    { dir: join(cwd, '.agents', 'skills'), provenanceHint: 'self-distilled', isProjectLocal: true },
                ] : []),
                { dir: join(resolveDshHome(), 'skills'), provenanceHint: 'self-distilled' },
                { dir: join(resolveAgentsHome(), 'skills'), provenanceHint: 'external' },
                { dir: join(homedir(), '.codex', 'skills'), provenanceHint: 'external' },
            ];
        for (const root of roots) {
            const sourceLabel = root.isProjectLocal ? 'project' : basename(dirname(root.dir)) || 'filesystem';
            const files = await scanSkillDir(root.dir, sourceLabel, Boolean(root.isProjectLocal));
            for (const item of files) {
                const entry = ensure(item.parsed.name, item.parsed.description);
                entry.sources.add(sourceLabel);
                if (!entry.locations.some(l => normalizeForCompare(l.dir) === normalizeForCompare(item.location.dir))) {
                    entry.locations.push(item.location);
                }
                if (!entry.path || root.isProjectLocal) {
                    entry.path = item.path;
                    entry.bodySample = item.parsed.body;
                    entry.lineCount = item.parsed.lineCount;
                    entry.contentDigest = item.parsed.contentDigest;
                    entry.createdAt = item.parsed.createdAt;
                }
                if (item.parsed.whenToUse)
                    entry.whenToUse = item.parsed.whenToUse;
                if (item.parsed.upstreamUrl && !entry.sniffedUpstreamUrl) {
                    entry.sniffedUpstreamUrl = item.parsed.upstreamUrl;
                    entry.sniffedUpstreamKind = 'single-file';
                }
                if (item.gitOriginUrl && !entry.sniffedUpstreamUrl) {
                    entry.sniffedUpstreamUrl = item.gitOriginUrl;
                    entry.sniffedUpstreamKind = 'git-dir';
                }
                if (root.isProjectLocal)
                    entry.isProjectLocal = true;
                if (item.parsed.provenance)
                    entry.provenanceHint = item.parsed.provenance;
                else if (!entry.provenanceHint && root.provenanceHint)
                    entry.provenanceHint = root.provenanceHint;
                if (item.parsed.kind)
                    entry.kindHint = item.parsed.kind;
            }
        }
        const dshSkills = await collectDshRawSkills(cwd, signal);
        for (const skill of dshSkills) {
            if (skill.provider === 'sessivra-skill-governance')
                continue;
            const entry = ensure(skill.name, skill.description);
            entry.sources.add(`dsh:${skill.source}`);
            entry.dshSkill = skill;
            if (skill.source === 'project-dsh' || skill.source === 'project-agents') {
                entry.isProjectLocal = true;
            }
            if (!entry.path && skill.path) {
                entry.path = skill.path;
                const parsed = await readSkillFile(skill.path, skill.name);
                if (parsed) {
                    entry.bodySample = parsed.body;
                    entry.lineCount = parsed.lineCount;
                    entry.contentDigest = parsed.contentDigest;
                    entry.createdAt = parsed.createdAt;
                    if (parsed.provenance)
                        entry.provenanceHint = parsed.provenance;
                    if (parsed.kind)
                        entry.kindHint = parsed.kind;
                    if (parsed.upstreamUrl && !entry.sniffedUpstreamUrl) {
                        entry.sniffedUpstreamUrl = parsed.upstreamUrl;
                        entry.sniffedUpstreamKind = 'single-file';
                    }
                }
            }
            if (skill.source === 'bundled')
                entry.provenanceHint = 'bundled';
        }
        for (const detail of deps.localCli.details()) {
            if (!detail.enabled)
                continue;
            for (const cmd of detail.capabilities.commands ?? []) {
                const name = cmd.name.trim();
                if (!name)
                    continue;
                const entry = ensure(name, cmd.description || `${detail.provider} command /${name}`);
                entry.cliProviders.add(detail.provider);
                entry.sources.add(`cli:${detail.provider}`);
                if (!entry.provenanceHint)
                    entry.provenanceHint = 'bundled';
            }
        }
        const discovered = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
        const { groups, similarMap } = computeDuplicateGroups(discovered);
        return { discovered, duplicateGroups: groups, similarMap };
    };
    const evaluateAll = async (cwd, options) => {
        await writes;
        let s = state();
        const { discovered, duplicateGroups, similarMap } = await discoverSkills(cwd, options?.signal);
        // Baseline exemption for existing global skills vs auto-locking newly created self-distilled skills (Q5 & Q12)
        const nonProjectNames = discovered.filter(d => !d.isProjectLocal && d.provenanceHint !== 'bundled').map(d => d.name);
        if (!s.baselineInitialized && (nonProjectNames.length > 0 || options?.sealBaseline)) {
            await saveState({
                ...s,
                baselineInitialized: true,
                knownGlobalSkills: [...new Set([...s.knownGlobalSkills, ...nonProjectNames])].slice(0, 1024),
            });
            s = state();
        }
        else if (s.baselineInitialized && cwd) {
            const knownSet = new Set(s.knownGlobalSkills);
            const addedKnown = [];
            const addedPolicies = {};
            for (const item of discovered) {
                if (knownSet.has(item.name))
                    continue;
                const prov = ownGet(s.policies, item.name)?.provenance
                    ?? item.provenanceHint
                    ?? (DISTILLED_MARKERS.has(item.name) ? 'self-distilled' : 'external');
                if (prov === 'self-distilled' && !item.isProjectLocal && !ownGet(s.policies, item.name)) {
                    addedKnown.push(item.name);
                    addedPolicies[item.name] = {
                        provenance: 'self-distilled',
                        boundWorkspaces: [cwd],
                        createdAt: item.createdAt ?? Date.now(),
                    };
                }
                else {
                    addedKnown.push(item.name);
                }
            }
            if (addedKnown.length) {
                await saveState({
                    ...s,
                    knownGlobalSkills: [...s.knownGlobalSkills, ...addedKnown].slice(0, 1024),
                    policies: { ...s.policies, ...addedPolicies },
                });
                s = state();
            }
        }
        const workspaceText = await readWorkspaceContextText(cwd);
        const allBindings = mergedBindings();
        const gatedSkills = new Set();
        const preDenyRequiredSkills = new Set();
        for (const b of allBindings) {
            if (b.enabled) {
                for (const req of b.requiredSkills) {
                    gatedSkills.add(req);
                    if (b.enforcement === 'pre-deny')
                        preDenyRequiredSkills.add(req);
                }
            }
        }
        // Optional live + persisted session event audit
        const auditAgg = new Map();
        let scannedSessions = 0;
        if (options?.includeAudit) {
            const rejectedIds = deps.rejectedSessions ? deps.rejectedSessions() : new Set();
            const seenIds = new Set();
            const mergeStats = (sessionId, events) => {
                if (seenIds.has(sessionId))
                    return;
                seenIds.add(sessionId);
                scannedSessions += 1;
                const per = scanSessionEventsForAudit(events, rejectedIds.has(sessionId));
                for (const [k, v] of per.entries()) {
                    const cur = auditAgg.get(k) ?? { exposures: 0, explicit: 0, loads: 0, reworks: 0 };
                    cur.exposures += v.exposures;
                    cur.explicit += v.explicit;
                    cur.loads += v.loads;
                    cur.reworks += v.reworks;
                    if (v.lastUsedAt)
                        cur.lastUsedAt = Math.max(cur.lastUsedAt ?? 0, v.lastUsedAt);
                    auditAgg.set(k, cur);
                }
            };
            for (const agent of ctx.agents.list()) {
                if (isForeign(agent))
                    continue;
                mergeStats(agent.id, agent.session.snapshotEvents());
            }
            const queryEngine = ctx.get('sessionQuery');
            if (queryEngine) {
                const listed = await queryEngine.listSessions(options.signal).catch(() => []);
                for (const rec of listed.slice(0, 40)) {
                    const recId = rec.header.id;
                    if (seenIds.has(recId))
                        continue;
                    const obs = await queryEngine.observeSession(recId, { projectionMode: 'none' }).catch(() => null);
                    if (!obs)
                        continue;
                    try {
                        if (!managedBySuperagent(obs.header))
                            mergeStats(recId, obs.events);
                    }
                    finally {
                        obs[Symbol.dispose]();
                    }
                }
            }
        }
        const now = Date.now();
        const prelim = [];
        const bodyByName = new Map();
        for (const item of discovered) {
            if (item.bodySample)
                bodyByName.set(item.name, item.bodySample);
            const stored = s.policies[item.name];
            const provenance = stored?.provenance
                ?? item.provenanceHint
                ?? (DISTILLED_MARKERS.has(item.name) ? 'self-distilled' : 'external');
            const functionalKind = stored?.functionalKind
                ?? item.kindHint
                ?? (CAPABILITY_NAME_HINTS.has(item.name) ? 'capability' : 'operational');
            const exposure = stored?.exposure
                ?? (preDenyRequiredSkills.has(item.name)
                    ? 'always'
                    : (provenance === 'bundled' || functionalKind === 'capability')
                        ? 'tool-gated'
                        : 'workspace-matched');
            const boundWorkspaces = stored?.boundWorkspaces ?? [];
            const workspaceMarkers = stored?.workspaceMarkers ?? [...(PROJECT_SPECIFIC_MARKERS[item.name] ?? [])];
            let workspaceMatches = true;
            if (cwd && boundWorkspaces.length > 0) {
                const normCwd = normalizeForCompare(cwd);
                workspaceMatches = boundWorkspaces.some(bw => {
                    const normBw = normalizeForCompare(bw);
                    return normCwd === normBw || isWithinDir(bw, cwd) || normCwd.includes(normBw);
                });
            }
            if (workspaceMatches && cwd && workspaceMarkers.length > 0) {
                workspaceMatches = workspaceMarkers.some(m => workspaceText.includes(m.toLowerCase()));
            }
            const upstreamCheck = s.upstreamChecks[item.name];
            const upstreamUrl = stored?.upstreamUrl ?? upstreamCheck?.url ?? item.sniffedUpstreamUrl;
            const upstreamKind = item.sniffedUpstreamKind ?? (item.locations.some(l => l.isGitRepo) ? 'git-dir' : 'single-file');
            const baselineDigest = stored?.baselineDigest ?? upstreamCheck?.baselineDigest;
            const upstream = upstreamUrl
                ? {
                    url: upstreamUrl,
                    status: upstreamCheck?.status ?? 'unknown',
                    checkedAt: upstreamCheck?.checkedAt,
                    remoteDigest: upstreamCheck?.remoteDigest,
                    baselineDigest,
                    localModified: Boolean(baselineDigest && item.contentDigest && baselineDigest !== item.contentDigest),
                    error: upstreamCheck?.error,
                }
                : undefined;
            const tel = s.telemetry[item.name];
            const aud = auditAgg.get(item.name);
            const metrics = {
                catalogExposures: aud?.exposures ?? 0,
                explicitInvocations: aud?.explicit ?? 0,
                modelLoads: aud?.loads ?? 0,
                gateBlocks: tel?.gateBlocks ?? 0,
                postInjections: tel?.postInjections ?? 0,
                reworkAfterLoad: aud?.reworks ?? 0,
                lastUsedAt: Math.max(tel?.lastUsedAt ?? 0, aud?.lastUsedAt ?? 0) || undefined,
            };
            const reviewWindowDays = stored?.reviewWindowDays ?? SKILL_REVIEW_WINDOW_DAYS_DEFAULT;
            const ageDays = item.createdAt ? (now - item.createdAt) / 86_400_000 : 0;
            const reviewDue = provenance === 'self-distilled'
                && ageDays >= reviewWindowDays
                && metrics.modelLoads === 0
                && metrics.explicitInvocations === 0;
            const overCapabilityBudget = functionalKind === 'capability' && item.lineCount > CAPABILITY_SKILL_MAX_LINES;
            const rubricItems = stored?.rubricItems?.length
                ? [...stored.rubricItems]
                : [...(DEFAULT_CAPABILITY_RUBRICS[item.name] ?? [])];
            prelim.push({
                name: item.name,
                description: item.description,
                sources: [...item.sources].sort(),
                cliProviders: [...item.cliProviders].sort(),
                ...(item.path ? { path: item.path } : {}),
                ...(item.locations.length ? { locations: item.locations } : {}),
                provenance,
                functionalKind,
                exposure,
                effectiveModelVisible: false,
                effectiveReason: '',
                workspaceMatches,
                ...(provenance === 'self-distilled' && boundWorkspaces.length > 0 && !item.isProjectLocal ? { workspaceLockedByDefault: true } : {}),
                boundWorkspaces,
                workspaceMarkers,
                scopePaths: stored?.scopePaths ?? [],
                lineCount: item.lineCount,
                overCapabilityBudget,
                rubricItems,
                reviewWindowDays,
                reviewDue,
                createdAt: item.createdAt,
                contentDigest: item.contentDigest,
                ...(upstream ? { upstreamKind, upstream } : {}),
                metrics,
                similarSkills: similarMap.get(item.name) ?? [],
                dshSkill: item.dshSkill,
            });
        }
        // Determine initial model visibility before budget cap
        const candidatesForBudget = [];
        for (const skill of prelim) {
            if (skill.exposure === 'disabled') {
                skill.effectiveModelVisible = false;
                skill.effectiveReason = '已停用';
            }
            else if (skill.exposure === 'user-only') {
                skill.effectiveModelVisible = false;
                skill.effectiveReason = '手动调用';
            }
            else if (skill.exposure === 'tool-gated') {
                skill.effectiveModelVisible = false;
                skill.effectiveReason = skill.functionalKind === 'capability'
                    ? '修改后自动核查'
                    : gatedSkills.has(skill.name)
                        ? '命中规则时触发'
                        : '匹配操作时触发';
            }
            else if (skill.exposure === 'workspace-matched' && !skill.workspaceMatches) {
                skill.effectiveModelVisible = false;
                skill.effectiveReason = '非当前工作区';
            }
            else {
                candidatesForBudget.push(skill);
            }
        }
        // Priority order within budget: DSH-registered before unmounted external, then always > project-local > runtime > operational > capability
        candidatesForBudget.sort((a, b) => {
            const dshOrder = (x) => (x.dshSkill ? 0 : 1);
            const rank = (x) => {
                if (x.exposure === 'always')
                    return 0;
                if (x.sources.includes('project') || x.sources.includes('dsh:project-dsh') || x.sources.includes('dsh:project-agents'))
                    return 1;
                if (x.sources.includes('dsh:runtime'))
                    return 2;
                if (x.functionalKind === 'operational')
                    return 3;
                return 4;
            };
            return dshOrder(a) - dshOrder(b) || rank(a) - rank(b) || a.name.localeCompare(b.name);
        });
        const cap = s.maxModelExposed;
        let visibleCount = 0;
        for (const skill of candidatesForBudget) {
            if (visibleCount < cap) {
                skill.effectiveModelVisible = true;
                skill.effectiveReason = skill.exposure === 'always' ? '默认生效' : '当前工作区生效';
                visibleCount += 1;
            }
            else {
                skill.effectiveModelVisible = false;
                skill.effectiveReason = `超出上限（${cap}），仅手动调用`;
            }
        }
        // Heuristic action-gate draft suggestions for unguarded operational skills (Q10)
        const coveredRequired = new Set(allBindings.flatMap(b => b.requiredSkills));
        const suggestedBindings = [];
        for (const skill of prelim) {
            if (skill.functionalKind !== 'operational' || skill.exposure === 'disabled')
                continue;
            if (coveredRequired.has(skill.name))
                continue;
            const textBlob = `${skill.name}\n${skill.description}\n${bodyByName.get(skill.name)?.slice(0, 3000) ?? ''}`;
            for (const spec of HEURISTIC_FILE_PATTERNS) {
                if (!spec.pattern.test(textBlob))
                    continue;
                suggestedBindings.push({
                    id: `suggest-${skill.name}`,
                    skillName: skill.name,
                    reason: `涉及 ${spec.label}（${spec.globs.join(', ')}）`,
                    draft: {
                        id: `gate-${skill.name}`,
                        name: `修改 ${spec.globs.join('/')} 前加载 ${skill.name}`,
                        enabled: true,
                        enforcement: 'pre-deny',
                        trigger: {
                            toolKind: 'file-write',
                            pathGlobs: [...spec.globs],
                        },
                        requiredSkills: [skill.name],
                        injectSummary: `修改 ${spec.globs.join(', ')} 前需先阅读并遵循 ${skill.name}。`,
                        builtin: false,
                    },
                });
                break;
            }
            if (suggestedBindings.length >= 12)
                break;
        }
        return {
            skills: prelim,
            bindings: allBindings,
            suggestedBindings,
            duplicateGroups,
            scannedSessions,
            budget: {
                maxModelExposed: cap,
                totalDiscovered: prelim.length,
                modelVisibleCount: visibleCount,
                overBudget: candidatesForBudget.length > cap,
            },
        };
    };
    // Register shadow provider on SkillRegistry
    const attachSkillRegistry = (registry) => {
        let invalidateFn;
        const provider = {
            name: 'sessivra-skill-governance',
            async list(options) {
                if (rawLookupOptions.has(options)) {
                    return { candidates: [], complete: false };
                }
                const evaluated = await evaluateAll(options.cwd, { signal: options.signal });
                const candidates = [];
                for (const skill of evaluated.skills) {
                    if (!skill.dshSkill)
                        continue;
                    if (!SKILL_NAME_GRAMMAR.test(skill.name) || !skill.description)
                        continue;
                    if (skill.effectiveModelVisible)
                        continue;
                    if (!skill.dshSkill.invocation.modelInvocable && skill.exposure !== 'disabled')
                        continue;
                    candidates.push({
                        name: skill.name,
                        description: skill.description,
                        ...(skill.dshSkill.whenToUse !== undefined ? { whenToUse: skill.dshSkill.whenToUse } : {}),
                        invocation: {
                            modelInvocable: false,
                            userInvocable: skill.exposure !== 'disabled',
                        },
                        source: skill.dshSkill.source,
                        provider: 'sessivra-skill-governance',
                        ...(skill.dshSkill.resourceBase !== undefined ? { resourceBase: skill.dshSkill.resourceBase } : {}),
                        ...(skill.path !== undefined ? { path: skill.path } : {}),
                        rank: -1000,
                        locator: {
                            name: skill.name,
                            path: skill.path,
                            source: skill.dshSkill.source,
                            description: skill.description,
                            userInvocable: skill.exposure !== 'disabled',
                        },
                    });
                }
                return candidates;
            },
            async get(candidate, options) {
                const loc = candidate.locator;
                if (loc.path) {
                    const parsed = await readSkillFile(loc.path, loc.name);
                    if (parsed) {
                        return {
                            name: loc.name,
                            description: parsed.description || loc.description,
                            invocation: { modelInvocable: false, userInvocable: loc.userInvocable },
                            source: loc.source,
                            provider: 'sessivra-skill-governance',
                            path: loc.path,
                            resourceBase: { kind: 'directory', path: dirname(loc.path) },
                            content: parsed.body,
                        };
                    }
                }
                const bypass = { cwd: options.cwd, signal: options.signal };
                rawLookupOptions.add(bypass);
                const orig = await registry.get(loc.name, bypass).catch(() => undefined);
                if (!orig)
                    return undefined;
                return {
                    ...orig,
                    invocation: { modelInvocable: false, userInvocable: loc.userInvocable },
                    provider: 'sessivra-skill-governance',
                };
            },
        };
        const dispose = registry.registerProvider(control => {
            invalidateFn = control.invalidate;
            return provider;
        });
        invalidateRegistry = invalidateFn;
        return () => {
            if (invalidateRegistry === invalidateFn)
                invalidateRegistry = undefined;
            dispose();
        };
    };
    const immediateRegistry = ctx.get('skills');
    if (immediateRegistry) {
        ctx.effect(() => attachSkillRegistry(immediateRegistry), 'sessivra: skill governance provider');
    }
    else {
        ctx.inject(['skills'], skillCtx => {
            const reg = skillCtx.skills;
            skillCtx.effect(() => attachSkillRegistry(reg), 'sessivra: skill governance provider');
        });
    }
    const recordTelemetry = (skillNames, field) => {
        if (!skillNames.length)
            return;
        const now = Date.now();
        const cur = state();
        const nextTel = { ...cur.telemetry };
        for (const name of skillNames) {
            const prev = nextTel[name] ?? { gateBlocks: 0, postInjections: 0 };
            nextTel[name] = {
                ...prev,
                [field]: prev[field] + 1,
                lastUsedAt: now,
            };
        }
        void saveState({ ...cur, telemetry: nextTel }).catch(() => { });
    };
    const findEvaluatedRubricScopePaths = (skillName) => {
        const policy = ownGet(state().policies, skillName);
        if (policy?.scopePaths?.length)
            return policy.scopePaths;
        if (skillName === 'ui-ux-pro-max' || skillName === 'builtin-frontend-ui-rubric')
            return ['src/*.tsx', 'src/*.css'];
        return [];
    };
    const onDirectUserTurn = async (sessionId, userText, turn) => {
        if (mutedProposalSessions.has(sessionId))
            return null;
        const touch = lastCapabilityTouch.get(sessionId);
        if (!touch || turn - touch.turn > 1)
            return null;
        const trimmed = userText.trim();
        if (trimmed.length < 6)
            return null;
        if (!/(不要|别再?|禁止|严禁|不准|统一改?用|以后都|一律用|切勿|不能用|避免|must not|never use|always use|don't use)/iu.test(trimmed)) {
            return null;
        }
        const turnKey = `${sessionId}:${turn}`;
        if (proposedTurns.has(turnKey))
            return null;
        proposedTurns.add(turnKey);
        const hasProject = Boolean(deps.sessionMemory.projectFor(sessionId));
        return deps.sessionMemory.propose(sessionId, {
            kind: 'gotcha',
            title: `[${touch.skillName}] 纠偏特例`,
            text: trimmed.slice(0, 600),
            ...(touch.scopePaths.length ? { scopePaths: touch.scopePaths } : {}),
            suggestedScope: hasProject ? 'project' : 'session',
            rationale: `源自能力标尺「${touch.skillName}」触发后的聊天规则性纠偏（分流至记忆库，不污染原 SKILL.md）`,
            proposedBy: 'agent',
            turn,
        }).catch(() => null);
    };
    ctx.on('agent/pre-step', async ({ agent, messages }, next) => {
        if (agent && !isForeign(agent)) {
            const direct = [...messages].reverse().find(m => m.source.kind === 'user');
            if (direct) {
                const text = direct.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('\n');
                if (text.trim()) {
                    await onDirectUserTurn(agent.id, text, currentTurnOf(agent));
                }
            }
        }
        return next();
    });
    // Track direct ctx.tools.execute calls (e.g. MCP / PTC / test harness) in addition to session log events
    ctx.on('tools/result', (exec, result) => {
        if (!exec.agent || isForeign(exec.agent) || result.isError)
            return;
        const sessionObj = exec.agent.session;
        const turn = currentTurnOf(exec.agent);
        let bucket = runtimeSatisfiedPerSession.get(sessionObj);
        if (!bucket) {
            bucket = { skills: new Set(), commands: [], usedContractTool: false };
            runtimeSatisfiedPerSession.set(sessionObj, bucket);
        }
        const tname = exec.name.toLowerCase();
        if (tname === 'skill') {
            const parsed = asObject(exec.arguments);
            if (typeof parsed.name === 'string' && parsed.name.trim()) {
                const skillName = parsed.name.trim();
                bucket.skills.add(skillName);
                const rec = getReceipt(exec.agent.id, turn);
                if (!rec.loadedSkills.includes(skillName))
                    rec.loadedSkills.push(skillName);
                const stored = ownGet(state().policies, skillName);
                const isCap = (stored?.functionalKind ?? (CAPABILITY_NAME_HINTS.has(skillName) ? 'capability' : 'operational')) === 'capability';
                if (isCap) {
                    lastCapabilityTouch.set(exec.agent.id, {
                        turn,
                        skillName,
                        scopePaths: findEvaluatedRubricScopePaths(skillName),
                    });
                }
            }
        }
        else if (tname === 'session_skill_contract') {
            bucket.usedContractTool = true;
        }
        else if (FILE_READ_TOOLS.has(tname)) {
            for (const p of extractTargetPaths(exec.arguments)) {
                const m = /[/\\]skills[/\\]([a-z0-9-]+)[/\\]SKILL(?:\.routed)?\.md$/iu.exec(p);
                if (m?.[1]) {
                    bucket.skills.add(m[1]);
                    const rec = getReceipt(exec.agent.id, turn);
                    if (!rec.loadedSkills.includes(m[1]))
                        rec.loadedSkills.push(m[1]);
                }
            }
        }
        else if (SHELL_TOOLS.has(tname)) {
            const cmd = extractCommandText(exec.arguments);
            if (cmd)
                bucket.commands.push(cmd.toLowerCase());
        }
    });
    // Pre-execute hard gate (with single-session exemption & 2-strike auto escape hatch)
    ctx.on('tools/pre-execute', async (exec, next) => {
        if (!exec.agent || isForeign(exec.agent))
            return next();
        const call = classifyToolCall(exec.name, exec.arguments);
        const exemptSet = sessionExemptBindings.get(exec.agent.id);
        const bindings = mergedBindings().filter(b => b.enforcement === 'pre-deny' && !exemptSet?.has(b.id) && bindingMatchesExecution(b, call));
        if (!bindings.length)
            return next();
        const turn = currentTurnOf(exec.agent);
        const strikeKey = `${exec.agent.id}:${turn}`;
        let strikes = turnStrikesMap.get(strikeKey);
        if (!strikes) {
            strikes = new Map();
            turnStrikesMap.set(strikeKey, strikes);
        }
        const satisfied = sessionSatisfiedSkills(exec.agent.session.snapshotEvents());
        const runtimeSat = runtimeSatisfiedPerSession.get(exec.agent.session);
        if (runtimeSat) {
            for (const sName of runtimeSat.skills)
                satisfied.skills.add(sName);
            for (const cmd of runtimeSat.commands)
                satisfied.commands.push(cmd);
            if (runtimeSat.usedContractTool)
                satisfied.usedContractTool = true;
        }
        const missingByBinding = [];
        const autoExempted = [];
        for (const binding of bindings) {
            const cmdSatisfied = Boolean(binding.satisfiedByCommandSubstring
                && satisfied.commands.some(cmd => cmd.includes(binding.satisfiedByCommandSubstring.toLowerCase())));
            if (cmdSatisfied || satisfied.usedContractTool)
                continue;
            const missing = binding.requiredSkills.filter(req => !satisfied.skills.has(req));
            if (!missing.length)
                continue;
            const nextStrike = (strikes.get(binding.id) ?? 0) + 1;
            strikes.set(binding.id, nextStrike);
            if (nextStrike >= 3) {
                autoExempted.push(binding);
            }
            else {
                missingByBinding.push({ binding, missing });
            }
        }
        if (autoExempted.length) {
            const rec = getReceipt(exec.agent.id, turn);
            for (const b of autoExempted) {
                if (!rec.autoExemptedBindings.includes(b.id))
                    rec.autoExemptedBindings.push(b.id);
            }
        }
        if (!missingByBinding.length)
            return next();
        const rec = getReceipt(exec.agent.id, turn);
        for (const item of missingByBinding) {
            const prev = rec.gateBlocks.find(g => g.bindingId === item.binding.id);
            if (!prev) {
                rec.gateBlocks.push({
                    bindingId: item.binding.id,
                    bindingName: item.binding.name,
                    missingSkills: [...item.missing],
                });
            }
        }
        const allMissing = [...new Set(missingByBinding.flatMap(m => m.missing))];
        recordTelemetry(allMissing, 'gateBlocks');
        const details = missingByBinding
            .map(({ binding, missing }) => `规则「${binding.name}」要求先加载技能: ${missing.join(', ')}`)
            .join('；');
        return {
            kind: 'deny',
            reason: `[sessivra-skill-gate] 执行 ${exec.name} 前未满足前置技能契约。${details}。请先调用 \`skill\` 工具加载对应技能（或调用 \`session_skill_contract\` 获取要求，或按技能说明执行前置校验命令），然后重试当前操作。`,
            info: { name: 'SkillGateError', code: 'SKILL_PREREQUISITE_REQUIRED' },
        };
    });
    // Post-execute non-blocking rubric injection
    ctx.on('tools/post-execute', async (exec, result, next) => {
        const decision = await next();
        if (!exec.agent || isForeign(exec.agent) || result.isError || decision.kind === 'block') {
            return decision;
        }
        const call = classifyToolCall(exec.name, exec.arguments);
        const bindings = mergedBindings().filter(b => b.enforcement === 'post-inject' && bindingMatchesExecution(b, call));
        const sessionObj = exec.agent.session;
        const turn = currentTurnOf(exec.agent);
        let seenKeys = injectedPerSession.get(sessionObj);
        if (!seenKeys) {
            seenKeys = new Set();
            injectedPerSession.set(sessionObj, seenKeys);
        }
        const injectedMessages = [];
        const trackedSkills = new Set();
        const receipt = getReceipt(exec.agent.id, turn);
        for (const binding of bindings) {
            const key = `binding:${binding.id}`;
            if (seenKeys.has(key))
                continue;
            const body = binding.injectSummary?.trim();
            if (!body)
                continue;
            seenKeys.add(key);
            for (const req of binding.requiredSkills)
                trackedSkills.add(req);
            if (!binding.requiredSkills.length)
                trackedSkills.add(binding.id);
            if (!receipt.postRubrics.includes(binding.name))
                receipt.postRubrics.push(binding.name);
            lastCapabilityTouch.set(exec.agent.id, {
                turn,
                skillName: binding.requiredSkills[0] ?? binding.name,
                scopePaths: [...(binding.trigger.pathGlobs ?? [])],
            });
            injectedMessages.push(createUserMessage({
                source: { kind: 'sessivra-skill-rubric', form: 'instructions', bindingId: binding.id },
                content: [{ type: 'text', text: `${body}\n（命中工具：${exec.name}；请基于上述标尺自检后继续。）` }],
            }));
        }
        // Also inject user-configured capability rubrics matching file-write paths
        if (call.toolKind === 'file-write' && call.targetPaths.some(p => !shouldSkipTargetPath(p))) {
            const s = state();
            for (const [skillName, policy] of Object.entries(s.policies)) {
                if (policy.functionalKind !== 'capability' || !policy.rubricItems?.length)
                    continue;
                if (policy.exposure === 'disabled')
                    continue;
                if (policy.scopePaths?.length && !matchesPathGlobs(call.targetPaths, policy.scopePaths))
                    continue;
                const key = `rubric:${skillName}`;
                if (seenKeys.has(key))
                    continue;
                seenKeys.add(key);
                trackedSkills.add(skillName);
                if (!receipt.postRubrics.includes(skillName))
                    receipt.postRubrics.push(skillName);
                lastCapabilityTouch.set(exec.agent.id, {
                    turn,
                    skillName,
                    scopePaths: [...(policy.scopePaths ?? [])],
                });
                injectedMessages.push(createUserMessage({
                    source: { kind: 'sessivra-skill-rubric', form: 'instructions', bindingId: key },
                    content: [{
                            type: 'text',
                            text: `[能力标尺 · ${skillName}]\n${policy.rubricItems.map((line, i) => `${i + 1}. ${line}`).join('\n')}`,
                        }],
                }));
            }
        }
        if (!injectedMessages.length)
            return decision;
        recordTelemetry([...trackedSkills], 'postInjections');
        const mergedContexts = [...(decision.additionalContexts ?? []), ...injectedMessages];
        if (decision.value !== undefined) {
            return { kind: 'accept', value: decision.value, additionalContexts: mergedContexts };
        }
        return {
            kind: 'accept',
            ...(decision.content !== undefined ? { content: decision.content } : {}),
            additionalContexts: mergedContexts,
        };
    });
    const buildRecommendations = (evaluated) => {
        const recs = [];
        for (const group of evaluated.duplicateGroups) {
            recs.push({
                id: `dup:${group.key}`,
                kind: 'duplicate',
                severity: 'warn',
                skillName: group.skills[0],
                title: `重复技能：${group.skills.join(' / ')}`,
                detail: `${group.reason}，建议仅保留一项。`,
                suggestedAction: { label: '仅保留首个', exposure: 'user-only' },
            });
        }
        for (const skill of evaluated.skills) {
            if (skill.overCapabilityBudget) {
                recs.push({
                    id: `bloat:${skill.name}`,
                    kind: 'capability-bloat',
                    severity: 'warn',
                    skillName: skill.name,
                    title: `篇幅过长：${skill.name}（${skill.lineCount} 行）`,
                    detail: `超过 ${CAPABILITY_SKILL_MAX_LINES} 行，建议将项目特定规则移入记忆库。`,
                });
            }
            if (skill.metrics.reworkAfterLoad >= 2) {
                recs.push({
                    id: `rework:${skill.name}`,
                    kind: 'high-rework',
                    severity: 'warn',
                    skillName: skill.name,
                    title: `近期多次返工：${skill.name}（${skill.metrics.reworkAfterLoad} 次）`,
                    detail: '调用后多次发生返工，建议补充触发规则或精简内容。',
                });
            }
            if (skill.provenance === 'self-distilled' && skill.reviewDue) {
                recs.push({
                    id: `zombie:${skill.name}`,
                    kind: 'zombie',
                    severity: 'info',
                    skillName: skill.name,
                    title: `长期未使用：${skill.name}`,
                    detail: `已超过 ${skill.reviewWindowDays} 天未调用。`,
                    suggestedAction: { label: '改为手动调用', exposure: 'user-only' },
                });
            }
            if (skill.upstream?.status === 'update-available' || skill.upstream?.status === 'diverged') {
                recs.push({
                    id: `upstream:${skill.name}`,
                    kind: 'upstream-update',
                    severity: 'info',
                    skillName: skill.name,
                    title: `有可用更新：${skill.name}`,
                    detail: skill.upstream.status === 'diverged' ? '本地与上游均有修改，建议对比后更新。' : '上游有新版本。',
                });
            }
            if (!skill.workspaceMatches && skill.exposure === 'workspace-matched') {
                recs.push({
                    id: `cross:${skill.name}`,
                    kind: 'cross-project',
                    severity: 'info',
                    skillName: skill.name,
                    title: `已限定工作区：${skill.name}`,
                    detail: '当前工作区不自动加载，仍可手动调用。',
                });
            }
        }
        if (evaluated.budget.overBudget) {
            recs.push({
                id: 'budget:overflow',
                kind: 'budget-overflow',
                severity: 'warn',
                skillName: evaluated.skills[0]?.name ?? 'catalog',
                title: `超出默认加载上限（${evaluated.budget.maxModelExposed}）`,
                detail: '建议将低频技能改为「按需触发」或「仅手动调用」。',
            });
        }
        return recs;
    };
    const listQuarantined = async () => {
        const entries = await readdir(quarantineDirRoot, { withFileTypes: true }).catch(() => []);
        const out = [];
        for (const dirEntry of entries) {
            if (!dirEntry.isDirectory())
                continue;
            const raw = await readFile(join(quarantineDirRoot, dirEntry.name, 'manifest.json'), 'utf8').catch(() => '');
            if (!raw)
                continue;
            try {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.id && parsed.skillName && Array.isArray(parsed.items)) {
                    out.push(parsed);
                }
            }
            catch {
                // ignore malformed manifest
            }
        }
        return out.sort((a, b) => b.quarantinedAt - a.quarantinedAt);
    };
    const view = async (rawQuery) => {
        const query = skillGovernanceQuery.parse(rawQuery ?? {});
        const workspace = query.workspace || undefined;
        const [evaluated, quarantined] = await Promise.all([
            evaluateAll(workspace, { includeAudit: true, sealBaseline: true }),
            listQuarantined(),
        ]);
        const recommendations = buildRecommendations(evaluated);
        const totalGateBlocks = evaluated.skills.reduce((sum, s) => sum + s.metrics.gateBlocks, 0);
        const totalPostInjections = evaluated.skills.reduce((sum, s) => sum + s.metrics.postInjections, 0);
        return {
            workspace: workspace ?? null,
            budget: evaluated.budget,
            skills: evaluated.skills,
            bindings: evaluated.bindings,
            suggestedBindings: evaluated.suggestedBindings,
            quarantined,
            duplicateGroups: evaluated.duplicateGroups,
            recommendations,
            auditSummary: {
                scannedSessions: evaluated.scannedSessions,
                totalGateBlocks,
                totalPostInjections,
                zombieCount: evaluated.skills.filter(s => s.reviewDue).length,
                duplicateGroupCount: evaluated.duplicateGroups.length,
                overCapabilityBudgetCount: evaluated.skills.filter(s => s.overCapabilityBudget).length,
            },
        };
    };
    const savePolicy = async (rawInput) => {
        const input = skillPolicyPatch.parse(rawInput);
        const cur = state();
        const existing = cur.policies[input.skillName] ?? {};
        const { discovered } = await discoverSkills();
        const found = discovered.find(d => d.name === input.skillName);
        let normalizedUrl = existing.upstreamUrl;
        if (input.upstreamUrl !== undefined) {
            if (input.upstreamUrl === null || input.upstreamUrl.trim() === '') {
                normalizedUrl = undefined;
            }
            else {
                normalizedUrl = normalizeUpstreamUrl(input.upstreamUrl, deps.allowLoopbackUpstreamForTest);
            }
        }
        const sanitizedRubrics = input.rubricItems?.map(item => validateMemoryContent({ text: item }).text);
        const sanitizedPaths = input.scopePaths?.map(p => normalizeScopePath(p)).filter(Boolean);
        const nextPolicy = {
            ...existing,
            ...(input.provenance !== undefined ? { provenance: input.provenance } : {}),
            ...(input.functionalKind !== undefined ? { functionalKind: input.functionalKind } : {}),
            ...(input.exposure !== undefined ? { exposure: input.exposure } : {}),
            ...(input.boundWorkspaces !== undefined ? { boundWorkspaces: input.boundWorkspaces } : {}),
            ...(input.workspaceMarkers !== undefined ? { workspaceMarkers: input.workspaceMarkers } : {}),
            ...(sanitizedPaths !== undefined ? { scopePaths: sanitizedPaths } : {}),
            ...(normalizedUrl !== undefined ? { upstreamUrl: normalizedUrl } : {}),
            ...(input.markBaselineSynced && found?.contentDigest ? { baselineDigest: found.contentDigest } : {}),
            ...(input.reviewWindowDays !== undefined ? { reviewWindowDays: input.reviewWindowDays } : {}),
            ...(sanitizedRubrics !== undefined ? { rubricItems: sanitizedRubrics } : {}),
        };
        if (input.upstreamUrl === null || input.upstreamUrl === '') {
            delete nextPolicy.upstreamUrl;
        }
        const nextChecks = { ...cur.upstreamChecks };
        if (input.upstreamUrl === null || input.upstreamUrl === '') {
            delete nextChecks[input.skillName];
        }
        await saveState({
            ...cur,
            policies: { ...cur.policies, [input.skillName]: nextPolicy },
            upstreamChecks: nextChecks,
        });
        invalidateRegistry?.();
        const evaluated = await evaluateAll();
        return evaluated.skills.find(s => s.name === input.skillName)
            ?? {
                name: input.skillName,
                description: found?.description ?? input.skillName,
                sources: [],
                cliProviders: [],
                provenance: nextPolicy.provenance ?? 'external',
                functionalKind: nextPolicy.functionalKind ?? 'operational',
                exposure: nextPolicy.exposure ?? 'workspace-matched',
                effectiveModelVisible: false,
                effectiveReason: '未找到文件',
                workspaceMatches: true,
                boundWorkspaces: nextPolicy.boundWorkspaces ?? [],
                workspaceMarkers: nextPolicy.workspaceMarkers ?? [],
                scopePaths: nextPolicy.scopePaths ?? [],
                lineCount: found?.lineCount ?? 0,
                overCapabilityBudget: false,
                rubricItems: nextPolicy.rubricItems ?? [],
                reviewWindowDays: nextPolicy.reviewWindowDays ?? SKILL_REVIEW_WINDOW_DAYS_DEFAULT,
                reviewDue: false,
                metrics: { catalogExposures: 0, explicitInvocations: 0, modelLoads: 0, gateBlocks: 0, postInjections: 0, reworkAfterLoad: 0 },
                similarSkills: [],
            };
    };
    const setBudget = async (rawInput) => {
        const input = skillBudgetPatch.parse(rawInput);
        const cur = state();
        await saveState({ ...cur, maxModelExposed: input.maxModelExposed });
        invalidateRegistry?.();
        const evaluated = await evaluateAll();
        return evaluated.budget;
    };
    const saveBinding = async (rawInput) => {
        const input = skillActionBindingInput.parse(rawInput);
        const sanitized = {
            ...input,
            ...(input.injectSummary ? { injectSummary: validateMemoryContent({ text: input.injectSummary }).text } : {}),
        };
        const cur = state();
        const isBuiltin = BUILTIN_BINDINGS.some(b => b.id === sanitized.id);
        if (isBuiltin) {
            const nextOverrides = {
                ...cur.builtinOverrides,
                [sanitized.id]: { ...sanitized, builtin: true },
            };
            await saveState({ ...cur, builtinOverrides: nextOverrides });
            return nextOverrides[sanitized.id];
        }
        const nextCustom = [...cur.customBindings.filter(b => b.id !== sanitized.id), { ...sanitized, builtin: false }];
        await saveState({ ...cur, customBindings: nextCustom });
        return sanitized;
    };
    const deleteBinding = async (rawInput) => {
        const input = skillActionBindingDelete.parse(rawInput);
        const cur = state();
        if (BUILTIN_BINDINGS.some(b => b.id === input.id)) {
            throw new Error('SKILL_BUILTIN_BINDING_PROTECTED');
        }
        await saveState({
            ...cur,
            customBindings: cur.customBindings.filter(b => b.id !== input.id),
        });
        return { id: input.id };
    };
    const hubLayoutView = async () => {
        await writes;
        const pinnedTabs = ALL_HUB_TABS.filter(t => state().pinnedHubTabs.includes(t));
        return { pinnedTabs };
    };
    const setHubTabPinned = async (rawInput) => {
        const input = hubTabPinInput.parse(rawInput);
        const cur = state();
        const set = new Set(cur.pinnedHubTabs);
        if (input.pinned)
            set.add(input.tab);
        else
            set.delete(input.tab);
        const nextPinned = ALL_HUB_TABS.filter(t => set.has(t));
        await saveState({ ...cur, pinnedHubTabs: nextPinned });
        return { pinnedTabs: nextPinned };
    };
    const resolveAllowedRoots = async (workspace) => {
        const activeCwds = [
            ...(workspace ? [workspace] : []),
            ...ctx.agents.list().map(a => a.session.header.cwd).filter((c) => Boolean(c)),
        ];
        const candidateRoots = [...new Set(activeCwds.flatMap(c => allowedSkillRootsForWrite(c)).concat(allowedSkillRootsForWrite()))];
        return Promise.all(candidateRoots.map(async (root) => realpath(root).catch(() => resolve(root))));
    };
    const moveDirAtomicOrCrossDevice = async (src, dest) => {
        await mkdir(dirname(dest), { recursive: true });
        try {
            await rename(src, dest);
        }
        catch (err) {
            const code = err.code;
            if (code !== 'EXDEV')
                throw err;
            await cp(src, dest, { recursive: true, preserveTimestamps: true });
            await rm(src, { recursive: true, force: true });
        }
    };
    const resolveUpstreamSpec = async (name, cwd, signal) => {
        const cur = state();
        const { discovered } = await discoverSkills(cwd, signal);
        const local = discovered.find(d => d.name === name);
        const rawUrl = cur.policies[name]?.upstreamUrl ?? cur.upstreamChecks[name]?.url ?? local?.sniffedUpstreamUrl;
        const primaryLoc = local?.locations[0];
        return { cur, local, rawUrl, primaryLoc };
    };
    const checkUpstream = async (rawName, signal) => {
        const name = skillNameInput.parse(rawName);
        const { cur, local, rawUrl, primaryLoc } = await resolveUpstreamSpec(name, undefined, signal);
        if (!rawUrl && !primaryLoc?.isGitRepo)
            throw new Error('SKILL_UPSTREAM_NOT_CONFIGURED');
        const now = Date.now();
        if (primaryLoc?.isGitRepo && (!cur.policies[name]?.upstreamUrl || local?.sniffedUpstreamKind === 'git-dir')) {
            const url = rawUrl || (await readGitOriginUrl(primaryLoc.dir)) || 'git-origin';
            try {
                await execFileAsync('git', ['-C', primaryLoc.dir, 'fetch', '--quiet', 'origin'], { timeout: 10_000 });
                const [dirtyRes, aheadBehindRes, remoteHeadRes] = await Promise.all([
                    execFileAsync('git', ['-C', primaryLoc.dir, 'status', '--porcelain'], { timeout: 3000 }),
                    execFileAsync('git', ['-C', primaryLoc.dir, 'rev-list', '--left-right', '--count', 'HEAD...@{u}'], { timeout: 3000 }).catch(() => ({ stdout: '0\t0' })),
                    execFileAsync('git', ['-C', primaryLoc.dir, 'rev-parse', '@{u}'], { timeout: 3000 }).catch(() => ({ stdout: '' })),
                ]);
                const localModified = dirtyRes.stdout.trim().length > 0;
                const counts = aheadBehindRes.stdout.trim().split(/\s+/).map(Number);
                const ahead = counts[0] ?? 0;
                const behind = counts[1] ?? 0;
                let status = 'up-to-date';
                if (behind > 0 || ahead > 0)
                    status = (localModified || ahead > 0) ? 'diverged' : 'update-available';
                else if (localModified)
                    status = 'diverged';
                const info = {
                    url,
                    status,
                    checkedAt: now,
                    remoteDigest: remoteHeadRes.stdout.trim() || undefined,
                    localModified,
                };
                await saveState({
                    ...state(),
                    upstreamChecks: { ...state().upstreamChecks, [name]: info },
                });
                return info;
            }
            catch (error) {
                const info = {
                    url,
                    status: 'error',
                    checkedAt: now,
                    error: error instanceof Error ? error.message.slice(0, 240) : 'GIT_FETCH_FAILED',
                };
                await saveState({
                    ...state(),
                    upstreamChecks: { ...state().upstreamChecks, [name]: info },
                });
                return info;
            }
        }
        const url = normalizeUpstreamUrl(rawUrl, deps.allowLoopbackUpstreamForTest);
        const baselineDigest = cur.policies[name]?.baselineDigest ?? cur.upstreamChecks[name]?.baselineDigest ?? local?.contentDigest;
        try {
            const res = await fetch(url, {
                signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
            });
            if (!res.ok)
                throw new Error(`HTTP_${res.status}`);
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.byteLength > MAX_UPSTREAM_BYTES)
                throw new Error('SKILL_UPSTREAM_TOO_LARGE');
            const normalized = buf.toString('utf8').replace(/\r\n/gu, '\n');
            const remoteDigest = createHash('sha256').update(normalized, 'utf8').digest('hex');
            const localModified = Boolean(baselineDigest && local?.contentDigest && local.contentDigest !== baselineDigest);
            let status = 'up-to-date';
            if (local?.contentDigest !== remoteDigest) {
                status = localModified ? 'diverged' : 'update-available';
            }
            const info = {
                url,
                status,
                checkedAt: now,
                remoteDigest,
                baselineDigest,
                localModified,
            };
            await saveState({
                ...state(),
                upstreamChecks: { ...state().upstreamChecks, [name]: info },
            });
            return info;
        }
        catch (error) {
            const info = {
                url,
                status: 'error',
                checkedAt: now,
                baselineDigest,
                error: error instanceof Error ? error.message.slice(0, 240) : 'UPSTREAM_FETCH_FAILED',
            };
            await saveState({
                ...state(),
                upstreamChecks: { ...state().upstreamChecks, [name]: info },
            });
            return info;
        }
    };
    const previewUpstreamDiff = async (rawName, signal) => {
        const name = skillNameInput.parse(rawName);
        const { cur, local, rawUrl, primaryLoc } = await resolveUpstreamSpec(name, undefined, signal);
        if (!rawUrl && !primaryLoc?.isGitRepo)
            throw new Error('SKILL_UPSTREAM_NOT_CONFIGURED');
        if (primaryLoc?.isGitRepo && (!cur.policies[name]?.upstreamUrl || local?.sniffedUpstreamKind === 'git-dir')) {
            const url = rawUrl || (await readGitOriginUrl(primaryLoc.dir)) || 'git-origin';
            await execFileAsync('git', ['-C', primaryLoc.dir, 'fetch', '--quiet', 'origin'], { timeout: 10_000 });
            const [dirtyRes, aheadBehindRes, filesRes, diffRes] = await Promise.all([
                execFileAsync('git', ['-C', primaryLoc.dir, 'status', '--porcelain'], { timeout: 3000 }),
                execFileAsync('git', ['-C', primaryLoc.dir, 'rev-list', '--left-right', '--count', 'HEAD...@{u}'], { timeout: 3000 }).catch(() => ({ stdout: '0\t0' })),
                execFileAsync('git', ['-C', primaryLoc.dir, 'diff', '--name-only', 'HEAD..@{u}'], { timeout: 3000 }).catch(() => ({ stdout: '' })),
                execFileAsync('git', ['-C', primaryLoc.dir, 'diff', 'HEAD..@{u}'], { timeout: 5000 }).catch(() => ({ stdout: '' })),
            ]);
            const localModified = dirtyRes.stdout.trim().length > 0;
            const counts = aheadBehindRes.stdout.trim().split(/\s+/).map(Number);
            const ahead = counts[0] ?? 0;
            const behind = counts[1] ?? 0;
            let status = 'up-to-date';
            if (behind > 0 || ahead > 0)
                status = (localModified || ahead > 0) ? 'diverged' : 'update-available';
            else if (localModified)
                status = 'diverged';
            return {
                skillName: name,
                mode: 'git-dir',
                url,
                status,
                hasCompanionFiles: Boolean(primaryLoc.hasCompanionFiles),
                localModified,
                changedFiles: filesRes.stdout.split(/\r?\n/u).map(s => s.trim()).filter(Boolean),
                diffText: diffRes.stdout.trim() || '(与远端分支无文件差异)',
            };
        }
        const url = normalizeUpstreamUrl(rawUrl, deps.allowLoopbackUpstreamForTest);
        if (!local?.path)
            throw new Error('SKILL_LOCAL_PATH_UNAVAILABLE');
        const localRaw = (await readFile(local.path, 'utf8')).replace(/\r\n/gu, '\n');
        const res = await fetch(url, {
            signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
        });
        if (!res.ok)
            throw new Error(`HTTP_${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.byteLength > MAX_UPSTREAM_BYTES)
            throw new Error('SKILL_UPSTREAM_TOO_LARGE');
        const remoteRaw = buf.toString('utf8').replace(/\r\n/gu, '\n');
        const remoteDigest = createHash('sha256').update(remoteRaw, 'utf8').digest('hex');
        const baselineDigest = cur.policies[name]?.baselineDigest ?? cur.upstreamChecks[name]?.baselineDigest ?? local.contentDigest;
        const localModified = Boolean(baselineDigest && local.contentDigest && baselineDigest !== local.contentDigest);
        let status = 'up-to-date';
        if (local.contentDigest !== remoteDigest) {
            status = localModified ? 'diverged' : 'update-available';
        }
        const hasCompanionFiles = Boolean(primaryLoc?.hasCompanionFiles);
        return {
            skillName: name,
            mode: 'single-file',
            url,
            status,
            hasCompanionFiles,
            ...(hasCompanionFiles
                ? { companionWarning: '包含脚本或附属文件，单文件更新仅覆盖 SKILL.md。' }
                : {}),
            localModified,
            diffText: buildUnifiedDiff(`local/${name}/SKILL.md`, localRaw, `upstream/${name}/SKILL.md`, remoteRaw),
        };
    };
    const syncUpstream = async (rawInput, signal) => {
        const parsedInput = syncSkillUpstreamInput.parse(rawInput);
        const name = typeof parsedInput === 'string' ? parsedInput : parsedInput.skillName;
        const explicitForce = typeof parsedInput === 'string' ? true : Boolean(parsedInput.forceOverwrite);
        const { cur, local, rawUrl, primaryLoc } = await resolveUpstreamSpec(name, undefined, signal);
        if (!rawUrl && !primaryLoc?.isGitRepo)
            throw new Error('SKILL_UPSTREAM_NOT_CONFIGURED');
        if (primaryLoc?.isGitRepo && (!cur.policies[name]?.upstreamUrl || local?.sniffedUpstreamKind === 'git-dir')) {
            const allowedRoots = await resolveAllowedRoots();
            const resolvedDir = await realpath(primaryLoc.dir);
            if (!allowedRoots.some(root => isWithinDir(root, resolvedDir))) {
                throw new Error('SKILL_SYNC_UNSAFE_PATH');
            }
            await execFileAsync('git', ['-C', resolvedDir, 'fetch', '--quiet', 'origin'], { timeout: 10_000 });
            const dirty = (await execFileAsync('git', ['-C', resolvedDir, 'status', '--porcelain'], { timeout: 3000 })).stdout.trim();
            if (dirty && !explicitForce) {
                throw new Error('SKILL_UPSTREAM_DIVERGED_CONFIRM_REQUIRED');
            }
            if (explicitForce && dirty) {
                await execFileAsync('git', ['-C', resolvedDir, 'reset', '--hard', '@{u}'], { timeout: 10_000 });
            }
            else {
                await execFileAsync('git', ['-C', resolvedDir, 'pull', '--ff-only'], { timeout: 10_000 });
            }
            invalidateRegistry?.();
            const evaluated = await evaluateAll();
            const updated = evaluated.skills.find(s => s.name === name);
            if (!updated)
                throw new Error('SKILL_NOT_FOUND');
            return updated;
        }
        const url = normalizeUpstreamUrl(rawUrl, deps.allowLoopbackUpstreamForTest);
        if (!local?.path)
            throw new Error('SKILL_LOCAL_PATH_UNAVAILABLE');
        const resolvedTarget = await realpath(local.path);
        if (!resolvedTarget.toLowerCase().endsWith(`${sep}skill.md`)) {
            throw new Error('SKILL_SYNC_UNSAFE_PATH');
        }
        const allowedRoots = await resolveAllowedRoots();
        if (!allowedRoots.some(root => isWithinDir(root, resolvedTarget))) {
            throw new Error('SKILL_SYNC_UNSAFE_PATH');
        }
        const statInfo = await lstat(local.path);
        if (statInfo.isSymbolicLink())
            throw new Error('SKILL_SYNC_UNSAFE_PATH');
        const baselineDigest = cur.policies[name]?.baselineDigest ?? cur.upstreamChecks[name]?.baselineDigest ?? local.contentDigest;
        const localModified = Boolean(baselineDigest && local.contentDigest && baselineDigest !== local.contentDigest);
        const res = await fetch(url, {
            signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
        });
        if (!res.ok)
            throw new Error(`HTTP_${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.byteLength > MAX_UPSTREAM_BYTES)
            throw new Error('SKILL_UPSTREAM_TOO_LARGE');
        const normalized = buf.toString('utf8').replace(/\r\n/gu, '\n');
        const remoteDigest = createHash('sha256').update(normalized, 'utf8').digest('hex');
        if (!explicitForce && localModified && local.contentDigest !== remoteDigest) {
            throw new Error('SKILL_UPSTREAM_DIVERGED_CONFIRM_REQUIRED');
        }
        await mkdir(dirname(resolvedTarget), { recursive: true });
        await writeFile(resolvedTarget, normalized, 'utf8');
        const freshState = state();
        await saveState({
            ...freshState,
            policies: {
                ...freshState.policies,
                [name]: {
                    ...freshState.policies[name],
                    upstreamUrl: url,
                    baselineDigest: remoteDigest,
                },
            },
            upstreamChecks: {
                ...freshState.upstreamChecks,
                [name]: {
                    url,
                    status: 'up-to-date',
                    checkedAt: Date.now(),
                    remoteDigest,
                    baselineDigest: remoteDigest,
                    localModified: false,
                },
            },
        });
        invalidateRegistry?.();
        const evaluated = await evaluateAll();
        const updated = evaluated.skills.find(s => s.name === name);
        if (!updated)
            throw new Error('SKILL_NOT_FOUND');
        return updated;
    };
    const quarantineSkill = async (rawInput) => {
        const input = quarantineSkillInput.parse(rawInput);
        const evaluated = await evaluateAll(input.workspace);
        const skill = evaluated.skills.find(s => s.name === input.skillName);
        if (!skill)
            throw new Error('SKILL_NOT_FOUND');
        if (skill.provenance === 'bundled')
            throw new Error('SKILL_QUARANTINE_FORBIDDEN_BUNDLED');
        const allLocs = skill.locations ?? [];
        const selectedSet = input.selectedDirs?.length ? new Set(input.selectedDirs.map(normalizeForCompare)) : undefined;
        const chosenLocs = selectedSet
            ? allLocs.filter(l => selectedSet.has(normalizeForCompare(l.dir)))
            : allLocs;
        const skippedGitTrackedDirs = [];
        const movableLocs = [];
        for (const loc of chosenLocs) {
            if (loc.isProjectLocal && loc.gitTracked && !input.allowGitTrackedMove) {
                skippedGitTrackedDirs.push(loc.dir);
            }
            else {
                movableLocs.push(loc);
            }
        }
        if (!movableLocs.length) {
            await savePolicy({ skillName: input.skillName, exposure: 'disabled' });
            return { runtimeDisabledOnly: true, skippedGitTrackedDirs };
        }
        const allowedRoots = await resolveAllowedRoots(input.workspace);
        const quarantineId = `q-${Date.now()}-${randomUUID().slice(0, 8)}`;
        const destRoot = join(quarantineDirRoot, quarantineId);
        const items = [];
        for (let i = 0; i < movableLocs.length; i += 1) {
            const loc = movableLocs[i];
            const resolvedDir = await realpath(loc.dir);
            if (!allowedRoots.some(root => isWithinDir(root, resolvedDir) && normalizeForCompare(root) !== normalizeForCompare(resolvedDir))) {
                throw new Error('SKILL_QUARANTINE_UNSAFE_PATH');
            }
            const statInfo = await lstat(loc.dir);
            if (statInfo.isSymbolicLink())
                throw new Error('SKILL_QUARANTINE_UNSAFE_PATH');
            const copyFolder = `copy-${i}`;
            await moveDirAtomicOrCrossDevice(resolvedDir, join(destRoot, copyFolder));
            items.push({
                dirName: copyFolder,
                originalDir: resolvedDir,
                originalSkillMd: loc.path,
                source: loc.source,
                isProjectLocal: loc.isProjectLocal,
                gitTracked: loc.gitTracked,
            });
        }
        const entry = {
            id: quarantineId,
            skillName: skill.name,
            description: skill.description,
            quarantinedAt: Date.now(),
            items,
        };
        await mkdir(destRoot, { recursive: true });
        await writeFile(join(destRoot, 'manifest.json'), JSON.stringify(entry, null, 2), 'utf8');
        invalidateRegistry?.();
        return { entry, runtimeDisabledOnly: false, skippedGitTrackedDirs };
    };
    const restoreQuarantinedSkill = async (rawInput) => {
        const input = restoreQuarantinedSkillInput.parse(rawInput);
        if (!/^[a-z0-9-]+$/iu.test(input.quarantineId))
            throw new Error('SKILL_QUARANTINE_NOT_FOUND');
        const entryDir = join(quarantineDirRoot, input.quarantineId);
        const raw = await readFile(join(entryDir, 'manifest.json'), 'utf8').catch(() => '');
        if (!raw)
            throw new Error('SKILL_QUARANTINE_NOT_FOUND');
        const manifest = JSON.parse(raw);
        const allowedRoots = await resolveAllowedRoots();
        for (const item of manifest.items) {
            const targetParent = await realpath(dirname(item.originalDir)).catch(() => resolve(dirname(item.originalDir)));
            const targetPath = join(targetParent, basename(item.originalDir));
            if (!allowedRoots.some(root => isWithinDir(root, targetPath))) {
                throw new Error('SKILL_QUARANTINE_UNSAFE_PATH');
            }
            const existing = await lstat(targetPath).catch(() => null);
            if (existing && !input.overwriteConflict) {
                throw new Error(`SKILL_RESTORE_CONFLICT:${item.originalDir}`);
            }
        }
        const restoredDirs = [];
        for (const item of manifest.items) {
            const existing = await lstat(item.originalDir).catch(() => null);
            if (existing) {
                await rm(item.originalDir, { recursive: true, force: true });
            }
            await moveDirAtomicOrCrossDevice(join(entryDir, item.dirName), item.originalDir);
            restoredDirs.push(item.originalDir);
        }
        await rm(entryDir, { recursive: true, force: true });
        invalidateRegistry?.();
        return { restoredDirs };
    };
    const compareDuplicateSkills = async (rawInput) => {
        const input = compareDuplicateSkillsInput.parse(rawInput);
        const evaluated = await evaluateAll(input.workspace, { includeAudit: true });
        const left = evaluated.skills.find(s => s.name === input.leftSkill);
        const right = evaluated.skills.find(s => s.name === input.rightSkill);
        if (!left || !right)
            throw new Error('SKILL_NOT_FOUND');
        const readBody = async (skill) => {
            if (skill.path)
                return (await readFile(skill.path, 'utf8').catch(() => '')).replace(/\r\n/gu, '\n');
            if (skill.dshSkill)
                return skill.description;
            return skill.description;
        };
        const [leftBody, rightBody] = await Promise.all([readBody(left), readBody(right)]);
        const { dshSkill: _l, ...leftView } = left;
        const { dshSkill: _r, ...rightView } = right;
        void _l;
        void _r;
        return {
            left: { ...leftView, body: leftBody },
            right: { ...rightView, body: rightBody },
            diffText: buildUnifiedDiff(left.name, leftBody, right.name, rightBody),
        };
    };
    const extractRubric = async (rawInput) => {
        const input = extractSkillRubricInput.parse(rawInput);
        const { discovered } = await discoverSkills();
        const skill = discovered.find(d => d.name === input.skillName);
        if (!skill)
            throw new Error('SKILL_NOT_FOUND');
        const body = skill.bodySample ?? (skill.path ? (await readSkillFile(skill.path, skill.name))?.body ?? '' : skill.description);
        const heuristic = extractHeuristicRubricItems(body, skill.description);
        if (input.mode === 'llm' && input.sessionId) {
            const targetAgent = ctx.agents.list().find(a => a.id === input.sessionId);
            const opts = targetAgent?.options;
            if (opts?.provider && opts?.model && ctx.llm) {
                try {
                    let rawOut = '';
                    for await (const chunk of ctx.llm.stream({
                        provider: opts.provider,
                        model: opts.model,
                        signal: AbortSignal.timeout(10_000),
                        system: 'Extract 3 to 7 concise, testable post-write acceptance checklist items from the following SKILL.md rules. Return ONLY plain lines prefixed with "- ". Each item <= 120 characters.',
                        messages: [{ role: 'user', content: [{ type: 'text', text: body.slice(0, 8000) }] }],
                    })) {
                        if (chunk.type === 'text-delta')
                            rawOut += chunk.text;
                        if (rawOut.length > 2000)
                            break;
                    }
                    const items = rawOut
                        .split(/\r?\n/u)
                        .map(l => l.trim().replace(/^[-*+]\s+|^\d+\.\s+/u, '').trim())
                        .filter(l => l.length >= 4 && l.length <= 160)
                        .slice(0, 7);
                    if (items.length >= 2) {
                        return { skillName: input.skillName, items, source: 'llm' };
                    }
                }
                catch {
                    // fall back to heuristic extraction
                }
            }
        }
        return { skillName: input.skillName, items: heuristic, source: 'heuristic' };
    };
    const sessionSkillReceipts = async (rawQuery) => {
        const query = sessionSkillReceiptsQuery.parse(rawQuery);
        const byTurn = sessionReceiptsMap.get(query.sessionId);
        const receipts = {};
        if (byTurn) {
            const wanted = query.turns?.length ? new Set(query.turns) : undefined;
            for (const [turn, rec] of byTurn.entries()) {
                if (!wanted || wanted.has(turn)) {
                    receipts[turn] = { ...rec, gateBlocks: [...rec.gateBlocks], cliViolations: [...rec.cliViolations] };
                }
            }
        }
        return {
            sessionId: query.sessionId,
            receipts,
            exemptBindingIds: [...(sessionExemptBindings.get(query.sessionId) ?? [])],
            proposalMuted: mutedProposalSessions.has(query.sessionId),
        };
    };
    const setSessionGateExemption = async (rawInput) => {
        const input = sessionGateExemptionInput.parse(rawInput);
        let set = sessionExemptBindings.get(input.sessionId);
        if (!set) {
            set = new Set();
            sessionExemptBindings.set(input.sessionId, set);
        }
        if (input.exempt)
            set.add(input.bindingId);
        else
            set.delete(input.bindingId);
        return sessionSkillReceipts({ sessionId: input.sessionId });
    };
    const setSessionProposalMute = async (rawInput) => {
        const input = sessionProposalMuteInput.parse(rawInput);
        if (input.muted)
            mutedProposalSessions.add(input.sessionId);
        else
            mutedProposalSessions.delete(input.sessionId);
        return sessionSkillReceipts({ sessionId: input.sessionId });
    };
    const auditCliTurn = async (input) => {
        if (!input.changedFiles.length)
            return;
        const exemptSet = sessionExemptBindings.get(input.sessionId);
        const bindings = mergedBindings().filter(b => b.enabled && b.enforcement === 'pre-deny' && !exemptSet?.has(b.id)
            && matchesPathGlobs(input.changedFiles, b.trigger.pathGlobs));
        if (!bindings.length)
            return;
        const liveAgent = ctx.agents.list().find(a => a.id === input.sessionId);
        const satisfied = liveAgent ? sessionSatisfiedSkills(liveAgent.session.snapshotEvents()) : { skills: new Set(), commands: [], usedContractTool: false };
        const runtimeSat = liveAgent ? runtimeSatisfiedPerSession.get(liveAgent.session) : undefined;
        if (runtimeSat) {
            for (const sName of runtimeSat.skills)
                satisfied.skills.add(sName);
            for (const cmd of runtimeSat.commands)
                satisfied.commands.push(cmd);
            if (runtimeSat.usedContractTool)
                satisfied.usedContractTool = true;
        }
        const lowerOutput = (input.outputText ?? '').toLowerCase();
        const rec = getReceipt(input.sessionId, input.turn);
        for (const binding of bindings) {
            if (satisfied.usedContractTool)
                continue;
            if (binding.satisfiedByCommandSubstring && (satisfied.commands.some(c => c.includes(binding.satisfiedByCommandSubstring.toLowerCase()))
                || lowerOutput.includes(binding.satisfiedByCommandSubstring.toLowerCase()))) {
                continue;
            }
            const missing = binding.requiredSkills.filter(req => !satisfied.skills.has(req) && !lowerOutput.includes(req.toLowerCase()));
            if (!missing.length)
                continue;
            const matchedFiles = input.changedFiles.filter(f => !shouldSkipTargetPath(f) && matchesPathGlobs([f], binding.trigger.pathGlobs));
            if (!matchedFiles.length)
                continue;
            if (!rec.cliViolations.some(v => v.bindingId === binding.id)) {
                rec.cliViolations.push({
                    bindingId: binding.id,
                    bindingName: binding.name,
                    requiredSkills: missing,
                    matchedFiles: matchedFiles.slice(0, 12),
                });
            }
        }
    };
    const divertException = async (rawInput) => {
        const input = divertSkillExceptionInput.parse(rawInput);
        const validated = validateMemoryContent({
            text: input.text,
            title: input.title,
            scopePaths: input.scopePaths,
        });
        let scope;
        if (input.scope === 'project') {
            const workspaceId = deps.sessionMemory.projectFor(input.sessionId);
            if (!workspaceId)
                throw new Error('MEMORY_SCOPE_UNAVAILABLE');
            scope = { kind: 'project', workspaceId };
        }
        else {
            scope = { kind: 'session', sessionId: input.sessionId };
        }
        return deps.sessionMemory.saveEntry(input.sessionId, {
            revision: 0,
            kind: input.kind,
            title: validated.title ?? `[${input.skillName}] 特例约束`,
            text: validated.text,
            scopePaths: validated.scopePaths,
            scope,
        });
    };
    const matchForTask = async (input) => {
        const category = input.taskType ?? inferTaskCategory([input.prompt ?? '', ...(input.resources ?? []), ...(input.changedFiles ?? [])].join(' '));
        const candidatePaths = [
            ...(input.resources ?? []),
            ...(input.changedFiles ?? []),
            ...inferPromptExtensions(input.prompt ?? ''),
        ];
        const evaluated = await evaluateAll(input.cwd);
        const skillByName = new Map(evaluated.skills.map(s => [s.name, s]));
        const matchedBindings = evaluated.bindings.filter(b => {
            if (!b.enabled)
                return false;
            const catMatch = Boolean(b.trigger.taskCategories?.includes(category));
            const pathMatch = Boolean(b.trigger.pathGlobs?.length && matchesPathGlobs(candidatePaths, b.trigger.pathGlobs));
            return catMatch || pathMatch;
        });
        const requiredSkills = [...new Set(matchedBindings.flatMap(b => b.requiredSkills))];
        const acceptanceItems = [];
        for (const b of matchedBindings) {
            if (b.enforcement === 'pre-deny' && b.requiredSkills.length) {
                acceptanceItems.push(`已按规范加载技能：${b.requiredSkills.join(', ')}`);
            }
            if (b.injectSummary) {
                for (const line of b.injectSummary.split('\n')) {
                    const clean = line.trim();
                    if (!clean || clean.startsWith('['))
                        continue;
                    acceptanceItems.push(clean.replace(/^(?:\d+\.\s*|-\s*)/u, ''));
                }
            }
        }
        for (const skill of evaluated.skills) {
            if (skill.functionalKind !== 'capability' || skill.exposure === 'disabled' || !skill.rubricItems.length)
                continue;
            const appliesByCategory = category === 'frontend' && skill.name === 'ui-ux-pro-max';
            const appliesByPath = Boolean(skill.scopePaths.length && matchesPathGlobs(candidatePaths, skill.scopePaths));
            if (appliesByCategory || appliesByPath) {
                for (const item of skill.rubricItems)
                    acceptanceItems.push(`[${skill.name}] ${item}`);
            }
        }
        return {
            category,
            matchedBindings,
            requiredSkills,
            acceptanceItems: [...new Set(acceptanceItems)].slice(0, 12),
            skillByName,
        };
    };
    const rubricsForTask = async (rawQuery) => {
        const query = skillTaskRubricQuery.parse(rawQuery ?? {});
        const matched = await matchForTask(query);
        return {
            cwd: query.cwd ?? null,
            category: matched.category,
            requiredSkills: matched.requiredSkills,
            acceptanceItems: matched.acceptanceItems,
            matchedBindings: matched.matchedBindings.map(b => b.name),
        };
    };
    const buildCliContract = async (input) => {
        const matched = await matchForTask(input);
        if (!matched.matchedBindings.length && !matched.acceptanceItems.length) {
            return { block: '', signature: '' };
        }
        const lines = [
            `[Sessivra Active Skill & Quality Contract | category=${matched.category}]`,
        ];
        for (const req of matched.requiredSkills) {
            const skill = matched.skillByName.get(req);
            const pathHint = skill?.path ? ` (${skill.path})` : '';
            lines.push(`- 必遵技能 \`${req}\`${pathHint}: ${skill?.description.slice(0, 160) ?? ''}`);
        }
        for (const b of matched.matchedBindings) {
            if (b.satisfiedByCommandSubstring) {
                lines.push(`- 动作门禁「${b.name}」: 修改匹配文件前先运行 \`${b.satisfiedByCommandSubstring}\` 并遵循输出规范。`);
            }
        }
        if (matched.acceptanceItems.length) {
            lines.push('- 写后验收标尺:');
            for (const item of matched.acceptanceItems.slice(0, 8)) {
                lines.push(`  * ${item}`);
            }
        }
        lines.push('（可随时调用 MCP 工具 `session_skill_contract` 查看当前路径对应的完整技能契约与本地 SKILL.md 路径。）');
        lines.push('---');
        const block = lines.join('\n');
        const signature = createHash('sha256').update(block, 'utf8').digest('hex').slice(0, 32);
        return { block, signature };
    };
    const contractToolPayload = async (input) => {
        const matched = await matchForTask({
            cwd: input.cwd,
            taskType: input.taskType,
            resources: input.path ? [input.path] : undefined,
            prompt: input.prompt,
        });
        return {
            cwd: input.cwd ?? null,
            category: matched.category,
            requiredSkills: matched.requiredSkills.map(name => {
                const s = matched.skillByName.get(name);
                return {
                    name,
                    ...(s?.path ? { path: s.path } : {}),
                    description: s?.description ?? '',
                };
            }),
            matchedBindings: matched.matchedBindings.map(b => ({
                id: b.id,
                name: b.name,
                enforcement: b.enforcement,
                requiredSkills: b.requiredSkills,
                ...(b.satisfiedByCommandSubstring ? { satisfiedByCommandSubstring: b.satisfiedByCommandSubstring } : {}),
                ...(b.injectSummary ? { injectSummary: b.injectSummary } : {}),
            })),
            acceptanceItems: matched.acceptanceItems,
        };
    };
    const bindTaskContract = async (input) => {
        const matched = await matchForTask({
            cwd: input.cwd,
            taskType: input.taskType,
            resources: input.resources,
            prompt: `${input.title}\n${input.goal}`,
        });
        if (!matched.requiredSkills.length && !matched.acceptanceItems.length) {
            return null;
        }
        const contract = {
            taskId: input.taskId,
            assigneeId: input.assigneeId,
            ...(input.cwd ? { cwd: input.cwd } : {}),
            category: matched.category,
            requiredSkills: matched.requiredSkills.slice(0, 16),
            rubricItems: matched.acceptanceItems.slice(0, 16),
            updatedAt: Date.now(),
        };
        const cur = state();
        const keys = Object.keys(cur.taskContracts);
        const nextContracts = { ...cur.taskContracts, [input.taskId]: contract };
        if (keys.length > 512) {
            for (const oldKey of keys.slice(0, keys.length - 512)) {
                delete nextContracts[oldKey];
            }
        }
        await saveState({ ...cur, taskContracts: nextContracts });
        return contract;
    };
    const verifyTaskContract = async (task) => {
        await writes;
        const stored = ownGet(state().taskContracts, task.id);
        const contract = stored ?? await (async () => {
            const matched = await matchForTask({
                cwd: task.assignee.cwd,
                resources: task.resources,
                prompt: `${task.title}\n${task.goal}`,
            });
            if (!matched.requiredSkills.length && !matched.acceptanceItems.length)
                return undefined;
            return {
                category: matched.category,
                requiredSkills: matched.requiredSkills,
                rubricItems: matched.acceptanceItems,
            };
        })();
        if (!contract)
            return undefined;
        const liveAgent = ctx.agents.list().find(a => a.id === task.assignee.id);
        let events = [];
        if (liveAgent) {
            events = liveAgent.session.snapshotEvents();
        }
        else {
            const queryEngine = ctx.get('sessionQuery');
            if (queryEngine) {
                const obs = await queryEngine.observeSession(task.assignee.id, { projectionMode: 'none' }).catch(() => null);
                if (obs) {
                    try {
                        events = obs.events;
                    }
                    finally {
                        obs[Symbol.dispose]();
                    }
                }
            }
        }
        const satisfied = sessionSatisfiedSkills(events);
        const runtimeSat = liveAgent ? runtimeSatisfiedPerSession.get(liveAgent.session) : undefined;
        if (runtimeSat) {
            for (const sName of runtimeSat.skills)
                satisfied.skills.add(sName);
            for (const cmd of runtimeSat.commands)
                satisfied.commands.push(cmd);
            if (runtimeSat.usedContractTool)
                satisfied.usedContractTool = true;
        }
        const hasCliReply = events.some(ev => ev.type === 'assistant/message'
            && 'provider' in ev.data.message.source
            && ev.data.message.source.provider === 'sessivra-cli');
        const isExternalCli = hasCliReply || Boolean(deps.isExternalCliSession?.(task.assignee.id));
        const allBindings = mergedBindings();
        const items = contract.requiredSkills.map(skillName => {
            const cmdSatisfied = allBindings.some(b => b.requiredSkills.includes(skillName)
                && b.satisfiedByCommandSubstring
                && satisfied.commands.some(cmd => cmd.includes(b.satisfiedByCommandSubstring.toLowerCase())));
            if (satisfied.skills.has(skillName) || satisfied.usedContractTool || cmdSatisfied) {
                return {
                    skillName,
                    status: 'verified',
                    detail: '已检测到必读技能加载记录',
                };
            }
            if (isExternalCli) {
                return {
                    skillName,
                    status: 'external-unobserved',
                    detail: '外部 CLI 读取记录不可见，请结合检查项核对',
                };
            }
            return {
                skillName,
                status: 'missing-native',
                detail: '未检测到必读技能加载记录',
            };
        });
        return {
            category: contract.category,
            items,
            rubricItems: [...contract.rubricItems],
        };
    };
    const isCommandAllowed = (name) => {
        const policy = state().policies[name];
        return policy?.exposure !== 'disabled';
    };
    return {
        hubLayoutView,
        setHubTabPinned,
        view,
        savePolicy,
        setBudget,
        saveBinding,
        deleteBinding,
        checkUpstream,
        previewUpstreamDiff,
        syncUpstream,
        quarantineSkill,
        restoreQuarantinedSkill,
        compareDuplicateSkills,
        extractRubric,
        divertException,
        rubricsForTask,
        sessionSkillReceipts,
        setSessionGateExemption,
        setSessionProposalMute,
        auditCliTurn,
        onDirectUserTurn,
        bindTaskContract,
        verifyTaskContract,
        buildCliContract,
        contractToolPayload,
        isCommandAllowed,
        async close() {
            await writes;
            await domain.close();
        },
    };
}
