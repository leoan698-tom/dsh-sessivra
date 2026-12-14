---
status: proposed
---

# ADR-0020: 分层记忆治理、仓库文件索引与提案审批闭环

## 背景与现状边界

基于[跨产品记忆调研归档（2026-12-02）](../research/agent-memory-convergence-2026-12-02.md)，主流编码 agent 的长期记忆已收敛为「人写指令文件常驻 + 索引常驻与主题正文按需 + 原始会话日志兜底」，且独立评测表明写入形态、来源治理与使用前校验对任务成功率的决定性远高于向量检索或图谱复杂度。

在 `dsh-plugin-sessivra` 当前实现（`0.3.0-dev.43`）中，记忆能力已具备基础闭环，但仍停留在「人工确认短条目整段注入」形态：

- **既有优势**：`dsh_sessivra_memory_library`（v1，见 [session-memory.ts](../../src/session-memory.ts) 与 [session-memory-contract.ts](../../src/session-memory-contract.ts)）已实现宿主 owner 确认写入、会话/项目双作用域、单范围 12 条上限、乐观锁 `revision`、`sessivra-session-memory` 轮次快照收据（`snapshots[turn]`），并通过 `memorySignature` 按变化向四端外部 CLI（`claude` / `codex` / `grok` / `agy`）增量注入及提供只读 `session_memory_list` MCP 工具（[cli-context.ts](../../src/cli-context.ts)、[cli-chat.ts](../../src/cli-chat.ts)、[cli-mcp-server.ts](../../src/cli-mcp-server.ts)）。
- **五项关键缺口**：
  1. 写入端缺少密钥/提示注入拦截与证据来源分级，无法区分用户明示要求、代码核对事实与低信任外部派生内容。
  2. 外部 CLI 侧 `formatMemoryBlock`（[cli-context.ts](../../src/cli-context.ts)）在超出默认 `4000` 字符预算时静默截断，未显式告知模型存在未注入条目。
  3. `project` 作用域仅绑定 `workspaceRegistry` 的 `workspaceId`，在 Git worktree 或脱离原工作区目录打开的独立会话中存在共享断层。
  4. 所有启用条目整段进入上下文，缺少仓库外本机可编辑的「紧凑 `MEMORY.md` 索引常驻 + 主题 Markdown 文件按需读取」中间层。
  5. 缺少从会话内 `/remember`、`/learn` 或受管任务/压缩摘要沉淀候选、并受宿主人工审批门禁保护的提案闭环。

## 决策

### 1. 四类内容严格分流（不混装既有引擎）

- **任务临时状态**：继续由受管任务检查点 `dsh_sessivra_tasks`（[ADR-0015](0015-scoped-managed-task-coordination.md)）与同会话 `Context Ledger` 增量交接（[cli-context.ts](../../src/cli-context.ts)）承载，绝不自动写入长期记忆或规则文件。
- **强制项目约束与流程**：继续由版本库内的 `AGENTS.md` / `CLAUDE.md` 与 Skills 承载；记忆仅作上下文参考与检索线索，不能覆盖当前用户指令或宿主工具权限审批。
- **敏感凭据与私钥**：继续由零知识保险箱 `dsh_sessivra_terminal_vault`（[ADR-0018](0018-managed-terminals.md)）托管；记忆写入层在校验阶段直接拒收疑似密钥与指令劫持内容。
- **跨轮次/跨会话记忆**：分为两档协同——既有 `dsh_sessivra_memory_library` 承载**常驻短记忆**（需强覆盖旧假设的短事实与明确偏好）；新增仓库外文件目录承载**按需主题记忆**（`MEMORY.md` 紧凑索引 + `topics/*.md` 正文）。

### 2. 保留既有轮次收据不变量并补齐治理门禁（Stage A）

