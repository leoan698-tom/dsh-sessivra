import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BOARD_GRID_SIZE,
  BOARD_MAX_NODES,
  applyBoardPatch,
  boardEdgeEndpoints,
  boardEdgePath,
  boardMatchesComment,
  boardToMermaid,
  defaultNodeSize,
  formatBoardEdgeRef,
  formatBoardNodeRef,
  layoutBoard,
  parseBoardContent,
  parseMermaidToBoard,
  serializeBoardContent,
  type BoardColor,
  type BoardData,
  type BoardEdge,
  type BoardEdgeCurve,
  type BoardEdgeStyle,
  type BoardNode,
  type BoardNodeType,
} from './doc-board.js';
import { canStealDomFocus, dismissAllDocTooltips, DocIcons, DocTooltip, focusIfWindowActive } from './doc-icons.js';
import type { DocComment } from './doc-schema.js';

export interface BoardAiPreset {
  id: string;
  label: string;
  instruction: string;
}

export const BOARD_AI_PRESETS: readonly BoardAiPreset[] = [
  {
    id: 'refine',
    label: '细化选中模块为子节点',
    instruction: '请针对我选中的白板节点拆解出更细的子步骤/子模块节点并建立连线，使用 doc_board_patch 更新白板并保持 autoLayout 排版整洁。',
  },
  {
    id: 'exceptions',
    label: '补全异常处理分支',
    instruction: '请检查当前白板流程中的关键路径，使用 doc_board_patch 补充失败/降级/重试等异常处理节点与虚线分支。',
  },
  {
    id: 'polish',
    label: '优化文案与分组',
    instruction: '请使用 doc_board_patch 精简优化节点标题与说明文案，并按逻辑阶段补充或整理 frame 分组框。',
  },
  {
    id: 'summarize',
    label: '总结白板核心结论',
    instruction: '请结合当前白板的节点拓扑与分组，总结核心架构流程、关键决策点以及待确认风险。',
  },
];

const BOARD_COLORS: { id: BoardColor; label: string }[] = [
  { id: 'neutral', label: '中性灰' },
  { id: 'blue', label: '科技蓝' },
  { id: 'green', label: '通过绿' },
  { id: 'amber', label: '便签黄' },
  { id: 'rose', label: '警示红' },
  { id: 'purple', label: '决策紫' },
];

const NODE_TYPE_LABELS: Record<BoardNodeType, string> = {
  card: '卡片',
  sticky: '便签',
  diamond: '决策菱形',
  frame: '分组框',
  text: '文本',
};

const EDGE_COLOR_STROKE = 'var(--dsw-alias-label-secondary,#64748b)';
const EDGE_SELECTED_STROKE = 'var(--dsw-focus-ring-color,#2563eb)';

export interface DocBoardEditorProps {
  content: string;
  readOnly?: boolean;
  comments: readonly DocComment[];
  onSelectComment(commentId: string): void;
  onChangeContent(nextContent: string, meta?: { summary?: string }): void;
  onRequestComment(anchorRef: string, quoteSummary: string): void;
  onRequestAskAi(anchorRef: string, quoteSummary: string, instruction?: string): void;
  onConvertToDocTab?(board: BoardData, selectedNodeIds: readonly string[]): void;
  onConvertToSheetTab?(board: BoardData, selectedNodeIds: readonly string[]): void;
}

type InteractionState =
  | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number }
  | {
      kind: 'drag-nodes';
      startX: number;
      startY: number;
      initialPos: Map<string, { x: number; y: number }>;
      moved: boolean;
    }
  | {
      kind: 'resize-node';
      nodeId: string;
      startX: number;
      startY: number;
      origW: number;
      origH: number;
      moved: boolean;
    }
  | {
      kind: 'connect';
      fromNodeId: string;
      curX: number;
      curY: number;
    };

