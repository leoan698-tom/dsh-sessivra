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
export type CliSlashResolution = {
    kind: 'not-command';
} | {
    kind: 'local-action';
    action: 'clear' | 'set-model' | 'set-effort' | 'set-mode';
    value?: string;
    reply: string;
} | {
    kind: 'codex-compact';
} | {
    kind: 'codex-review';
    instructions?: string;
} | {
    kind: 'codex-skill';
    skillName: string;
    prompt: string;
} | {
    kind: 'prompt-passthrough';
    prompt: string;
} | {
    kind: 'unsupported';
    message: string;
};
export declare function filterClaudeSlashCommands(names: readonly string[]): {
    name: string;
    description?: string;
}[];
export declare function candidatesForCli(provider: CliChatProvider, capabilities: CliCapabilities): CliCommandCandidate[];
export declare function resolveCliSlashCommand(provider: CliChatProvider, rawPrompt: string, capabilities: CliCapabilities, current?: CliSessionSettings): CliSlashResolution;
