---
status: accepted
---

# 对端发现、有界对端读取、空闲通知与收件审批闭环

在 `ADR-0005`（有界只读进展）、`ADR-0009`（原生 `@会话` 统一引用与按意图通信）和 `ADR-0014`（侧栏仅展示普通会话与团队队员）的基础上，本决策补齐跨会话与主子会话协作中的五项交互缺口，同时保持既有权限边界、纯插件约束与 `dsh_session_messenger` v1 持久化格式不变：

1. **对端发现（`session_list_peers`）**：只读返回可达会话的拓扑关系（`parent` / `child` / `teammate` / `subagent` / `referenced` / `paired-peer` / `peer`）、实时状态（`running` / `idle` / `cold`）、绑定的本机 CLI（`claude` / `codex` / `grok` / `agy`）与当前可通信/可读资格及操作指引。不唤醒冷会话、不返回聊天正文、不自动授权；原有 `session_message_directory` 继续保持 opt-in 语义不变。
2. **有界对端读取（`session_peer_read`）**：面向当前用户明确 `@` 引用的会话、已建立配对/入站策略允许的同目录或跨目录授权会话，以及当前主会话直接拥有的 `continuable`/`one-shot` 子智能体，提供冷会话安全、带分页与 ≤16 KiB 体积上限的近期轮次正文读取，并明确标记为低信任外部数据。未获授权或已撤销许可的目标在读取会话事件正文前即被拒绝。
3. **空闲通知订阅（`notifyWhenIdle` 与 `session_watch_idle`）**：支持在 `session_message_send` 传 `notifyWhenIdle: true` 或单独调用 `session_watch_idle` 对忙碌的已授权对端/直属子会话建立一次性状态订阅。当目标回合结束且无待处理入队消息、也未调用 `session_message_reply` 显式回信时，向订阅方注入一条不触发强制回复因果的只读空闲通知；若目标已显式调用 `session_message_reply` 回信，则自动取消对应订阅，避免重复唤醒。
4. **`@` 菜单直属子智能体补全与状态摘要**：在保持侧栏树仅展示普通会话与团队队员（`ADR-0014`）的前提下，`@会话` 补全候选列表补入当前会话自己拥有的可打开非团队子智能体（含 `continuable` 与 `one-shot`），并在候选项副标题展示运行状态（`运行中`）与工作目录末级名称。
5. **收件策略与暂存审批界面（`sessionPolicyView` / `approveHeld` / `rejectHeld`）**：操作员可在侧栏会话菜单或子会话操作菜单打开「通信与收件设置」弹窗，配置别名、入站策略（`refuse` / `hold` / `accept`）、跨目录开关与白名单，并对处于 `hold` 队列中的单条入站消息执行「放行投递」或「拒绝」。
