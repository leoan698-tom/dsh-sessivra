# 安装、升级与卸载

项目已采用 **DSH Sessivra / DSH Sessivra 协作空间** 名称。当前版本使用 `dsh-plugin-sessivra`，其安装和跨包名迁移见 [改名与迁移](RENAMING.md)。本文命令用于已发布的新包；已安装dev.19 scoped 包、原信使包或 Agent Hub 包时，先按迁移说明移除对应旧包。

当前分发版本 0.3.0-dev.64，支持 DSH 0.2.1-rc.5、0.2.2-rc.1、0.2.2-rc.5 或 0.3.0-rc.2。Node.js 24+；桌面版优先使用其安装目录下的 `resources/runtime/cli/bin/dsh.cmd`。先运行 `dsh --version` 核对；全局旧版 CLI 不应代替桌面程序自带的 CLI。

## 本机五种 CLI 统一接入、对话交互与跨工具通信

### 1. 桌面端免手改启用与账号检测

打开侧栏「任务中心 → 本机 CLI」，可自动检测本机安装的 **Claude Code（`claude`）**、**OpenAI Codex（`codex`）**、**Grok Build（`grok`）** 与 **Antigravity CLI（`agy`）**（DeepSeek Harness `dsh` 即当前宿主本身）：

- 点击 **「一键启用已安装 CLI」** 或单卡 **「启用」**，无需手工编辑 `cordis.patch.yml`、无需重启 DSH，即可立即出现在顶部模型选择器与输入框 `@聊天对象` 列表中。
- 若 CLI 处于未登录状态，页面提供 **「授权登录」** 按钮（或在终端运行对应登录命令，如 `codex login`、`claude auth login`、`grok login --oauth`、`agy acp --login`）；未登录时发消息会直接给出引导，不会空转失败。
- 每个 CLI 可在界面切换派发审批策略（`ask` / `direct`），并展开「高级设置」单独配置可执行路径覆盖与单回合超时秒数。

### 2. 对话框斜杠指令、多模态与回合内控制

绑定到某个外部 CLI 的会话共用 DSH 聊天框与顶部模式/子模型切换条：

- **斜杠指令（输入 `/` 触发）**：按当前 CLI 能力展示对应候选并屏蔽纯终端 TUI 命令（如 `/vim`、`/theme`）。Codex 走原生 `thread/compact/start`、`review/start` 与 Skills；Claude / Grok 支持协议透传命令；四端统一支持 `/model`、`/effort`、`/mode`、`/plan`、`/clear`（或 `/new`）。
- **多模态与回合控制**：支持粘贴/上传图片与文件附件、原生思考折叠块、工具与计划审批卡（默认 300 秒超时自动拒绝，不挂死回合）、选择题问答卡、DSH 停止按钮优雅中断，以及回合进行中追加输入（Codex `turn/steer`、Claude `stream-json`、Agy ACP；Grok 自动排队到下一回合）。

### 3. 跨 CLI 双向通信与受管任务协作（回环 MCP）

Sessivra 在本机 `127.0.0.1` 随机端口启动回环 MCP 桥接服务，每次 CLI 附着颁发独立一次性 Bearer Token 并校验当前活跃回合，使任一 CLI 会话都能直接调用 `session_message_*`、`session_task_*`、`session_progress` 与 `session_create_child`：

- 在 Codex 会话中 `@` 引用 Grok / Claude / Agy / DSH 会话：仅引用时注入只读有界上下文快照；明确要求发消息或派任务时，通过 MCP 完成单次审批投递，接收方 CLI 自动收到消息并可调用 `session_message_reply` 或 `session_task_report` / `session_task_question` 回传结果。
- 新建普通子会话或受管任务子会话时，可指定 `cliProvider`（或在「任务中心 → 新建任务」选择「子会话执行引擎」），让新子会话从首轮起由指定 CLI 执行。
- **排队与防循环**：目标 CLI 正在运行时，新消息默认进入收件队列等待当前回合结束；同一对会话连续自动往返达到上限（默认 `maxAutoRoundtrips: 6`）会自动暂停并提示人工确认。

### 4. 与 DSH Desktop 共用插件能力的配合说明

外部 CLI 在真实工作目录（`session.header.cwd`）读写文件，并通过 `LlmAdapter` 与 MCP 接入宿主，因此可直接复用 DSH Desktop（`0.2.2-rc.5` / `0.3.0-rc.2`）自带插件能力：

