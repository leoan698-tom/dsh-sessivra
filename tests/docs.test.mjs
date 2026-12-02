import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { host, value } from './fixture.mjs';
import {
  buildAiFeedbackPrompt,
  computeLineDiff,
  extractDocOutline,
  isSafeImageSrc,
  parseMarkdownBlocks,
  renderDocHtmlExport,
  serializeMarkdownBlocks,
  splitHighlightSegments,
} from '../dist/doc-markdown.js';
import { renderMermaidSvg } from '../dist/doc-diagram.js';
import { createDocStore } from '../dist/doc-store.js';
import { DocPane } from '../dist/doc-pane.js';
import { dismissAllDocTooltips } from '../dist/doc-icons.js';
import {
  applySheetPatch,
  createDefaultSheet,
  createStarterSheet,
  evaluateSheet,
  parseCsvToSheet,
  parseMarkdownTableToSheet,
  parseSheetContent,
  serializeSheetContent,
  sheetToCsv,
  sheetToMarkdownTable,
  sortSheetRows,
} from '../dist/doc-sheet-formula.js';
import {
  applyBoardPatch,
  boardToMermaid,
  boardToSvg,
  createStarterBoard,
  layoutBoard,
  parseBoardContent,
  parseMermaidToBoard,
  serializeBoardContent,
} from '../dist/doc-board.js';
import {
  boardNodesToMarkdownDoc,
  boardNodesToSheet,
  markdownTableToSheet,
  mermaidCodeToBoard,
  sheetRangeToBoard,
  sheetRangeToMarkdownDoc,
} from '../dist/doc-conversion.js';

test('markdown block parser round-trips headings, tables, checklists, quotes and code', () => {
  const sample = [
    '# 采集与过滤规则',
    '采集用白名单：只有你列出的程序里的复制才会被记录。',
    '| 规则 | 初始值 | 说明 |\n| --- | --- | --- |\n| 来源白名单 | 浏览器、终端 | 微信、飞书默认不记录 |\n| 长度 | 少于 20 字丢弃 | 变量名、短路径 |',
    '- [ ] 确认微信是否加入白名单\n- [x] 保留隐私标记过滤',
    '> 这是引用说明',
    '```ts\nconst ok = true;\n```',
    '---',
  ].join('\n\n');

  const blocks = parseMarkdownBlocks(sample);
  assert.deepEqual(
    blocks.map(b => b.type),
    ['heading', 'paragraph', 'table', 'list', 'blockquote', 'code', 'hr'],
  );
  assert.equal(blocks[2].headers.length, 3);
  assert.equal(blocks[2].rows.length, 2);
  assert.equal(blocks[3].items[0].checked, false);
  assert.equal(blocks[3].items[1].checked, true);

  const serialized = serializeMarkdownBlocks(blocks);
  assert.deepEqual(parseMarkdownBlocks(serialized), blocks);
});

test('highlight segmenter marks open comments and ignores resolved ones', () => {
  const text = '微信、飞书等聊天软件默认不记录消息内容';
  const segments = splitHighlightSegments(text, [
    { id: 'c1', quote: '微信、飞书等聊天软件', status: 'open' },
    { id: 'c2', quote: '消息内容', status: 'resolved' },
  ]);
  assert.deepEqual(segments, [
    { text: '微信、飞书等聊天软件', commentId: 'c1' },
    { text: '默认不记录消息内容' },
  ]);
});

test('HTML export escapes untrusted markup and builds structured feedback prompts', () => {
  const html = renderDocHtmlExport('方案 <script>alert(1)</script>', '正文 **加粗** `<img src=x>`');
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('<strong>加粗</strong>'));

  const prompt = buildAiFeedbackPrompt({
    docId: 'doc-123',
    title: 'JARVIS 新方案',
    commentId: 'cmt-1',
    quote: '微信、飞书等聊天软件',
    userMessage: '先只加飞书，不加微信',
  });
  assert.match(prompt, /docId: doc-123/);
  assert.match(prompt, /批注 ID：cmt-1/);
  assert.match(prompt, /先只加飞书，不加微信/);
});

