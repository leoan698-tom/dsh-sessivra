import type { CliChatProvider } from './cli-mention.js';
import type { CliCapabilities } from './local-cli.js';

export interface CliSessionSettings {
  subModel?: string;
  mode?: string;
  effort?: string;
}

export interface CliCommandCandidate {
  name: string;
  description: string;
  hint?: string;
}

export type CliSlashResolution =
  | { kind: 'not-command' }
  | { kind: 'local-action'; action: 'clear' | 'set-model' | 'set-effort' | 'set-mode'; value?: string; reply: string }
  | { kind: 'codex-compact' }
  | { kind: 'codex-review'; instructions?: string }
  | { kind: 'codex-skill'; skillName: string; prompt: string }
  | { kind: 'prompt-passthrough'; prompt: string }
  | { kind: 'unsupported'; message: string };

const claudeTerminalOnly = new Set([
  'login', 'logout', 'exit', 'quit', 'resume', 'vim', 'theme', 'terminal-setup',
  'ide', 'statusline', 'config', 'permissions', 'bug', 'release-notes', 'upgrade',
]);

export function filterClaudeSlashCommands(names: readonly string[]): { name: string; description?: string }[] {
  const seen = new Set<string>();
  const out: { name: string; description?: string }[] = [];
  for (const raw of names) {
    const clean = raw.replace(/^\//, '').trim();
    if (!clean || claudeTerminalOnly.has(clean.toLowerCase()) || seen.has(clean)) continue;
    seen.add(clean);
    out.push({ name: clean });
  }
  return out;
}

export function candidatesForCli(provider: CliChatProvider, capabilities: CliCapabilities): CliCommandCandidate[] {
  const map = new Map<string, CliCommandCandidate>();
  const add = (name: string, description: string, hint?: string) => {
    if (!map.has(name)) map.set(name, { name, description, ...(hint ? { hint } : {}) });
  };

  if (provider === 'codex') {
    add('compact', '压缩当前 Codex 线程历史上下文');
    add('review', '对当前未提交改动或指定说明执行代码审查', '[审查说明]');
    for (const skill of capabilities.commands ?? []) {
      add(skill.name, skill.description ?? `调用 Codex 技能 ${skill.name}`, '[任务说明]');
    }
  } else if (provider === 'claude') {
    const advertised = capabilities.commands;
    if (advertised?.length) {
      for (const cmd of advertised) {
        if (!claudeTerminalOnly.has(cmd.name.toLowerCase())) {
          add(cmd.name, cmd.description ?? `执行 Claude Code 指令 /${cmd.name}`);
        }
      }
    } else {
      // Before first turn init, expose only the documented non-TUI conversation commands from the v2 routing matrix.
      add('compact', '压缩当前 Claude 会话上下文');
      add('review', '在当前会话执行代码审查');
      add('init', '初始化项目 CLAUDE.md 指引');
    }
  } else {
    for (const cmd of capabilities.commands ?? []) {
      add(cmd.name, cmd.description ?? `执行指令 /${cmd.name}`);
    }
  }

  add('model', '查看或设置当前会话使用的子模型', '<模型名>');
  if (capabilities.efforts?.length) {
    add('effort', `设置推理强度（${capabilities.efforts.join(' / ')}）`, '<级别>');
  }
  if (provider === 'codex' || provider === 'claude' || capabilities.modes?.length) {
    add('mode', '切换当前会话的执行/权限模式', '<模式>');
    add('plan', '切换到计划（Plan）模式');
  }
  add('clear', '新建外部 CLI 会话并更新当前绑定');
  add('new', '新建外部 CLI 会话并更新当前绑定');

  return [...map.values()];
}

export function resolveCliSlashCommand(
  provider: CliChatProvider,
  rawPrompt: string,
  capabilities: CliCapabilities,
  current: CliSessionSettings = {},
): CliSlashResolution {
  const trimmed = rawPrompt.trim();
  const match = /^\/([a-zA-Z0-9_:-]+)(?:\s+([\s\S]*))?$/u.exec(trimmed);
  if (!match) return { kind: 'not-command' };
  const cmd = match[1]!;
  const lower = cmd.toLowerCase();
  const rest = (match[2] ?? '').trim();

  if (lower === 'clear' || lower === 'new') {
    return {
      kind: 'local-action',
      action: 'clear',
      reply: '已重置外部 CLI 会话绑定。下一条消息将开启全新的外部会话。',
    };
  }

  if (lower === 'model') {
    if (!rest) {
      const available = capabilities.models?.map(m => `\`${m.id}\` (${m.name})`).join('、') || '由 CLI 默认决定';
      return {
        kind: 'local-action',
        action: 'set-model',
        value: current.subModel,
        reply: `当前子模型：\`${current.subModel || '默认'}\`。可选模型：${available}。\n用法：\`/model <模型名>\`（输入 \`/model default\` 恢复默认）。`,
      };
    }
    const nextModel = rest === 'default' ? undefined : rest;
    return {
      kind: 'local-action',
      action: 'set-model',
      value: nextModel,
      reply: nextModel ? `已将当前会话子模型设为 \`${nextModel}\`，将在下一轮生效。` : '已恢复默认子模型。',
    };
  }

  if (lower === 'effort') {
    const efforts = capabilities.efforts ?? [];
    if (!efforts.length) {
      return { kind: 'unsupported', message: `当前 CLI 不支持 /effort 推理强度设置。` };
    }
    if (!rest) {
      return {
        kind: 'local-action',
        action: 'set-effort',
        value: current.effort,
        reply: `当前推理强度：\`${current.effort || '默认'}\`。可选级别：${efforts.map(e => `\`${e}\``).join('、')}。`,
      };
    }
    if (rest !== 'default' && !efforts.includes(rest.toLowerCase())) {
      return { kind: 'unsupported', message: `不支持的推理强度 \`${rest}\`。可选级别：${efforts.join(' / ')}。` };
    }
    const nextEffort = rest === 'default' ? undefined : rest.toLowerCase();
    return {
      kind: 'local-action',
      action: 'set-effort',
      value: nextEffort,
      reply: nextEffort ? `已将当前会话推理强度设为 \`${nextEffort}\`。` : '已恢复默认推理强度。',
    };
  }

  if (lower === 'plan') {
    const modes = capabilities.modes ?? [];
    if (provider !== 'codex' && provider !== 'claude' && !modes.some(m => m.id === 'plan')) {
      return { kind: 'unsupported', message: `当前 CLI 未提供 Plan 模式。` };
    }
    return {
      kind: 'local-action',
      action: 'set-mode',
      value: 'plan',
      reply: '已切换到 **Plan（计划）** 模式。下一轮将先制定计划并交由你确认。',
    };
  }

  if (lower === 'mode') {
    const modes = capabilities.modes ?? (provider === 'codex'
      ? [{ id: 'default', name: 'Default' }, { id: 'plan', name: 'Plan' }]
      : provider === 'claude'
        ? [{ id: 'default', name: 'Default' }, { id: 'acceptEdits', name: 'Accept edits' }, { id: 'plan', name: 'Plan' }, { id: 'auto', name: 'Auto' }]
        : []);
    if (!modes.length) {
      return { kind: 'unsupported', message: '当前 CLI 未声明可切换的会话模式。' };
    }
    if (!rest) {
      return {
        kind: 'local-action',
        action: 'set-mode',
        value: current.mode,
        reply: `当前模式：\`${current.mode || 'default'}\`。可选模式：${modes.map(m => `\`${m.id}\``).join('、')}。`,
      };
    }
    const matched = modes.find(m => m.id.toLowerCase() === rest.toLowerCase());
    if (!matched) {
      return { kind: 'unsupported', message: `不支持的模式 \`${rest}\`。可选模式：${modes.map(m => m.id).join(' / ')}。` };
    }
    return {
      kind: 'local-action',
      action: 'set-mode',
      value: matched.id,
      reply: `已将当前会话模式设为 \`${matched.id}\`（${matched.name}）。`,
    };
  }

  if (provider === 'codex') {
    if (lower === 'compact') return { kind: 'codex-compact' };
    if (lower === 'review') return { kind: 'codex-review', ...(rest ? { instructions: rest } : {}) };
    if (lower === 'init') return { kind: 'unsupported', message: 'Codex 无专用 /init 方法，不提供该指令。' };
    const skill = capabilities.commands?.find(s => s.name.toLowerCase() === lower);
    if (skill) {
      return { kind: 'codex-skill', skillName: skill.name, prompt: rest || `Run skill $${skill.name}` };
    }
    return { kind: 'unsupported', message: `Codex 未下发指令 \`/${cmd}\`。` };
  }

  if (provider === 'claude') {
    if (claudeTerminalOnly.has(lower)) {
      return { kind: 'unsupported', message: `指令 \`/${cmd}\` 仅在原生终端可用，请在「任务中心 → 本机 CLI」处理登录或终端设置。` };
    }
    const advertised = capabilities.commands;
    if (advertised?.length) {
      const ok = advertised.some(c => c.name.toLowerCase() === lower);
      if (!ok) return { kind: 'unsupported', message: `Claude Code 当前未下发指令 \`/${cmd}\`。` };
    } else if (!['compact', 'review', 'init'].includes(lower)) {
      return { kind: 'unsupported', message: `Claude Code 未下发指令 \`/${cmd}\`。` };
    }
    return { kind: 'prompt-passthrough', prompt: trimmed };
  }

  // Grok & Antigravity ACP: only commands present in the advertised command list may pass through.
  const advertised = capabilities.commands ?? [];
  if (advertised.some(c => c.name.toLowerCase() === lower)) {
    return { kind: 'prompt-passthrough', prompt: trimmed };
  }
  return { kind: 'unsupported', message: `该 CLI 当前未下发指令 \`/${cmd}\`。` };
}
