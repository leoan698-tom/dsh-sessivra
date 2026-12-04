import type { TerminalScreenLine, TerminalStyleSpan } from './terminal-schema.js';

export interface SentinelMatch {
  kind: 'start' | 'done';
  commandId: string;
  exitCode?: number;
  cwd?: string;
}

interface CellStyle {
  fg?: string;
  bg?: string;
  bold?: boolean;
  dim?: boolean;
}

interface MutableLine {
  chars: string[];
  styles: (CellStyle | undefined)[];
}

const MAX_BUFFER_LINES = 2000;
const START_LINE_RE = /^__SV_BEGIN_([A-Za-z0-9_-]+)__$/;
const DONE_LINE_RE = /^__SV_END_([A-Za-z0-9_-]+)__:(-?\d+):(.*)$/;
const SENTINEL_NOISE_RE = /^(?:(?:PS\s+[^\n>]*>|[A-Za-z]:\\[^\n>]*>|[^\n$#>]*[$#>])\s*)?(?:@?echo\s*\.\s*&\s*@?echo\s+__SV_(?:BEGIN|END)|@?echo\s+__SV_(?:BEGIN|END)|Write-Output\s+""\s*;\s*Write-Output\s+\("__SV_|\$__sv_ec\s*=\s*if\b|\{\s*printf\s+'\\n__SV_BEGIN_|printf\s+'\\n__SV_|\};\s*__sv_ec=\$\?)/;

const ANSI_FG_MAP: Record<number, string> = {
  30: 'muted',
  31: 'red',
  32: 'green',
  33: 'amber',
  34: 'blue',
  35: 'violet',
  36: 'blue',
  37: 'primary',
  90: 'muted',
  91: 'red',
  92: 'green',
  93: 'amber',
  94: 'blue',
  95: 'violet',
  96: 'blue',
  97: 'primary',
};

const ANSI_BG_MAP: Record<number, string> = {
  41: 'red-soft',
  42: 'green-soft',
  43: 'amber-soft',
  44: 'blue-soft',
  101: 'red-soft',
  102: 'green-soft',
  103: 'amber-soft',
  104: 'blue-soft',
};

function sameStyle(a: CellStyle | undefined, b: CellStyle | undefined): boolean {
  return (a?.fg ?? undefined) === (b?.fg ?? undefined)
    && (a?.bg ?? undefined) === (b?.bg ?? undefined)
    && Boolean(a?.bold) === Boolean(b?.bold)
    && Boolean(a?.dim) === Boolean(b?.dim);
}

function toSpans(line: MutableLine): TerminalStyleSpan[] {
  if (line.chars.length === 0) return [];
  const spans: TerminalStyleSpan[] = [];
  let text = line.chars[0] ?? '';
  let style = line.styles[0];
  for (let i = 1; i < line.chars.length; i++) {
    const ch = line.chars[i] ?? '';
    const st = line.styles[i];
    if (sameStyle(style, st)) {
      text += ch;
    } else {
      spans.push({ text, ...style });
      text = ch;
      style = st;
    }
  }
  if (text) spans.push({ text, ...style });
  return spans;
}

export class TerminalBuffer {
  private lines: MutableLine[] = [{ chars: [], styles: [] }];
  private baseLineNumber = 1;
  private cols = 120;
  private rows = 36;
  private viewportTop = 0;
  private cursorRow = 0;
  private cursorCol = 0;
  private currentStyle: CellStyle = {};
  private escapeState: 'none' | 'esc' | 'esc-skip1' | 'csi' | 'osc' | 'osc-esc' = 'none';
  private escapeBuf = '';
  private revisionValue = 0;
  private listeners = new Set<() => void>();
  private sentinelHandler?: (match: SentinelMatch, lineNumber: number) => void;
  private protocolReplyHandler?: (reply: string) => void;

  setSentinelHandler(handler: ((match: SentinelMatch, lineNumber: number) => void) | undefined): void {
    this.sentinelHandler = handler;
  }

  setProtocolReplyHandler(handler: ((reply: string) => void) | undefined): void {
    this.protocolReplyHandler = handler;
  }

  getCursor(): { lineNumber: number; col: number } {
    return {
      lineNumber: this.baseLineNumber + this.viewportTop + this.cursorRow,
      col: this.cursorCol,
    };
  }

  resize(cols: number, rows: number): void {
    const nextCols = Math.max(20, Math.min(500, Math.floor(cols)));
    const nextRows = Math.max(4, Math.min(200, Math.floor(rows)));
    this.cols = nextCols;
    this.rows = nextRows;
    if (this.cursorRow >= nextRows) {
      this.viewportTop += this.cursorRow - (nextRows - 1);
      this.cursorRow = nextRows - 1;
      this.ensureRow(this.viewportTop + this.cursorRow);
    }
  }

  get revision(): number {
    return this.revisionValue;
  }

  private effectiveCount(): number {
    const minLen = this.viewportTop + this.cursorRow + 1;
    let count = this.lines.length;
    while (count > minLen && this.lines[count - 1]!.chars.length === 0) {
      count--;
    }
    return count;
  }

  get totalLines(): number {
    return this.baseLineNumber + this.effectiveCount() - 1;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    this.revisionValue++;
    for (const listener of this.listeners) listener();
  }

  append(chunk: string): void {
    if (!chunk) return;
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];

      if (this.escapeState === 'esc-skip1') {
        this.escapeState = 'none';
        continue;
      }

      if (this.escapeState === 'esc') {
        if (ch === '[') {
          this.escapeState = 'csi';
          this.escapeBuf = '';
        } else if (ch === ']' || ch === 'P' || ch === '_' || ch === '^') {
          this.escapeState = 'osc';
          this.escapeBuf = '';
        } else if (ch === '(' || ch === ')' || ch === '*' || ch === '+' || ch === '#' || ch === ' ') {
          this.escapeState = 'esc-skip1';
        } else if (ch === 'D') {
          this.lineFeed(false);
          this.escapeState = 'none';
        } else if (ch === 'E') {
          this.lineFeed(true);
          this.escapeState = 'none';
        } else if (ch === 'M') {
          this.reverseIndex();
          this.escapeState = 'none';
        } else {
          this.escapeState = 'none';
        }
        continue;
      }

      if (this.escapeState === 'osc') {
        if (ch === '\x07') {
          this.escapeState = 'none';
          this.escapeBuf = '';
        } else if (ch === '\x1b') {
          this.escapeState = 'osc-esc';
        } else {
          this.escapeBuf += ch;
          if (this.escapeBuf.length > 2048) {
            this.escapeState = 'none';
            this.escapeBuf = '';
          }
        }
        continue;
      }

      if (this.escapeState === 'osc-esc') {
        if (ch === '\\') {
          this.escapeState = 'none';
          this.escapeBuf = '';
        } else {
          this.escapeState = 'osc';
        }
        continue;
      }

      if (this.escapeState === 'csi') {
        this.escapeBuf += ch;
        if (ch >= '@' && ch <= '~') {
          this.applyCsi(this.escapeBuf.slice(0, -1), ch);
          this.escapeState = 'none';
          this.escapeBuf = '';
        } else if (this.escapeBuf.length > 128) {
          this.escapeState = 'none';
          this.escapeBuf = '';
        }
        continue;
      }

      if (ch === '\x1b') {
        this.escapeState = 'esc';
        continue;
      }

      if (ch === '\r') {
        this.cursorCol = 0;
        continue;
      }

      if (ch === '\n') {
        this.lineFeed(true);
        continue;
      }

      if (ch === '\b') {
        if (this.cursorCol > 0) this.cursorCol--;
        continue;
      }

      if (ch === '\t') {
        const spaces = 4 - (this.cursorCol % 4);
        for (let s = 0; s < spaces; s++) this.writeChar(' ');
        continue;
      }

      const code = ch.charCodeAt(0);
      if (code < 0x20 && code !== 0x09) continue;

      this.writeChar(ch);
    }

    this.emitChange();
  }

  private ensureRow(absIdx: number): void {
    while (this.lines.length <= absIdx) {
      this.lines.push({ chars: [], styles: [] });
    }
    if (this.lines.length > MAX_BUFFER_LINES) {
      const overflow = this.lines.length - MAX_BUFFER_LINES;
      this.lines.splice(0, overflow);
      this.baseLineNumber += overflow;
      this.viewportTop = Math.max(0, this.viewportTop - overflow);
    }
  }

  private activeAbsRow(): number {
    const abs = this.viewportTop + this.cursorRow;
    this.ensureRow(abs);
    return abs;
  }

  private activeLine(): MutableLine {
    return this.lines[this.activeAbsRow()]!;
  }

  private writeChar(ch: string): void {
    const line = this.activeLine();
    while (line.chars.length < this.cursorCol) {
      line.chars.push(' ');
      line.styles.push(undefined);
    }
    const styleCopy: CellStyle | undefined =
      this.currentStyle.fg || this.currentStyle.bg || this.currentStyle.bold || this.currentStyle.dim
        ? { ...this.currentStyle }
        : undefined;
    line.chars[this.cursorCol] = ch;
    line.styles[this.cursorCol] = styleCopy;
    this.cursorCol++;
    if (this.cursorCol > this.cols * 8) {
      this.cursorCol = this.cols * 8;
    }
  }

  private settleSentinelAtRow(absIdx: number): boolean {
    const line = this.lines[absIdx];
    if (!line || line.chars.length === 0) return false;
    const trimmed = line.chars.join('').trim();
    const startMatch = START_LINE_RE.exec(trimmed);
    if (startMatch) {
      line.chars = [];
      line.styles = [];
      this.cursorCol = 0;
      this.sentinelHandler?.({ kind: 'start', commandId: startMatch[1]! }, this.baseLineNumber + absIdx);
      return true;
    }
    const doneMatch = DONE_LINE_RE.exec(trimmed);
    if (doneMatch) {
      line.chars = [];
      line.styles = [];
      this.cursorCol = 0;
      this.sentinelHandler?.(
        {
          kind: 'done',
          commandId: doneMatch[1]!,
          exitCode: Number.parseInt(doneMatch[2]!, 10),
          cwd: doneMatch[3] ?? '',
        },
        this.baseLineNumber + absIdx,
      );
      return true;
    }
    if (SENTINEL_NOISE_RE.test(trimmed)) {
      line.chars = [];
      line.styles = [];
      this.cursorCol = 0;
      return true;
    }
    return false;
  }

  private lineFeed(resetCol: boolean): void {
    const settled = this.settleSentinelAtRow(this.viewportTop + this.cursorRow);
    if (resetCol) this.cursorCol = 0;
    if (settled) return;

    if (this.cursorRow + 1 < this.rows) {
      this.cursorRow++;
    } else {
      this.viewportTop++;
    }
    this.ensureRow(this.viewportTop + this.cursorRow);
  }

  private reverseIndex(): void {
    if (this.cursorRow > 0) {
      this.settleSentinelAtRow(this.viewportTop + this.cursorRow);
      this.cursorRow--;
    } else {
      this.lines.splice(this.viewportTop, 0, { chars: [], styles: [] });
      this.ensureRow(this.viewportTop + this.cursorRow);
    }
  }

  private moveCursorRow(nextRow: number): void {
    const clamped = Math.max(0, Math.min(this.rows - 1, nextRow));
    if (clamped !== this.cursorRow) {
      this.settleSentinelAtRow(this.viewportTop + this.cursorRow);
      this.cursorRow = clamped;
    }
    this.ensureRow(this.viewportTop + this.cursorRow);
  }

  private applyCsi(params: string, finalChar: string): void {
    // Reply to ConPTY / terminal DA2 and DECXCPR queries before skipping private sequences
    if (finalChar === 'c' && (params === '>' || params === '>0')) {
      this.protocolReplyHandler?.('\x1b[>0;276;0c');
      return;
    }
    if (finalChar === 'n' && params === '?6') {
      this.protocolReplyHandler?.(`\x1b[?${this.cursorRow + 1};${this.cursorCol + 1}R`);
      return;
    }
    // Ignore other DEC private mode / intermediate sequences such as ?25l, ?25h, ?1049h, >0q
    if (/^[?>=<]/.test(params) || /[!$'" *]$/.test(params)) {
      return;
    }
    if (finalChar === 'c' && (params === '' || params === '0')) {
      this.protocolReplyHandler?.('\x1b[?1;2c');
      return;
    }
    if (finalChar === 'n' && params === '5') {
      this.protocolReplyHandler?.('\x1b[0n');
      return;
    }
    if (finalChar === 'n' && params === '6') {
      this.protocolReplyHandler?.(`\x1b[${this.cursorRow + 1};${this.cursorCol + 1}R`);
      return;
    }
    const parts = params ? params.split(';').map(v => (v === '' ? Number.NaN : Number.parseInt(v, 10))) : [];
    const arg = (idx: number, def = 1) => {
      const val = parts[idx];
      return val !== undefined && !Number.isNaN(val) ? val : def;
    };

    if (finalChar === 'H' || finalChar === 'f') {
      const row = Math.max(1, arg(0, 1));
      const col = Math.max(1, arg(1, 1));
      this.moveCursorRow(row - 1);
      this.cursorCol = col - 1;
      return;
    }
    if (finalChar === 'A') {
      this.moveCursorRow(this.cursorRow - Math.max(1, arg(0, 1)));
      return;
    }
    if (finalChar === 'B') {
      this.moveCursorRow(this.cursorRow + Math.max(1, arg(0, 1)));
      return;
    }
    if (finalChar === 'C') {
      this.cursorCol += Math.max(1, arg(0, 1));
      return;
    }
    if (finalChar === 'D') {
      this.cursorCol = Math.max(0, this.cursorCol - Math.max(1, arg(0, 1)));
      return;
    }
    if (finalChar === 'E') {
      this.moveCursorRow(this.cursorRow + Math.max(1, arg(0, 1)));
      this.cursorCol = 0;
      return;
    }
    if (finalChar === 'F') {
      this.moveCursorRow(this.cursorRow - Math.max(1, arg(0, 1)));
      this.cursorCol = 0;
      return;
    }
    if (finalChar === 'G' || finalChar === '`') {
      this.cursorCol = Math.max(1, arg(0, 1)) - 1;
      return;
    }
    if (finalChar === 'd') {
      this.moveCursorRow(Math.max(1, arg(0, 1)) - 1);
      return;
    }
    if (finalChar === 'S') {
      const n = Math.max(1, arg(0, 1));
      this.settleSentinelAtRow(this.viewportTop + this.cursorRow);
      this.viewportTop += n;
      this.ensureRow(this.viewportTop + this.cursorRow);
      return;
    }
    if (finalChar === 'T') {
      const n = Math.min(this.rows, Math.max(1, arg(0, 1)));
      for (let k = 0; k < n; k++) {
        this.lines.splice(this.viewportTop, 0, { chars: [], styles: [] });
      }
      this.ensureRow(this.viewportTop + this.cursorRow);
      return;
    }
    if (finalChar === 'K') {
      const mode = arg(0, 0);
      const line = this.activeLine();
      if (mode === 0) {
        line.chars.length = Math.min(line.chars.length, this.cursorCol);
        line.styles.length = line.chars.length;
      } else if (mode === 1) {
        const end = Math.min(line.chars.length, this.cursorCol + 1);
        for (let i = 0; i < end; i++) {
          line.chars[i] = ' ';
          line.styles[i] = undefined;
        }
      } else if (mode === 2) {
        line.chars = [];
        line.styles = [];
      }
      return;
    }
    if (finalChar === 'J') {
      const mode = arg(0, 0);
      if (mode === 2 || mode === 3) {
        this.baseLineNumber = this.totalLines + 1;
        this.lines = [{ chars: [], styles: [] }];
        this.viewportTop = 0;
        this.cursorRow = 0;
        this.cursorCol = 0;
      } else if (mode === 0) {
        const abs = this.activeAbsRow();
        const line = this.lines[abs]!;
        line.chars.length = Math.min(line.chars.length, this.cursorCol);
        line.styles.length = line.chars.length;
        this.lines.length = abs + 1;
      }
      return;
    }
    if (finalChar === 'X') {
      const n = Math.max(1, arg(0, 1));
      const line = this.activeLine();
      for (let i = 0; i < n && this.cursorCol + i < line.chars.length; i++) {
        line.chars[this.cursorCol + i] = ' ';
        line.styles[this.cursorCol + i] = undefined;
      }
      return;
    }
    if (finalChar === 'P') {
      const n = Math.max(1, arg(0, 1));
      const line = this.activeLine();
      if (this.cursorCol < line.chars.length) {
        line.chars.splice(this.cursorCol, n);
        line.styles.splice(this.cursorCol, n);
      }
      return;
    }
    if (finalChar === '@') {
      const n = Math.max(1, arg(0, 1));
      const line = this.activeLine();
      while (line.chars.length < this.cursorCol) {
        line.chars.push(' ');
        line.styles.push(undefined);
      }
      for (let i = 0; i < n; i++) {
        line.chars.splice(this.cursorCol, 0, ' ');
        line.styles.splice(this.cursorCol, 0, undefined);
      }
      return;
    }
    if (finalChar === 'm') {
      const codes = params ? params.split(';').map(v => Number.parseInt(v || '0', 10)) : [0];
      for (const code of codes) {
        if (Number.isNaN(code) || code === 0) {
          this.currentStyle = {};
        } else if (code === 1) {
          this.currentStyle.bold = true;
        } else if (code === 2) {
          this.currentStyle.dim = true;
        } else if (code === 22) {
          delete this.currentStyle.bold;
          delete this.currentStyle.dim;
        } else if (code === 39) {
          delete this.currentStyle.fg;
        } else if (code === 49) {
          delete this.currentStyle.bg;
        } else if (ANSI_FG_MAP[code]) {
          this.currentStyle.fg = ANSI_FG_MAP[code];
        } else if (ANSI_BG_MAP[code]) {
          this.currentStyle.bg = ANSI_BG_MAP[code];
        }
      }
    }
  }

  private projectLine(index: number): TerminalScreenLine {
    const line = this.lines[index]!;
    return {
      lineNumber: this.baseLineNumber + index,
      text: line.chars.join(''),
      spans: toSpans(line),
    };
  }

  readLatest(maxLines = 400): { fromLine: number; lines: TerminalScreenLine[] } {
    const end = this.effectiveCount();
    const count = Math.max(1, Math.min(maxLines, end));
    const startIdx = Math.max(0, end - count);
    const projected: TerminalScreenLine[] = [];
    for (let i = startIdx; i < end; i++) {
      projected.push(this.projectLine(i));
    }
    return {
      fromLine: this.baseLineNumber + startIdx,
      lines: projected,
    };
  }

  readRange(fromLine?: number, limit = 200): { fromLine: number; lines: TerminalScreenLine[]; totalLines: number } {
    const total = this.totalLines;
    const endCap = this.effectiveCount();
    const boundedLimit = Math.max(1, Math.min(500, limit));
    const startLine = fromLine !== undefined
      ? Math.max(this.baseLineNumber, Math.min(fromLine, total))
      : Math.max(this.baseLineNumber, total - boundedLimit + 1);
    const startIdx = Math.max(0, startLine - this.baseLineNumber);
    const endIdx = Math.min(endCap, startIdx + boundedLimit);
    const lines: TerminalScreenLine[] = [];
    for (let i = startIdx; i < endIdx; i++) {
      lines.push(this.projectLine(i));
    }
    return { fromLine: startLine, lines, totalLines: total };
  }

  readTextRange(fromLine: number, maxBytes = 12_000): { text: string; truncated: boolean } {
    const end = this.effectiveCount();
    const startIdx = Math.max(0, fromLine - this.baseLineNumber);
    const allLines: string[] = [];
    for (let i = startIdx; i < end; i++) {
      const text = this.lines[i]!.chars.join('');
      if (i === end - 1 && text === '') continue;
      allLines.push(text);
    }
    const joined = allLines.join('\n');
    if (Buffer.byteLength(joined, 'utf8') <= maxBytes) {
      return { text: joined, truncated: false };
    }
    const tail = joined.slice(-Math.max(512, Math.floor(maxBytes / 2)));
    return { text: tail, truncated: true };
  }

  summarizeForModel(fromLine: number, exitCode: number | null, maxBytes = 6_000): { text: string; truncated: boolean } {
    const end = this.effectiveCount();
    const startIdx = Math.max(0, fromLine - this.baseLineNumber);
    const allLines: string[] = [];
    for (let i = startIdx; i < end; i++) {
      const text = this.lines[i]!.chars.join('');
      if (i === end - 1 && text === '') continue;
      allLines.push(text);
    }

    if (allLines.length === 0) return { text: '', truncated: false };
    const full = allLines.join('\n');
    if (Buffer.byteLength(full, 'utf8') <= maxBytes && allLines.length <= 50) {
      return { text: full, truncated: false };
    }

    if (exitCode === 0 || exitCode === null) {
      const tail = allLines.slice(-35).join('\n');
      return {
        text: `[已省略前序 ${Math.max(0, allLines.length - 35)} 行，完整输出可用 sessivra_term_read 查看]\n${tail}`.slice(-maxBytes),
        truncated: true,
      };
    }

    const errIdx = allLines.findIndex(l => /\b(error|err!|exception|failed|fatal|traceback)\b/i.test(l));
    const headWindow = errIdx >= 0 ? allLines.slice(Math.max(0, errIdx - 3), errIdx + 18) : [];
    const tailWindow = allLines.slice(-30);
    const combined = errIdx >= 0 && errIdx < allLines.length - 30
      ? [...headWindow, '... [中间输出已折叠，可用 sessivra_term_read 查看] ...', ...tailWindow].join('\n')
      : tailWindow.join('\n');
    return {
      text: combined.slice(0, maxBytes),
      truncated: true,
    };
  }
}