test('outline extractor and offline Mermaid SVG renderer handle headings, flowcharts and sequence diagrams', () => {
  const md = '# 总览\n\n正文\n\n## 架构\n\n### 数据流\n\n```mermaid\nflowchart LR\n  A[Ctrl+C 笔记] -->|入库| B[笔记库]\n  B --> C{审核}\n```';
  const outline = extractDocOutline(md);
  assert.deepEqual(
    outline.map(i => [i.level, i.text]),
    [
      [1, '总览'],
      [2, '架构'],
      [3, '数据流'],
    ],
  );

  const flow = renderMermaidSvg('flowchart LR\n  A[Ctrl+C 笔记] -->|入库| B[笔记库]\n  B --> C{审核}');
  assert.equal(flow?.kind, 'flowchart');
  assert.equal(flow?.nodeCount, 3);
  assert.match(flow?.svg ?? '', /<svg /);
  assert.match(flow?.svg ?? '', /Ctrl\+C 笔记/);
  assert.match(flow?.svg ?? '', /入库/);

  const seq = renderMermaidSvg('sequenceDiagram\n  User->>AI: 批注反馈\n  AI-->>User: 更新文档');
  assert.equal(seq?.kind, 'sequence');
  assert.equal(seq?.nodeCount, 2);
  assert.match(seq?.svg ?? '', /批注反馈/);

  const exported = renderDocHtmlExport('流程图测试', md);
  assert.match(exported, /<svg /);

  // Image block parsing, serialization and protocol safety
  assert.equal(isSafeImageSrc('https://example.com/a.png'), true);
  assert.equal(isSafeImageSrc('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeImageSrc('javascript:alert(1)'), false);
  assert.equal(isSafeImageSrc('data:image/svg+xml;base64,PHN2Zz4='), false);

  const imgMd = '![架构示意](https://example.com/arch.png)';
  const imgBlocks = parseMarkdownBlocks(imgMd);
  assert.deepEqual(imgBlocks, [{ type: 'image', alt: '架构示意', src: 'https://example.com/arch.png' }]);
  assert.equal(serializeMarkdownBlocks(imgBlocks), imgMd);
  assert.match(renderDocHtmlExport('图片', imgMd), /<img src="https:\/\/example\.com\/arch\.png"/);

  // Line diff engine
  const diff = computeLineDiff('a\nb\nc', 'a\nb2\nc\nd');
  assert.deepEqual(diff, [
    { kind: 'same', text: 'a' },
    { kind: 'removed', text: 'b' },
    { kind: 'added', text: 'b2' },
    { kind: 'same', text: 'c' },
    { kind: 'added', text: 'd' },
  ]);
});

test('server AI doc tools, optimistic locking, RPCs and safe workspace file sync work end-to-end', async () => {
  const env = await host();
  try {
    const { agent } = await env.create('sess-doc-1', env.root);
    const docsRpc = (method, args = {}) =>
      env.ctx.typertGateway.invoke({ namespace: 'sessivraDocs', method, args, peer: env.peer });

    // AI creates a document with a proactive margin comment
    const created = value(
      await env.tool(agent, 'doc_create', {
        title: 'JARVIS 新方案: Ctrl+C 笔记库',
        content: '## 采集与过滤规则\n\n| 规则 | 说明 |\n| --- | --- |\n| 来源白名单 | 微信、飞书默认不进入白名单 |',
        comments: [
          {
            quote: '微信、飞书默认不进入白名单',
            body: '我假设聊天软件不进白名单。你要不要加入微信和飞书？',
          },
        ],
      }),
    );
    assert.ok(created.id.startsWith('doc-'));
    assert.equal(created.revision, 1);
    assert.equal(created.openComments, 1);

    // Owner RPC reads full doc and replies with sendToAi=true
    const fetched = await docsRpc('get', { docId: created.id });
    assert.equal(fetched.comments.length, 1);
    const commentId = fetched.comments[0].id;

    const replied = await docsRpc('replyComment', {
      input: { docId: created.id, commentId, body: '把飞书加入白名单，微信保持排除。', sendToAi: true },
    });
    assert.equal(replied.comment.pendingForAi, true);
    assert.equal(replied.doc.revision, 2);

    // Stale revision update fails cleanly
    const stale = await env.tool(agent, 'doc_update', {
      docId: created.id,
      expectedRevision: 1,
      edits: [{ oldText: '微信、飞书默认不进入白名单', newText: '微信默认排除，飞书加入白名单' }],
    });
    assert.equal(stale.isError, true);

    // Latest revision targeted edit succeeds
    const updated = value(
      await env.tool(agent, 'doc_update', {
        docId: created.id,
        expectedRevision: 2,
        edits: [{ oldText: '微信、飞书默认不进入白名单', newText: '微信默认排除，飞书加入白名单' }],
      }),
    );
    assert.equal(updated.revision, 3);

    // AI replies and resolves the comment thread
    const aiReply = value(
      await env.tool(agent, 'doc_reply_comment', {
        docId: created.id,
        commentId,
        body: '已更新表格：飞书已加入白名单，微信保持排除。',
        resolve: true,
      }),
    );
    assert.equal(aiReply.comment.status, 'resolved');
    assert.equal(aiReply.comment.pendingForAi, undefined);

    // AI proposes a non-destructive suggestion; owner accepts it and checks version history + restore
    const suggested = value(
      await env.tool(agent, 'doc_suggest', {
        docId: created.id,
        oldText: '微信默认排除，飞书加入白名单',
        newText: '飞书加入白名单，微信仅按需手动标记',
        reason: '保留手动兜底入口',
      }),
    );
    assert.equal(suggested.suggestion.status, 'pending');

    const accepted = await docsRpc('decideSuggestion', {
      input: { docId: created.id, suggestionId: suggested.suggestion.id, decision: 'accept' },
    });
    assert.equal(accepted.suggestion.status, 'accepted');
    assert.match(accepted.doc.content, /微信仅按需手动标记/);
    assert.ok((accepted.doc.history?.length ?? 0) >= 2, 'version history snapshots recorded');

    // Restore back to revision 2 (before AI edited the table)
    const restored = await docsRpc('restoreVersion', {
      input: { docId: created.id, revision: 2 },
    });
    assert.match(restored.content, /微信、飞书默认不进入白名单/);
    assert.ok(restored.revision > accepted.doc.revision);

    // Multi-tab management (add, rename, edit specific tab, remove)
    const addedTab = value(
      await env.tool(agent, 'doc_manage_tab', {
        docId: created.id,
        action: 'add',
        title: '架构设计',
        content: '## 模块拆分\n\n采集器 + 过滤器',
      }),
    );
    assert.equal(addedTab.tabs.length, 2);
    const secondTabId = addedTab.tabId;

    const renamedTab = await docsRpc('manageTab', {
      input: { docId: created.id, action: 'rename', tabId: secondTabId, title: '系统架构' },
    });
    assert.equal(renamedTab.doc.tabs.find(t => t.id === secondTabId).title, '系统架构');

    const removedTab = await docsRpc('manageTab', {
      input: { docId: created.id, action: 'remove', tabId: secondTabId },
    });
    assert.equal(removedTab.doc.tabs.length, 1);

    // Save to workspace and import back; reject traversal outside workspace
    await assert.rejects(
      docsRpc('saveWorkspaceFile', {
        input: { docId: created.id, relativePath: '../escape.md' },
      }),
      /DOC_PATH_OUTSIDE_WORKSPACE/,
    );

    const saved = await docsRpc('saveWorkspaceFile', {
      input: { docId: created.id, relativePath: 'docs/jarvis-plan.md' },
    });
    assert.equal(saved.savedPath, 'docs/jarvis-plan.md');
    const diskText = await readFile(join(env.root, 'docs', 'jarvis-plan.md'), 'utf8');
    assert.match(diskText, /微信、飞书默认不进入白名单/);

    await mkdir(join(env.root, 'notes'), { recursive: true });
    await writeFile(join(env.root, 'notes', 'import-me.md'), '# 导入测试\n\n来自工作区文件', 'utf8');

    const listedFiles = await docsRpc('listWorkspaceFiles', { input: { sessionId: agent.id } });
    assert.ok(listedFiles.files.includes('notes/import-me.md'));

    const imported = await docsRpc('importWorkspaceFile', {
      input: { sessionId: agent.id, relativePath: 'notes/import-me.md' },
    });
    assert.equal(imported.title, 'import-me');
    assert.equal(imported.sourcePath, 'notes/import-me.md');

    // Non-owner peer is rejected
    const guestPeer = { ...env.peer, principal: { kind: 'guest' } };
    await assert.rejects(
      env.ctx.typertGateway.invoke({
        namespace: 'sessivraDocs',
        method: 'list',
        args: { query: {} },
        peer: guestPeer,
      }),
      /DOC_OWNER_REQUIRED|access denied/,
    );
  } finally {
    await env.close();
  }
});

test('DocStore auto-opens on assistant doc creation and DocPane renders comments, Send-to-AI and zero Share UI', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/',
  });
  const keys = ['window', 'document', 'Element', 'HTMLElement', 'Node', 'Event', 'IS_REACT_ACT_ENVIRONMENT'];
  const previous = Object.fromEntries(keys.map(key => [key, globalThis[key]]));
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    Event: dom.window.Event,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const docs = new Map();
  let repliesSent = [];
  const api = {
    async list({ sessionId }) {
      const list = [...docs.values()]
        .filter(d => d.sessionId === sessionId)
        .map(d => ({
          id: d.id,
          sessionId: d.sessionId,
          workspace: d.workspace,
          title: d.title,
          revision: d.revision,
          createdBy: d.createdBy,
          lastEditedBy: d.lastEditedBy,
          createdAt: d.createdAt,
          updatedAt: d.updatedAt,
          openComments: d.comments.filter(c => c.status === 'open').length,
          pendingForAi: d.comments.filter(c => c.status === 'open' && c.pendingForAi).length,
        }));
      return { ok: true, value: { docs: list } };
    },
    async get(docId) {
      const doc = docs.get(docId);
      return doc ? { ok: true, value: structuredClone(doc) } : { ok: false, error: { message: 'DOC_NOT_FOUND' } };
    },
    async create() {
      return { ok: false, error: { message: 'unused' } };
    },
    async update({ docId, title, content }) {
      const doc = docs.get(docId);
      doc.revision += 1;
      if (title !== undefined) doc.title = title;
      if (content !== undefined) doc.content = content;
      doc.lastEditedBy = 'user';
      return { ok: true, value: structuredClone(doc) };
    },
    async patchSheet() {
      return { ok: false, error: { message: 'unused' } };
    },
    async patchBoard() {
      return { ok: false, error: { message: 'unused' } };
    },
    async deleteDoc() {
      return { ok: true, value: { deleted: true } };
    },
    async manageTab({ docId, action, tabId, title, content }) {
      const doc = docs.get(docId);
      if (!doc.tabs) doc.tabs = [{ id: 'tab-1', title: '正文', content: doc.content }];
      let outTabId = tabId;
      if (action === 'add') {
        outTabId = `tab-${doc.tabs.length + 1}`;
        doc.tabs.push({ id: outTabId, title, content: content ?? '' });
      } else if (action === 'rename') {
        const t = doc.tabs.find(x => x.id === tabId);
        if (t) t.title = title;
      } else if (action === 'remove') {
        doc.tabs = doc.tabs.filter(x => x.id !== tabId);
        outTabId = doc.tabs[0]?.id;
      }
      doc.revision += 1;
      return { ok: true, value: { doc: structuredClone(doc), tabId: outTabId } };
    },
    async addSuggestion({ docId, oldText, newText, reason }) {
      const doc = docs.get(docId);
      const sug = { id: 'sug-user', oldText, newText, occurrence: 0, reason, author: 'user', createdAt: 2000, updatedAt: 2000, status: 'pending' };
      doc.suggestions = [...(doc.suggestions ?? []), sug];
      doc.revision += 1;
      return { ok: true, value: { doc: structuredClone(doc), suggestion: structuredClone(sug) } };
    },
    async decideSuggestion({ docId, suggestionId, decision }) {
      const doc = docs.get(docId);
      const sug = (doc.suggestions ?? []).find(s => s.id === suggestionId);
      if (decision === 'accept') {
        doc.history = [...(doc.history ?? []), { revision: doc.revision, title: doc.title, content: doc.content, author: doc.lastEditedBy, summary: '接受修订', createdAt: 1500 }];
        doc.content = doc.content.replace(sug.oldText, sug.newText);
        if (doc.tabs?.length) doc.tabs[0].content = doc.content;
        sug.status = 'accepted';
      } else {
        sug.status = 'rejected';
      }
      doc.revision += 1;
      return { ok: true, value: { doc: structuredClone(doc), suggestion: structuredClone(sug) } };
    },
    async restoreVersion({ docId, revision }) {
      const doc = docs.get(docId);
      const snap = (doc.history ?? []).find(h => h.revision === revision);
      doc.content = snap.content;
      if (doc.tabs?.length) doc.tabs[0].content = snap.content;
      doc.revision += 1;
      return { ok: true, value: structuredClone(doc) };
    },
    async addComment() {
      return { ok: false, error: { message: 'unused' } };
    },
    async replyComment({ docId, commentId, body, sendToAi }) {
      const doc = docs.get(docId);
      const comment = doc.comments.find(c => c.id === commentId);
      comment.replies.push({ id: 'rep-1', author: 'user', body, createdAt: Date.now(), sentToAi: sendToAi });
      if (sendToAi) comment.pendingForAi = true;
      doc.revision += 1;
      return { ok: true, value: { doc: structuredClone(doc), comment: structuredClone(comment) } };
    },
    async setCommentStatus({ docId, commentId, status }) {
      const doc = docs.get(docId);
      const comment = doc.comments.find(c => c.id === commentId);
      comment.status = status;
      doc.revision += 1;
      return { ok: true, value: { doc: structuredClone(doc), comment: structuredClone(comment) } };
    },
    async deleteComment() {
      return { ok: false, error: { message: 'unused' } };
    },
    async listWorkspaceFiles() {
      return { ok: true, value: { workspace: null, files: [] } };
    },
    async importWorkspaceFile() {
      return { ok: false, error: { message: 'unused' } };
    },
    async saveWorkspaceFile() {
      return { ok: false, error: { message: 'unused' } };
    },
  };

  const store = createDocStore(api, { pollMs: 0 });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app'));
  const StubMenu = ({ anchor }) => React.createElement(React.Fragment, null, anchor);

  try {
    // 1. Seed session with zero docs -> stays closed
    store.setSession('s1');
    await store.refresh('s1', { autoOpen: false });
    assert.equal(store.getSnapshot().open, false);

    // 2. Assistant creates a doc -> refresh auto-opens the DocPane!
    docs.set('doc-1', {
      id: 'doc-1',
      sessionId: 's1',
      workspace: null,
      title: 'JARVIS 新方案',
      content: '## 采集规则\n\n微信、飞书等聊天软件默认不记录。\n\n## 数据流程\n\n```mermaid\nflowchart LR\n  A[Ctrl+C 笔记] -->|入库| B[笔记库]\n```\n\n![系统图](https://example.com/sys.png)',
      tabs: [
        {
          id: 'tab-main',
          title: '方案正文',
          content: '## 采集规则\n\n微信、飞书等聊天软件默认不记录。\n\n## 数据流程\n\n```mermaid\nflowchart LR\n  A[Ctrl+C 笔记] -->|入库| B[笔记库]\n```\n\n![系统图](https://example.com/sys.png)',
        },
        { id: 'tab-arch', title: '架构设计', content: '## 架构模块\n\n本地存储引擎。' },
      ],
      revision: 1,
      createdBy: 'assistant',
      lastEditedBy: 'assistant',
      createdAt: 1000,
      updatedAt: 1000,
      comments: [
        {
          id: 'cmt-1',
          quote: '微信、飞书等聊天软件',
          occurrence: 0,
          author: 'assistant',
          body: '要不要加入微信和飞书？',
          createdAt: 1000,
          updatedAt: 1000,
          status: 'open',
          replies: [],
        },
      ],
      suggestions: [
        {
          id: 'sug-1',
          tabId: 'tab-main',
          oldText: '微信、飞书等聊天软件默认不记录。',
          newText: '飞书默认记录，微信默认排除。',
          occurrence: 0,
          reason: '按确认结果调整',
          author: 'assistant',
          createdAt: 1000,
          updatedAt: 1000,
          status: 'pending',
        },
      ],
      history: [],
    });
    await store.refresh('s1', { autoOpen: true });
    assert.equal(store.getSnapshot().open, true);
    assert.equal(store.getSnapshot().activeDoc?.id, 'doc-1');

    // 3. Render DocPane and verify highlight, comment reply + Send to AI, and NO Share button
    await act(async () => {
      root.render(
        React.createElement(DocPane, {
          store,
          Menu: StubMenu,
          style: { width: 640, height: 600 },
          sendToSession: async (sessionId, prompt) => {
            repliesSent.push({ sessionId, prompt });
            return true;
          },
        }),
      );
    });

    const container = dom.window.document.getElementById('app');
    assert.ok(container.querySelector('mark[data-doc-comment-id="cmt-1"]'), 'highlight mark rendered');
    assert.equal(/Share|分享/i.test(container.textContent ?? ''), false, 'no Share UI present');

    const replyArea = container.querySelector('textarea[aria-label="回复批注"]');
    assert.ok(replyArea);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(replyArea, '加入飞书即可');
      replyArea.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    const sendBtn = container.querySelector('button[aria-label="发送回复"]');
    assert.equal(sendBtn.disabled, false);
    await act(async () => {
      sendBtn.click();
    });
    assert.equal(repliesSent.length, 1);
    assert.equal(repliesSent[0].sessionId, 's1');
    assert.match(repliesSent[0].prompt, /加入飞书即可/);
    assert.match(repliesSent[0].prompt, /cmt-1/);

    // 4. Verify Mermaid diagram rendered inline
    const diagram = container.querySelector('[data-sessivra-diagram="mermaid"] .sessivra-doc-diagram-canvas svg');
    assert.ok(diagram, 'mermaid flowchart rendered as inline SVG');
    assert.match(diagram.textContent ?? '', /Ctrl\+C 笔记/);

    // 5. Verify top-left outline drawer opens and lists document headings
    const outlineBtn = container.querySelector('button[data-sessivra-outline-toggle="true"]');
    assert.ok(outlineBtn);
    await act(async () => {
      outlineBtn.click();
    });
    const outlineNav = container.querySelector('[data-sessivra-doc-outline="true"]');
    assert.ok(outlineNav);
    const outlineItems = [...outlineNav.querySelectorAll('.sessivra-doc-outline-item')].map(el => el.textContent);
    assert.deepEqual(outlineItems, ['采集规则', '数据流程']);

    // 6. Verify left-gutter block AI quick-rewrite menu triggers targeted rewrite without Claude branding
    const aiHandles = container.querySelectorAll('button[aria-label="AI 快捷改写本段"]');
    assert.ok(aiHandles.length >= 2);
    await act(async () => {
      aiHandles[1].click();
    });
    const shorterBtn = [...container.querySelectorAll('[role="menuitem"]')].find(el => el.textContent === '更精简');
    assert.ok(shorterBtn, 'quick rewrite menu includes 更精简');
    await act(async () => {
      shorterBtn.click();
    });
    assert.equal(repliesSent.length, 2);
    assert.match(repliesSent[1].prompt, /微信、飞书等聊天软件默认不记录/);
    assert.match(repliesSent[1].prompt, /精简/);

    // 7. Verify embedded image, multi-tab switching, inline suggestion Accept, and Version History restore
    assert.ok(container.querySelector('.sessivra-doc-figure img[src="https://example.com/sys.png"]'), 'image block rendered');
    const tabBar = container.querySelector('[data-sessivra-doc-tabs="true"]');
    assert.ok(tabBar, 'multi-tab bar rendered');
    assert.equal(tabBar.querySelectorAll('[role="tab"]').length, 2);

    // Inline suggestion accept updates content and records history
    const inlineAccept = container.querySelector('[data-suggestion-inline="sug-1"] button');
    assert.ok(inlineAccept, 'inline suggestion accept button rendered');
    await act(async () => {
      inlineAccept.click();
    });
    assert.match(container.textContent ?? '', /飞书默认记录，微信默认排除/);

    // Open History tab and restore previous revision
    const historyBtn = container.querySelector('button[aria-label="查看版本历史"]');
    assert.ok(historyBtn);
    await act(async () => {
      historyBtn.click();
    });
    const historyCard = container.querySelector('[data-doc-history-rev]');
    assert.ok(historyCard, 'history revision card rendered');
    await act(async () => {
      historyCard.querySelector('.sessivra-doc-card-head').click();
    });
    const restoreBtn = historyCard.querySelector('button[aria-label^="恢复到版本"]');
    assert.ok(restoreBtn, 'restore button rendered after expanding diff');
    await act(async () => {
      restoreBtn.click();
    });
    assert.match(container.textContent ?? '', /微信、飞书等聊天软件默认不记录/);

    // 8. Verify icon buttons render SVG icons and hover tooltips without Share UI
    const toolbarBtns = [...container.querySelectorAll('.sessivra-doc-toolbar button')];
    assert.ok(toolbarBtns.length >= 9);
    assert.ok(toolbarBtns.every(btn => btn.querySelector('svg')), 'all bottom toolbar buttons render SVG icons');
    assert.ok(container.querySelectorAll('.sessivra-doc-topbar button svg').length >= 6, 'topbar buttons render SVG icons');

    const mermaidToolBtn = container.querySelector('#sessivra-tool-mermaid');
    assert.ok(mermaidToolBtn);
    await act(async () => {
      mermaidToolBtn.dispatchEvent(new dom.window.MouseEvent('mouseover', { bubbles: true }));
    });
    await new Promise(resolve => setTimeout(resolve, 140));
    const tooltipEl = dom.window.document.body.querySelector('[data-sessivra-tooltip="true"]');
    assert.ok(tooltipEl, 'hovering icon button renders tooltip in document.body');
    assert.match(tooltipEl.textContent ?? '', /Mermaid 流程图/);
    await act(async () => {
      mermaidToolBtn.dispatchEvent(new dom.window.MouseEvent('mouseout', { bubbles: true }));
    });
    assert.equal(dom.window.document.body.querySelector('[data-sessivra-tooltip="true"]'), null, 'mouseleave dismisses tooltip');

    // Switch to second tab
    const secondTab = tabBar.querySelector('[data-doc-tab-id="tab-arch"]');
    await act(async () => {
      secondTab.click();
    });
    assert.match(container.textContent ?? '', /本地存储引擎/);
  } finally {
    await act(async () => {
      root.unmount();
    });
    store.dispose();
    Object.assign(globalThis, previous);
    dom.window.close();
  }
});

