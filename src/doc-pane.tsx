import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Menu as HostMenu } from '@deepseek-ai/dsh-client-ui-primitives';
import {
  resolveDocKind,
  type DocComment,
  type DocCommentAnchor,
  type DocKind,
  type DocSuggestion,
  type DocVersionSnapshot,
} from './doc-schema.js';
import {
  buildAiFeedbackPrompt,
  computeLineDiff,
  extractDocOutline,
  isSafeImageSrc,
  renderDocHtmlExport,
} from './doc-markdown.js';
import {
  evaluateSheet,
  parseCellRef,
  parseRangeRef,
  parseSheetContent,
  serializeSheetContent,
  sheetToCsv,
  sheetToMarkdownTable,
} from './doc-sheet-formula.js';
import {
  boardToMarkdownSummary,
  boardToMermaid,
  boardToSvg,
  parseBoardContent,
  serializeBoardContent,
} from './doc-board.js';
import {
  boardNodesToMarkdownDoc,
  boardNodesToSheet,
  markdownTableToSheet,
  mermaidCodeToBoard,
  sheetRangeToBoard,
  sheetRangeToMarkdownDoc,
} from './doc-conversion.js';
import type { DocEditorMode, DocStore } from './doc-store.js';
import { RichDocEditor } from './doc-editor.js';
import { canStealDomFocus, dismissAllDocTooltips, DocIcons, DocTooltip } from './doc-icons.js';
import { DocSheetEditor } from './doc-sheet-editor.js';
import { DocBoardEditor } from './doc-board-editor.js';
import { docPaneStyles } from './doc-styles.js';

function anchorFromRef(ref: string | undefined): DocCommentAnchor | undefined {
  const clean = ref?.trim();
  if (!clean) return undefined;
  const nodeMatch = clean.match(/^node:(.+)$/i);
  if (nodeMatch && nodeMatch[1].trim()) {
    return { type: 'node', ref: nodeMatch[1].trim() };
  }
  const edgeMatch = clean.match(/^edge:(.+)$/i);
  if (edgeMatch && edgeMatch[1].trim()) {
    return { type: 'edge', ref: edgeMatch[1].trim() };
  }
  const pointMatch = clean.match(/^point:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/i);
  if (pointMatch) {
    return { type: 'point', ref: clean, x: Number(pointMatch[1]), y: Number(pointMatch[2]) };
  }
  if (clean.includes(':') && parseRangeRef(clean)) {
    return { type: 'range', ref: clean.toUpperCase() };
  }
  if (parseCellRef(clean)) {
    return { type: 'cell', ref: clean.toUpperCase() };
  }
  return { type: 'text', ref: clean };
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeFileName(title: string, ext: string): string {
  const clean = title.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'document';
  return clean.endsWith(ext) ? clean : `${clean}${ext}`;
}

interface CommentCardProps {
  comment: DocComment;
  selected: boolean;
  onSelect(): void;
  onReply(body: string, sendToAi: boolean): Promise<void>;
  onToggleResolve(): void;
  onDelete(): void;
}

function CommentCard({ comment, selected, onSelect, onReply, onToggleResolve, onDelete }: CommentCardProps) {
  const [replyText, setReplyText] = useState('');
  const [sendToAi, setSendToAi] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    const trimmed = replyText.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onReply(trimmed, sendToAi);
      setReplyText('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <article
      className="sessivra-doc-card"
      data-doc-comment-card={comment.id}
      data-selected={selected}
      data-resolved={comment.status === 'resolved'}
      onClick={onSelect}
    >
      <div className="sessivra-doc-card-head">
        <span className="sessivra-doc-card-author">
          <span className="sessivra-doc-avatar" data-author={comment.author}>
            {comment.author === 'assistant' ? 'AI' : '我'}
          </span>
          <span>{comment.author === 'assistant' ? 'AI 助手' : '我'}</span>
          <span className="sessivra-doc-card-time">{formatTime(comment.createdAt)}</span>
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          <DocTooltip label={comment.status === 'resolved' ? '重新打开批注' : '标记已解决'} side="top">
            <button
              id={`sessivra-cmt-resolve-${comment.id}`}
              type="button"
              className="sessivra-doc-block-btn"
              aria-label={comment.status === 'resolved' ? '重新打开批注' : '标记已解决'}
              onClick={e => {
                e.stopPropagation();
                onToggleResolve();
              }}
            >
              {comment.status === 'resolved' ? <DocIcons.reopen size={13} /> : <DocIcons.check size={13} />}
            </button>
          </DocTooltip>
          <DocTooltip label="删除批注" side="top">
            <button
              id={`sessivra-cmt-del-${comment.id}`}
              type="button"
              className="sessivra-doc-block-btn"
              aria-label="删除批注"
              onClick={e => {
                e.stopPropagation();
                onDelete();
              }}
            >
              <DocIcons.trash size={13} />
            </button>
          </DocTooltip>
        </span>
      </div>

      <div className="sessivra-doc-card-quote" title={comment.quote}>
        “{comment.quote}”
      </div>

      <div className="sessivra-doc-card-body">
        {comment.body}
        {comment.pendingForAi && comment.status === 'open' && (
          <div style={{ marginTop: 4 }}>
            <span className="sessivra-doc-pending-pill">已发送给 AI</span>
          </div>
        )}
      </div>

      {comment.replies.length > 0 && (
        <div className="sessivra-doc-replies">
          {comment.replies.map(reply => (
            <div key={reply.id} className="sessivra-doc-reply">
              <div className="sessivra-doc-reply-meta">
                <span>{reply.author === 'assistant' ? 'AI 助手' : '我'}</span>
                <span className="sessivra-doc-card-time">{formatTime(reply.createdAt)}</span>
              </div>
              <div>{reply.body}</div>
            </div>
          ))}
        </div>
      )}

      {comment.status === 'open' && (
        <div className="sessivra-doc-reply-box" onClick={e => e.stopPropagation()}>
          <textarea
            aria-label="回复批注"
            placeholder="输入回复或修改要求…"
            value={replyText}
            onChange={e => setReplyText(e.target.value)}
            onKeyDown={e => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void submit();
              }
            }}
          />
          <div className="sessivra-doc-reply-foot">
            <label className="sessivra-doc-send-toggle">
              <input type="checkbox" checked={sendToAi} onChange={e => setSendToAi(e.target.checked)} />
              <span>发送给 AI</span>
            </label>
            <DocTooltip label={sendToAi ? '发送回复给 AI' : '保存回复'} side="top">
              <button
                id={`sessivra-cmt-send-${comment.id}`}
                type="button"
                className="sessivra-doc-send-btn"
                aria-label="发送回复"
                disabled={!replyText.trim() || submitting}
                onClick={() => void submit()}
              >
                <DocIcons.sendUp size={13} />
              </button>
            </DocTooltip>
          </div>
        </div>
      )}
    </article>
  );
}

