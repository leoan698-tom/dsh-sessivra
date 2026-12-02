import {
  boardToMermaid,
  createDefaultBoard,
  parseMermaidToBoard,
  type BoardColor,
  type BoardData,
  type BoardEdge,
  type BoardNode,
  type BoardNodeType,
} from './doc-board.js';
import {
  colIndexToLetter,
  createDefaultSheet,
  evaluateSheet,
  formatCellRef,
  isBlankSheetRow,
  isSummarySheetRow,
  parseRangeRef,
  type SheetData,
} from './doc-sheet-formula.js';

const NODE_TYPE_ZH: Record<BoardNodeType, string> = {
  card: '卡片',
  sticky: '便签',
  diamond: '决策菱形',
  frame: '分组框',
  text: '文本',
};

function resolveBoardScope(
  board: BoardData,
  selectedNodeIds?: readonly string[],
): { nodes: BoardNode[]; edges: BoardEdge[] } {
  const selected = (selectedNodeIds ?? []).filter(Boolean);
  if (selected.length === 0) {
    return { nodes: board.nodes, edges: board.edges };
  }
  const pickedIds = new Set(selected);
  for (const node of board.nodes) {
    if (node.type !== 'frame' || !pickedIds.has(node.id)) continue;
    for (const candidate of board.nodes) {
      if (candidate.id === node.id) continue;
      const cx = candidate.x + candidate.width / 2;
      const cy = candidate.y + candidate.height / 2;
      if (cx >= node.x && cx <= node.x + node.width && cy >= node.y && cy <= node.y + node.height) {
        pickedIds.add(candidate.id);
      }
    }
  }
  const nodes = board.nodes.filter(n => pickedIds.has(n.id));
  const edges = board.edges.filter(e => pickedIds.has(e.from) && pickedIds.has(e.to));
  return { nodes, edges };
}

function findEnclosingFrame(node: BoardNode, frames: readonly BoardNode[]): BoardNode | undefined {
  if (node.type === 'frame') return undefined;
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  return frames.find(f => f.id !== node.id && cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height);
}

