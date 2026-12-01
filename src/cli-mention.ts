import type { MentionQuery } from './mention-menu.js';

export const cliChatNames = {
  claude: 'Claude Code', codex: 'Codex', grok: 'Grok Build', agy: 'Antigravity', deepseek: 'DeepSeek', auto: '自动选择',
} as const;
export type CliChatTarget = keyof typeof cliChatNames;
export type CliChatProvider = 'claude' | 'codex' | 'grok' | 'agy';
const markerPattern = () => /@\[(?:Claude Code|Codex|Grok Build|Antigravity|DeepSeek|自动选择)\]\(sessivra-cli:(claude|codex|grok|agy|deepseek|auto)\)/gu;

export function cliMarker(target: CliChatTarget) {
  return `@[${cliChatNames[target]}](sessivra-cli:${target})`;
}

export function cliPrompt(text: string) {
  const targets = new Set<CliChatTarget>();
  const prompt = text.replace(markerPattern(), (_match, target: CliChatTarget) => {
    targets.add(target);
    return '';
  }).trim();
  return { prompt, targets: [...targets] };
}

export const cliUserText = {
  id: 'sessivra-cli',
  order: -10,
  match(text: string, from: number) {
    const pattern = markerPattern();
    pattern.lastIndex = from;
    const match = pattern.exec(text);
    if (!match) return undefined;
    return { id: 'sessivra-cli', start: match.index, end: match.index + match[0].length,
      data: { label: '@' + cliChatNames[match[1] as CliChatTarget] } };
  },
};

export type CliMentionProviderStatus = {
  provider: CliChatProvider;
  auth?: 'signed-in' | 'signed-out' | 'unknown';
  loginRunning?: boolean;
  rateLimitedUntil?: number;
  rateLimitReason?: string;
};
export type CliMentionProviderEntry = CliChatProvider | CliMentionProviderStatus;

function describeProvider(status: CliMentionProviderStatus | undefined, now: number): string {
  if (!status) return '在当前会话中聊天';
  if (status.rateLimitedUntil && status.rateLimitedUntil > now) {
    const secs = Math.max(1, Math.ceil((status.rateLimitedUntil - now) / 1000));
    const wait = secs >= 60 ? `约 ${Math.ceil(secs / 60)} 分钟后重试` : `约 ${secs} 秒后重试`;
    return `限流冷却中（${wait}）· 暂不可用`;
  }
  if (status.loginRunning) return '等待授权登录';
  if (status.auth === 'signed-out') return '未登录 · 请先授权';
  if (status.auth === 'signed-in') return '已登录 · 在当前会话中聊天';
  return '在当前会话中聊天';
}

export function createCliMentionSource(
  load: () => Promise<readonly CliMentionProviderEntry[]>,
  now: () => number = Date.now,
) {
  const source = 'sessivra-cli';
  return {
    name: source, trigger: '@', order: -25, showGroupTitle: false,
    async candidates(_session: unknown, { query, quoted, signal }: MentionQuery) {
      if (quoted || signal.aborted) return [];
      const raw = await load().catch(() => []);
      if (!raw.length || signal.aborted) return [];
      const statusMap = new Map<CliChatProvider, CliMentionProviderStatus>();
      const providers: CliChatProvider[] = [];
      for (const item of raw) {
        if (typeof item === 'string') {
          if (!statusMap.has(item)) {
            providers.push(item);
            statusMap.set(item, { provider: item });
          }
        } else if (!statusMap.has(item.provider)) {
          providers.push(item.provider);
          statusMap.set(item.provider, item);
        }
      }
      const targets: CliChatTarget[] = ['auto', ...providers, 'deepseek'];
      const search = query.trim().toLowerCase();
      const timestamp = now();
      return targets.filter(target => cliChatNames[target].toLowerCase().includes(search))
        .map(target => ({
          name: cliChatNames[target],
          value: target,
          section: '聊天对象',
          description: target === 'auto'
            ? '按任务推荐，确认后切换'
            : target === 'deepseek'
              ? '切回 DSH 模型'
              : describeProvider(statusMap.get(target), timestamp),
        }));
    },
    onPick({ candidate }: { candidate: { value: CliChatTarget } }) {
      const target = candidate.value;
      return { insert: { source, ref: target, label: cliChatNames[target], appearance: 'session', clipboardText: cliMarker(target) } };
    },
    codec: {
      clipboardText(ref: CliChatTarget) { return cliMarker(ref); },
      serialize(ref: CliChatTarget, signal: AbortSignal) { signal.throwIfAborted(); return cliMarker(ref); },
    },
  };
}
