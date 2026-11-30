# 导入与续聊 Codex / Claude Code / Grok / Antigravity 会话

适用于 Sessivra 0.3.0-dev.33。

打开侧栏「导入会话」，可切换 **Codex**、**Claude Code**、**Grok** 或 **Antigravity** 浏览本机历史会话，搜索项目名、标题或正文摘要，勾选记录后点击「导入所选会话」，再点「打开并继续」。

## 协议优先与本地原档回退

- **Codex**：优先通过 `codex app-server` 的 `thread/list`（含归档线程）与 `thread/read` 读取结构化条目，不可用时回退 `~/.codex/sessions`（支持 `.jsonl` 与 `.jsonl.zst`）。
- **Claude Code**：读取 `~/.claude/projects` 下的 `.jsonl` 会话（及子智能体链路）与项目/全局记忆文件，桌面端无本机原档的元数据条目会明确标注。
- **Grok**：优先通过 `grok --no-auto-update agent --no-leader stdio` ACP `session/list` 与 `session/load` 读取，回退扫描 `~/.grok/sessions/<encoded-cwd>/<sessionId>/metadata.json` 与 `chat_history.jsonl`。
- **Antigravity**：合并 `agy acp --stdio` 的 CLI 会话（`~/.gemini/antigravity-cli`）与 Antigravity 桌面版会话（`~/.gemini/antigravity` 的只读 `conversation_summaries.db` 与 `brain/<id>/.system_generated/logs/transcript.jsonl`）；导入前校验版本兼容性，不写入外部数据库。

会话保存在其他位置时，可选择来源后点击「选择文件夹」指定自定义数据根目录或 SessionBridge 目录。

## 富消息展示与原地续聊同步

- **富消息还原**：从目录导入时保留用户与助手正文、原生思考折叠块（Reasoning）及可折叠工具调用摘要，同时保留原始文件快照以供下载或通过会话菜单「查看导入原档」核查。
- **自动绑定与原地续聊**：导入后的 DSH 会话自动绑定原 CLI 会话 ID（`[dshSessionId, provider] -> { id: sourceId, cwd }`）并选中对应 CLI。打开后直接发消息即沿用原 `sessionId` 在对应 CLI 中续聊；输入 `@DeepSeek` 可显式切回 DSH 原生模型。
- **去重、增量刷新与安全保护**：
  - 同一 `(source, sourceId)` 重复导入或已在 DSH 中由该 CLI 创建时，自动定位既有 DSH 会话，不重复生成副本。
  - 原会话在外部终端继续对话后，可在导入面板或会话内执行增量同步（`syncSession`），仅追加新消息。
  - 原工作目录已不存在时不会静默改写外部会话目录，而是提示在当前目录新建外部会话或切回 DSH 模型；检测到外部进程正在写入同一原档（如 `.lock` 文件或近期写入）时，先提示另开新会话或确认继续。

每批最多 20 个会话，单个原档及解压后的记录各有 64 MiB 上限，每个会话的记忆文件合计上限 4 MiB。导入后的会话支持工作区正文搜索与输入框 `@会话` 多会话上下文引用。
