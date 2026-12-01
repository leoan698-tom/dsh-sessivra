import { z } from 'zod';

export const SHEET_MAX_COLS = 50;
export const SHEET_MAX_ROWS = 500;
export const SHEET_CELL_MAX = 4000;

export const sheetCellAlignSchema = z.enum(['left', 'center', 'right']);
export type SheetCellAlign = z.infer<typeof sheetCellAlignSchema>;

export const sheetCellFormatSchema = z.enum(['text', 'number', 'percent', 'currency']);
export type SheetCellFormat = z.infer<typeof sheetCellFormatSchema>;

export const sheetColumnSchema = z
  .object({
    id: z.string().min(1).max(64),
    title: z.string().min(1).max(120),
    width: z.number().int().min(60).max(600).optional(),
    align: sheetCellAlignSchema.optional(),
    format: sheetCellFormatSchema.optional(),
  })
  .strict();
export type SheetColumn = z.infer<typeof sheetColumnSchema>;

export const sheetRowSchema = z
  .object({
    id: z.string().min(1).max(64),
    cells: z.record(z.string().min(1).max(64), z.string().max(SHEET_CELL_MAX)),
  })
  .strict();
export type SheetRow = z.infer<typeof sheetRowSchema>;

export const sheetDataSchema = z
  .object({
    version: z.literal(1),
    columns: z.array(sheetColumnSchema).min(1).max(SHEET_MAX_COLS),
    rows: z.array(sheetRowSchema).max(SHEET_MAX_ROWS),
    frozenRows: z.number().int().min(0).max(10).optional(),
  })
  .strict();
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
  setCells?: Array<{ ref: string; value: string }>;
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

