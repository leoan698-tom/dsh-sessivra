import React, { useEffect, useMemo, useRef, useState } from 'react';
import { canStealDomFocus, dismissAllDocTooltips, DocIcons, DocTooltip, focusIfWindowActive } from './doc-icons.js';
import type { DocComment, DocSuggestion } from './doc-schema.js';
import {
  SHEET_MAX_COLS,
  SHEET_MAX_ROWS,
  cellInAnchor,
  colIndexToLetter,
  evaluateSheet,
  formatCellRef,
  parseSheetContent,
  serializeSheetContent,
  sortSheetRows,
  type SheetCellAlign,
  type SheetCellFormat,
  type SheetData,
} from './doc-sheet-formula.js';

export interface SheetAiPreset {
  id: string;
  label: string;
  instruction: string;
}

export const SHEET_AI_PRESETS: readonly SheetAiPreset[] = [
  {
    id: 'formulas',
    label: '自动补全公式',
    instruction: '请检查当前选区及相关行列，使用 doc_sheet_patch 自动补全汇总或计算公式（如 =SUM、=AVERAGE、=B1*C1 等）。',
  },
  {
    id: 'clean',
    label: '清洗规范当前列',
    instruction: '请清洗并统一当前列的数据格式与表述（数字、单位、命名一致性），使用 doc_sheet_patch 更新单元格。',
  },
  {
    id: 'fill',
    label: '按规律补充数据行',
    instruction: '请根据现有表头和已有行的数据结构，使用 doc_sheet_patch 补充合理、完整的数据行。',
  },
  {
    id: 'analyze',
    label: '汇总分析选中区域',
    instruction: '请结合该协作表格与我选中的区域给出关键结论或异常点说明；如需补充汇总行请使用 doc_sheet_patch。',
  },
];

export interface DocSheetEditorProps {
  content: string;
  readOnly?: boolean;
  suggestMode?: boolean;
  comments: readonly DocComment[];
  suggestions?: readonly DocSuggestion[];
  onSelectComment(commentId: string): void;
  onChangeContent(nextContent: string, meta?: { rowRemap?: number[]; summary?: string }): void;
  onProposeCellEdit?(cellRef: string, oldValue: string, newValue: string): void;
  onDecideSuggestion?(suggestionId: string, decision: 'accept' | 'reject'): void;
  onRequestComment(anchorRef: string, quoteSummary: string): void;
  onRequestAskAi(anchorRef: string, quoteSummary: string, instruction?: string): void;
  onConvertToDocTab?(sheet: SheetData, rangeRef?: string): void;
  onConvertToBoardTab?(sheet: SheetData, rangeRef?: string): void;
}