function escapeMdTableCell(raw: string): string {
  return raw.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

export function boardNodesToMarkdownDoc(
  board: BoardData,
  options?: { selectedNodeIds?: readonly string[]; title?: string },
): string {
  const { nodes, edges } = resolveBoardScope(board, options?.selectedNodeIds);
  const heading = options?.title?.trim() || '白板梳理文档';
  const nodeById = new Map(nodes.map(n => [n.id, n]));
  const frames = nodes.filter(n => n.type === 'frame');
  const items = nodes.filter(n => n.type !== 'frame');

  const lines: string[] = [
    `# ${heading}`,
    '',
    `> 由协作白板转化生成：共包含 ${items.length} 个内容节点、${frames.length} 个分组与 ${edges.length} 条连线。`,
    '',
  ];

  const grouped = new Map<string, BoardNode[]>();
  const ungrouped: BoardNode[] = [];
  for (const frame of frames) grouped.set(frame.id, []);
  for (const node of items) {
    const parent = findEnclosingFrame(node, frames);
    if (parent) {
      grouped.get(parent.id)?.push(node);
    } else {
      ungrouped.push(node);
    }
  }

  const renderNodeBlock = (node: BoardNode) => {
    const typeLabel = NODE_TYPE_ZH[node.type] ?? node.type;
    lines.push(`### ${node.title || node.id} (${typeLabel})`);
    lines.push('');
    if (node.body?.trim()) {
      lines.push(node.body.trim());
      lines.push('');
    }
  };

  for (const frame of frames) {
    lines.push(`## 分组：${frame.title || frame.id}`);
    lines.push('');
    if (frame.body?.trim()) {
      lines.push(frame.body.trim());
      lines.push('');
    }
    for (const child of grouped.get(frame.id) ?? []) {
      renderNodeBlock(child);
    }
  }

  if (ungrouped.length > 0) {
    lines.push(frames.length > 0 ? '## 独立节点与说明' : '## 核心模块与节点');
    lines.push('');
    for (const node of ungrouped) {
      renderNodeBlock(node);
    }
  }

  if (edges.length > 0) {
    lines.push('## 流转与依赖关系');
    lines.push('');
    for (const edge of edges) {
      const fromTitle = nodeById.get(edge.from)?.title ?? edge.from;
      const toTitle = nodeById.get(edge.to)?.title ?? edge.to;
      const arrow = edge.style === 'dashed' ? '-.->' : '-->';
      const label = edge.label?.trim() ? ` [${edge.label.trim()}]` : '';
      lines.push(`- **${fromTitle}** ${arrow}${label} **${toTitle}**`);
    }
    lines.push('');
  }

  if (nodes.length > 0) {
    const scopedBoard: BoardData = { ...board, nodes, edges };
    lines.push('## 流程图快照');
    lines.push('');
    lines.push('```mermaid');
    lines.push(boardToMermaid(scopedBoard, 'LR'));
    lines.push('```');
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

export function boardNodesToSheet(
  board: BoardData,
  options?: { selectedNodeIds?: readonly string[] },
): SheetData {
  const { nodes, edges } = resolveBoardScope(board, options?.selectedNodeIds);
  const allFrames = board.nodes.filter(n => n.type === 'frame');
  const nodeById = new Map(board.nodes.map(n => [n.id, n]));

  const ordered = [
    ...nodes.filter(n => n.type === 'frame'),
    ...nodes.filter(n => n.type !== 'frame').sort((a, b) => a.y - b.y || a.x - b.x),
  ];

  const rows = ordered.map(node => {
    const frame = findEnclosingFrame(node, allFrames);
    const outgoing = edges
      .filter(e => e.from === node.id)
      .map(e => {
        const target = nodeById.get(e.to)?.title ?? e.to;
        return e.label?.trim() ? `${target} (${e.label.trim()})` : target;
      })
      .join('；');
    return [
      node.id,
      NODE_TYPE_ZH[node.type] ?? node.type,
      node.title,
      node.body ?? '',
      frame ? frame.title : '',
      outgoing,
    ];
  });

  return createDefaultSheet({
    columns: ['节点 ID', '类型', '名称', '详细说明', '所属分组', '下游连接'],
    rows,
  });
}

export function sheetRangeToMarkdownDoc(
  sheet: SheetData,
  options?: { rangeRef?: string; title?: string },
): string {
  const evaluated = evaluateSheet(sheet);
  const parsedRange = options?.rangeRef ? parseRangeRef(options.rangeRef) : null;
  const maxCol = Math.max(0, sheet.columns.length - 1);
  const maxRow = Math.max(0, sheet.rows.length - 1);

  const startCol = parsedRange ? Math.min(parsedRange.startCol, maxCol) : 0;
  const endCol = parsedRange ? Math.min(parsedRange.endCol, maxCol) : maxCol;
  const startRow = parsedRange ? Math.min(parsedRange.startRow, maxRow) : 0;
  const endRow = parsedRange ? Math.min(parsedRange.endRow, maxRow) : maxRow;

  const sliceCols = sheet.columns.slice(startCol, endCol + 1);
  const lines: string[] = [`# ${options?.title?.trim() || '表格数据报告'}`, ''];

  if (parsedRange) {
    lines.push(
      `> 转换自表格选区 \`${formatCellRef(startCol, startRow)}:${formatCellRef(endCol, endRow)}\`（共 ${Math.max(0, endRow - startRow + 1)} 行、${sliceCols.length} 列）。`,
    );
    lines.push('');
  }

  if (sliceCols.length > 0) {
    const headerRow = `| ${sliceCols.map((c, idx) => escapeMdTableCell(c.title || `列 ${colIndexToLetter(startCol + idx)}`)).join(' | ')} |`;
    const dividerRow = `| ${sliceCols.map(c => (c.align === 'right' ? '---:' : c.align === 'center' ? ':---:' : '---')).join(' | ')} |`;
    lines.push(headerRow);
    lines.push(dividerRow);

    for (let r = startRow; r <= endRow && r < sheet.rows.length; r++) {
      const cells: string[] = [];
      for (let c = startCol; c <= endCol && c < sheet.columns.length; c++) {
        const display = evaluated.get(c, r).display ?? '';
        cells.push(escapeMdTableCell(display));
      }
      lines.push(`| ${cells.join(' | ')} |`);
    }
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

function inferBoardColorFromText(text: string): BoardColor | undefined {
  const lower = text.toLowerCase();
  if (/(完成|通过|上线|已解决|done|ok|pass)/i.test(lower)) return 'green';
  if (/(阻塞|风险|失败|异常|告警|error|fail|block)/i.test(lower)) return 'rose';
  if (/(进行中|待定|评估|warning|wip|pending)/i.test(lower)) return 'amber';
  if (/(决策|审批|评审|decision|review)/i.test(lower)) return 'purple';
  return undefined;
}

export function sheetRangeToBoard(
  sheet: SheetData,
  options?: { rangeRef?: string },
): BoardData {
  const evaluated = evaluateSheet(sheet);
  const parsedRange = options?.rangeRef ? parseRangeRef(options.rangeRef) : null;
  const maxCol = Math.max(0, sheet.columns.length - 1);
  const maxRow = Math.max(0, sheet.rows.length - 1);

  const startCol = parsedRange ? Math.min(parsedRange.startCol, maxCol) : 0;
  const endCol = parsedRange ? Math.min(parsedRange.endCol, maxCol) : maxCol;
  const startRow = parsedRange ? Math.min(parsedRange.startRow, maxRow) : 0;
  const endRow = parsedRange ? Math.min(parsedRange.endRow, maxRow) : maxRow;

  const nodes: { id: string; type?: BoardNodeType; title: string; body?: string; color?: BoardColor }[] = [];
  const edges: { from: string; to: string; style?: 'solid' | 'dashed' }[] = [];
  const sequentialIds: string[] = [];

  for (let r = startRow; r <= endRow && r < sheet.rows.length; r++) {
    if (isBlankSheetRow(sheet, r)) continue;
    const values: { colTitle: string; value: string }[] = [];
    for (let c = startCol; c <= endCol && c < sheet.columns.length; c++) {
      const display = evaluated.get(c, r).display?.trim() ?? '';
      values.push({ colTitle: sheet.columns[c]?.title || `列 ${colIndexToLetter(c)}`, value: display });
    }
    const primary = values.find(v => v.value.length > 0)?.value ?? `行 ${r + 1}`;
    const bodyLines = values
      .slice(1)
      .filter(v => v.value.length > 0)
      .map(v => `${v.colTitle}: ${v.value}`);

    const summary = isSummarySheetRow(sheet, r);
    const fullText = values.map(v => v.value).join(' ');
    const inferredColor = summary ? 'green' : inferBoardColorFromText(fullText);
    const nodeId = `row-${r + 1}`;

    nodes.push({
      id: nodeId,
      type: summary ? 'sticky' : 'card',
      title: primary.slice(0, 140),
      ...(bodyLines.length > 0 ? { body: bodyLines.join('\n') } : {}),
      ...(inferredColor ? { color: inferredColor } : { color: 'blue' }),
    });

    if (!summary) {
      sequentialIds.push(nodeId);
    }
  }

  for (let i = 0; i + 1 < sequentialIds.length; i++) {
    edges.push({
      from: sequentialIds[i],
      to: sequentialIds[i + 1],
      style: 'solid',
    });
  }

  return createDefaultBoard({
    autoLayout: 'lr',
    nodes,
    edges,
  });
}

export function markdownTableToSheet(block: { headers: readonly string[]; rows: readonly (readonly string[])[] }): SheetData {
  const sheet = createDefaultSheet({
    columns: [...block.headers],
    rows: block.rows.map(row => [...row]),
  });

  // Apply right-alignment / percent format when non-empty column cells are numeric
  for (let c = 0; c < sheet.columns.length; c++) {
    const colId = sheet.columns[c].id;
    const vals = sheet.rows.map(r => (r.cells[colId] ?? '').trim()).filter(Boolean);
    if (vals.length === 0) continue;
    const allPercent = vals.every(v => /^-?\d+(?:\.\d+)?%$/.test(v));
    const allNumber = vals.every(v => /^-?[\d,]+(?:\.\d+)?$/.test(v));
    if (allPercent) {
      sheet.columns[c].align = 'right';
      sheet.columns[c].format = 'percent';
    } else if (allNumber) {
      sheet.columns[c].align = 'right';
      sheet.columns[c].format = 'number';
    }
  }
  return sheet;
}

export function mermaidCodeToBoard(code: string): BoardData | null {
  const parsed = parseMermaidToBoard(code);
  if (parsed.nodes.length === 0) return null;
  return parsed;
}
