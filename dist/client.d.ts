import type { Context } from '@deepseek-ai/cordis';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { SessionMemoryApi } from './session-memory-contract.js';
import { type TaskHistoryApi, type TaskPanelApi } from './task-panel.js';
import type { ImportApi } from './import-contract.js';
import { type TreeApi } from './session-tree.js';
interface Api {
    selectRecipient(sourceId: string, targetId: string, label: string): Promise<RemoteResult<unknown>>;
}
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface TypertRemoteNamespaceMap {
        sessionMessenger: Api;
        sessivraTaskPanel: TaskPanelApi & TaskHistoryApi & SessionMemoryApi;
        sessionCollaboration: TreeApi;
        sessivraImport: ImportApi;
    }
}
export declare const inject: string[];
export declare function apply(ctx: Context): Promise<void>;
export {};