function SuggestionCard({
  suggestion,
  onDecide,
}: {
  suggestion: DocSuggestion;
  onDecide(decision: 'accept' | 'reject'): void;
}) {
  return (
    <article
      className="sessivra-doc-card"
      data-doc-suggestion-card={suggestion.id}
      data-resolved={suggestion.status !== 'pending'}
    >
      <div className="sessivra-doc-card-head">
        <span className="sessivra-doc-card-author">
          <span className="sessivra-doc-avatar" data-author={suggestion.author}>
            {suggestion.author === 'assistant' ? 'AI' : '我'}
          </span>
          <span>{suggestion.author === 'assistant' ? 'AI 建议' : '我的建议'}</span>
          {suggestion.cellRef && (
            <span
              className="sessivra-sheet-ref-badge"
              style={{ height: 18, minWidth: 26, padding: '0 5px', fontSize: 10.5 }}
            >
              {suggestion.cellRef}
            </span>
          )}
          <span className="sessivra-doc-card-time">{formatTime(suggestion.createdAt)}</span>
        </span>
        {suggestion.status !== 'pending' && (
          <span style={{ fontSize: 11, color: 'var(--dsw-alias-label-secondary,#6b7280)' }}>
            {suggestion.status === 'accepted' ? '已接受' : '已拒绝'}
          </span>
        )}
      </div>
      {suggestion.reason && (
        <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary,#4b5563)', marginBottom: 6 }}>
          {suggestion.reason}
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
        <div>
          <span className="sessivra-doc-diff-del">{suggestion.oldText || '（空单元格）'}</span>
        </div>
        <div>
          <span className="sessivra-doc-diff-ins">
            {suggestion.newText || (suggestion.cellRef ? '（清空单元格）' : '（删除此段）')}
          </span>
        </div>
      </div>
      {suggestion.status === 'pending' && (
        <div className="sessivra-doc-sug-actions">
          <DocTooltip label="接受修订建议" side="top">
            <button
              id={`sessivra-sug-accept-${suggestion.id}`}
              type="button"
              className="sessivra-doc-icon-btn sessivra-doc-btn-accept"
              aria-label="接受修订建议"
              onClick={() => onDecide('accept')}
            >
              <DocIcons.check size={14} />
            </button>
          </DocTooltip>
          <DocTooltip label="拒绝修订建议" side="top">
            <button
              id={`sessivra-sug-reject-${suggestion.id}`}
              type="button"
              className="sessivra-doc-icon-btn sessivra-doc-btn-reject"
              aria-label="拒绝修订建议"
              onClick={() => onDecide('reject')}
            >
              <DocIcons.close size={14} />
            </button>
          </DocTooltip>
        </div>
      )}
    </article>
  );
}

function HistoryCard({
  snapshot,
  currentContent,
  activeTabId,
  expanded,
  onToggle,
  onRestore,
}: {
  snapshot: DocVersionSnapshot;
  currentContent: string;
  activeTabId?: string;
  expanded: boolean;
  onToggle(): void;
  onRestore(): void;
}) {
  const snapContent = useMemo(() => {
    if (activeTabId && snapshot.tabs?.length) {
      return snapshot.tabs.find(t => t.id === activeTabId)?.content ?? snapshot.content;
    }
    return snapshot.content;
  }, [snapshot, activeTabId]);

  const diffLines = useMemo(
    () => (expanded ? computeLineDiff(snapContent, currentContent) : []),
    [expanded, snapContent, currentContent],
  );

  return (
    <article className="sessivra-doc-card" data-doc-history-rev={snapshot.revision}>
      <div className="sessivra-doc-card-head" style={{ cursor: 'pointer' }} onClick={onToggle}>
        <span className="sessivra-doc-card-author">
          <span className="sessivra-doc-avatar" data-author={snapshot.author}>
            {snapshot.author === 'assistant' ? 'AI' : '我'}
          </span>
          <span>v{snapshot.revision}</span>
          <span className="sessivra-doc-card-time">{formatTime(snapshot.createdAt)}</span>
        </span>
        <DocTooltip label={expanded ? '收起版本差异' : '对比此版本与当前版本'} side="left">
          <button
            id={`sessivra-history-diff-v${snapshot.revision}`}
            type="button"
            className="sessivra-doc-block-btn"
            aria-label={`对比版本 v${snapshot.revision}`}
            onClick={e => {
              e.stopPropagation();
              onToggle();
            }}
          >
            <DocIcons.diffCompare size={14} />
          </button>
        </DocTooltip>
      </div>
      <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary,#4b5563)' }}>
        {snapshot.summary || snapshot.title}
      </div>
      {expanded && (
        <>
          <div className="sessivra-doc-history-diff" aria-label={`v${snapshot.revision} 与当前版本差异`}>
            {diffLines.map((line, idx) => (
              <div key={idx} className="sessivra-doc-diff-line" data-kind={line.kind}>
                {line.kind === 'added' ? `+ ${line.text}` : line.kind === 'removed' ? `- ${line.text}` : `  ${line.text}`}
              </div>
            ))}
          </div>
          <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
            <DocTooltip label={`恢复到版本 v${snapshot.revision}`} side="left">
              <button
                id={`sessivra-history-restore-v${snapshot.revision}`}
                type="button"
                className="sessivra-doc-icon-btn"
                aria-label={`恢复到版本 v${snapshot.revision}`}
                onClick={onRestore}
              >
                <DocIcons.restore size={14} />
              </button>
            </DocTooltip>
          </div>
        </>
      )}
    </article>
  );
}

export interface DocPaneProps {
  store: DocStore;
  Menu: typeof HostMenu;
  style: React.CSSProperties;
  sendToSession(sessionId: string, prompt: string): Promise<boolean>;
}

const modeLabels: Record<DocEditorMode, string> = {
  rich: '富文本编辑',
  suggest: '修订建议',
  review: '阅读批注',
  source: 'Markdown 源码',
};

export function DocPane({ store, Menu, style, sendToSession }: DocPaneProps) {
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const doc = snap.activeDoc;
  const activeTab = useMemo(() => {
    if (!doc?.tabs?.length) return undefined;
    return doc.tabs.find(t => t.id === snap.activeTabId) ?? doc.tabs[0];
  }, [doc?.tabs, snap.activeTabId]);
  const docContent = activeTab ? activeTab.content : doc?.content ?? '';
  const activeKind: DocKind = resolveDocKind(doc, activeTab?.id);

  const [localTitle, setLocalTitle] = useState(doc?.title ?? '');
  const [localContent, setLocalContent] = useState(docContent);
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const [docMenuOpen, setDocMenuOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const [showDecidedSuggestions, setShowDecidedSuggestions] = useState(false);
  const [showOutline, setShowOutline] = useState(false);
  const [activeOutlineBlock, setActiveOutlineBlock] = useState<number | undefined>();
  const [expandedHistoryRev, setExpandedHistoryRev] = useState<number | undefined>();

  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);
  const [renamingTabTitle, setRenamingTabTitle] = useState('');
  const [addingTab, setAddingTab] = useState(false);
  const [newTabTitle, setNewTabTitle] = useState('');
  const [newTabKind, setNewTabKind] = useState<'doc' | 'sheet' | 'board'>('doc');

  const [selectionBar, setSelectionBar] = useState<{ quote: string; top: number; left: number } | null>(null);
  const [composer, setComposer] = useState<{
    kind: 'comment' | 'ask';
    quote: string;
    anchor?: DocCommentAnchor;
    text: string;
    sendToAi: boolean;
  } | null>(null);
  const [workspaceModal, setWorkspaceModal] = useState<'import' | 'save' | null>(null);
  const [workspacePathInput, setWorkspacePathInput] = useState('');
  const [imageModal, setImageModal] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [imageError, setImageError] = useState('');

  useEffect(() => {
    dirtyRef.current = false;
    setLocalTitle(doc?.title ?? '');
    setLocalContent(docContent);
    setSelectionBar(null);
  }, [doc?.id, doc?.revision, activeTab?.id]);

  useEffect(() => () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
  }, []);

  useEffect(() => {
    if (!snap.notice || snap.error) return;
    const timer = setTimeout(() => {
      store.clearNotice();
    }, 3500);
    (timer as unknown as { unref?: () => void }).unref?.();
    return () => clearTimeout(timer);
  }, [snap.notice, snap.error, store]);

  const scheduleSave = (nextTitle: string, nextContent: string) => {
    dirtyRef.current = true;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      dirtyRef.current = false;
      void store.saveDoc({
        title: nextTitle.trim() || '未命名文档',
        content: nextContent,
        ...(activeTab ? { tabId: activeTab.id } : {}),
      });
    }, 500);
  };

  const handleTitleChange = (value: string) => {
    setLocalTitle(value);
    scheduleSave(value, localContent);
  };

  const handleContentChange = (value: string, options?: { rowRemap?: number[]; summary?: string }) => {
    setLocalContent(value);
    if (options?.rowRemap?.length) {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = undefined;
      }
      dirtyRef.current = false;
      void store.saveDoc({
        title: localTitle.trim() || '未命名文档',
        content: value,
        ...(activeTab ? { tabId: activeTab.id } : {}),
        rowRemap: options.rowRemap,
        ...(options.summary ? { summary: options.summary } : {}),
      });
      return;
    }
    scheduleSave(localTitle, value);
  };

  const insertSnippet = (snippet: string) => {
    const trimmed = localContent.trimEnd();
    const next = trimmed ? `${trimmed}\n\n${snippet}` : snippet;
    handleContentChange(next);
  };

  const primaryTabId = doc?.tabs?.[0]?.id;
  const tabComments = useMemo(
    () => (doc?.comments ?? []).filter(c => !activeTab || (c.tabId ?? primaryTabId) === activeTab.id),
    [doc?.comments, activeTab, primaryTabId],
  );
  const openComments = useMemo(() => tabComments.filter(c => c.status === 'open'), [tabComments]);
  const visibleComments = useMemo(
    () => (showResolved ? tabComments : openComments),
    [tabComments, openComments, showResolved],
  );

  const tabSuggestions = useMemo(
    () => (doc?.suggestions ?? []).filter(s => !activeTab || (s.tabId ?? primaryTabId) === activeTab.id),
    [doc?.suggestions, activeTab, primaryTabId],
  );
  const pendingSuggestions = useMemo(
    () => tabSuggestions.filter(s => s.status === 'pending'),
    [tabSuggestions],
  );
  const visibleSuggestions = useMemo(
    () => (showDecidedSuggestions ? tabSuggestions : pendingSuggestions),
    [tabSuggestions, pendingSuggestions, showDecidedSuggestions],
  );

  const historyList = useMemo(
    () => [...(doc?.history ?? [])].sort((a, b) => b.revision - a.revision),
    [doc?.history],
  );

  const outline = useMemo(() => extractDocOutline(localContent), [localContent]);

  const jumpToBlock = (blockIndex: number) => {
    setActiveOutlineBlock(blockIndex);
    const target = scrollRef.current?.querySelector<HTMLElement>(`[data-doc-block-index="${blockIndex}"]`);
    target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  const handleMouseUpInDoc = () => {
    if (activeKind !== 'doc') {
      setSelectionBar(null);
      return;
    }
    const sel = window.getSelection?.();
    const container = scrollRef.current;
    if (!sel || !container || sel.isCollapsed) {
      setSelectionBar(null);
      return;
    }
    const text = sel.toString().trim();
    if (!text || text.length < 2) {
      setSelectionBar(null);
      return;
    }
    if (!sel.anchorNode || !container.contains(sel.anchorNode)) {
      setSelectionBar(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    const hostRect = container.getBoundingClientRect();
    setSelectionBar({
      quote: text.slice(0, 600),
      top: Math.max(8, rect.top - hostRect.top + container.scrollTop - 38),
      left: Math.max(12, Math.min(hostRect.width - 170, rect.left - hostRect.left)),
    });
  };

  const dispatchFeedback = async (prompt: string) => {
    if (!snap.sessionId) return;
    const ok = await sendToSession(snap.sessionId, prompt);
    if (!ok) {
      await store.refresh(snap.sessionId, { autoOpen: false });
    }
  };

  const submitComposer = async () => {
    if (!composer || !doc) return;
    const text = composer.text.trim();
    if (!text) return;
    if (composer.kind === 'comment') {
      const quote = composer.quote || doc.title;
      const created = await store.addComment({
        quote,
        ...(composer.anchor ? { anchor: composer.anchor } : {}),
        body: text,
        sendToAi: composer.sendToAi,
      });
      setComposer(null);
      setSelectionBar(null);
      if (created && composer.sendToAi) {
        await dispatchFeedback(
          buildAiFeedbackPrompt({
            docId: doc.id,
            title: doc.title,
            kind: activeKind,
            tabId: activeTab?.id,
            anchorRef: composer.anchor?.ref,
            commentId: created.comment.id,
            quote,
            userMessage: text,
          }),
        );
      }
      return;
    }
    const suggestHint =
      activeKind === 'doc' && snap.mode === 'suggest'
        ? '\n（当前处于修订建议模式，请使用 doc_suggest 提出修改建议供我逐条接受或拒绝。）'
        : '';
    const prompt = buildAiFeedbackPrompt({
      docId: doc.id,
      title: doc.title,
      kind: activeKind,
      tabId: activeTab?.id,
      anchorRef: composer.anchor?.ref,
      quote: composer.quote || undefined,
      userMessage: `${text}${suggestHint}`,
    });
    setComposer(null);
    setSelectionBar(null);
    await dispatchFeedback(prompt);
  };

  const handleReplyComment = async (comment: DocComment, body: string, sendToAi: boolean) => {
    if (!doc) return;
    const res = await store.replyComment({ commentId: comment.id, body, sendToAi });
    if (res && sendToAi) {
      await dispatchFeedback(
        buildAiFeedbackPrompt({
          docId: doc.id,
          title: doc.title,
          kind: activeKind,
          tabId: activeTab?.id,
          anchorRef: comment.anchor?.ref,
          commentId: comment.id,
          quote: comment.quote,
          userMessage: body,
        }),
      );
    }
  };

  const openWorkspaceDialog = async (kind: 'import' | 'save') => {
    dismissAllDocTooltips();
    setWorkspaceModal(kind);
    if (kind === 'save') {
      const defaultExt = activeKind === 'sheet' ? '.csv' : activeKind === 'board' ? '.svg' : '.md';
      const fallback = sanitizeFileName(
        localTitle || (activeKind === 'sheet' ? 'sheet' : activeKind === 'board' ? 'board' : 'document'),
        defaultExt,
      );
      setWorkspacePathInput(doc?.sourcePath && doc.sourcePath.endsWith(defaultExt) ? doc.sourcePath : fallback);
    } else {
      setWorkspacePathInput('');
    }
    await store.loadWorkspaceFiles();
  };

  const confirmWorkspaceDialog = async () => {
    const target = workspacePathInput.trim();
    if (!target) return;
    if (workspaceModal === 'import') {
      const imported = await store.importWorkspaceFile(target);
      if (imported) setWorkspaceModal(null);
    } else if (workspaceModal === 'save') {
      const saved = await store.saveWorkspaceFile(target);
      if (saved) setWorkspaceModal(null);
    }
  };

  const handlePickImageFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 150_000) {
      setImageError('图片文件不能超过 150KB（或请直接填写 https:// 图片链接）');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!isSafeImageSrc(dataUrl)) {
        setImageError('仅支持 PNG / JPEG / GIF / WebP 格式图片');
        return;
      }
      setImageError('');
      setImageUrl(dataUrl);
      if (!imageAlt) setImageAlt(file.name.replace(/\.[^.]+$/, ''));
    };
    reader.readAsDataURL(file);
  };

  const confirmInsertImage = () => {
    const trimmed = imageUrl.trim();
    if (!isSafeImageSrc(trimmed)) {
      setImageError('请输入有效的 https:// 图片地址或选择本地 PNG/JPEG/GIF/WebP 图片');
      return;
    }
    insertSnippet(`![${imageAlt.trim()}](${trimmed})`);
    setImageModal(false);
    setImageUrl('');
    setImageAlt('');
    setImageError('');
  };

  const docMenuItems = [
    ...snap.docs.map(item => {
      const prefix = item.kind === 'sheet' ? '⊞ ' : item.kind === 'board' ? '⬡ ' : '';
      return {
        id: `doc:${item.id}`,
        label: item.openComments > 0 ? `${prefix}${item.title} (${item.openComments})` : `${prefix}${item.title}`,
        icon: item.id === snap.activeDocId ? <span>✓</span> : <span />,
      };
    }),
    { id: 'action:new-doc', label: '+ 新建协作文档' },
    { id: 'action:new-sheet', label: '+ 新建协作表格' },
    { id: 'action:new-board', label: '+ 新建协作白板' },
    ...(doc
      ? [
          { id: 'action:add-doc-tab', label: '+ 添加文档页签' },
          { id: 'action:add-sheet-tab', label: '+ 添加表格页签' },
          { id: 'action:add-board-tab', label: '+ 添加白板页签' },
        ]
      : []),
    { id: 'action:import', label: '从工作区导入 (.md / .csv / .mmd)' },
    ...(doc ? [{ id: 'action:delete', label: '删除当前文档' }] : []),
  ];

  const activeModeLabels: Partial<Record<DocEditorMode, string>> =
    activeKind === 'sheet'
      ? { rich: '表格编辑', suggest: '修订建议', review: '阅读批注', source: 'JSON 源码' }
      : activeKind === 'board'
        ? { rich: '白板编辑', review: '阅读批注', source: 'JSON 源码' }
        : modeLabels;

  const uniqueConvertedTabTitle = (baseTitle: string) => {
    const existingTitles = new Set((doc?.tabs ?? []).map(t => t.title.trim()));
    if (!existingTitles.has(baseTitle)) return baseTitle;
    let suffix = 2;
    while (existingTitles.has(`${baseTitle} (${suffix})`)) suffix += 1;
    return `${baseTitle} (${suffix})`;
  };

  const exportItems =
    activeKind === 'sheet'
      ? [
          { id: 'copy-csv', label: '复制 CSV' },
          { id: 'copy-sheet-md', label: '复制 Markdown 表格' },
          { id: 'download-csv', label: '下载 .csv 文件' },
          { id: 'download-sheet-md', label: '下载 .md 表格' },
          { id: 'save-workspace', label: '保存到工作区文件…' },
        ]
      : activeKind === 'board'
        ? [
            { id: 'copy-board-mermaid', label: '复制 Mermaid 流程图' },
            { id: 'download-board-svg', label: '下载 .svg 矢量图' },
            { id: 'download-board-mmd', label: '下载 .mmd (Mermaid)' },
            { id: 'download-board-md', label: '下载 .md 概览文档' },
            { id: 'save-workspace', label: '保存到工作区文件…' },
          ]
        : [
            { id: 'copy-md', label: '复制 Markdown' },
            { id: 'download-md', label: '下载 .md 文件' },
            { id: 'download-html', label: '导出 HTML（可打印 PDF）' },
            { id: 'save-workspace', label: '保存到工作区文件…' },
          ];

  const confirmAddTab = () => {
    const name = newTabTitle.trim();
    setAddingTab(false);
    if (!name) return;
    if (newTabKind === 'sheet') {
      void store.addTab(name, '', 'sheet');
    } else if (newTabKind === 'board') {
      void store.addTab(name, '', 'board');
    } else {
      void store.addTab(name, `## ${name}\n\n在这里撰写内容…`, 'doc');
    }
  };

  const totalPendingBadge = openComments.length + pendingSuggestions.length;

  return (
    <aside
      className="sessivra-doc-pane"
      data-sessivra-doc-pane="true"
      data-fullscreen={snap.fullscreen}
      style={style}
      aria-label="Sessivra 协作文档"
    >
      <style>{docPaneStyles}</style>

      {/* Top Bar — No Share button */}
      <header className="sessivra-doc-topbar">
        <div className="sessivra-doc-topbar-left">
          {doc && activeKind === 'doc' && (
            <DocTooltip label={showOutline ? '收起目录大纲' : '展开目录大纲'} side="bottom">
              <button
                id="sessivra-doc-outline-toggle"
                type="button"
                className="sessivra-doc-icon-btn"
                data-sessivra-outline-toggle="true"
                data-active={showOutline}
                aria-label={showOutline ? '收起目录大纲' : '展开目录大纲'}
                onClick={() => setShowOutline(prev => !prev)}
              >
                <DocIcons.outline size={15} />
              </button>
            </DocTooltip>
          )}
          <Menu
            open={docMenuOpen}
            portal
            autoFocus={canStealDomFocus()}
            align="start"
            onClose={() => setDocMenuOpen(false)}
            anchor={
              <DocTooltip label="切换、新建或导入协作文档" side="bottom" disabled={docMenuOpen}>
                <button
                  id="sessivra-doc-switcher"
                  type="button"
                  className="sessivra-doc-switcher"
                  aria-label="切换协作文档"
                  onClick={() => {
                    dismissAllDocTooltips();
                    setDocMenuOpen(!docMenuOpen);
                  }}
                >
                  {doc ? (
                    activeKind === 'sheet' ? (
                      <DocIcons.sheet size={14} />
                    ) : activeKind === 'board' ? (
                      <DocIcons.board size={14} />
                    ) : (
                      <DocIcons.doc size={14} />
                    )
                  ) : (
                    <DocIcons.doc size={14} />
                  )}
                  <span className="sessivra-doc-switcher-title">
                    {doc ? doc.title : '协作文档'}
                  </span>
                  <DocIcons.chevronDown size={11} />
                </button>
              </DocTooltip>
            }
            items={docMenuItems}
            onSelect={selected => {
              setDocMenuOpen(false);
              if (selected === 'action:new-doc') {
                void store.createDoc('未命名方案文档', '## 背景与目标\n\n在这里撰写方案要点…', 'doc');
              } else if (selected === 'action:new-sheet') {
                void store.createDoc('未命名协作表格', '', 'sheet');
              } else if (selected === 'action:new-board') {
                void store.createDoc('未命名协作白板', '', 'board');
              } else if (selected === 'action:add-doc-tab') {
                setNewTabKind('doc');
                setAddingTab(true);
                setNewTabTitle('');
              } else if (selected === 'action:add-sheet-tab') {
                setNewTabKind('sheet');
                setAddingTab(true);
                setNewTabTitle('');
              } else if (selected === 'action:add-board-tab') {
                setNewTabKind('board');
                setAddingTab(true);
                setNewTabTitle('');
              } else if (selected === 'action:import') {
                void openWorkspaceDialog('import');
              } else if (selected === 'action:delete' && doc) {
                void store.removeDoc(doc.id);
              } else if (selected.startsWith('doc:')) {
                void store.selectDoc(selected.slice(4));
              }
            }}
          />
        </div>

        <div className="sessivra-doc-topbar-right">
          {doc && (
            <>
              <Menu
                open={modeMenuOpen}
                portal
                autoFocus={canStealDomFocus()}
                align="end"
                onClose={() => setModeMenuOpen(false)}
                anchor={
                  <DocTooltip
                    label={`切换编辑模式（当前：${activeModeLabels[snap.mode] ?? (activeKind === 'sheet' ? '表格编辑' : activeKind === 'board' ? '白板编辑' : modeLabels[snap.mode])}）`}
                    side="bottom"
                    disabled={modeMenuOpen}
                  >
                    <button
                      id="sessivra-doc-mode-btn"
                      type="button"
                      className="sessivra-doc-icon-pill"
                      data-active={(activeKind === 'doc' || activeKind === 'sheet') && snap.mode === 'suggest'}
                      aria-label="切换编辑模式"
                      onClick={() => {
                        dismissAllDocTooltips();
                        setModeMenuOpen(!modeMenuOpen);
                      }}
                    >
                      {snap.mode === 'suggest' && (activeKind === 'doc' || activeKind === 'sheet') ? (
                        <DocIcons.modeSuggest size={14} />
                      ) : snap.mode === 'review' ? (
                        <DocIcons.modeReview size={14} />
                      ) : snap.mode === 'source' ? (
                        <DocIcons.modeSource size={14} />
                      ) : (
                        <DocIcons.modeRich size={14} />
                      )}
                      <DocIcons.chevronDown size={11} />
                    </button>
                  </DocTooltip>
                }
                items={(Object.keys(activeModeLabels) as DocEditorMode[]).map(m => ({
                  id: m,
                  label: activeModeLabels[m]!,
                  icon: m === snap.mode ? <DocIcons.check size={13} /> : <span />,
                }))}
                onSelect={id => {
                  setModeMenuOpen(false);
                  store.setMode(id as DocEditorMode);
                }}
              />

              <Menu
                open={exportMenuOpen}
                portal
                autoFocus={canStealDomFocus()}
                align="end"
                onClose={() => setExportMenuOpen(false)}
                anchor={
                  <DocTooltip label="导出或保存到工作区" side="bottom" disabled={exportMenuOpen}>
                    <button
                      id="sessivra-doc-export-btn"
                      type="button"
                      className="sessivra-doc-icon-pill"
                      aria-label="导出或保存文档"
                      onClick={() => {
                        dismissAllDocTooltips();
                        setExportMenuOpen(!exportMenuOpen);
                      }}
                    >
                      <DocIcons.exportFile size={14} />
                      <DocIcons.chevronDown size={11} />
                    </button>
                  </DocTooltip>
                }
                items={exportItems}
                onSelect={id => {
                  setExportMenuOpen(false);
                  if (activeKind === 'sheet') {
                    const sheet = parseSheetContent(localContent);
                    const evaluated = evaluateSheet(sheet);
                    if (id === 'copy-csv') {
                      void navigator.clipboard?.writeText(sheetToCsv(sheet, evaluated));
                    } else if (id === 'copy-sheet-md') {
                      void navigator.clipboard?.writeText(sheetToMarkdownTable(sheet, evaluated));
                    } else if (id === 'download-csv') {
                      downloadTextFile(sanitizeFileName(localTitle, '.csv'), sheetToCsv(sheet, evaluated), 'text/csv;charset=utf-8');
                    } else if (id === 'download-sheet-md') {
                      downloadTextFile(
                        sanitizeFileName(localTitle, '.md'),
                        `# ${localTitle}\n\n${sheetToMarkdownTable(sheet, evaluated)}\n`,
                        'text/markdown;charset=utf-8',
                      );
                    } else if (id === 'save-workspace') {
                      void openWorkspaceDialog('save');
                    }
                    return;
                  }
                  if (activeKind === 'board') {
                    const board = parseBoardContent(localContent);
                    if (id === 'copy-board-mermaid') {
                      void navigator.clipboard?.writeText(boardToMermaid(board));
                    } else if (id === 'download-board-svg') {
                      downloadTextFile(
                        sanitizeFileName(localTitle, '.svg'),
                        boardToSvg(board, { title: localTitle }),
                        'image/svg+xml;charset=utf-8',
                      );
                    } else if (id === 'download-board-mmd') {
                      downloadTextFile(sanitizeFileName(localTitle, '.mmd'), `${boardToMermaid(board)}\n`, 'text/plain;charset=utf-8');
                    } else if (id === 'download-board-md') {
                      downloadTextFile(
                        sanitizeFileName(localTitle, '.md'),
                        `# ${localTitle}\n\n${boardToMarkdownSummary(board)}\n`,
                        'text/markdown;charset=utf-8',
                      );
                    } else if (id === 'save-workspace') {
                      void openWorkspaceDialog('save');
                    }
                    return;
                  }
                  if (id === 'copy-md') {
                    void navigator.clipboard?.writeText(localContent);
                  } else if (id === 'download-md') {
                    downloadTextFile(sanitizeFileName(localTitle, '.md'), localContent, 'text/markdown;charset=utf-8');
                  } else if (id === 'download-html') {
                    downloadTextFile(
                      sanitizeFileName(localTitle, '.html'),
                      renderDocHtmlExport(localTitle, localContent),
                      'text/html;charset=utf-8',
                    );
                  } else if (id === 'save-workspace') {
                    void openWorkspaceDialog('save');
                  }
                }}
              />

              <DocTooltip label="查看版本历史" side="bottom">
                <button
                  id="sessivra-doc-history-btn"
                  type="button"
                  className="sessivra-doc-icon-btn"
                  data-active={snap.showComments && snap.rightPanel === 'history'}
                  aria-label="查看版本历史"
                  onClick={() => {
                    if (snap.showComments && snap.rightPanel === 'history') {
                      store.setShowComments(false);
                    } else {
                      store.setRightPanel('history');
                    }
                  }}
                >
                  <DocIcons.history size={15} />
                </button>
              </DocTooltip>

              <DocTooltip label="批注与修订审阅栏" side="bottom">
                <button
                  id="sessivra-doc-review-btn"
                  type="button"
                  className="sessivra-doc-icon-pill"
                  data-active={snap.showComments && snap.rightPanel !== 'history'}
                  aria-label="切换批注与修订栏"
                  onClick={() => {
                    if (snap.showComments && snap.rightPanel !== 'history') {
                      store.setShowComments(false);
                    } else {
                      store.setRightPanel(pendingSuggestions.length > 0 && openComments.length === 0 ? 'suggestions' : 'comments');
                    }
                  }}
                >
                  <DocIcons.review size={14} />
                  {totalPendingBadge > 0 && <span className="sessivra-doc-badge">{totalPendingBadge}</span>}
                </button>
              </DocTooltip>
            </>
          )}

          <DocTooltip label={snap.fullscreen ? '还原分屏' : '全屏展开'} side="bottom">
            <button
              id="sessivra-doc-fullscreen-btn"
              type="button"
              className="sessivra-doc-icon-btn"
              aria-label={snap.fullscreen ? '还原分屏' : '全屏展开'}
              onClick={() => store.setFullscreen(!snap.fullscreen)}
            >
              {snap.fullscreen ? <DocIcons.compress size={15} /> : <DocIcons.expand size={15} />}
            </button>
          </DocTooltip>
          <DocTooltip label="关闭文档面板" side="bottom">
            <button
              id="sessivra-doc-close-btn"
              type="button"
              className="sessivra-doc-icon-btn"
              aria-label="关闭文档面板"
              onClick={() => store.setOpen(false)}
            >
              <DocIcons.close size={15} />
            </button>
          </DocTooltip>
        </div>
      </header>

      {/* Document Tabs Bar */}
      {doc && ((doc.tabs && doc.tabs.length > 0) || addingTab) && (
        <div className="sessivra-doc-tabs" data-sessivra-doc-tabs="true" role="tablist" aria-label="文档页签">
          {(doc.tabs ?? []).map(tab => {
            const isActive = activeTab?.id === tab.id;
            const tabKind = tab.kind ?? doc.kind ?? 'doc';
            if (renamingTabId === tab.id) {
              return (
                <input
                  key={tab.id}
                  className="sessivra-doc-edit-input"
                  style={{ width: 120, height: 24, padding: '2px 6px', fontSize: 12 }}
                  autoFocus={canStealDomFocus()}
                  value={renamingTabTitle}
                  onChange={e => setRenamingTabTitle(e.target.value)}
                  onBlur={() => {
                    const next = renamingTabTitle.trim();
                    setRenamingTabId(null);
                    if (next && next !== tab.title) void store.renameTab(tab.id, next);
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      const next = renamingTabTitle.trim();
                      setRenamingTabId(null);
                      if (next && next !== tab.title) void store.renameTab(tab.id, next);
                    } else if (e.key === 'Escape') {
                      setRenamingTabId(null);
                    }
                  }}
                />
              );
            }
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                className="sessivra-doc-tab"
                data-active={isActive}
                data-doc-tab-id={tab.id}
                onClick={() => store.selectTab(tab.id)}
                onDoubleClick={() => {
                  setRenamingTabId(tab.id);
                  setRenamingTabTitle(tab.title);
                }}
                title="点击切换，双击重命名"
              >
                <DocTooltip label="双击重命名或切换页签" side="bottom">
                  <button
                    id={`sessivra-tab-select-${tab.id}`}
                    type="button"
                    className="sessivra-doc-tab-trigger"
                    aria-label={`切换页签 ${tab.title}`}
                    onClick={e => {
                      e.stopPropagation();
                      store.selectTab(tab.id);
                    }}
                  >
                    {tabKind === 'sheet' ? (
                      <DocIcons.sheet size={13} />
                    ) : tabKind === 'board' ? (
                      <DocIcons.board size={13} />
                    ) : (
                      <DocIcons.doc size={13} />
                    )}
                    <span>{tab.title}</span>
                  </button>
                </DocTooltip>
                {(doc.tabs?.length ?? 0) > 1 && (
                  <DocTooltip label={`删除页签 ${tab.title}`} side="bottom">
                    <button
                      id={`sessivra-tab-close-${tab.id}`}
                      type="button"
                      className="sessivra-doc-tab-close"
                      aria-label={`删除页签 ${tab.title}`}
                      onClick={e => {
                        e.stopPropagation();
                        void store.removeTab(tab.id);
                      }}
                    >
                      <DocIcons.close size={11} />
                    </button>
                  </DocTooltip>
                )}
              </div>
            );
          })}
          {addingTab ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <select
                id="sessivra-new-tab-kind"
                className="sessivra-sheet-select"
                aria-label="新页签类型"
                style={{ height: 24 }}
                value={newTabKind}
                onChange={e => setNewTabKind(e.target.value as 'doc' | 'sheet' | 'board')}
              >
                <option value="doc">文档</option>
                <option value="sheet">表格</option>
                <option value="board">白板</option>
              </select>
              <input
                id="sessivra-new-tab-name"
                className="sessivra-doc-edit-input"
                aria-label="新页签名称"
                placeholder="页签名称，回车确认"
                style={{ width: 130, height: 24, padding: '2px 6px', fontSize: 12 }}
                autoFocus={canStealDomFocus()}
                value={newTabTitle}
                onChange={e => setNewTabTitle(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    confirmAddTab();
                  } else if (e.key === 'Escape') {
                    setAddingTab(false);
                  }
                }}
              />
              <DocTooltip label="确认添加页签" side="bottom">
                <button id="sessivra-new-tab-confirm" type="button" className="sessivra-doc-icon-btn" style={{ width: 22, height: 22 }} aria-label="确认添加页签" onClick={confirmAddTab}>
                  <DocIcons.check size={13} />
                </button>
              </DocTooltip>
              <DocTooltip label="取消新增页签" side="bottom">
                <button id="sessivra-new-tab-cancel" type="button" className="sessivra-doc-icon-btn" style={{ width: 22, height: 22 }} aria-label="取消新增页签" onClick={() => setAddingTab(false)}>
                  <DocIcons.close size={13} />
                </button>
              </DocTooltip>
            </span>
          ) : (
            <DocTooltip label="添加文档、表格或白板页签" side="bottom">
              <button
                id="sessivra-doc-add-tab"
                type="button"
                className="sessivra-doc-icon-btn"
                style={{ width: 26, height: 24 }}
                aria-label="新增页签"
                onClick={() => {
                  setNewTabKind(activeKind);
                  setAddingTab(true);
                  setNewTabTitle('');
                }}
              >
                <DocIcons.tabPlus size={14} />
              </button>
            </DocTooltip>
          )}
        </div>
      )}

      {/* Error / Notice banner */}
      {(snap.error || snap.notice) && (
        <div className="sessivra-doc-banner" data-tone={snap.error ? 'error' : 'info'} role="status">
          <span>{snap.error ?? snap.notice}</span>
          <span style={{ display: 'inline-flex', gap: 4 }}>
            {snap.error && (
              <DocTooltip label="刷新最新版本" side="bottom">
                <button id="sessivra-doc-refresh-btn" type="button" className="sessivra-doc-icon-btn" aria-label="刷新最新" onClick={() => void store.refresh(snap.sessionId, { autoOpen: false })}>
                  <DocIcons.restore size={13} />
                </button>
              </DocTooltip>
            )}
            <DocTooltip label="关闭提示" side="bottom">
              <button id="sessivra-doc-dismiss-banner" type="button" className="sessivra-doc-icon-btn" aria-label="关闭提示" onClick={() => store.clearNotice()}>
                <DocIcons.close size={13} />
              </button>
            </DocTooltip>
          </span>
        </div>
      )}

      {/* Main Content + Outline + Right Inspector */}
      {!doc ? (
        <div className="sessivra-doc-empty">
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--dsw-alias-label-primary,#1f2328)' }}>
            当前会话还没有协作文档、表格或白板
          </div>
          <div style={{ fontSize: 12.5, maxWidth: 320 }}>
            你可以直接让左侧 AI 帮你起草方案文档、测算表格或架构白板，或者手动新建 / 从工作区导入 .md、.csv、.mmd 文件。
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <DocTooltip label="新建协作文档" side="bottom">
              <button
                id="sessivra-empty-new-doc"
                type="button"
                className="sessivra-doc-empty-btn"
                aria-label="新建协作文档"
                onClick={() => void store.createDoc('未命名方案文档', '## 方案概述\n\n在这里撰写内容…', 'doc')}
              >
                <DocIcons.doc size={18} />
              </button>
            </DocTooltip>
            <DocTooltip label="新建协作表格" side="bottom">
              <button
                id="sessivra-empty-new-sheet"
                type="button"
                className="sessivra-doc-empty-btn"
                aria-label="新建协作表格"
                onClick={() => void store.createDoc('未命名协作表格', '', 'sheet')}
              >
                <DocIcons.sheet size={18} />
              </button>
            </DocTooltip>
            <DocTooltip label="新建协作白板" side="bottom">
              <button
                id="sessivra-empty-new-board"
                type="button"
                className="sessivra-doc-empty-btn"
                aria-label="新建协作白板"
                onClick={() => void store.createDoc('未命名协作白板', '', 'board')}
              >
                <DocIcons.board size={18} />
              </button>
            </DocTooltip>
            <DocTooltip label="从工作区导入 (.md / .csv / .mmd)" side="bottom">
              <button
                id="sessivra-empty-import"
                type="button"
                className="sessivra-doc-empty-btn"
                aria-label="从工作区导入 (.md / .csv / .mmd)"
                onClick={() => void openWorkspaceDialog('import')}
              >
                <DocIcons.importFolder size={18} />
              </button>
            </DocTooltip>
          </div>
        </div>
      ) : (
        <div className="sessivra-doc-body">
          {showOutline && activeKind === 'doc' && (
            <nav className="sessivra-doc-outline" data-sessivra-doc-outline="true" aria-label="文档目录大纲">
              <div className="sessivra-doc-outline-head">
                <span>目录大纲</span>
                <DocTooltip label="收起目录大纲" side="bottom">
                  <button
                    id="sessivra-outline-close"
                    type="button"
                    className="sessivra-doc-icon-btn"
                    style={{ width: 22, height: 22 }}
                    aria-label="收起目录大纲"
                    onClick={() => setShowOutline(false)}
                  >
                    <DocIcons.close size={13} />
                  </button>
                </DocTooltip>
              </div>
              <div className="sessivra-doc-outline-list">
                {outline.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)', padding: '8px 6px' }}>
                    暂无标题。添加 `#` 或 `##` 标题后将自动生成目录。
                  </div>
                ) : (
                  outline.map(item => (
                    <button
                      key={item.blockIndex}
                      type="button"
                      className="sessivra-doc-outline-item"
                      data-active={activeOutlineBlock === item.blockIndex}
                      style={{ paddingLeft: 8 + (item.level - 1) * 12 }}
                      title={item.text}
                      onClick={() => jumpToBlock(item.blockIndex)}
                    >
                      {item.text}
                    </button>
                  ))
                )}
              </div>
            </nav>
          )}

          <div ref={scrollRef} className="sessivra-doc-scroll" onMouseUp={handleMouseUpInDoc}>
            <div className="sessivra-doc-page" style={activeKind === 'sheet' || activeKind === 'board' ? { maxWidth: 1080 } : undefined}>
              <input
                id="sessivra-doc-title-input"
                className="sessivra-doc-title-input"
                aria-label="文档标题"
                value={localTitle}
                onChange={e => handleTitleChange(e.target.value)}
                readOnly={snap.mode === 'review'}
              />
              <div className="sessivra-doc-meta">
                <span>版本 v{doc.revision}</span>
                <span>最近编辑：{doc.lastEditedBy === 'assistant' ? 'AI 助手' : '我'}</span>
                {(activeKind === 'doc' || activeKind === 'sheet') && snap.mode === 'suggest' && (
                  <span style={{ color: '#15803d', fontWeight: 600 }}>
                    {activeKind === 'sheet' ? '修订建议模式：单元格修改将生成待确认建议' : '修订建议模式：编辑将生成待确认建议'}
                  </span>
                )}
                {doc.sourcePath && <span>工作区：{doc.sourcePath}</span>}
                {snap.saving && <span>保存中…</span>}
                {!(doc.tabs && doc.tabs.length > 0) && (
                  <DocTooltip label="添加文档、表格或白板页签" side="bottom">
                    <button
                      id="sessivra-meta-add-tab"
                      type="button"
                      className="sessivra-doc-block-btn"
                      aria-label="添加页签"
                      onClick={() => {
                        setNewTabKind(activeKind);
                        setAddingTab(true);
                        setNewTabTitle('');
                      }}
                    >
                      <DocIcons.tabPlus size={13} />
                    </button>
                  </DocTooltip>
                )}
              </div>

              {activeKind === 'sheet' ? (
                snap.mode === 'source' ? (
                  <textarea
                    className="sessivra-doc-source-area"
                    aria-label="表格 JSON 源码编辑器"
                    value={localContent}
                    onChange={e => handleContentChange(e.target.value)}
                    spellCheck={false}
                  />
                ) : (
                  <DocSheetEditor
                    content={localContent}
                    readOnly={snap.mode === 'review'}
                    suggestMode={snap.mode === 'suggest'}
                    comments={tabComments}
                    suggestions={pendingSuggestions}
                    onSelectComment={id => store.selectComment(id)}
                    onChangeContent={handleContentChange}
                    onProposeCellEdit={(cellRef, oldValue, newValue) => {
                      void store.addSuggestion({
                        cellRef,
                        oldText: oldValue,
                        newText: newValue,
                        reason: '表格修订建议模式编辑',
                      });
                    }}
                    onDecideSuggestion={(id, decision) => {
                      void store.decideSuggestion(id, decision);
                    }}
                    onConvertToDocTab={(sheetData, rangeRef) => {
                      const sourceName = activeTab?.title ?? doc.title;
                      const md = sheetRangeToMarkdownDoc(sheetData, {
                        ...(rangeRef ? { rangeRef } : {}),
                        title: `${sourceName} — 文档摘要`,
                      });
                      const tabTitle = uniqueConvertedTabTitle(`${sourceName}·文档`);
                      void store.addTab(tabTitle, md, 'doc', {
                        notice: `已将${rangeRef ? `选区 ${rangeRef}` : '当前表格'}转为文档页签「${tabTitle}」`,
                      });
                    }}
                    onConvertToBoardTab={(sheetData, rangeRef) => {
                      const sourceName = activeTab?.title ?? doc.title;
                      const boardData = sheetRangeToBoard(sheetData, rangeRef ? { rangeRef } : undefined);
                      const tabTitle = uniqueConvertedTabTitle(`${sourceName}·白板`);
                      void store.addTab(tabTitle, serializeBoardContent(boardData), 'board', {
                        notice: `已将${rangeRef ? `选区 ${rangeRef}` : '当前表格'}转为白板页签「${tabTitle}」`,
                      });
                    }}
                    onRequestComment={(anchorRef, quote) => {
                      setComposer({
                        kind: 'comment',
                        quote,
                        anchor: anchorFromRef(anchorRef),
                        text: '',
                        sendToAi: true,
                      });
                    }}
                    onRequestAskAi={(anchorRef, quote, instruction) => {
                      if (instruction) {
                        const finalInstruction =
                          snap.mode === 'suggest'
                            ? `${instruction}（请使用 doc_suggest 并传入 cellRef 提出单元格修改建议，不要直接覆盖。）`
                            : instruction;
                        void dispatchFeedback(
                          buildAiFeedbackPrompt({
                            docId: doc.id,
                            title: doc.title,
                            kind: 'sheet',
                            tabId: activeTab?.id,
                            anchorRef,
                            quote,
                            userMessage: finalInstruction,
                          }),
                        );
                      } else {
                        setComposer({
                          kind: 'ask',
                          quote,
                          anchor: anchorFromRef(anchorRef),
                          text: '',
                          sendToAi: true,
                        });
                      }
                    }}
                  />
                )
              ) : activeKind === 'board' ? (
                snap.mode === 'source' ? (
                  <textarea
                    className="sessivra-doc-source-area"
                    aria-label="白板 JSON 源码编辑器"
                    value={localContent}
                    onChange={e => handleContentChange(e.target.value)}
                    spellCheck={false}
                  />
                ) : (
                  <DocBoardEditor
                    content={localContent}
                    readOnly={snap.mode === 'review'}
                    comments={tabComments}
                    onSelectComment={id => store.selectComment(id)}
                    onChangeContent={handleContentChange}
                    onConvertToDocTab={(boardData, selectedNodeIds) => {
                      const sourceName = activeTab?.title ?? doc.title;
                      const md = boardNodesToMarkdownDoc(boardData, {
                        selectedNodeIds,
                        title: `${sourceName} — 梳理文档`,
                      });
                      const tabTitle = uniqueConvertedTabTitle(`${sourceName}·文档`);
                      void store.addTab(tabTitle, md, 'doc', {
                        notice: `已将${selectedNodeIds.length ? `选中 ${selectedNodeIds.length} 个节点` : '白板内容'}转为文档页签「${tabTitle}」`,
                      });
                    }}
                    onConvertToSheetTab={(boardData, selectedNodeIds) => {
                      const sourceName = activeTab?.title ?? doc.title;
                      const sheetData = boardNodesToSheet(boardData, { selectedNodeIds });
                      const tabTitle = uniqueConvertedTabTitle(`${sourceName}·表格`);
                      void store.addTab(tabTitle, serializeSheetContent(sheetData), 'sheet', {
                        notice: `已将${selectedNodeIds.length ? `选中 ${selectedNodeIds.length} 个节点` : '白板节点'}转为表格页签「${tabTitle}」`,
                      });
                    }}
                    onRequestComment={(anchorRef, quote) => {
                      setComposer({
                        kind: 'comment',
                        quote,
                        anchor: anchorFromRef(anchorRef),
                        text: '',
                        sendToAi: true,
                      });
                    }}
                    onRequestAskAi={(anchorRef, quote, instruction) => {
                      if (instruction) {
                        void dispatchFeedback(
                          buildAiFeedbackPrompt({
                            docId: doc.id,
                            title: doc.title,
                            kind: 'board',
                            tabId: activeTab?.id,
                            anchorRef,
                            quote,
                            userMessage: instruction,
                          }),
                        );
                      } else {
                        setComposer({
                          kind: 'ask',
                          quote,
                          anchor: anchorFromRef(anchorRef),
                          text: '',
                          sendToAi: true,
                        });
                      }
                    }}
                  />
                )
              ) : (
                <RichDocEditor
                  content={localContent}
                  mode={snap.mode}
                  comments={tabComments}
                  suggestions={pendingSuggestions}
                  selectedCommentId={snap.selectedCommentId}
                  onSelectComment={id => store.selectComment(id)}
                  onChangeContent={handleContentChange}
                  onProposeEdit={(oldText, newText) => {
                    void store.addSuggestion({ oldText, newText, reason: '修订建议模式编辑' });
                  }}
                  onDecideSuggestion={(id, decision) => {
                    void store.decideSuggestion(id, decision);
                  }}
                  onQuickRewrite={(blockText, instruction) => {
                    const finalInstruction =
                      snap.mode === 'suggest'
                        ? `${instruction}（请使用 doc_suggest 提出修改建议，不要直接覆盖原文。）`
                        : instruction;
                    void dispatchFeedback(
                      buildAiFeedbackPrompt({
                        docId: doc.id,
                        title: doc.title,
                        kind: 'doc',
                        tabId: activeTab?.id,
                        quote: blockText,
                        userMessage: finalInstruction,
                      }),
                    );
                  }}
                  onCustomAskBlock={blockText => {
                    setComposer({ kind: 'ask', quote: blockText, text: '', sendToAi: true });
                  }}
                  onConvertMermaidToBoardTab={mermaidCode => {
                    const converted = mermaidCodeToBoard(mermaidCode);
                    if (!converted) {
                      store.setNotice('未能将该 Mermaid 代码块解析为白板节点');
                      return;
                    }
                    const sourceName = activeTab?.title ?? doc.title;
                    const tabTitle = uniqueConvertedTabTitle(`${sourceName}·白板`);
                    void store.addTab(tabTitle, serializeBoardContent(converted), 'board', {
                      notice: `已将该图表转为协作白板页签「${tabTitle}」`,
                    });
                  }}
                  onConvertTableToSheetTab={table => {
                    const sheetData = markdownTableToSheet(table);
                    const sourceName = activeTab?.title ?? doc.title;
                    const tabTitle = uniqueConvertedTabTitle(`${sourceName}·表格`);
                    void store.addTab(tabTitle, serializeSheetContent(sheetData), 'sheet', {
                      notice: `已将该 Markdown 表格转为协作表格页签「${tabTitle}」`,
                    });
                  }}
                />
              )}
            </div>

            {/* Floating Selection Popover */}
            {selectionBar && activeKind === 'doc' && (
              <div
                className="sessivra-doc-selection-bar"
                style={{ top: selectionBar.top, left: selectionBar.left }}
                onMouseDown={e => e.preventDefault()}
              >
                <DocTooltip label="针对选中内容添加批注" side="top">
                  <button
                    id="sessivra-sel-comment"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="批注选中内容"
                    onClick={() => {
                      setComposer({ kind: 'comment', quote: selectionBar.quote, text: '', sendToAi: true });
                      setSelectionBar(null);
                    }}
                  >
                    <DocIcons.comment size={14} />
                  </button>
                </DocTooltip>
                <DocTooltip label="针对选中内容问 AI" side="top">
                  <button
                    id="sessivra-sel-ask-ai"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="针对选中内容问 AI"
                    onClick={() => {
                      setComposer({ kind: 'ask', quote: selectionBar.quote, text: '', sendToAi: true });
                      setSelectionBar(null);
                    }}
                  >
                    <DocIcons.magicPen size={14} />
                  </button>
                </DocTooltip>
              </div>
            )}

            {/* Inline Comment / Ask AI Composer Popover */}
            {composer && (
              <div className="sessivra-doc-composer-pop" data-sessivra-doc-composer={composer.kind}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong style={{ fontSize: 12.5 }}>
                    {composer.kind === 'comment'
                      ? composer.anchor?.ref
                        ? `添加批注 (${composer.anchor.ref})`
                        : '添加行内批注'
                      : composer.anchor?.ref
                        ? `针对 ${composer.anchor.ref} 问 AI`
                        : '针对选中内容问 AI'}
                  </strong>
                  <DocTooltip label="关闭批注输入框" side="left">
                    <button id="sessivra-composer-close" type="button" className="sessivra-doc-icon-btn" aria-label="取消" onClick={() => setComposer(null)}>
                      <DocIcons.close size={14} />
                    </button>
                  </DocTooltip>
                </div>
                {composer.quote && <div className="sessivra-doc-card-quote">“{composer.quote}”</div>}
                <textarea
                  id="sessivra-composer-input"
                  className="sessivra-doc-edit-input"
                  autoFocus={canStealDomFocus()}
                  rows={3}
                  placeholder={composer.kind === 'comment' ? '写下批注或希望 AI 修改的内容…' : '告诉 AI 你想怎么修改或追问什么…'}
                  value={composer.text}
                  onChange={e => setComposer({ ...composer, text: e.target.value })}
                  onKeyDown={e => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void submitComposer();
                    } else if (e.key === 'Escape') {
                      setComposer(null);
                    }
                  }}
                />
                <div className="sessivra-doc-reply-foot" style={{ marginTop: 8 }}>
                  {composer.kind === 'comment' ? (
                    <label className="sessivra-doc-send-toggle">
                      <input
                        id="sessivra-composer-send-ai"
                        type="checkbox"
                        checked={composer.sendToAi}
                        onChange={e => setComposer({ ...composer, sendToAi: e.target.checked })}
                      />
                      <span>发送给 AI</span>
                    </label>
                  ) : (
                    <span style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-secondary,#6b7280)' }}>
                      将直接发送到当前左侧会话
                    </span>
                  )}
                  <DocTooltip
                    label={composer.kind === 'comment' ? (composer.sendToAi ? '保存批注并发送给 AI' : '仅保存批注') : '发送给 AI'}
                    side="top"
                  >
                    <button
                      id="sessivra-composer-submit"
                      type="button"
                      className="sessivra-doc-icon-btn"
                      aria-label={composer.kind === 'comment' ? (composer.sendToAi ? '批注并发送' : '仅保存批注') : '发送给 AI'}
                      disabled={!composer.text.trim()}
                      onClick={() => void submitComposer()}
                    >
                      {composer.kind === 'comment' && !composer.sendToAi ? (
                        <DocIcons.check size={15} />
                      ) : (
                        <DocIcons.sendUp size={15} />
                      )}
                    </button>
                  </DocTooltip>
                </div>
              </div>
            )}

            {/* Bottom Floating Toolbar (Doc mode only) */}
            {activeKind === 'doc' && (
              <div className="sessivra-doc-toolbar" role="toolbar" aria-label="文档快捷工具栏">
                <DocTooltip label="插入二级标题" side="top">
                  <button id="sessivra-tool-heading" type="button" className="sessivra-doc-tool-btn" aria-label="插入二级标题" onClick={() => insertSnippet('## 新章节标题')}>
                    <DocIcons.heading size={15} />
                  </button>
                </DocTooltip>
                <DocTooltip label="插入表格" side="top">
                  <button
                    id="sessivra-tool-table"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="插入表格"
                    onClick={() => insertSnippet('| 项目 | 说明 | 备注 |\n| --- | --- | --- |\n| 示例 | 内容 | — |')}
                  >
                    <DocIcons.table size={15} />
                  </button>
                </DocTooltip>
                <DocTooltip label="插入要点列表" side="top">
                  <button id="sessivra-tool-list" type="button" className="sessivra-doc-tool-btn" aria-label="插入列表" onClick={() => insertSnippet('- 要点一\n- 要点二')}>
                    <DocIcons.bulletList size={15} />
                  </button>
                </DocTooltip>
                <DocTooltip label="插入待办清单" side="top">
                  <button id="sessivra-tool-todo" type="button" className="sessivra-doc-tool-btn" aria-label="插入待办清单" onClick={() => insertSnippet('- [ ] 待办事项一\n- [ ] 待办事项二')}>
                    <DocIcons.checkList size={15} />
                  </button>
                </DocTooltip>
                <DocTooltip label="插入代码块" side="top">
                  <button id="sessivra-tool-code" type="button" className="sessivra-doc-tool-btn" aria-label="插入代码块" onClick={() => insertSnippet('```\n// 代码内容\n```')}>
                    <DocIcons.codeBlock size={15} />
                  </button>
                </DocTooltip>
                <DocTooltip label="插入 Mermaid 流程图" side="top">
                  <button
                    id="sessivra-tool-mermaid"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="插入 Mermaid 流程图"
                    onClick={() => insertSnippet('```mermaid\nflowchart LR\n  A[输入内容] -->|过滤| B[整理归档]\n  B --> C[知识库]\n```')}
                  >
                    <DocIcons.flowchart size={15} />
                  </button>
                </DocTooltip>
                <DocTooltip label="插入图片" side="top">
                  <button
                    id="sessivra-tool-image"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="插入图片"
                    onClick={() => {
                      dismissAllDocTooltips();
                      setImageError('');
                      setImageModal(true);
                    }}
                  >
                    <DocIcons.image size={15} />
                  </button>
                </DocTooltip>
                <span className="sessivra-doc-tool-sep" aria-hidden="true" />
                <DocTooltip label="添加批注" side="top">
                  <button
                    id="sessivra-tool-comment"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="添加批注"
                    onClick={() => {
                      dismissAllDocTooltips();
                      const selected = window.getSelection?.()?.toString().trim() ?? '';
                      setComposer({ kind: 'comment', quote: selected.slice(0, 600), text: '', sendToAi: true });
                    }}
                  >
                    <DocIcons.comment size={15} />
                  </button>
                </DocTooltip>
                <DocTooltip label="针对文档向 AI 提问或提出修改" side="top">
                  <button
                    id="sessivra-tool-ask-ai"
                    type="button"
                    className="sessivra-doc-tool-btn"
                    aria-label="问 AI"
                    onClick={() => {
                      dismissAllDocTooltips();
                      const selected = window.getSelection?.()?.toString().trim() ?? '';
                      setComposer({ kind: 'ask', quote: selected.slice(0, 600), text: '', sendToAi: true });
                    }}
                  >
                    <DocIcons.magicPen size={15} />
                  </button>
                </DocTooltip>
              </div>
            )}
          </div>

          {/* Right Inspector: Comments / Suggestions / Version History */}
          {snap.showComments && (
            <section className="sessivra-doc-comments" aria-label="文档审阅与历史栏">
              <div className="sessivra-doc-inspector-tabs" role="tablist">
                <DocTooltip label={`批注列表（${openComments.length} 条未解决）`} side="bottom">
                  <button
                    id="sessivra-tab-comments"
                    type="button"
                    aria-label="批注栏"
                    className="sessivra-doc-inspector-tab"
                    data-active={snap.rightPanel === 'comments'}
                    onClick={() => store.setRightPanel('comments')}
                  >
                    <DocIcons.comment size={14} />
                    {openComments.length > 0 && <span className="sessivra-doc-badge">{openComments.length}</span>}
                  </button>
                </DocTooltip>
                <DocTooltip label={`修订建议（${pendingSuggestions.length} 条待审）`} side="bottom">
                  <button
                    id="sessivra-tab-suggestions"
                    type="button"
                    aria-label="修订栏"
                    className="sessivra-doc-inspector-tab"
                    data-active={snap.rightPanel === 'suggestions'}
                    onClick={() => store.setRightPanel('suggestions')}
                  >
                    <DocIcons.modeSuggest size={14} />
                    {pendingSuggestions.length > 0 && <span className="sessivra-doc-badge">{pendingSuggestions.length}</span>}
                  </button>
                </DocTooltip>
                <DocTooltip label="版本历史与对比" side="bottom">
                  <button
                    id="sessivra-tab-history"
                    type="button"
                    aria-label="历史栏"
                    className="sessivra-doc-inspector-tab"
                    data-active={snap.rightPanel === 'history'}
                    onClick={() => store.setRightPanel('history')}
                  >
                    <DocIcons.history size={14} />
                  </button>
                </DocTooltip>
              </div>

              {snap.rightPanel === 'comments' && (
                <>
                  <div className="sessivra-doc-comments-head">
                    <span>批注 ({openComments.length})</span>
                    <label className="sessivra-doc-send-toggle">
                      <input type="checkbox" checked={showResolved} onChange={e => setShowResolved(e.target.checked)} />
                      <span>显示已解决</span>
                    </label>
                  </div>
                  <div className="sessivra-doc-comments-list">
                    {visibleComments.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)', padding: '12px 4px' }}>
                        暂无未解决批注。在左侧文档划选任意文字，即可添加批注或直接问 AI；AI 遇到不确定假设时也会主动在这里向你提问。
                      </div>
                    ) : (
                      visibleComments.map(comment => (
                        <CommentCard
                          key={comment.id}
                          comment={comment}
                          selected={snap.selectedCommentId === comment.id}
                          onSelect={() => store.selectComment(comment.id)}
                          onReply={(body, sendToAi) => handleReplyComment(comment, body, sendToAi)}
                          onToggleResolve={() =>
                            void store.setCommentStatus(comment.id, comment.status === 'resolved' ? 'open' : 'resolved')
                          }
                          onDelete={() => void store.deleteComment(comment.id)}
                        />
                      ))
                    )}
                  </div>
                </>
              )}

              {snap.rightPanel === 'suggestions' && (
                <>
                  <div className="sessivra-doc-comments-head">
                    <span>修订建议 ({pendingSuggestions.length})</span>
                    <label className="sessivra-doc-send-toggle">
                      <input
                        type="checkbox"
                        checked={showDecidedSuggestions}
                        onChange={e => setShowDecidedSuggestions(e.target.checked)}
                      />
                      <span>含已处理</span>
                    </label>
                  </div>
                  <div className="sessivra-doc-comments-list">
                    {visibleSuggestions.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)', padding: '12px 4px' }}>
                        暂无待审核修订建议。切换到「修订建议」模式编辑段落，或让 AI 提出修改建议（doc_suggest）即可在此逐条接受或拒绝。
                      </div>
                    ) : (
                      visibleSuggestions.map(suggestion => (
                        <SuggestionCard
                          key={suggestion.id}
                          suggestion={suggestion}
                          onDecide={decision => void store.decideSuggestion(suggestion.id, decision)}
                        />
                      ))
                    )}
                  </div>
                </>
              )}

              {snap.rightPanel === 'history' && (
                <>
                  <div className="sessivra-doc-comments-head">
                    <span>版本历史（当前 v{doc.revision}）</span>
                  </div>
                  <div className="sessivra-doc-comments-list">
                    {historyList.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)', padding: '12px 4px' }}>
                        当前为初始版本 v{doc.revision}，后续每次编辑与修订都会自动留存快照，支持对比与一键回滚。
                      </div>
                    ) : (
                      historyList.map(snapshot => (
                        <HistoryCard
                          key={snapshot.revision}
                          snapshot={snapshot}
                          currentContent={localContent}
                          activeTabId={activeTab?.id}
                          expanded={expandedHistoryRev === snapshot.revision}
                          onToggle={() =>
                            setExpandedHistoryRev(prev => (prev === snapshot.revision ? undefined : snapshot.revision))
                          }
                          onRestore={() => void store.restoreVersion(snapshot.revision)}
                        />
                      ))
                    )}
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      )}

      {/* Image Insert Modal */}
      {imageModal && (
        <div className="sessivra-doc-modal-backdrop" onClick={() => setImageModal(false)}>
          <div className="sessivra-doc-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label="插入图片">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 13.5 }}>插入图片</strong>
              <DocTooltip label="关闭弹窗" side="left">
                <button id="sessivra-img-modal-close" type="button" className="sessivra-doc-icon-btn" aria-label="关闭弹窗" onClick={() => setImageModal(false)}>
                  <DocIcons.close size={14} />
                </button>
              </DocTooltip>
            </div>
            <input
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              aria-label="选择本地图片"
              onChange={e => handlePickImageFile(e.target.files?.[0])}
            />
            <input
              className="sessivra-doc-edit-input"
              aria-label="图片链接"
              placeholder="或粘贴图片链接（https://...）"
              value={imageUrl}
              onChange={e => {
                setImageUrl(e.target.value);
                setImageError('');
              }}
            />
            <input
              className="sessivra-doc-edit-input"
              aria-label="图片说明"
              placeholder="图片说明（可选）"
              value={imageAlt}
              onChange={e => setImageAlt(e.target.value)}
            />
            {imageError && <div style={{ fontSize: 12, color: '#b91c1c' }}>{imageError}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <DocTooltip label="取消" side="top">
                <button id="sessivra-img-modal-cancel" type="button" className="sessivra-doc-btn" aria-label="取消" onClick={() => setImageModal(false)}>
                  <DocIcons.close size={13} />
                  <span>取消</span>
                </button>
              </DocTooltip>
              <DocTooltip label="确认插入图片" side="top">
                <button
                  id="sessivra-img-modal-confirm"
                  type="button"
                  className="sessivra-doc-btn sessivra-doc-btn-primary"
                  aria-label="插入图片"
                  disabled={!imageUrl.trim()}
                  onClick={confirmInsertImage}
                >
                  <DocIcons.check size={13} />
                  <span>插入图片</span>
                </button>
              </DocTooltip>
            </div>
          </div>
        </div>
      )}

      {/* Workspace Import / Save Modal */}
      {workspaceModal && (
        <div className="sessivra-doc-modal-backdrop" onClick={() => setWorkspaceModal(null)}>
          <div className="sessivra-doc-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label="工作区文件">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 13.5 }}>
                {workspaceModal === 'import'
                  ? '从工作区导入文件 (.md / .csv / .mmd)'
                  : activeKind === 'sheet'
                    ? '保存表格到工作区 (.csv / .md)'
                    : activeKind === 'board'
                      ? '保存白板到工作区 (.svg / .mmd / .md)'
                      : '保存到工作区 Markdown 文件'}
              </strong>
              <DocTooltip label="关闭弹窗" side="left">
                <button id="sessivra-ws-modal-close" type="button" className="sessivra-doc-icon-btn" aria-label="关闭弹窗" onClick={() => setWorkspaceModal(null)}>
                  <DocIcons.close size={14} />
                </button>
              </DocTooltip>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-secondary,#6b7280)' }}>
              工作区：{snap.workspace ?? '未检测到工作区目录'}
            </div>
            <input
              id="sessivra-ws-path-input"
              className="sessivra-doc-edit-input"
              placeholder={
                workspaceModal === 'import'
                  ? '相对路径，例如 docs/spec.md、data/budget.csv 或 flow.mmd'
                  : activeKind === 'sheet'
                    ? '相对路径，例如 data/budget.csv 或 docs/table.md'
                    : activeKind === 'board'
                      ? '相对路径，例如 diagrams/arch.svg 或 docs/flow.mmd'
                      : '相对路径，例如 docs/proposal.md'
              }
              value={workspacePathInput}
              onChange={e => setWorkspacePathInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  void confirmWorkspaceDialog();
                }
              }}
            />
            {snap.workspaceFiles.length > 0 && (
              <div className="sessivra-doc-file-list">
                {snap.workspaceFiles.map(file => (
                  <button
                    key={file}
                    type="button"
                    className="sessivra-doc-file-item"
                    onClick={() => setWorkspacePathInput(file)}
                  >
                    {file}
                  </button>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <DocTooltip label="取消" side="top">
                <button id="sessivra-ws-modal-cancel" type="button" className="sessivra-doc-btn" aria-label="取消" onClick={() => setWorkspaceModal(null)}>
                  <DocIcons.close size={13} />
                  <span>取消</span>
                </button>
              </DocTooltip>
              <DocTooltip label={workspaceModal === 'import' ? '从工作区导入' : '保存到工作区'} side="top">
                <button
                  id="sessivra-ws-modal-confirm"
                  type="button"
                  className="sessivra-doc-btn sessivra-doc-btn-primary"
                  aria-label={workspaceModal === 'import' ? '导入' : '保存'}
                  disabled={!workspacePathInput.trim() || !snap.workspace}
                  onClick={() => void confirmWorkspaceDialog()}
                >
                  {workspaceModal === 'import' ? <DocIcons.importFolder size={14} /> : <DocIcons.saveDisk size={14} />}
                  <span>{workspaceModal === 'import' ? '导入' : '保存'}</span>
                </button>
              </DocTooltip>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
