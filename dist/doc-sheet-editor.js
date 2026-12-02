import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useRef, useState } from 'react';
import { canStealDomFocus, dismissAllDocTooltips, DocIcons, DocTooltip, focusIfWindowActive } from './doc-icons.js';
import { SHEET_MAX_COLS, SHEET_MAX_ROWS, cellInAnchor, colIndexToLetter, evaluateSheet, formatCellRef, parseSheetContent, serializeSheetContent, sortSheetRows, } from './doc-sheet-formula.js';
export const SHEET_AI_PRESETS = [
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
export function DocSheetEditor({ content, readOnly = false, suggestMode = false, comments, suggestions = [], onSelectComment, onChangeContent, onProposeCellEdit, onDecideSuggestion, onRequestComment, onRequestAskAi, onConvertToDocTab, onConvertToBoardTab, }) {
    const sheet = useMemo(() => parseSheetContent(content), [content]);
    const evaluated = useMemo(() => evaluateSheet(sheet), [sheet]);
    const [active, setActive] = useState({ col: 0, row: 0 });
    const [anchorEnd, setAnchorEnd] = useState({ col: 0, row: 0 });
    const [editingCell, setEditingCell] = useState(null);
    const [cellDraft, setCellDraft] = useState('');
    const [formulaDraft, setFormulaDraft] = useState('');
    const [renamingColId, setRenamingColId] = useState(null);
    const [colDraft, setColDraft] = useState('');
    const [aiMenuOpen, setAiMenuOpen] = useState(false);
    const wrapRef = useRef(null);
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
    const selectionRef = sheet.rows.length === 0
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
        if (!aiMenuOpen)
            return;
        const dismiss = (event) => {
            const target = event.target instanceof Element ? event.target : null;
            if (!target?.closest('[data-sessivra-sheet-ai]'))
                setAiMenuOpen(false);
        };
        const onKey = (event) => {
            if (event.key === 'Escape')
                setAiMenuOpen(false);
        };
        document.addEventListener('mousedown', dismiss);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', dismiss);
            document.removeEventListener('keydown', onKey);
        };
    }, [aiMenuOpen]);
    const openComments = useMemo(() => comments.filter(c => c.status === 'open'), [comments]);
    const pendingSuggestions = useMemo(() => suggestions.filter(s => s.status === 'pending' && Boolean(s.cellRef)), [suggestions]);
    const pendingSuggestionByRef = useMemo(() => {
        const map = new Map();
        for (const s of pendingSuggestions) {
            if (s.cellRef)
                map.set(s.cellRef.toUpperCase(), s);
        }
        return map;
    }, [pendingSuggestions]);
    const findCommentForCell = (col, row) => {
        const ref = formatCellRef(col, row);
        return openComments.find(c => cellInAnchor(col, row, c.anchor?.ref) || c.quote.startsWith(`${ref}:`) || c.quote.startsWith(`${ref} `));
    };
    const commitSheet = (next, meta) => {
        onChangeContent(serializeSheetContent(next), meta);
    };
    const updateCellRaw = (col, row, value) => {
        if (readOnly || !sheet.columns[col] || !sheet.rows[row])
            return;
        const colId = sheet.columns[col].id;
        const current = sheet.rows[row].cells[colId] ?? '';
        if (current === value)
            return;
        if (suggestMode && onProposeCellEdit) {
            onProposeCellEdit(formatCellRef(col, row), current, value);
            return;
        }
        const nextRows = sheet.rows.map((r, rIdx) => {
            if (rIdx !== row)
                return r;
            const cells = { ...r.cells };
            if (value === '')
                delete cells[colId];
            else
                cells[colId] = value;
            return { ...r, cells };
        });
        commitSheet({ ...sheet, rows: nextRows });
    };
    const clearSelection = () => {
        if (readOnly || sheet.rows.length === 0)
            return;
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
        const targetColIds = new Set(sheet.columns.slice(range.startCol, range.endCol + 1).map(c => c.id));
        const nextRows = sheet.rows.map((r, rIdx) => {
            if (rIdx < range.startRow || rIdx > range.endRow)
                return r;
            const cells = { ...r.cells };
            for (const colId of targetColIds)
                delete cells[colId];
            return { ...r, cells };
        });
        commitSheet({ ...sheet, rows: nextRows });
    };
    const selectSingle = (col, row) => {
        const c = Math.max(0, Math.min(sheet.columns.length - 1, col));
        const r = Math.max(0, Math.min(Math.max(0, sheet.rows.length - 1), row));
        setActive({ col: c, row: r });
        setAnchorEnd({ col: c, row: r });
    };
    const startCellEdit = (col, row, initialOverride) => {
        if (readOnly || !sheet.columns[col] || !sheet.rows[row])
            return;
        const raw = initialOverride ?? (sheet.rows[row].cells[sheet.columns[col].id] ?? '');
        setEditingCell({ col, row });
        setCellDraft(raw);
        setFormulaDraft(raw);
    };
    const finishCellEdit = (move) => {
        if (!editingCell)
            return;
        const { col, row } = editingCell;
        setEditingCell(null);
        updateCellRaw(col, row, cellDraft);
        if (move === 'down') {
            selectSingle(col, Math.min(Math.max(0, sheet.rows.length - 1), row + 1));
        }
        else if (move === 'right') {
            selectSingle(Math.min(sheet.columns.length - 1, col + 1), row);
        }
    };
    const mutateColumn = (colIndex, patch) => {
        if (readOnly || !sheet.columns[colIndex])
            return;
        const nextCols = sheet.columns.map((c, idx) => {
            if (idx !== colIndex)
                return c;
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
        if (readOnly || sheet.rows.length >= SHEET_MAX_ROWS)
            return;
        const used = new Set(sheet.rows.map(r => r.id));
        let n = sheet.rows.length + 1;
        while (used.has(`row-${n}`))
            n += 1;
        const nextRows = [...sheet.rows, { id: `row-${n}`, cells: {} }];
        commitSheet({ ...sheet, rows: nextRows });
        selectSingle(safeCol, nextRows.length - 1);
    };
    const deleteActiveRow = () => {
        if (readOnly || sheet.rows.length === 0)
            return;
        const nextRows = sheet.rows.filter((_, idx) => idx !== safeRow);
        commitSheet({ ...sheet, rows: nextRows });
        selectSingle(safeCol, Math.max(0, safeRow - 1));
    };
    const addColumn = () => {
        if (readOnly || sheet.columns.length >= SHEET_MAX_COLS)
            return;
        const used = new Set(sheet.columns.map(c => c.id));
        let n = sheet.columns.length + 1;
        while (used.has(`col-${n}`))
            n += 1;
        const nextCols = [
            ...sheet.columns,
            { id: `col-${n}`, title: `列 ${colIndexToLetter(sheet.columns.length)}` },
        ];
        commitSheet({ ...sheet, columns: nextCols });
        selectSingle(nextCols.length - 1, safeRow);
    };
    const deleteActiveColumn = () => {
        if (readOnly || sheet.columns.length <= 1 || !activeColObj)
            return;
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
    const sortByActiveColumn = (dir) => {
        if (readOnly || sheet.rows.length < 2)
            return;
        const { sheet: sorted, oldToNewRow } = sortSheetRows(sheet, safeCol, dir);
        const nextRow = oldToNewRow[safeRow] ?? safeRow;
        selectSingle(safeCol, nextRow);
        commitSheet(sorted, {
            rowRemap: oldToNewRow,
            summary: `按列 ${colIndexToLetter(safeCol)} ${dir === 'asc' ? '升序' : '降序'}排序`,
        });
    };
    const buildQuoteSummary = () => {
        if (sheet.rows.length === 0)
            return `${selectionRef}: ${activeColObj?.title ?? ''}`;
        if (range.startCol === range.endCol && range.startRow === range.endRow) {
            const val = evaluated.get(safeCol, safeRow).display || '（空）';
            return `${selectionRef} (${activeColObj?.title ?? ''}): ${val}`.slice(0, 300);
        }
        const sample = evaluated.get(range.startCol, range.startRow).display || '…';
        return `${selectionRef} (${range.endRow - range.startRow + 1}行×${range.endCol - range.startCol + 1}列，起始=${sample})`.slice(0, 300);
    };
    const insertFormulaHelper = (fn) => {
        if (readOnly || sheet.rows.length === 0)
            return;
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
        }
        else {
            snippet =
                safeRow > 0
                    ? `=${fn}(${colLetter}1:${colLetter}${safeRow})`
                    : `=${fn}(${colLetter}1:${colLetter}${sheet.rows.length})`;
        }
        setFormulaDraft(snippet);
        updateCellRaw(safeCol, safeRow, snippet);
    };
    return (_jsxs("div", { className: "sessivra-sheet-page", "data-sessivra-sheet-editor": "true", onKeyDown: e => {
            if (editingCell)
                return;
            const target = e.target;
            if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA'))
                return;
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                selectSingle(safeCol, safeRow + 1);
            }
            else if (e.key === 'ArrowUp') {
                e.preventDefault();
                selectSingle(safeCol, safeRow - 1);
            }
            else if (e.key === 'ArrowRight' || e.key === 'Tab') {
                e.preventDefault();
                selectSingle(safeCol + 1, safeRow);
            }
            else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                selectSingle(safeCol - 1, safeRow);
            }
            else if (e.key === 'Enter') {
                e.preventDefault();
                startCellEdit(safeCol, safeRow);
            }
            else if ((e.key === 'Delete' || e.key === 'Backspace') && !readOnly) {
                e.preventDefault();
                clearSelection();
            }
        }, children: [_jsxs("div", { className: "sessivra-sheet-bar", children: [_jsx("span", { className: "sessivra-sheet-ref-badge", "data-sessivra-sheet-ref": "true", title: "\u5F53\u524D\u9009\u4E2D\u5355\u5143\u683C/\u533A\u57DF", children: selectionRef }), _jsx("span", { className: "sessivra-sheet-fx", "aria-hidden": "true", children: "fx" }), _jsx("input", { id: "sessivra-sheet-fx-input", className: "sessivra-sheet-formula-input", "aria-label": "\u516C\u5F0F\u4E0E\u5355\u5143\u683C\u7F16\u8F91\u680F", placeholder: readOnly ? '只读模式' : '输入数值、文本或 =SUM(B1:B2) 公式', value: formulaDraft, readOnly: readOnly || sheet.rows.length === 0, onChange: e => setFormulaDraft(e.target.value), onBlur: () => {
                            if (!readOnly && formulaDraft !== activeRaw) {
                                updateCellRaw(safeCol, safeRow, formulaDraft);
                            }
                        }, onKeyDown: e => {
                            if (e.nativeEvent.isComposing || e.keyCode === 229)
                                return;
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                updateCellRaw(safeCol, safeRow, formulaDraft);
                                focusIfWindowActive(wrapRef.current);
                            }
                            else if (e.key === 'Escape') {
                                setFormulaDraft(activeRaw);
                            }
                        } }), !readOnly && (_jsxs("div", { className: "sessivra-sheet-col-controls", children: [_jsx(DocTooltip, { label: "\u63D2\u5165 SUM \u6C42\u548C\u516C\u5F0F", side: "top", children: _jsx("button", { id: "sessivra-sheet-fn-sum", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u63D2\u5165 SUM \u6C42\u548C\u516C\u5F0F", onClick: () => insertFormulaHelper('SUM'), children: _jsx(DocIcons.sigmaSum, { size: 14 }) }) }), _jsx(DocTooltip, { label: "\u63D2\u5165 AVERAGE \u5747\u503C\u516C\u5F0F", side: "top", children: _jsx("button", { id: "sessivra-sheet-fn-avg", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u63D2\u5165 AVERAGE \u5747\u503C\u516C\u5F0F", onClick: () => insertFormulaHelper('AVERAGE'), children: _jsx(DocIcons.avgBar, { size: 14 }) }) }), _jsx(DocTooltip, { label: "\u63D2\u5165 IF \u6761\u4EF6\u516C\u5F0F", side: "top", children: _jsx("button", { id: "sessivra-sheet-fn-if", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u63D2\u5165 IF \u6761\u4EF6\u516C\u5F0F", onClick: () => insertFormulaHelper('IF'), children: _jsx(DocIcons.branchIf, { size: 14 }) }) }), _jsx(DocTooltip, { label: "\u5F53\u524D\u5217\u6570\u503C\u683C\u5F0F", side: "top", children: _jsxs("select", { id: "sessivra-sheet-col-format", className: "sessivra-sheet-select", "aria-label": "\u5F53\u524D\u5217\u683C\u5F0F", value: activeColObj?.format ?? 'text', onChange: e => mutateColumn(safeCol, { format: e.target.value }), children: [_jsx("option", { value: "text", children: "\u5E38\u89C4/\u6587\u672C" }), _jsx("option", { value: "number", children: "\u6570\u503C" }), _jsx("option", { value: "currency", children: "\u91D1\u989D \u00A5" }), _jsx("option", { value: "percent", children: "\u767E\u5206\u6BD4 %" })] }) }), _jsx(DocTooltip, { label: "\u5F53\u524D\u5217\u5BF9\u9F50\u65B9\u5F0F", side: "top", children: _jsxs("select", { id: "sessivra-sheet-col-align", className: "sessivra-sheet-select", "aria-label": "\u5F53\u524D\u5217\u5BF9\u9F50", value: activeColObj?.align ?? 'left', onChange: e => mutateColumn(safeCol, { align: e.target.value }), children: [_jsx("option", { value: "left", children: "\u5DE6\u5BF9\u9F50" }), _jsx("option", { value: "center", children: "\u5C45\u4E2D" }), _jsx("option", { value: "right", children: "\u53F3\u5BF9\u9F50" })] }) }), _jsx(DocTooltip, { label: "\u6309\u5F53\u524D\u5217\u5347\u5E8F\u6392\u5E8F", side: "top", children: _jsx("button", { id: "sessivra-sheet-sort-asc", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u6309\u5F53\u524D\u5217\u5347\u5E8F", onClick: () => sortByActiveColumn('asc'), children: _jsx(DocIcons.sortAsc, { size: 14 }) }) }), _jsx(DocTooltip, { label: "\u6309\u5F53\u524D\u5217\u964D\u5E8F\u6392\u5E8F", side: "top", children: _jsx("button", { id: "sessivra-sheet-sort-desc", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u6309\u5F53\u524D\u5217\u964D\u5E8F", onClick: () => sortByActiveColumn('desc'), children: _jsx(DocIcons.sortDesc, { size: 14 }) }) })] }))] }), (() => {
                const activeSug = pendingSuggestionByRef.get(formatCellRef(safeCol, safeRow).toUpperCase()) ?? pendingSuggestions[0];
                if (!activeSug)
                    return null;
                return (_jsxs("div", { className: "sessivra-sheet-sug-bar", "data-sessivra-sheet-sug-bar": activeSug.id, children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0 }, children: [_jsx("span", { className: "sessivra-sheet-ref-badge", children: activeSug.cellRef }), _jsxs("span", { style: { color: '#15803d', fontWeight: 600 }, children: ["\u5EFA\u8BAE\u4FEE\u6539", activeSug.reason ? `（${activeSug.reason}）` : '', "\uFF1A"] }), _jsx("span", { className: "sessivra-doc-diff-del", children: activeSug.oldText || '（空）' }), _jsx("span", { children: "\u2192" }), _jsx("span", { className: "sessivra-doc-diff-ins", children: activeSug.newText || '（清空）' })] }), onDecideSuggestion && (_jsxs("div", { style: { display: 'inline-flex', alignItems: 'center', gap: 4 }, children: [_jsx(DocTooltip, { label: "\u63A5\u53D7\u5355\u5143\u683C\u4FEE\u8BA2\u5EFA\u8BAE", side: "top", children: _jsx("button", { id: `sessivra-sheet-sug-accept-${activeSug.id}`, type: "button", className: "sessivra-doc-icon-btn sessivra-doc-btn-accept", "aria-label": "\u63A5\u53D7\u5EFA\u8BAE", onClick: () => onDecideSuggestion(activeSug.id, 'accept'), children: _jsx(DocIcons.check, { size: 13 }) }) }), _jsx(DocTooltip, { label: "\u62D2\u7EDD\u5355\u5143\u683C\u4FEE\u8BA2\u5EFA\u8BAE", side: "top", children: _jsx("button", { id: `sessivra-sheet-sug-reject-${activeSug.id}`, type: "button", className: "sessivra-doc-icon-btn sessivra-doc-btn-reject", "aria-label": "\u62D2\u7EDD\u5EFA\u8BAE", onClick: () => onDecideSuggestion(activeSug.id, 'reject'), children: _jsx(DocIcons.close, { size: 13 }) }) })] }))] }));
            })(), _jsx("div", { ref: wrapRef, className: "sessivra-sheet-grid-wrap", tabIndex: 0, children: _jsxs("table", { className: "sessivra-sheet-grid", role: "grid", "aria-label": "\u534F\u4F5C\u8868\u683C\u7F51\u683C", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { className: "sessivra-sheet-corner", "aria-label": "\u884C\u53F7", children: "#" }), sheet.columns.map((col, cIdx) => (_jsx("th", { className: "sessivra-sheet-col-head", "data-selected": cIdx >= range.startCol && cIdx <= range.endCol, style: col.width ? { width: col.width, minWidth: col.width } : { minWidth: 112 }, onClick: () => selectSingle(cIdx, 0), onDoubleClick: () => {
                                            if (readOnly)
                                                return;
                                            setRenamingColId(col.id);
                                            setColDraft(col.title);
                                        }, title: "\u70B9\u51FB\u9009\u4E2D\u5217\uFF0C\u53CC\u51FB\u91CD\u547D\u540D\u5217\u6807\u9898", children: renamingColId === col.id ? (_jsx("input", { className: "sessivra-doc-edit-input", style: { height: 22, padding: '1px 4px', fontSize: 12 }, autoFocus: canStealDomFocus(), "aria-label": `重命名列 ${colIndexToLetter(cIdx)}`, value: colDraft, onChange: e => setColDraft(e.target.value), onBlur: () => {
                                                setRenamingColId(null);
                                                mutateColumn(cIdx, { title: colDraft });
                                            }, onKeyDown: e => {
                                                if (e.key === 'Enter') {
                                                    setRenamingColId(null);
                                                    mutateColumn(cIdx, { title: colDraft });
                                                }
                                                else if (e.key === 'Escape') {
                                                    setRenamingColId(null);
                                                }
                                            } })) : (_jsxs("button", { id: `sessivra-sheet-col-${colIndexToLetter(cIdx)}`, type: "button", className: "sessivra-sheet-col-btn", "aria-label": `选中列 ${colIndexToLetter(cIdx)} ${col.title}`, onClick: e => {
                                                e.stopPropagation();
                                                selectSingle(cIdx, 0);
                                            }, children: [_jsx("span", { className: "sessivra-sheet-col-letter", children: colIndexToLetter(cIdx) }), _jsx("span", { children: col.title })] })) }, col.id)))] }) }), _jsx("tbody", { children: sheet.rows.length === 0 ? (_jsx("tr", { children: _jsx("td", { colSpan: sheet.columns.length + 1, style: { padding: 18, textAlign: 'center', color: 'var(--dsw-alias-label-secondary,#6b7280)' }, children: "\u6682\u65E0\u6570\u636E\u884C\uFF0C\u70B9\u51FB\u4E0B\u65B9\u300C+ \u6DFB\u52A0\u884C\u300D\u5F00\u59CB\u586B\u5199\u3002" }) })) : (sheet.rows.map((row, rIdx) => (_jsxs("tr", { children: [_jsx("th", { className: "sessivra-sheet-row-head", "data-selected": rIdx >= range.startRow && rIdx <= range.endRow, onClick: () => selectSingle(safeCol, rIdx), children: rIdx + 1 }), sheet.columns.map((col, cIdx) => {
                                        const cellRef = formatCellRef(cIdx, rIdx);
                                        const isEditing = editingCell?.col === cIdx && editingCell?.row === rIdx;
                                        const isActive = cIdx === safeCol && rIdx === safeRow;
                                        const inRange = cIdx >= range.startCol &&
                                            cIdx <= range.endCol &&
                                            rIdx >= range.startRow &&
                                            rIdx <= range.endRow;
                                        const evalCell = evaluated.get(cIdx, rIdx);
                                        const matchingComment = findCommentForCell(cIdx, rIdx);
                                        const pendingCellSug = pendingSuggestionByRef.get(cellRef.toUpperCase());
                                        return (_jsx("td", { className: "sessivra-sheet-cell", "data-cell-ref": cellRef, "data-selected": isActive, "data-in-range": inRange, "data-commented": Boolean(matchingComment), "data-suggested": Boolean(pendingCellSug), onClick: e => {
                                                if (e.shiftKey) {
                                                    setAnchorEnd({ col: cIdx, row: rIdx });
                                                }
                                                else {
                                                    if (editingCell && (editingCell.col !== cIdx || editingCell.row !== rIdx)) {
                                                        finishCellEdit();
                                                    }
                                                    selectSingle(cIdx, rIdx);
                                                }
                                                if (matchingComment)
                                                    onSelectComment(matchingComment.id);
                                                focusIfWindowActive(wrapRef.current);
                                            }, onDoubleClick: () => startCellEdit(cIdx, rIdx), title: pendingCellSug
                                                ? `${cellRef} 待确认建议: "${pendingCellSug.oldText || '空'}" → "${pendingCellSug.newText || '清空'}"`
                                                : evalCell.isFormula
                                                    ? `${cellRef}: ${evalCell.raw} → ${evalCell.display}`
                                                    : `${cellRef}: ${evalCell.display}`, children: isEditing ? (_jsx("input", { className: "sessivra-sheet-cell-input", "aria-label": `编辑单元格 ${cellRef}`, autoFocus: canStealDomFocus(), value: cellDraft, onChange: e => {
                                                    setCellDraft(e.target.value);
                                                    setFormulaDraft(e.target.value);
                                                }, onBlur: () => finishCellEdit(), onKeyDown: e => {
                                                    if (e.nativeEvent.isComposing || e.keyCode === 229)
                                                        return;
                                                    if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        finishCellEdit('down');
                                                        focusIfWindowActive(wrapRef.current);
                                                    }
                                                    else if (e.key === 'Tab') {
                                                        e.preventDefault();
                                                        finishCellEdit('right');
                                                        focusIfWindowActive(wrapRef.current);
                                                    }
                                                    else if (e.key === 'Escape') {
                                                        e.preventDefault();
                                                        setEditingCell(null);
                                                        setFormulaDraft(activeRaw);
                                                        focusIfWindowActive(wrapRef.current);
                                                    }
                                                } })) : pendingCellSug ? (_jsx("div", { className: "sessivra-sheet-cell-view", "data-align": col.align ?? 'left', children: _jsxs("span", { className: "sessivra-sheet-sug-inline", children: [_jsx("span", { className: "sessivra-doc-diff-del", children: pendingCellSug.oldText || '空' }), _jsx("span", { className: "sessivra-doc-diff-ins", children: pendingCellSug.newText || '清空' })] }) })) : (_jsx("div", { className: "sessivra-sheet-cell-view", "data-align": col.align ?? 'left', "data-error": Boolean(evalCell.error), children: evalCell.display })) }, col.id));
                                    })] }, row.id)))) })] }) }), _jsxs("div", { className: "sessivra-sheet-actions", children: [_jsx("div", { className: "sessivra-sheet-actions-group", children: !readOnly && (_jsxs(_Fragment, { children: [_jsx(DocTooltip, { label: "\u6DFB\u52A0\u884C", side: "top", children: _jsx("button", { id: "sessivra-sheet-add-row", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u6DFB\u52A0\u884C", onClick: addRow, children: _jsx(DocIcons.addRow, { size: 15 }) }) }), _jsx(DocTooltip, { label: "\u6DFB\u52A0\u5217", side: "top", children: _jsx("button", { id: "sessivra-sheet-add-col", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u6DFB\u52A0\u5217", onClick: addColumn, children: _jsx(DocIcons.addCol, { size: 15 }) }) }), _jsx(DocTooltip, { label: "\u5220\u9664\u5F53\u524D\u884C", side: "top", children: _jsx("button", { id: "sessivra-sheet-del-row", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u5220\u9664\u5F53\u524D\u884C", disabled: sheet.rows.length === 0, onClick: deleteActiveRow, children: _jsx(DocIcons.delRow, { size: 15 }) }) }), _jsx(DocTooltip, { label: "\u5220\u9664\u5F53\u524D\u5217", side: "top", children: _jsx("button", { id: "sessivra-sheet-del-col", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u5220\u9664\u5F53\u524D\u5217", disabled: sheet.columns.length <= 1, onClick: deleteActiveColumn, children: _jsx(DocIcons.delCol, { size: 15 }) }) })] })) }), _jsxs("div", { className: "sessivra-sheet-actions-group", "data-sessivra-sheet-ai": "true", children: [onConvertToDocTab && (_jsx(DocTooltip, { label: selectionRef.includes(':') ? `将选区 ${selectionRef} 转为文档页签` : '将整张表格转为文档页签', side: "top", children: _jsx("button", { id: "sessivra-sheet-to-doc-tab", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u8F6C\u4E3A\u6587\u6863\u9875\u7B7E", onClick: () => onConvertToDocTab(sheet, selectionRef.includes(':') ? selectionRef : undefined), children: _jsx(DocIcons.doc, { size: 15 }) }) })), onConvertToBoardTab && (_jsx(DocTooltip, { label: selectionRef.includes(':') ? `将选区 ${selectionRef} 转为白板页签` : '将整张表格转为白板页签', side: "top", children: _jsx("button", { id: "sessivra-sheet-to-board-tab", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u8F6C\u4E3A\u767D\u677F\u9875\u7B7E", onClick: () => onConvertToBoardTab(sheet, selectionRef.includes(':') ? selectionRef : undefined), children: _jsx(DocIcons.board, { size: 15 }) }) })), _jsx(DocTooltip, { label: `批注单元格 ${selectionRef}`, side: "top", children: _jsxs("button", { id: "sessivra-sheet-comment-cell", type: "button", className: "sessivra-doc-icon-pill", "aria-label": `批注单元格 (${selectionRef})`, onClick: () => onRequestComment(selectionRef, buildQuoteSummary()), children: [_jsx(DocIcons.comment, { size: 14 }), _jsx("span", { className: "sessivra-sheet-btn-ref", children: selectionRef })] }) }), _jsxs("div", { style: { position: 'relative' }, children: [_jsx(DocTooltip, { label: "AI \u8868\u683C\u52A9\u624B\uFF08\u516C\u5F0F\u3001\u6E05\u6D17\u3001\u6C47\u603B\uFF09", side: "top", disabled: aiMenuOpen, children: _jsxs("button", { id: "sessivra-sheet-ai-assistant", type: "button", className: "sessivra-doc-icon-pill", "data-sessivra-sheet-ai-btn": "true", "aria-label": "AI \u8868\u683C\u52A9\u624B", "aria-haspopup": "menu", "aria-expanded": aiMenuOpen, onClick: () => {
                                                dismissAllDocTooltips();
                                                setAiMenuOpen(prev => !prev);
                                            }, children: [_jsx(DocIcons.magicPen, { size: 14 }), _jsx(DocIcons.chevronDown, { size: 11 })] }) }), aiMenuOpen && (_jsxs("div", { className: "sessivra-doc-ai-menu", style: { left: 'auto', right: 0, top: 'auto', bottom: 32 }, role: "menu", children: [SHEET_AI_PRESETS.map(preset => (_jsx("button", { type: "button", role: "menuitem", className: "sessivra-doc-ai-menu-item", onClick: () => {
                                                    setAiMenuOpen(false);
                                                    onRequestAskAi(selectionRef, buildQuoteSummary(), preset.instruction);
                                                }, children: _jsx("span", { children: preset.label }) }, preset.id))), _jsx("div", { className: "sessivra-doc-ai-menu-sep", role: "separator" }), _jsx("button", { type: "button", role: "menuitem", className: "sessivra-doc-ai-menu-item", onClick: () => {
                                                    setAiMenuOpen(false);
                                                    onRequestAskAi(selectionRef, buildQuoteSummary());
                                                }, children: _jsx("span", { children: "\u81EA\u5B9A\u4E49\u8981\u6C42\u2026" }) })] }))] })] })] })] }));
}
