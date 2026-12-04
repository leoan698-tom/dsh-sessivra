# ADR-0018: 受管终端工作台（Managed Terminal Workbench）

## 背景

在涉及项目部署、远程服务器维护或跨 Windows Shell（CMD / PowerShell / WSL / 管理员提权）操作时，传统聊天工作流存在三类摩擦：
1. 在聊天框输入服务器密码或私钥容易触发模型安全拒答，且切换会话后需要重复提供；
2. 人工复制粘贴终端输出容易截断或在命令仍在执行时过早粘贴，造成 AI 误判为报错并进入无效修复循环；
3. AI 仅给出文本命令而未绑定目标 Shell 方言或管理员权限，导致用户在错误的终端中执行失败。

## 决策

1. **零知识凭据保险箱与一次性回环 Askpass**
   - 终端主机配置存储在 `dsh_sessivra_terminal_profiles`，加密凭据（SSH 密码、粘贴的私钥内容、私钥口令）存储在 `dsh_sessivra_terminal_vault`（AES-256-GCM 加密，Windows `profileContext` 下主密钥经 DPAPI `CurrentUser` 保护）。
   - RPC 与 AI 工具仅暴露配置别名、主机元数据及 `hasPassword` / `hasPrivateKeyContent` / `hasPassphrase` 布尔标记，明文凭据永不进入模型上下文或客户端状态。
   - OpenSSH 认证通过本机 `127.0.0.1` 一次性令牌回环 `SSH_ASKPASS` 桥接完成，临时私钥文件按当前用户最小 ACL（`0600` / `icacls`）隔离并在退出后销毁。

2. **四级安全策略与复合命令安全白名单**
   - 每个终端配置独立的安全策略：`unrestricted`（完全放行）、`guard-destructive`（高危拦截 + 白名单，默认）、`allowlist-only`（严格白名单）、`confirm-all`（每步确认）。
   - `evaluateTerminalCommand` 在匹配白名单前会按引号外 `;` / `&&` / `||` / `|` / 换行拆分复合命令并拦截非正则规则中的命令替换（`` `...` `` / `$(...)`）与重定向，避免以 `git pull && rm -rf /` 等方式绕过白名单。
   - 当命令被拦截时，等待用户在右侧工作台点击「批准本次」「批准并加白名单」或「拒绝」。

3. **确定性命令哨兵、三态协同控制与全模型打通**
   - `TerminalManager` 自动探测本机 `PowerShell`、`CMD`、`Git Bash`、`WSL` 分发版（兼容 `wsl.exe --list --quiet` UTF-16LE 输出）及 Windows 管理员提权终端（单次 UAC 命名管道守护进程），支持优先挂载 `ctx.get('subprocess')?.spawnTerminal` 并可无缝回退至持久进程管道。
   - `TerminalBuffer` 折叠 `\r` 进度条覆盖行、解析 ANSI SGR 样式并剥离隐式起止哨兵（`__SV_BEGIN_*__` / `__SV_END_*__`）；`sessivra_term_exec` 与 `sessivra_term_wait` 明确区分 `completed`（含精确 `exitCode` 与 `cwd`）、`running` 与 `waiting-input`。
   - 支持三态控制流：`shared`（空闲共享，人机可先后在同一会话目录中继续执行）、`agent-busy`（AI 监控执行中，用户可实时围观或一键 `Ctrl+C` 暂停接管）、`user-locked`（人工独占锁，禁止 AI 写入直至人工交还）。
   - 注册 `sessivra_term_profiles`、`sessivra_term_open`、`sessivra_term_exec`、`sessivra_term_wait`、`sessivra_term_read`、`sessivra_term_control` 进 `ctx.tools` 与回环 MCP 白名单（`MCP_ALLOWED_TOOLS`），使原生 DeepSeek 与外部 CLI 共享统一能力。

4. **原生 `--dsw-*` 主题令牌对齐与单右栏共存布局**
   - 左侧栏顶层新增「终端管理」（`sessivra-terminals`）入口用于主机与策略管理；会话顶部实用工具栏及「新会话」空白页右上角提供轻量状态胶囊，默认收起不占空间。
   - 展开时复用 `SessionViews` 右侧弹性分屏（默认 `widthRatio = 0.40`），与「协作文档」共享同一右侧栏（双开时通过顶部紧凑标签切换，不切出第三列），所有界面样式严格使用 `--dsw-alias-*` / `--dsw-specific-*` / `--dsw-radius-*` / `--dsh-*-font-*` 原生令牌及 `@deepseek-ai/dsh-client-ui-primitives`，确保原生主题切换或第三方样式导入时保持视觉一致性。
