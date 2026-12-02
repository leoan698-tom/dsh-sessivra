import React from 'react';
import type { DocComment } from './doc-schema.js';
export interface BoardAiPreset {
    id: string;
    label: string;
    instruction: string;
}
export declare const BOARD_AI_PRESETS: readonly BoardAiPreset[];
export interface DocBoardEditorProps {
    content: string;
    readOnly?: boolean;
    comments: readonly DocComment[];
    onSelectComment(commentId: string): void;
    onChangeContent(nextContent: string, meta?: {
        summary?: string;
    }): void;
    onRequestComment(anchorRef: string, quoteSummary: string): void;
    onRequestAskAi(anchorRef: string, quoteSummary: string, instruction?: string): void;
}
export declare function DocBoardEditor({ content, readOnly, comments, onSelectComment, onChangeContent, onRequestComment, onRequestAskAi, }: DocBoardEditorProps): React.JSX.Element;
