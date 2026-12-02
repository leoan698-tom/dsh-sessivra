import React, { useEffect, useMemo, useState } from 'react';
import type { DocComment, DocSuggestion } from './doc-schema.js';
import {
  isSafeImageSrc,
  parseMarkdownBlocks,
  serializeMarkdownBlocks,
  splitHighlightSegments,
  type DocBlock,
} from './doc-markdown.js';
import { renderMermaidSvg } from './doc-diagram.js';
import { canStealDomFocus, dismissAllDocTooltips, DocIcons, DocTooltip } from './doc-icons.js';
import type { DocEditorMode } from './doc-store.js';

export interface QuickRewritePreset {
  id: string;
  label: string;
  instruction: string;
}

export const QUICK_REWRITE_PRESETS: readonly QuickRewritePreset[] = [
  { id: 'shorter', label: '更精简', instruction: '请精简这段内容，去掉冗余表述并保留核心要点，直接用 doc_update 替换原段落。' },
  { id: 'grammar', label: '修正拼写与语法', instruction: '请修正这段内容中的错别字、语法与标点问题，保持原意不变，直接用 doc_update 替换原段落。' },
  { id: 'expand', label: '扩写润色', instruction: '请补充必要细节并润色这段表达，使其更清晰专业，直接用 doc_update 更新文档。' },
  { id: 'bullets', label: '转为要点清单', instruction: '请将这段内容改写为结构清晰的 Markdown 要点列表，直接用 doc_update 更新文档。' },
  { id: 'table', label: '转为表格', instruction: '请将这段内容整理为清晰的 Markdown 表格，直接用 doc_update 更新文档。' },
];

function blockPlainText(block: DocBlock): string {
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

function renderInlineMarkdown(
  text: string,
  comments: readonly DocComment[],
  selectedCommentId: string | undefined,
  onSelectComment: (commentId: string) => void,
): React.ReactNode {
  const renderStyledRun = (run: string, keyPrefix: string): React.ReactNode => {
    const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
    const parts = run.split(tokenRegex);
    return parts.map((part, idx) => {
      const key = `${keyPrefix}-${idx}`;
      if (!part) return null;
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code key={key} className="sessivra-doc-inline-code">
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return <strong key={key}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return <em key={key}>{part.slice(1, -1)}</em>;
      }
      if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
        return <del key={key}>{part.slice(2, -2)}</del>;
      }
      const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (link) {
        return (
          <a key={key} href={link[2]} target="_blank" rel="noreferrer">
            {link[1]}
          </a>
        );
      }
      return <React.Fragment key={key}>{part}</React.Fragment>;
    });
  };

  const segments = splitHighlightSegments(text, comments);
  return segments.map((segment, index) => {
    if (!segment.commentId) {
      return <React.Fragment key={`seg-${index}`}>{renderStyledRun(segment.text, `r-${index}`)}</React.Fragment>;
    }
    const commentId = segment.commentId;
    return (
      <mark
        key={`seg-${index}`}
        className="sessivra-doc-mark"
        data-doc-comment-id={commentId}
        data-selected={selectedCommentId === commentId}
        onClick={event => {
          event.stopPropagation();
          onSelectComment(commentId);
        }}
      >
        {renderStyledRun(segment.text, `m-${index}`)}
      </mark>
    );
  });
}

export interface RichDocEditorProps {
  content: string;
  mode: DocEditorMode;
  comments: readonly DocComment[];
  suggestions?: readonly DocSuggestion[];
  selectedCommentId?: string;
  onSelectComment(commentId: string): void;
  onChangeContent(nextContent: string): void;
  onProposeEdit?(oldText: string, newText: string): void;
  onDecideSuggestion?(suggestionId: string, decision: 'accept' | 'reject'): void;
  onQuickRewrite?(blockText: string, instruction: string): void;
  onCustomAskBlock?(blockText: string): void;
  onConvertMermaidToBoardTab?(mermaidCode: string): void;
  onConvertTableToSheetTab?(table: { headers: string[]; rows: string[][] }): void;
}

