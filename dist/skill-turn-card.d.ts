import type { SkillGovernanceApi } from './skill-governance-contract.js';
export type SkillTurnReceiptApi = Pick<SkillGovernanceApi, 'sessionSkillReceipts' | 'setSessionGateExemption'>;
export declare function mountSkillTurnReceipts(host: HTMLElement, api: Partial<SkillTurnReceiptApi>, options?: {
    onOpenGovernance?: () => void;
    onRequestFix?: (sessionId: string, prompt: string) => void;
}): (() => void) | undefined;
