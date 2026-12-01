import { z } from 'zod';
export declare const SHEET_MAX_COLS = 50;
export declare const SHEET_MAX_ROWS = 500;
export declare const SHEET_CELL_MAX = 4000;
export declare const sheetCellAlignSchema: z.ZodEnum<{
    center: "center";
    left: "left";
    right: "right";
}>;
export type SheetCellAlign = z.infer<typeof sheetCellAlignSchema>;
export declare const sheetCellFormatSchema: z.ZodEnum<{
    number: "number";
    text: "text";
    percent: "percent";
    currency: "currency";
}>;
export type SheetCellFormat = z.infer<typeof sheetCellFormatSchema>;
export declare const sheetColumnSchema: z.ZodObject<{
    id: z.ZodString;
    title: z.ZodString;
    width: z.ZodOptional<z.ZodNumber>;
    align: z.ZodOptional<z.ZodEnum<{
        center: "center";
        left: "left";
        right: "right";
    }>>;
    format: z.ZodOptional<z.ZodEnum<{
        number: "number";
        text: "text";
        percent: "percent";
        currency: "currency";
    }>>;
}, z.core.$strict>;
export type SheetColumn = z.infer<typeof sheetColumnSchema>;
export declare const sheetRowSchema: z.ZodObject<{
    id: z.ZodString;
    cells: z.ZodRecord<z.ZodString, z.ZodString>;
}, z.core.$strict>;
export type SheetRow = z.infer<typeof sheetRowSchema>;
export declare const sheetDataSchema: z.ZodObject<{
    version: z.ZodLiteral<1>;
    columns: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        title: z.ZodString;
        width: z.ZodOptional<z.ZodNumber>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            left: "left";
            right: "right";
        }>>;
        format: z.ZodOptional<z.ZodEnum<{
            number: "number";
            text: "text";
            percent: "percent";
            currency: "currency";
        }>>;
    }, z.core.$strict>>;
    rows: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        cells: z.ZodRecord<z.ZodString, z.ZodString>;
    }, z.core.$strict>>;
    frozenRows: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export type SheetData = z.infer<typeof sheetDataSchema>;
export interface SheetColumnUpsert {
    id?: string;
    index?: number;
    title: string;
    width?: number;
    align?: SheetCellAlign;
    format?: SheetCellFormat;
}
export interface SheetPatch {
    upsertColumns?: SheetColumnUpsert[];
    deleteColumnIds?: string[];
    setCells?: Array<{
        ref: string;
        value: string;
    }>;
    appendRows?: string[][];
    deleteRowIndices?: number[];
}
export interface EvaluatedCell {
    raw: string;
    value: number | string | boolean;
    display: string;
    isFormula: boolean;
    error?: string;
}
export interface EvaluatedSheet {
    cells: Record<string, EvaluatedCell>;
    get(col: number, row: number): EvaluatedCell;
}
export declare function colIndexToLetter(index: number): string;
export declare function letterToColIndex(letters: string): number;
export declare function formatCellRef(col: number, row: number): string;
export declare function parseCellRef(ref: string): {
    col: number;
    row: number;
} | null;
export declare function parseRangeRef(ref: string): {
    startCol: number;
    startRow: number;
    endCol: number;
    endRow: number;
} | null;
export declare function cellInAnchor(col: number, row: number, anchorRef?: string): boolean;
export declare function createDefaultSheet(init?: {
    columns?: string[];
    rows?: string[][];
}): SheetData;
export declare function createStarterSheet(): SheetData;
export declare function serializeSheetContent(sheet: SheetData): string;
export declare function parseCsvToSheet(text: string): SheetData;
export declare function parseMarkdownTableToSheet(markdown: string): SheetData | null;
export declare function parseSheetContent(raw: string): SheetData;
export declare function sheetToCsv(sheet: SheetData, evaluated?: EvaluatedSheet): string;
export declare function sheetToMarkdownTable(sheet: SheetData, evaluated?: EvaluatedSheet): string;
export declare function evaluateSheet(sheet: SheetData): EvaluatedSheet;
export declare function applySheetPatch(sheet: SheetData, patch: SheetPatch): SheetData;
export declare function isBlankSheetRow(sheet: SheetData, rowIndex: number): boolean;
export declare function isSummarySheetRow(sheet: SheetData, rowIndex: number): boolean;
export declare function remapFormulaRowRefs(raw: string, oldToNewRow: ReadonlyMap<number, number>): string;
export declare function sortSheetRows(sheet: SheetData, colIndex: number, dir: 'asc' | 'desc'): {
    sheet: SheetData;
    oldToNewRow: number[];
};
