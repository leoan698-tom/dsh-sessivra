import { z } from 'zod';
export const BOARD_MAX_NODES = 160;
export const BOARD_MAX_EDGES = 320;
export const BOARD_TITLE_MAX = 160;
export const BOARD_TEXT_MAX = 2_000;
export const BOARD_GRID_SIZE = 20;
export const boardNodeTypeSchema = z.enum(['card', 'sticky', 'diamond', 'frame', 'text']);
export const boardColorSchema = z.enum(['neutral', 'blue', 'green', 'amber', 'rose', 'purple']);
export const boardEdgeStyleSchema = z.enum(['solid', 'dashed']);
export const boardEdgeCurveSchema = z.enum(['bezier', 'ortho', 'straight']);
export const boardAutoLayoutSchema = z.enum(['none', 'lr', 'tb', 'grid']);
export const boardNodeSchema = z
    .object({
    id: z.string().min(1).max(80),
    type: boardNodeTypeSchema,
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().finite().min(48).max(2400),
    height: z.number().finite().min(28).max(2400),
    title: z.string().max(BOARD_TITLE_MAX),
    body: z.string().max(BOARD_TEXT_MAX).optional(),
    color: boardColorSchema.optional(),
    parentFrameId: z.string().min(1).max(80).optional(),
})
    .strict();
export const boardEdgeSchema = z
    .object({
    id: z.string().min(1).max(80),
    from: z.string().min(1).max(80),
    to: z.string().min(1).max(80),
    label: z.string().max(BOARD_TITLE_MAX).optional(),
    style: boardEdgeStyleSchema.optional(),
    curve: boardEdgeCurveSchema.optional(),
})
    .strict();
export const boardDataSchema = z
    .object({
    version: z.literal(1),
    nodes: z.array(boardNodeSchema).max(BOARD_MAX_NODES),
    edges: z.array(boardEdgeSchema).max(BOARD_MAX_EDGES),
})
    .strict();
