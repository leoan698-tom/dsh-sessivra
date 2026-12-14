import React from 'react';
import { type HubTabId } from './skill-governance-contract.js';
export declare const extensionHubTitle = "\u6269\u5C55\u4E2D\u5FC3";
export declare function installSidebarPinInteractions(opts: {
    getPinnedTabs: () => readonly HubTabId[];
    onUnpin: (tab: HubTabId) => void;
    doc?: Document;
}): () => void;
export declare function PinnedModuleShell({ tab, onUnpin, children, }: {
    tab: HubTabId;
    onUnpin: (tab: HubTabId) => void;
    children: React.ReactNode;
}): React.JSX.Element;
export declare function ExtensionHubPanel({ pinnedTabs, requestedTab, onPinChange, renderModule, }: {
    pinnedTabs: readonly HubTabId[];
    requestedTab?: HubTabId;
    onPinChange: (tab: HubTabId, pinned: boolean) => void;
    renderModule: (tab: HubTabId) => React.ReactNode;
}): React.JSX.Element;