test('remoteContribution mounts cleanly on real dsh-api-gateway client and doc tools use supported object schemas', async () => {
  const { Context, Service } = await import('@deepseek-ai/cordis');
  const typertReg = await import('@deepseek-ai/dsh-typert-registry');
  const gwClient = await import('@deepseek-ai/dsh-api-gateway/client');
  const { remoteContribution } = await import('../dist/contract.js');
  const { installDocs } = await import('../dist/doc-integration.js');

  const ctx = new Context();
  ctx.plugin(typertReg.default ?? typertReg);
  class StubConnection extends Service {
    isLoopback = true;
    interactions = 'none';
    rpc = { call: async () => ({ ok: true, value: null }), open: () => ({}) };
    constructor(c) {
      super(c, 'connection');
    }
    openWebSocket() {
      return {};
    }
    subscribe() {
      return () => {};
    }
  }
  ctx.plugin(StubConnection);
  ctx.plugin(gwClient.default ?? gwClient);
  await new Promise(resolve => setTimeout(resolve, 40));

  assert.ok(ctx.remote, 'real ClientRemoteService mounted');
  await ctx.remote.$mount(remoteContribution);
  assert.equal(typeof ctx.remote.sessivraDocs.deleteDoc, 'function');
  assert.equal(typeof ctx.remote.sessivraDocs.patchSheet, 'function');
  assert.equal(typeof ctx.remote.sessivraDocs.patchBoard, 'function');
  assert.equal(typeof ctx.remote.sessivraDocs.list, 'function');

  // Verify all doc_* tool parameter schemas stay within the DSH 0.2.2+ JSON Schema subset
  const { assertObjectJsonSchema } = await import('@deepseek-ai/dsh-tools');
  const allowedKeys = new Set([
    'type',
    'oneOf',
    'properties',
    'required',
    'additionalProperties',
    'items',
    'enum',
    'const',
    'title',
    'description',
    'default',
  ]);
  const checkNode = (node, path) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    for (const [k, v] of Object.entries(node)) {
      assert.ok(allowedKeys.has(k), `unsupported JSON schema keyword "${k}" at ${path}`);
      if (k === 'properties' && v && typeof v === 'object') {
        for (const [prop, schema] of Object.entries(v)) checkNode(schema, `${path}.properties.${prop}`);
      } else if (k === 'items' && v && typeof v === 'object') {
        checkNode(v, `${path}.items`);
      } else if (k === 'oneOf' && Array.isArray(v)) {
        v.forEach((branch, idx) => checkNode(branch, `${path}.oneOf[${idx}]`));
      }
    }
  };

  const docCtx = new Context();
  const registeredTools = [];
  docCtx.storageDomain = {
    open: async spec => {
      let value = structuredClone(spec.global.initial);
      return {
        global: { get: () => value, set: async next => { value = next; } },
        close: async () => {},
      };
    },
  };
  docCtx.tools = {
    register(def) {
      registeredTools.push(def);
      return () => {};
    },
  };
  await installDocs(docCtx, () => false);
  assert.equal(registeredTools.length, 11);
  for (const tool of registeredTools) {
    assert.equal(tool.parameters.type, 'object', `${tool.name} parameters must have root type: "object"`);
    assertObjectJsonSchema(tool.parameters);
    checkNode(tool.parameters, `${tool.name}.parameters`);
  }
});

test('sheet formula engine evaluates functions, guards cycles/errors, and round-trips CSV & Markdown tables', () => {
  const starter = createStarterSheet();
  const ev = evaluateSheet(starter);
  assert.equal(ev.get(3, 0).value, 300);
  assert.equal(ev.get(3, 0).display, '¥300.00');
  assert.equal(ev.get(3, 1).value, 600);
  assert.equal(ev.get(3, 2).value, 900);
  assert.equal(ev.get(1, 2).value, 5);

  // Additional functions + error / cycle guards
  const edgeSheet = createDefaultSheet({
    columns: ['A', 'B', 'C', 'D'],
    rows: [
      ['10', '20', '=AVERAGE(A1:B1)', '=IF(C1>12,"高","低")'],
      ['=1/0', '=A1+Z99', '=C2', '=B2'],
    ],
  });
  const edgeEv = evaluateSheet(edgeSheet);
  assert.equal(edgeEv.get(2, 0).value, 15);
  assert.equal(edgeEv.get(3, 0).value, '高');
  assert.equal(edgeEv.get(0, 1).error, '#DIV/0!');
  assert.equal(edgeEv.get(1, 1).error, '#REF!');
  // Cycle D2 -> B2 (ok) vs true cycle via patch
  const cycSheet = applySheetPatch(edgeSheet, {
    setCells: [
      { ref: 'A2', value: '=B2' },
      { ref: 'B2', value: '=A2' },
    ],
  });
  const cycEv = evaluateSheet(cycSheet);
  assert.equal(cycEv.get(0, 1).error, '#CYCLE!');

  // CSV round-trip with quoted comma
  const csvSheet = createDefaultSheet({
    columns: ['名称', '说明', '数量'],
    rows: [
      ['网关', '支持 "HTTP, WS"', '2'],
      ['存储', '本地 JSON', '5'],
    ],
  });
  const csv = sheetToCsv(csvSheet);
  const reparsed = parseCsvToSheet(csv);
  assert.equal(reparsed.columns.length, 3);
  assert.equal(reparsed.rows[0].cells[reparsed.columns[1].id], '支持 "HTTP, WS"');

  // Markdown table round-trip
  const md = sheetToMarkdownTable(starter, ev);
  assert.match(md, /¥300\.00/);
  const fromMd = parseMarkdownTableToSheet(md);
  assert.ok(fromMd);
  assert.equal(fromMd.columns.length, 4);
  assert.equal(fromMd.rows.length, 3);
});