function snap10(value) {
    return Math.round(value / 10) * 10;
}
function estimateTextWidth(text) {
    let width = 0;
    for (const ch of text) {
        width += ch.charCodeAt(0) > 255 ? 13 : 7.5;
    }
    return width;
}
function cleanNode(node) {
    return {
        id: node.id,
        type: node.type,
        x: Math.round(node.x),
        y: Math.round(node.y),
        width: Math.round(Math.max(48, Math.min(2400, node.width))),
        height: Math.round(Math.max(28, Math.min(2400, node.height))),
        title: node.title.slice(0, BOARD_TITLE_MAX),
        ...(node.body !== undefined && node.body !== '' ? { body: node.body.slice(0, BOARD_TEXT_MAX) } : {}),
        ...(node.color ? { color: node.color } : {}),
        ...(node.parentFrameId ? { parentFrameId: node.parentFrameId } : {}),
    };
}
function cleanEdge(edge) {
    return {
        id: edge.id,
        from: edge.from,
        to: edge.to,
        ...(edge.label !== undefined && edge.label.trim() !== '' ? { label: edge.label.trim().slice(0, BOARD_TITLE_MAX) } : {}),
        ...(edge.style ? { style: edge.style } : {}),
        ...(edge.curve ? { curve: edge.curve } : {}),
    };
}
export function normalizeBoardData(raw) {
    const seenNodeIds = new Set();
    const rawNodes = [];
    for (const node of raw.nodes.slice(0, BOARD_MAX_NODES)) {
        if (!node.id || seenNodeIds.has(node.id))
            continue;
        seenNodeIds.add(node.id);
        rawNodes.push(cleanNode(node));
    }
    const frameIds = new Set(rawNodes.filter(n => n.type === 'frame').map(n => n.id));
    const nodes = rawNodes.map(n => n.parentFrameId && (!frameIds.has(n.parentFrameId) || n.parentFrameId === n.id || n.type === 'frame')
        ? cleanNode({ ...n, parentFrameId: undefined })
        : n);
    const nodeIds = new Set(nodes.map(n => n.id));
    const seenEdgeIds = new Set();
    const edges = [];
    for (const edge of raw.edges.slice(0, BOARD_MAX_EDGES)) {
        if (!edge.id || seenEdgeIds.has(edge.id))
            continue;
        if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to))
            continue;
        seenEdgeIds.add(edge.id);
        edges.push(cleanEdge(edge));
    }
    return { version: 1, nodes, edges };
}
export function defaultNodeSize(type, title = '', body = '') {
    const titleW = estimateTextWidth(title.trim());
    switch (type) {
        case 'sticky':
            return { width: 168, height: 124 };
        case 'diamond':
            return { width: Math.max(156, Math.min(240, snap10(titleW + 56))), height: 84 };
        case 'frame':
            return { width: 420, height: 260 };
        case 'text':
            return { width: Math.max(156, Math.min(280, snap10(titleW + 32))), height: 40 };
        case 'card':
        default: {
            const hasBody = body.trim().length > 0;
            const w = Math.max(184, Math.min(240, snap10(titleW + 44)));
            const h = hasBody ? 86 : 60;
            return { width: w, height: h };
        }
    }
}
export function createStarterBoard() {
    return layoutBoard({
        version: 1,
        nodes: [
            { id: 'n-input', type: 'card', x: 0, y: 0, width: 184, height: 60, title: '需求输入', body: '收集业务目标与边界', color: 'blue' },
            { id: 'n-review', type: 'diamond', x: 0, y: 0, width: 156, height: 84, title: '方案评审', color: 'amber' },
            { id: 'n-exec', type: 'card', x: 0, y: 0, width: 184, height: 60, title: '落地执行', body: '拆分任务并验证交付', color: 'green' },
        ],
        edges: [
            { id: 'e-1', from: 'n-input', to: 'n-review', label: '提交' },
            { id: 'e-2', from: 'n-review', to: 'n-exec', label: '通过' },
        ],
    }, 'lr');
}
export function createDefaultBoard(seed) {
    if (!seed)
        return createStarterBoard();
    let base = { version: 1, nodes: [], edges: [] };
    if (seed.mermaid?.trim()) {
        base = parseMermaidToBoard(seed.mermaid);
    }
    const hasNodes = Boolean(seed.nodes?.length);
    const hasEdges = Boolean(seed.edges?.length);
    if (hasNodes || hasEdges) {
        base = applyBoardPatch(base, {
            upsertNodes: seed.nodes,
            upsertEdges: seed.edges,
            autoLayout: seed.autoLayout,
        });
    }
    else if (seed.autoLayout && seed.autoLayout !== 'none' && base.nodes.length > 0) {
        base = layoutBoard(base, seed.autoLayout);
    }
    return base.nodes.length > 0 ? base : createStarterBoard();
}
export function serializeBoardContent(board) {
    return JSON.stringify(normalizeBoardData(board));
}
export function parseBoardContent(raw) {
    const trimmed = raw.trim();
    if (!trimmed)
        return createStarterBoard();
    try {
        const parsed = JSON.parse(trimmed);
        const checked = boardDataSchema.safeParse(parsed);
        if (checked.success)
            return normalizeBoardData(checked.data);
    }
    catch {
        // Fall through to Mermaid / plain-text recovery
    }
    if (/^(?:flowchart|graph|sequenceDiagram)\b/i.test(trimmed) || trimmed.includes('-->')) {
        const fromMermaid = parseMermaidToBoard(trimmed);
        if (fromMermaid.nodes.length > 0)
            return fromMermaid;
    }
    const size = defaultNodeSize('card', trimmed.slice(0, BOARD_TITLE_MAX));
    return {
        version: 1,
        nodes: [
            cleanNode({
                id: 'n-1',
                type: 'card',
                x: 40,
                y: 40,
                width: size.width,
                height: size.height,
                title: trimmed.slice(0, BOARD_TITLE_MAX),
                color: 'neutral',
            }),
        ],
        edges: [],
    };
}
function layoutBlocksLocally(blocks, directedEdges, mode, originX, originY) {
    const positions = new Map();
    if (blocks.length === 0)
        return { positions, width: 0, height: 0 };
    const blockMap = new Map(blocks.map(b => [b.id, b]));
    const ids = blocks.map(b => b.id);
    if (mode === 'grid') {
        const cols = Math.max(1, Math.ceil(Math.sqrt(blocks.length)));
        const gapX = 48;
        const gapY = 44;
        const colWidths = new Array(cols).fill(0);
        const rowHeights = new Array(Math.ceil(blocks.length / cols)).fill(0);
        blocks.forEach((b, idx) => {
            const c = idx % cols;
            const r = Math.floor(idx / cols);
            colWidths[c] = Math.max(colWidths[c], b.width);
            rowHeights[r] = Math.max(rowHeights[r], b.height);
        });
        const colXs = [];
        let cx = originX;
        for (let c = 0; c < cols; c++) {
            colXs.push(snap10(cx));
            cx = snap10(colXs[c] + colWidths[c] + gapX);
        }
        const rowYs = [];
        let cy = originY;
        for (let r = 0; r < rowHeights.length; r++) {
            rowYs.push(snap10(cy));
            cy = snap10(rowYs[r] + rowHeights[r] + gapY);
        }
        let maxRight = originX;
        let maxBottom = originY;
        blocks.forEach((b, idx) => {
            const c = idx % cols;
            const r = Math.floor(idx / cols);
            const x = snap10(colXs[c] + (colWidths[c] - b.width) / 2);
            const y = snap10(rowYs[r] + (rowHeights[r] - b.height) / 2);
            positions.set(b.id, { x, y });
            maxRight = Math.max(maxRight, x + b.width);
            maxBottom = Math.max(maxBottom, y + b.height);
        });
        return {
            positions,
            width: Math.max(0, maxRight - originX),
            height: Math.max(0, maxBottom - originY),
        };
    }
    // Build deduplicated DAG/graph edges among blocks
    const adj = new Map(ids.map(id => [id, []]));
    const preds = new Map(ids.map(id => [id, []]));
    const inDegree = new Map(ids.map(id => [id, 0]));
    const edgeKeys = new Set();
    for (const edge of directedEdges) {
        if (edge.from === edge.to)
            continue;
        if (!blockMap.has(edge.from) || !blockMap.has(edge.to))
            continue;
        const key = `${edge.from}\u0000${edge.to}`;
        if (edgeKeys.has(key))
            continue;
        edgeKeys.add(key);
        adj.get(edge.from).push(edge.to);
        preds.get(edge.to).push(edge.from);
        inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
    }
    // Cycle-safe Kahn longest-path layering
    const layer = new Map();
    const processed = new Set();
    const queue = ids.filter(id => (inDegree.get(id) ?? 0) === 0);
    for (const id of queue)
        layer.set(id, 0);
    while (processed.size < ids.length) {
        if (queue.length === 0) {
            // Break cycle deterministically by picking the first unprocessed block in input order
            const fallback = ids.find(id => !processed.has(id));
            if (!fallback)
                break;
            let baseLayer = 0;
            for (const p of preds.get(fallback) ?? []) {
                if (processed.has(p)) {
                    baseLayer = Math.max(baseLayer, (layer.get(p) ?? 0) + 1);
                }
            }
            layer.set(fallback, Math.max(layer.get(fallback) ?? 0, baseLayer));
            queue.push(fallback);
        }
        const cur = queue.shift();
        if (processed.has(cur))
            continue;
        processed.add(cur);
        const curLayer = layer.get(cur) ?? 0;
        for (const next of adj.get(cur) ?? []) {
            if (processed.has(next))
                continue;
            layer.set(next, Math.max(layer.get(next) ?? 0, curLayer + 1));
            const nextDeg = (inDegree.get(next) ?? 0) - 1;
            inDegree.set(next, nextDeg);
            if (nextDeg <= 0) {
                queue.push(next);
            }
        }
    }
    const byLayer = new Map();
    for (const id of ids) {
        const l = layer.get(id) ?? 0;
        const bucket = byLayer.get(l) ?? [];
        bucket.push(id);
        byLayer.set(l, bucket);
    }
    const layerNums = [...byLayer.keys()].sort((a, b) => a - b);
    const rankInLayer = new Map();
    for (const l of layerNums) {
        const bucket = byLayer.get(l);
        bucket.sort((a, b) => {
            const aPreds = (preds.get(a) ?? []).filter(p => (layer.get(p) ?? 0) < l);
            const bPreds = (preds.get(b) ?? []).filter(p => (layer.get(p) ?? 0) < l);
            const aScore = aPreds.length
                ? aPreds.reduce((sum, p) => sum + (rankInLayer.get(p) ?? 0), 0) / aPreds.length
                : blockMap.get(a).order;
            const bScore = bPreds.length
                ? bPreds.reduce((sum, p) => sum + (rankInLayer.get(p) ?? 0), 0) / bPreds.length
                : blockMap.get(b).order;
            return aScore - bScore || blockMap.get(a).order - blockMap.get(b).order;
        });
        bucket.forEach((id, idx) => rankInLayer.set(id, idx));
    }
    if (mode === 'lr') {
        const gapX = 88;
        const gapY = 40;
        const colStats = layerNums.map(l => {
            const bucket = byLayer.get(l);
            const colW = Math.max(...bucket.map(id => blockMap.get(id).width));
            const colH = bucket.reduce((sum, id) => sum + blockMap.get(id).height, 0) +
                Math.max(0, bucket.length - 1) * gapY;
            return { bucket, colW, colH };
        });
        const maxColH = Math.max(...colStats.map(c => c.colH));
        let cursorX = originX;
        let maxRight = originX;
        let maxBottom = originY;
        for (const col of colStats) {
            const colX = snap10(cursorX);
            let cursorY = snap10(originY + Math.max(0, (maxColH - col.colH) / 2));
            for (const id of col.bucket) {
                const b = blockMap.get(id);
                const x = snap10(colX + (col.colW - b.width) / 2);
                const y = snap10(cursorY);
                positions.set(id, { x, y });
                maxRight = Math.max(maxRight, x + b.width);
                maxBottom = Math.max(maxBottom, y + b.height);
                cursorY = snap10(y + b.height + gapY);
            }
            cursorX = snap10(colX + col.colW + gapX);
        }
        return {
            positions,
            width: Math.max(0, maxRight - originX),
            height: Math.max(0, maxBottom - originY),
        };
    }
    // 'tb' vertical flow
    const gapX = 48;
    const gapY = 76;
    const rowStats = layerNums.map(l => {
        const bucket = byLayer.get(l);
        const rowH = Math.max(...bucket.map(id => blockMap.get(id).height));
        const rowW = bucket.reduce((sum, id) => sum + blockMap.get(id).width, 0) +
            Math.max(0, bucket.length - 1) * gapX;
        return { bucket, rowH, rowW };
    });
    const maxRowW = Math.max(...rowStats.map(r => r.rowW));
    let cursorY = originY;
    let maxRight = originX;
    let maxBottom = originY;
    for (const row of rowStats) {
        const rowY = snap10(cursorY);
        let cursorX = snap10(originX + Math.max(0, (maxRowW - row.rowW) / 2));
        for (const id of row.bucket) {
            const b = blockMap.get(id);
            const x = snap10(cursorX);
            const y = snap10(rowY + (row.rowH - b.height) / 2);
            positions.set(id, { x, y });
            maxRight = Math.max(maxRight, x + b.width);
            maxBottom = Math.max(maxBottom, y + b.height);
            cursorX = snap10(x + b.width + gapX);
        }
        cursorY = snap10(rowY + row.rowH + gapY);
    }
    return {
        positions,
        width: Math.max(0, maxRight - originX),
        height: Math.max(0, maxBottom - originY),
    };
}
export function layoutBoard(board, mode) {
    const normalized = normalizeBoardData(board);
    if (normalized.nodes.length === 0)
        return normalized;
    const frames = normalized.nodes.filter(n => n.type === 'frame');
    const frameSet = new Set(frames.map(f => f.id));
    const items = normalized.nodes.filter(n => n.type !== 'frame');
    const childrenByFrame = new Map();
    for (const frame of frames)
        childrenByFrame.set(frame.id, []);
    const rootItems = [];
    const topOwner = new Map();
    for (const item of items) {
        if (item.parentFrameId && frameSet.has(item.parentFrameId)) {
            childrenByFrame.get(item.parentFrameId).push(item);
            topOwner.set(item.id, item.parentFrameId);
        }
        else {
            rootItems.push(item);
            topOwner.set(item.id, item.id);
        }
    }
    for (const frame of frames)
        topOwner.set(frame.id, frame.id);
    // 1. Lay out children inside each non-empty frame locally at (0, 0)
    const localChildPos = new Map();
    const frameSizes = new Map();
    for (const frame of frames) {
        const children = childrenByFrame.get(frame.id) ?? [];
        if (children.length === 0) {
            frameSizes.set(frame.id, { width: frame.width, height: frame.height });
            continue;
        }
        const childIdSet = new Set(children.map(c => c.id));
        const innerEdges = normalized.edges.filter(e => childIdSet.has(e.from) && childIdSet.has(e.to));
        const innerLayout = layoutBlocksLocally(children.map((c, idx) => ({ id: c.id, width: c.width, height: c.height, order: idx })), innerEdges, mode, 0, 0);
        for (const [cid, pos] of innerLayout.positions) {
            localChildPos.set(cid, pos);
        }
        frameSizes.set(frame.id, {
            width: Math.max(240, snap10(innerLayout.width + 56)),
            height: Math.max(160, snap10(innerLayout.height + 76)),
        });
    }
    // 2. Lay out top-level blocks (frames + root items) preserving input order
    const topBlocks = [];
    let orderIdx = 0;
    for (const node of normalized.nodes) {
        if (node.type === 'frame') {
            const dims = frameSizes.get(node.id) ?? { width: node.width, height: node.height };
            topBlocks.push({ id: node.id, width: dims.width, height: dims.height, order: orderIdx++ });
        }
        else if (!node.parentFrameId || !frameSet.has(node.parentFrameId)) {
            topBlocks.push({ id: node.id, width: node.width, height: node.height, order: orderIdx++ });
        }
    }
    const topEdges = normalized.edges
        .map(e => ({ from: topOwner.get(e.from) ?? e.from, to: topOwner.get(e.to) ?? e.to }))
        .filter(e => e.from !== e.to);
    const topLayout = layoutBlocksLocally(topBlocks, topEdges, mode, 40, 40);
    // 3. Assemble final node positions (translate frame children by frame origin + padding)
    const nextNodes = normalized.nodes.map(node => {
        if (node.type === 'frame') {
            const pos = topLayout.positions.get(node.id) ?? { x: 40, y: 40 };
            const dims = frameSizes.get(node.id) ?? { width: node.width, height: node.height };
            return cleanNode({ ...node, x: pos.x, y: pos.y, width: dims.width, height: dims.height });
        }
        if (node.parentFrameId && frameSet.has(node.parentFrameId)) {
            const fPos = topLayout.positions.get(node.parentFrameId) ?? { x: 40, y: 40 };
            const cPos = localChildPos.get(node.id) ?? { x: 0, y: 0 };
            return cleanNode({ ...node, x: fPos.x + 28 + cPos.x, y: fPos.y + 48 + cPos.y });
        }
        const pos = topLayout.positions.get(node.id) ?? { x: 40, y: 40 };
        return cleanNode({ ...node, x: pos.x, y: pos.y });
    });
    return { version: 1, nodes: nextNodes, edges: normalized.edges };
}
function nextNodeId(used) {
    let n = used.size + 1;
    while (used.has(`n-${n}`))
        n += 1;
    used.add(`n-${n}`);
    return `n-${n}`;
}
function nextEdgeId(used) {
    let n = used.size + 1;
    while (used.has(`e-${n}`))
        n += 1;
    used.add(`e-${n}`);
    return `e-${n}`;
}
function boxesOverlap(a, b, pad = 20) {
    return (a.x < b.x + b.width + pad &&
        a.x + a.width + pad > b.x &&
        a.y < b.y + b.height + pad &&
        a.y + a.height + pad > b.y);
}
export function applyBoardPatch(board, patch) {
    const base = normalizeBoardData(board);
    const hadNodesBefore = base.nodes.length > 0;
    let nodes = base.nodes.map(n => ({ ...n }));
    let edges = base.edges.map(e => ({ ...e }));
    const removeSet = new Set(patch.removeNodeIds ?? []);
    if (removeSet.size > 0) {
        nodes = nodes
            .filter(n => !removeSet.has(n.id))
            .map(n => (n.parentFrameId && removeSet.has(n.parentFrameId) ? { ...n, parentFrameId: undefined } : n));
        edges = edges.filter(e => !removeSet.has(e.from) && !removeSet.has(e.to));
    }
    const removeEdgeSet = new Set(patch.removeEdgeIds ?? []);
    if (removeEdgeSet.size > 0) {
        edges = edges.filter(e => !removeEdgeSet.has(e.id));
    }
    const usedNodeIds = new Set(nodes.map(n => n.id));
    const byId = new Map(nodes.map(n => [n.id, n]));
    let newNodesMissingCoords = 0;
    let newNodesAdded = 0;
    for (const entry of patch.upsertNodes ?? []) {
        const cleanId = entry.id?.trim();
        const existing = cleanId ? byId.get(cleanId) : undefined;
        if (existing) {
            const nextType = entry.type ?? existing.type;
            const nextTitle = entry.title !== undefined ? entry.title : existing.title;
            const nextBody = entry.body !== undefined ? entry.body : existing.body;
            const autoDims = defaultNodeSize(nextType, nextTitle, nextBody);
            const updated = cleanNode({
                ...existing,
                type: nextType,
                x: entry.x ?? existing.x,
                y: entry.y ?? existing.y,
                width: entry.width ?? (entry.type && entry.type !== existing.type ? autoDims.width : existing.width),
                height: entry.height ?? (entry.type && entry.type !== existing.type ? autoDims.height : existing.height),
                title: nextTitle,
                body: nextBody,
                color: entry.color ?? existing.color,
                parentFrameId: entry.parentFrameId === null || entry.parentFrameId === ''
                    ? undefined
                    : entry.parentFrameId ?? existing.parentFrameId,
            });
            const idx = nodes.findIndex(n => n.id === existing.id);
            if (idx !== -1)
                nodes[idx] = updated;
            byId.set(existing.id, updated);
        }
        else {
            if (nodes.length >= BOARD_MAX_NODES)
                break;
            const id = cleanId && !usedNodeIds.has(cleanId) ? (usedNodeIds.add(cleanId), cleanId) : nextNodeId(usedNodeIds);
            const nodeType = entry.type ?? 'card';
            const dims = defaultNodeSize(nodeType, entry.title, entry.body);
            const missingPos = entry.x === undefined || entry.y === undefined;
            if (missingPos)
                newNodesMissingCoords += 1;
            newNodesAdded += 1;
            let posX = entry.x;
            let posY = entry.y;
            if (posX === undefined || posY === undefined) {
                const w = entry.width ?? dims.width;
                const h = entry.height ?? dims.height;
                const placed = findNonOverlappingSlot(nodes, w, h);
                posX = posX ?? placed.x;
                posY = posY ?? placed.y;
            }
            const created = cleanNode({
                id,
                type: nodeType,
                x: posX,
                y: posY,
                width: entry.width ?? dims.width,
                height: entry.height ?? dims.height,
                title: entry.title,
                body: entry.body,
                color: entry.color ?? (nodeType === 'sticky' ? 'amber' : nodeType === 'diamond' ? 'purple' : 'blue'),
                parentFrameId: entry.parentFrameId ? entry.parentFrameId : undefined,
            });
            nodes.push(created);
            byId.set(created.id, created);
        }
    }
    const usedEdgeIds = new Set(edges.map(e => e.id));
    for (const entry of patch.upsertEdges ?? []) {
        if (!byId.has(entry.from) || !byId.has(entry.to))
            continue;
        const cleanId = entry.id?.trim();
        const existingIdx = cleanId ? edges.findIndex(e => e.id === cleanId) : -1;
        if (existingIdx !== -1) {
            const existing = edges[existingIdx];
            edges[existingIdx] = cleanEdge({
                ...existing,
                from: entry.from,
                to: entry.to,
                label: entry.label !== undefined ? entry.label : existing.label,
                style: entry.style ?? existing.style,
                curve: entry.curve ?? existing.curve,
            });
        }
        else {
            if (edges.length >= BOARD_MAX_EDGES)
                break;
            const id = cleanId && !usedEdgeIds.has(cleanId) ? (usedEdgeIds.add(cleanId), cleanId) : nextEdgeId(usedEdgeIds);
            edges.push(cleanEdge({
                id,
                from: entry.from,
                to: entry.to,
                label: entry.label,
                style: entry.style,
                curve: entry.curve,
            }));
        }
    }
    let result = normalizeBoardData({ version: 1, nodes, edges });
    const explicitLayout = patch.autoLayout;
    if (explicitLayout && explicitLayout !== 'none') {
        result = layoutBoard(result, explicitLayout);
    }
    else if (explicitLayout === undefined &&
        !hadNodesBefore &&
        newNodesAdded > 0 &&
        newNodesMissingCoords === newNodesAdded) {
        result = layoutBoard(result, 'lr');
    }
    return result;
}
function findNonOverlappingSlot(existing, width, height) {
    if (existing.length === 0)
        return { x: 40, y: 40 };
    const maxRight = Math.max(...existing.map(n => n.x + n.width));
    const minY = Math.min(...existing.map(n => n.y));
    const candidateRight = { x: snap10(maxRight + 60), y: snap10(minY), width, height };
    if (candidateRight.x <= 1120 && !existing.some(n => boxesOverlap(n, candidateRight))) {
        return { x: candidateRight.x, y: candidateRight.y };
    }
    const maxBottom = Math.max(...existing.map(n => n.y + n.height));
    let y = snap10(maxBottom + 40);
    let x = 40;
    for (let attempt = 0; attempt < 40; attempt++) {
        const box = { x, y, width, height };
        if (!existing.some(n => boxesOverlap(n, box)))
            return { x, y };
        x = snap10(x + width + 40);
        if (x > 960) {
            x = 40;
            y = snap10(y + height + 40);
        }
    }
    return { x: 40, y };
}
export function formatBoardNodeRef(nodeId) {
    return `node:${nodeId}`;
}
export function formatBoardEdgeRef(edgeId) {
    return `edge:${edgeId}`;
}
export function boardMatchesComment(target, comment) {
    if (comment.status !== 'open')
        return false;
    if (comment.anchor?.type === target.kind) {
        const ref = comment.anchor.ref?.trim() ?? '';
        const prefixed = target.kind === 'node' ? formatBoardNodeRef(target.id) : formatBoardEdgeRef(target.id);
        if (ref === target.id || ref === prefixed)
            return true;
    }
    const prefixTag = target.kind === 'node' ? `[节点 ${target.id}]` : `[连线 ${target.id}]`;
    return comment.quote.startsWith(prefixTag);
}
function parseMermaidToken(raw) {
    const token = raw.trim();
    if (!token)
        return null;
    const patterns = [
        { re: /^([A-Za-z0-9_.-]+)\s*\[\((.+)\)\]$/, type: 'card' },
        { re: /^([A-Za-z0-9_.-]+)\s*\(\[(.+)\]\)$/, type: 'card' },
        { re: /^([A-Za-z0-9_.-]+)\s*\(\((.+)\)\)$/, type: 'sticky' },
        { re: /^([A-Za-z0-9_.-]+)\s*\{(.+)\}$/, type: 'diamond' },
        { re: /^([A-Za-z0-9_.-]+)\s*\((.+)\)$/, type: 'sticky' },
        { re: /^([A-Za-z0-9_.-]+)\s*\[(.+)\]$/, type: 'card' },
    ];
    for (const { re, type } of patterns) {
        const m = token.match(re);
        if (m) {
            const title = m[2].trim().replace(/^["']|["']$/g, '').replace(/<br\s*\/?>/gi, ' ');
            return { id: m[1], title: title || m[1], type };
        }
    }
    const plain = token.match(/^([A-Za-z0-9_.-]+)$/);
    if (plain)
        return { id: plain[1], title: plain[1], type: 'card' };
    return null;
}
export function parseMermaidToBoard(code) {
    const lines = code
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean);
    if (!lines.length)
        return { version: 1, nodes: [], edges: [] };
    const header = lines[0];
    let direction = 'lr';
    let bodyLines = lines;
    const flowMatch = header.match(/^(?:flowchart|graph)\s+(LR|RL|TD|TB|BT)\b/i);
    if (flowMatch) {
        const dir = flowMatch[1].toUpperCase();
        direction = dir === 'LR' || dir === 'RL' ? 'lr' : 'tb';
        bodyLines = lines.slice(1);
    }
    else if (/^(?:flowchart|graph)\s*$/i.test(header)) {
        direction = 'tb';
        bodyLines = lines.slice(1);
    }
    else if (/^sequenceDiagram\b/i.test(header)) {
        const participants = new Map();
        const seqEdges = [];
        for (const rawLine of lines.slice(1)) {
            const line = rawLine.replace(/%%.*$/, '').trim();
            if (!line)
                continue;
            const pMatch = line.match(/^(?:participant|actor)\s+([A-Za-z0-9_.-]+)(?:\s+as\s+(.+))?$/i);
            if (pMatch) {
                participants.set(pMatch[1], (pMatch[2] ?? pMatch[1]).trim());
                continue;
            }
            const mMatch = line.match(/^([A-Za-z0-9_.]+(?:-[A-Za-z0-9_.]+)*)\s*(-->>|->>|-->|->|--x|-x)\s*([A-Za-z0-9_.]+(?:-[A-Za-z0-9_.]+)*)\s*:\s*(.*)$/);
            if (mMatch) {
                if (!participants.has(mMatch[1]))
                    participants.set(mMatch[1], mMatch[1]);
                if (!participants.has(mMatch[3]))
                    participants.set(mMatch[3], mMatch[3]);
                seqEdges.push(cleanEdge({
                    id: `e-${seqEdges.length + 1}`,
                    from: mMatch[1],
                    to: mMatch[3],
                    label: mMatch[4].trim() || undefined,
                    style: mMatch[2].startsWith('--') ? 'dashed' : 'solid',
                }));
            }
        }
        const seqNodes = [...participants.entries()].map(([id, title]) => {
            const dims = defaultNodeSize('card', title);
            return cleanNode({ id, type: 'card', x: 0, y: 0, width: dims.width, height: dims.height, title, color: 'blue' });
        });
        return layoutBoard({ version: 1, nodes: seqNodes, edges: seqEdges }, 'lr');
    }
    const nodeMap = new Map();
    const nodeOrder = [];
    const edges = [];
    const frameStack = [];
    const upsertNode = (tok, frameId) => {
        const existing = nodeMap.get(tok.id);
        if (!existing) {
            const dims = defaultNodeSize(tok.type, tok.title);
            const created = cleanNode({
                id: tok.id,
                type: tok.type,
                x: 0,
                y: 0,
                width: dims.width,
                height: dims.height,
                title: tok.title,
                color: tok.type === 'diamond' ? 'purple' : tok.type === 'sticky' ? 'amber' : 'blue',
                ...(frameId ? { parentFrameId: frameId } : {}),
            });
            nodeMap.set(tok.id, created);
            nodeOrder.push(tok.id);
        }
        else {
            const betterTitle = existing.title === existing.id && tok.title !== tok.id ? tok.title : existing.title;
            const betterType = existing.type === 'card' && tok.type !== 'card' ? tok.type : existing.type;
            const dims = defaultNodeSize(betterType, betterTitle, existing.body);
            nodeMap.set(tok.id, cleanNode({
                ...existing,
                type: betterType,
                title: betterTitle,
                width: dims.width,
                height: dims.height,
                ...(frameId && !existing.parentFrameId ? { parentFrameId: frameId } : {}),
            }));
        }
    };
    for (const rawLine of bodyLines) {
        const line = rawLine.replace(/%%.*$/, '').trim();
        if (!line || /^(style|classDef|class|click|linkStyle)\b/i.test(line))
            continue;
        const subMatch = line.match(/^subgraph\s+([A-Za-z0-9_.-]+)(?:\s*\[([^\]]+)\])?(?:\s+(.+))?$/i);
        if (subMatch) {
            const fid = subMatch[1];
            const ftitle = (subMatch[2] ?? subMatch[3] ?? fid).trim().replace(/^["']|["']$/g, '');
            if (!nodeMap.has(fid)) {
                const dims = defaultNodeSize('frame', ftitle);
                nodeMap.set(fid, cleanNode({
                    id: fid,
                    type: 'frame',
                    x: 0,
                    y: 0,
                    width: dims.width,
                    height: dims.height,
                    title: ftitle,
                    color: 'neutral',
                }));
                nodeOrder.push(fid);
            }
            frameStack.push(fid);
            continue;
        }
        if (/^end$/i.test(line)) {
            frameStack.pop();
            continue;
        }
        const activeFrame = frameStack.at(-1);
        const edgeRe = /^(.+?)\s*(?:--\s*([^->|]+?)\s*(-->|==>|-.->|---)|(-->|==>|-.->|---)(?:\|([^|]+)\|)?)\s*(.+)$/;
        const edgeMatch = line.match(edgeRe);
        if (edgeMatch) {
            const leftTok = parseMermaidToken(edgeMatch[1]);
            const rightTok = parseMermaidToken(edgeMatch[6]);
            if (leftTok && rightTok) {
                upsertNode(leftTok, activeFrame);
                upsertNode(rightTok, activeFrame);
                const op = edgeMatch[3] || edgeMatch[4] || '-->';
                const label = (edgeMatch[2] || edgeMatch[5] || '').trim() || undefined;
                edges.push(cleanEdge({
                    id: `e-${edges.length + 1}`,
                    from: leftTok.id,
                    to: rightTok.id,
                    label,
                    style: op.includes('.') ? 'dashed' : 'solid',
                }));
                continue;
            }
        }
        const solo = parseMermaidToken(line);
        if (solo)
            upsertNode(solo, activeFrame);
    }
    const nodes = nodeOrder.map(id => nodeMap.get(id));
    if (nodes.length === 0)
        return { version: 1, nodes: [], edges: [] };
    return layoutBoard({ version: 1, nodes, edges }, direction);
}
function sanitizeMermaidId(raw) {
    const clean = raw.replace(/[^A-Za-z0-9_.-]/g, '_');
    return /^[A-Za-z0-9_]/.test(clean) ? clean : `n_${clean}`;
}
function escapeMermaidText(raw) {
    return raw.replace(/[\r\n]+/g, ' ').replace(/"/g, "'").replace(/[\[\]{}()|]/g, ' ').trim() || '节点';
}
function formatMermaidNode(node) {
    const id = sanitizeMermaidId(node.id);
    const label = escapeMermaidText(node.title);
    if (node.type === 'diamond')
        return `${id}{"${label}"}`;
    if (node.type === 'sticky')
        return `${id}("${label}")`;
    return `${id}["${label}"]`;
}
export function boardToMermaid(board, direction = 'LR') {
    const normalized = normalizeBoardData(board);
    const lines = [`flowchart ${direction}`];
    const emitted = new Set();
    const frames = normalized.nodes.filter(n => n.type === 'frame');
    const frameIds = new Set(frames.map(f => f.id));
    for (const frame of frames) {
        const children = normalized.nodes.filter(n => n.parentFrameId === frame.id && n.type !== 'frame');
        if (children.length === 0)
            continue;
        lines.push(`  subgraph ${sanitizeMermaidId(frame.id)} ["${escapeMermaidText(frame.title)}"]`);
        for (const child of children) {
            lines.push(`    ${formatMermaidNode(child)}`);
            emitted.add(child.id);
        }
        lines.push('  end');
        emitted.add(frame.id);
    }
    for (const node of normalized.nodes) {
        if (emitted.has(node.id))
            continue;
        if (node.type === 'frame' && !frameIds.has(node.id))
            continue;
        lines.push(`  ${formatMermaidNode(node)}`);
        emitted.add(node.id);
    }
    for (const edge of normalized.edges) {
        const from = sanitizeMermaidId(edge.from);
        const to = sanitizeMermaidId(edge.to);
        const arrow = edge.style === 'dashed' ? '-.->' : '-->';
        const label = edge.label?.trim() ? `|${escapeMermaidText(edge.label)}|` : '';
        lines.push(`  ${from} ${arrow}${label} ${to}`);
    }
    return lines.join('\n');
}
function escapeXml(value) {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
const SVG_COLORS = {
    neutral: { fill: '#ffffff', stroke: '#94a3b8', title: '#1e293b', body: '#475569' },
    blue: { fill: '#eff6ff', stroke: '#3b82f6', title: '#1e3a8a', body: '#3b82f6' },
    green: { fill: '#f0fdf4', stroke: '#22c55e', title: '#14532d', body: '#15803d' },
    amber: { fill: '#fffbeb', stroke: '#f59e0b', title: '#78350f', body: '#b45309' },
    rose: { fill: '#fff1f2', stroke: '#f43f5e', title: '#881337', body: '#be123c' },
    purple: { fill: '#faf5ff', stroke: '#a855f7', title: '#581c87', body: '#7e22ce' },
};
export function boardEdgeEndpoints(a, b) {
    const ax = a.x + a.width / 2;
    const ay = a.y + a.height / 2;
    const bx = b.x + b.width / 2;
    const by = b.y + b.height / 2;
    const dx = bx - ax;
    const dy = by - ay;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    if (horizontal) {
        return {
            x1: dx >= 0 ? a.x + a.width : a.x,
            y1: ay,
            x2: dx >= 0 ? b.x : b.x + b.width,
            y2: by,
            horizontal: true,
        };
    }
    return {
        x1: ax,
        y1: dy >= 0 ? a.y + a.height : a.y,
        x2: bx,
        y2: dy >= 0 ? b.y : b.y + b.height,
        horizontal: false,
    };
}
export function boardEdgePath(a, b, curve = 'bezier') {
    const { x1, y1, x2, y2, horizontal } = boardEdgeEndpoints(a, b);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    if (curve === 'straight') {
        return { d: `M ${x1} ${y1} L ${x2} ${y2}`, mx, my };
    }
    if (curve === 'ortho') {
        const d = horizontal
            ? `M ${x1} ${y1} L ${mx} ${y1} L ${mx} ${y2} L ${x2} ${y2}`
            : `M ${x1} ${y1} L ${x1} ${my} L ${x2} ${my} L ${x2} ${y2}`;
        return { d, mx, my };
    }
    const cx1 = horizontal ? mx : x1;
    const cy1 = horizontal ? y1 : my;
    const cx2 = horizontal ? mx : x2;
    const cy2 = horizontal ? y2 : my;
    return { d: `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`, mx, my };
}
export function boardToSvg(board, options) {
    const normalized = normalizeBoardData(board);
    if (normalized.nodes.length === 0) {
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 120" width="320" height="120"></svg>';
    }
    const pad = 36;
    const minX = Math.min(...normalized.nodes.map(n => n.x)) - pad;
    const minY = Math.min(...normalized.nodes.map(n => n.y)) - pad;
    const maxX = Math.max(...normalized.nodes.map(n => n.x + n.width)) + pad;
    const maxY = Math.max(...normalized.nodes.map(n => n.y + n.height)) + pad;
    const width = Math.max(200, Math.round(maxX - minX));
    const height = Math.max(120, Math.round(maxY - minY));
    const nodeById = new Map(normalized.nodes.map(n => [n.id, n]));
    const frames = normalized.nodes.filter(n => n.type === 'frame');
    const items = normalized.nodes.filter(n => n.type !== 'frame');
    const frameSvgs = frames.map(node => {
        const pal = SVG_COLORS[node.color ?? 'neutral'];
        return `<g>
      <rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="12" fill="${pal.fill}" fill-opacity="0.55" stroke="${pal.stroke}" stroke-width="1.5" stroke-dasharray="6 4"/>
      <text x="${node.x + 14}" y="${node.y + 24}" font-size="13" font-weight="600" fill="${pal.title}">${escapeXml(node.title)}</text>
    </g>`;
    });
    const edgeSvgs = normalized.edges.map(edge => {
        const a = nodeById.get(edge.from);
        const b = nodeById.get(edge.to);
        if (!a || !b)
            return '';
        const { d, mx, my } = boardEdgePath(a, b, edge.curve ?? 'bezier');
        const dash = edge.style === 'dashed' ? ' stroke-dasharray="5 4"' : '';
        const labelW = edge.label ? Math.round(estimateTextWidth(edge.label) + 14) : 0;
        const labelSvg = edge.label
            ? `<g><rect x="${mx - labelW / 2}" y="${my - 10}" width="${labelW}" height="20" rx="5" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/><text x="${mx}" y="${my + 4}" text-anchor="middle" font-size="11" fill="#334155">${escapeXml(edge.label)}</text></g>`
            : '';
        return `<path d="${d}" fill="none" stroke="#64748b" stroke-width="1.75"${dash} marker-end="url(#sessivra-board-arrow)"/>${labelSvg}`;
    });
    const itemSvgs = items.map(node => {
        const pal = SVG_COLORS[node.color ?? 'neutral'];
        const cx = node.x + node.width / 2;
        const cy = node.y + node.height / 2;
        if (node.type === 'diamond') {
            const pts = `${cx},${node.y} ${node.x + node.width},${cy} ${cx},${node.y + node.height} ${node.x},${cy}`;
            return `<g>
        <polygon points="${pts}" fill="${pal.fill}" stroke="${pal.stroke}" stroke-width="1.6"/>
        <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="12.5" font-weight="600" fill="${pal.title}">${escapeXml(node.title)}</text>
      </g>`;
        }
        if (node.type === 'text') {
            return `<g>
        <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="13" font-weight="600" fill="${pal.title}">${escapeXml(node.title)}</text>
      </g>`;
        }
        const rx = node.type === 'sticky' ? 4 : 10;
        const hasBody = Boolean(node.body?.trim());
        const titleY = hasBody ? node.y + 24 : cy + 4;
        const bodySvg = hasBody
            ? `<text x="${node.x + 12}" y="${node.y + 46}" font-size="11.5" fill="${pal.body}">${escapeXml(node.body.slice(0, 64))}</text>`
            : '';
        return `<g>
      <rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="${rx}" fill="${pal.fill}" stroke="${pal.stroke}" stroke-width="1.5"/>
      <text x="${hasBody ? node.x + 12 : cx}" y="${titleY}" ${hasBody ? '' : 'text-anchor="middle" '}font-size="13" font-weight="600" fill="${pal.title}">${escapeXml(node.title)}</text>
      ${bodySvg}
    </g>`;
    });
    const titleEl = options?.title ? `<title>${escapeXml(options.title)}</title>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;background:#ffffff">
  ${titleEl}
  <defs>
    <marker id="sessivra-board-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b"/>
    </marker>
  </defs>
  ${frameSvgs.join('\n  ')}
  ${edgeSvgs.join('\n  ')}
  ${itemSvgs.join('\n  ')}
</svg>`;
}
export function boardToMarkdownSummary(board) {
    const normalized = normalizeBoardData(board);
    const lines = [
        `白板节点（${normalized.nodes.length} 个），连线（${normalized.edges.length} 条）：`,
        ...normalized.nodes.map(n => `- [${n.id}] (${n.type}) ${n.title}${n.body ? ` — ${n.body.replace(/\s+/g, ' ').slice(0, 80)}` : ''}`),
        '',
        '```mermaid',
        boardToMermaid(normalized, 'LR'),
        '```',
    ];
    return lines.join('\n');
}
