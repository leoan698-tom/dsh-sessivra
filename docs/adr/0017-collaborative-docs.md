# ADR-0017: 会话侧协作文档（Sessivra Docs）

## 背景

用户在 DSH 中与 AI 共同起草方案、规格、表格与长文档时，全部内容堆叠在聊天气泡内不利于局部修改与审阅。本决策在 `dsh-plugin-sessivra` 中新增面向单机宿主所有者的协作文档工作区（不含多人分享 / Share 协作）。

## 决策

1. **持久化存储与工作区同步**
   - 文档、公式表格、协作白板与行内批注保存在独立存储域 `dsh_sessivra_docs`（v1），通过 `kind?: 'doc' | 'sheet' | 'board'` 向后兼容，采用单写入队列、乐观版本锁（`expectedRevision`）与 Windows 文件锁重试。
   - 支持导出 Markdown / 可打印 HTML / CSV / SVG / Mermaid，并支持在当前会话工作区目录边界内安全导入与保存 `.md`、`.csv`/`.tsv`、`.mmd`/`.mermaid` 与 `.svg` 文件（拒绝路径穿越与越界符号链接）。

2. **AI 工具与上下文**
   - 注册 `doc_list`、`doc_create`、`doc_read`、`doc_update`、`doc_suggest`、`doc_sheet_patch`、`doc_board_patch`、`doc_manage_tab`、`doc_comment`、`doc_reply_comment`、`doc_resolve_comment` 工具，并对 Superagent 外来会话保持隔离（同时向回环 MCP 白名单开放供外部 CLI 协作）。
   - AI 可通过 `doc_comment` 主动高亮正文、表格单元格（`B4`）或白板节点/连线（`node:n-1` / `edge:e-1`）留下待确认假设，也可通过 `doc_suggest` 对 Markdown 正文或表格单元格（`cellRef`）提交非破坏性修订建议供用户逐条接受/拒绝；`systemPrompt` 仅在当前会话存在文档时注入有界摘要、页签与待回复批注。

3. **客户端双栏集成**
   - 文档窗格直接融入 `SessionViews` 画布右侧，支持拖拽分隔线调宽、全屏展开、多文档切换、单文档内 `doc + sheet + board` 混合多页签（Tabs）及 `Doc ⇄ Sheet ⇄ Board` 跨形态页签转化（白板转文档/表格、表格或选区转文档/白板、文档 Mermaid 图转白板、GFM 表格转公式表）；不提供多人 `Share` 分享入口。
   - 会话顶部 `conversation.session.header.utilities` 挂载「文档」开关按钮与未解决批注计数；AI 创建或更新文档/表格/白板后自动在右侧展开。
   - 支持富文本块直接编辑、电子表格（安全公式引擎、智能排序与单元格级修订建议）、无限画布白板（缩放平移、拖拽连线、分组框与无重叠 DAG 自动排版）、修订建议模式、阅读批注模式与源码切换；划词或选中单元格/白板图元批注并勾选「发送给 AI」即通过宿主原生 `ISession.prompt` 发送结构化反馈给当前会话。
   - 自动保存最近 30 份版本历史快照，支持按行 Diff 对比与一键恢复；段落左侧提供通用编辑笔图标的块级 AI 快捷改写菜单；顶部左上角提供目录大纲（`≡`）抽屉跳转章节；内置零外网依赖的 Mermaid 流程图与时序图离线 SVG 预览及安全图片插入（导出 HTML 同样内嵌 SVG 与图片）。
