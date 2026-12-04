import React from 'react';
import type { Button as PrimitiveButton, Modal as PrimitiveModal } from '@deepseek-ai/dsh-client-ui-primitives';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { Policy, SessionPolicyView } from './core.js';
export interface SessionPolicyApi {
    sessionPolicyView(id: string): Promise<RemoteResult<SessionPolicyView>>;
    policy(id: string, input: Omit<Policy, 'workspace'>): Promise<RemoteResult<Policy>>;
    approveHeld(id: string): Promise<RemoteResult<{
        id: string;
        status: string;
        reason?: string;
    }>>;
    rejectHeld(id: string): Promise<RemoteResult<{
        id: string;
        status: string;
        reason?: string;
    }>>;
}
export interface PeerChoice {
    id: string;
    label: string;
    workspace: string | null;
}
export declare function SessionPolicyModal({ sessionId, sessionLabel, api, peerChoices, Modal, Button, onClose, onSaved, }: {
    sessionId: string;
    sessionLabel: string;
    api: SessionPolicyApi;
    peerChoices: readonly PeerChoice[];
    Modal: typeof PrimitiveModal;
    Button: typeof PrimitiveButton;
    onClose(): void;
    onSaved?(): void;
}): React.JSX.Element;
