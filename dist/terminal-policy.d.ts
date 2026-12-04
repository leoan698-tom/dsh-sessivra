import type { AllowRuleMatch, TerminalAllowRule, TerminalSecurityPolicy } from './terminal-schema.js';
export interface PolicyEvaluation {
    decision: 'allow' | 'ask';
    reason?: string;
    matchedRuleId?: string;
    suggestedAllowPattern?: string;
}
export declare function splitCompoundCommands(command: string): {
    parts: string[];
    hasSubshellOrRedirect: boolean;
};
export declare function isDestructiveCommand(command: string): string | undefined;
export declare function matchesSingleRule(subCommand: string, rule: TerminalAllowRule, allowUnsafeSyntax: boolean): boolean;
export declare function matchAllowlist(command: string, allowlist: readonly TerminalAllowRule[]): TerminalAllowRule | undefined;
export declare function deriveSuggestedAllowRule(command: string): {
    pattern: string;
    match: AllowRuleMatch;
};
export declare function evaluateTerminalCommand(command: string, policy: TerminalSecurityPolicy): PolicyEvaluation;
