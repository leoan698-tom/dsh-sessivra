import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React, { useEffect, useMemo, useState } from 'react';
import { isSafeImageSrc, parseMarkdownBlocks, serializeMarkdownBlocks, splitHighlightSegments, } from './doc-markdown.js';
import { renderMermaidSvg } from './doc-diagram.js';
import { canStealDomFocus, dismissAllDocTooltips, DocIcons, DocTooltip } from './doc-icons.js';
export const QUICK_REWRITE_PRESETS = [
    { id: 'shorter', label: '更精简', instruction: '请精简这段内容，去掉冗余表述并保留核心要点，直接用 doc_update 替换原段落。' },
    { id: 'grammar', label: '修正拼写与语法', instruction: '请修正这段内容中的错别字、语法与标点问题，保持原意不变，直接用 doc_update 替换原段落。' },
    { id: 'expand', label: '扩写润色', instruction: '请补充必要细节并润色这段表达，使其更清晰专业，直接用 doc_update 更新文档。' },
    { id: 'bullets', label: '转为要点清单', instruction: '请将这段内容改写为结构清晰的 Markdown 要点列表，直接用 doc_update 更新文档。' },
    { id: 'table', label: '转为表格', instruction: '请将这段内容整理为清晰的 Markdown 表格，直接用 doc_update 更新文档。' },
];
function blockPlainText(block) {
    switch (block.type) {
        case 'heading':
        case 'paragraph':
        case 'blockquote':
            return block.text;
        case 'code':
            return block.code;
        case 'list':
            return block.items.map(item => item.text).join('\n');
        case 'table':
            return [block.headers.join(' | '), ...block.rows.map(r => r.join(' | '))].join('\n');
        case 'image':
            return block.alt || block.src;
        case 'hr':
            return '';
    }
}
function renderInlineMarkdown(text, comments, selectedCommentId, onSelectComment) {
    const renderStyledRun = (run, keyPrefix) => {
        const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
        const parts = run.split(tokenRegex);
        return parts.map((part, idx) => {
            const key = `${keyPrefix}-${idx}`;
            if (!part)
                return null;
            if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
                return (_jsx("code", { className: "sessivra-doc-inline-code", children: part.slice(1, -1) }, key));
            }
            if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
                return _jsx("strong", { children: part.slice(2, -2) }, key);
            }
            if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
                return _jsx("em", { children: part.slice(1, -1) }, key);
            }
            if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
                return _jsx("del", { children: part.slice(2, -2) }, key);
            }
            const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
            if (link) {
                return (_jsx("a", { href: link[2], target: "_blank", rel: "noreferrer", children: link[1] }, key));
            }
            return _jsx(React.Fragment, { children: part }, key);
        });
    };
    const segments = splitHighlightSegments(text, comments);
    return segments.map((segment, index) => {
        if (!segment.commentId) {
            return _jsx(React.Fragment, { children: renderStyledRun(segment.text, `r-${index}`) }, `seg-${index}`);
        }
        const commentId = segment.commentId;
        return (_jsx("mark", { className: "sessivra-doc-mark", "data-doc-comment-id": commentId, "data-selected": selectedCommentId === commentId, onClick: event => {
                event.stopPropagation();
                onSelectComment(commentId);
            }, children: renderStyledRun(segment.text, `m-${index}`) }, `seg-${index}`));
    });
}
export function RichDocEditor({ content, mode, comments, suggestions = [], selectedCommentId, onSelectComment, onChangeContent, onProposeEdit, onDecideSuggestion, onQuickRewrite, onCustomAskBlock, onConvertMermaidToBoardTab, onConvertTableToSheetTab, }) {
    const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);
    const [editingIndex, setEditingIndex] = useState(null);
    const [editingCell, setEditingCell] = useState(null);
    const [draft, setDraft] = useState('');
    const [draftAlt, setDraftAlt] = useState('');
    const [aiMenuIndex, setAiMenuIndex] = useState(null);
    const [sourceCodeBlocks, setSourceCodeBlocks] = useState({});
    const pendingSuggestions = useMemo(() => suggestions.filter(s => s.status === 'pending'), [suggestions]);
    useEffect(() => {
        if (aiMenuIndex === null)
            return;
        const dismiss = (event) => {
            const target = event.target instanceof Element ? event.target : null;
            if (!target?.closest('[data-sessivra-ai-gutter]'))
                setAiMenuIndex(null);
        };
        const onKey = (event) => {
            if (event.key === 'Escape')
                setAiMenuIndex(null);
        };
        document.addEventListener('mousedown', dismiss);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', dismiss);
            document.removeEventListener('keydown', onKey);
        };
    }, [aiMenuIndex]);
    if (mode === 'source') {
        return (_jsx("textarea", { className: "sessivra-doc-source-area", "aria-label": "Markdown \u6E90\u7801\u7F16\u8F91\u5668", value: content, onChange: event => onChangeContent(event.target.value), placeholder: "\u5728\u8FD9\u91CC\u8F93\u5165 Markdown \u5185\u5BB9...", spellCheck: false }));
    }
    const editable = mode === 'rich' || mode === 'suggest';
    const suggesting = mode === 'suggest';
    const commitBlocks = (nextBlocks) => {
        onChangeContent(serializeMarkdownBlocks(nextBlocks));
    };
    const startEditBlock = (index, initial, altText = '') => {
        if (!editable)
            return;
        // If user just drag-selected text to comment/Ask AI, do not hijack into edit mode.
        const selectedText = window.getSelection?.()?.toString().trim();
        if (selectedText)
            return;
        setEditingCell(null);
        setEditingIndex(index);
        setDraft(initial);
        setDraftAlt(altText);
    };
    const finishEditBlock = (index, block) => {
        setEditingIndex(null);
        const oldSerialized = serializeMarkdownBlocks([block]);
        const updatedBlock = (() => {
            switch (block.type) {
                case 'heading':
                    return { ...block, text: draft.trim() || '未命名标题' };
                case 'paragraph':
                    return { ...block, text: draft };
                case 'blockquote':
                    return { ...block, text: draft };
                case 'code':
                    return { ...block, code: draft };
                case 'image':
                    return isSafeImageSrc(draft) ? { ...block, src: draft.trim(), alt: draftAlt.trim() } : block;
                case 'list': {
                    const lines = draft.split('\n').filter(line => line.trim().length > 0);
                    return {
                        ...block,
                        items: lines.length
                            ? lines.map((line, li) => {
                                const prev = block.items[li];
                                const checkMatch = line.match(/^\[([ xX])\]\s*(.*)$/);
                                if (checkMatch)
                                    return { text: checkMatch[2], checked: checkMatch[1].toLowerCase() === 'x' };
                                return prev?.checked !== undefined ? { text: line, checked: prev.checked } : { text: line };
                            })
                            : [{ text: '' }],
                    };
                }
                default:
                    return block;
            }
        })();
        const newSerialized = serializeMarkdownBlocks([updatedBlock]);
        if (oldSerialized === newSerialized)
            return;
        if (suggesting && onProposeEdit) {
            onProposeEdit(oldSerialized, newSerialized);
            return;
        }
        const nextBlocks = blocks.map((entry, i) => (i === index ? updatedBlock : entry));
        commitBlocks(nextBlocks);
    };
    const startEditCell = (blockIdx, row, col, value) => {
        if (!editable)
            return;
        const selectedText = window.getSelection?.()?.toString().trim();
        if (selectedText)
            return;
        setEditingIndex(null);
        setEditingCell({ block: blockIdx, row, col });
        setDraft(value);
    };
    const finishEditCell = (blockIdx, row, col) => {
        setEditingCell(null);
        const targetBlock = blocks[blockIdx];
        if (!targetBlock || targetBlock.type !== 'table')
            return;
        const oldSerialized = serializeMarkdownBlocks([targetBlock]);
        const updatedBlock = row === -1
            ? { ...targetBlock, headers: targetBlock.headers.map((h, ci) => (ci === col ? draft : h)) }
            : {
                ...targetBlock,
                rows: targetBlock.rows.map((r, ri) => (ri === row ? r.map((c, ci) => (ci === col ? draft : c)) : r)),
            };
        const newSerialized = serializeMarkdownBlocks([updatedBlock]);
        if (oldSerialized === newSerialized)
            return;
        if (suggesting && onProposeEdit) {
            onProposeEdit(oldSerialized, newSerialized);
            return;
        }
        const nextBlocks = blocks.map((entry, i) => (i === blockIdx ? updatedBlock : entry));
        commitBlocks(nextBlocks);
    };
    const moveBlock = (index, delta) => {
        const target = index + delta;
        if (target < 0 || target >= blocks.length)
            return;
        const copy = [...blocks];
        const [item] = copy.splice(index, 1);
        copy.splice(target, 0, item);
        setEditingIndex(null);
        commitBlocks(copy);
    };
    const removeBlock = (index) => {
        setEditingIndex(null);
        setEditingCell(null);
        commitBlocks(blocks.filter((_, i) => i !== index));
    };
    const toggleChecklistItem = (blockIdx, itemIdx) => {
        const nextBlocks = blocks.map((entry, i) => {
            if (i !== blockIdx || entry.type !== 'list')
                return entry;
            return {
                ...entry,
                items: entry.items.map((item, j) => (j === itemIdx ? { ...item, checked: !item.checked } : item)),
            };
        });
        commitBlocks(nextBlocks);
    };
    const mutateTable = (blockIdx, action) => {
        const nextBlocks = blocks.map((entry, i) => {
            if (i !== blockIdx || entry.type !== 'table')
                return entry;
            if (action === 'addRow') {
                return { ...entry, rows: [...entry.rows, entry.headers.map(() => '')] };
            }
            if (action === 'addCol') {
                return {
                    ...entry,
                    headers: [...entry.headers, `列 ${entry.headers.length + 1}`],
                    rows: entry.rows.map(r => [...r, '']),
                };
            }
            if (action === 'delRow' && entry.rows.length > 1) {
                return { ...entry, rows: entry.rows.slice(0, -1) };
            }
            if (action === 'delCol' && entry.headers.length > 1) {
                return {
                    ...entry,
                    headers: entry.headers.slice(0, -1),
                    rows: entry.rows.map(r => r.slice(0, -1)),
                };
            }
            return entry;
        });
        commitBlocks(nextBlocks);
    };
    if (!blocks.length) {
        return (_jsx("div", { className: "sessivra-doc-p", style: { color: 'var(--dsw-alias-label-secondary,#6b7280)', cursor: editable ? 'text' : 'default' }, onClick: () => {
                if (!editable)
                    return;
                commitBlocks([{ type: 'paragraph', text: '' }]);
                setEditingIndex(0);
                setDraft('');
            }, children: editable ? '点击这里开始输入内容，或使用底部工具栏插入标题、表格与列表…' : '文档暂无内容' }));
    }
    return (_jsx("div", { "data-sessivra-doc-blocks": "true", children: blocks.map((block, index) => {
            const isEditing = editable && editingIndex === index;
            const textForAi = blockPlainText(block).trim();
            const blockRaw = serializeMarkdownBlocks([block]);
            const blockSuggestions = pendingSuggestions.filter(sug => blockRaw.includes(sug.oldText) || textForAi.includes(sug.oldText));
            const inlineSuggestions = blockSuggestions.length > 0 ? (_jsx("div", { "data-sessivra-inline-suggestions": "true", children: blockSuggestions.map(sug => (_jsxs("div", { className: "sessivra-doc-sug-inline", "data-suggestion-inline": sug.id, children: [_jsxs("div", { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary,#6b7280)', marginBottom: 4 }, children: [sug.author === 'assistant' ? 'AI 修订建议' : '我的修订建议', sug.reason ? ` · ${sug.reason}` : ''] }), _jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 4 }, children: [_jsx("div", { children: _jsx("span", { className: "sessivra-doc-diff-del", children: sug.oldText }) }), _jsx("div", { children: _jsx("span", { className: "sessivra-doc-diff-ins", children: sug.newText || '（删除）' }) })] }), onDecideSuggestion && (_jsxs("div", { className: "sessivra-doc-sug-actions", children: [_jsx(DocTooltip, { label: "\u63A5\u53D7\u6B64\u4FEE\u6539\u5EFA\u8BAE", side: "top", children: _jsx("button", { id: `sessivra-sug-inline-accept-${sug.id}`, type: "button", className: "sessivra-doc-icon-btn sessivra-doc-btn-accept", "aria-label": "\u63A5\u53D7\u4FEE\u8BA2\u5EFA\u8BAE", onClick: e => {
                                            e.stopPropagation();
                                            onDecideSuggestion(sug.id, 'accept');
                                        }, children: _jsx(DocIcons.check, { size: 14 }) }) }), _jsx(DocTooltip, { label: "\u62D2\u7EDD\u6B64\u4FEE\u6539\u5EFA\u8BAE", side: "top", children: _jsx("button", { id: `sessivra-sug-inline-reject-${sug.id}`, type: "button", className: "sessivra-doc-icon-btn sessivra-doc-btn-reject", "aria-label": "\u62D2\u7EDD\u4FEE\u8BA2\u5EFA\u8BAE", onClick: e => {
                                            e.stopPropagation();
                                            onDecideSuggestion(sug.id, 'reject');
                                        }, children: _jsx(DocIcons.close, { size: 14 }) }) })] }))] }, sug.id))) })) : null;
            const aiGutter = block.type !== 'hr' && textForAi && (onQuickRewrite || onCustomAskBlock) ? (_jsxs("div", { className: "sessivra-doc-ai-gutter", "data-sessivra-ai-gutter": "true", contentEditable: false, children: [_jsx(DocTooltip, { label: "AI \u5FEB\u6377\u6539\u5199\u672C\u6BB5", side: "right", disabled: aiMenuIndex === index, children: _jsx("button", { id: `sessivra-ai-handle-${index}`, type: "button", className: "sessivra-doc-ai-handle", "aria-label": "AI \u5FEB\u6377\u6539\u5199\u672C\u6BB5", "aria-haspopup": "menu", "aria-expanded": aiMenuIndex === index, onClick: event => {
                                event.stopPropagation();
                                dismissAllDocTooltips();
                                setAiMenuIndex(prev => (prev === index ? null : index));
                            }, children: _jsx(DocIcons.magicPen, { size: 14 }) }) }), aiMenuIndex === index && (_jsxs("div", { className: "sessivra-doc-ai-menu", role: "menu", "aria-label": "AI \u5FEB\u6377\u6539\u5199\u83DC\u5355", children: [QUICK_REWRITE_PRESETS.map(preset => (_jsx("button", { type: "button", role: "menuitem", className: "sessivra-doc-ai-menu-item", onClick: event => {
                                    event.stopPropagation();
                                    setAiMenuIndex(null);
                                    onQuickRewrite?.(textForAi.slice(0, 600), preset.instruction);
                                }, children: _jsx("span", { children: preset.label }) }, preset.id))), onCustomAskBlock && (_jsxs(_Fragment, { children: [_jsx("div", { className: "sessivra-doc-ai-menu-sep", role: "separator" }), _jsx("button", { type: "button", role: "menuitem", className: "sessivra-doc-ai-menu-item", onClick: event => {
                                            event.stopPropagation();
                                            setAiMenuIndex(null);
                                            onCustomAskBlock(textForAi.slice(0, 600));
                                        }, children: _jsx("span", { children: "\u81EA\u5B9A\u4E49\u4FEE\u6539\u8981\u6C42\u2026" }) })] }))] }))] })) : null;
            const toolbar = editable ? (_jsxs("div", { className: "sessivra-doc-block-actions", contentEditable: false, children: [_jsx(DocTooltip, { label: "\u4E0A\u79FB\u672C\u6BB5", side: "top", children: _jsx("button", { id: `sessivra-block-up-${index}`, type: "button", className: "sessivra-doc-block-btn", "aria-label": "\u4E0A\u79FB\u5757", onClick: () => moveBlock(index, -1), children: _jsx(DocIcons.arrowUp, { size: 12 }) }) }), _jsx(DocTooltip, { label: "\u4E0B\u79FB\u672C\u6BB5", side: "top", children: _jsx("button", { id: `sessivra-block-down-${index}`, type: "button", className: "sessivra-doc-block-btn", "aria-label": "\u4E0B\u79FB\u5757", onClick: () => moveBlock(index, 1), children: _jsx(DocIcons.arrowDown, { size: 12 }) }) }), _jsx(DocTooltip, { label: "\u5220\u9664\u672C\u6BB5", side: "top", children: _jsx("button", { id: `sessivra-block-del-${index}`, type: "button", className: "sessivra-doc-block-btn", "aria-label": "\u5220\u9664\u5757", onClick: () => removeBlock(index), children: _jsx(DocIcons.trash, { size: 12 }) }) })] })) : null;
            if (block.type === 'image') {
                return (_jsxs("div", { className: "sessivra-doc-block", "data-doc-block-index": index, "data-editable": editable, children: [toolbar, isEditing ? (_jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 6, padding: 8 }, children: [_jsx("input", { className: "sessivra-doc-edit-input", placeholder: "\u56FE\u7247\u8BF4\u660E\uFF08alt\uFF09", value: draftAlt, onChange: e => setDraftAlt(e.target.value) }), _jsx("input", { className: "sessivra-doc-edit-input", placeholder: "\u56FE\u7247\u94FE\u63A5\uFF08https:// \u6216 data:image/...\uFF09", value: draft, onChange: e => setDraft(e.target.value) }), _jsxs("div", { style: { display: 'flex', gap: 6, justifyContent: 'flex-end' }, children: [_jsx(DocTooltip, { label: "\u53D6\u6D88\u7F16\u8F91\u56FE\u7247", side: "top", children: _jsx("button", { type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u53D6\u6D88\u7F16\u8F91\u56FE\u7247", onClick: () => setEditingIndex(null), children: _jsx(DocIcons.close, { size: 14 }) }) }), _jsx(DocTooltip, { label: "\u4FDD\u5B58\u56FE\u7247", side: "top", children: _jsx("button", { type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u4FDD\u5B58\u56FE\u7247", onClick: () => finishEditBlock(index, block), children: _jsx(DocIcons.check, { size: 14 }) }) })] })] })) : (_jsxs("figure", { className: "sessivra-doc-figure", onClick: () => startEditBlock(index, block.src, block.alt), children: [_jsx("img", { src: block.src, alt: block.alt }), block.alt && _jsx("figcaption", { children: block.alt })] })), inlineSuggestions] }, index));
            }
            if (block.type === 'hr') {
                return (_jsxs("div", { className: "sessivra-doc-block", "data-doc-block-index": index, "data-editable": editable, children: [toolbar, _jsx("hr", { style: { border: 0, borderTop: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', margin: '14px 0' } })] }, index));
            }
            if (block.type === 'heading') {
                const cls = `sessivra-doc-h${block.level}`;
                return (_jsxs("div", { className: "sessivra-doc-block", "data-doc-block-index": index, "data-editable": editable, children: [aiGutter, toolbar, isEditing ? (_jsx("input", { className: `sessivra-doc-edit-input ${cls}`, autoFocus: canStealDomFocus(), value: draft, onChange: e => setDraft(e.target.value), onBlur: () => finishEditBlock(index, block), onKeyDown: e => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    finishEditBlock(index, block);
                                }
                                else if (e.key === 'Escape') {
                                    setEditingIndex(null);
                                }
                            } })) : (_jsx("div", { className: cls, onClick: () => startEditBlock(index, block.text), children: renderInlineMarkdown(block.text, comments, selectedCommentId, onSelectComment) })), inlineSuggestions] }, index));
            }
            if (block.type === 'paragraph') {
                return (_jsxs("div", { className: "sessivra-doc-block", "data-doc-block-index": index, "data-editable": editable, children: [aiGutter, toolbar, isEditing ? (_jsx("textarea", { className: "sessivra-doc-edit-input", autoFocus: canStealDomFocus(), rows: Math.max(2, draft.split('\n').length), value: draft, onChange: e => setDraft(e.target.value), onBlur: () => finishEditBlock(index, block), onKeyDown: e => {
                                if (e.key === 'Escape')
                                    setEditingIndex(null);
                                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                    e.preventDefault();
                                    finishEditBlock(index, block);
                                }
                            } })) : (_jsx("p", { className: "sessivra-doc-p", onClick: () => startEditBlock(index, block.text), children: renderInlineMarkdown(block.text, comments, selectedCommentId, onSelectComment) })), inlineSuggestions] }, index));
            }
            if (block.type === 'blockquote') {
                return (_jsxs("div", { className: "sessivra-doc-block", "data-doc-block-index": index, "data-editable": editable, children: [aiGutter, toolbar, isEditing ? (_jsx("textarea", { className: "sessivra-doc-edit-input", autoFocus: canStealDomFocus(), rows: Math.max(2, draft.split('\n').length), value: draft, onChange: e => setDraft(e.target.value), onBlur: () => finishEditBlock(index, block), onKeyDown: e => {
                                if (e.key === 'Escape')
                                    setEditingIndex(null);
                            } })) : (_jsx("blockquote", { className: "sessivra-doc-quote", onClick: () => startEditBlock(index, block.text), children: renderInlineMarkdown(block.text, comments, selectedCommentId, onSelectComment) })), inlineSuggestions] }, index));
            }
            if (block.type === 'code') {
                const isMermaid = block.language.toLowerCase() === 'mermaid';
                const diagram = isMermaid ? renderMermaidSvg(block.code) : null;
                const showSource = Boolean(sourceCodeBlocks[index]);
                return (_jsxs("div", { className: "sessivra-doc-block", "data-doc-block-index": index, "data-editable": editable, children: [aiGutter, toolbar, isEditing ? (_jsx("textarea", { className: "sessivra-doc-edit-input", style: { fontFamily: 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace', fontSize: 12.5 }, autoFocus: canStealDomFocus(), rows: Math.max(4, draft.split('\n').length), value: draft, onChange: e => setDraft(e.target.value), onBlur: () => finishEditBlock(index, block), onKeyDown: e => {
                                if (e.key === 'Escape')
                                    setEditingIndex(null);
                            } })) : diagram && !showSource ? (_jsxs("div", { className: "sessivra-doc-diagram", "data-sessivra-diagram": "mermaid", children: [_jsxs("div", { className: "sessivra-doc-diagram-head", children: [_jsx("span", { children: diagram.kind === 'sequence' ? '时序图预览' : '流程图预览' }), _jsxs("span", { style: { display: 'inline-flex', gap: 4 }, children: [onConvertMermaidToBoardTab && (_jsx(DocTooltip, { label: "\u8F6C\u4E3A\u534F\u4F5C\u767D\u677F\u9875\u7B7E", side: "top", children: _jsx("button", { id: `sessivra-diagram-to-board-${index}`, type: "button", className: "sessivra-doc-block-btn", "aria-label": "\u8F6C\u4E3A\u767D\u677F\u9875\u7B7E", onClick: () => onConvertMermaidToBoardTab(block.code), children: _jsx(DocIcons.board, { size: 13 }) }) })), _jsx(DocTooltip, { label: "\u67E5\u770B Mermaid \u6E90\u7801", side: "top", children: _jsx("button", { id: `sessivra-diagram-src-${index}`, type: "button", className: "sessivra-doc-block-btn", "aria-label": "\u67E5\u770B\u6E90\u7801", onClick: () => setSourceCodeBlocks(prev => ({ ...prev, [index]: true })), children: _jsx(DocIcons.codeEye, { size: 13 }) }) }), editable && (_jsx(DocTooltip, { label: "\u7F16\u8F91 Mermaid \u56FE\u8868", side: "top", children: _jsx("button", { id: `sessivra-diagram-edit-${index}`, type: "button", className: "sessivra-doc-block-btn", "aria-label": "\u7F16\u8F91\u56FE\u8868", onClick: () => startEditBlock(index, block.code), children: _jsx(DocIcons.edit, { size: 13 }) }) }))] })] }), _jsx("div", { className: "sessivra-doc-diagram-canvas", dangerouslySetInnerHTML: { __html: diagram.svg } })] })) : (_jsxs("div", { children: [diagram && (_jsx("div", { style: { display: 'flex', justifyContent: 'flex-end', marginBottom: 4 }, children: _jsx(DocTooltip, { label: "\u8FD4\u56DE\u56FE\u5F62\u9884\u89C8", side: "top", children: _jsx("button", { id: `sessivra-diagram-preview-${index}`, type: "button", className: "sessivra-doc-block-btn", "aria-label": "\u9884\u89C8\u56FE\u5F62", onClick: () => setSourceCodeBlocks(prev => ({ ...prev, [index]: false })), children: _jsx(DocIcons.flowchart, { size: 13 }) }) }) })), _jsx("pre", { className: "sessivra-doc-code", onClick: () => startEditBlock(index, block.code), children: _jsx("code", { children: block.code }) })] }))] }, index));
            }
            if (block.type === 'list') {
                const isChecklist = block.items.some(item => item.checked !== undefined);
                const listText = block.items
                    .map(item => (item.checked !== undefined ? `[${item.checked ? 'x' : ' '}] ${item.text}` : item.text))
                    .join('\n');
                const Tag = block.ordered ? 'ol' : 'ul';
                return (_jsxs("div", { className: "sessivra-doc-block", "data-doc-block-index": index, "data-editable": editable, children: [aiGutter, toolbar, isEditing ? (_jsx("textarea", { className: "sessivra-doc-edit-input", autoFocus: canStealDomFocus(), rows: Math.max(2, draft.split('\n').length), value: draft, onChange: e => setDraft(e.target.value), onBlur: () => finishEditBlock(index, block), onKeyDown: e => {
                                if (e.key === 'Escape')
                                    setEditingIndex(null);
                            } })) : (_jsx(Tag, { className: "sessivra-doc-list", "data-checklist": isChecklist, children: block.items.map((item, itemIdx) => (_jsx("li", { onClick: () => startEditBlock(index, listText), children: item.checked !== undefined ? (_jsxs("span", { className: "sessivra-doc-check-row", children: [_jsx("input", { type: "checkbox", checked: item.checked, onClick: e => e.stopPropagation(), onChange: () => toggleChecklistItem(index, itemIdx) }), _jsx("span", { style: { textDecoration: item.checked ? 'line-through' : 'none', opacity: item.checked ? 0.65 : 1 }, children: renderInlineMarkdown(item.text, comments, selectedCommentId, onSelectComment) })] })) : (renderInlineMarkdown(item.text, comments, selectedCommentId, onSelectComment)) }, itemIdx))) })), inlineSuggestions] }, index));
            }
            // Table block
            return (_jsxs("div", { className: "sessivra-doc-block", "data-doc-block-index": index, "data-editable": editable, children: [aiGutter, toolbar, _jsxs("div", { className: "sessivra-doc-table-wrap", children: [_jsxs("table", { className: "sessivra-doc-table", children: [_jsx("thead", { children: _jsx("tr", { children: block.headers.map((header, colIdx) => {
                                                const active = editingCell?.block === index && editingCell.row === -1 && editingCell.col === colIdx;
                                                return (_jsx("th", { onClick: () => startEditCell(index, -1, colIdx, header), children: active ? (_jsx("input", { className: "sessivra-doc-edit-input", autoFocus: canStealDomFocus(), value: draft, onChange: e => setDraft(e.target.value), onBlur: () => finishEditCell(index, -1, colIdx), onKeyDown: e => {
                                                            if (e.key === 'Enter')
                                                                finishEditCell(index, -1, colIdx);
                                                            if (e.key === 'Escape')
                                                                setEditingCell(null);
                                                        } })) : (renderInlineMarkdown(header, comments, selectedCommentId, onSelectComment)) }, colIdx));
                                            }) }) }), _jsx("tbody", { children: block.rows.map((row, rowIdx) => (_jsx("tr", { children: block.headers.map((_, colIdx) => {
                                                const cell = row[colIdx] ?? '';
                                                const active = editingCell?.block === index && editingCell.row === rowIdx && editingCell.col === colIdx;
                                                const isEmptyCell = !active && !cell.trim();
                                                return (_jsx("td", { "data-empty": isEmptyCell || undefined, onClick: () => startEditCell(index, rowIdx, colIdx, cell), children: active ? (_jsx("textarea", { className: "sessivra-doc-edit-input", autoFocus: canStealDomFocus(), rows: Math.max(2, Math.ceil(draft.length / 24)), value: draft, onChange: e => setDraft(e.target.value), onBlur: () => finishEditCell(index, rowIdx, colIdx), onKeyDown: e => {
                                                            if (e.key === 'Escape')
                                                                setEditingCell(null);
                                                            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter')
                                                                finishEditCell(index, rowIdx, colIdx);
                                                        } })) : isEmptyCell ? (_jsx("span", { className: "sessivra-doc-cell-spacer", "aria-hidden": "true" })) : (renderInlineMarkdown(cell, comments, selectedCommentId, onSelectComment)) }, colIdx));
                                            }) }, rowIdx))) })] }), (editable || onConvertTableToSheetTab) && (_jsxs("div", { className: "sessivra-doc-table-controls", children: [editable && (_jsxs(_Fragment, { children: [_jsx(DocTooltip, { label: "\u63D2\u5165\u4E00\u884C", side: "top", children: _jsx("button", { id: `sessivra-tbl-add-row-${index}`, type: "button", className: "sessivra-doc-block-btn", "aria-label": "\u63D2\u5165\u4E00\u884C", onClick: () => mutateTable(index, 'addRow'), children: _jsx(DocIcons.addRow, { size: 13 }) }) }), _jsx(DocTooltip, { label: "\u63D2\u5165\u4E00\u5217", side: "top", children: _jsx("button", { id: `sessivra-tbl-add-col-${index}`, type: "button", className: "sessivra-doc-block-btn", "aria-label": "\u63D2\u5165\u4E00\u5217", onClick: () => mutateTable(index, 'addCol'), children: _jsx(DocIcons.addCol, { size: 13 }) }) }), block.rows.length > 1 && (_jsx(DocTooltip, { label: "\u5220\u9664\u672B\u884C", side: "top", children: _jsx("button", { id: `sessivra-tbl-del-row-${index}`, type: "button", className: "sessivra-doc-block-btn", "aria-label": "\u5220\u9664\u672B\u884C", onClick: () => mutateTable(index, 'delRow'), children: _jsx(DocIcons.delRow, { size: 13 }) }) })), block.headers.length > 1 && (_jsx(DocTooltip, { label: "\u5220\u9664\u672B\u5217", side: "top", children: _jsx("button", { id: `sessivra-tbl-del-col-${index}`, type: "button", className: "sessivra-doc-block-btn", "aria-label": "\u5220\u9664\u672B\u5217", onClick: () => mutateTable(index, 'delCol'), children: _jsx(DocIcons.delCol, { size: 13 }) }) }))] })), onConvertTableToSheetTab && (_jsx(DocTooltip, { label: "\u8F6C\u4E3A\u534F\u4F5C\u8868\u683C\u9875\u7B7E", side: "top", children: _jsx("button", { id: `sessivra-tbl-to-sheet-${index}`, type: "button", className: "sessivra-doc-block-btn", "aria-label": "\u8F6C\u4E3A\u8868\u683C\u9875\u7B7E", onClick: () => onConvertTableToSheetTab({ headers: block.headers, rows: block.rows }), children: _jsx(DocIcons.sheet, { size: 13 }) }) }))] }))] }), inlineSuggestions] }, index));
        }) }));
}
