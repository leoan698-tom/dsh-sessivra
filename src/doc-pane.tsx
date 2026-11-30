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
  sheetToCsv,
  sheetToMarkdownTable,
} from './doc-sheet-formula.js';
import type { DocEditorMode, DocStore } from './doc-store.js';
import { RichDocEditor } from './doc-editor.js';
import { DocSheetEditor } from './doc-sheet-editor.js';
import { docPaneStyles } from './doc-styles.js';

function anchorFromRef(ref: string | undefined): DocCommentAnchor | undefined {
  const clean = ref?.trim();
  if (!clean) return undefined;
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
          <button
            type="button"
            className="sessivra-doc-block-btn"
            title={comment.status === 'resolved' ? '重新打开批注' : '标记已解决'}
            aria-label={comment.status === 'resolved' ? '重新打开批注' : '标记已解决'}
            onClick={e => {
              e.stopPropagation();
              onToggleResolve();
            }}
          >
            ✓
          </button>
          <button
            type="button"
            className="sessivra-doc-block-btn"
            title="删除批注"
            aria-label="删除批注"
            onClick={e => {
              e.stopPropagation();
              onDelete();
            }}
          >
            ×
          </button>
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
            <button
              type="button"
              className="sessivra-doc-send-btn"
              title="发送回复"
              aria-label="发送回复"
              disabled={!replyText.trim() || submitting}
              onClick={() => void submit()}
            >
              ↑
            </button>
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
          <span className="sessivra-doc-diff-del">{suggestion.oldText}</span>
        </div>
        <div>
          <span className="sessivra-doc-diff-ins">{suggestion.newText || '（删除此段）'}</span>
        </div>
      </div>
      {suggestion.status === 'pending' && (
        <div className="sessivra-doc-sug-actions">
          <button
            type="button"
            className="sessivra-doc-btn sessivra-doc-btn-accept"
            aria-label="接受修订建议"
            onClick={() => onDecide('accept')}
          >
            ✓ 接受
          </button>
          <button
            type="button"
            className="sessivra-doc-btn sessivra-doc-btn-reject"
            aria-label="拒绝修订建议"
            onClick={() => onDecide('reject')}
          >
            × 拒绝
          </button>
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
        <span style={{ fontSize: 11, color: 'var(--dsw-alias-label-secondary,#6b7280)' }}>
          {expanded ? '收起 ▴' : '对比 ▾'}
        </span>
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
            <button
              type="button"
              className="sessivra-doc-btn"
              aria-label={`恢复到版本 v${snapshot.revision}`}
              onClick={onRestore}
            >
              恢复此版本
            </button>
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
  const [newTabKind, setNewTabKind] = useState<'doc' | 'sheet'>('doc');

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

  const handleContentChange = (value: string) => {
    setLocalContent(value);
    scheduleSave(localTitle, value);
  };

  const insertSnippet = (snippet: string) => {
    const trimmed = localContent.trimEnd();
    const next = trimmed ? `${trimmed}\n\n${snippet}` : snippet;
    handleContentChange(next);
  };

  const tabComments = useMemo(
    () => (doc?.comments ?? []).filter(c => !activeTab || !c.tabId || c.tabId === activeTab.id),
    [doc?.comments, activeTab],
  );
  const openComments = useMemo(() => tabComments.filter(c => c.status === 'open'), [tabComments]);
  const visibleComments = useMemo(
    () => (showResolved ? tabComments : openComments),
    [tabComments, openComments, showResolved],
  );

  const tabSuggestions = useMemo(
    () => (doc?.suggestions ?? []).filter(s => !activeTab || !s.tabId || s.tabId === activeTab.id),
    [doc?.suggestions, activeTab],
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
    setWorkspaceModal(kind);
    if (kind === 'save') {
      const defaultExt = activeKind === 'sheet' ? '.csv' : '.md';
      const fallback = sanitizeFileName(localTitle || (activeKind === 'sheet' ? 'sheet' : 'document'), defaultExt);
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
      const prefix = item.kind === 'sheet' ? '⊞ ' : '';
      return {
        id: `doc:${item.id}`,
        label: item.openComments > 0 ? `${prefix}${item.title} (${item.openComments})` : `${prefix}${item.title}`,
        icon: item.id === snap.activeDocId ? <span>✓</span> : <span />,
      };
    }),
    { id: 'action:new-doc', label: '+ 新建协作文档' },
    { id: 'action:new-sheet', label: '+ 新建协作表格' },
    ...(doc
      ? [
          { id: 'action:add-doc-tab', label: '+ 添加文档页签' },
          { id: 'action:add-sheet-tab', label: '+ 添加表格页签' },
        ]
      : []),
    { id: 'action:import', label: '从工作区导入 (.md / .csv)' },
    ...(doc ? [{ id: 'action:delete', label: '删除当前文档' }] : []),
  ];

  const activeModeLabels: Partial<Record<DocEditorMode, string>> =
    activeKind === 'sheet'
      ? { rich: '表格编辑', review: '阅读批注', source: 'JSON 源码' }
      : modeLabels;

  const exportItems =
    activeKind === 'sheet'
      ? [
          { id: 'copy-csv', label: '复制 CSV' },
          { id: 'copy-sheet-md', label: '复制 Markdown 表格' },
          { id: 'download-csv', label: '下载 .csv 文件' },
          { id: 'download-sheet-md', label: '下载 .md 表格' },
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
            <button
              type="button"
              className="sessivra-doc-icon-btn"
              data-sessivra-outline-toggle="true"
              title={showOutline ? '收起目录大纲' : '展开目录大纲'}
              aria-label={showOutline ? '收起目录大纲' : '展开目录大纲'}
              aria-pressed={showOutline}
              onClick={() => setShowOutline(prev => !prev)}
            >
              <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M2.5 4h11M2.5 8h8M2.5 12h9.5" />
              </svg>
            </button>
          )}
          <Menu
            open={docMenuOpen}
            portal
            autoFocus
            align="start"
            onClose={() => setDocMenuOpen(false)}
            anchor={
              <button
                type="button"
                className="sessivra-doc-switcher"
                aria-label="切换协作文档"
                onClick={() => setDocMenuOpen(!docMenuOpen)}
              >
                <span className="sessivra-doc-switcher-title">
                  {doc ? `${activeKind === 'sheet' ? '⊞ ' : ''}${doc.title}` : '协作文档 / 表格'}
                </span>
                <span aria-hidden="true">▾</span>
              </button>
            }
            items={docMenuItems}
            onSelect={selected => {
              setDocMenuOpen(false);
              if (selected === 'action:new-doc') {
                void store.createDoc('未命名方案文档', '## 背景与目标\n\n在这里撰写方案要点…', 'doc');
              } else if (selected === 'action:new-sheet') {
                void store.createDoc('未命名协作表格', '', 'sheet');
              } else if (selected === 'action:add-doc-tab') {
                setNewTabKind('doc');
                setAddingTab(true);
                setNewTabTitle('');
              } else if (selected === 'action:add-sheet-tab') {
                setNewTabKind('sheet');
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
                autoFocus
                align="end"
                onClose={() => setModeMenuOpen(false)}
                anchor={
                  <button
                    type="button"
                    className="sessivra-doc-btn"
                    data-active={activeKind === 'doc' && snap.mode === 'suggest'}
                    aria-label="切换编辑模式"
                    onClick={() => setModeMenuOpen(!modeMenuOpen)}
                  >
                    <span>{activeModeLabels[snap.mode] ?? (activeKind === 'sheet' ? '表格编辑' : modeLabels[snap.mode])}</span>
                    <span aria-hidden="true">▾</span>
                  </button>
                }
                items={(Object.keys(activeModeLabels) as DocEditorMode[]).map(m => ({
                  id: m,
                  label: activeModeLabels[m]!,
                  icon: m === snap.mode ? <span>✓</span> : <span />,
                }))}
                onSelect={id => {
                  setModeMenuOpen(false);
                  store.setMode(id as DocEditorMode);
                }}
              />

              <Menu
                open={exportMenuOpen}
                portal
                autoFocus
                align="end"
                onClose={() => setExportMenuOpen(false)}
                anchor={
                  <button
                    type="button"
                    className="sessivra-doc-btn"
                    aria-label="导出或保存文档"
                    onClick={() => setExportMenuOpen(!exportMenuOpen)}
                  >
                    导出 ▾
                  </button>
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

              <button
                type="button"
                className="sessivra-doc-btn"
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
                历史
              </button>

              <button
                type="button"
                className="sessivra-doc-btn"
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
                <span>审阅</span>
                {totalPendingBadge > 0 && <span className="sessivra-doc-badge">{totalPendingBadge}</span>}
              </button>
            </>
          )}

          <button
            type="button"
            className="sessivra-doc-icon-btn"
            title={snap.fullscreen ? '还原分屏' : '全屏展开'}
            aria-label={snap.fullscreen ? '还原分屏' : '全屏展开'}
            onClick={() => store.setFullscreen(!snap.fullscreen)}
          >
            {snap.fullscreen ? '⤡' : '⤢'}
          </button>
          <button
            type="button"
            className="sessivra-doc-icon-btn"
            title="关闭文档面板"
            aria-label="关闭文档面板"
            onClick={() => store.setOpen(false)}
          >
            ×
          </button>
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
                  autoFocus
                  value={renamingTabTitle}
                  onChange={e => setRenamingTabTitle(e.target.value)}
                  onBlur={() => {
                    const next = renamingTabTitle.trim();
                    setRenamingTabId(null);
                    if (next && next !== tab.title) void store.renameTab(tab.id, next);
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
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
                <span>{`${tabKind === 'sheet' ? '⊞ ' : ''}${tab.title}`}</span>
                {(doc.tabs?.length ?? 0) > 1 && (
                  <button
                    type="button"
                    className="sessivra-doc-tab-close"
                    aria-label={`删除页签 ${tab.title}`}
                    onClick={e => {
                      e.stopPropagation();
                      void store.removeTab(tab.id);
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
          {addingTab ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <select
                className="sessivra-sheet-select"
                aria-label="新页签类型"
                style={{ height: 24 }}
                value={newTabKind}
                onChange={e => setNewTabKind(e.target.value as 'doc' | 'sheet')}
              >
                <option value="doc">文档</option>
                <option value="sheet">表格</option>
              </select>
              <input
                className="sessivra-doc-edit-input"
                aria-label="新页签名称"
                placeholder="页签名称，回车确认"
                style={{ width: 130, height: 24, padding: '2px 6px', fontSize: 12 }}
                autoFocus
                value={newTabTitle}
                onChange={e => setNewTabTitle(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    confirmAddTab();
                  } else if (e.key === 'Escape') {
                    setAddingTab(false);
                  }
                }}
              />
              <button type="button" className="sessivra-doc-btn" style={{ height: 24, padding: '0 6px' }} onClick={confirmAddTab}>
                添加
              </button>
              <button type="button" className="sessivra-doc-icon-btn" style={{ width: 22, height: 22 }} aria-label="取消新增页签" onClick={() => setAddingTab(false)}>
                ×
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="sessivra-doc-tab"
              aria-label="新增页签"
              onClick={() => {
                setNewTabKind(activeKind === 'sheet' ? 'sheet' : 'doc');
                setAddingTab(true);
                setNewTabTitle('');
              }}
            >
              + 页签
            </button>
          )}
        </div>
      )}

      {/* Error / Notice banner */}
      {(snap.error || snap.notice) && (
        <div className="sessivra-doc-banner" data-tone={snap.error ? 'error' : 'info'} role="status">
          <span>{snap.error ?? snap.notice}</span>
          <span style={{ display: 'inline-flex', gap: 6 }}>
            {snap.error && (
              <button type="button" className="sessivra-doc-btn" onClick={() => void store.refresh(snap.sessionId, { autoOpen: false })}>
                刷新最新
              </button>
            )}
            <button type="button" className="sessivra-doc-icon-btn" aria-label="关闭提示" onClick={() => store.clearNotice()}>
              ×
            </button>
          </span>
        </div>
      )}

      {/* Main Content + Outline + Right Inspector */}
      {!doc ? (
        <div className="sessivra-doc-empty">
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--dsw-alias-label-primary,#1f2328)' }}>
            当前会话还没有协作文档或表格
          </div>
          <div style={{ fontSize: 12.5, maxWidth: 300 }}>
            你可以直接让左侧 AI 帮你起草方案文档或测算表格，或者手动新建 / 从工作区导入 .md、.csv 文件。
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="sessivra-doc-btn"
              onClick={() => void store.createDoc('未命名方案文档', '## 方案概述\n\n在这里撰写内容…', 'doc')}
            >
              + 新建文档
            </button>
            <button
              type="button"
              className="sessivra-doc-btn"
              onClick={() => void store.createDoc('未命名协作表格', '', 'sheet')}
            >
              + 新建表格
            </button>
            <button type="button" className="sessivra-doc-btn" onClick={() => void openWorkspaceDialog('import')}>
              从工作区导入 (.md / .csv)
            </button>
          </div>
        </div>
      ) : (
        <div className="sessivra-doc-body">
          {showOutline && activeKind === 'doc' && (
            <nav className="sessivra-doc-outline" data-sessivra-doc-outline="true" aria-label="文档目录大纲">
              <div className="sessivra-doc-outline-head">
                <span>目录大纲</span>
                <button
                  type="button"
                  className="sessivra-doc-icon-btn"
                  style={{ width: 22, height: 22 }}
                  aria-label="收起目录大纲"
                  onClick={() => setShowOutline(false)}
                >
                  ×
                </button>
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
            <div className="sessivra-doc-page" style={activeKind === 'sheet' ? { maxWidth: 1080 } : undefined}>
              <input
                className="sessivra-doc-title-input"
                aria-label="文档标题"
                value={localTitle}
                onChange={e => handleTitleChange(e.target.value)}
                readOnly={snap.mode === 'review'}
              />
              <div className="sessivra-doc-meta">
                <span>版本 v{doc.revision}</span>
                <span>最近编辑：{doc.lastEditedBy === 'assistant' ? 'AI 助手' : '我'}</span>
                {activeKind === 'doc' && snap.mode === 'suggest' && (
                  <span style={{ color: '#15803d', fontWeight: 600 }}>修订建议模式：编辑将生成待确认建议</span>
                )}
                {doc.sourcePath && <span>工作区：{doc.sourcePath}</span>}
                {snap.saving && <span>保存中…</span>}
                {!(doc.tabs && doc.tabs.length > 0) && (
                  <button
                    type="button"
                    className="sessivra-doc-block-btn"
                    style={{ width: 'auto', padding: '0 6px', fontSize: 11 }}
                    onClick={() => {
                      setNewTabKind(activeKind === 'sheet' ? 'sheet' : 'doc');
                      setAddingTab(true);
                      setNewTabTitle('');
                    }}
                  >
                    + 添加页签
                  </button>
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
                    comments={tabComments}
                    onSelectComment={id => store.selectComment(id)}
                    onChangeContent={handleContentChange}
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
                            kind: 'sheet',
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
                <button
                  type="button"
                  className="sessivra-doc-tool-btn"
                  onClick={() => {
                    setComposer({ kind: 'comment', quote: selectionBar.quote, text: '', sendToAi: true });
                    setSelectionBar(null);
                  }}
                >
                  💬 批注
                </button>
                <button
                  type="button"
                  className="sessivra-doc-tool-btn"
                  onClick={() => {
                    setComposer({ kind: 'ask', quote: selectionBar.quote, text: '', sendToAi: true });
                    setSelectionBar(null);
                  }}
                >
                  ✨ 问 AI
                </button>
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
                  <button type="button" className="sessivra-doc-icon-btn" aria-label="取消" onClick={() => setComposer(null)}>
                    ×
                  </button>
                </div>
                {composer.quote && <div className="sessivra-doc-card-quote">“{composer.quote}”</div>}
                <textarea
                  className="sessivra-doc-edit-input"
                  autoFocus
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
                  <button
                    type="button"
                    className="sessivra-doc-btn"
                    disabled={!composer.text.trim()}
                    onClick={() => void submitComposer()}
                  >
                    {composer.kind === 'comment' ? (composer.sendToAi ? '批注并发送 ↑' : '仅保存批注') : '发送给 AI ↑'}
                  </button>
                </div>
              </div>
            )}

            {/* Bottom Floating Toolbar (Doc mode only) */}
            {activeKind === 'doc' && (
              <div className="sessivra-doc-toolbar" role="toolbar" aria-label="文档快捷工具栏">
              <button type="button" className="sessivra-doc-tool-btn" title="插入二级标题" onClick={() => insertSnippet('## 新章节标题')}>
                T<sub>T</sub>
              </button>
              <button
                type="button"
                className="sessivra-doc-tool-btn"
                title="插入表格"
                onClick={() => insertSnippet('| 项目 | 说明 | 备注 |\n| --- | --- | --- |\n| 示例 | 内容 | — |')}
              >
                表格
              </button>
              <button type="button" className="sessivra-doc-tool-btn" title="插入列表" onClick={() => insertSnippet('- 要点一\n- 要点二')}>
                列表
              </button>
              <button type="button" className="sessivra-doc-tool-btn" title="插入待办清单" onClick={() => insertSnippet('- [ ] 待办事项一\n- [ ] 待办事项二')}>
                待办
              </button>
              <button type="button" className="sessivra-doc-tool-btn" title="插入代码块" onClick={() => insertSnippet('```\n// 代码内容\n```')}>
                代码
              </button>
              <button
                type="button"
                className="sessivra-doc-tool-btn"
                title="插入 Mermaid 流程图"
                onClick={() => insertSnippet('```mermaid\nflowchart LR\n  A[输入内容] -->|过滤| B[整理归档]\n  B --> C[知识库]\n```')}
              >
                流程图
              </button>
              <button
                type="button"
                className="sessivra-doc-tool-btn"
                title="插入图片"
                onClick={() => {
                  setImageError('');
                  setImageModal(true);
                }}
              >
                图片
              </button>
              <span className="sessivra-doc-tool-sep" aria-hidden="true" />
              <button
                type="button"
                className="sessivra-doc-tool-btn"
                title="添加批注"
                onClick={() => {
                  const selected = window.getSelection?.()?.toString().trim() ?? '';
                  setComposer({ kind: 'comment', quote: selected.slice(0, 600), text: '', sendToAi: true });
                }}
              >
                💬 批注
              </button>
              <button
                type="button"
                className="sessivra-doc-tool-btn"
                title="针对文档向 AI 提问或提出修改"
                onClick={() => {
                  const selected = window.getSelection?.()?.toString().trim() ?? '';
                  setComposer({ kind: 'ask', quote: selected.slice(0, 600), text: '', sendToAi: true });
                }}
              >
                ✨ 问 AI
              </button>
              </div>
            )}
          </div>

          {/* Right Inspector: Comments / Suggestions / Version History */}
          {snap.showComments && (
            <section className="sessivra-doc-comments" aria-label="文档审阅与历史栏">
              <div className="sessivra-doc-inspector-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={snap.rightPanel === 'comments'}
                  className="sessivra-doc-inspector-tab"
                  data-active={snap.rightPanel === 'comments'}
                  onClick={() => store.setRightPanel('comments')}
                >
                  <span>批注</span>
                  {openComments.length > 0 && <span className="sessivra-doc-badge">{openComments.length}</span>}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={snap.rightPanel === 'suggestions'}
                  className="sessivra-doc-inspector-tab"
                  data-active={snap.rightPanel === 'suggestions'}
                  onClick={() => store.setRightPanel('suggestions')}
                >
                  <span>修订</span>
                  {pendingSuggestions.length > 0 && <span className="sessivra-doc-badge">{pendingSuggestions.length}</span>}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={snap.rightPanel === 'history'}
                  className="sessivra-doc-inspector-tab"
                  data-active={snap.rightPanel === 'history'}
                  onClick={() => store.setRightPanel('history')}
                >
                  <span>历史</span>
                </button>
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
              <button type="button" className="sessivra-doc-icon-btn" aria-label="关闭弹窗" onClick={() => setImageModal(false)}>
                ×
              </button>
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
              <button type="button" className="sessivra-doc-btn" onClick={() => setImageModal(false)}>
                取消
              </button>
              <button type="button" className="sessivra-doc-btn" disabled={!imageUrl.trim()} onClick={confirmInsertImage}>
                插入图片
              </button>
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
                  ? '从工作区导入文件 (.md / .csv)'
                  : activeKind === 'sheet'
                    ? '保存表格到工作区 (.csv / .md)'
                    : '保存到工作区 Markdown 文件'}
              </strong>
              <button type="button" className="sessivra-doc-icon-btn" aria-label="关闭弹窗" onClick={() => setWorkspaceModal(null)}>
                ×
              </button>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-secondary,#6b7280)' }}>
              工作区：{snap.workspace ?? '未检测到工作区目录'}
            </div>
            <input
              className="sessivra-doc-edit-input"
              placeholder={
                workspaceModal === 'import'
                  ? '相对路径，例如 docs/spec.md 或 data/budget.csv'
                  : activeKind === 'sheet'
                    ? '相对路径，例如 data/budget.csv 或 docs/table.md'
                    : '相对路径，例如 docs/proposal.md'
              }
              value={workspacePathInput}
              onChange={e => setWorkspacePathInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') void confirmWorkspaceDialog();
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
              <button type="button" className="sessivra-doc-btn" onClick={() => setWorkspaceModal(null)}>
                取消
              </button>
              <button
                type="button"
                className="sessivra-doc-btn"
                disabled={!workspacePathInput.trim() || !snap.workspace}
                onClick={() => void confirmWorkspaceDialog()}
              >
                {workspaceModal === 'import' ? '导入' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
