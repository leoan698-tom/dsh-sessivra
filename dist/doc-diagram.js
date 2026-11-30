function escapeXml(value) {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
function estimateTextWidth(text) {
    let width = 0;
    for (const ch of text) {
        width += ch.charCodeAt(0) > 255 ? 13 : 7.5;
    }
    return width;
}
function parseNodeToken(raw) {
    const token = raw.trim();
    if (!token)
        return null;
    const patterns = [
        { re: /^([A-Za-z0-9_.-]+)\s*\[\((.+)\)\]$/, shape: 'cylinder' },
        { re: /^([A-Za-z0-9_.-]+)\s*\(\[(.+)\]\)$/, shape: 'stadium' },
        { re: /^([A-Za-z0-9_.-]+)\s*\(\((.+)\)\)$/, shape: 'circle' },
        { re: /^([A-Za-z0-9_.-]+)\s*\{(.+)\}$/, shape: 'diamond' },
        { re: /^([A-Za-z0-9_.-]+)\s*\((.+)\)$/, shape: 'round' },
        { re: /^([A-Za-z0-9_.-]+)\s*\[(.+)\]$/, shape: 'rect' },
    ];
    for (const { re, shape } of patterns) {
        const m = token.match(re);
        if (m) {
            const label = m[2].trim().replace(/^["']|["']$/g, '').replace(/<br\s*\/?>/gi, ' ');
            return { id: m[1], label: label || m[1], shape };
        }
    }
    const plain = token.match(/^([A-Za-z0-9_.-]+)$/);
    if (plain)
        return { id: plain[1], label: plain[1], shape: 'rect' };
    return null;
}
function renderFlowchart(lines, direction) {
    const nodes = new Map();
    const order = [];
    const edges = [];
    const upsert = (node) => {
        const existing = nodes.get(node.id);
        if (!existing) {
            nodes.set(node.id, node);
            order.push(node.id);
        }
        else if (existing.label === existing.id && node.label !== node.id) {
            nodes.set(node.id, node);
        }
    };
    for (const rawLine of lines) {
        const line = rawLine.replace(/%%.*$/, '').trim();
        if (!line || /^(subgraph|end|style|classDef|class|click|linkStyle)\b/i.test(line))
            continue;
        // Match edge forms: A -->|label| B, A -- label --> B, A -.-> B, A ==> B, A --- B
        const edgeRe = /^(.+?)\s*(?:--\s*([^->|]+?)\s*(-->|==>|-.->|---)|(-->|==>|-.->|---)(?:\|([^|]+)\|)?)\s*(.+)$/;
        const edgeMatch = line.match(edgeRe);
        if (edgeMatch) {
            const leftNode = parseNodeToken(edgeMatch[1]);
            const rightNode = parseNodeToken(edgeMatch[6]);
            if (leftNode && rightNode) {
                upsert(leftNode);
                upsert(rightNode);
                const op = edgeMatch[3] || edgeMatch[4] || '-->';
                const label = (edgeMatch[2] || edgeMatch[5] || '').trim() || undefined;
                edges.push({ from: leftNode.id, to: rightNode.id, label, dashed: op.includes('.') });
                continue;
            }
        }
        const solo = parseNodeToken(line);
        if (solo)
            upsert(solo);
    }
    if (order.length === 0)
        return null;
    // Assign layers via BFS topological depth
    const inDegree = new Map(order.map(id => [id, 0]));
    const adj = new Map(order.map(id => [id, []]));
    for (const edge of edges) {
        if (edge.from !== edge.to) {
            adj.get(edge.from)?.push(edge.to);
            inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
        }
    }
    const layer = new Map();
    const queue = order.filter(id => (inDegree.get(id) ?? 0) === 0);
    if (!queue.length)
        queue.push(order[0]);
    for (const id of queue)
        layer.set(id, 0);
    const visited = new Set();
    while (queue.length) {
        const cur = queue.shift();
        if (visited.has(cur))
            continue;
        visited.add(cur);
        const curLayer = layer.get(cur) ?? 0;
        for (const next of adj.get(cur) ?? []) {
            const candidate = curLayer + 1;
            if ((layer.get(next) ?? -1) < candidate)
                layer.set(next, candidate);
            if (!visited.has(next))
                queue.push(next);
        }
    }
    for (const id of order) {
        if (!layer.has(id))
            layer.set(id, 0);
    }
    const maxLayer = Math.max(...layer.values());
    const columns = new Map();
    for (const id of order) {
        const rawL = layer.get(id) ?? 0;
        const effectiveL = direction === 'RL' || direction === 'BT' ? maxLayer - rawL : rawL;
        const bucket = columns.get(effectiveL) ?? [];
        bucket.push(id);
        columns.set(effectiveL, bucket);
    }
    const horizontal = direction === 'LR' || direction === 'RL';
    const nodeDims = new Map();
    for (const id of order) {
        const node = nodes.get(id);
        const w = Math.max(88, Math.min(220, Math.round(estimateTextWidth(node.label) + 28)));
        const h = node.shape === 'diamond' ? 54 : 40;
        nodeDims.set(id, { w, h });
    }
    const padX = 24;
    const padY = 24;
    const gapMain = horizontal ? 64 : 52;
    const gapCross = horizontal ? 28 : 36;
    const pos = new Map();
    const layerKeys = [...columns.keys()].sort((a, b) => a - b);
    if (horizontal) {
        let cursorX = padX;
        let maxHeight = 0;
        const layerSizes = layerKeys.map(k => {
            const ids = columns.get(k);
            const colW = Math.max(...ids.map(id => nodeDims.get(id).w));
            const colH = ids.reduce((sum, id) => sum + nodeDims.get(id).h, 0) + Math.max(0, ids.length - 1) * gapCross;
            maxHeight = Math.max(maxHeight, colH);
            return { k, ids, colW, colH };
        });
        for (const { ids, colW, colH } of layerSizes) {
            let cursorY = padY + Math.round((maxHeight - colH) / 2);
            for (const id of ids) {
                const dim = nodeDims.get(id);
                pos.set(id, { x: cursorX + Math.round((colW - dim.w) / 2), y: cursorY, w: dim.w, h: dim.h });
                cursorY += dim.h + gapCross;
            }
            cursorX += colW + gapMain;
        }
        const width = cursorX - gapMain + padX;
        const height = maxHeight + padY * 2;
        return { kind: 'flowchart', nodeCount: order.length, svg: buildFlowSvg(order, nodes, edges, pos, width, height, true) };
    }
    // Vertical (TD / TB / BT)
    let cursorY = padY;
    let maxWidth = 0;
    const rowSizes = layerKeys.map(k => {
        const ids = columns.get(k);
        const rowH = Math.max(...ids.map(id => nodeDims.get(id).h));
        const rowW = ids.reduce((sum, id) => sum + nodeDims.get(id).w, 0) + Math.max(0, ids.length - 1) * gapCross;
        maxWidth = Math.max(maxWidth, rowW);
        return { k, ids, rowW, rowH };
    });
    for (const { ids, rowW, rowH } of rowSizes) {
        let cursorX = padX + Math.round((maxWidth - rowW) / 2);
        for (const id of ids) {
            const dim = nodeDims.get(id);
            pos.set(id, { x: cursorX, y: cursorY + Math.round((rowH - dim.h) / 2), w: dim.w, h: dim.h });
            cursorX += dim.w + gapCross;
        }
        cursorY += rowH + gapMain;
    }
    const width = maxWidth + padX * 2;
    const height = cursorY - gapMain + padY;
    return { kind: 'flowchart', nodeCount: order.length, svg: buildFlowSvg(order, nodes, edges, pos, width, height, false) };
}
function buildFlowSvg(order, nodes, edges, pos, width, height, horizontal) {
    const edgeParts = edges.map(edge => {
        const a = pos.get(edge.from);
        const b = pos.get(edge.to);
        if (!a || !b)
            return '';
        const x1 = horizontal ? (a.x <= b.x ? a.x + a.w : a.x) : a.x + a.w / 2;
        const y1 = horizontal ? a.y + a.h / 2 : a.y <= b.y ? a.y + a.h : a.y;
        const x2 = horizontal ? (a.x <= b.x ? b.x : b.x + b.w) : b.x + b.w / 2;
        const y2 = horizontal ? b.y + b.h / 2 : a.y <= b.y ? b.y : b.y + b.h;
        const cx1 = horizontal ? (x1 + x2) / 2 : x1;
        const cy1 = horizontal ? y1 : (y1 + y2) / 2;
        const cx2 = horizontal ? (x1 + x2) / 2 : x2;
        const cy2 = horizontal ? y2 : (y1 + y2) / 2;
        const dash = edge.dashed ? ' stroke-dasharray="5 4"' : '';
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const labelSvg = edge.label
            ? `<g><rect x="${mx - Math.round(estimateTextWidth(edge.label) / 2 + 6)}" y="${my - 10}" width="${Math.round(estimateTextWidth(edge.label) + 12)}" height="18" rx="4" fill="var(--dsw-alias-bg-layer-1,#fff)" stroke="var(--dsw-alias-border-l2,#e5e7eb)" stroke-width="1"/><text x="${mx}" y="${my + 3}" text-anchor="middle" font-size="11" fill="var(--dsw-alias-label-secondary,#4b5563)">${escapeXml(edge.label)}</text></g>`
            : '';
        return `<path d="M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}" fill="none" stroke="var(--dsw-alias-label-secondary,#64748b)" stroke-width="1.5"${dash} marker-end="url(#sessivra-arrow)"/>${labelSvg}`;
    });
    const nodeParts = order.map(id => {
        const node = nodes.get(id);
        const box = pos.get(id);
        const cx = box.x + box.w / 2;
        const cy = box.y + box.h / 2;
        let shapeSvg;
        if (node.shape === 'diamond') {
            const pts = `${cx},${box.y} ${box.x + box.w},${cy} ${cx},${box.y + box.h} ${box.x},${cy}`;
            shapeSvg = `<polygon points="${pts}" fill="var(--dsw-alias-bg-layer-1,#fff)" stroke="var(--dsw-focus-ring-color,#3b82f6)" stroke-width="1.4"/>`;
        }
        else if (node.shape === 'stadium' || node.shape === 'circle') {
            shapeSvg = `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="${Math.round(box.h / 2)}" fill="var(--dsw-alias-bg-layer-1,#fff)" stroke="var(--dsw-focus-ring-color,#3b82f6)" stroke-width="1.4"/>`;
        }
        else if (node.shape === 'round') {
            shapeSvg = `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="10" fill="var(--dsw-alias-bg-layer-1,#fff)" stroke="var(--dsw-alias-border-l2,#94a3b8)" stroke-width="1.4"/>`;
        }
        else {
            shapeSvg = `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="6" fill="var(--dsw-alias-bg-layer-1,#fff)" stroke="var(--dsw-alias-border-l2,#94a3b8)" stroke-width="1.4"/>`;
        }
        return `<g>${shapeSvg}<text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="12.5" font-weight="500" fill="var(--dsw-alias-label-primary,#1f2328)">${escapeXml(node.label)}</text></g>`;
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="max-width:100%;height:auto;display:block;margin:0 auto">
  <defs>
    <marker id="sessivra-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--dsw-alias-label-secondary,#64748b)"/>
    </marker>
  </defs>
  ${edgeParts.join('\n  ')}
  ${nodeParts.join('\n  ')}
</svg>`;
}
function renderSequence(lines) {
    const participants = [];
    const pSet = new Set();
    const messages = [];
    const ensure = (id, label) => {
        if (!pSet.has(id)) {
            pSet.add(id);
            participants.push({ id, label: label || id });
        }
    };
    for (const rawLine of lines) {
        const line = rawLine.replace(/%%.*$/, '').trim();
        if (!line)
            continue;
        const pMatch = line.match(/^(?:participant|actor)\s+([A-Za-z0-9_.-]+)(?:\s+as\s+(.+))?$/i);
        if (pMatch) {
            ensure(pMatch[1], pMatch[2]?.trim());
            continue;
        }
        const mMatch = line.match(/^([A-Za-z0-9_.]+(?:-[A-Za-z0-9_.]+)*)\s*(-->>|->>|-->|->|--x|-x)\s*([A-Za-z0-9_.]+(?:-[A-Za-z0-9_.]+)*)\s*:\s*(.*)$/);
        if (mMatch) {
            ensure(mMatch[1]);
            ensure(mMatch[3]);
            messages.push({
                from: mMatch[1],
                to: mMatch[3],
                label: mMatch[4].trim(),
                dashed: mMatch[2].startsWith('--'),
            });
        }
    }
    if (!participants.length)
        return null;
    const colGap = 156;
    const padX = 28;
    const topY = 20;
    const boxW = 112;
    const boxH = 34;
    const rowGap = 44;
    const width = padX * 2 + Math.max(0, participants.length - 1) * colGap + boxW;
    const height = topY + boxH + 24 + Math.max(1, messages.length) * rowGap + 24;
    const xOf = new Map(participants.map((p, idx) => [p.id, padX + idx * colGap + boxW / 2]));
    const lifelines = participants.map(p => {
        const cx = xOf.get(p.id);
        return `<g>
      <line x1="${cx}" y1="${topY + boxH}" x2="${cx}" y2="${height - 16}" stroke="var(--dsw-alias-border-l2,#cbd5e1)" stroke-dasharray="4 4"/>
      <rect x="${cx - boxW / 2}" y="${topY}" width="${boxW}" height="${boxH}" rx="6" fill="var(--dsw-alias-bg-layer-1,#fff)" stroke="var(--dsw-alias-border-l2,#94a3b8)" stroke-width="1.4"/>
      <text x="${cx}" y="${topY + 21}" text-anchor="middle" font-size="12" font-weight="600" fill="var(--dsw-alias-label-primary,#1f2328)">${escapeXml(p.label)}</text>
    </g>`;
    });
    const msgSvgs = messages.map((msg, idx) => {
        const y = topY + boxH + 34 + idx * rowGap;
        const x1 = xOf.get(msg.from);
        const x2 = xOf.get(msg.to);
        const dash = msg.dashed ? ' stroke-dasharray="5 4"' : '';
        const mid = (x1 + x2) / 2;
        return `<g>
      <line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="var(--dsw-alias-label-secondary,#64748b)" stroke-width="1.5"${dash} marker-end="url(#sessivra-seq-arrow)"/>
      <text x="${mid}" y="${y - 7}" text-anchor="middle" font-size="11.5" fill="var(--dsw-alias-label-primary,#1f2328)">${escapeXml(msg.label)}</text>
    </g>`;
    });
    return {
        kind: 'sequence',
        nodeCount: participants.length,
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="max-width:100%;height:auto;display:block;margin:0 auto">
  <defs>
    <marker id="sessivra-seq-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--dsw-alias-label-secondary,#64748b)"/>
    </marker>
  </defs>
  ${lifelines.join('\n  ')}
  ${msgSvgs.join('\n  ')}
</svg>`,
    };
}
export function renderMermaidSvg(code) {
    const lines = code
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean);
    if (!lines.length)
        return null;
    const header = lines[0];
    const flowMatch = header.match(/^(?:flowchart|graph)\s+(LR|RL|TD|TB|BT)\b/i);
    if (flowMatch) {
        return renderFlowchart(lines.slice(1), flowMatch[1].toUpperCase());
    }
    if (/^(?:flowchart|graph)\s*$/i.test(header)) {
        return renderFlowchart(lines.slice(1), 'TD');
    }
    if (/^sequenceDiagram\b/i.test(header)) {
        return renderSequence(lines.slice(1));
    }
    return null;
}
