## Agent skills

### Issue tracker

Issues and specs live as GitHub issues on `leoan698-tom/dsh-sessivra`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical labels, each string equal to its role: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `CONTEXT.md` and `docs/adr/`. See `docs/agents/domain.md`.

### Frontend & UI

Before editing `.tsx`, CSS, modals, forms, toolbars, or keyboard/IME handlers, run the `modern-web-guidance` skill (`search` → `retrieve`) and carry its retrieved rules and verbatim-quote disclosure into the execution plan. Consult `ui-ux-pro-max` when designing or re-laying out views, forms, or icon+tooltip controls.

### Debugging & Desktop E2E

Read `diagnosing-bugs` first when investigating regressions or broken interactions. Before calling `agent-desktop` action tools, check `desktop_skills_list` and read `desktop_skills_get` (`desktop`, `platform`).
