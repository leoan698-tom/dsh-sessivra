import React from 'react';
import { type SkillGovernanceApi } from './skill-governance-contract.js';
type GovernancePanelApi = Pick<TaskPanelGovernanceApi, keyof SkillGovernanceApi>;
type TaskPanelGovernanceApi = Partial<SkillGovernanceApi>;
export interface GovernanceSessionOption {
    id: string;
    label: string;
    workspace?: string | null;
    child?: boolean;
    memoryEligible?: boolean;
}
export declare function SkillGovernancePanel({ api, sessions, initialSession, }: {
    api: GovernancePanelApi & TaskPanelGovernanceApi;
    sessions: readonly GovernanceSessionOption[];
    initialSession?: string;
}): React.JSX.Element;
export {};
