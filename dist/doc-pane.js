import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { resolveDocKind, } from './doc-schema.js';
import { buildAiFeedbackPrompt, computeLineDiff, extractDocOutline, isSafeImageSrc, renderDocHtmlExport, } from './doc-markdown.js';
import { evaluateSheet, parseCellRef, parseRangeRef, parseSheetContent, sheetToCsv, sheetToMarkdownTable, } from './doc-sheet-formula.js';
import { RichDocEditor } from './doc-editor.js';
import { DocSheetEditor } from './doc-sheet-editor.js';
import { docPaneStyles } from './doc-styles.js';
function anchorFromRef(ref) {
    const clean = ref?.trim();
    if (!clean)
        return undefined;
    if (clean.includes(':') && parseRangeRef(clean)) {
        return { type: 'range', ref: clean.toUpperCase() };
    }
    if (parseCellRef(clean)) {
        return { type: 'cell', ref: clean.toUpperCase() };
    }
    return { type: 'text', ref: clean };
}
function formatTime(ts) {
    try {
        return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    catch {
        return '';
    }
}
function downloadTextFile(filename, content, mime) {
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
function sanitizeFileName(title, ext) {
    const clean = title.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'document';
    return clean.endsWith(ext) ? clean : `${clean}${ext}`;
}
function CommentCard({ comment, selected, onSelect, onReply, onToggleResolve, onDelete }) {
    const [replyText, setReplyText] = useState('');
    const [sendToAi, setSendToAi] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const submit = async () => {
        const trimmed = replyText.trim();
        if (!trimmed || submitting)
            return;
        setSubmitting(true);
        try {
            await onReply(trimmed, sendToAi);
            setReplyText('');
        }
        finally {
            setSubmitting(false);
        }
    };
    return (_jsxs("article", { className: "sessivra-doc-card", "data-doc-comment-card": comment.id, "data-selected": selected, "data-resolved": comment.status === 'resolved', onClick: onSelect, children: [_jsxs("div", { className: "sessivra-doc-card-head", children: [_jsxs("span", { className: "sessivra-doc-card-author", children: [_jsx("span", { className: "sessivra-doc-avatar", "data-author": comment.author, children: comment.author === 'assistant' ? 'AI' : '我' }), _jsx("span", { children: comment.author === 'assistant' ? 'AI 助手' : '我' }), _jsx("span", { className: "sessivra-doc-card-time", children: formatTime(comment.createdAt) })] }), _jsxs("span", { style: { display: 'inline-flex', alignItems: 'center', gap: 2 }, children: [_jsx("button", { type: "button", className: "sessivra-doc-block-btn", title: comment.status === 'resolved' ? '重新打开批注' : '标记已解决', "aria-label": comment.status === 'resolved' ? '重新打开批注' : '标记已解决', onClick: e => {
                                    e.stopPropagation();
                                    onToggleResolve();
                                }, children: "\u2713" }), _jsx("button", { type: "button", className: "sessivra-doc-block-btn", title: "\u5220\u9664\u6279\u6CE8", "aria-label": "\u5220\u9664\u6279\u6CE8", onClick: e => {
                                    e.stopPropagation();
                                    onDelete();
                                }, children: "\u00D7" })] })] }), _jsxs("div", { className: "sessivra-doc-card-quote", title: comment.quote, children: ["\u201C", comment.quote, "\u201D"] }), _jsxs("div", { className: "sessivra-doc-card-body", children: [comment.body, comment.pendingForAi && comment.status === 'open' && (_jsx("div", { style: { marginTop: 4 }, children: _jsx("span", { className: "sessivra-doc-pending-pill", children: "\u5DF2\u53D1\u9001\u7ED9 AI" }) }))] }), comment.replies.length > 0 && (_jsx("div", { className: "sessivra-doc-replies", children: comment.replies.map(reply => (_jsxs("div", { className: "sessivra-doc-reply", children: [_jsxs("div", { className: "sessivra-doc-reply-meta", children: [_jsx("span", { children: reply.author === 'assistant' ? 'AI 助手' : '我' }), _jsx("span", { className: "sessivra-doc-card-time", children: formatTime(reply.createdAt) })] }), _jsx("div", { children: reply.body })] }, reply.id))) })), comment.status === 'open' && (_jsxs("div", { className: "sessivra-doc-reply-box", onClick: e => e.stopPropagation(), children: [_jsx("textarea", { "aria-label": "\u56DE\u590D\u6279\u6CE8", placeholder: "\u8F93\u5165\u56DE\u590D\u6216\u4FEE\u6539\u8981\u6C42\u2026", value: replyText, onChange: e => setReplyText(e.target.value), onKeyDown: e => {
                            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                e.preventDefault();
                                void submit();
                            }
                        } }), _jsxs("div", { className: "sessivra-doc-reply-foot", children: [_jsxs("label", { className: "sessivra-doc-send-toggle", children: [_jsx("input", { type: "checkbox", checked: sendToAi, onChange: e => setSendToAi(e.target.checked) }), _jsx("span", { children: "\u53D1\u9001\u7ED9 AI" })] }), _jsx("button", { type: "button", className: "sessivra-doc-send-btn", title: "\u53D1\u9001\u56DE\u590D", "aria-label": "\u53D1\u9001\u56DE\u590D", disabled: !replyText.trim() || submitting, onClick: () => void submit(), children: "\u2191" })] })] }))] }));
}
function SuggestionCard({ suggestion, onDecide, }) {
    return (_jsxs("article", { className: "sessivra-doc-card", "data-doc-suggestion-card": suggestion.id, "data-resolved": suggestion.status !== 'pending', children: [_jsxs("div", { className: "sessivra-doc-card-head", children: [_jsxs("span", { className: "sessivra-doc-card-author", children: [_jsx("span", { className: "sessivra-doc-avatar", "data-author": suggestion.author, children: suggestion.author === 'assistant' ? 'AI' : '我' }), _jsx("span", { children: suggestion.author === 'assistant' ? 'AI 建议' : '我的建议' }), _jsx("span", { className: "sessivra-doc-card-time", children: formatTime(suggestion.createdAt) })] }), suggestion.status !== 'pending' && (_jsx("span", { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary,#6b7280)' }, children: suggestion.status === 'accepted' ? '已接受' : '已拒绝' }))] }), suggestion.reason && (_jsx("div", { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#4b5563)', marginBottom: 6 }, children: suggestion.reason })), _jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }, children: [_jsx("div", { children: _jsx("span", { className: "sessivra-doc-diff-del", children: suggestion.oldText }) }), _jsx("div", { children: _jsx("span", { className: "sessivra-doc-diff-ins", children: suggestion.newText || '（删除此段）' }) })] }), suggestion.status === 'pending' && (_jsxs("div", { className: "sessivra-doc-sug-actions", children: [_jsx("button", { type: "button", className: "sessivra-doc-btn sessivra-doc-btn-accept", "aria-label": "\u63A5\u53D7\u4FEE\u8BA2\u5EFA\u8BAE", onClick: () => onDecide('accept'), children: "\u2713 \u63A5\u53D7" }), _jsx("button", { type: "button", className: "sessivra-doc-btn sessivra-doc-btn-reject", "aria-label": "\u62D2\u7EDD\u4FEE\u8BA2\u5EFA\u8BAE", onClick: () => onDecide('reject'), children: "\u00D7 \u62D2\u7EDD" })] }))] }));
}
function HistoryCard({ snapshot, currentContent, activeTabId, expanded, onToggle, onRestore, }) {
    const snapContent = useMemo(() => {
        if (activeTabId && snapshot.tabs?.length) {
            return snapshot.tabs.find(t => t.id === activeTabId)?.content ?? snapshot.content;
        }
        return snapshot.content;
    }, [snapshot, activeTabId]);
    const diffLines = useMemo(() => (expanded ? computeLineDiff(snapContent, currentContent) : []), [expanded, snapContent, currentContent]);
    return (_jsxs("article", { className: "sessivra-doc-card", "data-doc-history-rev": snapshot.revision, children: [_jsxs("div", { className: "sessivra-doc-card-head", style: { cursor: 'pointer' }, onClick: onToggle, children: [_jsxs("span", { className: "sessivra-doc-card-author", children: [_jsx("span", { className: "sessivra-doc-avatar", "data-author": snapshot.author, children: snapshot.author === 'assistant' ? 'AI' : '我' }), _jsxs("span", { children: ["v", snapshot.revision] }), _jsx("span", { className: "sessivra-doc-card-time", children: formatTime(snapshot.createdAt) })] }), _jsx("span", { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary,#6b7280)' }, children: expanded ? '收起 ▴' : '对比 ▾' })] }), _jsx("div", { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#4b5563)' }, children: snapshot.summary || snapshot.title }), expanded && (_jsxs(_Fragment, { children: [_jsx("div", { className: "sessivra-doc-history-diff", "aria-label": `v${snapshot.revision} 与当前版本差异`, children: diffLines.map((line, idx) => (_jsx("div", { className: "sessivra-doc-diff-line", "data-kind": line.kind, children: line.kind === 'added' ? `+ ${line.text}` : line.kind === 'removed' ? `- ${line.text}` : `  ${line.text}` }, idx))) }), _jsx("div", { style: { marginTop: 8, display: 'flex', justifyContent: 'flex-end' }, children: _jsx("button", { type: "button", className: "sessivra-doc-btn", "aria-label": `恢复到版本 v${snapshot.revision}`, onClick: onRestore, children: "\u6062\u590D\u6B64\u7248\u672C" }) })] }))] }));
}
const modeLabels = {
    rich: '富文本编辑',
    suggest: '修订建议',
    review: '阅读批注',
    source: 'Markdown 源码',
};
export function DocPane({ store, Menu, style, sendToSession }) {
    const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
    const doc = snap.activeDoc;
    const activeTab = useMemo(() => {
        if (!doc?.tabs?.length)
            return undefined;
        return doc.tabs.find(t => t.id === snap.activeTabId) ?? doc.tabs[0];
    }, [doc?.tabs, snap.activeTabId]);
    const docContent = activeTab ? activeTab.content : doc?.content ?? '';
    const activeKind = resolveDocKind(doc, activeTab?.id);
    const [localTitle, setLocalTitle] = useState(doc?.title ?? '');
    const [localContent, setLocalContent] = useState(docContent);
    const dirtyRef = useRef(false);
    const saveTimerRef = useRef(undefined);
    const scrollRef = useRef(null);
    const [docMenuOpen, setDocMenuOpen] = useState(false);
    const [modeMenuOpen, setModeMenuOpen] = useState(false);
    const [exportMenuOpen, setExportMenuOpen] = useState(false);
    const [showResolved, setShowResolved] = useState(false);
    const [showDecidedSuggestions, setShowDecidedSuggestions] = useState(false);
    const [showOutline, setShowOutline] = useState(false);
    const [activeOutlineBlock, setActiveOutlineBlock] = useState();
    const [expandedHistoryRev, setExpandedHistoryRev] = useState();
    const [renamingTabId, setRenamingTabId] = useState(null);
    const [renamingTabTitle, setRenamingTabTitle] = useState('');
    const [addingTab, setAddingTab] = useState(false);
    const [newTabTitle, setNewTabTitle] = useState('');
    const [newTabKind, setNewTabKind] = useState('doc');
    const [selectionBar, setSelectionBar] = useState(null);
    const [composer, setComposer] = useState(null);
    const [workspaceModal, setWorkspaceModal] = useState(null);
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
        if (saveTimerRef.current)
            clearTimeout(saveTimerRef.current);
    }, []);
    const scheduleSave = (nextTitle, nextContent) => {
        dirtyRef.current = true;
        if (saveTimerRef.current)
            clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
            dirtyRef.current = false;
            void store.saveDoc({
                title: nextTitle.trim() || '未命名文档',
                content: nextContent,
                ...(activeTab ? { tabId: activeTab.id } : {}),
            });
        }, 500);
    };
    const handleTitleChange = (value) => {
        setLocalTitle(value);
        scheduleSave(value, localContent);
    };
    const handleContentChange = (value) => {
        setLocalContent(value);
        scheduleSave(localTitle, value);
    };
    const insertSnippet = (snippet) => {
        const trimmed = localContent.trimEnd();
        const next = trimmed ? `${trimmed}\n\n${snippet}` : snippet;
        handleContentChange(next);
    };
    const tabComments = useMemo(() => (doc?.comments ?? []).filter(c => !activeTab || !c.tabId || c.tabId === activeTab.id), [doc?.comments, activeTab]);
    const openComments = useMemo(() => tabComments.filter(c => c.status === 'open'), [tabComments]);
    const visibleComments = useMemo(() => (showResolved ? tabComments : openComments), [tabComments, openComments, showResolved]);
    const tabSuggestions = useMemo(() => (doc?.suggestions ?? []).filter(s => !activeTab || !s.tabId || s.tabId === activeTab.id), [doc?.suggestions, activeTab]);
    const pendingSuggestions = useMemo(() => tabSuggestions.filter(s => s.status === 'pending'), [tabSuggestions]);
    const visibleSuggestions = useMemo(() => (showDecidedSuggestions ? tabSuggestions : pendingSuggestions), [tabSuggestions, pendingSuggestions, showDecidedSuggestions]);
    const historyList = useMemo(() => [...(doc?.history ?? [])].sort((a, b) => b.revision - a.revision), [doc?.history]);
    const outline = useMemo(() => extractDocOutline(localContent), [localContent]);
    const jumpToBlock = (blockIndex) => {
        setActiveOutlineBlock(blockIndex);
        const target = scrollRef.current?.querySelector(`[data-doc-block-index="${blockIndex}"]`);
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
    const dispatchFeedback = async (prompt) => {
        if (!snap.sessionId)
            return;
        const ok = await sendToSession(snap.sessionId, prompt);
        if (!ok) {
            await store.refresh(snap.sessionId, { autoOpen: false });
        }
    };
    const submitComposer = async () => {
        if (!composer || !doc)
            return;
        const text = composer.text.trim();
        if (!text)
            return;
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
                await dispatchFeedback(buildAiFeedbackPrompt({
                    docId: doc.id,
                    title: doc.title,
                    kind: activeKind,
                    tabId: activeTab?.id,
                    anchorRef: composer.anchor?.ref,
                    commentId: created.comment.id,
                    quote,
                    userMessage: text,
                }));
            }
            return;
        }
        const suggestHint = activeKind === 'doc' && snap.mode === 'suggest'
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
    const handleReplyComment = async (comment, body, sendToAi) => {
        if (!doc)
            return;
        const res = await store.replyComment({ commentId: comment.id, body, sendToAi });
        if (res && sendToAi) {
            await dispatchFeedback(buildAiFeedbackPrompt({
                docId: doc.id,
                title: doc.title,
                kind: activeKind,
                tabId: activeTab?.id,
                anchorRef: comment.anchor?.ref,
                commentId: comment.id,
                quote: comment.quote,
                userMessage: body,
            }));
        }
    };
    const openWorkspaceDialog = async (kind) => {
        setWorkspaceModal(kind);
        if (kind === 'save') {
            const defaultExt = activeKind === 'sheet' ? '.csv' : '.md';
            const fallback = sanitizeFileName(localTitle || (activeKind === 'sheet' ? 'sheet' : 'document'), defaultExt);
            setWorkspacePathInput(doc?.sourcePath && doc.sourcePath.endsWith(defaultExt) ? doc.sourcePath : fallback);
        }
        else {
            setWorkspacePathInput('');
        }
        await store.loadWorkspaceFiles();
    };
    const confirmWorkspaceDialog = async () => {
        const target = workspacePathInput.trim();
        if (!target)
            return;
        if (workspaceModal === 'import') {
            const imported = await store.importWorkspaceFile(target);
            if (imported)
                setWorkspaceModal(null);
        }
        else if (workspaceModal === 'save') {
            const saved = await store.saveWorkspaceFile(target);
            if (saved)
                setWorkspaceModal(null);
        }
    };
    const handlePickImageFile = (file) => {
        if (!file)
            return;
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
            if (!imageAlt)
                setImageAlt(file.name.replace(/\.[^.]+$/, ''));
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
                icon: item.id === snap.activeDocId ? _jsx("span", { children: "\u2713" }) : _jsx("span", {}),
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
    const activeModeLabels = activeKind === 'sheet'
        ? { rich: '表格编辑', review: '阅读批注', source: 'JSON 源码' }
        : modeLabels;
    const exportItems = activeKind === 'sheet'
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
        if (!name)
            return;
        if (newTabKind === 'sheet') {
            void store.addTab(name, '', 'sheet');
        }
        else {
            void store.addTab(name, `## ${name}\n\n在这里撰写内容…`, 'doc');
        }
    };
    const totalPendingBadge = openComments.length + pendingSuggestions.length;
    return (_jsxs("aside", { className: "sessivra-doc-pane", "data-sessivra-doc-pane": "true", "data-fullscreen": snap.fullscreen, style: style, "aria-label": "Sessivra \u534F\u4F5C\u6587\u6863", children: [_jsx("style", { children: docPaneStyles }), _jsxs("header", { className: "sessivra-doc-topbar", children: [_jsxs("div", { className: "sessivra-doc-topbar-left", children: [doc && activeKind === 'doc' && (_jsx("button", { type: "button", className: "sessivra-doc-icon-btn", "data-sessivra-outline-toggle": "true", title: showOutline ? '收起目录大纲' : '展开目录大纲', "aria-label": showOutline ? '收起目录大纲' : '展开目录大纲', "aria-pressed": showOutline, onClick: () => setShowOutline(prev => !prev), children: _jsx("svg", { "aria-hidden": "true", width: "15", height: "15", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", children: _jsx("path", { d: "M2.5 4h11M2.5 8h8M2.5 12h9.5" }) }) })), _jsx(Menu, { open: docMenuOpen, portal: true, autoFocus: true, align: "start", onClose: () => setDocMenuOpen(false), anchor: _jsxs("button", { type: "button", className: "sessivra-doc-switcher", "aria-label": "\u5207\u6362\u534F\u4F5C\u6587\u6863", onClick: () => setDocMenuOpen(!docMenuOpen), children: [_jsx("span", { className: "sessivra-doc-switcher-title", children: doc ? `${activeKind === 'sheet' ? '⊞ ' : ''}${doc.title}` : '协作文档 / 表格' }), _jsx("span", { "aria-hidden": "true", children: "\u25BE" })] }), items: docMenuItems, onSelect: selected => {
                                    setDocMenuOpen(false);
                                    if (selected === 'action:new-doc') {
                                        void store.createDoc('未命名方案文档', '## 背景与目标\n\n在这里撰写方案要点…', 'doc');
                                    }
                                    else if (selected === 'action:new-sheet') {
                                        void store.createDoc('未命名协作表格', '', 'sheet');
                                    }
                                    else if (selected === 'action:add-doc-tab') {
                                        setNewTabKind('doc');
                                        setAddingTab(true);
                                        setNewTabTitle('');
                                    }
                                    else if (selected === 'action:add-sheet-tab') {
                                        setNewTabKind('sheet');
                                        setAddingTab(true);
                                        setNewTabTitle('');
                                    }
                                    else if (selected === 'action:import') {
                                        void openWorkspaceDialog('import');
                                    }
                                    else if (selected === 'action:delete' && doc) {
                                        void store.removeDoc(doc.id);
                                    }
                                    else if (selected.startsWith('doc:')) {
                                        void store.selectDoc(selected.slice(4));
                                    }
                                } })] }), _jsxs("div", { className: "sessivra-doc-topbar-right", children: [doc && (_jsxs(_Fragment, { children: [_jsx(Menu, { open: modeMenuOpen, portal: true, autoFocus: true, align: "end", onClose: () => setModeMenuOpen(false), anchor: _jsxs("button", { type: "button", className: "sessivra-doc-btn", "data-active": activeKind === 'doc' && snap.mode === 'suggest', "aria-label": "\u5207\u6362\u7F16\u8F91\u6A21\u5F0F", onClick: () => setModeMenuOpen(!modeMenuOpen), children: [_jsx("span", { children: activeModeLabels[snap.mode] ?? (activeKind === 'sheet' ? '表格编辑' : modeLabels[snap.mode]) }), _jsx("span", { "aria-hidden": "true", children: "\u25BE" })] }), items: Object.keys(activeModeLabels).map(m => ({
                                            id: m,
                                            label: activeModeLabels[m],
                                            icon: m === snap.mode ? _jsx("span", { children: "\u2713" }) : _jsx("span", {}),
                                        })), onSelect: id => {
                                            setModeMenuOpen(false);
                                            store.setMode(id);
                                        } }), _jsx(Menu, { open: exportMenuOpen, portal: true, autoFocus: true, align: "end", onClose: () => setExportMenuOpen(false), anchor: _jsx("button", { type: "button", className: "sessivra-doc-btn", "aria-label": "\u5BFC\u51FA\u6216\u4FDD\u5B58\u6587\u6863", onClick: () => setExportMenuOpen(!exportMenuOpen), children: "\u5BFC\u51FA \u25BE" }), items: exportItems, onSelect: id => {
                                            setExportMenuOpen(false);
                                            if (activeKind === 'sheet') {
                                                const sheet = parseSheetContent(localContent);
                                                const evaluated = evaluateSheet(sheet);
                                                if (id === 'copy-csv') {
                                                    void navigator.clipboard?.writeText(sheetToCsv(sheet, evaluated));
                                                }
                                                else if (id === 'copy-sheet-md') {
                                                    void navigator.clipboard?.writeText(sheetToMarkdownTable(sheet, evaluated));
                                                }
                                                else if (id === 'download-csv') {
                                                    downloadTextFile(sanitizeFileName(localTitle, '.csv'), sheetToCsv(sheet, evaluated), 'text/csv;charset=utf-8');
                                                }
                                                else if (id === 'download-sheet-md') {
                                                    downloadTextFile(sanitizeFileName(localTitle, '.md'), `# ${localTitle}\n\n${sheetToMarkdownTable(sheet, evaluated)}\n`, 'text/markdown;charset=utf-8');
                                                }
                                                else if (id === 'save-workspace') {
                                                    void openWorkspaceDialog('save');
                                                }
                                                return;
                                            }
                                            if (id === 'copy-md') {
                                                void navigator.clipboard?.writeText(localContent);
                                            }
                                            else if (id === 'download-md') {
                                                downloadTextFile(sanitizeFileName(localTitle, '.md'), localContent, 'text/markdown;charset=utf-8');
                                            }
                                            else if (id === 'download-html') {
                                                downloadTextFile(sanitizeFileName(localTitle, '.html'), renderDocHtmlExport(localTitle, localContent), 'text/html;charset=utf-8');
                                            }
                                            else if (id === 'save-workspace') {
                                                void openWorkspaceDialog('save');
                                            }
                                        } }), _jsx("button", { type: "button", className: "sessivra-doc-btn", "data-active": snap.showComments && snap.rightPanel === 'history', "aria-label": "\u67E5\u770B\u7248\u672C\u5386\u53F2", onClick: () => {
                                            if (snap.showComments && snap.rightPanel === 'history') {
                                                store.setShowComments(false);
                                            }
                                            else {
                                                store.setRightPanel('history');
                                            }
                                        }, children: "\u5386\u53F2" }), _jsxs("button", { type: "button", className: "sessivra-doc-btn", "data-active": snap.showComments && snap.rightPanel !== 'history', "aria-label": "\u5207\u6362\u6279\u6CE8\u4E0E\u4FEE\u8BA2\u680F", onClick: () => {
                                            if (snap.showComments && snap.rightPanel !== 'history') {
                                                store.setShowComments(false);
                                            }
                                            else {
                                                store.setRightPanel(pendingSuggestions.length > 0 && openComments.length === 0 ? 'suggestions' : 'comments');
                                            }
                                        }, children: [_jsx("span", { children: "\u5BA1\u9605" }), totalPendingBadge > 0 && _jsx("span", { className: "sessivra-doc-badge", children: totalPendingBadge })] })] })), _jsx("button", { type: "button", className: "sessivra-doc-icon-btn", title: snap.fullscreen ? '还原分屏' : '全屏展开', "aria-label": snap.fullscreen ? '还原分屏' : '全屏展开', onClick: () => store.setFullscreen(!snap.fullscreen), children: snap.fullscreen ? '⤡' : '⤢' }), _jsx("button", { type: "button", className: "sessivra-doc-icon-btn", title: "\u5173\u95ED\u6587\u6863\u9762\u677F", "aria-label": "\u5173\u95ED\u6587\u6863\u9762\u677F", onClick: () => store.setOpen(false), children: "\u00D7" })] })] }), doc && ((doc.tabs && doc.tabs.length > 0) || addingTab) && (_jsxs("div", { className: "sessivra-doc-tabs", "data-sessivra-doc-tabs": "true", role: "tablist", "aria-label": "\u6587\u6863\u9875\u7B7E", children: [(doc.tabs ?? []).map(tab => {
                        const isActive = activeTab?.id === tab.id;
                        const tabKind = tab.kind ?? doc.kind ?? 'doc';
                        if (renamingTabId === tab.id) {
                            return (_jsx("input", { className: "sessivra-doc-edit-input", style: { width: 120, height: 24, padding: '2px 6px', fontSize: 12 }, autoFocus: true, value: renamingTabTitle, onChange: e => setRenamingTabTitle(e.target.value), onBlur: () => {
                                    const next = renamingTabTitle.trim();
                                    setRenamingTabId(null);
                                    if (next && next !== tab.title)
                                        void store.renameTab(tab.id, next);
                                }, onKeyDown: e => {
                                    if (e.key === 'Enter') {
                                        const next = renamingTabTitle.trim();
                                        setRenamingTabId(null);
                                        if (next && next !== tab.title)
                                            void store.renameTab(tab.id, next);
                                    }
                                    else if (e.key === 'Escape') {
                                        setRenamingTabId(null);
                                    }
                                } }, tab.id));
                        }
                        return (_jsxs("div", { role: "tab", "aria-selected": isActive, className: "sessivra-doc-tab", "data-active": isActive, "data-doc-tab-id": tab.id, onClick: () => store.selectTab(tab.id), onDoubleClick: () => {
                                setRenamingTabId(tab.id);
                                setRenamingTabTitle(tab.title);
                            }, title: "\u70B9\u51FB\u5207\u6362\uFF0C\u53CC\u51FB\u91CD\u547D\u540D", children: [_jsx("span", { children: `${tabKind === 'sheet' ? '⊞ ' : ''}${tab.title}` }), (doc.tabs?.length ?? 0) > 1 && (_jsx("button", { type: "button", className: "sessivra-doc-tab-close", "aria-label": `删除页签 ${tab.title}`, onClick: e => {
                                        e.stopPropagation();
                                        void store.removeTab(tab.id);
                                    }, children: "\u00D7" }))] }, tab.id));
                    }), addingTab ? (_jsxs("span", { style: { display: 'inline-flex', alignItems: 'center', gap: 4 }, children: [_jsxs("select", { className: "sessivra-sheet-select", "aria-label": "\u65B0\u9875\u7B7E\u7C7B\u578B", style: { height: 24 }, value: newTabKind, onChange: e => setNewTabKind(e.target.value), children: [_jsx("option", { value: "doc", children: "\u6587\u6863" }), _jsx("option", { value: "sheet", children: "\u8868\u683C" })] }), _jsx("input", { className: "sessivra-doc-edit-input", "aria-label": "\u65B0\u9875\u7B7E\u540D\u79F0", placeholder: "\u9875\u7B7E\u540D\u79F0\uFF0C\u56DE\u8F66\u786E\u8BA4", style: { width: 130, height: 24, padding: '2px 6px', fontSize: 12 }, autoFocus: true, value: newTabTitle, onChange: e => setNewTabTitle(e.target.value), onKeyDown: e => {
                                    if (e.key === 'Enter') {
                                        confirmAddTab();
                                    }
                                    else if (e.key === 'Escape') {
                                        setAddingTab(false);
                                    }
                                } }), _jsx("button", { type: "button", className: "sessivra-doc-btn", style: { height: 24, padding: '0 6px' }, onClick: confirmAddTab, children: "\u6DFB\u52A0" }), _jsx("button", { type: "button", className: "sessivra-doc-icon-btn", style: { width: 22, height: 22 }, "aria-label": "\u53D6\u6D88\u65B0\u589E\u9875\u7B7E", onClick: () => setAddingTab(false), children: "\u00D7" })] })) : (_jsx("button", { type: "button", className: "sessivra-doc-tab", "aria-label": "\u65B0\u589E\u9875\u7B7E", onClick: () => {
                            setNewTabKind(activeKind === 'sheet' ? 'sheet' : 'doc');
                            setAddingTab(true);
                            setNewTabTitle('');
                        }, children: "+ \u9875\u7B7E" }))] })), (snap.error || snap.notice) && (_jsxs("div", { className: "sessivra-doc-banner", "data-tone": snap.error ? 'error' : 'info', role: "status", children: [_jsx("span", { children: snap.error ?? snap.notice }), _jsxs("span", { style: { display: 'inline-flex', gap: 6 }, children: [snap.error && (_jsx("button", { type: "button", className: "sessivra-doc-btn", onClick: () => void store.refresh(snap.sessionId, { autoOpen: false }), children: "\u5237\u65B0\u6700\u65B0" })), _jsx("button", { type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u5173\u95ED\u63D0\u793A", onClick: () => store.clearNotice(), children: "\u00D7" })] })] })), !doc ? (_jsxs("div", { className: "sessivra-doc-empty", children: [_jsx("div", { style: { fontSize: 15, fontWeight: 600, color: 'var(--dsw-alias-label-primary,#1f2328)' }, children: "\u5F53\u524D\u4F1A\u8BDD\u8FD8\u6CA1\u6709\u534F\u4F5C\u6587\u6863\u6216\u8868\u683C" }), _jsx("div", { style: { fontSize: 12.5, maxWidth: 300 }, children: "\u4F60\u53EF\u4EE5\u76F4\u63A5\u8BA9\u5DE6\u4FA7 AI \u5E2E\u4F60\u8D77\u8349\u65B9\u6848\u6587\u6863\u6216\u6D4B\u7B97\u8868\u683C\uFF0C\u6216\u8005\u624B\u52A8\u65B0\u5EFA / \u4ECE\u5DE5\u4F5C\u533A\u5BFC\u5165 .md\u3001.csv \u6587\u4EF6\u3002" }), _jsxs("div", { style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }, children: [_jsx("button", { type: "button", className: "sessivra-doc-btn", onClick: () => void store.createDoc('未命名方案文档', '## 方案概述\n\n在这里撰写内容…', 'doc'), children: "+ \u65B0\u5EFA\u6587\u6863" }), _jsx("button", { type: "button", className: "sessivra-doc-btn", onClick: () => void store.createDoc('未命名协作表格', '', 'sheet'), children: "+ \u65B0\u5EFA\u8868\u683C" }), _jsx("button", { type: "button", className: "sessivra-doc-btn", onClick: () => void openWorkspaceDialog('import'), children: "\u4ECE\u5DE5\u4F5C\u533A\u5BFC\u5165 (.md / .csv)" })] })] })) : (_jsxs("div", { className: "sessivra-doc-body", children: [showOutline && activeKind === 'doc' && (_jsxs("nav", { className: "sessivra-doc-outline", "data-sessivra-doc-outline": "true", "aria-label": "\u6587\u6863\u76EE\u5F55\u5927\u7EB2", children: [_jsxs("div", { className: "sessivra-doc-outline-head", children: [_jsx("span", { children: "\u76EE\u5F55\u5927\u7EB2" }), _jsx("button", { type: "button", className: "sessivra-doc-icon-btn", style: { width: 22, height: 22 }, "aria-label": "\u6536\u8D77\u76EE\u5F55\u5927\u7EB2", onClick: () => setShowOutline(false), children: "\u00D7" })] }), _jsx("div", { className: "sessivra-doc-outline-list", children: outline.length === 0 ? (_jsx("div", { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)', padding: '8px 6px' }, children: "\u6682\u65E0\u6807\u9898\u3002\u6DFB\u52A0 `#` \u6216 `##` \u6807\u9898\u540E\u5C06\u81EA\u52A8\u751F\u6210\u76EE\u5F55\u3002" })) : (outline.map(item => (_jsx("button", { type: "button", className: "sessivra-doc-outline-item", "data-active": activeOutlineBlock === item.blockIndex, style: { paddingLeft: 8 + (item.level - 1) * 12 }, title: item.text, onClick: () => jumpToBlock(item.blockIndex), children: item.text }, item.blockIndex)))) })] })), _jsxs("div", { ref: scrollRef, className: "sessivra-doc-scroll", onMouseUp: handleMouseUpInDoc, children: [_jsxs("div", { className: "sessivra-doc-page", style: activeKind === 'sheet' ? { maxWidth: 1080 } : undefined, children: [_jsx("input", { className: "sessivra-doc-title-input", "aria-label": "\u6587\u6863\u6807\u9898", value: localTitle, onChange: e => handleTitleChange(e.target.value), readOnly: snap.mode === 'review' }), _jsxs("div", { className: "sessivra-doc-meta", children: [_jsxs("span", { children: ["\u7248\u672C v", doc.revision] }), _jsxs("span", { children: ["\u6700\u8FD1\u7F16\u8F91\uFF1A", doc.lastEditedBy === 'assistant' ? 'AI 助手' : '我'] }), activeKind === 'doc' && snap.mode === 'suggest' && (_jsx("span", { style: { color: '#15803d', fontWeight: 600 }, children: "\u4FEE\u8BA2\u5EFA\u8BAE\u6A21\u5F0F\uFF1A\u7F16\u8F91\u5C06\u751F\u6210\u5F85\u786E\u8BA4\u5EFA\u8BAE" })), doc.sourcePath && _jsxs("span", { children: ["\u5DE5\u4F5C\u533A\uFF1A", doc.sourcePath] }), snap.saving && _jsx("span", { children: "\u4FDD\u5B58\u4E2D\u2026" }), !(doc.tabs && doc.tabs.length > 0) && (_jsx("button", { type: "button", className: "sessivra-doc-block-btn", style: { width: 'auto', padding: '0 6px', fontSize: 11 }, onClick: () => {
                                                    setNewTabKind(activeKind === 'sheet' ? 'sheet' : 'doc');
                                                    setAddingTab(true);
                                                    setNewTabTitle('');
                                                }, children: "+ \u6DFB\u52A0\u9875\u7B7E" }))] }), activeKind === 'sheet' ? (snap.mode === 'source' ? (_jsx("textarea", { className: "sessivra-doc-source-area", "aria-label": "\u8868\u683C JSON \u6E90\u7801\u7F16\u8F91\u5668", value: localContent, onChange: e => handleContentChange(e.target.value), spellCheck: false })) : (_jsx(DocSheetEditor, { content: localContent, readOnly: snap.mode === 'review', comments: tabComments, onSelectComment: id => store.selectComment(id), onChangeContent: handleContentChange, onRequestComment: (anchorRef, quote) => {
                                            setComposer({
                                                kind: 'comment',
                                                quote,
                                                anchor: anchorFromRef(anchorRef),
                                                text: '',
                                                sendToAi: true,
                                            });
                                        }, onRequestAskAi: (anchorRef, quote, instruction) => {
                                            if (instruction) {
                                                void dispatchFeedback(buildAiFeedbackPrompt({
                                                    docId: doc.id,
                                                    title: doc.title,
                                                    kind: 'sheet',
                                                    tabId: activeTab?.id,
                                                    anchorRef,
                                                    quote,
                                                    userMessage: instruction,
                                                }));
                                            }
                                            else {
                                                setComposer({
                                                    kind: 'ask',
                                                    quote,
                                                    anchor: anchorFromRef(anchorRef),
                                                    text: '',
                                                    sendToAi: true,
                                                });
                                            }
                                        } }))) : (_jsx(RichDocEditor, { content: localContent, mode: snap.mode, comments: tabComments, suggestions: pendingSuggestions, selectedCommentId: snap.selectedCommentId, onSelectComment: id => store.selectComment(id), onChangeContent: handleContentChange, onProposeEdit: (oldText, newText) => {
                                            void store.addSuggestion({ oldText, newText, reason: '修订建议模式编辑' });
                                        }, onDecideSuggestion: (id, decision) => {
                                            void store.decideSuggestion(id, decision);
                                        }, onQuickRewrite: (blockText, instruction) => {
                                            const finalInstruction = snap.mode === 'suggest'
                                                ? `${instruction}（请使用 doc_suggest 提出修改建议，不要直接覆盖原文。）`
                                                : instruction;
                                            void dispatchFeedback(buildAiFeedbackPrompt({
                                                docId: doc.id,
                                                title: doc.title,
                                                kind: 'doc',
                                                tabId: activeTab?.id,
                                                quote: blockText,
                                                userMessage: finalInstruction,
                                            }));
                                        }, onCustomAskBlock: blockText => {
                                            setComposer({ kind: 'ask', quote: blockText, text: '', sendToAi: true });
                                        } }))] }), selectionBar && activeKind === 'doc' && (_jsxs("div", { className: "sessivra-doc-selection-bar", style: { top: selectionBar.top, left: selectionBar.left }, onMouseDown: e => e.preventDefault(), children: [_jsx("button", { type: "button", className: "sessivra-doc-tool-btn", onClick: () => {
                                            setComposer({ kind: 'comment', quote: selectionBar.quote, text: '', sendToAi: true });
                                            setSelectionBar(null);
                                        }, children: "\uD83D\uDCAC \u6279\u6CE8" }), _jsx("button", { type: "button", className: "sessivra-doc-tool-btn", onClick: () => {
                                            setComposer({ kind: 'ask', quote: selectionBar.quote, text: '', sendToAi: true });
                                            setSelectionBar(null);
                                        }, children: "\u2728 \u95EE AI" })] })), composer && (_jsxs("div", { className: "sessivra-doc-composer-pop", "data-sessivra-doc-composer": composer.kind, children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }, children: [_jsx("strong", { style: { fontSize: 12.5 }, children: composer.kind === 'comment'
                                                    ? composer.anchor?.ref
                                                        ? `添加批注 (${composer.anchor.ref})`
                                                        : '添加行内批注'
                                                    : composer.anchor?.ref
                                                        ? `针对 ${composer.anchor.ref} 问 AI`
                                                        : '针对选中内容问 AI' }), _jsx("button", { type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u53D6\u6D88", onClick: () => setComposer(null), children: "\u00D7" })] }), composer.quote && _jsxs("div", { className: "sessivra-doc-card-quote", children: ["\u201C", composer.quote, "\u201D"] }), _jsx("textarea", { className: "sessivra-doc-edit-input", autoFocus: true, rows: 3, placeholder: composer.kind === 'comment' ? '写下批注或希望 AI 修改的内容…' : '告诉 AI 你想怎么修改或追问什么…', value: composer.text, onChange: e => setComposer({ ...composer, text: e.target.value }), onKeyDown: e => {
                                            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                                e.preventDefault();
                                                void submitComposer();
                                            }
                                            else if (e.key === 'Escape') {
                                                setComposer(null);
                                            }
                                        } }), _jsxs("div", { className: "sessivra-doc-reply-foot", style: { marginTop: 8 }, children: [composer.kind === 'comment' ? (_jsxs("label", { className: "sessivra-doc-send-toggle", children: [_jsx("input", { type: "checkbox", checked: composer.sendToAi, onChange: e => setComposer({ ...composer, sendToAi: e.target.checked }) }), _jsx("span", { children: "\u53D1\u9001\u7ED9 AI" })] })) : (_jsx("span", { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary,#6b7280)' }, children: "\u5C06\u76F4\u63A5\u53D1\u9001\u5230\u5F53\u524D\u5DE6\u4FA7\u4F1A\u8BDD" })), _jsx("button", { type: "button", className: "sessivra-doc-btn", disabled: !composer.text.trim(), onClick: () => void submitComposer(), children: composer.kind === 'comment' ? (composer.sendToAi ? '批注并发送 ↑' : '仅保存批注') : '发送给 AI ↑' })] })] })), activeKind === 'doc' && (_jsxs("div", { className: "sessivra-doc-toolbar", role: "toolbar", "aria-label": "\u6587\u6863\u5FEB\u6377\u5DE5\u5177\u680F", children: [_jsxs("button", { type: "button", className: "sessivra-doc-tool-btn", title: "\u63D2\u5165\u4E8C\u7EA7\u6807\u9898", onClick: () => insertSnippet('## 新章节标题'), children: ["T", _jsx("sub", { children: "T" })] }), _jsx("button", { type: "button", className: "sessivra-doc-tool-btn", title: "\u63D2\u5165\u8868\u683C", onClick: () => insertSnippet('| 项目 | 说明 | 备注 |\n| --- | --- | --- |\n| 示例 | 内容 | — |'), children: "\u8868\u683C" }), _jsx("button", { type: "button", className: "sessivra-doc-tool-btn", title: "\u63D2\u5165\u5217\u8868", onClick: () => insertSnippet('- 要点一\n- 要点二'), children: "\u5217\u8868" }), _jsx("button", { type: "button", className: "sessivra-doc-tool-btn", title: "\u63D2\u5165\u5F85\u529E\u6E05\u5355", onClick: () => insertSnippet('- [ ] 待办事项一\n- [ ] 待办事项二'), children: "\u5F85\u529E" }), _jsx("button", { type: "button", className: "sessivra-doc-tool-btn", title: "\u63D2\u5165\u4EE3\u7801\u5757", onClick: () => insertSnippet('```\n// 代码内容\n```'), children: "\u4EE3\u7801" }), _jsx("button", { type: "button", className: "sessivra-doc-tool-btn", title: "\u63D2\u5165 Mermaid \u6D41\u7A0B\u56FE", onClick: () => insertSnippet('```mermaid\nflowchart LR\n  A[输入内容] -->|过滤| B[整理归档]\n  B --> C[知识库]\n```'), children: "\u6D41\u7A0B\u56FE" }), _jsx("button", { type: "button", className: "sessivra-doc-tool-btn", title: "\u63D2\u5165\u56FE\u7247", onClick: () => {
                                            setImageError('');
                                            setImageModal(true);
                                        }, children: "\u56FE\u7247" }), _jsx("span", { className: "sessivra-doc-tool-sep", "aria-hidden": "true" }), _jsx("button", { type: "button", className: "sessivra-doc-tool-btn", title: "\u6DFB\u52A0\u6279\u6CE8", onClick: () => {
                                            const selected = window.getSelection?.()?.toString().trim() ?? '';
                                            setComposer({ kind: 'comment', quote: selected.slice(0, 600), text: '', sendToAi: true });
                                        }, children: "\uD83D\uDCAC \u6279\u6CE8" }), _jsx("button", { type: "button", className: "sessivra-doc-tool-btn", title: "\u9488\u5BF9\u6587\u6863\u5411 AI \u63D0\u95EE\u6216\u63D0\u51FA\u4FEE\u6539", onClick: () => {
                                            const selected = window.getSelection?.()?.toString().trim() ?? '';
                                            setComposer({ kind: 'ask', quote: selected.slice(0, 600), text: '', sendToAi: true });
                                        }, children: "\u2728 \u95EE AI" })] }))] }), snap.showComments && (_jsxs("section", { className: "sessivra-doc-comments", "aria-label": "\u6587\u6863\u5BA1\u9605\u4E0E\u5386\u53F2\u680F", children: [_jsxs("div", { className: "sessivra-doc-inspector-tabs", role: "tablist", children: [_jsxs("button", { type: "button", role: "tab", "aria-selected": snap.rightPanel === 'comments', className: "sessivra-doc-inspector-tab", "data-active": snap.rightPanel === 'comments', onClick: () => store.setRightPanel('comments'), children: [_jsx("span", { children: "\u6279\u6CE8" }), openComments.length > 0 && _jsx("span", { className: "sessivra-doc-badge", children: openComments.length })] }), _jsxs("button", { type: "button", role: "tab", "aria-selected": snap.rightPanel === 'suggestions', className: "sessivra-doc-inspector-tab", "data-active": snap.rightPanel === 'suggestions', onClick: () => store.setRightPanel('suggestions'), children: [_jsx("span", { children: "\u4FEE\u8BA2" }), pendingSuggestions.length > 0 && _jsx("span", { className: "sessivra-doc-badge", children: pendingSuggestions.length })] }), _jsx("button", { type: "button", role: "tab", "aria-selected": snap.rightPanel === 'history', className: "sessivra-doc-inspector-tab", "data-active": snap.rightPanel === 'history', onClick: () => store.setRightPanel('history'), children: _jsx("span", { children: "\u5386\u53F2" }) })] }), snap.rightPanel === 'comments' && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "sessivra-doc-comments-head", children: [_jsxs("span", { children: ["\u6279\u6CE8 (", openComments.length, ")"] }), _jsxs("label", { className: "sessivra-doc-send-toggle", children: [_jsx("input", { type: "checkbox", checked: showResolved, onChange: e => setShowResolved(e.target.checked) }), _jsx("span", { children: "\u663E\u793A\u5DF2\u89E3\u51B3" })] })] }), _jsx("div", { className: "sessivra-doc-comments-list", children: visibleComments.length === 0 ? (_jsx("div", { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)', padding: '12px 4px' }, children: "\u6682\u65E0\u672A\u89E3\u51B3\u6279\u6CE8\u3002\u5728\u5DE6\u4FA7\u6587\u6863\u5212\u9009\u4EFB\u610F\u6587\u5B57\uFF0C\u5373\u53EF\u6DFB\u52A0\u6279\u6CE8\u6216\u76F4\u63A5\u95EE AI\uFF1BAI \u9047\u5230\u4E0D\u786E\u5B9A\u5047\u8BBE\u65F6\u4E5F\u4F1A\u4E3B\u52A8\u5728\u8FD9\u91CC\u5411\u4F60\u63D0\u95EE\u3002" })) : (visibleComments.map(comment => (_jsx(CommentCard, { comment: comment, selected: snap.selectedCommentId === comment.id, onSelect: () => store.selectComment(comment.id), onReply: (body, sendToAi) => handleReplyComment(comment, body, sendToAi), onToggleResolve: () => void store.setCommentStatus(comment.id, comment.status === 'resolved' ? 'open' : 'resolved'), onDelete: () => void store.deleteComment(comment.id) }, comment.id)))) })] })), snap.rightPanel === 'suggestions' && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "sessivra-doc-comments-head", children: [_jsxs("span", { children: ["\u4FEE\u8BA2\u5EFA\u8BAE (", pendingSuggestions.length, ")"] }), _jsxs("label", { className: "sessivra-doc-send-toggle", children: [_jsx("input", { type: "checkbox", checked: showDecidedSuggestions, onChange: e => setShowDecidedSuggestions(e.target.checked) }), _jsx("span", { children: "\u542B\u5DF2\u5904\u7406" })] })] }), _jsx("div", { className: "sessivra-doc-comments-list", children: visibleSuggestions.length === 0 ? (_jsx("div", { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)', padding: '12px 4px' }, children: "\u6682\u65E0\u5F85\u5BA1\u6838\u4FEE\u8BA2\u5EFA\u8BAE\u3002\u5207\u6362\u5230\u300C\u4FEE\u8BA2\u5EFA\u8BAE\u300D\u6A21\u5F0F\u7F16\u8F91\u6BB5\u843D\uFF0C\u6216\u8BA9 AI \u63D0\u51FA\u4FEE\u6539\u5EFA\u8BAE\uFF08doc_suggest\uFF09\u5373\u53EF\u5728\u6B64\u9010\u6761\u63A5\u53D7\u6216\u62D2\u7EDD\u3002" })) : (visibleSuggestions.map(suggestion => (_jsx(SuggestionCard, { suggestion: suggestion, onDecide: decision => void store.decideSuggestion(suggestion.id, decision) }, suggestion.id)))) })] })), snap.rightPanel === 'history' && (_jsxs(_Fragment, { children: [_jsx("div", { className: "sessivra-doc-comments-head", children: _jsxs("span", { children: ["\u7248\u672C\u5386\u53F2\uFF08\u5F53\u524D v", doc.revision, "\uFF09"] }) }), _jsx("div", { className: "sessivra-doc-comments-list", children: historyList.length === 0 ? (_jsxs("div", { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)', padding: '12px 4px' }, children: ["\u5F53\u524D\u4E3A\u521D\u59CB\u7248\u672C v", doc.revision, "\uFF0C\u540E\u7EED\u6BCF\u6B21\u7F16\u8F91\u4E0E\u4FEE\u8BA2\u90FD\u4F1A\u81EA\u52A8\u7559\u5B58\u5FEB\u7167\uFF0C\u652F\u6301\u5BF9\u6BD4\u4E0E\u4E00\u952E\u56DE\u6EDA\u3002"] })) : (historyList.map(snapshot => (_jsx(HistoryCard, { snapshot: snapshot, currentContent: localContent, activeTabId: activeTab?.id, expanded: expandedHistoryRev === snapshot.revision, onToggle: () => setExpandedHistoryRev(prev => (prev === snapshot.revision ? undefined : snapshot.revision)), onRestore: () => void store.restoreVersion(snapshot.revision) }, snapshot.revision)))) })] }))] }))] })), imageModal && (_jsx("div", { className: "sessivra-doc-modal-backdrop", onClick: () => setImageModal(false), children: _jsxs("div", { className: "sessivra-doc-modal", onClick: e => e.stopPropagation(), role: "dialog", "aria-label": "\u63D2\u5165\u56FE\u7247", children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }, children: [_jsx("strong", { style: { fontSize: 13.5 }, children: "\u63D2\u5165\u56FE\u7247" }), _jsx("button", { type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u5173\u95ED\u5F39\u7A97", onClick: () => setImageModal(false), children: "\u00D7" })] }), _jsx("input", { type: "file", accept: "image/png,image/jpeg,image/gif,image/webp", "aria-label": "\u9009\u62E9\u672C\u5730\u56FE\u7247", onChange: e => handlePickImageFile(e.target.files?.[0]) }), _jsx("input", { className: "sessivra-doc-edit-input", "aria-label": "\u56FE\u7247\u94FE\u63A5", placeholder: "\u6216\u7C98\u8D34\u56FE\u7247\u94FE\u63A5\uFF08https://...\uFF09", value: imageUrl, onChange: e => {
                                setImageUrl(e.target.value);
                                setImageError('');
                            } }), _jsx("input", { className: "sessivra-doc-edit-input", "aria-label": "\u56FE\u7247\u8BF4\u660E", placeholder: "\u56FE\u7247\u8BF4\u660E\uFF08\u53EF\u9009\uFF09", value: imageAlt, onChange: e => setImageAlt(e.target.value) }), imageError && _jsx("div", { style: { fontSize: 12, color: '#b91c1c' }, children: imageError }), _jsxs("div", { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 }, children: [_jsx("button", { type: "button", className: "sessivra-doc-btn", onClick: () => setImageModal(false), children: "\u53D6\u6D88" }), _jsx("button", { type: "button", className: "sessivra-doc-btn", disabled: !imageUrl.trim(), onClick: confirmInsertImage, children: "\u63D2\u5165\u56FE\u7247" })] })] }) })), workspaceModal && (_jsx("div", { className: "sessivra-doc-modal-backdrop", onClick: () => setWorkspaceModal(null), children: _jsxs("div", { className: "sessivra-doc-modal", onClick: e => e.stopPropagation(), role: "dialog", "aria-label": "\u5DE5\u4F5C\u533A\u6587\u4EF6", children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }, children: [_jsx("strong", { style: { fontSize: 13.5 }, children: workspaceModal === 'import'
                                        ? '从工作区导入文件 (.md / .csv)'
                                        : activeKind === 'sheet'
                                            ? '保存表格到工作区 (.csv / .md)'
                                            : '保存到工作区 Markdown 文件' }), _jsx("button", { type: "button", className: "sessivra-doc-icon-btn", "aria-label": "\u5173\u95ED\u5F39\u7A97", onClick: () => setWorkspaceModal(null), children: "\u00D7" })] }), _jsxs("div", { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary,#6b7280)' }, children: ["\u5DE5\u4F5C\u533A\uFF1A", snap.workspace ?? '未检测到工作区目录'] }), _jsx("input", { className: "sessivra-doc-edit-input", placeholder: workspaceModal === 'import'
                                ? '相对路径，例如 docs/spec.md 或 data/budget.csv'
                                : activeKind === 'sheet'
                                    ? '相对路径，例如 data/budget.csv 或 docs/table.md'
                                    : '相对路径，例如 docs/proposal.md', value: workspacePathInput, onChange: e => setWorkspacePathInput(e.target.value), onKeyDown: e => {
                                if (e.key === 'Enter')
                                    void confirmWorkspaceDialog();
                            } }), snap.workspaceFiles.length > 0 && (_jsx("div", { className: "sessivra-doc-file-list", children: snap.workspaceFiles.map(file => (_jsx("button", { type: "button", className: "sessivra-doc-file-item", onClick: () => setWorkspacePathInput(file), children: file }, file))) })), _jsxs("div", { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 }, children: [_jsx("button", { type: "button", className: "sessivra-doc-btn", onClick: () => setWorkspaceModal(null), children: "\u53D6\u6D88" }), _jsx("button", { type: "button", className: "sessivra-doc-btn", disabled: !workspacePathInput.trim() || !snap.workspace, onClick: () => void confirmWorkspaceDialog(), children: workspaceModal === 'import' ? '导入' : '保存' })] })] }) }))] }));
}
