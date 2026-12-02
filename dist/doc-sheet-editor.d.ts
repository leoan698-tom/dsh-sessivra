import React from 'react';
import type { DocComment, DocSuggestion } from './doc-schema.js';
import { type SheetData } from './doc-sheet-formula.js';
export interface SheetAiPreset {
    id: string;
    label: string;
    instruction: string;
}
export declare const SHEET_AI_PRESETS: readonly SheetAiPreset[];
export interface DocSheetEditorProps {
    content: string;
    readOnly?: boolean;
    suggestMode?: boolean;
    comments: readonly DocComment[];
    suggestions?: readonly DocSuggestion[];
    onSelectComment(commentId: string): void;
    onChangeContent(nextContent: string, meta?: {
        rowRemap?: number[];
        summary?: string;
    }): void;
    onProposeCellEdit?(cellRef: string, oldValue: string, newValue: string): void;
    onDecideSuggestion?(suggestionId: string, decision: 'accept' | 'reject'): void;
    onRequestComment(anchorRef: string, quoteSummary: string): void;
    onRequestAskAi(anchorRef: string, quoteSummary: string, instruction?: string): void;
    onConvertToDocTab?(sheet: SheetData, rangeRef?: string): void;
    onConvertToBoardTab?(sheet: SheetData, rangeRef?: string): void;
}
export declare function DocSheetEditor({ content, readOnly, suggestMode, comments, suggestions, onSelectComment, onChangeContent, onProposeCellEdit, onDecideSuggestion, onRequestComment, onRequestAskAi, onConvertToDocTab, onConvertToBoardTab, }: DocSheetEditorProps): React.JSX.Element;
