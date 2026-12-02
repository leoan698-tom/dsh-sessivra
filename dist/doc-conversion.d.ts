import { type BoardData } from './doc-board.js';
import { type SheetData } from './doc-sheet-formula.js';
export declare function boardNodesToMarkdownDoc(board: BoardData, options?: {
    selectedNodeIds?: readonly string[];
    title?: string;
}): string;
export declare function boardNodesToSheet(board: BoardData, options?: {
    selectedNodeIds?: readonly string[];
}): SheetData;
export declare function sheetRangeToMarkdownDoc(sheet: SheetData, options?: {
    rangeRef?: string;
    title?: string;
}): string;
export declare function sheetRangeToBoard(sheet: SheetData, options?: {
    rangeRef?: string;
}): BoardData;
export declare function markdownTableToSheet(block: {
    headers: readonly string[];
    rows: readonly (readonly string[])[];
}): SheetData;
export declare function mermaidCodeToBoard(code: string): BoardData | null;
