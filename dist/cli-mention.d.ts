import type { MentionQuery } from './mention-menu.js';
export declare const cliChatNames: {
    readonly claude: "Claude Code";
    readonly codex: "Codex";
    readonly grok: "Grok Build";
    readonly agy: "Antigravity";
    readonly deepseek: "DeepSeek";
    readonly auto: "自动选择";
};
export type CliChatTarget = keyof typeof cliChatNames;
export type CliChatProvider = 'claude' | 'codex' | 'grok' | 'agy';
export declare function cliMarker(target: CliChatTarget): string;
export declare function cliPrompt(text: string): {
    prompt: string;
    targets: ("claude" | "codex" | "grok" | "agy" | "auto" | "deepseek")[];
};
export declare const cliUserText: {
    id: string;
    order: number;
    match(text: string, from: number): {
        id: string;
        start: number;
        end: number;
        data: {
            label: string;
        };
    } | undefined;
};
export type CliMentionProviderStatus = {
    provider: CliChatProvider;
    auth?: 'signed-in' | 'signed-out' | 'unknown';
    loginRunning?: boolean;
    rateLimitedUntil?: number;
    rateLimitReason?: string;
};
export type CliMentionProviderEntry = CliChatProvider | CliMentionProviderStatus;
export declare function createCliMentionSource(load: () => Promise<readonly CliMentionProviderEntry[]>, now?: () => number): {
    name: string;
    trigger: string;
    order: number;
    showGroupTitle: boolean;
    candidates(_session: unknown, { query, quoted, signal }: MentionQuery): Promise<{
        name: "Claude Code" | "Codex" | "Grok Build" | "Antigravity" | "DeepSeek" | "自动选择";
        value: "claude" | "codex" | "grok" | "agy" | "auto" | "deepseek";
        section: string;
        description: string;
    }[]>;
    onPick({ candidate }: {
        candidate: {
            value: CliChatTarget;
        };
    }): {
        insert: {
            source: string;
            ref: "claude" | "codex" | "grok" | "agy" | "auto" | "deepseek";
            label: "Claude Code" | "Codex" | "Grok Build" | "Antigravity" | "DeepSeek" | "自动选择";
            appearance: string;
            clipboardText: string;
        };
    };
    codec: {
        clipboardText(ref: CliChatTarget): string;
        serialize(ref: CliChatTarget, signal: AbortSignal): string;
    };
};
