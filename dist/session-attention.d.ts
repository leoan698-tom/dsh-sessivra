import React from 'react';
import type { SessionTarget } from '@deepseek-ai/dsh-api-session-controller/client';
import type { SessionStatusSnapshot, UseSessions } from '@deepseek-ai/dsh-client-ui-session/client';
import { type TreeStore } from './session-tree.js';
declare const kinds: {
    readonly approval: {
        readonly label: "等待工具授权";
        readonly anchor: "data-approval-key";
    };
    readonly 'plan-review': {
        readonly label: "等待方案确认";
        readonly anchor: "data-plan-review-key";
    };
    readonly question: {
        readonly label: "等待回答";
        readonly anchor: "data-question-key";
    };
};
type Kind = keyof typeof kinds;
type Wait = {
    sessionId: string;
    key: string;
    kind: Kind;
    since: number;
};
type StatusSource = {
    getSnapshot(): SessionStatusSnapshot;
    subscribe(listener: () => void): () => void;
};
export declare function createSessionAttention(): {
    connect(source: StatusSource): () => void;
    getSnapshot: () => readonly Wait[];
    subscribe(listener: () => void): () => void;
    open(wait: Wait, target: SessionTarget, select: (target: SessionTarget) => void): void;
};
export declare function SessionAttention({ attention, tree, useSessions, select }: {
    attention: ReturnType<typeof createSessionAttention>;
    tree: TreeStore;
    useSessions: UseSessions;
    select(target: SessionTarget): void;
}): false | React.JSX.Element;
export {};