test('server AI sheet tools (doc_create, doc_sheet_patch, doc_comment, doc_read) and CSV workspace sync work end-to-end', async () => {
  const env = await host();
  try {
    await mkdir(join(env.root, 'data'), { recursive: true });
    await writeFile(join(env.root, 'data/input.csv'), '模块,天数,单价\n后端,2,1000\n前端,3,800\n', 'utf8');

    const { agent } = await env.create('sess-sheet-1', env.root);
    const docsRpc = (method, args = {}) =>
      env.ctx.typertGateway.invoke({ namespace: 'sessivraDocs', method, args, peer: env.peer });

    // Create spreadsheet with formulas + initial cell comment
    const created = value(
      await env.tool(agent, 'doc_create', {
        title: '项目预算表',
        kind: 'sheet',
        sheet: {
          columns: ['模块', '人天', '日薪', '小计'],
          rows: [
            ['后端开发', '3', '1000', '=B1*C1'],
            ['前端开发', '2', '800', '=B2*C2'],
            ['合计', '=SUM(B1:B2)', '', '=SUM(D1:D2)'],
          ],
        },
        comments: [{ quote: 'C1: 1000', anchorRef: 'C1', body: '确认后端日薪标准是否按 1000 计算？' }],
      }),
    );
    assert.equal(created.kind, 'sheet');
    assert.equal(created.revision, 1);

    // Patch sheet incrementally via doc_sheet_patch
    const patched = value(
      await env.tool(agent, 'doc_sheet_patch', {
        docId: created.id,
        expectedRevision: 1,
        setCells: [{ ref: 'C1', value: '1200' }],
        appendRows: [['测试验收', '1', '600', '=B4*C4']],
        summary: '调高后端日薪并新增测试行',
      }),
    );
    assert.equal(patched.revision, 2);
    assert.equal(patched.rowCount, 4);
    assert.match(patched.previewMarkdown, /3600/);

    // doc_read returns evaluatedMarkdown
    const readRes = value(await env.tool(agent, 'doc_read', { docId: created.id }));
    assert.match(readRes.evaluatedMarkdown, /3600/);

    // Remote workspace import (.csv) & save (.csv + .md)
    const imported = await docsRpc('importWorkspaceFile', {
      input: { sessionId: agent.id, relativePath: 'data/input.csv' },
    });
    assert.equal(imported.kind, 'sheet');
    const parsedImported = parseSheetContent(imported.content);
    assert.equal(parsedImported.columns[0].title, '模块');
    assert.equal(parsedImported.rows.length, 2);

    const savedCsv = await docsRpc('saveWorkspaceFile', {
      input: { docId: created.id, relativePath: 'data/budget.csv' },
    });
    assert.equal(savedCsv.savedPath, 'data/budget.csv');
    const diskCsv = await readFile(join(env.root, 'data/budget.csv'), 'utf8');
    assert.match(diskCsv, /后端开发,3,1200,3600/);

    // Mixed tabs via remote RPC
    const addTab = await docsRpc('manageTab', {
      input: {
        docId: created.id,
        action: 'add',
        title: '说明文档',
        kind: 'doc',
        content: '# 说明\n\n配合预算表使用',
      },
    });
    assert.equal(addTab.doc.tabs.length, 2);
  } finally {
    await env.close();
  }
});

test('DocPane renders interactive Sheet UI, computed formulas, cell comments, mixed tabs, and zero Share UI', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/',
  });
  const keys = ['window', 'document', 'Element', 'HTMLElement', 'Node', 'Event', 'IS_REACT_ACT_ENVIRONMENT'];
  const previous = Object.fromEntries(keys.map(key => [key, globalThis[key]]));
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    Event: dom.window.Event,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const starterSheet = createStarterSheet();
  const docObj = {
    id: 'doc-sheet-ui',
    sessionId: 'sess-ui-sheet',
    workspace: null,
    title: '成本测算表',
    kind: 'sheet',
    content: serializeSheetContent(starterSheet),
    tabs: [
      { id: 'tab-sheet', title: '测算明细', kind: 'sheet', content: serializeSheetContent(starterSheet) },
      { id: 'tab-doc', title: '方案说明', kind: 'doc', content: '# 测算口径\n\n按模块计费。' },
    ],
    revision: 1,
    createdBy: 'assistant',
    lastEditedBy: 'assistant',
    createdAt: 1000,
    updatedAt: 1000,
    comments: [
      {
        id: 'cmt-cell',
        tabId: 'tab-sheet',
        quote: 'C1 (单价): ¥150.00',
        occurrence: 0,
        anchor: { type: 'cell', ref: 'C1' },
        author: 'assistant',
        body: '模块 A 单价暂按 150 元/件估算',
        createdAt: 1000,
        updatedAt: 1000,
        status: 'open',
        replies: [],
      },
    ],
    suggestions: [],
    history: [],
  };

  let savedUpdates = [];
  const api = {
    async list() {
      return {
        ok: true,
        value: {
          docs: [
            {
              id: docObj.id,
              sessionId: docObj.sessionId,
              workspace: null,
              title: docObj.title,
              kind: 'sheet',
              revision: docObj.revision,
              createdBy: 'assistant',
              lastEditedBy: 'assistant',
              createdAt: docObj.createdAt,
              updatedAt: docObj.updatedAt,
              openComments: 1,
              pendingForAi: 0,
              pendingSuggestions: 0,
              tabCount: 2,
            },
          ],
        },
      };
    },
    async get() {
      return { ok: true, value: structuredClone(docObj) };
    },
    async create() {
      return { ok: false, error: { message: 'unused' } };
    },
    async update({ title, content, tabId }) {
      docObj.revision += 1;
      if (title !== undefined) docObj.title = title;
      if (content !== undefined) {
        if (tabId) {
          const target = docObj.tabs.find(t => t.id === tabId);
          if (target) target.content = content;
        }
        docObj.content = content;
      }
      savedUpdates.push({ revision: docObj.revision, content });
      return { ok: true, value: structuredClone(docObj) };
    },
    async patchSheet() {
      return { ok: false, error: { message: 'unused' } };
    },
    async patchBoard() {
      return { ok: false, error: { message: 'unused' } };
    },
    async deleteDoc() {
      return { ok: true, value: { deleted: true } };
    },
    async manageTab() {
      return { ok: false, error: { message: 'unused' } };
    },
    async addSuggestion() {
      return { ok: false, error: { message: 'unused' } };
    },
    async decideSuggestion() {
      return { ok: false, error: { message: 'unused' } };
    },
    async restoreVersion() {
      return { ok: false, error: { message: 'unused' } };
    },
    async addComment() {
      return { ok: false, error: { message: 'unused' } };
    },
    async replyComment() {
      return { ok: false, error: { message: 'unused' } };
    },
    async setCommentStatus() {
      return { ok: false, error: { message: 'unused' } };
    },
    async deleteComment() {
      return { ok: false, error: { message: 'unused' } };
    },
    async listWorkspaceFiles() {
      return { ok: true, value: { workspace: null, files: [] } };
    },
    async importWorkspaceFile() {
      return { ok: false, error: { message: 'unused' } };
    },
    async saveWorkspaceFile() {
      return { ok: false, error: { message: 'unused' } };
    },
  };

  const store = createDocStore(api, { pollMs: 0 });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app'));
  const StubMenu = ({ anchor }) => React.createElement(React.Fragment, null, anchor);

  try {
    await act(async () => {
      store.setSession('sess-ui-sheet');
      await store.refresh('sess-ui-sheet', { autoOpen: false });
      store.setOpen(true);
      root.render(
        React.createElement(DocPane, {
          store,
          Menu: StubMenu,
          style: { width: '760px', height: '600px' },
          sendToSession: async () => true,
        }),
      );
    });
    await new Promise(resolve => setTimeout(resolve, 40));

    const container = dom.window.document.getElementById('app');
    assert.ok(container.querySelector('[data-sessivra-sheet-editor="true"]'), 'Sheet editor rendered');
    assert.doesNotMatch(container.textContent ?? '', /\bShare\b|分享/, 'no Share UI');
    assert.match(container.textContent ?? '', /¥300\.00/);
    assert.match(container.textContent ?? '', /¥600\.00/);
    assert.match(container.textContent ?? '', /¥900\.00/);

    // Verify commented cell C1 has indicator & non-Claude AI button exists
    const c1 = container.querySelector('[data-cell-ref="C1"]');
    assert.ok(c1);
    assert.equal(c1.getAttribute('data-commented'), 'true');
    assert.ok(container.querySelector('[data-sessivra-sheet-ai-btn="true"]'), 'Sheet AI assistant button rendered');

    // Click B1, verify formula bar ref updates to B1, change B1 via formula bar and verify recalculation + debounced save
    const b1 = container.querySelector('[data-cell-ref="B1"]');
    await act(async () => {
      b1.click();
    });
    assert.equal(container.querySelector('[data-sessivra-sheet-ref="true"]')?.textContent, 'B1');
    const formulaInput = container.querySelector('.sessivra-sheet-formula-input');
    assert.equal(formulaInput.value, '2');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
      setter.call(formulaInput, '4');
      formulaInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      formulaInput.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    assert.match(container.textContent ?? '', /¥600\.00/);
    assert.match(container.textContent ?? '', /¥1,200\.00/);
    await new Promise(resolve => setTimeout(resolve, 560));
    assert.equal(savedUpdates.length >= 1, true, 'debounced sheet save persisted to DocStore');

    // Switch to mixed doc tab and confirm RichDocEditor renders
    const docTab = container.querySelector('[data-doc-tab-id="tab-doc"]');
    await act(async () => {
      docTab.click();
    });
    assert.equal(container.querySelector('[data-sessivra-sheet-editor="true"]'), null);
    assert.match(container.textContent ?? '', /测算口径/);
  } finally {
    await act(async () => {
      root.unmount();
    });
    store.dispose();
    Object.assign(globalThis, previous);
    dom.window.close();
  }
});

test('sortSheetRows pins summary/blank rows, remaps row formulas, and preserves comment anchors + tab scoping', async () => {
  // 1. Sort keeps summary row pinned & blank rows at bottom in both directions
  const sheet = {
    version: 1,
    columns: [
      { id: 'c1', title: '项目' },
      { id: 'c2', title: '数量', align: 'right', format: 'number' },
      { id: 'c3', title: '单价', align: 'right', format: 'currency' },
      { id: 'c4', title: '小计', align: 'right', format: 'currency' },
      { id: 'c5', title: '列 E' },
    ],
    rows: [
      { id: 'r1', cells: { c1: '模块 A', c2: '5', c3: '150', c4: '=B1*C1' } },
      { id: 'r2', cells: { c1: '模块 B', c2: '3', c3: '200', c4: '=B2*C2' } },
      { id: 'r3', cells: { c1: '合计', c2: '=SUM(B1:B2)', c4: '=SUM(D1:D2)' } },
      { id: 'r4', cells: {} },
    ],
  };

  const asc = sortSheetRows(sheet, 1, 'asc');
  assert.deepEqual(
    asc.sheet.rows.map(r => r.cells.c1 ?? ''),
    ['模块 B', '模块 A', '合计', ''],
  );
  assert.equal(asc.sheet.rows[0].cells.c4, '=B1*C1');
  assert.equal(asc.sheet.rows[1].cells.c4, '=B2*C2');
  assert.equal(asc.sheet.rows[2].cells.c2, '=SUM(B1:B2)');
  assert.equal(asc.sheet.rows[2].cells.c4, '=SUM(D1:D2)');
  assert.deepEqual(asc.oldToNewRow, [1, 0, 2, 3]);
  const evAsc = evaluateSheet(asc.sheet);
  assert.equal(evAsc.get(3, 0).display, '¥600.00');
  assert.equal(evAsc.get(3, 1).display, '¥750.00');
  assert.equal(evAsc.get(3, 2).display, '¥1,350.00');

  const desc = sortSheetRows(asc.sheet, 1, 'desc');
  assert.deepEqual(
    desc.sheet.rows.map(r => r.cells.c1 ?? ''),
    ['模块 A', '模块 B', '合计', ''],
  );

  // 2. Server manageTab backfills legacy comments without tabId onto first tab, and update remaps cell anchors on sort
  const env = await host();
  try {
    const { agent } = await env.create('sess-tab-scope', env.root);
    const docsRpc = (method, args = {}) =>
      env.ctx.typertGateway.invoke({ namespace: 'sessivraDocs', method, args, peer: env.peer });

    const created = await docsRpc('create', {
      input: {
        sessionId: agent.id,
        title: '带批注旧文档',
        kind: 'doc',
        content: '# 方案\n\n正文内容',
      },
    });
    const commented = await docsRpc('addComment', {
      input: { docId: created.id, quote: '方案', body: '旧正文批注（无 tabId）', sendToAi: false },
    });
    assert.equal(commented.comment.tabId, undefined);

    const addedTab = await docsRpc('manageTab', {
      input: {
        docId: created.id,
        action: 'add',
        title: '测算表',
        kind: 'sheet',
        content: serializeSheetContent(sheet),
      },
    });
    const primaryTabId = addedTab.doc.tabs[0].id;
    const sheetTabId = addedTab.tabId;
    assert.equal(addedTab.doc.comments[0].tabId, primaryTabId, 'manageTab backfilled tabId onto legacy comment');

    const sheetCommentRes = await docsRpc('addComment', {
      input: {
        docId: created.id,
        tabId: sheetTabId,
        quote: 'B1 (数量): 5',
        anchor: { type: 'cell', ref: 'B1' },
        body: '模块 A 数量确认',
        sendToAi: false,
      },
    });
    const updatedAfterSort = await docsRpc('update', {
      input: {
        docId: created.id,
        expectedRevision: sheetCommentRes.doc.revision,
        tabId: sheetTabId,
        content: serializeSheetContent(asc.sheet),
        rowRemap: asc.oldToNewRow,
        summary: '按列 B 升序排序',
      },
    });
    const movedCellComment = updatedAfterSort.comments.find(c => c.id === sheetCommentRes.comment.id);
    assert.equal(movedCellComment?.anchor?.ref, 'B2');
    assert.equal(movedCellComment?.quote, 'B2 (数量): 5');
  } finally {
    await env.close();
  }
});