export function RichDocEditor({
  content,
  mode,
  comments,
  suggestions = [],
  selectedCommentId,
  onSelectComment,
  onChangeContent,
  onProposeEdit,
  onDecideSuggestion,
  onQuickRewrite,
  onCustomAskBlock,
  onConvertMermaidToBoardTab,
  onConvertTableToSheetTab,
}: RichDocEditorProps) {
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingCell, setEditingCell] = useState<{ block: number; row: number; col: number } | null>(null);
  const [draft, setDraft] = useState('');
  const [draftAlt, setDraftAlt] = useState('');
  const [aiMenuIndex, setAiMenuIndex] = useState<number | null>(null);
  const [sourceCodeBlocks, setSourceCodeBlocks] = useState<Record<number, boolean>>({});
  const pendingSuggestions = useMemo(() => suggestions.filter(s => s.status === 'pending'), [suggestions]);

  useEffect(() => {
    if (aiMenuIndex === null) return;
    const dismiss = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('[data-sessivra-ai-gutter]')) setAiMenuIndex(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAiMenuIndex(null);
    };
    document.addEventListener('mousedown', dismiss);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', dismiss);
      document.removeEventListener('keydown', onKey);
    };
  }, [aiMenuIndex]);

  if (mode === 'source') {
    return (
      <textarea
        className="sessivra-doc-source-area"
        aria-label="Markdown 源码编辑器"
        value={content}
        onChange={event => onChangeContent(event.target.value)}
        placeholder="在这里输入 Markdown 内容..."
        spellCheck={false}
      />
    );
  }

  const editable = mode === 'rich' || mode === 'suggest';
  const suggesting = mode === 'suggest';

  const commitBlocks = (nextBlocks: DocBlock[]) => {
    onChangeContent(serializeMarkdownBlocks(nextBlocks));
  };

  const startEditBlock = (index: number, initial: string, altText = '') => {
    if (!editable) return;
    // If user just drag-selected text to comment/Ask AI, do not hijack into edit mode.
    const selectedText = window.getSelection?.()?.toString().trim();
    if (selectedText) return;
    setEditingCell(null);
    setEditingIndex(index);
    setDraft(initial);
    setDraftAlt(altText);
  };

  const finishEditBlock = (index: number, block: DocBlock) => {
    setEditingIndex(null);
    const oldSerialized = serializeMarkdownBlocks([block]);
    const updatedBlock: DocBlock = (() => {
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
                  if (checkMatch) return { text: checkMatch[2], checked: checkMatch[1].toLowerCase() === 'x' };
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
    if (oldSerialized === newSerialized) return;
    if (suggesting && onProposeEdit) {
      onProposeEdit(oldSerialized, newSerialized);
      return;
    }
    const nextBlocks = blocks.map((entry, i) => (i === index ? updatedBlock : entry));
    commitBlocks(nextBlocks);
  };

  const startEditCell = (blockIdx: number, row: number, col: number, value: string) => {
    if (!editable) return;
    const selectedText = window.getSelection?.()?.toString().trim();
    if (selectedText) return;
    setEditingIndex(null);
    setEditingCell({ block: blockIdx, row, col });
    setDraft(value);
  };

  const finishEditCell = (blockIdx: number, row: number, col: number) => {
    setEditingCell(null);
    const targetBlock = blocks[blockIdx];
    if (!targetBlock || targetBlock.type !== 'table') return;
    const oldSerialized = serializeMarkdownBlocks([targetBlock]);
    const updatedBlock: DocBlock =
      row === -1
        ? { ...targetBlock, headers: targetBlock.headers.map((h, ci) => (ci === col ? draft : h)) }
        : {
            ...targetBlock,
            rows: targetBlock.rows.map((r, ri) => (ri === row ? r.map((c, ci) => (ci === col ? draft : c)) : r)),
          };
    const newSerialized = serializeMarkdownBlocks([updatedBlock]);
    if (oldSerialized === newSerialized) return;
    if (suggesting && onProposeEdit) {
      onProposeEdit(oldSerialized, newSerialized);
      return;
    }
    const nextBlocks = blocks.map((entry, i) => (i === blockIdx ? updatedBlock : entry));
    commitBlocks(nextBlocks);
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    const copy = [...blocks];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setEditingIndex(null);
    commitBlocks(copy);
  };

  const removeBlock = (index: number) => {
    setEditingIndex(null);
    setEditingCell(null);
    commitBlocks(blocks.filter((_, i) => i !== index));
  };

  const toggleChecklistItem = (blockIdx: number, itemIdx: number) => {
    const nextBlocks = blocks.map((entry, i) => {
      if (i !== blockIdx || entry.type !== 'list') return entry;
      return {
        ...entry,
        items: entry.items.map((item, j) => (j === itemIdx ? { ...item, checked: !item.checked } : item)),
      };
    });
    commitBlocks(nextBlocks);
  };

  const mutateTable = (blockIdx: number, action: 'addRow' | 'addCol' | 'delRow' | 'delCol') => {
    const nextBlocks = blocks.map((entry, i) => {
      if (i !== blockIdx || entry.type !== 'table') return entry;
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
    return (
      <div
        className="sessivra-doc-p"
        style={{ color: 'var(--dsw-alias-label-secondary,#6b7280)', cursor: editable ? 'text' : 'default' }}
        onClick={() => {
          if (!editable) return;
          commitBlocks([{ type: 'paragraph', text: '' }]);
          setEditingIndex(0);
          setDraft('');
        }}
      >
        {editable ? '点击这里开始输入内容，或使用底部工具栏插入标题、表格与列表…' : '文档暂无内容'}
      </div>
    );
  }

  return (
    <div data-sessivra-doc-blocks="true">
      {blocks.map((block, index) => {
        const isEditing = editable && editingIndex === index;
        const textForAi = blockPlainText(block).trim();
        const blockRaw = serializeMarkdownBlocks([block]);
        const blockSuggestions = pendingSuggestions.filter(
          sug => blockRaw.includes(sug.oldText) || textForAi.includes(sug.oldText),
        );
        const inlineSuggestions = blockSuggestions.length > 0 ? (
          <div data-sessivra-inline-suggestions="true">
            {blockSuggestions.map(sug => (
              <div key={sug.id} className="sessivra-doc-sug-inline" data-suggestion-inline={sug.id}>
                <div style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-secondary,#6b7280)', marginBottom: 4 }}>
                  {sug.author === 'assistant' ? 'AI 修订建议' : '我的修订建议'}
                  {sug.reason ? ` · ${sug.reason}` : ''}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div><span className="sessivra-doc-diff-del">{sug.oldText}</span></div>
                  <div><span className="sessivra-doc-diff-ins">{sug.newText || '（删除）'}</span></div>
                </div>
                {onDecideSuggestion && (
                  <div className="sessivra-doc-sug-actions">
                    <DocTooltip label="接受此修改建议" side="top">
                      <button
                        id={`sessivra-sug-inline-accept-${sug.id}`}
                        type="button"
                        className="sessivra-doc-icon-btn sessivra-doc-btn-accept"
                        aria-label="接受修订建议"
                        onClick={e => {
                          e.stopPropagation();
                          onDecideSuggestion(sug.id, 'accept');
                        }}
                      >
                        <DocIcons.check size={14} />
                      </button>
                    </DocTooltip>
                    <DocTooltip label="拒绝此修改建议" side="top">
                      <button
                        id={`sessivra-sug-inline-reject-${sug.id}`}
                        type="button"
                        className="sessivra-doc-icon-btn sessivra-doc-btn-reject"
                        aria-label="拒绝修订建议"
                        onClick={e => {
                          e.stopPropagation();
                          onDecideSuggestion(sug.id, 'reject');
                        }}
                      >
                        <DocIcons.close size={14} />
                      </button>
                    </DocTooltip>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : null;
        const aiGutter =
          block.type !== 'hr' && textForAi && (onQuickRewrite || onCustomAskBlock) ? (
            <div className="sessivra-doc-ai-gutter" data-sessivra-ai-gutter="true" contentEditable={false}>
              <DocTooltip label="AI 快捷改写本段" side="right" disabled={aiMenuIndex === index}>
                <button
                  id={`sessivra-ai-handle-${index}`}
                  type="button"
                  className="sessivra-doc-ai-handle"
                  aria-label="AI 快捷改写本段"
                  aria-haspopup="menu"
                  aria-expanded={aiMenuIndex === index}
                  onClick={event => {
                    event.stopPropagation();
                    dismissAllDocTooltips();
                    setAiMenuIndex(prev => (prev === index ? null : index));
                  }}
                >
                  <DocIcons.magicPen size={14} />
                </button>
              </DocTooltip>
              {aiMenuIndex === index && (
                <div className="sessivra-doc-ai-menu" role="menu" aria-label="AI 快捷改写菜单">
                  {QUICK_REWRITE_PRESETS.map(preset => (
                    <button
                      key={preset.id}
                      type="button"
                      role="menuitem"
                      className="sessivra-doc-ai-menu-item"
                      onClick={event => {
                        event.stopPropagation();
                        setAiMenuIndex(null);
                        onQuickRewrite?.(textForAi.slice(0, 600), preset.instruction);
                      }}
                    >
                      <span>{preset.label}</span>
                    </button>
                  ))}
                  {onCustomAskBlock && (
                    <>
                      <div className="sessivra-doc-ai-menu-sep" role="separator" />
                      <button
                        type="button"
                        role="menuitem"
                        className="sessivra-doc-ai-menu-item"
                        onClick={event => {
                          event.stopPropagation();
                          setAiMenuIndex(null);
                          onCustomAskBlock(textForAi.slice(0, 600));
                        }}
                      >
                        <span>自定义修改要求…</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ) : null;
        const toolbar = editable ? (
          <div className="sessivra-doc-block-actions" contentEditable={false}>
            <DocTooltip label="上移本段" side="top">
              <button id={`sessivra-block-up-${index}`} type="button" className="sessivra-doc-block-btn" aria-label="上移块" onClick={() => moveBlock(index, -1)}>
                <DocIcons.arrowUp size={12} />
              </button>
            </DocTooltip>
            <DocTooltip label="下移本段" side="top">
              <button id={`sessivra-block-down-${index}`} type="button" className="sessivra-doc-block-btn" aria-label="下移块" onClick={() => moveBlock(index, 1)}>
                <DocIcons.arrowDown size={12} />
              </button>
            </DocTooltip>
            <DocTooltip label="删除本段" side="top">
              <button id={`sessivra-block-del-${index}`} type="button" className="sessivra-doc-block-btn" aria-label="删除块" onClick={() => removeBlock(index)}>
                <DocIcons.trash size={12} />
              </button>
            </DocTooltip>
          </div>
        ) : null;

        if (block.type === 'image') {
          return (
            <div key={index} className="sessivra-doc-block" data-doc-block-index={index} data-editable={editable}>
              {toolbar}
              {isEditing ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8 }}>
                  <input
                    className="sessivra-doc-edit-input"
                    placeholder="图片说明（alt）"
                    value={draftAlt}
                    onChange={e => setDraftAlt(e.target.value)}
                  />
                  <input
                    className="sessivra-doc-edit-input"
                    placeholder="图片链接（https:// 或 data:image/...）"
                    value={draft}
                    onChange={e => setDraft(e.target.value)}
                  />
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <DocTooltip label="取消编辑图片" side="top">
                      <button type="button" className="sessivra-doc-icon-btn" aria-label="取消编辑图片" onClick={() => setEditingIndex(null)}>
                        <DocIcons.close size={14} />
                      </button>
                    </DocTooltip>
                    <DocTooltip label="保存图片" side="top">
                      <button type="button" className="sessivra-doc-icon-btn" aria-label="保存图片" onClick={() => finishEditBlock(index, block)}>
                        <DocIcons.check size={14} />
                      </button>
                    </DocTooltip>
                  </div>
                </div>
              ) : (
                <figure className="sessivra-doc-figure" onClick={() => startEditBlock(index, block.src, block.alt)}>
                  <img src={block.src} alt={block.alt} />
                  {block.alt && <figcaption>{block.alt}</figcaption>}
                </figure>
              )}
              {inlineSuggestions}
            </div>
          );
        }

        if (block.type === 'hr') {
          return (
            <div key={index} className="sessivra-doc-block" data-doc-block-index={index} data-editable={editable}>
              {toolbar}
              <hr style={{ border: 0, borderTop: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', margin: '14px 0' }} />
            </div>
          );
        }

        if (block.type === 'heading') {
          const cls = `sessivra-doc-h${block.level}`;
          return (
            <div key={index} className="sessivra-doc-block" data-doc-block-index={index} data-editable={editable}>
              {aiGutter}
              {toolbar}
              {isEditing ? (
                <input
                  className={`sessivra-doc-edit-input ${cls}`}
                  autoFocus={canStealDomFocus()}
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  onBlur={() => finishEditBlock(index, block)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      finishEditBlock(index, block);
                    } else if (e.key === 'Escape') {
                      setEditingIndex(null);
                    }
                  }}
                />
              ) : (
                <div className={cls} onClick={() => startEditBlock(index, block.text)}>
                  {renderInlineMarkdown(block.text, comments, selectedCommentId, onSelectComment)}
                </div>
              )}
              {inlineSuggestions}
            </div>
          );
        }

        if (block.type === 'paragraph') {
          return (
            <div key={index} className="sessivra-doc-block" data-doc-block-index={index} data-editable={editable}>
              {aiGutter}
              {toolbar}
              {isEditing ? (
                <textarea
                  className="sessivra-doc-edit-input"
                  autoFocus={canStealDomFocus()}
                  rows={Math.max(2, draft.split('\n').length)}
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  onBlur={() => finishEditBlock(index, block)}
                  onKeyDown={e => {
                    if (e.key === 'Escape') setEditingIndex(null);
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      finishEditBlock(index, block);
                    }
                  }}
                />
              ) : (
                <p className="sessivra-doc-p" onClick={() => startEditBlock(index, block.text)}>
                  {renderInlineMarkdown(block.text, comments, selectedCommentId, onSelectComment)}
                </p>
              )}
              {inlineSuggestions}
            </div>
          );
        }

        if (block.type === 'blockquote') {
          return (
            <div key={index} className="sessivra-doc-block" data-doc-block-index={index} data-editable={editable}>
              {aiGutter}
              {toolbar}
              {isEditing ? (
                <textarea
                  className="sessivra-doc-edit-input"
                  autoFocus={canStealDomFocus()}
                  rows={Math.max(2, draft.split('\n').length)}
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  onBlur={() => finishEditBlock(index, block)}
                  onKeyDown={e => {
                    if (e.key === 'Escape') setEditingIndex(null);
                  }}
                />
              ) : (
                <blockquote className="sessivra-doc-quote" onClick={() => startEditBlock(index, block.text)}>
                  {renderInlineMarkdown(block.text, comments, selectedCommentId, onSelectComment)}
                </blockquote>
              )}
              {inlineSuggestions}
            </div>
          );
        }

        if (block.type === 'code') {
          const isMermaid = block.language.toLowerCase() === 'mermaid';
          const diagram = isMermaid ? renderMermaidSvg(block.code) : null;
          const showSource = Boolean(sourceCodeBlocks[index]);
          return (
            <div key={index} className="sessivra-doc-block" data-doc-block-index={index} data-editable={editable}>
              {aiGutter}
              {toolbar}
              {isEditing ? (
                <textarea
                  className="sessivra-doc-edit-input"
                  style={{ fontFamily: 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace', fontSize: 12.5 }}
                  autoFocus={canStealDomFocus()}
                  rows={Math.max(4, draft.split('\n').length)}
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  onBlur={() => finishEditBlock(index, block)}
                  onKeyDown={e => {
                    if (e.key === 'Escape') setEditingIndex(null);
                  }}
                />
              ) : diagram && !showSource ? (
                <div className="sessivra-doc-diagram" data-sessivra-diagram="mermaid">
                  <div className="sessivra-doc-diagram-head">
                    <span>{diagram.kind === 'sequence' ? '时序图预览' : '流程图预览'}</span>
                    <span style={{ display: 'inline-flex', gap: 4 }}>
                      {onConvertMermaidToBoardTab && (
                        <DocTooltip label="转为协作白板页签" side="top">
                          <button
                            id={`sessivra-diagram-to-board-${index}`}
                            type="button"
                            className="sessivra-doc-block-btn"
                            aria-label="转为白板页签"
                            onClick={() => onConvertMermaidToBoardTab(block.code)}
                          >
                            <DocIcons.board size={13} />
                          </button>
                        </DocTooltip>
                      )}
                      <DocTooltip label="查看 Mermaid 源码" side="top">
                        <button
                          id={`sessivra-diagram-src-${index}`}
                          type="button"
                          className="sessivra-doc-block-btn"
                          aria-label="查看源码"
                          onClick={() => setSourceCodeBlocks(prev => ({ ...prev, [index]: true }))}
                        >
                          <DocIcons.codeEye size={13} />
                        </button>
                      </DocTooltip>
                      {editable && (
                        <DocTooltip label="编辑 Mermaid 图表" side="top">
                          <button
                            id={`sessivra-diagram-edit-${index}`}
                            type="button"
                            className="sessivra-doc-block-btn"
                            aria-label="编辑图表"
                            onClick={() => startEditBlock(index, block.code)}
                          >
                            <DocIcons.edit size={13} />
                          </button>
                        </DocTooltip>
                      )}
                    </span>
                  </div>
                  <div className="sessivra-doc-diagram-canvas" dangerouslySetInnerHTML={{ __html: diagram.svg }} />
                </div>
              ) : (
                <div>
                  {diagram && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 4 }}>
                      <DocTooltip label="返回图形预览" side="top">
                        <button
                          id={`sessivra-diagram-preview-${index}`}
                          type="button"
                          className="sessivra-doc-block-btn"
                          aria-label="预览图形"
                          onClick={() => setSourceCodeBlocks(prev => ({ ...prev, [index]: false }))}
                        >
                          <DocIcons.flowchart size={13} />
                        </button>
                      </DocTooltip>
                    </div>
                  )}
                  <pre className="sessivra-doc-code" onClick={() => startEditBlock(index, block.code)}>
                    <code>{block.code}</code>
                  </pre>
                </div>
              )}
            </div>
          );
        }

        if (block.type === 'list') {
          const isChecklist = block.items.some(item => item.checked !== undefined);
          const listText = block.items
            .map(item => (item.checked !== undefined ? `[${item.checked ? 'x' : ' '}] ${item.text}` : item.text))
            .join('\n');
          const Tag = block.ordered ? 'ol' : 'ul';
          return (
            <div key={index} className="sessivra-doc-block" data-doc-block-index={index} data-editable={editable}>
              {aiGutter}
              {toolbar}
              {isEditing ? (
                <textarea
                  className="sessivra-doc-edit-input"
                  autoFocus={canStealDomFocus()}
                  rows={Math.max(2, draft.split('\n').length)}
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  onBlur={() => finishEditBlock(index, block)}
                  onKeyDown={e => {
                    if (e.key === 'Escape') setEditingIndex(null);
                  }}
                />
              ) : (
                <Tag className="sessivra-doc-list" data-checklist={isChecklist}>
                  {block.items.map((item, itemIdx) => (
                    <li key={itemIdx} onClick={() => startEditBlock(index, listText)}>
                      {item.checked !== undefined ? (
                        <span className="sessivra-doc-check-row">
                          <input
                            type="checkbox"
                            checked={item.checked}
                            onClick={e => e.stopPropagation()}
                            onChange={() => toggleChecklistItem(index, itemIdx)}
                          />
                          <span style={{ textDecoration: item.checked ? 'line-through' : 'none', opacity: item.checked ? 0.65 : 1 }}>
                            {renderInlineMarkdown(item.text, comments, selectedCommentId, onSelectComment)}
                          </span>
                        </span>
                      ) : (
                        renderInlineMarkdown(item.text, comments, selectedCommentId, onSelectComment)
                      )}
                    </li>
                  ))}
                </Tag>
              )}
              {inlineSuggestions}
            </div>
          );
        }

        // Table block
        return (
          <div key={index} className="sessivra-doc-block" data-doc-block-index={index} data-editable={editable}>
            {aiGutter}
            {toolbar}
            <div className="sessivra-doc-table-wrap">
              <table className="sessivra-doc-table">
                <thead>
                  <tr>
                    {block.headers.map((header, colIdx) => {
                      const active = editingCell?.block === index && editingCell.row === -1 && editingCell.col === colIdx;
                      return (
                        <th key={colIdx} onClick={() => startEditCell(index, -1, colIdx, header)}>
                          {active ? (
                            <input
                              className="sessivra-doc-edit-input"
                              autoFocus={canStealDomFocus()}
                              value={draft}
                              onChange={e => setDraft(e.target.value)}
                              onBlur={() => finishEditCell(index, -1, colIdx)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') finishEditCell(index, -1, colIdx);
                                if (e.key === 'Escape') setEditingCell(null);
                              }}
                            />
                          ) : (
                            renderInlineMarkdown(header, comments, selectedCommentId, onSelectComment)
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rowIdx) => (
                    <tr key={rowIdx}>
                      {block.headers.map((_, colIdx) => {
                        const cell = row[colIdx] ?? '';
                        const active = editingCell?.block === index && editingCell.row === rowIdx && editingCell.col === colIdx;
                        const isEmptyCell = !active && !cell.trim();
                        return (
                          <td
                            key={colIdx}
                            data-empty={isEmptyCell || undefined}
                            onClick={() => startEditCell(index, rowIdx, colIdx, cell)}
                          >
                            {active ? (
                              <textarea
                                className="sessivra-doc-edit-input"
                                autoFocus={canStealDomFocus()}
                                rows={Math.max(2, Math.ceil(draft.length / 24))}
                                value={draft}
                                onChange={e => setDraft(e.target.value)}
                                onBlur={() => finishEditCell(index, rowIdx, colIdx)}
                                onKeyDown={e => {
                                  if (e.key === 'Escape') setEditingCell(null);
                                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') finishEditCell(index, rowIdx, colIdx);
                                }}
                              />
                            ) : isEmptyCell ? (
                              <span className="sessivra-doc-cell-spacer" aria-hidden="true" />
                            ) : (
                              renderInlineMarkdown(cell, comments, selectedCommentId, onSelectComment)
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              {(editable || onConvertTableToSheetTab) && (
                <div className="sessivra-doc-table-controls">
                  {editable && (
                    <>
                      <DocTooltip label="插入一行" side="top">
                        <button id={`sessivra-tbl-add-row-${index}`} type="button" className="sessivra-doc-block-btn" aria-label="插入一行" onClick={() => mutateTable(index, 'addRow')}>
                          <DocIcons.addRow size={13} />
                        </button>
                      </DocTooltip>
                      <DocTooltip label="插入一列" side="top">
                        <button id={`sessivra-tbl-add-col-${index}`} type="button" className="sessivra-doc-block-btn" aria-label="插入一列" onClick={() => mutateTable(index, 'addCol')}>
                          <DocIcons.addCol size={13} />
                        </button>
                      </DocTooltip>
                      {block.rows.length > 1 && (
                        <DocTooltip label="删除末行" side="top">
                          <button id={`sessivra-tbl-del-row-${index}`} type="button" className="sessivra-doc-block-btn" aria-label="删除末行" onClick={() => mutateTable(index, 'delRow')}>
                            <DocIcons.delRow size={13} />
                          </button>
                        </DocTooltip>
                      )}
                      {block.headers.length > 1 && (
                        <DocTooltip label="删除末列" side="top">
                          <button id={`sessivra-tbl-del-col-${index}`} type="button" className="sessivra-doc-block-btn" aria-label="删除末列" onClick={() => mutateTable(index, 'delCol')}>
                            <DocIcons.delCol size={13} />
                          </button>
                        </DocTooltip>
                      )}
                    </>
                  )}
                  {onConvertTableToSheetTab && (
                    <DocTooltip label="转为协作表格页签" side="top">
                      <button
                        id={`sessivra-tbl-to-sheet-${index}`}
                        type="button"
                        className="sessivra-doc-block-btn"
                        aria-label="转为表格页签"
                        onClick={() => onConvertTableToSheetTab({ headers: block.headers, rows: block.rows })}
                      >
                        <DocIcons.sheet size={13} />
                      </button>
                    </DocTooltip>
                  )}
                </div>
              )}
            </div>
            {inlineSuggestions}
          </div>
        );
      })}
    </div>
  );
}
