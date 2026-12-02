import React from 'react';
import type { DocComment, DocSuggestion } from './doc-schema.js';
import type { DocEditorMode } from './doc-store.js';
export interface QuickRewritePreset {
    id: string;
    label: string;
    instruction: string;
}
export declare const QUICK_REWRITE_PRESETS: readonly QuickRewritePreset[];
export interface RichDocEditorProps {
    content: string;
    mode: DocEditorMode;
    comments: readonly DocComment[];
    suggestions?: readonly DocSuggestion[];
    selectedCommentId?: string;
    onSelectComment(commentId: string): void;
    onChangeContent(nextContent: string): void;
    onProposeEdit?(oldText: string, newText: string): void;
    onDecideSuggestion?(suggestionId: string, decision: 'accept' | 'reject'): void;
    onQuickRewrite?(blockText: string, instruction: string): void;
    onCustomAskBlock?(blockText: string): void;
    onConvertMermaidToBoardTab?(mermaidCode: string): void;
    onConvertTableToSheetTab?(table: {
        headers: string[];
        rows: string[][];
    }): void;
}
export declare function RichDocEditor({ content, mode, comments, suggestions, selectedCommentId, onSelectComment, onChangeContent, onProposeEdit, onDecideSuggestion, onQuickRewrite, onCustomAskBlock, onConvertMermaidToBoardTab, onConvertTableToSheetTab, }: RichDocEditorProps): React.JSX.Element;