test('DocPane scopes legacy comments out of secondary sheet tabs, targets adjacent col in =IF, and dismisses tooltips cleanly', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/',
  });
  const keys = ['window', 'document', 'Element', 'HTMLElement', 'Node', 'Event', 'IS_REACT_ACT_ENVIRONMENT'];
  const previous = Object.fromEntries(keys.map(key => [key, globalThis[key]]));
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    Event: dom.window.Event,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const starterSheet = {
    version: 1,
    columns: [
      { id: 'c1', title: '项目' },
      { id: 'c2', title: '数量', format: 'number' },
      { id: 'c3', title: '单价', format: 'currency' },
      { id: 'c4', title: '小计', format: 'currency' },
      { id: 'c5', title: '列 E' },
    ],
    rows: [
      { id: 'r1', cells: { c1: '模块 A', c2: '5', c3: '150', c4: '=B1*C1' } },
      { id: 'r2', cells: { c1: '模块 B', c2: '3', c3: '200', c4: '=B2*C2' } },
      { id: 'r3', cells: { c1: '合计', c2: '=SUM(B1:B2)', c4: '=SUM(D1:D2)' } },
    ],
  };

  const docObj = {
    id: 'doc-mixed-isolation',
    sessionId: 'sess-iso',
    workspace: null,
    title: '混排隔离文档',
    kind: 'doc',
    content: '# 正文',
    tabs: [
      { id: 'tab-doc-1', title: '正文', kind: 'doc', content: '# 正文' },
      { id: 'tab-sheet-2', title: '成本表', kind: 'sheet', content: serializeSheetContent(starterSheet) },
    ],
    revision: 1,
    createdBy: 'assistant',
    lastEditedBy: 'assistant',
    createdAt: 1000,
    updatedAt: 1000,
    comments: [
      {
        id: 'cmt-legacy-doc',
        quote: '正文标题',
        occurrence: 0,
        author: 'user',
        body: '遗留无 tabId 的正文批注',
        createdAt: 1000,
        updatedAt: 1000,
        status: 'open',
        replies: [],
      },
      {
        id: 'cmt-sheet-cell',
        tabId: 'tab-sheet-2',
        quote: 'B1 (数量): 5',
        occurrence: 0,
        anchor: { type: 'cell', ref: 'B1' },
        author: 'user',
        body: '成本表单元格批注',
        createdAt: 1001,
        updatedAt: 1001,
        status: 'open',
        replies: [],
      },
    ],
    suggestions: [],
    history: [],
  };

  const api = {
    async list() {
      return {
        ok: true,
        value: {
          docs: [
            {
              id: docObj.id,
              sessionId: docObj.sessionId,
              workspace: null,
              title: docObj.title,
              kind: 'doc',
              revision: docObj.revision,
              createdBy: 'assistant',
              lastEditedBy: 'assistant',
              createdAt: docObj.createdAt,
              updatedAt: docObj.updatedAt,
              openComments: 2,
              pendingForAi: 0,
              pendingSuggestions: 0,
              tabCount: 2,
            },
          ],
        },
      };
    },
    async get() {
      return { ok: true, value: structuredClone(docObj) };
    },
    async create() { return { ok: false, error: { message: 'unused' } }; },
    async update({ content, tabId }) {
      docObj.revision += 1;
      if (content !== undefined && tabId) {
        const target = docObj.tabs.find(t => t.id === tabId);
        if (target) target.content = content;
      }
      return { ok: true, value: structuredClone(docObj) };
    },
    async patchSheet() { return { ok: false, error: { message: 'unused' } }; },
    async patchBoard() { return { ok: false, error: { message: 'unused' } }; },
    async deleteDoc() { return { ok: false, error: { message: 'unused' } }; },
    async manageTab() { return { ok: false, error: { message: 'unused' } }; },
    async addSuggestion() { return { ok: false, error: { message: 'unused' } }; },
    async decideSuggestion() { return { ok: false, error: { message: 'unused' } }; },
    async restoreVersion() { return { ok: false, error: { message: 'unused' } }; },
    async addComment() { return { ok: false, error: { message: 'unused' } }; },
    async replyComment() { return { ok: false, error: { message: 'unused' } }; },
    async setCommentStatus() { return { ok: false, error: { message: 'unused' } }; },
    async deleteComment() { return { ok: false, error: { message: 'unused' } }; },
    async listWorkspaceFiles() { return { ok: true, value: { workspace: null, files: [] } }; },
    async importWorkspaceFile() { return { ok: false, error: { message: 'unused' } }; },
    async saveWorkspaceFile() { return { ok: false, error: { message: 'unused' } }; },
  };

  const store = createDocStore(api, { pollMs: 0 });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app'));
  const StubMenu = ({ anchor }) => React.createElement(React.Fragment, null, anchor);

  try {
    await act(async () => {
      store.setSession('sess-iso');
      await store.refresh('sess-iso', { autoOpen: false });
      store.setOpen(true);
      root.render(
        React.createElement(DocPane, {
          store,
          Menu: StubMenu,
          style: { width: '900px', height: '700px' },
          sendToSession: async () => true,
        }),
      );
    });
    await new Promise(resolve => setTimeout(resolve, 40));
    const container = dom.window.document.getElementById('app');

    // Programmatic focus does NOT open DocTooltip bubble
    const switcher = container.querySelector('#sessivra-doc-switcher');
    assert.ok(switcher);
    await act(async () => {
      switcher.dispatchEvent(new dom.window.FocusEvent('focus', { bubbles: true }));
    });
    await new Promise(resolve => setTimeout(resolve, 140));
    assert.equal(dom.window.document.body.querySelector('[data-sessivra-tooltip="true"]'), null, 'non-keyboard focus does not leave sticky tooltip');

    // Hover opens tooltip and dismissAllDocTooltips clears it immediately
    await act(async () => {
      switcher.dispatchEvent(new dom.window.MouseEvent('mouseover', { bubbles: true }));
    });
    await new Promise(resolve => setTimeout(resolve, 140));
    assert.ok(dom.window.document.body.querySelector('[data-sessivra-tooltip="true"]'));
    await act(async () => {
      dismissAllDocTooltips();
    });
    assert.equal(dom.window.document.body.querySelector('[data-sessivra-tooltip="true"]'), null);

    // Switch to sheet tab: legacy doc comment is NOT shown, only cmt-sheet-cell is shown
    const sheetTabBtn = container.querySelector('#sessivra-tab-select-tab-sheet-2');
    await act(async () => {
      sheetTabBtn.click();
    });
    assert.doesNotMatch(container.textContent ?? '', /遗留无 tabId 的正文批注/);
    assert.match(container.textContent ?? '', /成本表单元格批注/);

    // Select Column E and click IF helper: inserts =IF(D1>0,"是","否") -> evaluates to 是
    const colEBtn = container.querySelector('#sessivra-sheet-col-E');
    assert.ok(colEBtn);
    await act(async () => {
      colEBtn.click();
    });
    const ifBtn = container.querySelector('#sessivra-sheet-fn-if');
    await act(async () => {
      ifBtn.click();
    });
    assert.equal(container.querySelector('#sessivra-sheet-fx-input')?.value, '=IF(D1>0,"是","否")');
    assert.equal(container.querySelector('[data-cell-ref="E1"]')?.textContent, '是');
  } finally {
    await act(async () => {
      root.unmount();
    });
    store.dispose();
    Object.assign(globalThis, previous);
    dom.window.close();
  }
});

function assertNoOverlaps(nodes, label) {
  const overlap = (a, b) =>
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y;
  const frames = nodes.filter(n => n.type === 'frame');
  const items = nodes.filter(n => n.type !== 'frame');
  for (let i = 0; i < frames.length; i++) {
    for (let j = i + 1; j < frames.length; j++) {
      assert.equal(overlap(frames[i], frames[j]), false, `${label}: frames ${frames[i].id} and ${frames[j].id} overlap`);
    }
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      assert.equal(overlap(items[i], items[j]), false, `${label}: nodes ${items[i].id} and ${items[j].id} overlap`);
    }
  }
}