export function colIndexToLetter(index: number): string {
  if (!Number.isInteger(index) || index < 0) return 'A';
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

export function letterToColIndex(letters: string): number {
  const clean = letters.trim().toUpperCase();
  if (!/^[A-Z]{1,3}$/.test(clean)) return -1;
  let value = 0;
  for (let i = 0; i < clean.length; i++) {
    value = value * 26 + (clean.charCodeAt(i) - 64);
  }
  return value - 1;
}

export function formatCellRef(col: number, row: number): string {
  return `${colIndexToLetter(col)}${row + 1}`;
}

export function parseCellRef(ref: string): { col: number; row: number } | null {
  const match = ref.trim().match(/^\$?([A-Za-z]{1,3})\$?([1-9]\d*)$/);
  if (!match) return null;
  const col = letterToColIndex(match[1]);
  const row = Number.parseInt(match[2], 10) - 1;
  if (col < 0 || row < 0 || col >= SHEET_MAX_COLS || row >= SHEET_MAX_ROWS) return null;
  return { col, row };
}

export function parseRangeRef(
  ref: string,
): { startCol: number; startRow: number; endCol: number; endRow: number } | null {
  const trimmed = ref.trim();
  const parts = trimmed.split(':');
  if (parts.length === 1) {
    const single = parseCellRef(parts[0]);
    if (!single) return null;
    return { startCol: single.col, startRow: single.row, endCol: single.col, endRow: single.row };
  }
  if (parts.length !== 2) return null;
  const a = parseCellRef(parts[0]);
  const b = parseCellRef(parts[1]);
  if (!a || !b) return null;
  return {
    startCol: Math.min(a.col, b.col),
    startRow: Math.min(a.row, b.row),
    endCol: Math.max(a.col, b.col),
    endRow: Math.max(a.row, b.row),
  };
}

export function cellInAnchor(col: number, row: number, anchorRef?: string): boolean {
  if (!anchorRef) return false;
  const range = parseRangeRef(anchorRef);
  if (!range) return false;
  return col >= range.startCol && col <= range.endCol && row >= range.startRow && row <= range.endRow;
}

function nextId(prefix: string, existing: Set<string>): string {
  let index = 1;
  while (existing.has(`${prefix}-${index}`)) index += 1;
  const id = `${prefix}-${index}`;
  existing.add(id);
  return id;
}

export function createDefaultSheet(init?: { columns?: string[]; rows?: string[][] }): SheetData {
  const rawCols = init?.columns?.length ? init.columns.slice(0, SHEET_MAX_COLS) : ['列 A', '列 B', '列 C'];
  const columns: SheetColumn[] = rawCols.map((title, idx) => ({
    id: `col-${idx + 1}`,
    title: title.trim().slice(0, 120) || `列 ${colIndexToLetter(idx)}`,
  }));
  const rawRows = (init?.rows ?? []).slice(0, SHEET_MAX_ROWS);
  const rows: SheetRow[] = rawRows.map((rowValues, rIdx) => {
    const cells: Record<string, string> = {};
    for (let cIdx = 0; cIdx < columns.length && cIdx < rowValues.length; cIdx++) {
      const val = String(rowValues[cIdx] ?? '').slice(0, SHEET_CELL_MAX);
      if (val !== '') cells[columns[cIdx].id] = val;
    }
    return { id: `row-${rIdx + 1}`, cells };
  });
  return { version: 1, columns, rows };
}

export function createStarterSheet(): SheetData {
  return {
    version: 1,
    columns: [
      { id: 'col-1', title: '项目' },
      { id: 'col-2', title: '数量', align: 'right', format: 'number' },
      { id: 'col-3', title: '单价', align: 'right', format: 'currency' },
      { id: 'col-4', title: '小计', align: 'right', format: 'currency' },
    ],
    rows: [
      { id: 'row-1', cells: { 'col-1': '模块 A', 'col-2': '2', 'col-3': '150', 'col-4': '=B1*C1' } },
      { id: 'row-2', cells: { 'col-1': '模块 B', 'col-2': '3', 'col-3': '200', 'col-4': '=B2*C2' } },
      { id: 'row-3', cells: { 'col-1': '合计', 'col-2': '=SUM(B1:B2)', 'col-4': '=SUM(D1:D2)' } },
    ],
  };
}

export function serializeSheetContent(sheet: SheetData): string {
  const cleanCols: SheetColumn[] = sheet.columns.slice(0, SHEET_MAX_COLS).map((col, idx) => ({
    id: col.id.trim().slice(0, 64) || `col-${idx + 1}`,
    title: col.title.trim().slice(0, 120) || `列 ${colIndexToLetter(idx)}`,
    ...(col.width !== undefined ? { width: Math.max(60, Math.min(600, Math.round(col.width))) } : {}),
    ...(col.align ? { align: col.align } : {}),
    ...(col.format ? { format: col.format } : {}),
  }));
  const validColIds = new Set(cleanCols.map(c => c.id));
  const cleanRows: SheetRow[] = sheet.rows.slice(0, SHEET_MAX_ROWS).map((row, rIdx) => {
    const cells: Record<string, string> = {};
    for (const [colId, val] of Object.entries(row.cells)) {
      if (validColIds.has(colId) && val !== '') {
        cells[colId] = String(val).slice(0, SHEET_CELL_MAX);
      }
    }
    return {
      id: row.id.trim().slice(0, 64) || `row-${rIdx + 1}`,
      cells,
    };
  });
  const normalized: SheetData = {
    version: 1,
    columns: cleanCols.length ? cleanCols : createDefaultSheet().columns,
    rows: cleanRows,
    ...(sheet.frozenRows !== undefined && sheet.frozenRows > 0
      ? { frozenRows: Math.min(10, Math.round(sheet.frozenRows)) }
      : {}),
  };
  return JSON.stringify(normalized, null, 2);
}

function splitDelimitedRows(text: string, delimiter: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  while (rows.length > 0 && rows[rows.length - 1].every(v => v.trim() === '')) {
    rows.pop();
  }
  return rows;
}

export function parseCsvToSheet(text: string): SheetData {
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  const tabCount = (firstLine.match(/\t/g) ?? []).length;
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const delimiter = tabCount > commaCount ? '\t' : ',';
  const matrix = splitDelimitedRows(text, delimiter);
  if (matrix.length === 0) return createDefaultSheet();
  const maxCols = Math.min(
    SHEET_MAX_COLS,
    Math.max(1, ...matrix.map(row => row.length)),
  );
  const headerRow = matrix[0] ?? [];
  const columns = Array.from({ length: maxCols }, (_, idx) => {
    const rawTitle = (headerRow[idx] ?? '').trim();
    return rawTitle || `列 ${colIndexToLetter(idx)}`;
  });
  const rows = matrix.slice(1, 1 + SHEET_MAX_ROWS).map(row =>
    Array.from({ length: maxCols }, (_, idx) => (row[idx] ?? '').trim()),
  );
  return createDefaultSheet({ columns, rows });
}

function splitMdRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const out: string[] = [];
  let cur = '';
  let esc = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (esc) {
      cur += ch;
      esc = false;
      continue;
    }
    if (ch === '\\') {
      esc = true;
      continue;
    }
    if (ch === '|') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseMarkdownTableToSheet(markdown: string): SheetData | null {
  const lines = markdown
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
  const tableLines = lines.filter(l => l.includes('|'));
  if (tableLines.length < 2) return null;
  const sepIndex = tableLines.findIndex((line, idx) => {
    if (idx === 0) return false;
    const cells = splitMdRow(line);
    return cells.length > 0 && cells.every(c => /^:?-{3,}:?$/.test(c.replace(/\s+/g, '')));
  });
  if (sepIndex < 1) return null;
  const headers = splitMdRow(tableLines[sepIndex - 1]);
  if (headers.length === 0) return null;
  const rows: string[][] = [];
  for (let i = sepIndex + 1; i < tableLines.length; i++) {
    const row = splitMdRow(tableLines[i]);
    if (row.length === 0) continue;
    rows.push(row);
  }
  return createDefaultSheet({ columns: headers, rows });
}

export function parseSheetContent(raw: string): SheetData {
  const trimmed = raw.trim();
  if (!trimmed) return createStarterSheet();
  try {
    const parsed = sheetDataSchema.safeParse(JSON.parse(trimmed));
    if (parsed.success) return parsed.data;
  } catch {
    // Fall through to markdown table / CSV parsing
  }
  if (trimmed.includes('|')) {
    const md = parseMarkdownTableToSheet(trimmed);
    if (md) return md;
  }
  return parseCsvToSheet(trimmed);
}

function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function sheetToCsv(sheet: SheetData, evaluated?: EvaluatedSheet): string {
  const lines: string[] = [];
  lines.push(sheet.columns.map(col => escapeCsvField(col.title)).join(','));
  for (let r = 0; r < sheet.rows.length; r++) {
    const row = sheet.rows[r];
    const line = sheet.columns
      .map((col, c) => {
        const display = evaluated ? evaluated.get(c, r).display : (row.cells[col.id] ?? '');
        return escapeCsvField(display);
      })
      .join(',');
    lines.push(line);
  }
  return lines.join('\n');
}

function escapeMdCell(value: string): string {
  return value.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
}

export function sheetToMarkdownTable(sheet: SheetData, evaluated?: EvaluatedSheet): string {
  const headers = sheet.columns.map(c => escapeMdCell(c.title) || ' ');
  const sep = sheet.columns.map(c =>
    c.align === 'right' ? '---:' : c.align === 'center' ? ':---:' : '---',
  );
  const rows = sheet.rows.map((row, r) =>
    sheet.columns
      .map((col, c) => {
        const display = evaluated ? evaluated.get(c, r).display : (row.cells[col.id] ?? '');
        return escapeMdCell(display);
      })
      .join(' | '),
  );
  return [`| ${headers.join(' | ')} |`, `| ${sep.join(' | ')} |`, ...rows.map(r => `| ${r} |`)].join('\n');
}

// ---------------------------------------------------------------------------
// Zero-eval safe recursive-descent formula evaluator
// ---------------------------------------------------------------------------

class FormulaEvalError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

type Token =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' }
  | { type: 'colon' }
  | { type: 'percent' };

type ScalarVal = number | string | boolean;

function tokenizeFormula(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i += 1;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'colon' });
      i += 1;
      continue;
    }
    if (ch === '%') {
      tokens.push({ type: 'percent' });
      i += 1;
      continue;
    }
    if (ch === '"') {
      let s = '';
      i += 1;
      let closed = false;
      while (i < expr.length) {
        if (expr[i] === '"') {
          if (expr[i + 1] === '"') {
            s += '"';
            i += 2;
            continue;
          }
          i += 1;
          closed = true;
          break;
        }
        s += expr[i++];
      }
      if (!closed) throw new FormulaEvalError('#ERROR!');
      tokens.push({ type: 'string', value: s });
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const slice = expr.slice(i);
      const match = slice.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
      if (!match) throw new FormulaEvalError('#ERROR!');
      const num = Number(match[0]);
      if (!Number.isFinite(num)) throw new FormulaEvalError('#VALUE!');
      tokens.push({ type: 'number', value: num });
      i += match[0].length;
      continue;
    }
    const twoChar = expr.slice(i, i + 2);
    if (twoChar === '<=' || twoChar === '>=' || twoChar === '<>' || twoChar === '!=' || twoChar === '==') {
      tokens.push({ type: 'op', value: twoChar });
      i += 2;
      continue;
    }
    if ('+-*/=<>&'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    if (/[$A-Za-z_]/.test(ch)) {
      const slice = expr.slice(i);
      const match = slice.match(/^[$A-Za-z_][$A-Za-z0-9_.]*/);
      if (!match) throw new FormulaEvalError('#ERROR!');
      tokens.push({ type: 'ident', value: match[0] });
      i += match[0].length;
      continue;
    }
    throw new FormulaEvalError('#ERROR!');
  }
  return tokens;
}

