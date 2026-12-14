import type { Context } from '@deepseek-ai/cordis';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { SessionMemoryApi } from './session-memory-contract.js';
import { type SkillGovernanceApi } from './skill-governance-contract.js';
import type { GroupChatRemoteApi } from './group-chat-contract.js';
import { type TaskHistoryApi, type TaskPanelApi } from './task-panel.js';
import { type ImportApi } from './import-contract.js';
import { type TreeApi } from './session-tree.js';
import { type DocRemoteApi } from './doc-store.js';
import type { TerminalRemoteApi } from './terminal-contract.js';
import type { Policy, SessionPolicyView } from './core.js';
interface Api {
    selectRecipient(sourceId: string, targetId: string, label: string): Promise<RemoteResult<unknown>>;
    sessionPolicyView?(id: string): Promise<RemoteResult<SessionPolicyView>>;
    policy?(id: string, input: Omit<Policy, 'workspace'>): Promise<RemoteResult<Policy>>;
    approveHeld?(id: string): Promise<RemoteResult<{
        id: string;
        status: string;
        reason?: string;
    }>>;
    rejectHeld?(id: string): Promise<RemoteResult<{
        id: string;
        status: string;
        reason?: string;
    }>>;
}
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface TypertRemoteNamespaceMap {
        sessionMessenger: Api;
        sessivraTaskPanel: TaskPanelApi & TaskHistoryApi & SessionMemoryApi & SkillGovernanceApi;
        sessionCollaboration: TreeApi;
        sessivraImport: ImportApi;
        sessivraDocs: DocRemoteApi;
        sessivraTerminals: TerminalRemoteApi;
        sessivraGroupChat: GroupChatRemoteApi;
    }
}
declare module '@deepseek-ai/dsh-api-session-controller/client' {
    interface SessionReferenceSourceMap {
        sessivraDoc: unknown;
    }
}
export declare const inject: string[];
export declare function apply(ctx: Context): Promise<void>;
export {};
