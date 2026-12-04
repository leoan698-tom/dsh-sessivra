const MAX_REGEX_PATTERN_LEN = 256;
const DESTRUCTIVE_PATTERNS = [
    { pattern: /(?:^|\s)rm\s+[^\n]*?(?:-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|--recursive[^\n]*--force|--no-preserve-root)/i, label: '高危递归强制删除 (rm -rf)' },
    { pattern: /(?:^|\s)rm\s+[^\n]*?(?:\/\s*$|\/\*|\s~(?:\/|\s|$)|\$HOME\b)/i, label: '危险路径删除 (rm 根目录/主目录)' },
    { pattern: /(?:^|\s)mkfs(?:\.[a-z0-9]+)?\b/i, label: '磁盘格式化 (mkfs)' },
    { pattern: /(?:^|\s)dd\s+[^\n]*\bof=\/dev\//i, label: '块设备覆写 (dd of=/dev/...)' },
    { pattern: /(?:^|\s)(?:fdisk|parted|wipefs|shred)\b/i, label: '磁盘分区或擦除操作' },
    { pattern: /(?:^|\s)(?:shutdown|reboot|poweroff|halt)\b|\binit\s+[06]\b/i, label: '系统关机或重启' },
    { pattern: /\b(?:DROP\s+(?:DATABASE|SCHEMA|TABLE)|TRUNCATE\s+TABLE)\b/i, label: '破坏性数据库语句 (DROP/TRUNCATE)' },
    { pattern: /(?:^|\s)(?:iptables\s+-F|iptables\s+--flush|ufw\s+disable)\b/i, label: '清空或关闭系统防火墙' },
    { pattern: /(?:^|\s)chmod\s+(?:-R|--recursive)\s+(?:0?777|a\+rwx)\s+\/(?:\s|$)/i, label: '根目录权限全开 (chmod -R 777 /)' },
    { pattern: /(?:^|\s)chown\s+(?:-R|--recursive)\s+\S+\s+\/(?:\s|$)/i, label: '根目录递归改属主 (chown -R ... /)' },
    { pattern: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, label: 'Fork 炸弹' },
    { pattern: /\b(?:Format-Volume|Clear-Disk|Stop-Computer|Restart-Computer)\b/i, label: '高危系统电源或磁盘命令' },
    { pattern: /\bRemove-Item\b[^\n]*?(?:-Recurse[^\n]*-Force|-Force[^\n]*-Recurse)[^\n]*?(?:[A-Za-z]:\\(?:\s|$|\*)|\/(?:\s|$|\*))/i, label: '高危递归强制删除 (Remove-Item)' },
    { pattern: /\breg\s+delete\s+HKLM\b/i, label: '删除系统级注册表项 (HKLM)' },
    { pattern: /\b(?:rmdir|rd)\s+\/s\s+\/q\s+[A-Za-z]:\\(?:\s|$)/i, label: '根目录强制删除 (rmdir /s /q)' },
];
export function splitCompoundCommands(command) {
    const parts = [];
    let current = '';
    let inSingle = false;
    let inDouble = false;
    let escaped = false;
    let hasSubshellOrRedirect = false;
    for (let i = 0; i < command.length; i++) {
        const ch = command[i];
        const next = command[i + 1] ?? '';
        if (escaped) {
            current += ch;
            escaped = false;
            continue;
        }
        if (ch === '\\' && !inSingle) {
            current += ch;
            escaped = true;
            continue;
        }
        if (ch === "'" && !inDouble) {
            inSingle = !inSingle;
            current += ch;
            continue;
        }
        if (ch === '"' && !inSingle) {
            inDouble = !inDouble;
            current += ch;
            continue;
        }
        if (!inSingle) {
            if (ch === '`' || (ch === '$' && next === '(')) {
                hasSubshellOrRedirect = true;
            }
            if (!inDouble && (ch === '>' || ch === '<')) {
                hasSubshellOrRedirect = true;
            }
        }
        if (!inSingle && !inDouble) {
            if ((ch === '&' && next === '&') || (ch === '|' && next === '|')) {
                if (current.trim())
                    parts.push(current.trim());
                current = '';
                i++;
                continue;
            }
            if (ch === ';' || ch === '|' || ch === '\n' || ch === '\r') {
                if (current.trim())
                    parts.push(current.trim());
                current = '';
                continue;
            }
        }
        current += ch;
    }
    if (current.trim())
        parts.push(current.trim());
    return { parts, hasSubshellOrRedirect };
}
function normalizeWhitespace(value) {
    return value.trim().replace(/\s+/g, ' ');
}
export function isDestructiveCommand(command) {
    const { parts } = splitCompoundCommands(command);
    const candidates = parts.length > 0 ? [command, ...parts] : [command];
    for (const candidate of candidates) {
        for (const rule of DESTRUCTIVE_PATTERNS) {
            if (rule.pattern.test(candidate))
                return rule.label;
        }
    }
    return undefined;
}
export function matchesSingleRule(subCommand, rule, allowUnsafeSyntax) {
    const normalizedCmd = normalizeWhitespace(subCommand);
    const pattern = normalizeWhitespace(rule.pattern);
    if (!normalizedCmd || !pattern)
        return false;
    if (rule.match === 'prefix' || rule.match === 'exact') {
        if (!allowUnsafeSyntax) {
            const check = splitCompoundCommands(subCommand);
            if (check.hasSubshellOrRedirect || check.parts.length > 1)
                return false;
        }
        if (rule.match === 'exact')
            return normalizedCmd === pattern;
        return normalizedCmd === pattern || normalizedCmd.startsWith(`${pattern} `);
    }
    if (rule.pattern.length > MAX_REGEX_PATTERN_LEN)
        return false;
    try {
        const regex = new RegExp(rule.pattern);
        return regex.test(subCommand.trim());
    }
    catch {
        return false;
    }
}
export function matchAllowlist(command, allowlist) {
    if (allowlist.length === 0)
        return undefined;
    const { parts, hasSubshellOrRedirect } = splitCompoundCommands(command);
    if (parts.length === 0)
        return undefined;
    let lastMatched;
    for (const part of parts) {
        const matched = allowlist.find(rule => {
            if (rule.match !== 'regex' && hasSubshellOrRedirect)
                return false;
            return matchesSingleRule(part, rule, rule.match === 'regex');
        });
        if (!matched)
            return undefined;
        lastMatched = matched;
    }
    return lastMatched;
}
export function deriveSuggestedAllowRule(command) {
    const { parts } = splitCompoundCommands(command);
    const first = normalizeWhitespace(parts[0] ?? command);
    const tokens = first.split(' ').filter(Boolean);
    if (tokens.length === 0)
        return { pattern: first || command.trim(), match: 'prefix' };
    if (tokens.length === 1)
        return { pattern: tokens[0], match: 'prefix' };
    const compoundVerbs = new Set([
        'git', 'docker', 'kubectl', 'helm', 'npm', 'pnpm', 'yarn', 'npx',
        'systemctl', 'service', 'pm2', 'cargo', 'go', 'python', 'python3', 'pip',
        'apt', 'apt-get', 'yum', 'dnf', 'uv', 'wsl',
    ]);
    const head = tokens[0].toLowerCase();
    if (compoundVerbs.has(head) && !tokens[1].startsWith('-')) {
        return { pattern: `${tokens[0]} ${tokens[1]}`, match: 'prefix' };
    }
    return { pattern: tokens[0], match: 'prefix' };
}
export function evaluateTerminalCommand(command, policy) {
    const trimmed = command.trim();
    const suggestedAllowPattern = deriveSuggestedAllowRule(trimmed).pattern;
    if (!trimmed) {
        return { decision: 'ask', reason: '空命令需要确认', suggestedAllowPattern };
    }
    if (policy.level === 'unrestricted') {
        return { decision: 'allow', suggestedAllowPattern };
    }
    if (policy.level === 'confirm-all') {
        return {
            decision: 'ask',
            reason: '该终端处于「每步确认」策略，需你批准后执行',
            suggestedAllowPattern,
        };
    }
    const matchedRule = matchAllowlist(trimmed, policy.allowlist);
    if (policy.level === 'allowlist-only') {
        if (matchedRule) {
            return { decision: 'allow', matchedRuleId: matchedRule.id, suggestedAllowPattern };
        }
        return {
            decision: 'ask',
            reason: '该终端处于「严格白名单」策略，当前命令未命中任何白名单规则',
            suggestedAllowPattern,
        };
    }
    // guard-destructive
    const destructiveLabel = isDestructiveCommand(trimmed);
    if (destructiveLabel) {
        if (matchedRule) {
            return { decision: 'allow', matchedRuleId: matchedRule.id, suggestedAllowPattern };
        }
        return {
            decision: 'ask',
            reason: `安全策略拦截（${destructiveLabel}），请确认是否执行或加入白名单`,
            suggestedAllowPattern,
        };
    }
    return {
        decision: 'allow',
        ...(matchedRule ? { matchedRuleId: matchedRule.id } : {}),
        suggestedAllowPattern,
    };
}