- 保持 [session-memory.ts](../../src/session-memory.ts) 在 `agent/pre-step` 中「位于历史助手回复之后、当前用户消息之前」的 `sessivra-session-memory` 注入顺序及 `surfaceOp: replace` 旧版本退役机制，确保 `snapshots[turn]` 历史回复收据与 `dsh_sessivra_memory_library` v1 存储兼容不被破坏。
- 在 `MemoryEntry` 上以向后兼容的可选字段扩展 `memoryType`（`factual` | `preference` | `structural`）、`evidenceKind`（`user_statement` | `file_read` | `runtime_result` | `inference` | `external_derived`）与代码位置锚点 `citations`。
- 未经宿主 owner 显式确认的 `external_derived` 与 `inference` 不得自动进入常驻注入；`inference` 不得仅凭引用次数或会话轮次自动升级；禁止基于年龄或未用天数的静默自动删除。
- `formatMemoryBlock` 超出字符预算时必须追加显式省略计数与工具指引（提示调用 `session_memory_list` / `session_memory_recall`），禁止静默截断。

### 3. 按 Git 仓库归并的文件化主题记忆层（Stage B）

- 以规范化 Git 公共目录（`git rev-parse --git-common-dir` 经 `realpath` 归一，非 Git 目录回退规范化 `cwd`）计算稳定 `repoKey`，使主仓库与所有 Git worktree 天然共享仓库级主题记忆，而不污染仓库版本树。
- 仓库外本机目录 `<stateDir>/repo-memory/<repoKey>/` 包含：
  - `MEMORY.md`：仅存导航摘要行，实施硬预算上限（`4096` UTF-8 字节 / `80` 行）；写入超限返回显式错误 `MEMORY_INDEX_BUDGET_EXCEEDED` 并要求合并或精简，不做静默裁切。
  - `topics/<slug>.md`：YAML frontmatter + Markdown 正文（单文件 ≤ 16 KiB），按条目增量更新，禁止整库重写导致上下文坍缩。写入协议必须先原子写入目标主题文件并校验成功，再更新 `MEMORY.md` 索引。
- 读取侧：原生 DSH 通过 `ctx.systemPrompt.context`（`sessivra-repo-memory-index`）注入紧凑索引，避免破坏提示词前缀缓存并在压缩后自动恢复；外部 CLI 通过扩展 `memorySignature` 仅在索引变化时增量注入；双端共享只读工具 `session_memory_recall` 按需读取主题文件，并在读取时校验 `citations` 指向文件的当前存在性与内容摘要（返回 `verified` / `drifted` / `missing`）。

### 4. 提案收件箱与人工审批硬门禁（Stage C）

- 任何模型工具（`session_memory_propose`）、会话斜杠指令（`/learn`）或事件钩子（`session_task_review` 验收通过、`compaction/summary` 检查点）生成的记忆候选，一律写入独立待审收件箱（`status: 'proposed'`）。
- 未经宿主 owner 在 UI 或明确审批流中确认，绝不自动写入活跃 `MEMORY.md`、启用中的 `MemoryEntry` 或工作区 `AGENTS.md`。
- 授权整理（Consolidation）仅生成可审阅合并草稿，不原地静默覆盖活跃记忆，也不顺带修改仓库代码或创建隐藏周期任务。

### 5. 多 CLI 隔离与三臂评测把关

- 维持对 Superagent 外来会话（`managedBySuperagent` / `tasks.transport.foreign`）及非顶层子会话的隔离；在 `externalCli` 配置中支持委派隔离开关，防止外部 CLI 的机器全局记忆（如 Codex `[memories]`）与 DSH 委派任务相互污染。
- 后台自动候选提取默认关闭，仅在通过「无记忆 / 相关验证记忆 / 无关干扰记忆」三臂基准以及「事实更新覆盖旧答复」「代码引用漂移告警」评测后方可按配置启用。

## 演进与对齐

- 工程落地细节、模块拆分、三臂评测设计及各阶段验收标准见 [Sessivra 分层记忆演进方案](../SESSIVRA_LAYERED_MEMORY_PLAN.md)。
- 本文在 `status: proposed` 阶段不修改根目录 [CONTEXT.md](../../CONTEXT.md) 所声明的当前已实现范围；待各阶段代码交付与验收后再同步更新 `CONTEXT.md` 与决策状态。