export function DocSheetEditor({
  content,
  readOnly = false,
  suggestMode = false,
  comments,
  suggestions = [],
  onSelectComment,
  onChangeContent,
  onProposeCellEdit,
  onDecideSuggestion,
  onRequestComment,
  onRequestAskAi,
  onConvertToDocTab,
  onConvertToBoardTab,
}: DocSheetEditorProps) {
  const sheet = useMemo(() => parseSheetContent(content), [content]);
  const evaluated = useMemo(() => evaluateSheet(sheet), [sheet]);

  const [active, setActive] = useState<{ col: number; row: number }>({ col: 0, row: 0 });
  const [anchorEnd, setAnchorEnd] = useState<{ col: number; row: number }>({ col: 0, row: 0 });
  const [editingCell, setEditingCell] = useState<{ col: number; row: number } | null>(null);
  const [cellDraft, setCellDraft] = useState('');
  const [formulaDraft, setFormulaDraft] = useState('');
  const [renamingColId, setRenamingColId] = useState<string | null>(null);
  const [colDraft, setColDraft] = useState('');
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const safeCol = Math.max(0, Math.min(sheet.columns.length - 1, active.col));
  const safeRow = Math.max(0, Math.min(Math.max(0, sheet.rows.length - 1), active.row));
  const safeEndCol = Math.max(0, Math.min(sheet.columns.length - 1, anchorEnd.col));
  const safeEndRow = Math.max(0, Math.min(Math.max(0, sheet.rows.length - 1), anchorEnd.row));

  const range = {
    startCol: Math.min(safeCol, safeEndCol),
    endCol: Math.max(safeCol, safeEndCol),
    startRow: Math.min(safeRow, safeEndRow),
    endRow: Math.max(safeRow, safeEndRow),
  };

  const activeRef = sheet.rows.length > 0 ? formatCellRef(safeCol, safeRow) : `${colIndexToLetter(safeCol)}1`;
  const selectionRef =
    sheet.rows.length === 0
      ? `${colIndexToLetter(safeCol)}1`
      : range.startCol === range.endCol && range.startRow === range.endRow
        ? formatCellRef(range.startCol, range.startRow)
        : `${formatCellRef(range.startCol, range.startRow)}:${formatCellRef(range.endCol, range.endRow)}`;

  const activeColObj = sheet.columns[safeCol];
  const activeRowObj = sheet.rows[safeRow];
  const activeRaw = activeColObj && activeRowObj ? (activeRowObj.cells[activeColObj.id] ?? '') : '';

  useEffect(() => {
    setFormulaDraft(activeRaw);
  }, [activeRef, activeRaw]);

  useEffect(() => {
    if (!aiMenuOpen) return;
    const dismiss = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('[data-sessivra-sheet-ai]')) setAiMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAiMenuOpen(false);
    };
    document.addEventListener('mousedown', dismiss);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', dismiss);
      document.removeEventListener('keydown', onKey);
    };
  }, [aiMenuOpen]);

  const openComments = useMemo(() => comments.filter(c => c.status === 'open'), [comments]);
  const pendingSuggestions = useMemo(
    () => suggestions.filter(s => s.status === 'pending' && Boolean(s.cellRef)),
    [suggestions],
  );
  const pendingSuggestionByRef = useMemo(() => {
    const map = new Map<string, DocSuggestion>();
    for (const s of pendingSuggestions) {
      if (s.cellRef) map.set(s.cellRef.toUpperCase(), s);
    }
    return map;
  }, [pendingSuggestions]);

  const findCommentForCell = (col: number, row: number): DocComment | undefined => {
    const ref = formatCellRef(col, row);
    return openComments.find(
      c => cellInAnchor(col, row, c.anchor?.ref) || c.quote.startsWith(`${ref}:`) || c.quote.startsWith(`${ref} `),
    );
  };

  const commitSheet = (next: SheetData, meta?: { rowRemap?: number[]; summary?: string }) => {
    onChangeContent(serializeSheetContent(next), meta);
  };

  const updateCellRaw = (col: number, row: number, value: string) => {
    if (readOnly || !sheet.columns[col] || !sheet.rows[row]) return;
    const colId = sheet.columns[col].id;
    const current = sheet.rows[row].cells[colId] ?? '';
    if (current === value) return;
    if (suggestMode && onProposeCellEdit) {
      onProposeCellEdit(formatCellRef(col, row), current, value);
      return;
    }
    const nextRows = sheet.rows.map((r, rIdx) => {
      if (rIdx !== row) return r;
      const cells = { ...r.cells };
      if (value === '') delete cells[colId];
      else cells[colId] = value;
      return { ...r, cells };
    });
    commitSheet({ ...sheet, rows: nextRows });
  };

  const clearSelection = () => {
    if (readOnly || sheet.rows.length === 0) return;
    if (suggestMode && onProposeCellEdit) {
      for (let rIdx = range.startRow; rIdx <= range.endRow && rIdx < sheet.rows.length; rIdx++) {
        for (let cIdx = range.startCol; cIdx <= range.endCol && cIdx < sheet.columns.length; cIdx++) {
          const colId = sheet.columns[cIdx].id;
          const current = sheet.rows[rIdx].cells[colId] ?? '';
          if (current !== '') {
            onProposeCellEdit(formatCellRef(cIdx, rIdx), current, '');
          }
        }
      }
      return;
    }
    const targetColIds = new Set(
      sheet.columns.slice(range.startCol, range.endCol + 1).map(c => c.id),
    );
    const nextRows = sheet.rows.map((r, rIdx) => {
      if (rIdx < range.startRow || rIdx > range.endRow) return r;
      const cells = { ...r.cells };
      for (const colId of targetColIds) delete cells[colId];
      return { ...r, cells };
    });
    commitSheet({ ...sheet, rows: nextRows });
  };

  const selectSingle = (col: number, row: number) => {
    const c = Math.max(0, Math.min(sheet.columns.length - 1, col));
    const r = Math.max(0, Math.min(Math.max(0, sheet.rows.length - 1), row));
    setActive({ col: c, row: r });
    setAnchorEnd({ col: c, row: r });
  };

  const startCellEdit = (col: number, row: number, initialOverride?: string) => {
    if (readOnly || !sheet.columns[col] || !sheet.rows[row]) return;
    const raw = initialOverride ?? (sheet.rows[row].cells[sheet.columns[col].id] ?? '');
    setEditingCell({ col, row });
    setCellDraft(raw);
    setFormulaDraft(raw);
  };

  const finishCellEdit = (move?: 'down' | 'right') => {
    if (!editingCell) return;
    const { col, row } = editingCell;
    setEditingCell(null);
    updateCellRaw(col, row, cellDraft);
    if (move === 'down') {
      selectSingle(col, Math.min(Math.max(0, sheet.rows.length - 1), row + 1));
    } else if (move === 'right') {
      selectSingle(Math.min(sheet.columns.length - 1, col + 1), row);
    }
  };

  const mutateColumn = (colIndex: number, patch: { title?: string; align?: SheetCellAlign; format?: SheetCellFormat }) => {
    if (readOnly || !sheet.columns[colIndex]) return;
    const nextCols = sheet.columns.map((c, idx) => {
      if (idx !== colIndex) return c;
      return {
        ...c,
        ...(patch.title !== undefined ? { title: patch.title.trim() || c.title } : {}),
        ...(patch.align !== undefined ? { align: patch.align } : {}),
        ...(patch.format !== undefined ? { format: patch.format } : {}),
      };
    });
    commitSheet({ ...sheet, columns: nextCols });
  };

  const addRow = () => {
    if (readOnly || sheet.rows.length >= SHEET_MAX_ROWS) return;
    const used = new Set(sheet.rows.map(r => r.id));
    let n = sheet.rows.length + 1;
    while (used.has(`row-${n}`)) n += 1;
    const nextRows = [...sheet.rows, { id: `row-${n}`, cells: {} }];
    commitSheet({ ...sheet, rows: nextRows });
    selectSingle(safeCol, nextRows.length - 1);
  };

  const deleteActiveRow = () => {
    if (readOnly || sheet.rows.length === 0) return;
    const nextRows = sheet.rows.filter((_, idx) => idx !== safeRow);
    commitSheet({ ...sheet, rows: nextRows });
    selectSingle(safeCol, Math.max(0, safeRow - 1));
  };

  const addColumn = () => {
    if (readOnly || sheet.columns.length >= SHEET_MAX_COLS) return;
    const used = new Set(sheet.columns.map(c => c.id));
    let n = sheet.columns.length + 1;
    while (used.has(`col-${n}`)) n += 1;
    const nextCols = [
      ...sheet.columns,
      { id: `col-${n}`, title: `列 ${colIndexToLetter(sheet.columns.length)}` },
    ];
    commitSheet({ ...sheet, columns: nextCols });
    selectSingle(nextCols.length - 1, safeRow);
  };

  const deleteActiveColumn = () => {
    if (readOnly || sheet.columns.length <= 1 || !activeColObj) return;
    const removedId = activeColObj.id;
    const nextCols = sheet.columns.filter((_, idx) => idx !== safeCol);
    const nextRows = sheet.rows.map(r => {
      const cells = { ...r.cells };
      delete cells[removedId];
      return { ...r, cells };
    });
    commitSheet({ ...sheet, columns: nextCols, rows: nextRows });
    selectSingle(Math.max(0, safeCol - 1), safeRow);
  };

  const sortByActiveColumn = (dir: 'asc' | 'desc') => {
    if (readOnly || sheet.rows.length < 2) return;
    const { sheet: sorted, oldToNewRow } = sortSheetRows(sheet, safeCol, dir);
    const nextRow = oldToNewRow[safeRow] ?? safeRow;
    selectSingle(safeCol, nextRow);
    commitSheet(sorted, {
      rowRemap: oldToNewRow,
      summary: `按列 ${colIndexToLetter(safeCol)} ${dir === 'asc' ? '升序' : '降序'}排序`,
    });
  };

  const buildQuoteSummary = (): string => {
    if (sheet.rows.length === 0) return `${selectionRef}: ${activeColObj?.title ?? ''}`;
    if (range.startCol === range.endCol && range.startRow === range.endRow) {
      const val = evaluated.get(safeCol, safeRow).display || '（空）';
      return `${selectionRef} (${activeColObj?.title ?? ''}): ${val}`.slice(0, 300);
    }
    const sample = evaluated.get(range.startCol, range.startRow).display || '…';
    return `${selectionRef} (${range.endRow - range.startRow + 1}行×${range.endCol - range.startCol + 1}列，起始=${sample})`.slice(0, 300);
  };

  const insertFormulaHelper = (fn: 'SUM' | 'AVERAGE' | 'IF') => {
    if (readOnly || sheet.rows.length === 0) return;
    const colLetter = colIndexToLetter(safeCol);
    let snippet = '';
    if (fn === 'IF') {
      let refCol = -1;
      for (let c = safeCol - 1; c >= 0; c--) {
        if (typeof evaluated.get(c, safeRow).value === 'number') {
          refCol = c;
          break;
        }
      }
      if (refCol === -1) {
        for (let c = safeCol + 1; c < sheet.columns.length; c++) {
          if (typeof evaluated.get(c, safeRow).value === 'number') {
            refCol = c;
            break;
          }
        }
      }
      if (refCol === -1) {
        for (let c = safeCol - 1; c >= 0; c--) {
          if (typeof evaluated.get(c, 0).value === 'number') {
            refCol = c;
            break;
          }
        }
      }
      if (refCol === -1) {
        refCol = safeCol > 0 ? safeCol - 1 : 0;
      }
      const refCell = formatCellRef(refCol, safeRow);
      snippet = `=IF(${refCell}>0,"是","否")`;
    } else {
      snippet =
        safeRow > 0
          ? `=${fn}(${colLetter}1:${colLetter}${safeRow})`
          : `=${fn}(${colLetter}1:${colLetter}${sheet.rows.length})`;
    }
    setFormulaDraft(snippet);
    updateCellRaw(safeCol, safeRow, snippet);
  };

  return (
    <div
      className="sessivra-sheet-page"
      data-sessivra-sheet-editor="true"
      onKeyDown={e => {
        if (editingCell) return;
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          selectSingle(safeCol, safeRow + 1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          selectSingle(safeCol, safeRow - 1);
        } else if (e.key === 'ArrowRight' || e.key === 'Tab') {
          e.preventDefault();
          selectSingle(safeCol + 1, safeRow);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectSingle(safeCol - 1, safeRow);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          startCellEdit(safeCol, safeRow);
        } else if ((e.key === 'Delete' || e.key === 'Backspace') && !readOnly) {
          e.preventDefault();
          clearSelection();
        }
      }}
    >
      {/* Formula & Format Bar */}
      <div className="sessivra-sheet-bar">
        <span className="sessivra-sheet-ref-badge" data-sessivra-sheet-ref="true" title="当前选中单元格/区域">
          {selectionRef}
        </span>
        <span className="sessivra-sheet-fx" aria-hidden="true">
          fx
        </span>
        <input
          id="sessivra-sheet-fx-input"
          className="sessivra-sheet-formula-input"
          aria-label="公式与单元格编辑栏"
          placeholder={readOnly ? '只读模式' : '输入数值、文本或 =SUM(B1:B2) 公式'}
          value={formulaDraft}
          readOnly={readOnly || sheet.rows.length === 0}
          onChange={e => setFormulaDraft(e.target.value)}
          onBlur={() => {
            if (!readOnly && formulaDraft !== activeRaw) {
              updateCellRaw(safeCol, safeRow, formulaDraft);
            }
          }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              updateCellRaw(safeCol, safeRow, formulaDraft);
              focusIfWindowActive(wrapRef.current);
            } else if (e.key === 'Escape') {
              setFormulaDraft(activeRaw);
            }
          }}
        />
        {!readOnly && (
          <div className="sessivra-sheet-col-controls">
            <DocTooltip label="插入 SUM 求和公式" side="top">
              <button id="sessivra-sheet-fn-sum" type="button" className="sessivra-doc-icon-btn" aria-label="插入 SUM 求和公式" onClick={() => insertFormulaHelper('SUM')}>
                <DocIcons.sigmaSum size={14} />
              </button>
            </DocTooltip>
            <DocTooltip label="插入 AVERAGE 均值公式" side="top">
              <button id="sessivra-sheet-fn-avg" type="button" className="sessivra-doc-icon-btn" aria-label="插入 AVERAGE 均值公式" onClick={() => insertFormulaHelper('AVERAGE')}>
                <DocIcons.avgBar size={14} />
              </button>
            </DocTooltip>
            <DocTooltip label="插入 IF 条件公式" side="top">
              <button id="sessivra-sheet-fn-if" type="button" className="sessivra-doc-icon-btn" aria-label="插入 IF 条件公式" onClick={() => insertFormulaHelper('IF')}>
                <DocIcons.branchIf size={14} />
              </button>
            </DocTooltip>
            <DocTooltip label="当前列数值格式" side="top">
              <select
                id="sessivra-sheet-col-format"
                className="sessivra-sheet-select"
                aria-label="当前列格式"
                value={activeColObj?.format ?? 'text'}
                onChange={e => mutateColumn(safeCol, { format: e.target.value as SheetCellFormat })}
              >
                <option value="text">常规/文本</option>
                <option value="number">数值</option>
                <option value="currency">金额 ¥</option>
                <option value="percent">百分比 %</option>
              </select>
            </DocTooltip>
            <DocTooltip label="当前列对齐方式" side="top">
              <select
                id="sessivra-sheet-col-align"
                className="sessivra-sheet-select"
                aria-label="当前列对齐"
                value={activeColObj?.align ?? 'left'}
                onChange={e => mutateColumn(safeCol, { align: e.target.value as SheetCellAlign })}
              >
                <option value="left">左对齐</option>
                <option value="center">居中</option>
                <option value="right">右对齐</option>
              </select>
            </DocTooltip>
            <DocTooltip label="按当前列升序排序" side="top">
              <button id="sessivra-sheet-sort-asc" type="button" className="sessivra-doc-icon-btn" aria-label="按当前列升序" onClick={() => sortByActiveColumn('asc')}>
                <DocIcons.sortAsc size={14} />
              </button>
            </DocTooltip>
            <DocTooltip label="按当前列降序排序" side="top">
              <button id="sessivra-sheet-sort-desc" type="button" className="sessivra-doc-icon-btn" aria-label="按当前列降序" onClick={() => sortByActiveColumn('desc')}>
                <DocIcons.sortDesc size={14} />
              </button>
            </DocTooltip>
          </div>
        )}
      </div>

      {/* Pending Cell Suggestion Bar */}
      {(() => {
        const activeSug = pendingSuggestionByRef.get(formatCellRef(safeCol, safeRow).toUpperCase()) ?? pendingSuggestions[0];
        if (!activeSug) return null;
        return (
          <div className="sessivra-sheet-sug-bar" data-sessivra-sheet-sug-bar={activeSug.id}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
              <span className="sessivra-sheet-ref-badge">{activeSug.cellRef}</span>
              <span style={{ color: '#15803d', fontWeight: 600 }}>建议修改{activeSug.reason ? `（${activeSug.reason}）` : ''}：</span>
              <span className="sessivra-doc-diff-del">{activeSug.oldText || '（空）'}</span>
              <span>→</span>
              <span className="sessivra-doc-diff-ins">{activeSug.newText || '（清空）'}</span>
            </div>
            {onDecideSuggestion && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <DocTooltip label="接受单元格修订建议" side="top">
                  <button
                    id={`sessivra-sheet-sug-accept-${activeSug.id}`}
                    type="button"
                    className="sessivra-doc-icon-btn sessivra-doc-btn-accept"
                    aria-label="接受建议"
                    onClick={() => onDecideSuggestion(activeSug.id, 'accept')}
                  >
                    <DocIcons.check size={13} />
                  </button>
                </DocTooltip>
                <DocTooltip label="拒绝单元格修订建议" side="top">
                  <button
                    id={`sessivra-sheet-sug-reject-${activeSug.id}`}
                    type="button"
                    className="sessivra-doc-icon-btn sessivra-doc-btn-reject"
                    aria-label="拒绝建议"
                    onClick={() => onDecideSuggestion(activeSug.id, 'reject')}
                  >
                    <DocIcons.close size={13} />
                  </button>
                </DocTooltip>
              </div>
            )}
          </div>
        );
      })()}

      {/* Spreadsheet Grid */}
      <div ref={wrapRef} className="sessivra-sheet-grid-wrap" tabIndex={0}>
        <table className="sessivra-sheet-grid" role="grid" aria-label="协作表格网格">
          <thead>
            <tr>
              <th className="sessivra-sheet-corner" aria-label="行号">
                #
              </th>
              {sheet.columns.map((col, cIdx) => (
                <th
                  key={col.id}
                  className="sessivra-sheet-col-head"
                  data-selected={cIdx >= range.startCol && cIdx <= range.endCol}
                  style={col.width ? { width: col.width, minWidth: col.width } : { minWidth: 112 }}
                  onClick={() => selectSingle(cIdx, 0)}
                  onDoubleClick={() => {
                    if (readOnly) return;
                    setRenamingColId(col.id);
                    setColDraft(col.title);
                  }}
                  title="点击选中列，双击重命名列标题"
                >
                  {renamingColId === col.id ? (
                    <input
                      className="sessivra-doc-edit-input"
                      style={{ height: 22, padding: '1px 4px', fontSize: 12 }}
                      autoFocus={canStealDomFocus()}
                      aria-label={`重命名列 ${colIndexToLetter(cIdx)}`}
                      value={colDraft}
                      onChange={e => setColDraft(e.target.value)}
                      onBlur={() => {
                        setRenamingColId(null);
                        mutateColumn(cIdx, { title: colDraft });
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          setRenamingColId(null);
                          mutateColumn(cIdx, { title: colDraft });
                        } else if (e.key === 'Escape') {
                          setRenamingColId(null);
                        }
                      }}
                    />
                  ) : (
                    <button
                      id={`sessivra-sheet-col-${colIndexToLetter(cIdx)}`}
                      type="button"
                      className="sessivra-sheet-col-btn"
                      aria-label={`选中列 ${colIndexToLetter(cIdx)} ${col.title}`}
                      onClick={e => {
                        e.stopPropagation();
                        selectSingle(cIdx, 0);
                      }}
                    >
                      <span className="sessivra-sheet-col-letter">{colIndexToLetter(cIdx)}</span>
                      <span>{col.title}</span>
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.length === 0 ? (
              <tr>
                <td colSpan={sheet.columns.length + 1} style={{ padding: 18, textAlign: 'center', color: 'var(--dsw-alias-label-secondary,#6b7280)' }}>
                  暂无数据行，点击下方「+ 添加行」开始填写。
                </td>
              </tr>
            ) : (
              sheet.rows.map((row, rIdx) => (
                <tr key={row.id}>
                  <th
                    className="sessivra-sheet-row-head"
                    data-selected={rIdx >= range.startRow && rIdx <= range.endRow}
                    onClick={() => selectSingle(safeCol, rIdx)}
                  >
                    {rIdx + 1}
                  </th>
                  {sheet.columns.map((col, cIdx) => {
                    const cellRef = formatCellRef(cIdx, rIdx);
                    const isEditing = editingCell?.col === cIdx && editingCell?.row === rIdx;
                    const isActive = cIdx === safeCol && rIdx === safeRow;
                    const inRange =
                      cIdx >= range.startCol &&
                      cIdx <= range.endCol &&
                      rIdx >= range.startRow &&
                      rIdx <= range.endRow;
                    const evalCell = evaluated.get(cIdx, rIdx);
                    const matchingComment = findCommentForCell(cIdx, rIdx);
                    const pendingCellSug = pendingSuggestionByRef.get(cellRef.toUpperCase());

                    return (
                      <td
                        key={col.id}
                        className="sessivra-sheet-cell"
                        data-cell-ref={cellRef}
                        data-selected={isActive}
                        data-in-range={inRange}
                        data-commented={Boolean(matchingComment)}
                        data-suggested={Boolean(pendingCellSug)}
                        onClick={e => {
                          if (e.shiftKey) {
                            setAnchorEnd({ col: cIdx, row: rIdx });
                          } else {
                            if (editingCell && (editingCell.col !== cIdx || editingCell.row !== rIdx)) {
                              finishCellEdit();
                            }
                            selectSingle(cIdx, rIdx);
                          }
                          if (matchingComment) onSelectComment(matchingComment.id);
                          focusIfWindowActive(wrapRef.current);
                        }}
                        onDoubleClick={() => startCellEdit(cIdx, rIdx)}
                        title={
                          pendingCellSug
                            ? `${cellRef} 待确认建议: "${pendingCellSug.oldText || '空'}" → "${pendingCellSug.newText || '清空'}"`
                            : evalCell.isFormula
                              ? `${cellRef}: ${evalCell.raw} → ${evalCell.display}`
                              : `${cellRef}: ${evalCell.display}`
                        }
                      >
                        {isEditing ? (
                          <input
                            className="sessivra-sheet-cell-input"
                            aria-label={`编辑单元格 ${cellRef}`}
                            autoFocus={canStealDomFocus()}
                            value={cellDraft}
                            onChange={e => {
                              setCellDraft(e.target.value);
                              setFormulaDraft(e.target.value);
                            }}
                            onBlur={() => finishCellEdit()}
                            onKeyDown={e => {
                              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                finishCellEdit('down');
                                focusIfWindowActive(wrapRef.current);
                              } else if (e.key === 'Tab') {
                                e.preventDefault();
                                finishCellEdit('right');
                                focusIfWindowActive(wrapRef.current);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                setEditingCell(null);
                                setFormulaDraft(activeRaw);
                                focusIfWindowActive(wrapRef.current);
                              }
                            }}
                          />
                        ) : pendingCellSug ? (
                          <div
                            className="sessivra-sheet-cell-view"
                            data-align={col.align ?? 'left'}
                          >
                            <span className="sessivra-sheet-sug-inline">
                              <span className="sessivra-doc-diff-del">{pendingCellSug.oldText || '空'}</span>
                              <span className="sessivra-doc-diff-ins">{pendingCellSug.newText || '清空'}</span>
                            </span>
                          </div>
                        ) : (
                          <div
                            className="sessivra-sheet-cell-view"
                            data-align={col.align ?? 'left'}
                            data-error={Boolean(evalCell.error)}
                          >
                            {evalCell.display}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom Sheet Actions */}
      <div className="sessivra-sheet-actions">
        <div className="sessivra-sheet-actions-group">
          {!readOnly && (
            <>
              <DocTooltip label="添加行" side="top">
                <button id="sessivra-sheet-add-row" type="button" className="sessivra-doc-icon-btn" aria-label="添加行" onClick={addRow}>
                  <DocIcons.addRow size={15} />
                </button>
              </DocTooltip>
              <DocTooltip label="添加列" side="top">
                <button id="sessivra-sheet-add-col" type="button" className="sessivra-doc-icon-btn" aria-label="添加列" onClick={addColumn}>
                  <DocIcons.addCol size={15} />
                </button>
              </DocTooltip>
              <DocTooltip label="删除当前行" side="top">
                <button
                  id="sessivra-sheet-del-row"
                  type="button"
                  className="sessivra-doc-icon-btn"
                  aria-label="删除当前行"
                  disabled={sheet.rows.length === 0}
                  onClick={deleteActiveRow}
                >
                  <DocIcons.delRow size={15} />
                </button>
              </DocTooltip>
              <DocTooltip label="删除当前列" side="top">
                <button
                  id="sessivra-sheet-del-col"
                  type="button"
                  className="sessivra-doc-icon-btn"
                  aria-label="删除当前列"
                  disabled={sheet.columns.length <= 1}
                  onClick={deleteActiveColumn}
                >
                  <DocIcons.delCol size={15} />
                </button>
              </DocTooltip>
            </>
          )}
        </div>

        <div className="sessivra-sheet-actions-group" data-sessivra-sheet-ai="true">
          {onConvertToDocTab && (
            <DocTooltip label={selectionRef.includes(':') ? `将选区 ${selectionRef} 转为文档页签` : '将整张表格转为文档页签'} side="top">
              <button
                id="sessivra-sheet-to-doc-tab"
                type="button"
                className="sessivra-doc-icon-btn"
                aria-label="转为文档页签"
                onClick={() => onConvertToDocTab(sheet, selectionRef.includes(':') ? selectionRef : undefined)}
              >
                <DocIcons.doc size={15} />
              </button>
            </DocTooltip>
          )}
          {onConvertToBoardTab && (
            <DocTooltip label={selectionRef.includes(':') ? `将选区 ${selectionRef} 转为白板页签` : '将整张表格转为白板页签'} side="top">
              <button
                id="sessivra-sheet-to-board-tab"
                type="button"
                className="sessivra-doc-icon-btn"
                aria-label="转为白板页签"
                onClick={() => onConvertToBoardTab(sheet, selectionRef.includes(':') ? selectionRef : undefined)}
              >
                <DocIcons.board size={15} />
              </button>
            </DocTooltip>
          )}
          <DocTooltip label={`批注单元格 ${selectionRef}`} side="top">
            <button
              id="sessivra-sheet-comment-cell"
              type="button"
              className="sessivra-doc-icon-pill"
              aria-label={`批注单元格 (${selectionRef})`}
              onClick={() => onRequestComment(selectionRef, buildQuoteSummary())}
            >
              <DocIcons.comment size={14} />
              <span className="sessivra-sheet-btn-ref">{selectionRef}</span>
            </button>
          </DocTooltip>

          <div style={{ position: 'relative' }}>
            <DocTooltip label="AI 表格助手（公式、清洗、汇总）" side="top" disabled={aiMenuOpen}>
              <button
                id="sessivra-sheet-ai-assistant"
                type="button"
                className="sessivra-doc-icon-pill"
                data-sessivra-sheet-ai-btn="true"
                aria-label="AI 表格助手"
                aria-haspopup="menu"
                aria-expanded={aiMenuOpen}
                onClick={() => {
                  dismissAllDocTooltips();
                  setAiMenuOpen(prev => !prev);
                }}
              >
                <DocIcons.magicPen size={14} />
                <DocIcons.chevronDown size={11} />
              </button>
            </DocTooltip>
            {aiMenuOpen && (
              <div className="sessivra-doc-ai-menu" style={{ left: 'auto', right: 0, top: 'auto', bottom: 32 }} role="menu">
                {SHEET_AI_PRESETS.map(preset => (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitem"
                    className="sessivra-doc-ai-menu-item"
                    onClick={() => {
                      setAiMenuOpen(false);
                      onRequestAskAi(selectionRef, buildQuoteSummary(), preset.instruction);
                    }}
                  >
                    <span>{preset.label}</span>
                  </button>
                ))}
                <div className="sessivra-doc-ai-menu-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="sessivra-doc-ai-menu-item"
                  onClick={() => {
                    setAiMenuOpen(false);
                    onRequestAskAi(selectionRef, buildQuoteSummary());
                  }}
                >
                  <span>自定义要求…</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
