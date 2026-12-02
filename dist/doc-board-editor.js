import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BOARD_GRID_SIZE, BOARD_MAX_NODES, applyBoardPatch, boardEdgeEndpoints, boardEdgePath, boardMatchesComment, boardToMermaid, defaultNodeSize, formatBoardEdgeRef, formatBoardNodeRef, layoutBoard, parseBoardContent, parseMermaidToBoard, serializeBoardContent, } from './doc-board.js';
import { canStealDomFocus, dismissAllDocTooltips, DocIcons, DocTooltip, focusIfWindowActive } from './doc-icons.js';
export const BOARD_AI_PRESETS = [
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
const BOARD_COLORS = [
    { id: 'neutral', label: '中性灰' },
    { id: 'blue', label: '科技蓝' },
    { id: 'green', label: '通过绿' },
    { id: 'amber', label: '便签黄' },
    { id: 'rose', label: '警示红' },
    { id: 'purple', label: '决策紫' },
];
const NODE_TYPE_LABELS = {
    card: '卡片',
    sticky: '便签',
    diamond: '决策菱形',
    frame: '分组框',
    text: '文本',
};
const EDGE_COLOR_STROKE = 'var(--dsw-alias-label-secondary,#64748b)';
const EDGE_SELECTED_STROKE = 'var(--dsw-focus-ring-color,#2563eb)';
export function DocBoardEditor({ content, readOnly = false, comments, onSelectComment, onChangeContent, onRequestComment, onRequestAskAi, onConvertToDocTab, onConvertToSheetTab, }) {
    const parsedFromProp = useMemo(() => parseBoardContent(content), [content]);
    const [board, setBoard] = useState(parsedFromProp);
    const lastCommittedRef = useRef(serializeBoardContent(parsedFromProp));
    const [undoStack, setUndoStack] = useState([]);
    const [redoStack, setRedoStack] = useState([]);
    useEffect(() => {
        const incoming = serializeBoardContent(parsedFromProp);
        if (incoming !== lastCommittedRef.current) {
            lastCommittedRef.current = incoming;
            setBoard(parsedFromProp);
            setUndoStack([]);
            setRedoStack([]);
        }
    }, [parsedFromProp]);
    const [tool, setTool] = useState('select');
    const [snapGrid, setSnapGrid] = useState(true);
    const [spaceDown, setSpaceDown] = useState(false);
    const [viewport, setViewport] = useState({
        panX: 0,
        panY: 0,
        zoom: 1,
    });
    const [selectedNodeIds, setSelectedNodeIds] = useState([]);
    const [selectedEdgeId, setSelectedEdgeId] = useState(null);
    const [pendingConnectFrom, setPendingConnectFrom] = useState(null);
    const [editingNodeId, setEditingNodeId] = useState(null);
    const [nodeTitleDraft, setNodeTitleDraft] = useState('');
    const [nodeBodyDraft, setNodeBodyDraft] = useState('');
    const [editingEdgeId, setEditingEdgeId] = useState(null);
    const [edgeLabelDraft, setEdgeLabelDraft] = useState('');
    const [aiMenuOpen, setAiMenuOpen] = useState(false);
    const [mermaidModalOpen, setMermaidModalOpen] = useState(false);
    const [mermaidDraft, setMermaidDraft] = useState('');
    const [mermaidError, setMermaidError] = useState('');
    const [interaction, setInteraction] = useState(null);
    const viewportRef = useRef(null);
    const toolbarRef = useRef(null);
    const boardRef = useRef(board);
    boardRef.current = board;
    const openComments = useMemo(() => comments.filter(c => c.status === 'open'), [comments]);
    const commitBoard = useCallback((next, summary, recordHistory = true) => {
        const prev = boardRef.current;
        const serialized = serializeBoardContent(next);
        lastCommittedRef.current = serialized;
        setBoard(next);
        if (recordHistory) {
            setUndoStack(stack => [...stack.slice(-39), prev]);
            setRedoStack([]);
        }
        onChangeContent(serialized, summary ? { summary } : undefined);
    }, [onChangeContent]);
    const handleUndo = useCallback(() => {
        if (readOnly || undoStack.length === 0)
            return;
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
        if (readOnly || redoStack.length === 0)
            return;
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
    const primaryNode = useMemo(() => (selectedNodeIds.length === 1 ? board.nodes.find(n => n.id === selectedNodeIds[0]) : undefined), [board.nodes, selectedNodeIds]);
    const selectedEdge = useMemo(() => (selectedEdgeId ? board.edges.find(e => e.id === selectedEdgeId) : undefined), [board.edges, selectedEdgeId]);
    const nodeCommentMap = useMemo(() => {
        const map = new Map();
        for (const node of board.nodes) {
            const matched = openComments.filter(c => boardMatchesComment({ kind: 'node', id: node.id, title: node.title }, c));
            if (matched.length > 0)
                map.set(node.id, matched);
        }
        return map;
    }, [board.nodes, openComments]);
    const edgeCommentMap = useMemo(() => {
        const map = new Map();
        for (const edge of board.edges) {
            const matched = openComments.filter(c => boardMatchesComment({ kind: 'edge', id: edge.id }, c));
            if (matched.length > 0)
                map.set(edge.id, matched);
        }
        return map;
    }, [board.edges, openComments]);
    const fitView = useCallback((targetBoard = boardRef.current) => {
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
        if (!aiMenuOpen)
            return;
        const dismiss = (event) => {
            const target = event.target instanceof Element ? event.target : null;
            if (!target?.closest('[data-sessivra-board-ai]'))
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
    // Roving tabindex fallback when native focusgroup is unavailable
    useEffect(() => {
        const bar = toolbarRef.current;
        if (!bar || typeof HTMLElement === 'undefined' || 'focusGroup' in HTMLElement.prototype)
            return;
        const getButtons = () => [...bar.querySelectorAll('button.sessivra-doc-tool-btn')];
        const buttons = getButtons();
        buttons.forEach((btn, idx) => {
            if (btn.tabIndex !== 0 && btn.tabIndex !== -1) {
                btn.tabIndex = idx === 0 ? 0 : -1;
            }
        });
        if (buttons.length > 0 && !buttons.some(b => b.tabIndex === 0)) {
            buttons[0].tabIndex = 0;
        }
        const onFocusIn = (event) => {
            const target = event.target;
            if (!(target instanceof HTMLButtonElement))
                return;
            const all = getButtons();
            if (!all.includes(target))
                return;
            all.forEach(b => {
                b.tabIndex = b === target ? 0 : -1;
            });
        };
        const onKeyDown = (event) => {
            const all = getButtons();
            if (all.length === 0)
                return;
            const activeEl = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
            const curIdx = activeEl ? all.indexOf(activeEl) : 0;
            if (curIdx === -1)
                return;
            const rtl = typeof getComputedStyle === 'function' && getComputedStyle(bar).direction === 'rtl';
            let nextIdx = null;
            if (event.key === 'ArrowRight') {
                nextIdx = (curIdx + (rtl ? -1 : 1) + all.length) % all.length;
            }
            else if (event.key === 'ArrowLeft') {
                nextIdx = (curIdx + (rtl ? 1 : -1) + all.length) % all.length;
            }
            else if (event.key === 'Home') {
                nextIdx = 0;
            }
            else if (event.key === 'End') {
                nextIdx = all.length - 1;
            }
            if (nextIdx === null)
                return;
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
        if (readOnly)
            return;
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
    const addNodeAtCenter = useCallback((type) => {
        if (readOnly || boardRef.current.nodes.length >= BOARD_MAX_NODES)
            return;
        const el = viewportRef.current;
        const vw = el?.clientWidth && el.clientWidth > 0 ? el.clientWidth : 640;
        const vh = el?.clientHeight && el.clientHeight > 0 ? el.clientHeight : 420;
        const title = type === 'sticky'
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
    }, [commitBoard, readOnly, snapGrid, viewport.panX, viewport.panY, viewport.zoom]);
    const runAutoLayout = useCallback((mode) => {
        if (readOnly || boardRef.current.nodes.length === 0)
            return;
        const next = layoutBoard(boardRef.current, mode);
        commitBoard(next, `自动排版 (${mode.toUpperCase()})`);
        fitView(next);
    }, [commitBoard, fitView, readOnly]);
    const startEditingNode = useCallback((node) => {
        if (readOnly)
            return;
        setEditingEdgeId(null);
        setEditingNodeId(node.id);
        setNodeTitleDraft(node.title);
        setNodeBodyDraft(node.body ?? '');
    }, [readOnly]);
    const commitNodeEdit = useCallback(() => {
        if (!editingNodeId)
            return;
        const node = boardRef.current.nodes.find(n => n.id === editingNodeId);
        setEditingNodeId(null);
        if (!node)
            return;
        const cleanTitle = nodeTitleDraft.trim() || node.title;
        const cleanBody = nodeBodyDraft.trim();
        if (cleanTitle === node.title && cleanBody === (node.body ?? ''))
            return;
        const next = applyBoardPatch(boardRef.current, {
            upsertNodes: [{ id: node.id, title: cleanTitle, body: cleanBody }],
        });
        commitBoard(next, `编辑节点 ${cleanTitle}`);
    }, [commitBoard, editingNodeId, nodeBodyDraft, nodeTitleDraft]);
    const startEditingEdge = useCallback((edge) => {
        if (readOnly)
            return;
        setEditingNodeId(null);
        setEditingEdgeId(edge.id);
        setEdgeLabelDraft(edge.label ?? '');
    }, [readOnly]);
    const commitEdgeEdit = useCallback(() => {
        if (!editingEdgeId)
            return;
        const edge = boardRef.current.edges.find(e => e.id === editingEdgeId);
        setEditingEdgeId(null);
        if (!edge)
            return;
        const clean = edgeLabelDraft.trim();
        if (clean === (edge.label ?? ''))
            return;
        const next = applyBoardPatch(boardRef.current, {
            upsertEdges: [{ id: edge.id, from: edge.from, to: edge.to, label: clean }],
        });
        commitBoard(next, '编辑连线标签');
    }, [commitBoard, edgeLabelDraft, editingEdgeId]);
    const mutateSelectedNode = useCallback((patch) => {
        if (readOnly || selectedNodeIds.length === 0)
            return;
        const upsertNodes = selectedNodeIds
            .map(id => boardRef.current.nodes.find(n => n.id === id))
            .filter((n) => Boolean(n))
            .map(n => ({ id: n.id, title: n.title, ...patch }));
        if (upsertNodes.length === 0)
            return;
        const next = applyBoardPatch(boardRef.current, { upsertNodes });
        commitBoard(next, '更新节点样式');
    }, [commitBoard, readOnly, selectedNodeIds]);
    const mutateSelectedEdge = useCallback((patch) => {
        if (readOnly || !selectedEdge)
            return;
        const next = applyBoardPatch(boardRef.current, {
            upsertEdges: [{ id: selectedEdge.id, from: selectedEdge.from, to: selectedEdge.to, ...patch }],
        });
        commitBoard(next, '更新连线样式');
    }, [commitBoard, readOnly, selectedEdge]);
    // Global pointer move/up during drag, resize, pan, or connect
    useEffect(() => {
        if (!interaction)
            return;
        const toStage = (clientX, clientY) => {
            const rect = viewportRef.current?.getBoundingClientRect();
            const lx = clientX - (rect?.left ?? 0);
            const ly = clientY - (rect?.top ?? 0);
            return {
                x: (lx - viewport.panX) / viewport.zoom,
                y: (ly - viewport.panY) / viewport.zoom,
            };
        };
        const onMove = (e) => {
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
                if (Math.abs(dx) > 1 || Math.abs(dy) > 1)
                    interaction.moved = true;
                setBoard(prev => ({
                    ...prev,
                    nodes: prev.nodes.map(n => {
                        const orig = interaction.initialPos.get(n.id);
                        if (!orig)
                            return n;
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
                if (Math.abs(dx) > 1 || Math.abs(dy) > 1)
                    interaction.moved = true;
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
        const onUp = (e) => {
            if (interaction.kind === 'drag-nodes' && interaction.moved) {
                commitBoard(boardRef.current, '移动节点位置');
            }
            else if (interaction.kind === 'resize-node' && interaction.moved) {
                commitBoard(boardRef.current, '调整节点尺寸');
            }
            else if (interaction.kind === 'connect') {
                const target = typeof document !== 'undefined' ? document.elementFromPoint(e.clientX, e.clientY) : null;
                const nodeEl = target?.closest?.('[data-board-node-id]');
                const toId = nodeEl?.getAttribute('data-board-node-id');
                if (toId && toId !== interaction.fromNodeId) {
                    const next = applyBoardPatch(boardRef.current, {
                        upsertEdges: [{ from: interaction.fromNodeId, to: toId }],
                    });
                    const added = next.edges.at(-1);
                    if (added)
                        setSelectedEdgeId(added.id);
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
    const buildSelectionQuote = () => {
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
        if (interaction?.kind !== 'connect')
            return null;
        const fromNode = nodeById.get(interaction.fromNodeId);
        if (!fromNode)
            return null;
        return {
            x1: fromNode.x + fromNode.width / 2,
            y1: fromNode.y + fromNode.height / 2,
            x2: interaction.curX,
            y2: interaction.curY,
        };
    }, [interaction, nodeById]);
    const editingNode = editingNodeId ? nodeById.get(editingNodeId) : undefined;
    const editingEdge = editingEdgeId ? board.edges.find(e => e.id === editingEdgeId) : undefined;
    return (_jsxs("div", { className: "sessivra-board-wrap", "data-sessivra-board-editor": "true", tabIndex: 0, onKeyDown: e => {
            const target = e.target;
            const inField = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
            if (e.key === ' ' && !inField) {
                setSpaceDown(true);
            }
            if (inField)
                return;
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
                e.preventDefault();
                handleUndo();
            }
            else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
                e.preventDefault();
                handleRedo();
            }
            else if ((e.key === 'Delete' || e.key === 'Backspace') && !readOnly) {
                e.preventDefault();
                deleteSelection();
            }
            else if (e.key === 'Enter' && primaryNode && !readOnly) {
                e.preventDefault();
                startEditingNode(primaryNode);
            }
            else if (e.key === 'Escape') {
                setPendingConnectFrom(null);
                setTool('select');
                setSelectedNodeIds([]);
                setSelectedEdgeId(null);
            }
        }, onKeyUp: e => {
            if (e.key === ' ')
                setSpaceDown(false);
        }, children: [_jsxs("div", { className: "sessivra-board-bar", children: [_jsxs("div", { className: "sessivra-board-bar-group", children: [!readOnly && (_jsxs(_Fragment, { children: [_jsx(DocTooltip, { label: "\u64A4\u9500 (Ctrl+Z)", side: "top", children: _jsx("button", { id: "sessivra-board-undo", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u64A4\u9500", disabled: undoStack.length === 0, onClick: handleUndo, children: _jsx(DocIcons.undo, { size: 14 }) }) }), _jsx(DocTooltip, { label: "\u91CD\u505A (Ctrl+Y)", side: "top", children: _jsx("button", { id: "sessivra-board-redo", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u91CD\u505A", disabled: redoStack.length === 0, onClick: handleRedo, children: _jsx(DocIcons.redo, { size: 14 }) }) }), _jsx("span", { className: "sessivra-doc-tool-sep", "aria-hidden": "true" }), _jsx(DocTooltip, { label: "\u81EA\u52A8\u6A2A\u5411\u6392\u7248 (LR)", side: "top", children: _jsxs("button", { id: "sessivra-board-layout-lr", type: "button", className: "sessivra-doc-icon-pill", "aria-label": "\u81EA\u52A8\u6A2A\u5411\u6392\u7248", onClick: () => runAutoLayout('lr'), children: [_jsx(DocIcons.autoLayout, { size: 14 }), _jsx("span", { children: "LR" })] }) }), _jsx(DocTooltip, { label: "\u81EA\u52A8\u7EB5\u5411\u6392\u7248 (TB)", side: "top", children: _jsxs("button", { id: "sessivra-board-layout-tb", type: "button", className: "sessivra-doc-icon-pill", "aria-label": "\u81EA\u52A8\u7EB5\u5411\u6392\u7248", onClick: () => runAutoLayout('tb'), children: [_jsx(DocIcons.autoLayout, { size: 14 }), _jsx("span", { children: "TB" })] }) }), _jsx(DocTooltip, { label: "Mermaid \u53CC\u5411\u5BFC\u5165/\u5BFC\u51FA", side: "top", children: _jsx("button", { id: "sessivra-board-mermaid-btn", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "Mermaid \u4E92\u8F6C", onClick: openMermaidDialog, children: _jsx(DocIcons.flowchart, { size: 14 }) }) })] })), primaryNode && !readOnly && (_jsxs(_Fragment, { children: [_jsx("span", { className: "sessivra-doc-tool-sep", "aria-hidden": "true" }), BOARD_COLORS.map(c => (_jsx(DocTooltip, { label: `节点颜色：${c.label}`, side: "top", children: _jsx("button", { type: "button", className: "sessivra-board-color-dot", "data-color": c.id, "aria-label": `设为${c.label}`, "aria-pressed": (primaryNode.color ?? 'neutral') === c.id, onClick: () => mutateSelectedNode({ color: c.id }) }) }, c.id))), _jsx("select", { id: "sessivra-board-node-type", className: "sessivra-sheet-select", "aria-label": "\u8282\u70B9\u7C7B\u578B", value: primaryNode.type, onChange: e => mutateSelectedNode({ type: e.target.value }), children: Object.keys(NODE_TYPE_LABELS).map(t => (_jsx("option", { value: t, children: NODE_TYPE_LABELS[t] }, t))) }), _jsx(DocTooltip, { label: "\u7F16\u8F91\u8282\u70B9\u5185\u5BB9", side: "top", children: _jsx("button", { id: "sessivra-board-edit-node", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u7F16\u8F91\u8282\u70B9", onClick: () => startEditingNode(primaryNode), children: _jsx(DocIcons.edit, { size: 14 }) }) })] })), selectedEdge && !readOnly && (_jsxs(_Fragment, { children: [_jsx("span", { className: "sessivra-doc-tool-sep", "aria-hidden": "true" }), _jsxs("select", { id: "sessivra-board-edge-style", className: "sessivra-sheet-select", "aria-label": "\u8FDE\u7EBF\u7EBF\u578B", value: selectedEdge.style ?? 'solid', onChange: e => mutateSelectedEdge({ style: e.target.value }), children: [_jsx("option", { value: "solid", children: "\u5B9E\u7EBF" }), _jsx("option", { value: "dashed", children: "\u865A\u7EBF" })] }), _jsxs("select", { id: "sessivra-board-edge-curve", className: "sessivra-sheet-select", "aria-label": "\u8FDE\u7EBF\u8DEF\u5F84", value: selectedEdge.curve ?? 'bezier', onChange: e => mutateSelectedEdge({ curve: e.target.value }), children: [_jsx("option", { value: "bezier", children: "\u5E73\u6ED1\u66F2\u7EBF" }), _jsx("option", { value: "ortho", children: "\u6298\u7EBF" }), _jsx("option", { value: "straight", children: "\u76F4\u7EBF" })] }), _jsx(DocTooltip, { label: "\u7F16\u8F91\u8FDE\u7EBF\u6587\u5B57", side: "top", children: _jsx("button", { id: "sessivra-board-edit-edge", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u7F16\u8F91\u8FDE\u7EBF\u6587\u5B57", onClick: () => startEditingEdge(selectedEdge), children: _jsx(DocIcons.edit, { size: 14 }) }) })] }))] }), _jsxs("div", { className: "sessivra-board-bar-group", children: [_jsx(DocTooltip, { label: "\u7F29\u5C0F\u753B\u5E03", side: "top", children: _jsx("button", { id: "sessivra-board-zoom-out", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u7F29\u5C0F\u753B\u5E03", onClick: () => setViewport(v => ({ ...v, zoom: Number(Math.max(0.3, v.zoom - 0.15).toFixed(2)) })), children: _jsx(DocIcons.zoomOut, { size: 14 }) }) }), _jsxs("span", { className: "sessivra-board-zoom-pill", "data-sessivra-board-zoom": "true", children: [Math.round(viewport.zoom * 100), "%"] }), _jsx(DocTooltip, { label: "\u653E\u5927\u753B\u5E03", side: "top", children: _jsx("button", { id: "sessivra-board-zoom-in", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u653E\u5927\u753B\u5E03", onClick: () => setViewport(v => ({ ...v, zoom: Number(Math.min(2.2, v.zoom + 0.15).toFixed(2)) })), children: _jsx(DocIcons.zoomIn, { size: 14 }) }) }), _jsx(DocTooltip, { label: "\u5C45\u4E2D\u9002\u5E94\u753B\u5E03 (Fit View)", side: "top", children: _jsx("button", { id: "sessivra-board-fit", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u9002\u5E94\u753B\u5E03", onClick: () => fitView(), children: _jsx(DocIcons.fitView, { size: 14 }) }) })] })] }), _jsxs("div", { ref: viewportRef, className: "sessivra-board-viewport", "data-sessivra-board-viewport": "true", "data-panning": interaction?.kind === 'pan' || spaceDown, "data-connect-mode": tool === 'connect', style: {
                    backgroundPosition: `${viewport.panX}px ${viewport.panY}px`,
                    backgroundSize: `${Math.max(10, Math.round(BOARD_GRID_SIZE * viewport.zoom))}px ${Math.max(10, Math.round(BOARD_GRID_SIZE * viewport.zoom))}px`,
                }, onWheel: e => {
                    if (e.ctrlKey || e.metaKey) {
                        e.preventDefault();
                        const delta = e.deltaY > 0 ? -0.1 : 0.1;
                        setViewport(v => ({
                            ...v,
                            zoom: Number(Math.max(0.3, Math.min(2.2, v.zoom + delta)).toFixed(2)),
                        }));
                    }
                    else {
                        setViewport(v => ({
                            ...v,
                            panX: Math.round(v.panX - e.deltaX),
                            panY: Math.round(v.panY - e.deltaY),
                        }));
                    }
                }, onPointerDown: e => {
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
                }, children: [_jsxs("div", { className: "sessivra-board-stage", style: {
                            transform: `translate(${viewport.panX}px, ${viewport.panY}px) scale(${viewport.zoom})`,
                        }, children: [_jsxs("svg", { className: "sessivra-board-svg", width: "4000", height: "4000", "aria-hidden": "true", children: [_jsx("defs", { children: _jsx("marker", { id: "sessivra-board-ui-arrow", viewBox: "0 0 10 10", refX: "8.5", refY: "5", markerWidth: "6.5", markerHeight: "6.5", orient: "auto-start-reverse", children: _jsx("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "currentColor" }) }) }), board.edges.map(edge => {
                                        const a = nodeById.get(edge.from);
                                        const b = nodeById.get(edge.to);
                                        if (!a || !b)
                                            return null;
                                        const { d } = boardEdgePath(a, b, edge.curve ?? 'bezier');
                                        const isSelected = selectedEdgeId === edge.id;
                                        const edgeComments = edgeCommentMap.get(edge.id);
                                        const stroke = isSelected
                                            ? EDGE_SELECTED_STROKE
                                            : edgeComments?.length
                                                ? '#f59e0b'
                                                : EDGE_COLOR_STROKE;
                                        return (_jsxs("g", { style: { color: stroke }, children: [_jsx("path", { d: d, fill: "none", stroke: stroke, strokeWidth: isSelected ? 2.4 : 1.75, strokeDasharray: edge.style === 'dashed' ? '6 4' : undefined, markerEnd: "url(#sessivra-board-ui-arrow)" }), _jsx("path", { d: d, fill: "none", stroke: "transparent", strokeWidth: 14, className: "sessivra-board-edge-hit", "data-board-edge-id": edge.id, onClick: e => {
                                                        e.stopPropagation();
                                                        setSelectedNodeIds([]);
                                                        setSelectedEdgeId(edge.id);
                                                        if (edgeComments?.[0])
                                                            onSelectComment(edgeComments[0].id);
                                                    }, onDoubleClick: e => {
                                                        e.stopPropagation();
                                                        startEditingEdge(edge);
                                                    } })] }, edge.id));
                                    }), previewLine && (_jsx("line", { x1: previewLine.x1, y1: previewLine.y1, x2: previewLine.x2, y2: previewLine.y2, stroke: EDGE_SELECTED_STROKE, strokeWidth: 1.8, strokeDasharray: "4 4" }))] }), board.edges.map(edge => {
                                const a = nodeById.get(edge.from);
                                const b = nodeById.get(edge.to);
                                if (!a || !b)
                                    return null;
                                const { x1, y1, x2, y2 } = boardEdgeEndpoints(a, b);
                                const mx = (x1 + x2) / 2;
                                const my = (y1 + y2) / 2;
                                const edgeComments = edgeCommentMap.get(edge.id);
                                if (!edge.label && !edgeComments?.length && selectedEdgeId !== edge.id)
                                    return null;
                                return (_jsxs("button", { type: "button", className: "sessivra-board-edge-label", "data-board-edge-id": edge.id, "data-selected": selectedEdgeId === edge.id, style: { left: mx, top: my }, onClick: e => {
                                        e.stopPropagation();
                                        setSelectedNodeIds([]);
                                        setSelectedEdgeId(edge.id);
                                        if (edgeComments?.[0])
                                            onSelectComment(edgeComments[0].id);
                                    }, onDoubleClick: e => {
                                        e.stopPropagation();
                                        startEditingEdge(edge);
                                    }, children: [edge.label || '连线', edgeComments?.length ? ` · ${edgeComments.length}` : ''] }, `lbl-${edge.id}`));
                            }), orderedNodes.map(node => {
                                const isSelected = selectedNodeSet.has(node.id);
                                const isPendingSrc = pendingConnectFrom === node.id;
                                const nodeComments = nodeCommentMap.get(node.id) ?? [];
                                const color = node.color ?? 'neutral';
                                return (_jsxs("div", { className: "sessivra-board-node", "data-board-node-id": node.id, "data-type": node.type, "data-color": color, "data-selected": isSelected || isPendingSrc, "data-commented": nodeComments.length > 0, style: {
                                        left: node.x,
                                        top: node.y,
                                        width: node.width,
                                        height: node.height,
                                    }, onPointerDown: e => {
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
                                            }
                                            else if (pendingConnectFrom !== node.id) {
                                                const next = applyBoardPatch(boardRef.current, {
                                                    upsertEdges: [{ from: pendingConnectFrom, to: node.id }],
                                                });
                                                const added = next.edges.at(-1);
                                                setPendingConnectFrom(null);
                                                setTool('select');
                                                if (added)
                                                    setSelectedEdgeId(added.id);
                                                commitBoard(next, '新增连线');
                                            }
                                            else {
                                                setPendingConnectFrom(null);
                                            }
                                            return;
                                        }
                                        let nextSel;
                                        if (e.shiftKey) {
                                            nextSel = selectedNodeSet.has(node.id)
                                                ? selectedNodeIds.filter(id => id !== node.id)
                                                : [...selectedNodeIds, node.id];
                                        }
                                        else if (selectedNodeSet.has(node.id)) {
                                            nextSel = selectedNodeIds;
                                        }
                                        else {
                                            nextSel = [node.id];
                                        }
                                        setSelectedNodeIds(nextSel);
                                        setSelectedEdgeId(null);
                                        if (readOnly || e.button !== 0)
                                            return;
                                        // Gather dragged nodes + any children of dragged frames
                                        const dragSet = new Set(nextSel);
                                        for (const id of nextSel) {
                                            const targetNode = nodeById.get(id);
                                            if (targetNode?.type === 'frame') {
                                                for (const child of boardRef.current.nodes) {
                                                    if (child.parentFrameId === targetNode.id)
                                                        dragSet.add(child.id);
                                                }
                                            }
                                        }
                                        const initialPos = new Map();
                                        for (const id of dragSet) {
                                            const n = nodeById.get(id);
                                            if (n)
                                                initialPos.set(id, { x: n.x, y: n.y });
                                        }
                                        setInteraction({
                                            kind: 'drag-nodes',
                                            startX: e.clientX,
                                            startY: e.clientY,
                                            initialPos,
                                            moved: false,
                                        });
                                    }, onClick: e => {
                                        e.stopPropagation();
                                        if (nodeComments[0])
                                            onSelectComment(nodeComments[0].id);
                                    }, onDoubleClick: e => {
                                        e.stopPropagation();
                                        startEditingNode(node);
                                    }, children: [node.type === 'diamond' && (_jsx("svg", { className: "sessivra-board-diamond-bg", viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true", children: _jsx("polygon", { points: "50,2 98,50 50,98 2,50", fill: color === 'purple' ? '#faf5ff' : color === 'amber' ? '#fffbeb' : color === 'blue' ? '#eff6ff' : '#ffffff', stroke: color === 'purple' ? '#a855f7' : color === 'amber' ? '#f59e0b' : color === 'blue' ? '#3b82f6' : '#94a3b8', strokeWidth: "2.4" }) })), _jsx("div", { className: "sessivra-board-node-title", children: node.title }), node.body && _jsx("div", { className: "sessivra-board-node-body", children: node.body }), nodeComments.length > 0 && (_jsx("button", { type: "button", className: "sessivra-board-cmt-badge", "data-sessivra-board-comment-badge": node.id, "aria-label": `查看节点 ${node.title} 的 ${nodeComments.length} 条批注`, onClick: e => {
                                                e.stopPropagation();
                                                onSelectComment(nodeComments[0].id);
                                            }, children: nodeComments.length })), !readOnly && (_jsxs(_Fragment, { children: [['top', 'right', 'bottom', 'left'].map(side => (_jsx("button", { type: "button", className: "sessivra-board-handle", "data-sessivra-board-handle": side, "data-side": side, "aria-label": `从 ${node.title} 拖出连线`, onPointerDown: e => {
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
                                                    } }, side))), _jsx("div", { className: "sessivra-board-resize", "data-sessivra-board-resize": node.id, onPointerDown: e => {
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
                                                    } })] }))] }, node.id));
                            })] }), editingNode && (_jsxs("div", { className: "sessivra-doc-composer-pop", style: { bottom: 60 }, onClick: e => e.stopPropagation(), children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }, children: [_jsxs("strong", { style: { fontSize: 12.5 }, children: ["\u7F16\u8F91", NODE_TYPE_LABELS[editingNode.type]] }), _jsx("button", { type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u53D6\u6D88\u7F16\u8F91\u8282\u70B9", onClick: () => setEditingNodeId(null), children: _jsx(DocIcons.close, { size: 14 }) })] }), _jsx("input", { id: "sessivra-board-node-title-input", className: "sessivra-doc-edit-input", "aria-label": "\u8282\u70B9\u6807\u9898", autoFocus: canStealDomFocus(), value: nodeTitleDraft, onChange: e => setNodeTitleDraft(e.target.value), onKeyDown: e => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        if (e.nativeEvent.isComposing || e.keyCode === 229)
                                            return;
                                        commitNodeEdit();
                                    }
                                    else if (e.key === 'Escape') {
                                        e.preventDefault();
                                        setEditingNodeId(null);
                                    }
                                } }), _jsx("textarea", { id: "sessivra-board-node-body-input", className: "sessivra-doc-edit-input", style: { marginTop: 6 }, rows: 2, "aria-label": "\u8282\u70B9\u8865\u5145\u8BF4\u660E", placeholder: "\u8865\u5145\u8BF4\u660E\uFF08\u53EF\u9009\uFF0CCtrl+Enter \u4FDD\u5B58\uFF09", value: nodeBodyDraft, onChange: e => setNodeBodyDraft(e.target.value), onKeyDown: e => {
                                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                        e.preventDefault();
                                        commitNodeEdit();
                                    }
                                    else if (e.key === 'Escape') {
                                        e.preventDefault();
                                        setEditingNodeId(null);
                                    }
                                } }), _jsxs("div", { style: { display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 8 }, children: [_jsx("button", { type: "button", className: "sessivra-doc-btn", onClick: () => setEditingNodeId(null), children: "\u53D6\u6D88" }), _jsx("button", { type: "button", className: "sessivra-doc-btn sessivra-doc-btn-primary", onClick: commitNodeEdit, children: "\u4FDD\u5B58" })] })] })), editingEdge && (_jsxs("div", { className: "sessivra-doc-composer-pop", style: { bottom: 60 }, onClick: e => e.stopPropagation(), children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }, children: [_jsx("strong", { style: { fontSize: 12.5 }, children: "\u7F16\u8F91\u8FDE\u7EBF\u6587\u5B57" }), _jsx("button", { type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u53D6\u6D88\u7F16\u8F91\u8FDE\u7EBF", onClick: () => setEditingEdgeId(null), children: _jsx(DocIcons.close, { size: 14 }) })] }), _jsx("input", { id: "sessivra-board-edge-label-input", className: "sessivra-doc-edit-input", "aria-label": "\u8FDE\u7EBF\u6587\u5B57", placeholder: "\u4F8B\u5982\uFF1A\u901A\u8FC7 / \u5F02\u6B65\u89E6\u53D1", autoFocus: canStealDomFocus(), value: edgeLabelDraft, onChange: e => setEdgeLabelDraft(e.target.value), onKeyDown: e => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        if (e.nativeEvent.isComposing || e.keyCode === 229)
                                            return;
                                        commitEdgeEdit();
                                    }
                                    else if (e.key === 'Escape') {
                                        e.preventDefault();
                                        setEditingEdgeId(null);
                                    }
                                } }), _jsxs("div", { style: { display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 8 }, children: [_jsx("button", { type: "button", className: "sessivra-doc-btn", onClick: () => setEditingEdgeId(null), children: "\u53D6\u6D88" }), _jsx("button", { type: "button", className: "sessivra-doc-btn sessivra-doc-btn-primary", onClick: commitEdgeEdit, children: "\u4FDD\u5B58" })] })] })), _jsxs("div", { ref: toolbarRef, className: "sessivra-doc-toolbar", role: "toolbar", "aria-label": "\u767D\u677F\u753B\u5E03\u5DE5\u5177\u680F", ...{ focusgroup: 'toolbar wrap' }, children: [_jsxs("div", { role: "group", "aria-label": "\u4EA4\u4E92\u6A21\u5F0F", style: { display: 'inline-flex', alignItems: 'center', gap: 2 }, children: [_jsx(DocTooltip, { label: "\u9009\u62E9\u4E0E\u62D6\u62FD\u6A21\u5F0F", side: "top", children: _jsx("button", { id: "sessivra-board-tool-select", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u9009\u62E9\u6A21\u5F0F", "aria-pressed": tool === 'select', onClick: () => {
                                                setTool('select');
                                                setPendingConnectFrom(null);
                                            }, children: _jsx(DocIcons.cursorSelect, { size: 15 }) }) }), !readOnly && (_jsx(DocTooltip, { label: "\u8FDE\u7EBF\u6A21\u5F0F\uFF08\u70B9\u51FB\u6E90\u8282\u70B9\u518D\u70B9\u76EE\u6807\u8282\u70B9\uFF09", side: "top", children: _jsx("button", { id: "sessivra-board-tool-connect", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u8FDE\u7EBF\u6A21\u5F0F", "aria-pressed": tool === 'connect', onClick: () => {
                                                setTool(prev => (prev === 'connect' ? 'select' : 'connect'));
                                                setPendingConnectFrom(null);
                                            }, children: _jsx(DocIcons.edgeConnect, { size: 15 }) }) })), _jsx(DocTooltip, { label: snapGrid ? '关闭网格吸附' : '开启网格吸附', side: "top", children: _jsx("button", { id: "sessivra-board-tool-snap", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u7F51\u683C\u5438\u9644", "aria-pressed": snapGrid, onClick: () => setSnapGrid(prev => !prev), children: _jsx(DocIcons.sheet, { size: 14 }) }) })] }), !readOnly && (_jsxs(_Fragment, { children: [_jsx("span", { className: "sessivra-doc-tool-sep", role: "separator", "aria-orientation": "vertical" }), _jsxs("div", { role: "group", "aria-label": "\u65B0\u5EFA\u56FE\u5143", style: { display: 'inline-flex', alignItems: 'center', gap: 2 }, children: [_jsx(DocTooltip, { label: "\u6DFB\u52A0\u5361\u7247\u8282\u70B9", side: "top", children: _jsx("button", { id: "sessivra-board-add-card", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u6DFB\u52A0\u5361\u7247\u8282\u70B9", onClick: () => addNodeAtCenter('card'), children: _jsx(DocIcons.cardNode, { size: 15 }) }) }), _jsx(DocTooltip, { label: "\u6DFB\u52A0\u4FBF\u7B7E\u8282\u70B9", side: "top", children: _jsx("button", { id: "sessivra-board-add-sticky", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u6DFB\u52A0\u4FBF\u7B7E\u8282\u70B9", onClick: () => addNodeAtCenter('sticky'), children: _jsx(DocIcons.stickyNote, { size: 15 }) }) }), _jsx(DocTooltip, { label: "\u6DFB\u52A0\u51B3\u7B56\u83F1\u5F62", side: "top", children: _jsx("button", { id: "sessivra-board-add-diamond", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u6DFB\u52A0\u51B3\u7B56\u83F1\u5F62", onClick: () => addNodeAtCenter('diamond'), children: _jsx(DocIcons.diamondNode, { size: 15 }) }) }), _jsx(DocTooltip, { label: "\u6DFB\u52A0\u5206\u7EC4\u6846 (Frame)", side: "top", children: _jsx("button", { id: "sessivra-board-add-frame", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u6DFB\u52A0\u5206\u7EC4\u6846", onClick: () => addNodeAtCenter('frame'), children: _jsx(DocIcons.frameGroup, { size: 15 }) }) }), _jsx(DocTooltip, { label: "\u6DFB\u52A0\u6587\u672C\u6807\u6CE8", side: "top", children: _jsx("button", { id: "sessivra-board-add-text", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u6DFB\u52A0\u6587\u672C\u6807\u6CE8", onClick: () => addNodeAtCenter('text'), children: _jsx(DocIcons.textNode, { size: 15 }) }) })] }), _jsx("span", { className: "sessivra-doc-tool-sep", role: "separator", "aria-orientation": "vertical" }), _jsxs("div", { role: "group", "aria-label": "\u7F16\u8F91\u4E0E\u6392\u7248", style: { display: 'inline-flex', alignItems: 'center', gap: 2 }, children: [_jsx(DocTooltip, { label: "\u5220\u9664\u9009\u4E2D\u8282\u70B9\u6216\u8FDE\u7EBF", side: "top", children: _jsx("button", { id: "sessivra-board-tool-delete", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u5220\u9664\u9009\u4E2D\u9879", "aria-disabled": selectedNodeIds.length === 0 && !selectedEdgeId, onClick: () => {
                                                        if (selectedNodeIds.length === 0 && !selectedEdgeId)
                                                            return;
                                                        deleteSelection();
                                                    }, children: _jsx(DocIcons.trash, { size: 14 }) }) }), _jsx(DocTooltip, { label: "\u4E00\u952E\u6574\u7406\u5E03\u5C40 (LR)", side: "top", children: _jsx("button", { id: "sessivra-board-tool-layout", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u4E00\u952E\u6574\u7406\u5E03\u5C40", onClick: () => runAutoLayout('lr'), children: _jsx(DocIcons.autoLayout, { size: 15 }) }) })] })] })), _jsx("span", { className: "sessivra-doc-tool-sep", role: "separator", "aria-orientation": "vertical" }), _jsxs("div", { role: "group", "aria-label": "\u6279\u6CE8\u4E0E AI \u534F\u4F5C", "data-sessivra-board-ai": "true", style: { display: 'inline-flex', alignItems: 'center', gap: 2, position: 'relative' }, children: [onConvertToDocTab && (_jsx(DocTooltip, { label: selectedNodeIds.length > 0 ? '将选中节点转为文档页签' : '将白板转为文档页签', side: "top", children: _jsx("button", { id: "sessivra-board-to-doc-tab", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u8F6C\u4E3A\u6587\u6863\u9875\u7B7E", onClick: () => {
                                                dismissAllDocTooltips();
                                                onConvertToDocTab(board, selectedNodeIds);
                                            }, children: _jsx(DocIcons.doc, { size: 15 }) }) })), onConvertToSheetTab && (_jsx(DocTooltip, { label: selectedNodeIds.length > 0 ? '将选中节点转为表格页签' : '将白板转为表格页签', side: "top", children: _jsx("button", { id: "sessivra-board-to-sheet-tab", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u8F6C\u4E3A\u8868\u683C\u9875\u7B7E", onClick: () => {
                                                dismissAllDocTooltips();
                                                onConvertToSheetTab(board, selectedNodeIds);
                                            }, children: _jsx(DocIcons.sheet, { size: 15 }) }) })), _jsx(DocTooltip, { label: "\u9488\u5BF9\u9009\u4E2D\u9879\u6216\u767D\u677F\u6DFB\u52A0\u6279\u6CE8", side: "top", children: _jsx("button", { id: "sessivra-board-comment-btn", type: "button", className: "sessivra-doc-tool-btn", "aria-label": "\u6279\u6CE8\u767D\u677F", onClick: () => {
                                                dismissAllDocTooltips();
                                                const q = buildSelectionQuote();
                                                onRequestComment(q.anchorRef, q.quote);
                                            }, children: _jsx(DocIcons.comment, { size: 15 }) }) }), _jsx(DocTooltip, { label: "AI \u767D\u677F\u52A9\u624B\uFF08\u7EC6\u5316\u8282\u70B9\u3001\u8865\u5168\u5206\u652F\u3001\u6574\u7406\uFF09", side: "top", disabled: aiMenuOpen, children: _jsx("button", { id: "sessivra-board-ai-btn", type: "button", className: "sessivra-doc-tool-btn", "data-sessivra-board-ai-btn": "true", "aria-label": "AI \u767D\u677F\u52A9\u624B", "aria-haspopup": "menu", "aria-expanded": aiMenuOpen, onClick: () => {
                                                dismissAllDocTooltips();
                                                setAiMenuOpen(prev => !prev);
                                            }, children: _jsx(DocIcons.magicPen, { size: 15 }) }) }), aiMenuOpen && (_jsxs("div", { className: "sessivra-doc-ai-menu", style: { left: 'auto', right: 0, top: 'auto', bottom: 38 }, role: "menu", children: [BOARD_AI_PRESETS.map(preset => (_jsx("button", { type: "button", role: "menuitem", className: "sessivra-doc-ai-menu-item", onClick: () => {
                                                    setAiMenuOpen(false);
                                                    const q = buildSelectionQuote();
                                                    onRequestAskAi(q.anchorRef, q.quote, preset.instruction);
                                                }, children: _jsx("span", { children: preset.label }) }, preset.id))), _jsx("div", { className: "sessivra-doc-ai-menu-sep", role: "separator" }), _jsx("button", { type: "button", role: "menuitem", className: "sessivra-doc-ai-menu-item", onClick: () => {
                                                    setAiMenuOpen(false);
                                                    const q = buildSelectionQuote();
                                                    onRequestAskAi(q.anchorRef, q.quote);
                                                }, children: _jsx("span", { children: "\u81EA\u5B9A\u4E49\u8981\u6C42\u2026" }) })] }))] })] })] }), mermaidModalOpen && (_jsx("div", { className: "sessivra-doc-modal-backdrop", onClick: () => setMermaidModalOpen(false), children: _jsxs("div", { className: "sessivra-doc-modal", onClick: e => e.stopPropagation(), role: "dialog", "aria-label": "Mermaid \u4E0E\u767D\u677F\u4E92\u8F6C", children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }, children: [_jsx("strong", { style: { fontSize: 13.5 }, children: "Mermaid \u4E0E\u767D\u677F\u53CC\u5411\u8F6C\u6362" }), _jsx("button", { id: "sessivra-board-mermaid-close", type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u5173\u95ED\u5F39\u7A97", onClick: () => setMermaidModalOpen(false), children: _jsx(DocIcons.close, { size: 14 }) })] }), _jsx("textarea", { id: "sessivra-board-mermaid-input", className: "sessivra-doc-source-area", style: { minHeight: 180 }, "aria-label": "Mermaid \u4EE3\u7801", value: mermaidDraft, onChange: e => {
                                setMermaidDraft(e.target.value);
                                setMermaidError('');
                            }, spellCheck: false }), mermaidError && _jsx("div", { style: { fontSize: 12, color: '#b91c1c' }, children: mermaidError }), _jsxs("div", { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 }, children: [_jsx("button", { type: "button", className: "sessivra-doc-btn", onClick: () => {
                                        void navigator.clipboard?.writeText(mermaidDraft);
                                    }, children: "\u590D\u5236 Mermaid" }), _jsxs("button", { id: "sessivra-board-mermaid-apply", type: "button", className: "sessivra-doc-btn sessivra-doc-btn-primary", onClick: applyMermaidImport, children: [_jsx(DocIcons.check, { size: 13 }), _jsx("span", { children: "\u5E94\u7528\u5230\u767D\u677F" })] })] })] }) }))] }));
}