- **Git Diff / Forge PR（`dsh-experimental-forge-bundle`）与 Git Worktree（`dsh-experimental-tool-worktree`）**：在 DSH「设置 → 插件」启用后，CLI 修改的文件实时体现在侧栏变更集与 PR 面板；切换 Worktree 会话即自动隔离 CLI 工作目录。
- **定时任务（`0.2.2+` 内置 `dsh-schedule`，旧 `dsh-experimental-schedule-bundle` 已退役）**：对绑定了外部 CLI 的会话设置定时触发时，按无人值守策略运行——默认自动拒绝需人工确认的写/命令审批并在回合末汇总被拒项，问答请求自动取消；仅显式配置 `dispatchApproval: direct` 时自动放行。
- **语音输入（`dsh-experimental-voice-input-bundle`）与内置终端（`dsh-experimental-terminal-bundle`）**：语音转写进入共享输入框后直接发送给当前选定 CLI；内置终端共享同一工作目录。
- **与官方实验子智能体插件的区分**：DSH 自带的 `@deepseek-ai/dsh-subagent-codex` / `@deepseek-ai/dsh-subagent-claude-code`（及 `subagent_oar`）是供 DSH 主模型在单回合内部委派的无独立顶层聊天框子智能体；Sessivra 提供的是**顶层可视独立会话、四源历史导入续聊与跨 CLI 对等通信/受管任务**，二者互补不冲突。
- **明确不纳入本插件范围的外部桌面专属能力**：Claude Cowork VM / Chrome 扩展、Codex 独立云端 Automations 后台、Antigravity IDE 专属编辑器侧栏面板，以及各 CLI 纯终端 TUI 快捷键界面。
- **宿主版本差异**：`0.2.1-rc.5` 支持全部核心多 CLI 聊天、四源导入续聊与 MCP 跨会话通信/受管任务；Forge、内置 `dsh-schedule`、语音输入与内置终端面板需 DSH Desktop `0.2.2-rc.1` / `0.2.2-rc.5` / `0.3.0-rc.2`。

### 5. 操作员配置文件覆盖（可选）

除界面启用外，操作员仍可在目标 DSH profile 的 `cordis.patch.yml` 配置 `externalCli`（配置文件显式项优先于界面开关）：

```yaml
- id: leoan698-tom.dsh-sessivra
  config:
    externalCli:
      claude:
        executable: 'C:/path/to/claude.exe'
      codex:
        executable: 'C:/path/to/codex.exe'
      grok:
        executable: 'C:/path/to/grok.exe'
        timeoutSeconds: 600
      agy:
        executable: 'C:/Users/you/AppData/Local/agy/bin/agy.exe'
```

在打开目标工作目录的 DSH 会话里说「把这项任务派给 Codex CLI，梳理本目录的测试入口并回报」。DSH 会显示 CLI、工作目录、外部会话 ID（续派时）和完整提示词，批准后启动。等待期间可用 DSH 的停止操作中断本机进程。回执包含外部 CLI 会话 ID、退出状态和有限长度的结果。继续时说「让 Codex CLI 在外部会话 `<UUID>` 里继续，补上运行集成测试的命令」。保持同一工作目录和 CLI 账号。

如希望某个已配置的 CLI 直接派发，在该 CLI 的 `executable` 同级设置 `dispatchApproval: direct`，再重启 profile。默认值为 `ask`。这项设置作用于 Sessivra 的派发审批，CLI 的账号授权和执行权限由各 CLI 自己管理。

CLI 回合返回后由用户或协调会话检查产出。出现取消、超时或结果不确定时，先核对文件和外部会话再决定是否续派。外部 CLI 会话由对应 CLI 保存，使用各自的会话 ID；DSH 的停止操作作用于通过本工具启动的当前回合。默认超时 600 秒，可按 CLI 调整。

## Agent 执行 SSH 动作

SSH 工具默认关闭。要启用，在运行 DSH 的机器上准备 OpenSSH 客户端、专用账号的私钥和已独立核对过指纹的 `known_hosts` 文件。Windows 使用系统 OpenSSH，Linux/macOS 使用 `/usr/bin/ssh`。若私钥有口令，先在宿主可访问的 SSH agent 中解锁。将密钥放在当前操作系统用户专用的位置。

在目标 DSH profile 的 `cordis.patch.yml` 中追加下面的配置，再重启该 profile。每个动作绑定主机、账号、密钥、主机指纹文件和一条固定命令。示例路径和服务器由操作员替换。首次可用只读的 `hostname` 验证。部署动作可配置为服务器上的固定发布脚本路径。

```yaml
- id: leoan698-tom.dsh-sessivra
  config:
    sshActions:
      staging-hostname:
        host: staging.example.net
        port: 22
        user: release
        identityFile: 'C:/Users/you/.ssh/staging_ed25519'
        knownHostsFile: 'C:/Users/you/.ssh/staging_known_hosts'
        command: 'hostname'
        timeoutSeconds: 30
```

在 Sessivra 会话里说「执行 staging-hostname」。Agent 调用 `sessivra_ssh_run`，DSH 的单次批准提示会显示目标和命令。批准后，结果包含退出码、标准输出和错误输出。两个输出各保留前 8 KiB，超出时标记截断。操作状态以退出结果为准。退出码 255、连接中断或执行超时可能无法确定远端命令的最终状态，先查服务器状态再决定是否重跑。

