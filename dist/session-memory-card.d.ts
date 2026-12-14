import { type SessionMemoryApi } from './session-memory-contract.js';
import type { SkillGovernanceApi } from './skill-governance-contract.js';
export declare function mountSessionMemory(host: HTMLElement, api: SessionMemoryApi & Partial<Pick<SkillGovernanceApi, 'setSessionProposalMute'>>): (() => void) | undefined;
