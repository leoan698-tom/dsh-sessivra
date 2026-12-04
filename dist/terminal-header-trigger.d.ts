import React from 'react';
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import type { TerminalStore } from './terminal-store.js';
export interface TerminalHeaderTriggerProps extends PropsRuntime<'conversation.session.header.utilities'> {
    termStore: TerminalStore;
}
export declare function TerminalHeaderTrigger(props: TerminalHeaderTriggerProps): React.JSX.Element;
