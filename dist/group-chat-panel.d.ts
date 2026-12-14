import React from 'react';
import type { GroupChatRemoteApi } from './group-chat-contract.js';
export declare const groupChatPanelTitle = "\u6A21\u578B\u7FA4\u804A";
interface PanelProps {
    api: GroupChatRemoteApi;
    renderMarkdown?: (text: string) => React.ReactNode;
    pickDirectory?: () => Promise<string | null | undefined>;
}
export declare function GroupChatPanel({ api, renderMarkdown, pickDirectory }: PanelProps): React.JSX.Element;
export {};