export function DocBoardEditor({
  content,
  readOnly = false,
  comments,
  onSelectComment,
  onChangeContent,
  onRequestComment,
  onRequestAskAi,
  onConvertToDocTab,
  onConvertToSheetTab,
}: DocBoardEditorProps) {
  const parsedFromProp = useMemo(() => parseBoardContent(content), [content]);
  const [board, setBoard] = useState<BoardData>(parsedFromProp);
  const lastCommittedRef = useRef<string>(serializeBoardContent(parsedFromProp));
  const [undoStack, setUndoStack] = useState<BoardData[]>([]);
  const [redoStack, setRedoStack] = useState<BoardData[]>([]);

  useEffect(() => {
    const incoming = serializeBoardContent(parsedFromProp);
    if (incoming !== lastCommittedRef.current) {
      lastCommittedRef.current = incoming;
      setBoard(parsedFromProp);
      setUndoStack([]);
      setRedoStack([]);
    }
  }, [parsedFromProp]);

  const [tool, setTool] = useState<'select' | 'connect'>('select');
  const [snapGrid, setSnapGrid] = useState(true);
  const [spaceDown, setSpaceDown] = useState(false);
  const [viewport, setViewport] = useState<{ panX: number; panY: number; zoom: number }>({
    panX: 0,
    panY: 0,
    zoom: 1,
  });

  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [pendingConnectFrom, setPendingConnectFrom] = useState<string | null>(null);

  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [nodeTitleDraft, setNodeTitleDraft] = useState('');
  const [nodeBodyDraft, setNodeBodyDraft] = useState('');

  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  const [edgeLabelDraft, setEdgeLabelDraft] = useState('');

  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [mermaidModalOpen, setMermaidModalOpen] = useState(false);
  const [mermaidDraft, setMermaidDraft] = useState('');
  const [mermaidError, setMermaidError] = useState('');

  const [interaction, setInteraction] = useState<InteractionState | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const boardRef = useRef<BoardData>(board);
  boardRef.current = board;

  const openComments = useMemo(() => comments.filter(c => c.status === 'open'), [comments]);

  const commitBoard = useCallback(
    (next: BoardData, summary?: string, recordHistory = true) => {
      const prev = boardRef.current;
      const serialized = serializeBoardContent(next);
      lastCommittedRef.current = serialized;
      setBoard(next);
      if (recordHistory) {
        setUndoStack(stack => [...stack.slice(-39), prev]);
        setRedoStack([]);
      }
      onChangeContent(serialized, summary ? { summary } : undefined);
    },
    [onChangeContent],
  );

  const handleUndo = useCallback(() => {
    if (readOnly || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    const current = boardRef.current;
    setUndoStack(stack => stack.slice(0, -1));
    setRedoStack(stack => [...stack.slice(-39), current]);
    const serialized = serializeBoardContent(prev);
    lastCommittedRef.current = serialized;
    setBoard(prev);
    onChangeContent(serialized, { summary: '撤销白板修改' });
  }, [onChangeContent, readOnly, undoStack]);

  const handleRedo = useCallback(() => {
    if (readOnly || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const current = boardRef.current;
    setRedoStack(stack => stack.slice(0, -1));
    setUndoStack(stack => [...stack.slice(-39), current]);
    const serialized = serializeBoardContent(next);
    lastCommittedRef.current = serialized;
    setBoard(next);
    onChangeContent(serialized, { summary: '重做白板修改' });
  }, [onChangeContent, readOnly, redoStack]);

  const selectedNodeSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);
  const primaryNode = useMemo(
    () => (selectedNodeIds.length === 1 ? board.nodes.find(n => n.id === selectedNodeIds[0]) : undefined),
    [board.nodes, selectedNodeIds],
  );
  const selectedEdge = useMemo(
    () => (selectedEdgeId ? board.edges.find(e => e.id === selectedEdgeId) : undefined),
    [board.edges, selectedEdgeId],
  );

  const nodeCommentMap = useMemo(() => {
    const map = new Map<string, DocComment[]>();
    for (const node of board.nodes) {
      const matched = openComments.filter(c => boardMatchesComment({ kind: 'node', id: node.id, title: node.title }, c));
      if (matched.length > 0) map.set(node.id, matched);
    }
    return map;
  }, [board.nodes, openComments]);

  const edgeCommentMap = useMemo(() => {
    const map = new Map<string, DocComment[]>();
    for (const edge of board.edges) {
      const matched = openComments.filter(c => boardMatchesComment({ kind: 'edge', id: edge.id }, c));
      if (matched.length > 0) map.set(edge.id, matched);
    }
    return map;
  }, [board.edges, openComments]);

  const fitView = useCallback((targetBoard: BoardData = boardRef.current) => {
    if (targetBoard.nodes.length === 0) {
      setViewport({ panX: 0, panY: 0, zoom: 1 });
      return;
    }
    const el = viewportRef.current;
    const vw = el?.clientWidth && el.clientWidth > 0 ? el.clientWidth : 640;
    const vh = el?.clientHeight && el.clientHeight > 0 ? el.clientHeight : 420;
    const minX = Math.min(...targetBoard.nodes.map(n => n.x));
    const minY = Math.min(...targetBoard.nodes.map(n => n.y));
    const maxX = Math.max(...targetBoard.nodes.map(n => n.x + n.width));
    const maxY = Math.max(...targetBoard.nodes.map(n => n.y + n.height));
    const bw = Math.max(120, maxX - minX);
    const bh = Math.max(80, maxY - minY);
    const pad = 40;
    const zoom = Math.max(0.35, Math.min(1.25, Math.min((vw - pad * 2) / bw, (vh - pad * 2) / bh)));
    const panX = Math.round((vw - bw * zoom) / 2 - minX * zoom);
    const panY = Math.round((vh - bh * zoom) / 2 - minY * zoom);
    setViewport({ panX, panY, zoom: Number(zoom.toFixed(2)) });
  }, []);

  // Dismiss AI preset menu on outside click or Escape
  useEffect(() => {
    if (!aiMenuOpen) return;
    const dismiss = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('[data-sessivra-board-ai]')) setAiMenuOpen(false);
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

  // Roving tabindex fallback when native focusgroup is unavailable
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || typeof HTMLElement === 'undefined' || 'focusGroup' in HTMLElement.prototype) return;

    const getButtons = (): HTMLButtonElement[] =>
      [...bar.querySelectorAll<HTMLButtonElement>('button.sessivra-doc-tool-btn')];

    const buttons = getButtons();
    buttons.forEach((btn, idx) => {
      if (btn.tabIndex !== 0 && btn.tabIndex !== -1) {
        btn.tabIndex = idx === 0 ? 0 : -1;
      }
    });
    if (buttons.length > 0 && !buttons.some(b => b.tabIndex === 0)) {
      buttons[0].tabIndex = 0;
    }

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLButtonElement)) return;
      const all = getButtons();
      if (!all.includes(target)) return;
      all.forEach(b => {
        b.tabIndex = b === target ? 0 : -1;
      });
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const all = getButtons();
      if (all.length === 0) return;
      const activeEl = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
      const curIdx = activeEl ? all.indexOf(activeEl) : 0;
      if (curIdx === -1) return;

      const rtl = typeof getComputedStyle === 'function' && getComputedStyle(bar).direction === 'rtl';
      let nextIdx: number | null = null;
      if (event.key === 'ArrowRight') {
        nextIdx = (curIdx + (rtl ? -1 : 1) + all.length) % all.length;
      } else if (event.key === 'ArrowLeft') {
        nextIdx = (curIdx + (rtl ? 1 : -1) + all.length) % all.length;
      } else if (event.key === 'Home') {
        nextIdx = 0;
      } else if (event.key === 'End') {
        nextIdx = all.length - 1;
      }
      if (nextIdx === null) return;
      event.preventDefault();
      all.forEach((b, i) => {
        b.tabIndex = i === nextIdx ? 0 : -1;
      });
      focusIfWindowActive(all[nextIdx]);
    };

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const deleteSelection = useCallback(() => {
    if (readOnly) return;
    if (selectedNodeIds.length > 0) {
      const next = applyBoardPatch(boardRef.current, { removeNodeIds: selectedNodeIds });
      setSelectedNodeIds([]);
      setSelectedEdgeId(null);
      commitBoard(next, '删除白板节点');
      return;
    }
    if (selectedEdgeId) {
      const next = applyBoardPatch(boardRef.current, { removeEdgeIds: [selectedEdgeId] });
      setSelectedEdgeId(null);
      commitBoard(next, '删除白板连线');
    }
  }, [commitBoard, readOnly, selectedEdgeId, selectedNodeIds]);

  const addNodeAtCenter = useCallback(
    (type: BoardNodeType) => {
      if (readOnly || boardRef.current.nodes.length >= BOARD_MAX_NODES) return;
      const el = viewportRef.current;
      const vw = el?.clientWidth && el.clientWidth > 0 ? el.clientWidth : 640;
      const vh = el?.clientHeight && el.clientHeight > 0 ? el.clientHeight : 420;
      const title =
        type === 'sticky'
          ? '新便签'
          : type === 'diamond'
            ? '条件分支'
            : type === 'frame'
              ? '阶段分组'
              : type === 'text'
                ? '说明文本'
                : '新节点';
      const dims = defaultNodeSize(type, title);
      const cx = (vw / 2 - viewport.panX) / viewport.zoom - dims.width / 2;
      const cy = (vh / 2 - viewport.panY) / viewport.zoom - dims.height / 2;
      const step = snapGrid ? BOARD_GRID_SIZE : 1;
      const offset = (boardRef.current.nodes.length % 5) * 18;
      const x = Math.round((cx + offset) / step) * step;
      const y = Math.round((cy + offset) / step) * step;
      const next = applyBoardPatch(boardRef.current, {
        upsertNodes: [{ type, x, y, width: dims.width, height: dims.height, title }],
      });
      const added = next.nodes.at(-1);
      if (added) {
        setSelectedNodeIds([added.id]);
        setSelectedEdgeId(null);
      }
      setTool('select');
      commitBoard(next, `新增${NODE_TYPE_LABELS[type]}`);
    },
    [commitBoard, readOnly, snapGrid, viewport.panX, viewport.panY, viewport.zoom],
  );

  const runAutoLayout = useCallback(
    (mode: 'lr' | 'tb' | 'grid') => {
      if (readOnly || boardRef.current.nodes.length === 0) return;
      const next = layoutBoard(boardRef.current, mode);
      commitBoard(next, `自动排版 (${mode.toUpperCase()})`);
      fitView(next);
    },
    [commitBoard, fitView, readOnly],
  );

  const startEditingNode = useCallback(
    (node: BoardNode) => {
      if (readOnly) return;
      setEditingEdgeId(null);
      setEditingNodeId(node.id);
      setNodeTitleDraft(node.title);
      setNodeBodyDraft(node.body ?? '');
    },
    [readOnly],
  );

  const commitNodeEdit = useCallback(() => {
    if (!editingNodeId) return;
    const node = boardRef.current.nodes.find(n => n.id === editingNodeId);
    setEditingNodeId(null);
    if (!node) return;
    const cleanTitle = nodeTitleDraft.trim() || node.title;
    const cleanBody = nodeBodyDraft.trim();
    if (cleanTitle === node.title && cleanBody === (node.body ?? '')) return;
    const next = applyBoardPatch(boardRef.current, {
      upsertNodes: [{ id: node.id, title: cleanTitle, body: cleanBody }],
    });
    commitBoard(next, `编辑节点 ${cleanTitle}`);
  }, [commitBoard, editingNodeId, nodeBodyDraft, nodeTitleDraft]);

  const startEditingEdge = useCallback(
    (edge: BoardEdge) => {
      if (readOnly) return;
      setEditingNodeId(null);
      setEditingEdgeId(edge.id);
      setEdgeLabelDraft(edge.label ?? '');
    },
    [readOnly],
  );

  const commitEdgeEdit = useCallback(() => {
    if (!editingEdgeId) return;
    const edge = boardRef.current.edges.find(e => e.id === editingEdgeId);
    setEditingEdgeId(null);
    if (!edge) return;
    const clean = edgeLabelDraft.trim();
    if (clean === (edge.label ?? '')) return;
    const next = applyBoardPatch(boardRef.current, {
      upsertEdges: [{ id: edge.id, from: edge.from, to: edge.to, label: clean }],
    });
    commitBoard(next, '编辑连线标签');
  }, [commitBoard, edgeLabelDraft, editingEdgeId]);

  const mutateSelectedNode = useCallback(
    (patch: { type?: BoardNodeType; color?: BoardColor }) => {
      if (readOnly || selectedNodeIds.length === 0) return;
      const upsertNodes = selectedNodeIds
        .map(id => boardRef.current.nodes.find(n => n.id === id))
        .filter((n): n is BoardNode => Boolean(n))
        .map(n => ({ id: n.id, title: n.title, ...patch }));
      if (upsertNodes.length === 0) return;
      const next = applyBoardPatch(boardRef.current, { upsertNodes });
      commitBoard(next, '更新节点样式');
    },
    [commitBoard, readOnly, selectedNodeIds],
  );

  const mutateSelectedEdge = useCallback(
    (patch: { style?: BoardEdgeStyle; curve?: BoardEdgeCurve }) => {
      if (readOnly || !selectedEdge) return;
      const next = applyBoardPatch(boardRef.current, {
        upsertEdges: [{ id: selectedEdge.id, from: selectedEdge.from, to: selectedEdge.to, ...patch }],
      });
      commitBoard(next, '更新连线样式');
    },
    [commitBoard, readOnly, selectedEdge],
  );

  // Global pointer move/up during drag, resize, pan, or connect
  useEffect(() => {
    if (!interaction) return;

    const toStage = (clientX: number, clientY: number) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      const lx = clientX - (rect?.left ?? 0);
      const ly = clientY - (rect?.top ?? 0);
      return {
        x: (lx - viewport.panX) / viewport.zoom,
        y: (ly - viewport.panY) / viewport.zoom,
      };
    };

    const onMove = (e: PointerEvent) => {
      if (interaction.kind === 'pan') {
        setViewport(prev => ({
          ...prev,
          panX: Math.round(interaction.origX + (e.clientX - interaction.startX)),
          panY: Math.round(interaction.origY + (e.clientY - interaction.startY)),
        }));
        return;
      }
      if (interaction.kind === 'drag-nodes') {
        const dx = (e.clientX - interaction.startX) / viewport.zoom;
        const dy = (e.clientY - interaction.startY) / viewport.zoom;
        const step = snapGrid ? BOARD_GRID_SIZE : 1;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) interaction.moved = true;
        setBoard(prev => ({
          ...prev,
          nodes: prev.nodes.map(n => {
            const orig = interaction.initialPos.get(n.id);
            if (!orig) return n;
            return {
              ...n,
              x: Math.round((orig.x + dx) / step) * step,
              y: Math.round((orig.y + dy) / step) * step,
            };
          }),
        }));
        return;
      }
      if (interaction.kind === 'resize-node') {
        const dx = (e.clientX - interaction.startX) / viewport.zoom;
        const dy = (e.clientY - interaction.startY) / viewport.zoom;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) interaction.moved = true;
        const step = snapGrid ? BOARD_GRID_SIZE : 1;
        const w = Math.max(72, Math.round((interaction.origW + dx) / step) * step);
        const h = Math.max(36, Math.round((interaction.origH + dy) / step) * step);
        setBoard(prev => ({
          ...prev,
          nodes: prev.nodes.map(n => (n.id === interaction.nodeId ? { ...n, width: w, height: h } : n)),
        }));
        return;
      }
      if (interaction.kind === 'connect') {
        const pt = toStage(e.clientX, e.clientY);
        setInteraction(prev => (prev && prev.kind === 'connect' ? { ...prev, curX: pt.x, curY: pt.y } : prev));
      }
    };

    const onUp = (e: PointerEvent) => {
      if (interaction.kind === 'drag-nodes' && interaction.moved) {
        commitBoard(boardRef.current, '移动节点位置');
      } else if (interaction.kind === 'resize-node' && interaction.moved) {
        commitBoard(boardRef.current, '调整节点尺寸');
      } else if (interaction.kind === 'connect') {
        const target = typeof document !== 'undefined' ? document.elementFromPoint(e.clientX, e.clientY) : null;
        const nodeEl = target?.closest?.('[data-board-node-id]');
        const toId = nodeEl?.getAttribute('data-board-node-id');
        if (toId && toId !== interaction.fromNodeId) {
          const next = applyBoardPatch(boardRef.current, {
            upsertEdges: [{ from: interaction.fromNodeId, to: toId }],
          });
          const added = next.edges.at(-1);
          if (added) setSelectedEdgeId(added.id);
          commitBoard(next, '新增连线');
        }
      }
      setInteraction(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [commitBoard, interaction, snapGrid, viewport.panX, viewport.panY, viewport.zoom]);

  const buildSelectionQuote = (): { anchorRef: string; quote: string } => {
    if (primaryNode) {
      return {
        anchorRef: formatBoardNodeRef(primaryNode.id),
        quote: `[节点 ${primaryNode.id}] ${primaryNode.title}${primaryNode.body ? `: ${primaryNode.body.slice(0, 80)}` : ''}`.slice(0, 300),
      };
    }
    if (selectedEdge) {
      return {
        anchorRef: formatBoardEdgeRef(selectedEdge.id),
        quote: `[连线 ${selectedEdge.id}] ${selectedEdge.from} -> ${selectedEdge.to}${selectedEdge.label ? ` (${selectedEdge.label})` : ''}`.slice(0, 300),
      };
    }
    return {
      anchorRef: 'board',
      quote: `协作白板（${board.nodes.length} 个节点，${board.edges.length} 条连线）`,
    };
  };

  const nodeById = useMemo(() => new Map(board.nodes.map(n => [n.id, n])), [board.nodes]);
  const frames = useMemo(() => board.nodes.filter(n => n.type === 'frame'), [board.nodes]);
  const items = useMemo(() => board.nodes.filter(n => n.type !== 'frame'), [board.nodes]);
  const orderedNodes = useMemo(() => [...frames, ...items], [frames, items]);

  const openMermaidDialog = () => {
    dismissAllDocTooltips();
    setMermaidDraft(boardToMermaid(board, 'LR'));
    setMermaidError('');
    setMermaidModalOpen(true);
  };

  const applyMermaidImport = () => {
    const imported = parseMermaidToBoard(mermaidDraft);
    if (imported.nodes.length === 0) {
      setMermaidError('未能解析到有效的 Mermaid 节点，请检查语法（例如 flowchart LR）');
      return;
    }
    setMermaidModalOpen(false);
    setSelectedNodeIds([]);
    setSelectedEdgeId(null);
    commitBoard(imported, '从 Mermaid 更新白板');
    fitView(imported);
  };

  const previewLine = useMemo(() => {
    if (interaction?.kind !== 'connect') return null;
    const fromNode = nodeById.get(interaction.fromNodeId);
    if (!fromNode) return null;
    return {
      x1: fromNode.x + fromNode.width / 2,
      y1: fromNode.y + fromNode.height / 2,
      x2: interaction.curX,
      y2: interaction.curY,
    };
  }, [interaction, nodeById]);

  const editingNode = editingNodeId ? nodeById.get(editingNodeId) : undefined;
  const editingEdge = editingEdgeId ? board.edges.find(e => e.id === editingEdgeId) : undefined;

  return (
    <div
      className="sessivra-board-wrap"
      data-sessivra-board-editor="true"
      tabIndex={0}
      onKeyDown={e => {
        const target = e.target as HTMLElement | null;
        const inField = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
        if (e.key === ' ' && !inField) {
          setSpaceDown(true);
        }
        if (inField) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
          e.preventDefault();
          handleRedo();
        } else if ((e.key === 'Delete' || e.key === 'Backspace') && !readOnly) {
          e.preventDefault();
          deleteSelection();
        } else if (e.key === 'Enter' && primaryNode && !readOnly) {
          e.preventDefault();
          startEditingNode(primaryNode);
        } else if (e.key === 'Escape') {
          setPendingConnectFrom(null);
          setTool('select');
          setSelectedNodeIds([]);
          setSelectedEdgeId(null);
        }
      }}
      onKeyUp={e => {
        if (e.key === ' ') setSpaceDown(false);
      }}
    >
      {/* Top Property & Layout Bar */}
      <div className="sessivra-board-bar">
        <div className="sessivra-board-bar-group">
          {!readOnly && (
            <>
              <DocTooltip label="撤销 (Ctrl+Z)" side="top">
                <button
                  id="sessivra-board-undo"
                  type="button"
                  className="sessivra-doc-icon-btn"
                  aria-label="撤销"
                  disabled={undoStack.length === 0}
                  onClick={handleUndo}
                >
                  <DocIcons.undo size={14} />
                </button>
              </DocTooltip>
              <DocTooltip label="重做 (Ctrl+Y)" side="top">
                <button
                  id="sessivra-board-redo"
                  type="button"
                  className="sessivra-doc-icon-btn"
                  aria-label="重做"
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                >
                  <DocIcons.redo size={14} />
                </button>
              </DocTooltip>
              <span className="sessivra-doc-tool-sep" aria-hidden="true" />
              <DocTooltip label="自动横向排版 (LR)" side="top">
                <button
                  id="sessivra-board-layout-lr"
                  type="button"
                  className="sessivra-doc-icon-pill"
                  aria-label="自动横向排版"
                  onClick={() => runAutoLayout('lr')}
                >
                  <DocIcons.autoLayout size={14} />
                  <span>LR</span>
                </button>
              </DocTooltip>
              <DocTooltip label="自动纵向排版 (TB)" side="top">
                <button
                  id="sessivra-board-layout-tb"
                  type="button"
                  className="sessivra-doc-icon-pill"
                  aria-label="自动纵向排版"
                  onClick={() => runAutoLayout('tb')}
                >
                  <DocIcons.autoLayout size={14} />
                  <span>TB</span>
                </button>
              </DocTooltip>
              <DocTooltip label="Mermaid 双向导入/导出" side="top">
                <button
                  id="sessivra-board-mermaid-btn"
                  type="button"
                  className="sessivra-doc-icon-btn"
                  aria-label="Mermaid 互转"
                  onClick={openMermaidDialog}
                >
                  <DocIcons.flowchart size={14} />
                </button>
              </DocTooltip>
            </>
          )}

          {primaryNode && !readOnly && (
            <>
              <span className="sessivra-doc-tool-sep" aria-hidden="true" />
              {BOARD_COLORS.map(c => (
                <DocTooltip key={c.id} label={`节点颜色：${c.label}`} side="top">
                  <button
                    type="button"
                    className="sessivra-board-color-dot"
                    data-color={c.id}
                    aria-label={`设为${c.label}`}
                    aria-pressed={(primaryNode.color ?? 'neutral') === c.id}
                    onClick={() => mutateSelectedNode({ color: c.id })}
                  />
                </DocTooltip>
              ))}
              <select
                id="sessivra-board-node-type"
                className="sessivra-sheet-select"
                aria-label="节点类型"
                value={primaryNode.type}
                onChange={e => mutateSelectedNode({ type: e.target.value as BoardNodeType })}
              >
                {(Object.keys(NODE_TYPE_LABELS) as BoardNodeType[]).map(t => (
                  <option key={t} value={t}>
                    {NODE_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
              <DocTooltip label="编辑节点内容" side="top">
                <button
                  id="sessivra-board-edit-node"
                  type="button"
                  className="sessivra-doc-icon-btn"
                  aria-label="编辑节点"
                  onClick={() => startEditingNode(primaryNode)}
                >
                  <DocIcons.edit size={14} />
                </button>
              </DocTooltip>
            </>
          )}

          {selectedEdge && !readOnly && (
            <>
              <span className="sessivra-doc-tool-sep" aria-hidden="true" />
              <select
                id="sessivra-board-edge-style"
                className="sessivra-sheet-select"
                aria-label="连线线型"
                value={selectedEdge.style ?? 'solid'}
                onChange={e => mutateSelectedEdge({ style: e.target.value as BoardEdgeStyle })}
              >
                <option value="solid">实线</option>
                <option value="dashed">虚线</option>
              </select>
              <select
                id="sessivra-board-edge-curve"
                className="sessivra-sheet-select"
                aria-label="连线路径"
                value={selectedEdge.curve ?? 'bezier'}
                onChange={e => mutateSelectedEdge({ curve: e.target.value as BoardEdgeCurve })}
              >
                <option value="bezier">平滑曲线</option>
                <option value="ortho">折线</option>
                <option value="straight">直线</option>
              </select>
              <DocTooltip label="编辑连线文字" side="top">
                <button
                  id="sessivra-board-edit-edge"
                  type="button"
                  className="sessivra-doc-icon-btn"
                  aria-label="编辑连线文字"
                  onClick={() => startEditingEdge(selectedEdge)}
                >
                  <DocIcons.edit size={14} />
                </button>
              </DocTooltip>
            </>
          )}
        </div>

        <div className="sessivra-board-bar-group">
          <DocTooltip label="缩小画布" side="top">
            <button
              id="sessivra-board-zoom-out"
              type="button"
              className="sessivra-doc-icon-btn"
              aria-label="缩小画布"
              onClick={() => setViewport(v => ({ ...v, zoom: Number(Math.max(0.3, v.zoom - 0.15).toFixed(2)) }))}
            >
              <DocIcons.zoomOut size={14} />
            </button>
          </DocTooltip>
          <span className="sessivra-board-zoom-pill" data-sessivra-board-zoom="true">
            {Math.round(viewport.zoom * 100)}%
          </span>
          <DocTooltip label="放大画布" side="top">
            <button
              id="sessivra-board-zoom-in"
              type="button"
              className="sessivra-doc-icon-btn"
              aria-label="放大画布"
              onClick={() => setViewport(v => ({ ...v, zoom: Number(Math.min(2.2, v.zoom + 0.15).toFixed(2)) }))}
            >
              <DocIcons.zoomIn size={14} />
            </button>
          </DocTooltip>
          <DocTooltip label="居中适应画布 (Fit View)" side="top">
            <button
              id="sessivra-board-fit"
              type="button"
              className="sessivra-doc-icon-btn"
              aria-label="适应画布"
              onClick={() => fitView()}
            >
              <DocIcons.fitView size={14} />
            </button>
          </DocTooltip>
        </div>
      </div>

      {/* Interactive Infinite SVG + HTML Canvas */}
      <div
        ref={viewportRef}
        className="sessivra-board-viewport"
        data-sessivra-board-viewport="true"
        data-panning={interaction?.kind === 'pan' || spaceDown}
        data-connect-mode={tool === 'connect'}
        style={{
          backgroundPosition: `${viewport.panX}px ${viewport.panY}px`,
          backgroundSize: `${Math.max(10, Math.round(BOARD_GRID_SIZE * viewport.zoom))}px ${Math.max(10, Math.round(BOARD_GRID_SIZE * viewport.zoom))}px`,
        }}
        onWheel={e => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const delta = e.deltaY > 0 ? -0.1 : 0.1;
            setViewport(v => ({
              ...v,
              zoom: Number(Math.max(0.3, Math.min(2.2, v.zoom + delta)).toFixed(2)),
            }));
          } else {
            setViewport(v => ({
              ...v,
              panX: Math.round(v.panX - e.deltaX),
              panY: Math.round(v.panY - e.deltaY),
            }));
          }
        }}
        onPointerDown={e => {
          const target = e.target instanceof Element ? e.target : null;
          if (target?.closest('[data-board-node-id]') || target?.closest('[data-board-edge-id]')) {
            return;
          }
          if (e.button === 1 || spaceDown || e.button === 0) {
            setSelectedNodeIds([]);
            setSelectedEdgeId(null);
            setPendingConnectFrom(null);
            setInteraction({
              kind: 'pan',
              startX: e.clientX,
              startY: e.clientY,
              origX: viewport.panX,
              origY: viewport.panY,
            });
          }
        }}
      >
        <div
          className="sessivra-board-stage"
          style={{
            transform: `translate(${viewport.panX}px, ${viewport.panY}px) scale(${viewport.zoom})`,
          }}
        >
          {/* SVG Edge Layer */}
          <svg className="sessivra-board-svg" width="4000" height="4000" aria-hidden="true">
            <defs>
              <marker id="sessivra-board-ui-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />
              </marker>
            </defs>
            {board.edges.map(edge => {
              const a = nodeById.get(edge.from);
              const b = nodeById.get(edge.to);
              if (!a || !b) return null;
              const { d } = boardEdgePath(a, b, edge.curve ?? 'bezier');
              const isSelected = selectedEdgeId === edge.id;
              const edgeComments = edgeCommentMap.get(edge.id);
              const stroke = isSelected
                ? EDGE_SELECTED_STROKE
                : edgeComments?.length
                  ? '#f59e0b'
                  : EDGE_COLOR_STROKE;
              return (
                <g key={edge.id} style={{ color: stroke }}>
                  <path
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={isSelected ? 2.4 : 1.75}
                    strokeDasharray={edge.style === 'dashed' ? '6 4' : undefined}
                    markerEnd="url(#sessivra-board-ui-arrow)"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    className="sessivra-board-edge-hit"
                    data-board-edge-id={edge.id}
                    onClick={e => {
                      e.stopPropagation();
                      setSelectedNodeIds([]);
                      setSelectedEdgeId(edge.id);
                      if (edgeComments?.[0]) onSelectComment(edgeComments[0].id);
                    }}
                    onDoubleClick={e => {
                      e.stopPropagation();
                      startEditingEdge(edge);
                    }}
                  />
                </g>
              );
            })}
            {previewLine && (
              <line
                x1={previewLine.x1}
                y1={previewLine.y1}
                x2={previewLine.x2}
                y2={previewLine.y2}
                stroke={EDGE_SELECTED_STROKE}
                strokeWidth={1.8}
                strokeDasharray="4 4"
              />
            )}
          </svg>

          {/* Edge Labels */}
          {board.edges.map(edge => {
            const a = nodeById.get(edge.from);
            const b = nodeById.get(edge.to);
            if (!a || !b) return null;
            const { x1, y1, x2, y2 } = boardEdgeEndpoints(a, b);
            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2;
            const edgeComments = edgeCommentMap.get(edge.id);
            if (!edge.label && !edgeComments?.length && selectedEdgeId !== edge.id) return null;
            return (
              <button
                key={`lbl-${edge.id}`}
                type="button"
                className="sessivra-board-edge-label"
                data-board-edge-id={edge.id}
                data-selected={selectedEdgeId === edge.id}
                style={{ left: mx, top: my }}
                onClick={e => {
                  e.stopPropagation();
                  setSelectedNodeIds([]);
                  setSelectedEdgeId(edge.id);
                  if (edgeComments?.[0]) onSelectComment(edgeComments[0].id);
                }}
                onDoubleClick={e => {
                  e.stopPropagation();
                  startEditingEdge(edge);
                }}
              >
                {edge.label || '连线'}
                {edgeComments?.length ? ` · ${edgeComments.length}` : ''}
              </button>
            );
          })}

          {/* HTML Node Layer (Frames first, then items) */}
          {orderedNodes.map(node => {
            const isSelected = selectedNodeSet.has(node.id);
            const isPendingSrc = pendingConnectFrom === node.id;
            const nodeComments = nodeCommentMap.get(node.id) ?? [];
            const color = node.color ?? 'neutral';

            return (
              <div
                key={node.id}
                className="sessivra-board-node"
                data-board-node-id={node.id}
                data-type={node.type}
                data-color={color}
                data-selected={isSelected || isPendingSrc}
                data-commented={nodeComments.length > 0}
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  height: node.height,
                }}
                onPointerDown={e => {
                  const target = e.target instanceof Element ? e.target : null;
                  if (target?.closest('[data-sessivra-board-handle]') || target?.closest('[data-sessivra-board-resize]') || target?.closest('[data-sessivra-board-comment-badge]')) {
                    return;
                  }
                  e.stopPropagation();

                  if (tool === 'connect' && !readOnly) {
                    if (!pendingConnectFrom) {
                      setPendingConnectFrom(node.id);
                      setSelectedNodeIds([node.id]);
                      setSelectedEdgeId(null);
                    } else if (pendingConnectFrom !== node.id) {
                      const next = applyBoardPatch(boardRef.current, {
                        upsertEdges: [{ from: pendingConnectFrom, to: node.id }],
                      });
                      const added = next.edges.at(-1);
                      setPendingConnectFrom(null);
                      setTool('select');
                      if (added) setSelectedEdgeId(added.id);
                      commitBoard(next, '新增连线');
                    } else {
                      setPendingConnectFrom(null);
                    }
                    return;
                  }

                  let nextSel: string[];
                  if (e.shiftKey) {
                    nextSel = selectedNodeSet.has(node.id)
                      ? selectedNodeIds.filter(id => id !== node.id)
                      : [...selectedNodeIds, node.id];
                  } else if (selectedNodeSet.has(node.id)) {
                    nextSel = selectedNodeIds;
                  } else {
                    nextSel = [node.id];
                  }
                  setSelectedNodeIds(nextSel);
                  setSelectedEdgeId(null);

                  if (readOnly || e.button !== 0) return;

                  // Gather dragged nodes + any children of dragged frames
                  const dragSet = new Set(nextSel);
                  for (const id of nextSel) {
                    const targetNode = nodeById.get(id);
                    if (targetNode?.type === 'frame') {
                      for (const child of boardRef.current.nodes) {
                        if (child.parentFrameId === targetNode.id) dragSet.add(child.id);
                      }
                    }
                  }
                  const initialPos = new Map<string, { x: number; y: number }>();
                  for (const id of dragSet) {
                    const n = nodeById.get(id);
                    if (n) initialPos.set(id, { x: n.x, y: n.y });
                  }
                  setInteraction({
                    kind: 'drag-nodes',
                    startX: e.clientX,
                    startY: e.clientY,
                    initialPos,
                    moved: false,
                  });
                }}
                onClick={e => {
                  e.stopPropagation();
                  if (nodeComments[0]) onSelectComment(nodeComments[0].id);
                }}
                onDoubleClick={e => {
                  e.stopPropagation();
                  startEditingNode(node);
                }}
              >
                {node.type === 'diamond' && (
                  <svg className="sessivra-board-diamond-bg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                    <polygon
                      points="50,2 98,50 50,98 2,50"
                      fill={color === 'purple' ? '#faf5ff' : color === 'amber' ? '#fffbeb' : color === 'blue' ? '#eff6ff' : '#ffffff'}
                      stroke={color === 'purple' ? '#a855f7' : color === 'amber' ? '#f59e0b' : color === 'blue' ? '#3b82f6' : '#94a3b8'}
                      strokeWidth="2.4"
                    />
                  </svg>
                )}

                <div className="sessivra-board-node-title">{node.title}</div>
                {node.body && <div className="sessivra-board-node-body">{node.body}</div>}

                {nodeComments.length > 0 && (
                  <button
                    type="button"
                    className="sessivra-board-cmt-badge"
                    data-sessivra-board-comment-badge={node.id}
                    aria-label={`查看节点 ${node.title} 的 ${nodeComments.length} 条批注`}
                    onClick={e => {
                      e.stopPropagation();
                      onSelectComment(nodeComments[0].id);
                    }}
                  >
                    {nodeComments.length}
                  </button>
                )}

                {!readOnly && (
                  <>
                    {(['top', 'right', 'bottom', 'left'] as const).map(side => (
                      <button
                        key={side}
                        type="button"
                        className="sessivra-board-handle"
                        data-sessivra-board-handle={side}
                        data-side={side}
                        aria-label={`从 ${node.title} 拖出连线`}
                        onPointerDown={e => {
                          e.stopPropagation();
                          const rect = viewportRef.current?.getBoundingClientRect();
                          const lx = e.clientX - (rect?.left ?? 0);
                          const ly = e.clientY - (rect?.top ?? 0);
                          setInteraction({
                            kind: 'connect',
                            fromNodeId: node.id,
                            curX: (lx - viewport.panX) / viewport.zoom,
                            curY: (ly - viewport.panY) / viewport.zoom,
                          });
                        }}
                      />
                    ))}
                    <div
                      className="sessivra-board-resize"
                      data-sessivra-board-resize={node.id}
                      onPointerDown={e => {
                        e.stopPropagation();
                        setInteraction({
                          kind: 'resize-node',
                          nodeId: node.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origW: node.width,
                          origH: node.height,
                          moved: false,
                        });
                      }}
                    />
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Inline Node Editor Overlay */}
        {editingNode && (
          <div className="sessivra-doc-composer-pop" style={{ bottom: 60 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <strong style={{ fontSize: 12.5 }}>编辑{NODE_TYPE_LABELS[editingNode.type]}</strong>
              <button
                type="button"
                className="sessivra-doc-icon-btn"
                aria-label="取消编辑节点"
                onClick={() => setEditingNodeId(null)}
              >
                <DocIcons.close size={14} />
              </button>
            </div>
            <input
              id="sessivra-board-node-title-input"
              className="sessivra-doc-edit-input"
              aria-label="节点标题"
              autoFocus={canStealDomFocus()}
              value={nodeTitleDraft}
              onChange={e => setNodeTitleDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  commitNodeEdit();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditingNodeId(null);
                }
              }}
            />
            <textarea
              id="sessivra-board-node-body-input"
              className="sessivra-doc-edit-input"
              style={{ marginTop: 6 }}
              rows={2}
              aria-label="节点补充说明"
              placeholder="补充说明（可选，Ctrl+Enter 保存）"
              value={nodeBodyDraft}
              onChange={e => setNodeBodyDraft(e.target.value)}
              onKeyDown={e => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  commitNodeEdit();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditingNodeId(null);
                }
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 8 }}>
              <button type="button" className="sessivra-doc-btn" onClick={() => setEditingNodeId(null)}>
                取消
              </button>
              <button type="button" className="sessivra-doc-btn sessivra-doc-btn-primary" onClick={commitNodeEdit}>
                保存
              </button>
            </div>
          </div>
        )}

        {/* Inline Edge Label Editor Overlay */}
        {editingEdge && (
          <div className="sessivra-doc-composer-pop" style={{ bottom: 60 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <strong style={{ fontSize: 12.5 }}>编辑连线文字</strong>
              <button
                type="button"
                className="sessivra-doc-icon-btn"
                aria-label="取消编辑连线"
                onClick={() => setEditingEdgeId(null)}
              >
                <DocIcons.close size={14} />
              </button>
            </div>
            <input
              id="sessivra-board-edge-label-input"
              className="sessivra-doc-edit-input"
              aria-label="连线文字"
              placeholder="例如：通过 / 异步触发"
              autoFocus={canStealDomFocus()}
              value={edgeLabelDraft}
              onChange={e => setEdgeLabelDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  commitEdgeEdit();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditingEdgeId(null);
                }
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 8 }}>
              <button type="button" className="sessivra-doc-btn" onClick={() => setEditingEdgeId(null)}>
                取消
              </button>
              <button type="button" className="sessivra-doc-btn sessivra-doc-btn-primary" onClick={commitEdgeEdit}>
                保存
              </button>
            </div>
          </div>
        )}

        {/* Accessible Bottom Canvas Toolbar */}
        <div
          ref={toolbarRef}
          className="sessivra-doc-toolbar"
          role="toolbar"
          aria-label="白板画布工具栏"
          {...({ focusgroup: 'toolbar wrap' } as Record<string, unknown>)}
        >
          <div role="group" aria-label="交互模式" style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            <DocTooltip label="选择与拖拽模式" side="top">
              <button
                id="sessivra-board-tool-select"
                type="button"
                className="sessivra-doc-tool-btn"
                aria-label="选择模式"
                aria-pressed={tool === 'select'}
                onClick={() => {
                  setTool('select');
                  setPendingConnectFrom(null);
                }}
              >
                <DocIcons.cursorSelect size={15} />
              </button>
            </DocTooltip>
            {!readOnly && (
              <DocTooltip label="连线模式（点击源节点再点目标节点）" side="top">
                <button
                  id="sessivra-board-tool-connect"
                  type="button"
                  className="sessivra-doc-tool-btn"
                  aria-label="连线模式"
                  aria-pressed={tool === 'connect'}
                  onClick={() => {
                    setTool(prev => (prev === 'connect' ? 'select' : 'connect'));
                    setPendingConnectFrom(null);
                  }}
                >
                  <DocIcons.edgeConnect size={15} />
                </button>
              </DocTooltip>
            )}
            <DocTooltip label={snapGrid ? '关闭网格吸附' : '开启网格吸附'} side="top">
              <button
                id="sessivra-board-tool-snap"
                type="button"
                className="sessivra-doc-tool-btn"
                aria-label="网格吸附"
                aria-pressed={snapGrid}
                onClick={() => setSnapGrid(prev => !prev)}
              >
                <DocIcons.sheet size={14} />
              </button>
            </DocTooltip>
          </div>

          {!readOnly && (
            <>
              <span className="sessivra-doc-tool-sep" role="separator" aria-orientation="vertical" />
              <div role="group" aria-label="新建图元" style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                <DocTooltip label="添加卡片节点" side="top">
                  <button
                    id="sessivra-board-add-card"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="添加卡片节点"
                    onClick={() => addNodeAtCenter('card')}
                  >
                    <DocIcons.cardNode size={15} />
                  </button>
                </DocTooltip>
                <DocTooltip label="添加便签节点" side="top">
                  <button
                    id="sessivra-board-add-sticky"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="添加便签节点"
                    onClick={() => addNodeAtCenter('sticky')}
                  >
                    <DocIcons.stickyNote size={15} />
                  </button>
                </DocTooltip>
                <DocTooltip label="添加决策菱形" side="top">
                  <button
                    id="sessivra-board-add-diamond"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="添加决策菱形"
                    onClick={() => addNodeAtCenter('diamond')}
                  >
                    <DocIcons.diamondNode size={15} />
                  </button>
                </DocTooltip>
                <DocTooltip label="添加分组框 (Frame)" side="top">
                  <button
                    id="sessivra-board-add-frame"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="添加分组框"
                    onClick={() => addNodeAtCenter('frame')}
                  >
                    <DocIcons.frameGroup size={15} />
                  </button>
                </DocTooltip>
                <DocTooltip label="添加文本标注" side="top">
                  <button
                    id="sessivra-board-add-text"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="添加文本标注"
                    onClick={() => addNodeAtCenter('text')}
                  >
                    <DocIcons.textNode size={15} />
                  </button>
                </DocTooltip>
              </div>

              <span className="sessivra-doc-tool-sep" role="separator" aria-orientation="vertical" />
              <div role="group" aria-label="编辑与排版" style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                <DocTooltip label="删除选中节点或连线" side="top">
                  <button
                    id="sessivra-board-tool-delete"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="删除选中项"
                    aria-disabled={selectedNodeIds.length === 0 && !selectedEdgeId}
                    onClick={() => {
                      if (selectedNodeIds.length === 0 && !selectedEdgeId) return;
                      deleteSelection();
                    }}
                  >
                    <DocIcons.trash size={14} />
                  </button>
                </DocTooltip>
                <DocTooltip label="一键整理布局 (LR)" side="top">
                  <button
                    id="sessivra-board-tool-layout"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="一键整理布局"
                    onClick={() => runAutoLayout('lr')}
                  >
                    <DocIcons.autoLayout size={15} />
                  </button>
                </DocTooltip>
              </div>
            </>
          )}

          <span className="sessivra-doc-tool-sep" role="separator" aria-orientation="vertical" />
          <div role="group" aria-label="批注与 AI 协作" data-sessivra-board-ai="true" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, position: 'relative' }}>
            {onConvertToDocTab && (
              <DocTooltip label={selectedNodeIds.length > 0 ? '将选中节点转为文档页签' : '将白板转为文档页签'} side="top">
                <button
                  id="sessivra-board-to-doc-tab"
                  type="button"
                  className="sessivra-doc-tool-btn"
                  aria-label="转为文档页签"
                  onClick={() => {
                    dismissAllDocTooltips();
                    onConvertToDocTab(board, selectedNodeIds);
                  }}
                >
                  <DocIcons.doc size={15} />
                </button>
              </DocTooltip>
            )}
            {onConvertToSheetTab && (
              <DocTooltip label={selectedNodeIds.length > 0 ? '将选中节点转为表格页签' : '将白板转为表格页签'} side="top">
                <button
                  id="sessivra-board-to-sheet-tab"
                  type="button"
                  className="sessivra-doc-tool-btn"
                  aria-label="转为表格页签"
                  onClick={() => {
                    dismissAllDocTooltips();
                    onConvertToSheetTab(board, selectedNodeIds);
                  }}
                >
                  <DocIcons.sheet size={15} />
                </button>
              </DocTooltip>
            )}
            <DocTooltip label="针对选中项或白板添加批注" side="top">
              <button
                id="sessivra-board-comment-btn"
                type="button"
                className="sessivra-doc-tool-btn"
                aria-label="批注白板"
                onClick={() => {
                  dismissAllDocTooltips();
                  const q = buildSelectionQuote();
                  onRequestComment(q.anchorRef, q.quote);
                }}
              >
                <DocIcons.comment size={15} />
              </button>
            </DocTooltip>

            <DocTooltip label="AI 白板助手（细化节点、补全分支、整理）" side="top" disabled={aiMenuOpen}>
              <button
                id="sessivra-board-ai-btn"
                type="button"
                className="sessivra-doc-tool-btn"
                data-sessivra-board-ai-btn="true"
                aria-label="AI 白板助手"
                aria-haspopup="menu"
                aria-expanded={aiMenuOpen}
                onClick={() => {
                  dismissAllDocTooltips();
                  setAiMenuOpen(prev => !prev);
                }}
              >
                <DocIcons.magicPen size={15} />
              </button>
            </DocTooltip>
            {aiMenuOpen && (
              <div className="sessivra-doc-ai-menu" style={{ left: 'auto', right: 0, top: 'auto', bottom: 38 }} role="menu">
                {BOARD_AI_PRESETS.map(preset => (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitem"
                    className="sessivra-doc-ai-menu-item"
                    onClick={() => {
                      setAiMenuOpen(false);
                      const q = buildSelectionQuote();
                      onRequestAskAi(q.anchorRef, q.quote, preset.instruction);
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
                    const q = buildSelectionQuote();
                    onRequestAskAi(q.anchorRef, q.quote);
                  }}
                >
                  <span>自定义要求…</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mermaid Bidirectional Modal */}
      {mermaidModalOpen && (
        <div className="sessivra-doc-modal-backdrop" onClick={() => setMermaidModalOpen(false)}>
          <div className="sessivra-doc-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label="Mermaid 与白板互转">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 13.5 }}>Mermaid 与白板双向转换</strong>
              <button
                id="sessivra-board-mermaid-close"
                type="button"
                className="sessivra-doc-icon-btn"
                aria-label="关闭弹窗"
                onClick={() => setMermaidModalOpen(false)}
              >
                <DocIcons.close size={14} />
              </button>
            </div>
            <textarea
              id="sessivra-board-mermaid-input"
              className="sessivra-doc-source-area"
              style={{ minHeight: 180 }}
              aria-label="Mermaid 代码"
              value={mermaidDraft}
              onChange={e => {
                setMermaidDraft(e.target.value);
                setMermaidError('');
              }}
              spellCheck={false}
            />
            {mermaidError && <div style={{ fontSize: 12, color: '#b91c1c' }}>{mermaidError}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="sessivra-doc-btn"
                onClick={() => {
                  void navigator.clipboard?.writeText(mermaidDraft);
                }}
              >
                复制 Mermaid
              </button>
              <button
                id="sessivra-board-mermaid-apply"
                type="button"
                className="sessivra-doc-btn sessivra-doc-btn-primary"
                onClick={applyMermaidImport}
              >
                <DocIcons.check size={13} />
                <span>应用到白板</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
