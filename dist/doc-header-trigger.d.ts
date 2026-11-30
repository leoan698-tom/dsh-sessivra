import React from 'react';
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import type { DocStore } from './doc-store.js';
export interface DocHeaderTriggerProps extends PropsRuntime<'conversation.session.header.utilities'> {
    docStore: DocStore;
}
export declare function DocHeaderTrigger(props: DocHeaderTriggerProps): React.JSX.Element;