SSH 动作权限和 DSH 的宿主工具权限都需要满足。无审批服务、拒绝或在批准前取消时，工具不会发起连接。连接后取消会结束本机 SSH 客户端，远端进程仍可能继续。同一个配置主机和端口上的动作在本插件实例中串行执行。命令和输出会进入会话记录，配置命令时避免包含凭据或输出秘密。

## 安装

### DSH 界面安装

在「插件 → 添加插件」输入框中，选择 npm 官方源，只填写包名，不加引号：

```text
dsh-plugin-sessivra@0.3.0-dev.64
```

DSH rc.5 自带 pnpm 的默认发布时间保护为 24 小时。新版本发布首日，仅填裸包名可能仍安装较旧版本；使用上面的固定版本可明确选择 dev.64，安装后核对版本。无需关闭全局保护。

点击「安装」，完成后按界面提示重启或重新加载。若出现 `not a package name the registry accepts`，先检查是否误把整条 `dsh plugin ...` 终端命令粘贴到了输入框。

### 终端安装

以下命令在 PowerShell、CMD 或其他终端中执行，不能整行填入「添加插件」窗口。

正常退出使用目标 profile 的 DSH。安装命令使用官方 bundle 机制：

```sh
dsh plugin --profile desktop add "dsh-plugin-sessivra@0.3.0-dev.64"
```

或者安装 Release 压缩包：

```sh
dsh plugin --profile desktop add "https://github.com/leoan698-tom/dsh-sessivra/releases/download/v0.3.0-dev.64/dsh-plugin-sessivra-0.3.0-dev.64.tgz"
```

已有本地压缩包时，把来源换成 `file:/绝对路径/dsh-plugin-sessivra-0.3.0-dev.64.tgz`。Web profile 使用 `--profile web`。自定义 DSH_HOME 应与实际宿主一致。CLI 会交给包管理器安装依赖，并在 profile 的 bundle 清单中注册插件。包包含 `dsh.manifestVersion: 1`、`dsh.bundle.patch`、`./client` 和编译产物。

安装后启动 DSH，在插件列表确认版本及启用状态。正常入口是输入框原生 `@` 和原生工作区列表。工作区标题、搜索、视图选项和添加工作区由宿主管理，主会话有子节点时直接显示展开箭头。

## 使用与自查

在 A 的输入框 `@` 选择 B，并明确说明参考、派任务或发送结论。仅参考不会唤醒 B；多引用时明确收件对象。关联回复来自接收对象显式调用消息回复工具。实际发送仍复核归属、工作目录、拒收设置、时效及去重。

- 找不到插件：检查 CLI 版本、DSH_HOME、profile 名称、安装命令退出状态及插件启用状态。
- 看不到子节点：展开对应工作区，确认插件启用并等待一次刷新。宿主须为 rc.5；其原生行结构不匹配时保留原生列表，不覆盖工作区栏。
- 只有上下文、没有发送：检查是否明确要求通信；一次性对象及其他主会话的子智能体只能引用。
- 引用失效：重新 `@` 对象；不从摘要里的名称猜测 ID。
- `uncertain`：先核查目标及原消息状态，不自动换 ID 重发。
- 版本不兼容：使用匹配版本，不通过版本豁免绕过本项目的宿主约束。

## 升级和回退

dev.25 包含受管任务协议，沿用 dev.24 的独立 `dsh_sessivra_tasks` 域。更新保留任务、共同决定和会话关系；启动不自动唤醒模型。回退到 dev.20 前须结束或暂停受管任务并备份新域，旧版不能继续新任务协议。详见[任务协作恢复说明](MANAGED_TASKS.md)。

升级前正常退出宿主，备份目标 profile 配置及对应的 Messenger 存储，并保留旧安装包。备份含消息正文和工作目录，留在本地。安装新版本后重启，并核对插件版本。

dev.20 npm 安装名及 dev.19 改名均不改变持久 schema，可回退至保存的 dev.19、dev.18 或 dev.17 包。dev.17 调整原生侧栏集成，通信功能及数据 schema 沿用 dev.15；可用原 dev.15 包回退。dev.14/dev.15 同样无新增持久字段。dev.13 新增 child 通信字段，回退 dev.12 或更早版本需要与旧包匹配的升级前存储备份，不能直接让旧版读取新字段。回退不撤回已经进入会话历史的消息。

## 禁用和卸载

在宿主插件列表禁用本插件可保留数据。卸载时正常退出目标宿主，再执行：

```sh
dsh plugin --profile desktop remove dsh-plugin-sessivra
```

重启后插件工具和会话树入口移除。卸载包不会主动删除 Messenger 存储，也不会删除宿主会话历史。重新安装可能继续读到此前的消息和许可。若确需删除数据，先备份并退出宿主，再定位实际存储后端里的 `dsh_session_messenger` 单元；不得删除整个 profile 或其他会话数据。
