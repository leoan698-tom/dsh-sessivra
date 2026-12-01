import React from 'react';
import type { DocComment } from './doc-schema.js';
export interface SheetAiPreset {
    id: string;
    label: string;
    instruction: string;
}
export declare const SHEET_AI_PRESETS: readonly SheetAiPreset[];
export interface DocSheetEditorProps {
    content: string;
    readOnly?: boolean;
    comments: readonly DocComment[];
    onSelectComment(commentId: string): void;
    onChangeContent(nextContent: string, meta?: {
        rowRemap?: number[];
        summary?: string;
    }): void;
    onRequestComment(anchorRef: string, quoteSummary: string): void;
    onRequestAskAi(anchorRef: string, quoteSummary: string, instruction?: string): void;
}
export declare function DocSheetEditor({ content, readOnly, comments, onSelectComment, onChangeContent, onRequestComment, onRequestAskAi, }: DocSheetEditorProps): React.JSX.Element;
