import React from 'react';
import { type SessionMemoryApi } from './session-memory-contract.js';
import type { MessageOrigin } from './message-history.js';
type SessionChoice = {
    id: string;
    label: string;
    workspace?: string | null;
    projectId?: string;
};
export declare function MemoryLibrary({ api, sessions, open, jump }: {
    api: SessionMemoryApi;
    sessions(): Promise<SessionChoice[]>;
    open(sessionId: string): void;
    jump(origin: MessageOrigin): void;
}): React.JSX.Element;
export {};