test('board engine handles DAG/cyclic/frame autoLayout without overlaps, incremental patch cascade, and Mermaid/SVG round-trip', () => {
  // 1. Cyclic graph + grouped frame children across lr, tb, and grid
  const rawBoard = {
    version: 1,
    nodes: [
      { id: 'f1', type: 'frame', x: 0, y: 0, width: 300, height: 200, title: '接入层' },
      { id: 'n1', type: 'card', x: 0, y: 0, width: 160, height: 60, title: '网关', parentFrameId: 'f1' },
      { id: 'n2', type: 'diamond', x: 0, y: 0, width: 150, height: 80, title: '鉴权?', parentFrameId: 'f1' },
      { id: 'n3', type: 'card', x: 0, y: 0, width: 160, height: 60, title: '核心服务' },
      { id: 'n4', type: 'sticky', x: 0, y: 0, width: 168, height: 120, title: '重试回流' },
    ],
    edges: [
      { id: 'e1', from: 'n1', to: 'n2', label: '请求' },
      { id: 'e2', from: 'n2', to: 'n3', label: '通过' },
      { id: 'e3', from: 'n3', to: 'n4', label: '失败', style: 'dashed' },
      { id: 'e4', from: 'n4', to: 'n1', label: '重试' },
    ],
  };

  for (const mode of ['lr', 'tb', 'grid']) {
    const laidOut = layoutBoard(rawBoard, mode);
    assertNoOverlaps(laidOut.nodes, mode);
    const frame = laidOut.nodes.find(n => n.id === 'f1');
    const c1 = laidOut.nodes.find(n => n.id === 'n1');
    const c2 = laidOut.nodes.find(n => n.id === 'n2');
    assert.ok(c1.x >= frame.x && c1.x + c1.width <= frame.x + frame.width, `${mode}: n1 inside frame X`);
    assert.ok(c2.y >= frame.y && c2.y + c2.height <= frame.y + frame.height, `${mode}: n2 inside frame Y`);
  }

  // 2. Patch cascade removal (removing frame clears parentFrameId; removing node deletes edges)
  const patched = applyBoardPatch(rawBoard, {
    upsertNodes: [{ id: 'n5', type: 'card', title: '审计归档', color: 'green' }],
    upsertEdges: [{ from: 'n3', to: 'n5', label: '落盘' }],
    removeNodeIds: ['f1', 'n4'],
  });
  assert.equal(patched.nodes.some(n => n.id === 'f1' || n.id === 'n4'), false);
  assert.equal(patched.nodes.find(n => n.id === 'n1')?.parentFrameId, undefined);
  assert.equal(patched.edges.some(e => e.from === 'n4' || e.to === 'n4'), false);
  assert.ok(patched.edges.some(e => e.from === 'n3' && e.to === 'n5'));

  // 3. Mermaid <-> Board round-trip & SVG export
  const mmd = `flowchart LR
  subgraph sub_api [API 网关]
    A[客户端] --> B{校验签名}
  end
  B -.->|失败| C(告警便签)`;
  const fromMmd = parseMermaidToBoard(mmd);
  assert.equal(fromMmd.nodes.some(n => n.id === 'sub_api' && n.type === 'frame'), true);
  assert.equal(fromMmd.nodes.find(n => n.id === 'A')?.parentFrameId, 'sub_api');
  assert.equal(fromMmd.nodes.find(n => n.id === 'B')?.type, 'diamond');
  assert.equal(fromMmd.edges.find(e => e.to === 'C')?.style, 'dashed');
  assertNoOverlaps(fromMmd.nodes, 'mermaid-import');

  const regenerated = boardToMermaid(fromMmd, 'LR');
  assert.match(regenerated, /subgraph sub_api/);
  assert.match(regenerated, /B\{"校验签名"\}/);
  assert.match(regenerated, /-\.->\|失败\| C/);

  const svg = boardToSvg(fromMmd, { title: '网关架构' });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /校验签名/);
  assert.match(svg, /失败/);
});

