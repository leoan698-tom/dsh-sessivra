import React from 'react';
import type { Menu as HostMenu } from '@deepseek-ai/dsh-client-ui-primitives';
import type { DocStore } from './doc-store.js';
export interface DocPaneProps {
    store: DocStore;
    Menu: typeof HostMenu;
    style: React.CSSProperties;
    sendToSession(sessionId: string, prompt: string): Promise<boolean>;
}
export declare function DocPane({ store, Menu, style, sendToSession }: DocPaneProps): React.JSX.Element;
