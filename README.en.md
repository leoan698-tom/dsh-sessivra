# DSH Sessivra

[中文](https://github.com/leoan698-tom/dsh-sessivra/blob/main/README.md) · **English**

Sessivra is an unofficial collaboration plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Hand work to another session and review its reply, keep a document, sheet or whiteboard beside the conversation, and run commands in a local or SSH terminal.

## Install dev.63

1. In DSH, open **Plugins → Add plugin** and select the official npm registry.
2. Paste this exact package name into the package field.

   ```text
   dsh-plugin-sessivra@0.3.0-dev.64
   ```

3. Install and reload DSH. Confirm that Sessivra is enabled and shows **0.3.0-dev.64**.

Requires Node.js 24+ and DSH **0.2.1-rc.5**, **0.2.2-rc.1**, **0.2.2-rc.5** or **0.3.0-rc.2**. Sessions that collaborate must share a Host/profile. On release day, DSH may still select an older version when given the package name alone. Use the full version above to install this release.

[npm package](https://www.npmjs.com/package/dsh-plugin-sessivra) · [Download the plugin (.tgz)](https://github.com/leoan698-tom/dsh-sessivra/releases/download/v0.3.0-dev.64/dsh-plugin-sessivra-0.3.0-dev.64.tgz) · [Release notes and SHA-256 checksums](https://github.com/leoan698-tom/dsh-sessivra/releases/tag/v0.3.0-dev.64) · [CLI installation](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/docs/OPERATIONS.md#终端安装) · [Migrating from an older package](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/docs/RENAMING.md)

## What you can do

| To do this | Start here |
| --- | --- |
| Work in a local or SSH terminal | Open **Terminal Management (终端管理)** in the sidebar to configure a host and its permissions. Open the terminal inside the conversation to run a command and read its output. |
| Edit a document with the assistant | Open **Collaborative Documents (协作文档)** in the conversation. Draft text, review suggested spreadsheet edits, or switch to a whiteboard to work on a diagram. |
| Continue a conversation from another CLI | Open **Import Sessions (导入会话)**, select a Codex, Claude Code, Grok or Antigravity conversation, then choose **打开并继续**. [Import guide](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/docs/SESSION_IMPORT.md) |
| Compare two sessions | Drag a session from the sidebar to a pane edge. Each pane has its own draft. Close the main pane to continue editing in the pane that takes its place. [Split views](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/docs/SESSION_VIEWS.md) |
| Hand work to another session | Use `@` to select the session, then say whether to reference its history, send a message, or assign work. Linked replies come back to the original request. [Messaging guide](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/docs/OPERATIONS.md#使用与自查) |
| Find work in the session tree | Expand the parent session in the workspace to open a child session or teammate and inspect its conversation and files. |
| Review child-session work | Open Task Center to create tasks, answer shared questions, inspect results, and accept work. Queued follow-ups for the same child session start after acceptance. [Managed tasks](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/docs/MANAGED_TASKS.md) |
| Reuse a saved question and answer | Click the fish icon below a reply, or pick a bookmark from the composer’s `@` menu. Preview the sent reference and jump back to its original turn. Verified on Windows desktop with DSH 0.2.2-rc.1. [Release notes](https://github.com/leoan698-tom/dsh-sessivra/releases/tag/v0.3.0-dev.28) |

## Try one small task

Create `requirements.md` in an empty folder with this sample brief:

> Signed-in residents can register for a community event. Each event has a capacity and deadline, and residents can cancel before the event starts. Rules for duplicates, full events, and reopening a place after cancellation need clarification.

Open the folder in DSH and send this request to the main session:

```text
Use Sessivra to create an ordinary child session to review requirements.md.
Ask it to write review.md with source references, missing rules, and verifiable acceptance criteria.
Queue a second task for the same child session: turn the review into checklist.md.
Read review.md and wait for my confirmation before accepting it and releasing the next task.
```

Open Task Center (任务中心) in the sidebar to see the submitted file. Review it and confirm acceptance, then check that the checklist task starts. The dev.25 demo shows the full handoff with a real model, from delegation through file review and acceptance. [60-second English video](https://github.com/leoan698-tom/dsh-sessivra/releases/download/v0.3.0-dev.25/Sessivra-dev25-real-task-demo-en.mp4) · [Demo notes](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/docs/DEMO_DEV25.md)

## Feedback and development

Include your DSH version, plugin version, OS, steps, and observed result in bug reports. Remove private project details before posting. [Report a problem](https://github.com/leoan698-tom/dsh-sessivra/issues) · [Known issues](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/docs/KNOWN_ISSUES.md)

```sh
npm ci --ignore-scripts
npm run check
```

Rebuild and update `dist/` after source changes. [Architecture](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/docs/ARCHITECTURE.md) · [Test reports](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/docs/TEST_REPORT.md) · [Changelog](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/CHANGELOG.md) · [Third-party notices](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/THIRD_PARTY_NOTICES.md) · [MIT](https://github.com/leoan698-tom/dsh-sessivra/blob/v0.3.0-dev.64/LICENSE)