test('server AI board tools (doc_create, doc_board_patch, doc_comment, doc_read, manageTab) and .mmd/.svg workspace sync work end-to-end', async () => {
  const env = await host();
  try {
    await mkdir(join(env.root, 'diagrams'), { recursive: true });
    await writeFile(join(env.root, 'diagrams/flow.mmd'), 'flowchart LR\n  S[开始] --> E[完成]\n', 'utf8');

    const { agent } = await env.create('sess-board-1', env.root);
    const docsRpc = (method, args = {}) =>
      env.ctx.typertGateway.invoke({ namespace: 'sessivraDocs', method, args, peer: env.peer });

    // Create whiteboard with nodes omitting x/y + autoLayout + node comment
    const created = value(
      await env.tool(agent, 'doc_create', {
        title: '系统架构白板',
        kind: 'board',
        board: {
          nodes: [
            { id: 'n-api', type: 'card', title: 'API 入口', color: 'blue' },
            { id: 'n-db', type: 'card', title: '存储引擎', color: 'green' },
          ],
          edges: [{ id: 'e-1', from: 'n-api', to: 'n-db', label: '写入' }],
          autoLayout: 'lr',
        },
        comments: [{ quote: '[节点 n-db] 存储引擎', anchorRef: 'node:n-db', body: '确认是否使用 SQLite？' }],
      }),
    );
    assert.equal(created.kind, 'board');
    assert.equal(created.revision, 1);

    // Patch board incrementally via doc_board_patch
    const patched = value(
      await env.tool(agent, 'doc_board_patch', {
        docId: created.id,
        expectedRevision: 1,
        upsertNodes: [{ id: 'n-cache', type: 'sticky', title: '缓存层', color: 'amber' }],
        upsertEdges: [{ from: 'n-api', to: 'n-cache', label: '读缓存', style: 'dashed' }],
        autoLayout: 'tb',
        summary: '新增缓存节点并纵向排版',
      }),
    );
    assert.equal(patched.revision, 2);
    assert.equal(patched.nodeCount, 3);
    assert.equal(patched.edgeCount, 2);
    assert.match(patched.previewMermaid, /n-cache/);

    // doc_read includes evaluatedMarkdown for board
    const readRes = value(await env.tool(agent, 'doc_read', { docId: created.id }));
    assert.match(readRes.evaluatedMarkdown, /```mermaid/);
    assert.match(readRes.evaluatedMarkdown, /API 入口/);

    // Mixed tab: add another board tab via manageTab
    const addedTab = await docsRpc('manageTab', {
      input: { docId: created.id, action: 'add', title: '容灾白板', kind: 'board' },
    });
    assert.equal(addedTab.doc.tabs.length, 2);
    assert.equal(addedTab.doc.tabs[1].kind, 'board');

    // Workspace .mmd import and .svg / .mmd / .md save
    const imported = await docsRpc('importWorkspaceFile', {
      input: { sessionId: agent.id, relativePath: 'diagrams/flow.mmd' },
    });
    assert.equal(imported.kind, 'board');
    assert.equal(parseBoardContent(imported.content).nodes.length, 2);

    const savedSvg = await docsRpc('saveWorkspaceFile', {
      input: { docId: created.id, relativePath: 'diagrams/arch.svg' },
    });
    assert.equal(savedSvg.savedPath, 'diagrams/arch.svg');
    const diskSvg = await readFile(join(env.root, 'diagrams/arch.svg'), 'utf8');
    assert.match(diskSvg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);

    const savedMmd = await docsRpc('saveWorkspaceFile', {
      input: { docId: created.id, relativePath: 'diagrams/arch.mmd' },
    });
    assert.equal(savedMmd.savedPath, 'diagrams/arch.mmd');
    const diskMmd = await readFile(join(env.root, 'diagrams/arch.mmd'), 'utf8');
    assert.match(diskMmd, /flowchart LR/);

    const savedMd = await docsRpc('saveWorkspaceFile', {
      input: { docId: created.id, relativePath: 'diagrams/arch.md' },
    });
    assert.equal(savedMd.savedPath, 'diagrams/arch.md');
    const diskMd = await readFile(join(env.root, 'diagrams/arch.md'), 'utf8');
    assert.match(diskMd, /# 系统架构白板/);
  } finally {
    await env.close();
  }
});

test('DocPane renders interactive Whiteboard UI, node comments, toolbar actions, undo/redo, IME-safe rename, Mermaid sync, and mixed tabs', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/',
  });
  const keys = ['window', 'document', 'Element', 'HTMLElement', 'Node', 'Event', 'IS_REACT_ACT_ENVIRONMENT'];
  const previous = Object.fromEntries(keys.map(key => [key, globalThis[key]]));
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    Event: dom.window.Event,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const starterBoard = createStarterBoard();
  const docObj = {
    id: 'doc-board-ui',
    sessionId: 'sess-ui-board',
    workspace: null,
    title: '架构白板测试',
    kind: 'board',
    content: serializeBoardContent(starterBoard),
    tabs: [
      { id: 'tab-board', title: '流程白板', kind: 'board', content: serializeBoardContent(starterBoard) },
      { id: 'tab-sheet', title: '成本表', kind: 'sheet', content: serializeSheetContent(createStarterSheet()) },
      { id: 'tab-doc', title: '方案说明', kind: 'doc', content: '# 架构说明\n\n正文章节。' },
    ],
    revision: 1,
    createdBy: 'assistant',
    lastEditedBy: 'assistant',
    createdAt: 1000,
    updatedAt: 1000,
    comments: [
      {
        id: 'cmt-node',
        tabId: 'tab-board',
        quote: '[节点 n-review] 方案评审',
        occurrence: 0,
        anchor: { type: 'node', ref: 'n-review' },
        author: 'assistant',
        body: '确认评审阈值是否需要自动审批？',
        createdAt: 1000,
        updatedAt: 1000,
        status: 'open',
        replies: [],
      },
    ],
    suggestions: [],
    history: [],
  };

  const sentPrompts = [];
  const savedUpdates = [];
  const api = {
    async list() {
      return {
        ok: true,
        value: {
          docs: [
            {
              id: docObj.id,
              sessionId: docObj.sessionId,
              workspace: null,
              title: docObj.title,
              kind: 'board',
              revision: docObj.revision,
              createdBy: 'assistant',
              lastEditedBy: 'assistant',
              createdAt: docObj.createdAt,
              updatedAt: docObj.updatedAt,
              openComments: 1,
              pendingForAi: 0,
              pendingSuggestions: 0,
              tabCount: 3,
            },
          ],
        },
      };
    },
    async get() { return { ok: true, value: structuredClone(docObj) }; },
    async create() { return { ok: false, error: { message: 'unused' } }; },
    async update({ title, content, tabId }) {
      docObj.revision += 1;
      if (title !== undefined) docObj.title = title;
      if (content !== undefined && tabId) {
        const target = docObj.tabs.find(t => t.id === tabId);
        if (target) target.content = content;
        if (docObj.tabs[0]?.id === tabId) docObj.content = content;
      }
      savedUpdates.push({ revision: docObj.revision, content });
      return { ok: true, value: structuredClone(docObj) };
    },
    async patchSheet() { return { ok: false, error: { message: 'unused' } }; },
    async patchBoard() { return { ok: false, error: { message: 'unused' } }; },
    async deleteDoc() { return { ok: true, value: { deleted: true } }; },
    async manageTab() { return { ok: false, error: { message: 'unused' } }; },
    async addSuggestion() { return { ok: false, error: { message: 'unused' } }; },
    async decideSuggestion() { return { ok: false, error: { message: 'unused' } }; },
    async restoreVersion() { return { ok: false, error: { message: 'unused' } }; },
    async addComment() { return { ok: false, error: { message: 'unused' } }; },
    async replyComment() { return { ok: false, error: { message: 'unused' } }; },
    async setCommentStatus() { return { ok: false, error: { message: 'unused' } }; },
    async deleteComment() { return { ok: false, error: { message: 'unused' } }; },
    async listWorkspaceFiles() { return { ok: true, value: { workspace: null, files: [] } }; },
    async importWorkspaceFile() { return { ok: false, error: { message: 'unused' } }; },
    async saveWorkspaceFile() { return { ok: false, error: { message: 'unused' } }; },
  };

  const store = createDocStore(api, { pollMs: 0 });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app'));
  const StubMenu = ({ anchor }) => React.createElement(React.Fragment, null, anchor);

  try {
    await act(async () => {
      store.setSession('sess-ui-board');
      await store.refresh('sess-ui-board', { autoOpen: false });
      store.setOpen(true);
      root.render(
        React.createElement(DocPane, {
          store,
          Menu: StubMenu,
          style: { width: '960px', height: '720px' },
          sendToSession: async (sessionId, prompt) => {
            sentPrompts.push({ sessionId, prompt });
            return true;
          },
        }),
      );
    });
    await new Promise(resolve => setTimeout(resolve, 40));

    const container = dom.window.document.getElementById('app');
    assert.ok(container.querySelector('[data-sessivra-board-editor="true"]'), 'Board editor rendered');
    assert.doesNotMatch(container.textContent ?? '', /\bShare\b|分享/, 'no Share UI');
    assert.equal(container.querySelectorAll('[data-board-node-id]').length, 3);
    assert.ok(container.querySelectorAll('[data-board-edge-id]').length >= 2);

    // Clicking node comment badge selects cmt-node in right inspector
    const badge = container.querySelector('[data-sessivra-board-comment-badge="n-review"]');
    assert.ok(badge, 'node comment badge rendered');
    await act(async () => {
      badge.click();
    });
    assert.equal(container.querySelector('[data-doc-comment-card="cmt-node"]')?.getAttribute('data-selected'), 'true');

    // Add card & sticky from bottom toolbar, verify node count grows, then Undo/Redo
    const addCardBtn = container.querySelector('#sessivra-board-add-card');
    const addStickyBtn = container.querySelector('#sessivra-board-add-sticky');
    assert.ok(addCardBtn && addStickyBtn);
    await act(async () => {
      addCardBtn.click();
    });
    await act(async () => {
      addStickyBtn.click();
    });
    assert.equal(container.querySelectorAll('[data-board-node-id]').length, 5);

    const undoBtn = container.querySelector('#sessivra-board-undo');
    const redoBtn = container.querySelector('#sessivra-board-redo');
    await act(async () => {
      undoBtn.click();
    });
    assert.equal(container.querySelectorAll('[data-board-node-id]').length, 4);
    await act(async () => {
      redoBtn.click();
    });
    assert.equal(container.querySelectorAll('[data-board-node-id]').length, 5);

    // Run TB auto-layout
    const tbBtn = container.querySelector('#sessivra-board-layout-tb');
    await act(async () => {
      tbBtn.click();
    });

    // Inline node rename: IME isComposing: true Enter is ignored; real Enter commits
    const firstNode = container.querySelector('[data-board-node-id="n-input"]');
    await act(async () => {
      firstNode.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true }));
    });
    const titleInput = container.querySelector('#sessivra-board-node-title-input');
    assert.ok(titleInput, 'inline node title input opened');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
      setter.call(titleInput, '用户输入源');
      titleInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      titleInput.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    });
    assert.ok(container.querySelector('#sessivra-board-node-title-input'), 'IME composing Enter does not close editor');
    await act(async () => {
      titleInput.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', isComposing: false, bubbles: true }));
    });
    assert.equal(container.querySelector('#sessivra-board-node-title-input'), null, 'real Enter commits node edit');
    assert.match(container.querySelector('[data-board-node-id="n-input"]')?.textContent ?? '', /用户输入源/);

    // Mermaid modal applies updated graph to board
    await act(async () => {
      container.querySelector('#sessivra-board-mermaid-btn').click();
    });
    const mmdInput = container.querySelector('#sessivra-board-mermaid-input');
    assert.ok(mmdInput);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(mmdInput, 'flowchart LR\n  M1[采集节点] --> M2[归档节点]');
      mmdInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      container.querySelector('#sessivra-board-mermaid-apply').click();
    });
    assert.equal(container.querySelectorAll('[data-board-node-id]').length, 2);
    assert.match(container.textContent ?? '', /采集节点/);

    // AI Whiteboard Assistant dispatches prompt via sendToSession
    await act(async () => {
      container.querySelector('#sessivra-board-ai-btn').click();
    });
    const branchPreset = [...container.querySelectorAll('[role="menuitem"]')].find(el => el.textContent === '补全异常处理分支');
    assert.ok(branchPreset);
    await act(async () => {
      branchPreset.click();
    });
    assert.equal(sentPrompts.length, 1);
    assert.match(sentPrompts[0].prompt, /doc_board_patch/);

    // Wait for debounced save and switch between board -> sheet -> doc tabs
    await new Promise(resolve => setTimeout(resolve, 560));
    assert.equal(savedUpdates.length >= 1, true);

    await act(async () => {
      container.querySelector('#sessivra-tab-select-tab-sheet').click();
    });
    assert.ok(container.querySelector('[data-sessivra-sheet-editor="true"]'), 'switched to sheet tab');
    await act(async () => {
      container.querySelector('#sessivra-tab-select-tab-doc').click();
    });
    assert.equal(container.querySelector('[data-sessivra-sheet-editor="true"]'), null);
    assert.equal(container.querySelector('[data-sessivra-board-editor="true"]'), null);
    assert.match(container.textContent ?? '', /正文章节/);
  } finally {
    await act(async () => {
      root.unmount();
    });
    store.dispose();
    Object.assign(globalThis, previous);
    dom.window.close();
  }
});

test('doc conversion utilities support Board<->Doc, Board<->Sheet, Sheet<->Doc, Sheet<->Board, DocTable->Sheet and Mermaid->Board', () => {
  const board = createStarterBoard();
  const boardWithFrame = applyBoardPatch(board, {
    upsertNodes: [
      { id: 'f-core', type: 'frame', title: '核心处理阶段', x: 180, y: 10, width: 640, height: 320, color: 'blue' },
    ],
  });

  // 1) Board -> Markdown Doc (full + scoped selection)
  const fullMd = boardNodesToMarkdownDoc(boardWithFrame, { title: '系统流转说明' });
  assert.match(fullMd, /^# 系统流转说明/);
  assert.match(fullMd, /## 分组：核心处理阶段/);
  assert.match(fullMd, /```mermaid/);

  const scopedMd = boardNodesToMarkdownDoc(boardWithFrame, { selectedNodeIds: ['n-input', 'n-review'] });
  assert.doesNotMatch(scopedMd, /自动执行/);

  // 2) Board -> Sheet
  const sheetFromBoard = boardNodesToSheet(boardWithFrame);
  assert.equal(sheetFromBoard.columns.map(c => c.title).join(','), '节点 ID,类型,名称,详细说明,所属分组,下游连接');
  assert.ok(sheetFromBoard.rows.some(r => Object.values(r.cells).includes('n-input')));

  // 3) Sheet -> Markdown Doc (evaluated formulas + range slice)
  const starterSheet = createStarterSheet();
  const sheetMd = sheetRangeToMarkdownDoc(starterSheet, { rangeRef: 'A1:D2', title: '局部预算' });
  assert.match(sheetMd, /选区范围|A1:D2/);
  assert.match(sheetMd, /¥300\.00/);
  assert.match(sheetMd, /¥600\.00/);

  // 4) Sheet -> Board (sequential non-summary edges + summary sticky)
  const boardFromSheet = sheetRangeToBoard(starterSheet);
  assert.equal(boardFromSheet.nodes.length, 3);
  assert.equal(boardFromSheet.nodes.find(n => n.id === 'row-3')?.type, 'sticky');
  assert.equal(boardFromSheet.edges.length, 1);
  assert.equal(boardFromSheet.edges[0].from, 'row-1');
  assert.equal(boardFromSheet.edges[0].to, 'row-2');

  // 5) Markdown Table -> Sheet (numeric columns right-aligned)
  const tableSheet = markdownTableToSheet({
    headers: ['指标', '数量', '通过率'],
    rows: [
      ['测试用例', '123', '98.5%'],
      ['回归用例', '45', '100%'],
    ],
  });
  assert.equal(tableSheet.columns[1].align, 'right');
  assert.equal(tableSheet.columns[1].format, 'number');
  assert.equal(tableSheet.columns[2].align, 'right');
  assert.equal(tableSheet.columns[2].format, 'percent');

  // 6) Mermaid -> Board
  const convertedBoard = mermaidCodeToBoard('flowchart LR\n  A[请求入口] --> B{鉴权}\n  B -->|通过| C[业务服务]');
  assert.ok(convertedBoard);
  assert.equal(convertedBoard.nodes.length, 3);
  assert.equal(convertedBoard.edges.length, 2);
  assert.equal(mermaidCodeToBoard('not valid mermaid text'), null);
});

test('DocsService & doc_suggest support Sheet cell-level suggesting, formula recalculation on accept, reject, and rowRemap', async () => {
  const env = await host();
  try {
    const { agent } = await env.create('sess-sheet-sug', env.root);
    const docsRpc = (method, args = {}) =>
      env.ctx.typertGateway.invoke({ namespace: 'sessivraDocs', method, args, peer: env.peer });

    const created = value(
      await env.tool(agent, 'doc_create', {
        title: '建议测试表',
        kind: 'sheet',
        sheet: {
          columns: ['项目', '数量', '单价', '小计'],
          rows: [
            ['模块 X', '2', '100', '=B1*C1'],
            ['模块 Y', '1', '50', '=B2*C2'],
            ['总计', '', '', '=SUM(D1:D2)'],
          ],
        },
      }),
    );
    assert.equal(created.revision, 1);

    // Propose a cell edit via doc_suggest without oldText (fills current cell raw)
    const sug1 = value(
      await env.tool(agent, 'doc_suggest', {
        docId: created.id,
        cellRef: 'B1',
        newText: '5',
        reason: '扩容采购数量',
      }),
    );
    assert.equal(sug1.suggestion.cellRef, 'B1');
    assert.equal(sug1.suggestion.oldText, '2');
    assert.equal(sug1.suggestion.newText, '5');
    assert.equal(sug1.suggestion.status, 'pending');

    // Stale oldText fails
    await assert.rejects(
      docsRpc('addSuggestion', {
        input: {
          docId: created.id,
          cellRef: 'B1',
          oldText: '999',
          newText: '6',
        },
      }),
      /DOC_TEXT_NOT_FOUND/,
    );

    // Suggest editing a blank cell C3 (oldText: "") and then reject it
    const sug2 = await docsRpc('addSuggestion', {
      input: {
        docId: created.id,
        cellRef: 'C3',
        oldText: '',
        newText: '备注',
        reason: '填空白单元格',
      },
    });
    assert.equal(sug2.suggestion.cellRef, 'C3');
    assert.equal(sug2.suggestion.oldText, '');

    // Sort rows (swap row 0 and row 1) with rowRemap while sug1 is pending -> B1 moves to B2!
    const sheetBeforeSort = parseSheetContent((await docsRpc('get', { docId: created.id })).content);
    const sorted = sortSheetRows(sheetBeforeSort, 2, 'asc');
    const remapped = await docsRpc('update', {
      input: {
        docId: created.id,
        expectedRevision: sug2.doc.revision,
        content: serializeSheetContent(sorted.sheet),
        rowRemap: sorted.oldToNewRow,
      },
    });
    const movedSug1 = remapped.suggestions.find(s => s.id === sug1.suggestion.id);
    assert.equal(movedSug1.cellRef, 'B2');

    // Accept movedSug1 -> row 2 col B becomes 5 (after sorting: row 1 is 模块 Y (50), row 2 is 模块 X (100))
    const accepted = await docsRpc('decideSuggestion', {
      input: { docId: created.id, suggestionId: sug1.suggestion.id, decision: 'accept' },
    });
    assert.equal(accepted.suggestion.status, 'accepted');
    const evalAfterAccept = evaluateSheet(parseSheetContent(accepted.doc.content));
    assert.equal(evalAfterAccept.get(1, 1).display, '5');
    assert.equal(evalAfterAccept.get(3, 1).display, '500');
    assert.equal(evalAfterAccept.get(3, 2).display, '550');

    // Reject sug2 -> C3 remains empty
    const rejected = await docsRpc('decideSuggestion', {
      input: { docId: created.id, suggestionId: sug2.suggestion.id, decision: 'reject' },
    });
    assert.equal(rejected.suggestion.status, 'rejected');
    const evalAfterReject = evaluateSheet(parseSheetContent(rejected.doc.content));
    assert.equal(evalAfterReject.get(2, 2).display, '');
  } finally {
    await env.close();
  }
});

test('DocPane supports Sheet cell-level Suggesting mode and 3-way Doc/Sheet/Board tab conversion triggers', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/',
  });
  const keys = ['window', 'document', 'Element', 'HTMLElement', 'Node', 'Event', 'IS_REACT_ACT_ENVIRONMENT'];
  const previous = Object.fromEntries(keys.map(key => [key, globalThis[key]]));
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    Event: dom.window.Event,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const mdWithTableAndMermaid = [
    '# 方案与估算',
    '| 组件 | 节点数 |\n| --- | --- |\n| 网关 | 2 |\n| 数据库 | 3 |',
    '```mermaid\nflowchart LR\n  A[入口] --> B[核心]\n```',
  ].join('\n\n');
  let docState = {
    id: 'doc-phase3-ui',
    sessionId: 'sess-p3-ui',
    workspace: null,
    title: 'Phase3 全能协作文档',
    kind: 'doc',
    content: mdWithTableAndMermaid,
    tabs: [
      { id: 't-doc', title: '主方案', kind: 'doc', content: mdWithTableAndMermaid },
      { id: 't-sheet', title: '预算表', kind: 'sheet', content: serializeSheetContent(createStarterSheet()) },
      { id: 't-board', title: '流程图', kind: 'board', content: serializeBoardContent(createStarterBoard()) },
    ],
    revision: 1,
    createdBy: 'assistant',
    lastEditedBy: 'assistant',
    createdAt: 1000,
    updatedAt: 1000,
    comments: [],
    suggestions: [],
    history: [],
  };

  let sugCounter = 0;
  let tabCounter = 0;
  const { createRoot } = await import('react-dom/client');
  const Menu = ({ open, anchor, items, onSelect }) =>
    React.createElement(
      'div',
      null,
      anchor,
      open
        ? React.createElement(
            'div',
            { role: 'menu' },
            items.map(it =>
              React.createElement(
                'button',
                { key: it.id, type: 'button', role: 'menuitem', onClick: () => onSelect(it.id) },
                it.label,
              ),
            ),
          )
        : null,
    );

  const store = createDocStore(
    {
      list: async () => ({
        ok: true,
        value: {
          docs: [
            {
              id: docState.id,
              sessionId: docState.sessionId,
              workspace: null,
              title: docState.title,
              kind: docState.kind,
              revision: docState.revision,
              createdBy: docState.createdBy,
              lastEditedBy: docState.lastEditedBy,
              createdAt: docState.createdAt,
              updatedAt: docState.updatedAt,
              openComments: 0,
              pendingForAi: 0,
              pendingSuggestions: docState.suggestions.filter(s => s.status === 'pending').length,
              tabCount: docState.tabs.length,
            },
          ],
        },
      }),
      get: async docId => ({ ok: true, value: docId === docState.id ? structuredClone(docState) : null }),
      create: async () => ({ ok: true, value: structuredClone(docState) }),
      update: async ({ content }) => {
        docState = { ...docState, revision: docState.revision + 1, content: content ?? docState.content };
        return { ok: true, value: structuredClone(docState) };
      },
      patchSheet: async () => ({ ok: true, value: structuredClone(docState) }),
      patchBoard: async () => ({ ok: true, value: structuredClone(docState) }),
      deleteDoc: async () => ({ ok: true, value: { deleted: true } }),
      manageTab: async ({ action, title, kind, content }) => {
        if (action === 'add') {
          tabCounter += 1;
          const createdTab = {
            id: `t-conv-${tabCounter}`,
            title,
            ...(kind && kind !== 'doc' ? { kind } : {}),
            content: content ?? '',
          };
          docState = { ...docState, revision: docState.revision + 1, tabs: [...docState.tabs, createdTab] };
          return { ok: true, value: { doc: structuredClone(docState), tabId: createdTab.id } };
        }
        return { ok: true, value: { doc: structuredClone(docState), tabId: docState.tabs[0].id } };
      },
      addSuggestion: async ({ tabId, cellRef, oldText, newText, reason }) => {
        sugCounter += 1;
        const suggestion = {
          id: `sug-ui-${sugCounter}`,
          ...(tabId ? { tabId } : {}),
          ...(cellRef ? { cellRef } : {}),
          oldText: oldText ?? '',
          newText,
          occurrence: 0,
          reason,
          author: 'user',
          createdAt: 1001,
          updatedAt: 1001,
          status: 'pending',
        };
        docState = { ...docState, revision: docState.revision + 1, suggestions: [...docState.suggestions, suggestion] };
        return { ok: true, value: { doc: structuredClone(docState), suggestion: structuredClone(suggestion) } };
      },
      decideSuggestion: async ({ suggestionId, decision }) => {
        const target = docState.suggestions.find(s => s.id === suggestionId);
        if (target) {
          target.status = decision === 'accept' ? 'accepted' : 'rejected';
          if (decision === 'accept' && target.cellRef) {
            const tab = docState.tabs.find(t => t.id === target.tabId) ?? docState.tabs[0];
            const nextSheet = applySheetPatch(parseSheetContent(tab.content), {
              setCells: [{ ref: target.cellRef, value: target.newText }],
            });
            tab.content = serializeSheetContent(nextSheet);
          }
        }
        docState = { ...docState, revision: docState.revision + 1 };
        return { ok: true, value: { doc: structuredClone(docState), suggestion: structuredClone(target) } };
      },
      restoreVersion: async () => ({ ok: true, value: structuredClone(docState) }),
      addComment: async () => ({ ok: false, error: { message: 'unused' } }),
      replyComment: async () => ({ ok: false, error: { message: 'unused' } }),
      setCommentStatus: async () => ({ ok: false, error: { message: 'unused' } }),
      deleteComment: async () => ({ ok: true, value: structuredClone(docState) }),
      listWorkspaceFiles: async () => ({ ok: true, value: { workspace: null, files: [] } }),
      importWorkspaceFile: async () => ({ ok: true, value: structuredClone(docState) }),
      saveWorkspaceFile: async () => ({ ok: true, value: { doc: structuredClone(docState), savedPath: '' } }),
    },
    { pollMs: 0 },
  );

  const root = createRoot(dom.window.document.getElementById('app'));

  try {
    await act(async () => {
      store.setSession('sess-p3-ui');
      await store.refresh('sess-p3-ui', { autoOpen: false });
      store.setOpen(true);
      root.render(React.createElement(DocPane, { store, Menu, onOpenSettings: () => {} }));
    });
    const container = dom.window.document.getElementById('app');

    // 1) In Doc tab: convert GFM table -> Sheet tab, then switch back to Doc and convert Mermaid -> Board tab
    const tblToSheetBtn = container.querySelector('#sessivra-tbl-to-sheet-1');
    assert.ok(tblToSheetBtn, 'Doc GFM table -> Sheet button rendered');
    await act(async () => {
      tblToSheetBtn.click();
    });
    assert.ok(container.querySelector('[data-sessivra-sheet-editor="true"]'), 'converted table opened as new sheet tab');
    assert.equal(docState.tabs.at(-1).kind, 'sheet');

    await act(async () => {
      container.querySelector('#sessivra-tab-select-t-doc').click();
    });
    const mmdToBoardBtn = container.querySelector('#sessivra-diagram-to-board-2');
    assert.ok(mmdToBoardBtn, 'Doc Mermaid -> Board button rendered');
    await act(async () => {
      mmdToBoardBtn.click();
    });
    assert.ok(container.querySelector('[data-sessivra-board-editor="true"]'), 'converted mermaid opened as new board tab');
    assert.equal(docState.tabs.at(-1).kind, 'board');

    // 2) In Board tab: convert Board -> Doc tab and Board -> Sheet tab
    await act(async () => {
      container.querySelector('#sessivra-tab-select-t-board').click();
    });
    await act(async () => {
      container.querySelector('#sessivra-board-to-doc-tab').click();
    });
    assert.ok(docState.tabs.at(-1).title.includes('文档'));
    assert.match(docState.tabs.at(-1).content, /```mermaid/);

    await act(async () => {
      container.querySelector('#sessivra-tab-select-t-board').click();
    });
    await act(async () => {
      container.querySelector('#sessivra-board-to-sheet-tab').click();
    });
    assert.equal(docState.tabs.at(-1).kind, 'sheet');

    // 3) In Sheet tab: switch to Suggesting mode, edit cell B1 via fx bar -> creates cell suggestion, then accept inline!
    await act(async () => {
      container.querySelector('#sessivra-tab-select-t-sheet').click();
    });
    await act(async () => {
      container.querySelector('#sessivra-doc-mode-btn').click();
    });
    const suggestMenuItem = [...container.querySelectorAll('[role="menuitem"]')].find(el => el.textContent === '修订建议');
    assert.ok(suggestMenuItem, 'Sheet mode menu offers 修订建议');
    await act(async () => {
      suggestMenuItem.click();
    });
    assert.match(container.textContent ?? '', /单元格修改将生成待确认建议/);

    // Select B1 and propose edit '10' via formula bar Enter
    await act(async () => {
      container.querySelector('[data-cell-ref="B1"]').click();
    });
    const fxInput = container.querySelector('#sessivra-sheet-fx-input');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
      setter.call(fxInput, '10');
      fxInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      fxInput.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', isComposing: false, bubbles: true }));
    });
    assert.ok(container.querySelector('[data-sessivra-sheet-sug-bar="sug-ui-1"]'), 'sheet cell suggestion bar visible');
    assert.equal(container.querySelector('[data-cell-ref="B1"]')?.getAttribute('data-suggested'), 'true');
    assert.ok(container.querySelector('[data-doc-suggestion-card="sug-ui-1"]'), 'suggestion card in right drawer');

    // Accept from sheet suggestion bar -> B1 updates to 10
    await act(async () => {
      container.querySelector('#sessivra-sheet-sug-accept-sug-ui-1').click();
    });
    assert.equal(container.querySelector('[data-sessivra-sheet-sug-bar="sug-ui-1"]'), null);
    assert.equal(container.querySelector('[data-cell-ref="B1"]')?.textContent?.trim(), '10');

    // 4) Sheet -> Doc tab and Sheet -> Board tab
    await act(async () => {
      container.querySelector('#sessivra-sheet-to-doc-tab').click();
    });
    assert.match(docState.tabs.at(-1).content, /\| 模块 A \| 10 \|/);
    await act(async () => {
      container.querySelector('#sessivra-tab-select-t-sheet').click();
    });
    await act(async () => {
      container.querySelector('#sessivra-sheet-to-board-tab').click();
    });
    assert.equal(docState.tabs.at(-1).kind, 'board');
    assert.equal(parseBoardContent(docState.tabs.at(-1).content).nodes.length, 3);
  } finally {
    await act(async () => {
      root.unmount();
    });
    store.dispose();
    Object.assign(globalThis, previous);
    dom.window.close();
  }
});
