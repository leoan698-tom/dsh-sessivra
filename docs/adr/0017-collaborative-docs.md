# ADR-0017: 会话侧协作文档（Sessivra Docs）

## 背景

用户在 DSH 中与 AI 共同起草方案、规格、表格与长文档时，全部内容堆叠在聊天气泡内不利于局部修改与审阅。本决策在 `dsh-plugin-sessivra` 中新增面向单机宿主所有者的协作文档工作区（不含多人分享 / Share 协作）。

## 决策

1. **持久化存储与工作区同步**
   - 文档与行内批注保存在独立存储域 `dsh_sessivra_docs`（v1），采用单写入队列、乐观版本锁（`expectedRevision`）与 Windows 文件锁重试。
   - 支持导出 Markdown / 可打印 HTML，并支持在当前会话工作区目录边界内安全导入与保存 `.md` 文件（拒绝路径穿越与越界符号链接）。

2. **AI 工具与上下文**
   - 注册 `doc_list`、`doc_create`、`doc_read`、`doc_update`、`doc_suggest`、`doc_manage_tab`、`doc_comment`、`doc_reply_comment`、`doc_resolve_comment` 工具，并对 Superagent 外来会话保持隔离。
   - AI 可通过 `doc_comment` 主动高亮正文留下待确认假设，也可通过 `doc_suggest` 提交非破坏性修订建议供用户逐条接受/拒绝；`systemPrompt` 仅在当前会话存在文档时注入有界摘要、页签与待回复批注。

3. **客户端双栏集成**
   - 文档窗格直接融入 `SessionViews` 画布右侧，支持拖拽分隔线调宽、全屏展开、多文档切换及单文档内多页签（Tabs）；不提供多人 `Share` 分享入口。
   - 会话顶部 `conversation.session.header.utilities` 挂载「文档」开关按钮与未解决批注计数；AI 创建或更新文档后自动在右侧展开。
   - 支持富文本块直接编辑（标题、表格、列表、待办、代码、引用、内嵌图片）、修订建议模式（行内红删绿增 Diff 与右侧审阅卡片逐条接受/拒绝）、阅读批注模式与 Markdown 源码切换；划词批注或回复批注时勾选「发送给 AI」即通过宿主原生 `ISession.prompt` 发送结构化反馈给当前会话。
   - 自动保存最近 30 份版本历史快照，支持按行 Diff 对比与一键恢复；段落左侧提供通用编辑笔图标的块级 AI 快捷改写菜单；顶部左上角提供目录大纲（`≡`）抽屉跳转章节；内置零外网依赖的 Mermaid 流程图与时序图离线 SVG 预览及安全图片插入（导出 HTML 同样内嵌 SVG 与图片）。
