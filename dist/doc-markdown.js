import { renderMermaidSvg } from './doc-diagram.js';
export function isSafeImageSrc(src) {
    const trimmed = src.trim();
    return (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed) ||
        /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed));
}
export function computeLineDiff(before, after) {
    const a = before.replace(/\r\n/g, '\n').split('\n');
    const b = after.replace(/\r\n/g, '\n').split('\n');
    const m = a.length;
    const n = b.length;
    // Guard very large docs with a simple prefix/suffix fallback
    if (m * n > 250_000) {
        return [
            ...a.map(text => ({ kind: 'removed', text })),
            ...b.map(text => ({ kind: 'added', text })),
        ];
    }
    const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
        for (let j = n - 1; j >= 0; j--) {
            dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }
    const out = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
        if (a[i] === b[j]) {
            out.push({ kind: 'same', text: a[i] });
            i++;
            j++;
        }
        else if (dp[i + 1][j] >= dp[i][j + 1]) {
            out.push({ kind: 'removed', text: a[i++] });
        }
        else {
            out.push({ kind: 'added', text: b[j++] });
        }
    }
    while (i < m)
        out.push({ kind: 'removed', text: a[i++] });
    while (j < n)
        out.push({ kind: 'added', text: b[j++] });
    return out;
}
function splitTableRow(line) {
    const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    const cells = [];
    let current = '';
    let escaped = false;
    for (let i = 0; i < trimmed.length; i++) {
        const ch = trimmed[i];
        if (escaped) {
            current += ch;
            escaped = false;
            continue;
        }
        if (ch === '\\') {
            escaped = true;
            continue;
        }
        if (ch === '|') {
            cells.push(current.trim());
            current = '';
        }
        else {
            current += ch;
        }
    }
    cells.push(current.trim());
    return cells;
}
function isTableSeparator(line) {
    const trimmed = line.trim();
    if (!trimmed.includes('|') && !trimmed.includes('-'))
        return false;
    const cells = splitTableRow(trimmed);
    return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell.replace(/\s+/g, '')));
}
function escapeTableCell(cell) {
    return cell.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
}
export function parseMarkdownBlocks(markdown) {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) {
            i += 1;
            continue;
        }
        // Fenced code block
        const fence = line.match(/^```([\w.+-]*)\s*$/);
        if (fence) {
            const language = fence[1] ?? '';
            const codeLines = [];
            i += 1;
            while (i < lines.length && !/^```\s*$/.test(lines[i])) {
                codeLines.push(lines[i]);
                i += 1;
            }
            if (i < lines.length)
                i += 1;
            blocks.push({ type: 'code', language, code: codeLines.join('\n') });
            continue;
        }
        // Heading
        const heading = line.match(/^(#{1,4})\s+(.+)$/);
        if (heading) {
            blocks.push({
                type: 'heading',
                level: heading[1].length,
                text: heading[2].trim(),
            });
            i += 1;
            continue;
        }
        // Standalone image block: ![alt](src)
        const imageMatch = line.trim().match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
        if (imageMatch && isSafeImageSrc(imageMatch[2])) {
            blocks.push({ type: 'image', alt: imageMatch[1], src: imageMatch[2] });
            i += 1;
            continue;
        }
        // Horizontal rule
        if (/^\s*(?:[-*_]\s*){3,}$/.test(line)) {
            blocks.push({ type: 'hr' });
            i += 1;
            continue;
        }
        // GFM Table
        if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
            const headers = splitTableRow(line);
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
                const rawRow = splitTableRow(lines[i]);
                const normalized = headers.map((_, col) => rawRow[col] ?? '');
                rows.push(normalized);
                i += 1;
            }
            blocks.push({ type: 'table', headers, rows });
            continue;
        }
        // Blockquote
        if (/^\s*>\s?/.test(line)) {
            const quoteLines = [];
            while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
                quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
                i += 1;
            }
            blocks.push({ type: 'blockquote', text: quoteLines.join('\n') });
            continue;
        }
        // List (unordered / checklist / ordered)
        const unorderedMatch = line.match(/^\s*[-*+]\s+(?:\[([ xX])\]\s+)?(.*)$/);
        const orderedMatch = line.match(/^\s*\d+\.\s+(.*)$/);
        if (unorderedMatch || orderedMatch) {
            const ordered = Boolean(orderedMatch && !unorderedMatch);
            const items = [];
            while (i < lines.length) {
                const cur = lines[i];
                if (!ordered) {
                    const m = cur.match(/^\s*[-*+]\s+(?:\[([ xX])\]\s+)?(.*)$/);
                    if (!m)
                        break;
                    items.push(m[1] !== undefined ? { text: m[2], checked: m[1].toLowerCase() === 'x' } : { text: m[2] });
                }
                else {
                    const m = cur.match(/^\s*\d+\.\s+(.*)$/);
                    if (!m)
                        break;
                    items.push({ text: m[1] });
                }
                i += 1;
            }
            blocks.push({ type: 'list', ordered, items });
            continue;
        }
        // Paragraph
        const paraLines = [line];
        i += 1;
        while (i < lines.length &&
            lines[i].trim() &&
            !/^```/.test(lines[i]) &&
            !/^#{1,4}\s+/.test(lines[i]) &&
            !/^!\[[^\]]*\]\([^)\s]+\)\s*$/.test(lines[i].trim()) &&
            !/^\s*(?:[-*_]\s*){3,}$/.test(lines[i]) &&
            !/^\s*>\s?/.test(lines[i]) &&
            !/^\s*[-*+]\s+/.test(lines[i]) &&
            !/^\s*\d+\.\s+/.test(lines[i]) &&
            !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))) {
            paraLines.push(lines[i]);
            i += 1;
        }
        blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
    }
    return blocks;
}
export function extractDocOutline(markdown) {
    const blocks = parseMarkdownBlocks(markdown);
    const items = [];
    for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i];
        if (block.type === 'heading') {
            items.push({ blockIndex: i, level: block.level, text: block.text });
        }
    }
    return items;
}
export function serializeMarkdownBlocks(blocks) {
    const parts = [];
    for (const block of blocks) {
        switch (block.type) {
            case 'heading':
                parts.push(`${'#'.repeat(block.level)} ${block.text}`);
                break;
            case 'paragraph':
                parts.push(block.text);
                break;
            case 'hr':
                parts.push('---');
                break;
            case 'blockquote':
                parts.push(block.text
                    .split('\n')
                    .map(line => `> ${line}`)
                    .join('\n'));
                break;
            case 'code':
                parts.push(`\`\`\`${block.language}\n${block.code}\n\`\`\``);
                break;
            case 'image':
                parts.push(`![${block.alt}](${block.src})`);
                break;
            case 'list':
                parts.push(block.items
                    .map((item, idx) => {
                    if (block.ordered)
                        return `${idx + 1}. ${item.text}`;
                    if (item.checked !== undefined)
                        return `- [${item.checked ? 'x' : ' '}] ${item.text}`;
                    return `- ${item.text}`;
                })
                    .join('\n'));
                break;
            case 'table': {
                const headers = block.headers.map(escapeTableCell);
                const sep = headers.map(() => '---');
                const body = block.rows.map(row => headers.map((_, col) => escapeTableCell(row[col] ?? '')));
                parts.push([
                    `| ${headers.join(' | ')} |`,
                    `| ${sep.join(' | ')} |`,
                    ...body.map(r => `| ${r.join(' | ')} |`),
                ].join('\n'));
                break;
            }
        }
    }
    return parts.join('\n\n');
}
export function splitHighlightSegments(text, comments) {
    if (!text)
        return [];
    const openComments = comments.filter(c => c.status === 'open' && c.quote.trim().length > 0);
    if (!openComments.length)
        return [{ text }];
    const ranges = [];
    for (const comment of openComments) {
        const q = comment.quote;
        let idx = text.indexOf(q);
        if (idx === -1 && q.trim() !== q)
            idx = text.indexOf(q.trim());
        if (idx !== -1) {
            const len = text.indexOf(q) !== -1 ? q.length : q.trim().length;
            ranges.push({ start: idx, end: idx + len, commentId: comment.id });
        }
    }
    if (!ranges.length)
        return [{ text }];
    ranges.sort((a, b) => a.start - b.start || b.end - a.end);
    const segments = [];
    let cursor = 0;
    for (const range of ranges) {
        if (range.end <= cursor)
            continue;
        const start = Math.max(cursor, range.start);
        if (start > cursor)
            segments.push({ text: text.slice(cursor, start) });
        segments.push({ text: text.slice(start, range.end), commentId: range.commentId });
        cursor = range.end;
    }
    if (cursor < text.length)
        segments.push({ text: text.slice(cursor) });
    return segments;
}
function escapeHtml(raw) {
    return raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
function inlineHtml(raw) {
    let out = escapeHtml(raw);
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
    return out;
}
export function renderDocHtmlExport(title, content) {
    const blocks = parseMarkdownBlocks(content);
    const body = blocks
        .map(block => {
        switch (block.type) {
            case 'heading':
                return `<h${block.level}>${inlineHtml(block.text)}</h${block.level}>`;
            case 'paragraph':
                return `<p>${inlineHtml(block.text).replace(/\n/g, '<br/>')}</p>`;
            case 'hr':
                return '<hr/>';
            case 'blockquote':
                return `<blockquote>${inlineHtml(block.text).replace(/\n/g, '<br/>')}</blockquote>`;
            case 'code': {
                if (block.language.toLowerCase() === 'mermaid') {
                    const diagram = renderMermaidSvg(block.code);
                    if (diagram)
                        return `<div style="margin:16px 0;padding:12px;border:1px solid #d0d7de;border-radius:8px;background:#fafbfc">${diagram.svg}</div>`;
                }
                return `<pre><code>${escapeHtml(block.code)}</code></pre>`;
            }
            case 'image':
                return isSafeImageSrc(block.src)
                    ? `<figure style="margin:16px 0;text-align:center"><img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt)}" style="max-width:100%;border-radius:8px;border:1px solid #e5e7eb"/>${block.alt ? `<figcaption style="font-size:12px;color:#57606a;margin-top:6px">${escapeHtml(block.alt)}</figcaption>` : ''}</figure>`
                    : '';
            case 'list': {
                const tag = block.ordered ? 'ol' : 'ul';
                const items = block.items
                    .map(item => {
                    const box = item.checked === undefined ? '' : `<input type="checkbox" disabled ${item.checked ? 'checked' : ''}/> `;
                    return `<li>${box}${inlineHtml(item.text)}</li>`;
                })
                    .join('');
                return `<${tag}>${items}</${tag}>`;
            }
            case 'table': {
                const head = block.headers.map(h => `<th>${inlineHtml(h)}</th>`).join('');
                const rows = block.rows
                    .map(r => `<tr>${r.map(c => `<td>${inlineHtml(c)}</td>`).join('')}</tr>`)
                    .join('');
                return `<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
            }
        }
    })
        .join('\n');
    return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; color: #1f2328; max-width: 820px; margin: 40px auto; padding: 0 24px; line-height: 1.7; }
  h1, h2, h3, h4 { margin-top: 1.5em; margin-bottom: 0.5em; font-weight: 600; }
  h1 { font-size: 1.8em; border-bottom: 1px solid #e5e7eb; padding-bottom: 0.3em; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px; }
  th, td { border: 1px solid #d0d7de; padding: 8px 12px; text-align: left; vertical-align: top; }
  th { background: #f6f8fa; font-weight: 600; }
  code { background: #f3f4f6; padding: 2px 5px; border-radius: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9em; }
  pre { background: #f6f8fa; padding: 14px; border-radius: 8px; overflow-x: auto; }
  pre code { background: none; padding: 0; }
  blockquote { margin: 12px 0; padding: 4px 16px; border-left: 3px solid #d0d7de; color: #57606a; }
  @media print { body { margin: 0; max-width: none; } }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
${body}
</body>
</html>`;
}
export function buildAiFeedbackPrompt(input) {
    const label = input.kind === 'sheet' ? '表格' : input.kind === 'board' ? '白板' : '文档';
    const lines = [`[协作${label}反馈 · docId: ${input.docId}]`, `${label}：《${input.title}》`];
    if (input.tabId)
        lines.push(`页签 ID：${input.tabId}`);
    if (input.anchorRef)
        lines.push(`定位坐标：${input.anchorRef}`);
    if (input.quote)
        lines.push(`选中内容：“${input.quote}”`);
    if (input.commentId)
        lines.push(`批注 ID：${input.commentId}`);
    lines.push(`我的意见：${input.userMessage.trim()}`);
    if (input.kind === 'sheet') {
        lines.push(input.commentId
            ? '请根据我的意见使用 doc_sheet_patch 修改表格（如有需要），并用 doc_reply_comment 在该批注下回复确认。'
            : '请结合该协作表格回答或直接使用 doc_sheet_patch 更新单元格/公式/行列。');
    }
    else if (input.kind === 'board') {
        lines.push(input.commentId
            ? '请根据我的意见使用 doc_board_patch 修改白板节点或连线（如有需要），并用 doc_reply_comment 在该批注下回复确认。'
            : '请结合该协作白板回答或直接使用 doc_board_patch 新增/调整节点、连线或自动布局。');
    }
    else {
        lines.push(input.commentId
            ? '请根据我的意见使用 doc_update 修改文档（如有需要），并用 doc_reply_comment 在该批注下回复确认。'
            : '请结合该协作文档回答或直接用 doc_update 更新文档。');
    }
    return lines.join('\n');
}
