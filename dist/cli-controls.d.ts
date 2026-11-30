import React from 'react';
import type { MentionQuery, MentionRow } from './mention-menu.js';
import type { TaskPanelApi } from './task-panel.js';
export type CliSessionConfigView = Awaited<ReturnType<TaskPanelApi['cliSessionConfig']>> extends {
    ok: true;
    value: infer V;
} | {
    ok: false;
    error: unknown;
} ? V : never;
export declare function createCliSlashSource(load: (sessionId: string) => Promise<CliSessionConfigView | null>): {
    name: string;
    trigger: string;
    order: number;
    showGroupTitle: boolean;
    candidates(session: {
        sessionId?: string;
    }, { query, quoted, signal }: MentionQuery): Promise<MentionRow[]>;
    onPick({ candidate }: {
        candidate: MentionRow;
    }): {
        text: string;
        continue: boolean;
    };
};
export declare function CliSessionControls({ sessionId, api, }: {
    sessionId: string;
    api: Pick<TaskPanelApi, 'cliSessionConfig' | 'setCliSessionConfig'>;
}): React.JSX.Element | null;