function toNumberStrict(val: ScalarVal): number {
  if (typeof val === 'number') return val;
  if (typeof val === 'boolean') return val ? 1 : 0;
  const trimmed = val.trim();
  if (trimmed === '') return 0;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) throw new FormulaEvalError('#VALUE!');
  return n;
}

function toNumberOptional(val: ScalarVal): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed === '') return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toBool(val: ScalarVal): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  const trimmed = val.trim().toUpperCase();
  if (trimmed === '' || trimmed === 'FALSE' || trimmed === '0') return false;
  return true;
}

function formatNumberDisplay(num: number, format?: SheetCellFormat): string {
  if (!Number.isFinite(num)) return '#NUM!';
  const clean = Math.abs(num) < 1e-12 ? 0 : Number(num.toPrecision(12));
  switch (format) {
    case 'currency':
      return `¥${clean.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    case 'percent':
      return `${Number((clean * 100).toFixed(2))}%`;
    case 'number':
    default:
      return String(clean);
  }
}

function formatCellDisplay(value: ScalarVal, format?: SheetCellFormat): string {
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return formatNumberDisplay(value, format);
  return value;
}

export function evaluateSheet(sheet: SheetData): EvaluatedSheet {
  const rowCount = sheet.rows.length;
  const colCount = sheet.columns.length;
  const memo = new Map<string, EvaluatedCell>();
  const visiting = new Set<string>();

  const evalCell = (col: number, row: number): EvaluatedCell => {
    if (col < 0 || col >= colCount || row < 0 || row >= rowCount) {
      throw new FormulaEvalError('#REF!');
    }
    const key = `${col},${row}`;
    const cached = memo.get(key);
    if (cached) return cached;
    if (visiting.has(key)) throw new FormulaEvalError('#CYCLE!');

    const column = sheet.columns[col];
    const raw = sheet.rows[row]?.cells[column.id] ?? '';
    if (raw.startsWith("'=")) {
      const res: EvaluatedCell = { raw, value: raw.slice(1), display: raw.slice(1), isFormula: false };
      memo.set(key, res);
      return res;
    }
    if (!raw.startsWith('=')) {
      const trimmed = raw.trim();
      if (trimmed !== '' && /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) {
        const num = Number(trimmed);
        if (Number.isFinite(num)) {
          const res: EvaluatedCell = {
            raw,
            value: num,
            display: column.format && column.format !== 'text' ? formatNumberDisplay(num, column.format) : raw,
            isFormula: false,
          };
          memo.set(key, res);
          return res;
        }
      }
      const res: EvaluatedCell = { raw, value: raw, display: raw, isFormula: false };
      memo.set(key, res);
      return res;
    }

    visiting.add(key);
    try {
      const tokens = tokenizeFormula(raw.slice(1));
      if (tokens.length === 0) throw new FormulaEvalError('#ERROR!');
      let pos = 0;
      const peek = () => tokens[pos];
      const next = () => tokens[pos++];

      const evalRange = (startRef: string, endRef: string): ScalarVal[] => {
        const a = parseCellRef(startRef);
        const b = parseCellRef(endRef);
        if (!a || !b) throw new FormulaEvalError('#REF!');
        const c1 = Math.min(a.col, b.col);
        const c2 = Math.max(a.col, b.col);
        const r1 = Math.min(a.row, b.row);
        const r2 = Math.max(a.row, b.row);
        if (c2 >= colCount || r2 >= rowCount) throw new FormulaEvalError('#REF!');
        const items: ScalarVal[] = [];
        for (let r = r1; r <= r2; r++) {
          for (let c = c1; c <= c2; c++) {
            const cell = evalCell(c, r);
            if (cell.error) throw new FormulaEvalError(cell.error);
            items.push(cell.value);
          }
        }
        return items;
      };

      const callFunction = (name: string, argFlatten: () => ScalarVal[][]): ScalarVal => {
        const fn = name.toUpperCase();
        const groups = argFlatten();
        const flat = groups.flat();
        switch (fn) {
          case 'SUM': {
            let sum = 0;
            for (const v of flat) {
              const n = toNumberOptional(v);
              if (n !== null) sum += n;
            }
            return sum;
          }
          case 'AVERAGE':
          case 'AVG': {
            let sum = 0;
            let count = 0;
            for (const v of flat) {
              const n = toNumberOptional(v);
              if (n !== null) {
                sum += n;
                count += 1;
              }
            }
            if (count === 0) throw new FormulaEvalError('#DIV/0!');
            return sum / count;
          }
          case 'COUNT': {
            let count = 0;
            for (const v of flat) {
              if (toNumberOptional(v) !== null) count += 1;
            }
            return count;
          }
          case 'COUNTA': {
            let count = 0;
            for (const v of flat) {
              if (typeof v === 'number' || typeof v === 'boolean' || v.trim() !== '') count += 1;
            }
            return count;
          }
          case 'MIN': {
            const nums = flat.map(toNumberOptional).filter((n): n is number => n !== null);
            return nums.length ? Math.min(...nums) : 0;
          }
          case 'MAX': {
            const nums = flat.map(toNumberOptional).filter((n): n is number => n !== null);
            return nums.length ? Math.max(...nums) : 0;
          }
          case 'ROUND': {
            if (groups.length < 1 || groups.length > 2) throw new FormulaEvalError('#VALUE!');
            const val = toNumberStrict(groups[0][0] ?? 0);
            const digits = groups[1] ? Math.trunc(toNumberStrict(groups[1][0] ?? 0)) : 0;
            const factor = Math.pow(10, Math.max(-10, Math.min(10, digits)));
            return Math.round(val * factor) / factor;
          }
          case 'ABS': {
            if (groups.length !== 1) throw new FormulaEvalError('#VALUE!');
            return Math.abs(toNumberStrict(groups[0][0] ?? 0));
          }
          case 'CONCAT': {
            return flat.map(v => (typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v))).join('');
          }
          default:
            throw new FormulaEvalError('#NAME?');
        }
      };

      const parseArgList = (): ScalarVal[][] => {
        const args: ScalarVal[][] = [];
        if (peek()?.type === 'rparen') return args;
        while (true) {
          const cur = peek();
          const after = tokens[pos + 1];
          const third = tokens[pos + 2];
          if (cur?.type === 'ident' && after?.type === 'colon' && third?.type === 'ident') {
            next();
            next();
            next();
            args.push(evalRange(cur.value, third.value));
          } else {
            args.push([parseCompare()]);
          }
          if (peek()?.type === 'comma') {
            next();
            continue;
          }
          break;
        }
        return args;
      };

      const parsePrimary = (): ScalarVal => {
        const tok = peek();
        if (!tok) throw new FormulaEvalError('#ERROR!');
        if (tok.type === 'number' || tok.type === 'string') {
          next();
          return tok.value;
        }
        if (tok.type === 'lparen') {
          next();
          const val = parseCompare();
          if (next()?.type !== 'rparen') throw new FormulaEvalError('#ERROR!');
          return val;
        }
        if (tok.type === 'ident') {
          next();
          const upper = tok.value.toUpperCase();
          if (peek()?.type === 'lparen') {
            next();
            if (upper === 'IF') {
              const cond = parseCompare();
              let whenTrue: ScalarVal = true;
              let whenFalse: ScalarVal = false;
              if (peek()?.type === 'comma') {
                next();
                whenTrue = parseCompare();
              }
              if (peek()?.type === 'comma') {
                next();
                whenFalse = parseCompare();
              }
              if (next()?.type !== 'rparen') throw new FormulaEvalError('#ERROR!');
              return toBool(cond) ? whenTrue : whenFalse;
            }
            const value = callFunction(tok.value, parseArgList);
            if (next()?.type !== 'rparen') throw new FormulaEvalError('#ERROR!');
            return value;
          }
          if (upper === 'TRUE') return true;
          if (upper === 'FALSE') return false;
          const ref = parseCellRef(tok.value);
          if (!ref) throw new FormulaEvalError('#NAME?');
          const target = evalCell(ref.col, ref.row);
          if (target.error) throw new FormulaEvalError(target.error);
          return target.value;
        }
        throw new FormulaEvalError('#ERROR!');
      };

      const parsePostfix = (): ScalarVal => {
        let val = parsePrimary();
        while (peek()?.type === 'percent') {
          next();
          val = toNumberStrict(val) / 100;
        }
        return val;
      };

      const parseUnary = (): ScalarVal => {
        const tok = peek();
        if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
          next();
          const num = toNumberStrict(parseUnary());
          return tok.value === '-' ? -num : num;
        }
        return parsePostfix();
      };

      const parseMulDiv = (): ScalarVal => {
        let left = parseUnary();
        while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[*/]$/)) {
          const op = (next() as { value: string }).value;
          const right = parseUnary();
          const a = toNumberStrict(left);
          const b = toNumberStrict(right);
          if (op === '/') {
            if (b === 0) throw new FormulaEvalError('#DIV/0!');
            left = a / b;
          } else {
            left = a * b;
          }
        }
        return left;
      };

      const parseAddSub = (): ScalarVal => {
        let left = parseMulDiv();
        while (peek()?.type === 'op' && ((peek() as { value: string }).value === '+' || (peek() as { value: string }).value === '-')) {
          const op = (next() as { value: string }).value;
          const right = parseMulDiv();
          const a = toNumberStrict(left);
          const b = toNumberStrict(right);
          left = op === '+' ? a + b : a - b;
        }
        return left;
      };

      const parseConcat = (): ScalarVal => {
        let left = parseAddSub();
        while (peek()?.type === 'op' && (peek() as { value: string }).value === '&') {
          next();
          const right = parseAddSub();
          left = `${typeof left === 'boolean' ? (left ? 'TRUE' : 'FALSE') : left}${typeof right === 'boolean' ? (right ? 'TRUE' : 'FALSE') : right}`;
        }
        return left;
      };

      const parseCompare = (): ScalarVal => {
        let left = parseConcat();
        const cmpOps = new Set(['=', '==', '<>', '!=', '<', '<=', '>', '>=']);
        while (peek()?.type === 'op' && cmpOps.has((peek() as { value: string }).value)) {
          const op = (next() as { value: string }).value;
          const right = parseConcat();
          const aNum = toNumberOptional(left);
          const bNum = toNumberOptional(right);
          const bothNumeric = aNum !== null && bNum !== null;
          const l = bothNumeric ? aNum : String(left);
          const r = bothNumeric ? bNum : String(right);
          if (op === '=' || op === '==') left = l === r;
          else if (op === '<>' || op === '!=') left = l !== r;
          else if (op === '<') left = l < r;
          else if (op === '<=') left = l <= r;
          else if (op === '>') left = l > r;
          else left = l >= r;
        }
        return left;
      };

      const result = parseCompare();
      if (pos !== tokens.length) throw new FormulaEvalError('#ERROR!');
      const cell: EvaluatedCell = {
        raw,
        value: result,
        display: formatCellDisplay(result, column.format),
        isFormula: true,
      };
      memo.set(key, cell);
      return cell;
    } catch (error) {
      const code = error instanceof FormulaEvalError ? error.code : '#ERROR!';
      const cell: EvaluatedCell = { raw, value: code, display: code, isFormula: true, error: code };
      memo.set(key, cell);
      return cell;
    } finally {
      visiting.delete(key);
    }
  };

  const cells: Record<string, EvaluatedCell> = {};
  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < colCount; c++) {
      cells[`${c},${r}`] = evalCell(c, r);
    }
  }
  return {
    cells,
    get(col: number, row: number): EvaluatedCell {
      return (
        cells[`${col},${row}`] ?? {
          raw: '',
          value: '',
          display: '',
          isFormula: false,
        }
      );
    },
  };
}

export function applySheetPatch(sheet: SheetData, patch: SheetPatch): SheetData {
  const columns: SheetColumn[] = sheet.columns.map(c => ({ ...c }));
  const rows: SheetRow[] = sheet.rows.map(r => ({ id: r.id, cells: { ...r.cells } }));
  const colIds = new Set(columns.map(c => c.id));
  const rowIds = new Set(rows.map(r => r.id));

  if (patch.upsertColumns?.length) {
    for (const item of patch.upsertColumns) {
      const existing =
        (item.id ? columns.find(c => c.id === item.id) : undefined) ??
        (item.index !== undefined ? columns[item.index] : undefined);
      if (existing) {
        existing.title = item.title.trim().slice(0, 120) || existing.title;
        if (item.width !== undefined) existing.width = item.width;
        if (item.align !== undefined) existing.align = item.align;
        if (item.format !== undefined) existing.format = item.format;
      } else {
        if (columns.length >= SHEET_MAX_COLS) throw new Error('DOC_SHEET_COLUMN_LIMIT');
        const id = item.id && !colIds.has(item.id) ? item.id : nextId('col', colIds);
        colIds.add(id);
        columns.push({
          id,
          title: item.title.trim().slice(0, 120) || `列 ${colIndexToLetter(columns.length)}`,
          ...(item.width !== undefined ? { width: item.width } : {}),
          ...(item.align ? { align: item.align } : {}),
          ...(item.format ? { format: item.format } : {}),
        });
      }
    }
  }

  if (patch.deleteColumnIds?.length) {
    const removeIds = new Set(patch.deleteColumnIds);
    const remaining = columns.filter(c => !removeIds.has(c.id));
    if (remaining.length === 0) throw new Error('DOC_SHEET_CANNOT_DELETE_LAST_COLUMN');
    columns.length = 0;
    columns.push(...remaining);
    for (const row of rows) {
      for (const id of removeIds) delete row.cells[id];
    }
  }

  if (patch.deleteRowIndices?.length) {
    const indices = [...new Set(patch.deleteRowIndices)]
      .map(n => n - 1)
      .filter(idx => idx >= 0 && idx < rows.length)
      .sort((a, b) => b - a);
    for (const idx of indices) {
      rows.splice(idx, 1);
    }
  }

  if (patch.appendRows?.length) {
    for (const values of patch.appendRows) {
      if (rows.length >= SHEET_MAX_ROWS) throw new Error('DOC_SHEET_ROW_LIMIT');
      const cells: Record<string, string> = {};
      for (let c = 0; c < columns.length && c < values.length; c++) {
        const val = String(values[c] ?? '').slice(0, SHEET_CELL_MAX);
        if (val !== '') cells[columns[c].id] = val;
      }
      rows.push({ id: nextId('row', rowIds), cells });
    }
  }

  if (patch.setCells?.length) {
    for (const entry of patch.setCells) {
      const coord = parseCellRef(entry.ref);
      if (!coord) throw new Error(`DOC_INVALID_CELL_REF:${entry.ref}`);
      while (columns.length <= coord.col) {
        if (columns.length >= SHEET_MAX_COLS) throw new Error('DOC_SHEET_COLUMN_LIMIT');
        const idx = columns.length;
        columns.push({ id: nextId('col', colIds), title: `列 ${colIndexToLetter(idx)}` });
      }
      while (rows.length <= coord.row) {
        if (rows.length >= SHEET_MAX_ROWS) throw new Error('DOC_SHEET_ROW_LIMIT');
        rows.push({ id: nextId('row', rowIds), cells: {} });
      }
      const colId = columns[coord.col].id;
      const val = entry.value.slice(0, SHEET_CELL_MAX);
      if (val === '') {
        delete rows[coord.row].cells[colId];
      } else {
        rows[coord.row].cells[colId] = val;
      }
    }
  }

  return {
    version: 1,
    columns,
    rows,
    ...(sheet.frozenRows ? { frozenRows: sheet.frozenRows } : {}),
  };
}

export function isBlankSheetRow(sheet: SheetData, rowIndex: number): boolean {
  const row = sheet.rows[rowIndex];
  if (!row) return true;
  return sheet.columns.every(col => (row.cells[col.id] ?? '').trim() === '');
}

const SUMMARY_LABEL_RE = /^(合计|总计|小计|汇总|均值|平均|total|subtotal|sum|average)($|[\s:：（(])/i;
const SUMMARY_FORMULA_RE = /^=\s*(SUM|AVERAGE|AVG|COUNT|MIN|MAX)\s*\(\s*\$?[A-Za-z]{1,3}\$?\d+\s*:/i;

export function isSummarySheetRow(sheet: SheetData, rowIndex: number): boolean {
  const row = sheet.rows[rowIndex];
  if (!row) return false;
  const firstColId = sheet.columns[0]?.id ?? '';
  const firstRaw = (row.cells[firstColId] ?? '').trim();
  if (firstRaw && !firstRaw.startsWith('=') && SUMMARY_LABEL_RE.test(firstRaw)) {
    return true;
  }
  if (!firstRaw) {
    return sheet.columns.some(col => SUMMARY_FORMULA_RE.test((row.cells[col.id] ?? '').trim()));
  }
  return false;
}

export function remapFormulaRowRefs(raw: string, oldToNewRow: ReadonlyMap<number, number>): string {
  if (!raw.trim().startsWith('=')) return raw;
  return raw.replace(
    /("(?:[^"]|"")*")|(\$?[A-Za-z]{1,3}\$?[1-9]\d*\s*:\s*\$?[A-Za-z]{1,3}\$?[1-9]\d*)|(\$?[A-Za-z]{1,3})(\$?)([1-9]\d*)(?![A-Za-z0-9_(])/g,
    (
      match,
      quoted: string | undefined,
      rangeRef: string | undefined,
      colPart: string | undefined,
      rowDollar: string | undefined,
      rowDigits: string | undefined,
    ) => {
      if (quoted || rangeRef || !colPart || !rowDigits || rowDollar) return match;
      const oldRow = Number.parseInt(rowDigits, 10) - 1;
      const mapped = oldToNewRow.get(oldRow);
      return mapped !== undefined ? `${colPart}${mapped + 1}` : match;
    },
  );
}

export function sortSheetRows(
  sheet: SheetData,
  colIndex: number,
  dir: 'asc' | 'desc',
): { sheet: SheetData; oldToNewRow: number[] } {
  const rowCount = sheet.rows.length;
  const identity = sheet.rows.map((_, i) => i);
  if (rowCount < 2 || !sheet.columns[colIndex]) {
    return { sheet, oldToNewRow: identity };
  }

  const evaluated = evaluateSheet(sheet);
  const newOrder: number[] = [];

  const sortSegment = (segment: number[]) => {
    if (segment.length <= 1) {
      newOrder.push(...segment);
      return;
    }
    const dataIndices: number[] = [];
    const blankIndices: number[] = [];
    for (const rIdx of segment) {
      if (isBlankSheetRow(sheet, rIdx)) blankIndices.push(rIdx);
      else dataIndices.push(rIdx);
    }

    dataIndices.sort((a, b) => {
      const aCell = evaluated.get(colIndex, a);
      const bCell = evaluated.get(colIndex, b);
      const aEmpty = aCell.raw.trim() === '' && aCell.display === '';
      const bEmpty = bCell.raw.trim() === '' && bCell.display === '';
      if (aEmpty && bEmpty) return a - b;
      if (aEmpty) return 1;
      if (bEmpty) return -1;

      const aNum = typeof aCell.value === 'number' && Number.isFinite(aCell.value);
      const bNum = typeof bCell.value === 'number' && Number.isFinite(bCell.value);
      let cmp = 0;
      if (aNum && bNum) {
        cmp = (aCell.value as number) - (bCell.value as number);
      } else if (aNum !== bNum) {
        cmp = aNum ? -1 : 1;
      } else {
        cmp = String(aCell.display).localeCompare(String(bCell.display), 'zh-CN', { numeric: true });
      }
      if (cmp !== 0) return dir === 'asc' ? cmp : -cmp;
      return a - b;
    });

    newOrder.push(...dataIndices, ...blankIndices);
  };

  let segment: number[] = [];
  for (let r = 0; r < rowCount; r++) {
    if (isSummarySheetRow(sheet, r)) {
      if (segment.length > 0) {
        sortSegment(segment);
        segment = [];
      }
      newOrder.push(r);
    } else {
      segment.push(r);
    }
  }
  if (segment.length > 0) sortSegment(segment);

  const oldToNewRow = new Array<number>(rowCount);
  newOrder.forEach((oldIdx, newIdx) => {
    oldToNewRow[oldIdx] = newIdx;
  });
  const rowMap = new Map<number, number>(oldToNewRow.map((newIdx, oldIdx) => [oldIdx, newIdx]));

  const remappedRows: SheetRow[] = newOrder.map(oldIdx => {
    const src = sheet.rows[oldIdx];
    const cells: Record<string, string> = {};
    for (const [k, v] of Object.entries(src.cells)) {
      cells[k] = remapFormulaRowRefs(v, rowMap);
    }
    return { id: src.id, cells };
  });

  return {
    sheet: {
      ...sheet,
      rows: remappedRows,
    },
    oldToNewRow,
  };
}
