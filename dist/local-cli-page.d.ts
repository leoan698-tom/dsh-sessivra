import React from 'react';
import type { TaskPanelApi } from './task-panel.js';
type CliPageApi = Pick<TaskPanelApi, 'cliStatus' | 'refreshCliStatus' | 'cliLogin'> & Partial<Pick<TaskPanelApi, 'cliDetails' | 'configureCli' | 'enableInstalledClis' | 'cliRoutingView' | 'setCliRoutingPolicy'>>;
export declare function LocalCliPage({ api }: {
    api: CliPageApi;
}): React.JSX.Element;
export {};
