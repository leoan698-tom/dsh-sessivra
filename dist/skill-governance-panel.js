import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CAPABILITY_SKILL_MAX_LINES, SKILL_NATIVE_BUDGET_MAX, SKILL_NATIVE_BUDGET_MIN, skillExposureLabels, skillKindLabels, skillProvenanceLabels, skillToolKindLabels, } from './skill-governance-contract.js';
import { dshTokensCss } from './task-panel-styles.js';
const TAB_ITEMS = [
    { id: 'ledger', label: '全部技能' },
    { id: 'gates', label: '触发规则' },
    { id: 'capability', label: '验收标准' },
    { id: 'audit', label: '巡检建议' },
];
const TASK_CATEGORIES = [
    { id: 'frontend', label: '前端界面' },
    { id: 'coding', label: '代码实现' },
    { id: 'review', label: '代码审查' },
    { id: 'research', label: '调研检索' },
    { id: 'general', label: '通用任务' },
];
const UPSTREAM_STATUS_LABELS = {
    'up-to-date': '已是最新',
    'update-available': '有更新',
    diverged: '存在冲突',
};
const sgChevronSvg = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M3 4.5 6 7.5 9 4.5' stroke='%23888' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`;
const governanceCss = `
${dshTokensCss}
.sg-root {
  display: grid;
  gap: 14px;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  color: var(--text);
  font-size: 13px;
  line-height: 1.5;
}
.sg-root *, .sg-root *::before, .sg-root *::after { box-sizing: border-box; }
.sg-root svg { flex: none; }
.sg-root :is(h3, h4, p, ul, pre) { margin: 0; }
.sg-visually-hidden:where(:not(:focus-within, :active)) {
  position: absolute !important;
  clip-path: inset(50%) !important;
  overflow: hidden !important;
  width: 1px !important;
  height: 1px !important;
  margin: -1px !important;
  padding: 0 !important;
  border: 0 !important;
  white-space: nowrap !important;
}
.sg-root :is(input, textarea, select, button) {
  min-width: 0;
  max-width: 100%;
  color: inherit;
  font: inherit;
}
.sg-root :where(input:not([type=checkbox]), textarea, select):not(.sg-search-input) {
  height: 32px;
  border: 0.5px solid var(--dsw-alias-border-l4, var(--stroke));
  border-radius: var(--radius-sm);
  background-color: var(--layer-1);
  padding: 0 10px;
  font-size: 12.5px;
  line-height: 20px;
}
.sg-root :is(input:not([type=checkbox]), textarea, select)::placeholder { color: var(--caption); }
.sg-root textarea { height: auto; padding: 8px 10px; resize: vertical; }
.sg-root select {
  appearance: none;
  padding-inline-end: 26px;
  background-image: ${sgChevronSvg};
  background-repeat: no-repeat;
  background-position: right 8px center;
  text-overflow: ellipsis;
  cursor: pointer;
}
.sg-root input[type=checkbox] { accent-color: var(--fill); width: 15px; height: 15px; flex: none; }
.sg-root button:not([role=tab], .sg-dialog-close) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border: 0.5px solid var(--stroke);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 18px;
  cursor: pointer;
  white-space: nowrap;
}
.sg-root button:not([role=tab], .sg-dialog-close):hover:not(:disabled) { background: var(--hover); }
.sg-root button:disabled { cursor: not-allowed; opacity: 0.42; }
.sg-root :is(.st-primary, button[type=submit]:not([role=tab], .sg-dialog-close, .sg-budget-btn)) {
  border-color: transparent;
  background: var(--fill);
  color: var(--on-fill);
}
.sg-root :is(.st-primary, button[type=submit]:not([role=tab], .sg-dialog-close, .sg-budget-btn)):hover:not(:disabled) {
  background: var(--fill-hover);
}
.sg-root :is(button, summary, input, textarea, select, [tabindex="0"]):focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}

.sg-toolbar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 14px;
}
.sg-toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-inline-start: auto;
  min-width: 0;
}
.sg-tab-badge {
  display: inline-block;
  padding: 0 5px;
  margin-inline-start: 4px;
  border-radius: 999px;
  background: var(--hover);
  color: var(--secondary);
  font-size: 11px;
  line-height: 17px;
  font-variant-numeric: tabular-nums;
}
.sg-root button.sg-icon-btn, .sg-root button.sg-ghost-btn {
  padding-inline: 8px;
  border-color: transparent;
}
.sg-root button.sg-icon-btn { flex: none; width: 32px; color: var(--secondary); }
.sg-filter-pop { flex: none; }
.sg-filter-pop > summary {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 0 8px;
  height: 32px;
  border-radius: var(--radius-sm);
  list-style: none;
  cursor: pointer;
}
.sg-filter-pop[open] > summary, .sg-filter-pop > summary:hover { background: var(--hover); }
.sg-filter-panel {
  position: absolute;
  inset-block-start: calc(100% + 6px);
  inset-inline-end: 0;
  z-index: 4;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  width: min(336px, 100%);
  max-height: 60vh;
  overflow: auto;
  padding: 14px;
  border: 0.5px solid var(--stroke);
  border-radius: var(--radius);
  background: var(--layer-2);
  box-shadow: var(--dsw-elevation-prominent, 0 8px 24px rgb(0 0 0 / 0.12));
}
.sg-filter-panel > :is([aria-label="工作区"], button, form, p) { grid-column: 1 / -1; }
.sg-filter-panel > button { justify-self: end; }
.sg-filter-panel select { width: 100%; }

.sg-tablist {
  display: inline-flex;
  align-items: center;
  overflow-x: auto;
  max-width: 100%;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius);
  background: var(--module-bg);
  scrollbar-width: none;
}
@supports not (scrollbar-width: none) {
  .sg-tablist::-webkit-scrollbar { display: none; width: 0; height: 0; }
}
.sg-tablist [role=tab] {
  position: relative;
  flex: none;
  height: 28px;
  min-height: 28px;
  padding: 0 12px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--secondary);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.sg-tablist [role=tab]:hover:not(:disabled) {
  color: var(--text);
}
.sg-tablist [role=tab][aria-selected=true] {
  background: var(--paper);
  color: var(--text);
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.06);
}
.sg-tablist [role=tab][aria-selected=true]::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  border: 0.5px solid var(--stroke);
  pointer-events: none;
}

.sg-notice {
  padding: 7px 12px;
  border: 0.5px solid var(--divider);
  border-radius: var(--radius);
  background: var(--layer-1);
  color: var(--secondary);
  font-size: 12.5px;
}
.sg-err { color: var(--danger); font-size: 12px; margin: 0; }
.sg-err-banner {
  padding: 8px 12px;
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--danger) 8%, transparent);
  border: 0.5px solid color-mix(in srgb, var(--danger) 30%, transparent);
  color: var(--danger);
  font-size: 12.5px;
}

.sg-panel-inner { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; padding-top: 2px; }
.sg-filter-search { width: 190px; min-width: 0; }
.sg-budget-inline {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  border-top: 0.5px solid var(--divider);
  padding-top: 10px;
  color: var(--secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.sg-budget-inline label { margin-inline-end: auto; }
.sg-budget-inline input { width: 74px; text-align: center; }
.sg-ledger-hint, .sg-skill-desc, .sg-rule-desc {
  color: var(--secondary);
  font-size: 12px;
  font-weight: 400;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sg-skill-desc { max-width: 56ch; }
.sg-rule-info { flex: 1 1 240px; min-width: 0; }
.sg-rule-info strong { overflow: hidden; text-overflow: ellipsis; }
.sg-disclosure > summary { cursor: pointer; color: var(--secondary); padding-block: 6px; }
.sg-edit-actions { margin-inline-end: auto; }
.sg-edit-summary, .sg-dialog-head h4 { overflow-wrap: anywhere; }
.sg-edit-summary { padding-bottom: 10px; border-bottom: 0.5px solid var(--divider); }
.sg-edit-form { display: grid; gap: 12px; min-width: 0; }
.sg-search-box {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  height: 32px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l4, var(--stroke));
  border-radius: var(--radius-sm);
  background-color: var(--layer-1);
  color: var(--muted);
}
.sg-search-box:focus-within { border-color: var(--focus); }
.sg-search-input {
  flex: 1;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--text);
  font-size: 13px;
  outline: none;
}
.sg-field { display: grid; gap: 4px; min-width: 0; }
.sg-field label { font-size: 12px; color: var(--secondary); font-weight: 500; }
.sg-search-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
  gap: 10px;
  align-items: end;
}

.sg-table-wrap {
  overflow: auto;
  max-inline-size: 100%;
  max-block-size: min(520px, 70vh);
  border: 0.5px solid var(--stroke);
  border-radius: var(--radius-lg);
  background: var(--paper);
  container-type: inline-size;
}
.sg-table { table-layout: fixed; width: 100%; border-collapse: separate; border-spacing: 0; font-size: 13px; }
.sg-table thead th:nth-child(2) { width: 156px; }
.sg-table thead th:last-child { width: 84px; }
.sg-table thead { position: sticky; inset-block-start: 0; z-index: 1; background: var(--layer-1); }
.sg-table thead th {
  padding: 8px 12px;
  font-size: 12px;
  font-weight: 500;
  color: var(--secondary);
  border-bottom: 0.5px solid var(--divider);
  text-align: start;
}
.sg-table tbody th, .sg-table tbody td {
  padding: 10px 12px;
  text-align: start;
  vertical-align: middle;
}
.sg-table tbody tr:not(:last-child) :is(th, td) {
  border-bottom: 0.5px solid var(--divider);
}
.sg-table tbody th {
  position: sticky;
  inset-inline-start: 0;
  background: var(--paper);
  font-weight: 500;
}
.sg-table tbody tr:hover td, .sg-table tbody tr:hover th { background: var(--hover); }
.sg-skill-heading { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sg-skill-name { font-weight: 500; color: var(--text); overflow-wrap: anywhere; }
.sg-status-line {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
  font-weight: 500;
  color: var(--text);
  white-space: nowrap;
}
.sg-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
  background: var(--caption);
}
.sg-dot[data-visible=true] { background: var(--success); }
.sg-card-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.sg-card {
  padding: 13px 15px;
  border: 0.5px solid var(--stroke);
  border-radius: var(--radius-lg);
  background: var(--card-fill);
  display: grid;
  gap: 8px;
}
.sg-card-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 12px; }
.sg-tags { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
.sg-tag {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 11px;
  line-height: 17px;
  font-weight: 500;
  white-space: nowrap;
  background: var(--module-bg);
  color: var(--secondary);
}
.sg-tag[data-tone=outline] {
  background: transparent;
  border: 0.5px solid var(--dsw-alias-border-l4, var(--stroke));
  color: var(--muted);
}
.sg-tag[data-tone=warning] {
  background: color-mix(in srgb, var(--warning) 12%, transparent);
  color: var(--warning);
}
.sg-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border: 0.5px solid var(--stroke);
  border-radius: 999px;
  font-size: 12px;
  color: var(--secondary);
  background: var(--paper);
}
.sg-form {
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 0.5px solid var(--stroke);
  border-radius: var(--radius-lg);
  background: var(--card-fill);
}
.sg-form h4 { font-size: 14px; font-weight: 500; margin: 0; }
.sg-form fieldset {
  margin: 0;
  border: 0.5px solid var(--divider);
  border-radius: var(--radius);
  padding: 10px 12px;
  display: grid;
  gap: 8px;
}
.sg-form legend { padding-inline: 6px; font-size: 12px; color: var(--secondary); }
.sg-inline-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.sg-muted { color: var(--secondary); font-size: 12px; }
.sg-warn-box {
  padding: 9px 12px;
  border: 0.5px solid color-mix(in srgb, var(--warning) 45%, transparent);
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--warning) 8%, transparent);
  font-size: 12px;
  color: var(--text);
}
.sg-quarantine-box {
  border: 0.5px solid var(--divider);
  border-radius: var(--radius);
  padding: 0 12px;
  background: var(--card-fill);
}
.sg-quarantine-box summary {
  padding: 10px 0;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--secondary);
  cursor: pointer;
}

dialog.sg-dialog {
  max-width: min(720px, 92vw);
  width: 100%;
  border: 0.5px solid var(--stroke);
  border-radius: var(--dsw-radius-panel, 16px);
  padding: 0;
  background: var(--layer-2);
  color: var(--text);
  box-shadow: var(--dsw-elevation-prominent, 0 16px 48px rgb(0 0 0 / 0.22));
  overflow: hidden;
}
dialog.sg-dialog[open] { display: flex; flex-direction: column; }
dialog.sg-dialog:modal { overscroll-behavior: contain; }
dialog.sg-dialog::backdrop {
  overflow: hidden;
  overscroll-behavior: contain;
  background: var(--dsw-alias-bg-mask-1, rgb(0 0 0 / 0.4));
  backdrop-filter: var(--dsw-mask-blur, blur(2px));
}
.sg-dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 16px 12px 22px;
  border-bottom: 0.5px solid var(--divider);
}
.sg-dialog-head h4 { margin: 0; font-size: 15.5px; font-weight: 600; color: var(--text); }
.sg-dialog-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--secondary);
  cursor: pointer;
}
.sg-dialog-close:hover { background: var(--hover); color: var(--text); }
.sg-dialog-body {
  grid-template-columns: minmax(0, 1fr);
  display: grid;
  gap: 12px;
  padding: 16px 22px;
  max-height: min(68vh, 560px);
  overflow-y: auto;
  overscroll-behavior: contain;
}
.sg-dialog-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 22px 16px;
  border-top: 0.5px solid var(--divider);
}
.sg-diff {
  margin: 0;
  max-height: 300px;
  overflow: auto;
  padding: 10px 12px;
  border: 0.5px solid var(--divider);
  border-radius: var(--radius-sm);
  font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 12px;
  line-height: 1.5;
  background: var(--layer-1);
}
.sg-diff-add {
  display: block;
  background: color-mix(in srgb, var(--success) 10%, transparent);
  color: var(--success);
}
.sg-diff-del {
  display: block;
  background: color-mix(in srgb, var(--danger) 10%, transparent);
  color: var(--danger);
}
.sg-diff-meta { display: block; color: var(--muted); }
.sg-split { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }

@container (width < 560px) {
  .sg-table, .sg-table caption, .sg-table thead, .sg-table tbody, .sg-table tr, .sg-table th, .sg-table td { display: block; }
  .sg-table thead { display: none; }
  .sg-table tr { margin: 10px; border: 0.5px solid var(--stroke); border-radius: var(--radius); padding: 8px; }
  .sg-table tbody th { position: sticky; inset-block-start: 0; z-index: 2; border-bottom: 0.5px solid var(--divider); }
  .sg-table tbody tr:not(:last-child) :is(th, td) { border-bottom: 0; }
  .sg-table tbody :is(th, td) { padding: 6px; }
  .sg-table td[data-label] { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
  .sg-table td[data-label]::before { content: attr(data-label); color: var(--secondary); margin-inline-end: auto; }
  .sg-table .sg-status-line { margin: 0; }
}
`;
function SearchGlyph() {
    return (_jsxs("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", "aria-hidden": "true", children: [_jsx("circle", { cx: "7", cy: "7", r: "4.5" }), _jsx("path", { d: "m10.5 10.5 3 3", strokeLinecap: "round" })] }));
}
function FilterGlyph() {
    return (_jsx("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true", children: _jsx("path", { d: "M2 4h12M4.5 8h7M7 12h2", strokeLinecap: "round" }) }));
}
function RefreshGlyph() {
    return (_jsx("svg", { width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true", children: _jsx("path", { d: "M13.5 6A5.75 5.75 0 1 0 13 11M13.5 2.5V6H10", strokeLinecap: "round", strokeLinejoin: "round" }) }));
}
function CloseGlyph() {
    return (_jsx("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true", children: _jsx("path", { d: "M4 4 12 12M12 4 4 12", strokeLinecap: "round" }) }));
}
function formatWorkspaceLabel(ws) {
    const parts = ws.split(/[/\\]+/u).filter(Boolean);
    if (parts.length <= 2)
        return ws;
    return `${parts[parts.length - 1]} (…/${parts.slice(-2).join('/')})`;
}
function renderDiffLines(diffText) {
    const lines = diffText.split('\n');
    return lines.map((line, i) => {
        const suffix = i < lines.length - 1 ? '\n' : '';
        const cls = line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')
            ? 'sg-diff-meta'
            : line.startsWith('+')
                ? 'sg-diff-add'
                : line.startsWith('-')
                    ? 'sg-diff-del'
                    : undefined;
        return cls ? _jsxs("span", { className: cls, children: [line, suffix] }, i) : _jsxs(React.Fragment, { children: [line, suffix] }, i);
    });
}
function NativeDialog({ open, titleId, title, onClose, footer, children, }) {
    const ref = useRef(null);
    useEffect(() => {
        const el = ref.current;
        if (!el)
            return;
        if (open) {
            if (typeof el.showModal === 'function') {
                if (!el.open)
                    el.showModal();
            }
            else {
                el.setAttribute('open', '');
            }
        }
        else if (typeof el.close === 'function') {
            if (el.open)
                el.close();
        }
        else {
            el.removeAttribute('open');
        }
    }, [open]);
    if (!open)
        return null;
    return (_jsxs("dialog", { ref: ref, className: "sg-dialog", "aria-labelledby": titleId, onCancel: onClose, children: [_jsxs("div", { className: "sg-dialog-head", children: [_jsx("h4", { id: titleId, children: title }), _jsx("form", { method: "dialog", children: _jsxs("button", { type: "submit", value: "cancel", className: "sg-dialog-close", onClick: onClose, children: [_jsx(CloseGlyph, {}), _jsx("span", { className: "sg-visually-hidden", children: "\u5173\u95ED" })] }) })] }), _jsx("div", { className: "sg-dialog-body", children: children }), footer && _jsx("div", { className: "sg-dialog-foot", children: footer })] }));
}
function isValidUpstreamCandidate(value) {
    const trimmed = value.trim();
    if (!trimmed)
        return true;
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === 'https:';
    }
    catch {
        return false;
    }
}
export function SkillGovernancePanel({ api, sessions, initialSession, }) {
    const uid = useId();
    const [tab, setTab] = useState('ledger');
    const tabRefs = useRef({
        ledger: null,
        gates: null,
        capability: null,
        audit: null,
    });
    const workspaces = [...new Set(sessions.map(s => s.workspace).filter((w) => Boolean(w)))];
    const initialWs = sessions.find(s => s.id === initialSession)?.workspace ?? workspaces[0] ?? '';
    const [workspace, setWorkspace] = useState(initialWs);
    const [view, setView] = useState();
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    // Filters in Ledger tab
    const [query, setQuery] = useState('');
    const [provenanceFilter, setProvenanceFilter] = useState('');
    const [kindFilter, setKindFilter] = useState('');
    const [exposureFilter, setExposureFilter] = useState('');
    const [issueFilter, setIssueFilter] = useState('');
    const filterRef = useRef(null);
    useEffect(() => {
        const pop = filterRef.current;
        if (!pop)
            return;
        const doc = pop.ownerDocument;
        const dismissOutside = (event) => {
            if (pop.open && !event.composedPath().includes(pop))
                pop.open = false;
        };
        const dismissEscape = (event) => {
            if (!pop.open || event.key !== 'Escape' || event.isComposing)
                return;
            event.preventDefault();
            pop.open = false;
            pop.querySelector('summary')?.focus();
        };
        doc.addEventListener('pointerdown', dismissOutside, true);
        doc.addEventListener('keydown', dismissEscape);
        return () => {
            doc.removeEventListener('pointerdown', dismissOutside, true);
            doc.removeEventListener('keydown', dismissEscape);
        };
    }, []);
    // Budget form validation
    const [budgetDraft, setBudgetDraft] = useState('');
    const [budgetError, setBudgetError] = useState('');
    const budgetInputRef = useRef(null);
    // Selected skill policy editor
    const editFormId = uid + '-edit-form';
    const [editingSkill, setEditingSkill] = useState();
    const [upstreamDraft, setUpstreamDraft] = useState('');
    const [upstreamError, setUpstreamError] = useState('');
    const upstreamInputRef = useRef(null);
    // Action binding editor
    const [editingBinding, setEditingBinding] = useState(null);
    const [bindingIdDraft, setBindingIdDraft] = useState('');
    const [bindingNameDraft, setBindingNameDraft] = useState('');
    const [bindingEnforcement, setBindingEnforcement] = useState('pre-deny');
    const [bindingToolKind, setBindingToolKind] = useState('file-write');
    const [bindingPathGlobs, setBindingPathGlobs] = useState('');
    const [bindingToolPatterns, setBindingToolPatterns] = useState('');
    const [bindingCategories, setBindingCategories] = useState([]);
    const [bindingRequiredSkills, setBindingRequiredSkills] = useState('');
    const [bindingSatisfiedCmd, setBindingSatisfiedCmd] = useState('');
    const [bindingInjectSummary, setBindingInjectSummary] = useState('');
    const [bindingFormError, setBindingFormError] = useState('');
    const bindingNameRef = useRef(null);
    // Capability rubric + exception diversion
    const [rubricSkill, setRubricSkill] = useState('');
    const rubricInitialized = useRef(false);
    const [rubricText, setRubricText] = useState('');
    const [rubricPaths, setRubricPaths] = useState('');
    const [divertSessionId, setDivertSessionId] = useState(initialSession || sessions.find(s => !s.child)?.id || '');
    const [divertScope, setDivertScope] = useState('project');
    const [divertKind, setDivertKind] = useState('gotcha');
    const [divertTitle, setDivertTitle] = useState('');
    const [divertText, setDivertText] = useState('');
    const [divertPaths, setDivertPaths] = useState('src/*.tsx');
    const [divertError, setDivertError] = useState('');
    const divertTextRef = useRef(null);
    // Q2/Q9/Q13 Quarantine dialog state
    const [quarantineTarget, setQuarantineTarget] = useState(null);
    const [quarantineDirs, setQuarantineDirs] = useState({});
    const [allowGitMove, setAllowGitMove] = useState(false);
    // Q5/Q14 Upstream diff dialog state
    const [diffPreview, setDiffPreview] = useState(null);
    const [confirmDiverged, setConfirmDiverged] = useState(false);
    // Q9 Duplicate comparison dialog state
    const [dupCompare, setDupCompare] = useState(null);
    const loadView = useCallback(async (ws) => {
        if (!api.skillGovernanceView)
            return;
        setLoading(true);
        setError('');
        try {
            const targetWs = ws !== undefined ? ws : workspace;
            const res = await api.skillGovernanceView(targetWs ? { workspace: targetWs } : {});
            if (!res.ok)
                throw new Error(res.error.message);
            setView(res.value);
            setBudgetError('');
            setBudgetDraft(String(res.value.budget.maxModelExposed));
            if (!rubricInitialized.current) {
                const cap = res.value.skills.find(s => s.functionalKind === 'capability');
                if (cap) {
                    rubricInitialized.current = true;
                    setRubricSkill(cap.name);
                    setRubricText(cap.rubricItems.join('\n'));
                    setRubricPaths(cap.scopePaths.join(', '));
                }
            }
        }
        catch (e) {
            setError(e instanceof Error ? e.message : '加载技能列表失败');
        }
        finally {
            setLoading(false);
        }
    }, [api, workspace]);
    useEffect(() => {
        void loadView(workspace);
    }, [loadView, workspace]);
    useEffect(() => {
        if (filterRef.current)
            filterRef.current.open = false;
    }, [tab]);
    const handleTabKeyDown = (e) => {
        const idx = TAB_ITEMS.findIndex(item => item.id === tab);
        if (idx < 0)
            return;
        let nextIdx = -1;
        if (e.key === 'ArrowRight')
            nextIdx = (idx + 1) % TAB_ITEMS.length;
        else if (e.key === 'ArrowLeft')
            nextIdx = (idx - 1 + TAB_ITEMS.length) % TAB_ITEMS.length;
        else if (e.key === 'Home')
            nextIdx = 0;
        else if (e.key === 'End')
            nextIdx = TAB_ITEMS.length - 1;
        if (nextIdx >= 0) {
            e.preventDefault();
            const nextTab = TAB_ITEMS[nextIdx].id;
            setTab(nextTab);
            const btn = tabRefs.current[nextTab];
            btn?.focus();
            btn?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        }
    };
    const selectTab = (nextTab) => {
        setTab(nextTab);
        tabRefs.current[nextTab]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    };
    const submitBudget = async (e) => {
        e.preventDefault();
        if (!api.setSkillBudget)
            return;
        const parsed = Number(budgetDraft);
        if (!Number.isInteger(parsed) || parsed < SKILL_NATIVE_BUDGET_MIN || parsed > SKILL_NATIVE_BUDGET_MAX) {
            setBudgetError(`请输入 ${SKILL_NATIVE_BUDGET_MIN}-${SKILL_NATIVE_BUDGET_MAX} 之间的整数`);
            budgetInputRef.current?.focus();
            return;
        }
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await api.setSkillBudget({ maxModelExposed: parsed });
            if (!res.ok)
                throw new Error(res.error.message);
            if (filterRef.current?.open) {
                filterRef.current.open = false;
                filterRef.current.querySelector('summary')?.focus();
            }
            setNotice(`默认加载上限已更新为 ${parsed}。`);
            await loadView();
        }
        catch (err) {
            setBudgetError(err instanceof Error ? err.message : '保存上限失败');
        }
        finally {
            setBusy(false);
        }
    };
    const openSkillEditor = (skill) => {
        setError('');
        setNotice('');
        setEditingSkill(skill);
        setUpstreamDraft(skill.upstream?.url ?? '');
        setUpstreamError('');
    };
    const makeGlobal = async (skillName) => {
        if (!api.saveSkillPolicy)
            return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await api.saveSkillPolicy({ skillName, boundWorkspaces: [] });
            if (!res.ok)
                throw new Error(res.error.message);
            setEditingSkill(undefined);
            setNotice(`已将「${skillName}」设为全局。`);
            await loadView();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '设为全局失败');
        }
        finally {
            setBusy(false);
        }
    };
    const submitSkillPolicy = async (e) => {
        e.preventDefault();
        if (!api.saveSkillPolicy || !editingSkill)
            return;
        if (!isValidUpstreamCandidate(upstreamDraft)) {
            setUpstreamError('上游地址必须为空或合法的 https:// 链接');
            upstreamInputRef.current?.focus();
            return;
        }
        const f = new FormData(e.currentTarget);
        const markers = String(f.get('workspaceMarkers') ?? '')
            .split(/[,\n]/u).map(s => s.trim()).filter(Boolean);
        const workspacesList = String(f.get('boundWorkspaces') ?? '')
            .split(/[,\n]/u).map(s => s.trim()).filter(Boolean);
        const scopePathsList = String(f.get('scopePaths') ?? '')
            .split(/[,\n]/u).map(s => s.trim()).filter(Boolean);
        const reviewDays = Number(f.get('reviewWindowDays') ?? editingSkill.reviewWindowDays);
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await api.saveSkillPolicy({
                skillName: editingSkill.name,
                provenance: f.get('provenance'),
                functionalKind: f.get('functionalKind'),
                exposure: f.get('exposure'),
                workspaceMarkers: markers,
                boundWorkspaces: workspacesList,
                scopePaths: scopePathsList,
                upstreamUrl: upstreamDraft.trim() || null,
                reviewWindowDays: Number.isInteger(reviewDays) && reviewDays >= 1 ? reviewDays : editingSkill.reviewWindowDays,
            });
            if (!res.ok)
                throw new Error(res.error.message);
            setEditingSkill(undefined);
            setNotice(`已保存「${editingSkill.name}」的设置。`);
            await loadView();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '保存设置失败');
        }
        finally {
            setBusy(false);
        }
    };
    const quickUpdateExposure = async (skillName, patch) => {
        if (!api.saveSkillPolicy)
            return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const existing = view?.skills.find(s => s.name === skillName);
            const nextWorkspaces = patch.bindCurrentWorkspace && workspace
                ? [...new Set([...(existing?.boundWorkspaces ?? []), workspace])]
                : undefined;
            const res = await api.saveSkillPolicy({
                skillName,
                ...(patch.exposure ? { exposure: patch.exposure } : {}),
                ...(nextWorkspaces ? { boundWorkspaces: nextWorkspaces, exposure: 'workspace-matched' } : {}),
            });
            if (!res.ok)
                throw new Error(res.error.message);
            setNotice(`已更新「${skillName}」。`);
            await loadView();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '更新失败');
        }
        finally {
            setBusy(false);
        }
    };
    const handleCheckUpstream = async (skillName) => {
        if (!api.checkSkillUpstream)
            return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await api.checkSkillUpstream(skillName);
            if (!res.ok)
                throw new Error(res.error.message);
            const statusText = UPSTREAM_STATUS_LABELS[res.value.status] ?? '已检查';
            setNotice(`已检查「${skillName}」更新：${statusText}`);
            await loadView();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '检查更新失败');
        }
        finally {
            setBusy(false);
        }
    };
    const openUpstreamDiff = async (skillName) => {
        if (!api.previewSkillUpstreamDiff)
            return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await api.previewSkillUpstreamDiff(skillName);
            if (!res.ok)
                throw new Error(res.error.message);
            setConfirmDiverged(false);
            setDiffPreview(res.value);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '读取更新差异失败');
        }
        finally {
            setBusy(false);
        }
    };
    const handleSyncUpstream = async (skillName, forceOverwrite = false) => {
        if (!api.syncSkillUpstream)
            return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await api.syncSkillUpstream({ skillName, forceOverwrite });
            if (!res.ok)
                throw new Error(res.error.message);
            setDiffPreview(null);
            setConfirmDiverged(false);
            setNotice(`已更新「${skillName}」。`);
            await loadView();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '更新失败');
        }
        finally {
            setBusy(false);
        }
    };
    const openQuarantineModal = (skill) => {
        const init = {};
        for (const loc of skill.locations ?? [])
            init[loc.dir] = true;
        setError('');
        setQuarantineDirs(init);
        setAllowGitMove(false);
        setQuarantineTarget(skill);
    };
    const submitQuarantine = async () => {
        if (!api.quarantineSkill || !quarantineTarget)
            return;
        const selectedDirs = Object.entries(quarantineDirs).filter(([, checked]) => checked).map(([dir]) => dir);
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await api.quarantineSkill({
                skillName: quarantineTarget.name,
                ...(selectedDirs.length ? { selectedDirs } : {}),
                allowGitTrackedMove: allowGitMove,
                ...(workspace ? { workspace } : {}),
            });
            if (!res.ok)
                throw new Error(res.error.message);
            setQuarantineTarget(null);
            setEditingSkill(undefined);
            if (res.value.runtimeDisabledOnly) {
                setNotice(`「${quarantineTarget.name}」受 Git 跟踪，仅在当前设备停用，未修改仓库文件。`);
            }
            else {
                setNotice(`已移出「${quarantineTarget.name}」，可随时还原。`);
            }
            await loadView();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '移出失败');
        }
        finally {
            setBusy(false);
        }
    };
    const handleRestoreQuarantined = async (quarantineId, overwriteConflict = false) => {
        if (!api.restoreQuarantinedSkill)
            return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await api.restoreQuarantinedSkill({ quarantineId, overwriteConflict });
            if (!res.ok)
                throw new Error(res.error.message);
            setNotice(`已还原 ${res.value.restoredDirs.length} 个目录。`);
            await loadView();
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (!overwriteConflict && msg.includes('SKILL_RESTORE_CONFLICT')) {
                setError(`还原目标目录已存在同名技能（${msg}），如需覆盖请点击对应项旁的「覆盖还原」。`);
            }
            else {
                setError(msg);
            }
        }
        finally {
            setBusy(false);
        }
    };
    const openDuplicateCompare = async (skillsPair) => {
        if (!api.compareDuplicateSkills || skillsPair.length < 2)
            return;
        setBusy(true);
        setError('');
        try {
            const res = await api.compareDuplicateSkills({
                leftSkill: skillsPair[0],
                rightSkill: skillsPair[1],
                ...(workspace ? { workspace } : {}),
            });
            if (!res.ok)
                throw new Error(res.error.message);
            setDupCompare(res.value);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '对比重复技能失败');
        }
        finally {
            setBusy(false);
        }
    };
    const keepOneQuarantineRest = async (keepName, others) => {
        setBusy(true);
        setError('');
        setNotice('');
        try {
            for (const target of others) {
                if (target === keepName)
                    continue;
                const entry = view?.skills.find(s => s.name === target);
                if (entry?.provenance !== 'bundled' && api.quarantineSkill) {
                    const qRes = await api.quarantineSkill({ skillName: target, ...(workspace ? { workspace } : {}) });
                    if (!qRes.ok)
                        throw new Error(qRes.error.message);
                }
                else if (api.saveSkillPolicy) {
                    const pRes = await api.saveSkillPolicy({ skillName: target, exposure: 'user-only' });
                    if (!pRes.ok)
                        throw new Error(pRes.error.message);
                }
            }
            setDupCompare(null);
            setNotice(`已仅保留「${keepName}」。`);
            await loadView();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '处理重复技能失败');
        }
        finally {
            setBusy(false);
        }
    };
    const handleExtractRubric = async (mode) => {
        if (!api.extractSkillRubric || !rubricSkill)
            return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await api.extractSkillRubric({
                skillName: rubricSkill,
                mode,
                ...(divertSessionId ? { sessionId: divertSessionId } : {}),
            });
            if (!res.ok)
                throw new Error(res.error.message);
            setRubricText(res.value.items.join('\n'));
            setNotice(`已${res.value.source === 'llm' ? '提炼' : '提取'} ${res.value.items.length} 条检查项（未改动原文件）。`);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '提取检查项失败');
        }
        finally {
            setBusy(false);
        }
    };
    const enableSuggestedBinding = async (draft) => {
        if (!api.saveSkillBinding)
            return;
        setBusy(true);
        setError('');
        try {
            const res = await api.saveSkillBinding(draft);
            if (!res.ok)
                throw new Error(res.error.message);
            setNotice(`已启用规则「${res.value.name}」。`);
            await loadView();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '启用规则失败');
        }
        finally {
            setBusy(false);
        }
    };
    const startEditBinding = (binding) => {
        setBindingFormError('');
        if (binding) {
            setEditingBinding(binding);
            setBindingIdDraft(binding.id);
            setBindingNameDraft(binding.name);
            setBindingEnforcement(binding.enforcement);
            setBindingToolKind(binding.trigger.toolKind);
            setBindingPathGlobs((binding.trigger.pathGlobs ?? []).join(', '));
            setBindingToolPatterns((binding.trigger.toolPatterns ?? []).join(', '));
            setBindingCategories([...(binding.trigger.taskCategories ?? [])]);
            setBindingRequiredSkills(binding.requiredSkills.join(', '));
            setBindingSatisfiedCmd(binding.satisfiedByCommandSubstring ?? '');
            setBindingInjectSummary(binding.injectSummary ?? '');
        }
        else {
            const next = {
                id: `custom-${Date.now().toString(36)}`,
                name: '',
                enabled: true,
                enforcement: 'pre-deny',
                trigger: { toolKind: 'file-write', pathGlobs: ['*.tsx'] },
                requiredSkills: [],
                builtin: false,
            };
            setEditingBinding(next);
            setBindingIdDraft(next.id);
            setBindingNameDraft('');
            setBindingEnforcement('pre-deny');
            setBindingToolKind('file-write');
            setBindingPathGlobs('*.tsx');
            setBindingToolPatterns('');
            setBindingCategories([]);
            setBindingRequiredSkills('');
            setBindingSatisfiedCmd('');
            setBindingInjectSummary('');
        }
    };
    const toggleBindingEnabled = async (binding) => {
        if (!api.saveSkillBinding)
            return;
        setBusy(true);
        setError('');
        try {
            const res = await api.saveSkillBinding({ ...binding, enabled: !binding.enabled });
            if (!res.ok)
                throw new Error(res.error.message);
            setNotice(`规则「${binding.name}」已${binding.enabled ? '停用' : '启用'}。`);
            await loadView();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '切换规则失败');
        }
        finally {
            setBusy(false);
        }
    };
    const submitBinding = async (e) => {
        e.preventDefault();
        if (!api.saveSkillBinding || !editingBinding)
            return;
        if (!bindingNameDraft.trim()) {
            setBindingFormError('请输入规则名称');
            bindingNameRef.current?.focus();
            return;
        }
        const reqSkills = bindingRequiredSkills.split(/[,\n]/u).map(s => s.trim()).filter(Boolean);
        if (bindingEnforcement === 'pre-deny' && !reqSkills.length) {
            setBindingFormError('执行前拦截需至少填写 1 个必读技能');
            return;
        }
        if (bindingEnforcement === 'post-inject' && !bindingInjectSummary.trim()) {
            setBindingFormError('完成后核查需填写核查要求');
            return;
        }
        const globs = bindingPathGlobs.split(/[,\n]/u).map(s => s.trim()).filter(Boolean);
        const patterns = bindingToolPatterns.split(/[,\n]/u).map(s => s.trim()).filter(Boolean);
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await api.saveSkillBinding({
                id: bindingIdDraft.trim() || editingBinding.id,
                name: bindingNameDraft.trim(),
                enabled: editingBinding.enabled,
                enforcement: bindingEnforcement,
                trigger: {
                    toolKind: bindingToolKind,
                    ...(globs.length ? { pathGlobs: globs } : {}),
                    ...(patterns.length ? { toolPatterns: patterns } : {}),
                    ...(bindingCategories.length ? { taskCategories: bindingCategories } : {}),
                },
                requiredSkills: reqSkills,
                ...(bindingSatisfiedCmd.trim() ? { satisfiedByCommandSubstring: bindingSatisfiedCmd.trim() } : {}),
                ...(bindingInjectSummary.trim() ? { injectSummary: bindingInjectSummary.trim() } : {}),
                ...(editingBinding.builtin !== undefined ? { builtin: editingBinding.builtin } : {}),
            });
            if (!res.ok)
                throw new Error(res.error.message);
            setEditingBinding(null);
            setNotice(`已保存规则「${res.value.name}」。`);
            await loadView();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '保存规则失败');
        }
        finally {
            setBusy(false);
        }
    };
    const removeBinding = async (id) => {
        if (!api.deleteSkillBinding)
            return;
        setBusy(true);
        setError('');
        try {
            const res = await api.deleteSkillBinding({ id });
            if (!res.ok)
                throw new Error(res.error.message);
            setNotice('已删除规则。');
            await loadView();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '删除规则失败');
        }
        finally {
            setBusy(false);
        }
    };
    const submitRubrics = async (e) => {
        e.preventDefault();
        if (!api.saveSkillPolicy || !rubricSkill)
            return;
        const items = rubricText.split(/\r?\n/u).map(s => s.trim()).filter(Boolean).slice(0, 10);
        const paths = rubricPaths.split(/[,\n]/u).map(s => s.trim()).filter(Boolean);
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await api.saveSkillPolicy({
                skillName: rubricSkill,
                functionalKind: 'capability',
                rubricItems: items,
                scopePaths: paths,
            });
            if (!res.ok)
                throw new Error(res.error.message);
            setNotice(`已保存「${rubricSkill}」的 ${items.length} 条检查项。`);
            await loadView();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '保存检查项失败');
        }
        finally {
            setBusy(false);
        }
    };
    const submitDivert = async (e) => {
        e.preventDefault();
        if (!api.divertSkillException)
            return;
        if (!divertSessionId) {
            setDivertError('请选择会话');
            return;
        }
        if (!divertText.trim()) {
            setDivertError('请填写内容');
            divertTextRef.current?.focus();
            return;
        }
        setDivertError('');
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const scopePaths = divertPaths.split(/[,\n]/u).map(s => s.trim()).filter(Boolean);
            const res = await api.divertSkillException({
                sessionId: divertSessionId,
                skillName: rubricSkill || 'ui-ux-pro-max',
                kind: divertKind,
                ...(divertTitle.trim() ? { title: divertTitle.trim() } : {}),
                text: divertText.trim(),
                ...(scopePaths.length ? { scopePaths } : {}),
                scope: divertScope,
            });
            if (!res.ok)
                throw new Error(res.error.message);
            setDivertTitle('');
            setDivertText('');
            setNotice('已保存到记忆库。');
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : '保存失败';
            setDivertError(msg.includes('MEMORY_SECRET_REJECTED') ? '检测到疑似密钥或凭据，已拒绝保存。'
                : msg.includes('MEMORY_SCOPE_UNAVAILABLE') ? '该会话未绑定项目目录，请改选「仅当前会话」或其他工作区会话。'
                    : msg);
        }
        finally {
            setBusy(false);
        }
    };
    const terms = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
    const filteredSkills = (view?.skills ?? []).filter(skill => {
        if (provenanceFilter && skill.provenance !== provenanceFilter)
            return false;
        if (kindFilter && skill.functionalKind !== kindFilter)
            return false;
        if (exposureFilter && skill.exposure !== exposureFilter)
            return false;
        if (issueFilter === 'visible' && !skill.effectiveModelVisible)
            return false;
        if (issueFilter === 'duplicate' && !skill.similarSkills.length)
            return false;
        if (issueFilter === 'bloat' && !skill.overCapabilityBudget)
            return false;
        if (issueFilter === 'zombie' && !skill.reviewDue)
            return false;
        if (terms.length) {
            const hay = `${skill.name} ${skill.description} ${skill.sources.join(' ')}`.toLowerCase();
            if (!terms.every(t => hay.includes(t)))
                return false;
        }
        return true;
    });
    const capabilitySkills = (view?.skills ?? []).filter(s => s.functionalKind === 'capability');
    const filterCount = [workspace, provenanceFilter, kindFilter, exposureFilter, issueFilter].filter(Boolean).length;
    const hasActiveFilters = filterCount > 0 || terms.length > 0;
    const clearFilters = () => {
        setWorkspace('');
        setQuery('');
        setProvenanceFilter('');
        setKindFilter('');
        setExposureFilter('');
        setIssueFilter('');
    };
    const nonDupRecommendations = (view?.recommendations ?? []).filter(r => r.kind !== 'duplicate');
    const auditTotalCount = (view?.duplicateGroups.length ?? 0) + nonDupRecommendations.length + (view?.suggestedBindings?.length ?? 0);
    return (_jsxs("section", { className: "sg-root", "aria-labelledby": `${uid}-title`, children: [_jsx("style", { children: governanceCss }), _jsx("h3", { id: `${uid}-title`, className: "sg-visually-hidden", children: "\u6280\u80FD" }), _jsxs("div", { className: "sg-toolbar", children: [_jsx("div", { role: "tablist", "aria-label": "\u6280\u80FD\u89C6\u56FE", className: "sg-tablist", onKeyDown: handleTabKeyDown, children: TAB_ITEMS.map(item => {
                            const selected = tab === item.id;
                            return (_jsxs("button", { ref: el => { tabRefs.current[item.id] = el; }, type: "button", role: "tab", id: `${uid}-tab-${item.id}`, "aria-selected": selected, tabIndex: selected ? 0 : -1, onClick: () => selectTab(item.id), children: [item.label, item.id === 'audit' && auditTotalCount > 0 && _jsx("span", { className: "sg-tab-badge", children: auditTotalCount })] }, item.id));
                        }) }), _jsxs("div", { className: "sg-toolbar-right", children: [_jsx("search", { className: "sg-filter-search", hidden: tab !== 'ledger', children: _jsxs("div", { className: "sg-search-box", children: [_jsx(SearchGlyph, {}), _jsx("label", { htmlFor: `${uid}-q`, className: "sg-visually-hidden", children: "\u641C\u7D22\u6280\u80FD" }), _jsx("input", { id: `${uid}-q`, className: "sg-search-input", type: "search", name: "q", value: query, autoCorrect: "off", autoCapitalize: "none", spellCheck: false, placeholder: "\u641C\u7D22\u6280\u80FD\u2026", onChange: e => setQuery(e.target.value) })] }) }), _jsxs("details", { className: "sg-filter-pop", ref: filterRef, children: [_jsxs("summary", { children: [_jsx(FilterGlyph, {}), "\u7B5B\u9009", filterCount > 0 && _jsx("span", { className: "sg-tab-badge", children: filterCount })] }), _jsxs("div", { className: "sg-filter-panel", children: [_jsxs("select", { id: `${uid}-ws`, "aria-label": "\u5DE5\u4F5C\u533A", title: workspace || '全部工作区', value: workspace, onChange: e => setWorkspace(e.target.value), children: [_jsx("option", { value: "", children: "\u5168\u90E8\u5DE5\u4F5C\u533A" }), workspaces.map(ws => (_jsx("option", { value: ws, title: ws, children: formatWorkspaceLabel(ws) }, ws)))] }), _jsx("label", { htmlFor: `${uid}-prov`, className: "sg-visually-hidden", children: "\u6765\u6E90" }), _jsxs("select", { id: `${uid}-prov`, "aria-label": "\u6765\u6E90", value: provenanceFilter, onChange: e => setProvenanceFilter(e.target.value), children: [_jsx("option", { value: "", children: "\u5168\u90E8\u6765\u6E90" }), Object.entries(skillProvenanceLabels).map(([k, v]) => _jsx("option", { value: k, children: v }, k))] }), _jsx("label", { htmlFor: `${uid}-kind`, className: "sg-visually-hidden", children: "\u7C7B\u578B" }), _jsxs("select", { id: `${uid}-kind`, "aria-label": "\u7C7B\u578B", value: kindFilter, onChange: e => setKindFilter(e.target.value), children: [_jsx("option", { value: "", children: "\u5168\u90E8\u7C7B\u578B" }), Object.entries(skillKindLabels).map(([k, v]) => _jsx("option", { value: k, children: v }, k))] }), _jsx("label", { htmlFor: `${uid}-exp`, className: "sg-visually-hidden", children: "\u52A0\u8F7D\u65B9\u5F0F" }), _jsxs("select", { id: `${uid}-exp`, "aria-label": "\u52A0\u8F7D\u65B9\u5F0F", value: exposureFilter, onChange: e => setExposureFilter(e.target.value), children: [_jsx("option", { value: "", children: "\u5168\u90E8\u52A0\u8F7D\u65B9\u5F0F" }), Object.entries(skillExposureLabels).map(([k, v]) => _jsx("option", { value: k, children: v }, k))] }), _jsx("label", { htmlFor: `${uid}-issue`, className: "sg-visually-hidden", children: "\u72B6\u6001" }), _jsxs("select", { id: `${uid}-issue`, "aria-label": "\u72B6\u6001", value: issueFilter, onChange: e => setIssueFilter(e.target.value), children: [_jsx("option", { value: "", children: "\u5168\u90E8\u72B6\u6001" }), _jsx("option", { value: "visible", children: "\u5F53\u524D\u751F\u6548" }), _jsx("option", { value: "duplicate", children: "\u7591\u4F3C\u91CD\u590D" }), _jsxs("option", { value: "bloat", children: ["\u8D85\u8FC7 ", CAPABILITY_SKILL_MAX_LINES, " \u884C"] }), _jsx("option", { value: "zombie", children: "\u957F\u671F\u672A\u4F7F\u7528" })] }), hasActiveFilters && (_jsx("button", { type: "button", onClick: clearFilters, children: "\u91CD\u7F6E\u7B5B\u9009" })), _jsxs("form", { className: "sg-budget-inline", onSubmit: e => void submitBudget(e), noValidate: true, children: [_jsx("label", { htmlFor: `${uid}-budget`, children: "\u9ED8\u8BA4\u52A0\u8F7D\u4E0A\u9650" }), _jsxs("span", { children: [view?.budget.modelVisibleCount ?? 0, " /"] }), _jsx("input", { ref: budgetInputRef, id: `${uid}-budget`, name: "maxModelExposed", type: "number", min: SKILL_NATIVE_BUDGET_MIN, max: SKILL_NATIVE_BUDGET_MAX, value: budgetDraft, "aria-invalid": budgetError ? 'true' : undefined, "aria-describedby": budgetError ? `${uid}-budget-err` : undefined, onChange: e => {
                                                            setBudgetDraft(e.target.value);
                                                            setBudgetError('');
                                                        }, onBlur: () => {
                                                            const n = Number(budgetDraft);
                                                            if (!Number.isInteger(n) || n < SKILL_NATIVE_BUDGET_MIN || n > SKILL_NATIVE_BUDGET_MAX) {
                                                                setBudgetError(`请输入 ${SKILL_NATIVE_BUDGET_MIN}-${SKILL_NATIVE_BUDGET_MAX} 之间的整数`);
                                                            }
                                                        } }), _jsx("button", { type: "submit", className: "sg-budget-btn", disabled: busy || loading || !api.setSkillBudget, children: "\u4FDD\u5B58" })] }), budgetError && _jsx("p", { id: `${uid}-budget-err`, className: "sg-err", role: "alert", children: budgetError })] })] }), _jsx("button", { type: "button", className: "sg-icon-btn", "aria-label": "\u5237\u65B0", title: "\u5237\u65B0", "aria-busy": loading, onClick: () => void loadView(), disabled: loading || busy, children: _jsx(RefreshGlyph, {}) })] })] }), error && _jsx("p", { className: "sg-err-banner", role: "alert", children: error }), _jsx("p", { className: notice ? 'sg-notice' : 'sg-visually-hidden', role: "status", "aria-live": "polite", children: notice }), _jsx("div", { role: "tabpanel", "aria-labelledby": `${uid}-tab-ledger`, hidden: tab !== 'ledger', children: _jsxs("div", { className: "sg-panel-inner", children: [view && (hasActiveFilters || view.budget.overBudget) && (_jsxs("p", { className: "sg-ledger-hint", children: ["\u663E\u793A ", filteredSkills.length, " / ", view.skills.length, " \u4E2A \u00B7 \u9ED8\u8BA4\u52A0\u8F7D ", view.budget.modelVisibleCount, "/", view.budget.maxModelExposed] })), _jsx("div", { tabIndex: 0, role: "region", "aria-labelledby": `${uid}-table-cap`, className: "sg-table-wrap", children: _jsxs("table", { className: "sg-table", children: [_jsxs("caption", { id: uid + '-table-cap', className: "sg-visually-hidden", children: ["\u5171 ", filteredSkills.length, " \u4E2A\u6280\u80FD"] }), _jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { scope: "col", children: "\u6280\u80FD" }), _jsx("th", { scope: "col", children: "\u751F\u6548\u65B9\u5F0F" }), _jsx("th", { scope: "col", children: "\u64CD\u4F5C" })] }) }), _jsxs("tbody", { children: [filteredSkills.map(skill => (_jsxs("tr", { children: [_jsxs("th", { scope: "row", children: [_jsxs("div", { className: "sg-skill-heading", children: [_jsx("span", { className: "sg-skill-name", children: skill.name }), skill.similarSkills.length > 0 && _jsx("span", { className: "sg-tag", "data-tone": "warning", children: "\u7591\u4F3C\u91CD\u590D" }), skill.overCapabilityBudget && _jsx("span", { className: "sg-tag", "data-tone": "warning", children: "\u8D85\u957F" })] }), _jsx("p", { className: "sg-skill-desc", title: skill.description, children: skill.description || skillProvenanceLabels[skill.provenance] })] }), _jsxs("td", { "data-label": "\u751F\u6548\u65B9\u5F0F", children: [_jsxs("div", { className: "sg-status-line", children: [_jsx("span", { className: "sg-dot", "data-visible": skill.effectiveModelVisible, "aria-hidden": "true" }), _jsx("span", { children: skillExposureLabels[skill.exposure] })] }), skill.exposure !== 'user-only' && skill.exposure !== 'disabled' &&
                                                                !skill.effectiveModelVisible && view?.budget.overBudget && (_jsx("small", { className: "sg-muted", children: "\uFF08\u8D85\u51FA\u4E0A\u9650\uFF09" }))] }), _jsx("td", { "data-label": "\u64CD\u4F5C", children: _jsx("button", { type: "button", className: "sg-ghost-btn", onClick: () => openSkillEditor(skill), children: "\u8BBE\u7F6E" }) })] }, skill.name))), !filteredSkills.length && (_jsx("tr", { children: _jsx("td", { colSpan: 3, className: "sg-muted", children: "\u6682\u65E0\u5339\u914D\u7684\u6280\u80FD\u3002" }) }))] })] }) }), view && view.quarantined?.length > 0 && (_jsxs("details", { className: "sg-quarantine-box", children: [_jsxs("summary", { children: ["\u5DF2\u79FB\u51FA\uFF08", view.quarantined.length, "\uFF09"] }), _jsx("ul", { className: "sg-card-list", style: { paddingBottom: 12 }, children: view.quarantined.map(item => (_jsx("li", { className: "sg-card", children: _jsxs("div", { className: "sg-card-head", children: [_jsxs("div", { children: [_jsx("strong", { children: item.skillName }), _jsx("p", { className: "sg-muted", children: item.items.map(i => i.originalDir).join(' · ') })] }), _jsxs("div", { className: "sg-inline-actions", children: [_jsx("button", { type: "button", disabled: busy, onClick: () => void handleRestoreQuarantined(item.id, false), children: "\u8FD8\u539F" }), _jsx("button", { type: "button", disabled: busy, onClick: () => void handleRestoreQuarantined(item.id, true), children: "\u8986\u76D6\u8FD8\u539F" })] })] }) }, item.id))) })] }))] }) }), _jsx("div", { role: "tabpanel", "aria-labelledby": `${uid}-tab-gates`, hidden: tab !== 'gates', children: _jsxs("div", { className: "sg-panel-inner", children: [_jsxs("div", { className: "sg-card-head", children: [_jsxs("span", { className: "sg-muted", children: ["\u5171 ", view?.bindings.length ?? 0, " \u6761\u89C4\u5219"] }), _jsx("button", { type: "button", className: "st-primary", onClick: () => startEditBinding(null), children: "\u65B0\u589E\u89C4\u5219" })] }), editingBinding && (_jsxs("form", { className: "sg-form", onSubmit: e => void submitBinding(e), "aria-labelledby": `${uid}-bind-title`, noValidate: true, children: [_jsxs("div", { className: "sg-card-head", children: [_jsx("h4", { id: `${uid}-bind-title`, children: editingBinding.builtin ? '编辑内置规则' : '触发规则' }), _jsx("button", { type: "button", onClick: () => setEditingBinding(null), children: "\u53D6\u6D88" })] }), bindingFormError && _jsx("p", { className: "sg-err", role: "alert", children: bindingFormError }), _jsxs("div", { className: "sg-search-grid", children: [_jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-b-name`, children: "\u89C4\u5219\u540D\u79F0" }), _jsx("input", { ref: bindingNameRef, id: `${uid}-b-name`, required: true, value: bindingNameDraft, "aria-invalid": bindingFormError && !bindingNameDraft.trim() ? 'true' : undefined, onChange: e => {
                                                        setBindingNameDraft(e.target.value);
                                                        setBindingFormError('');
                                                    } })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-b-enf`, children: "\u6267\u884C\u65B9\u5F0F" }), _jsxs("select", { id: `${uid}-b-enf`, value: bindingEnforcement, onChange: e => setBindingEnforcement(e.target.value), children: [_jsx("option", { value: "pre-deny", children: "\u6267\u884C\u524D\u62E6\u622A" }), _jsx("option", { value: "post-inject", children: "\u5B8C\u6210\u540E\u6838\u67E5" })] })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-b-tk`, children: "\u89E6\u53D1\u52A8\u4F5C" }), _jsx("select", { id: `${uid}-b-tk`, value: bindingToolKind, onChange: e => setBindingToolKind(e.target.value), children: Object.entries(skillToolKindLabels).map(([k, v]) => _jsx("option", { value: k, children: v }, k)) })] })] }), _jsxs("div", { className: "sg-search-grid", children: [_jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-b-globs`, children: "\u5339\u914D\u8DEF\u5F84" }), _jsx("input", { id: `${uid}-b-globs`, placeholder: "\u5982 *.tsx, src/*.css", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, value: bindingPathGlobs, onChange: e => setBindingPathGlobs(e.target.value) })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-b-pats`, children: "\u5339\u914D\u5DE5\u5177" }), _jsx("input", { id: `${uid}-b-pats`, placeholder: "\u5982 sessivra_term_*, figma*", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, value: bindingToolPatterns, onChange: e => setBindingToolPatterns(e.target.value) })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-b-skills`, children: "\u5FC5\u8BFB\u6280\u80FD" }), _jsx("input", { id: `${uid}-b-skills`, placeholder: "\u6280\u80FD\u540D\uFF0C\u9017\u53F7\u5206\u9694", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, value: bindingRequiredSkills, onChange: e => {
                                                        setBindingRequiredSkills(e.target.value);
                                                        setBindingFormError('');
                                                    } })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-b-cmd`, children: "\u653E\u884C\u547D\u4EE4" }), _jsx("input", { id: `${uid}-b-cmd`, placeholder: "\u53EF\u9009\uFF0C\u5982 modern-web-guidance", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, value: bindingSatisfiedCmd, onChange: e => setBindingSatisfiedCmd(e.target.value) })] })] }), _jsxs("fieldset", { children: [_jsx("legend", { children: "\u9002\u7528\u4EFB\u52A1\u7C7B\u578B" }), _jsx("div", { className: "sg-tags", children: TASK_CATEGORIES.map(cat => (_jsxs("label", { className: "sg-chip", children: [_jsx("input", { type: "checkbox", checked: bindingCategories.includes(cat.id), onChange: e => {
                                                            setBindingCategories(prev => e.target.checked ? [...prev, cat.id] : prev.filter(x => x !== cat.id));
                                                        } }), cat.label] }, cat.id))) })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-b-sum`, children: "\u6838\u67E5\u8981\u6C42" }), _jsx("textarea", { id: `${uid}-b-sum`, rows: 3, placeholder: "\u5B8C\u6210\u540E\u81EA\u52A8\u9644\u52A0\u7684\u68C0\u67E5\u9879\u6216\u8981\u6C42", value: bindingInjectSummary, onChange: e => {
                                                setBindingInjectSummary(e.target.value);
                                                setBindingFormError('');
                                            } })] }), _jsx("div", { className: "sg-inline-actions", children: _jsx("button", { type: "submit", className: "st-primary", disabled: busy, children: "\u4FDD\u5B58" }) })] })), view && view.suggestedBindings?.length > 0 && (_jsxs("div", { className: "sg-form", children: [_jsxs("h4", { style: { margin: 0 }, children: ["\u63A8\u8350\u89C4\u5219\uFF08", view.suggestedBindings.length, "\uFF09"] }), _jsx("ul", { className: "sg-card-list", children: view.suggestedBindings.map(s => (_jsx("li", { className: "sg-card", children: _jsxs("div", { className: "sg-card-head", children: [_jsxs("div", { children: [_jsx("strong", { children: s.draft.name }), _jsx("p", { className: "sg-muted", children: s.reason })] }), _jsx("button", { type: "button", disabled: busy, onClick: () => void enableSuggestedBinding(s.draft), children: "\u542F\u7528" })] }) }, s.id))) })] })), _jsx("ul", { className: "sg-card-list", children: (view?.bindings ?? []).map(binding => (_jsx("li", { className: "sg-card", children: _jsxs("div", { className: "sg-card-head", children: [_jsxs("div", { className: "sg-rule-info", children: [_jsxs("div", { className: "sg-status-line", children: [_jsx("span", { className: "sg-dot", "data-visible": binding.enabled, "aria-hidden": "true" }), _jsx("strong", { children: binding.name })] }), _jsxs("p", { className: "sg-rule-desc", children: [binding.enforcement === 'pre-deny' ? '执行前拦截' : '完成后核查', " \u00B7 ", ' ', [...(binding.trigger.pathGlobs ?? []), ...(binding.trigger.toolPatterns ?? [])].join(', ') || skillToolKindLabels[binding.trigger.toolKind], binding.requiredSkills.length ? ` → ${binding.requiredSkills.join(', ')}` : ''] })] }), _jsxs("div", { className: "sg-inline-actions", children: [_jsx("button", { type: "button", disabled: busy, onClick: () => void toggleBindingEnabled(binding), children: binding.enabled ? '停用' : '启用' }), _jsx("button", { type: "button", onClick: () => startEditBinding(binding), children: "\u7F16\u8F91" }), !binding.builtin && (_jsx("button", { type: "button", disabled: busy, onClick: () => void removeBinding(binding.id), children: "\u5220\u9664" }))] })] }) }, binding.id))) })] }) }), _jsx("div", { role: "tabpanel", "aria-labelledby": `${uid}-tab-capability`, hidden: tab !== 'capability', children: _jsxs("div", { className: "sg-panel-inner", children: [_jsxs("form", { className: "sg-form", onSubmit: e => void submitRubrics(e), "aria-labelledby": `${uid}-rub-title`, children: [_jsx("h4", { id: `${uid}-rub-title`, children: "\u9A8C\u6536\u6807\u51C6" }), _jsxs("div", { className: "sg-search-grid", children: [_jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-rub-skill`, children: "\u6280\u80FD" }), _jsxs("select", { id: `${uid}-rub-skill`, value: rubricSkill, onChange: e => {
                                                        const nextName = e.target.value;
                                                        setRubricSkill(nextName);
                                                        const found = capabilitySkills.find(s => s.name === nextName);
                                                        setRubricText((found?.rubricItems ?? []).join('\n'));
                                                        setRubricPaths((found?.scopePaths ?? []).join(', '));
                                                    }, children: [capabilitySkills.map(s => (_jsxs("option", { value: s.name, children: [s.name, "\uFF08", s.lineCount, " \u884C\uFF09"] }, s.name))), !capabilitySkills.length && _jsx("option", { value: "ui-ux-pro-max", children: "ui-ux-pro-max" })] })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-rub-paths`, children: "\u9002\u7528\u8DEF\u5F84" }), _jsx("input", { id: `${uid}-rub-paths`, placeholder: "\u7559\u7A7A\u5219\u9002\u7528\u5168\u90E8\u4EE3\u7801\u6539\u52A8\uFF0C\u5982 src/*.tsx", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, value: rubricPaths, onChange: e => setRubricPaths(e.target.value) })] })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-rub-items`, children: "\u68C0\u67E5\u9879" }), _jsx("textarea", { id: `${uid}-rub-items`, rows: 4, placeholder: "\u6BCF\u884C\u4E00\u6761\uFF0C\u6700\u591A 10 \u6761", value: rubricText, onChange: e => setRubricText(e.target.value) })] }), _jsxs("div", { className: "sg-inline-actions", children: [_jsx("button", { type: "submit", className: "st-primary", disabled: busy || !rubricSkill, children: "\u4FDD\u5B58" }), api.extractSkillRubric && (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", disabled: busy || !rubricSkill, onClick: () => void handleExtractRubric('heuristic'), children: "\u4ECE\u6280\u80FD\u63D0\u53D6" }), _jsx("button", { type: "button", disabled: busy || !rubricSkill, onClick: () => void handleExtractRubric('llm'), children: "AI \u63D0\u70BC" })] }))] })] }), _jsxs("details", { className: "sg-disclosure", children: [_jsx("summary", { id: `${uid}-div-title`, children: "\u5C06\u7279\u5B9A\u8981\u6C42\u8F6C\u4E3A\u9879\u76EE\u8BB0\u5FC6" }), _jsxs("form", { className: "sg-form", onSubmit: e => void submitDivert(e), "aria-labelledby": `${uid}-div-title`, noValidate: true, children: [divertError && _jsx("p", { className: "sg-err", role: "alert", children: divertError }), _jsxs("div", { className: "sg-search-grid", children: [_jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-div-sess`, children: "\u5173\u8054\u4F1A\u8BDD" }), _jsxs("select", { id: `${uid}-div-sess`, value: divertSessionId, onChange: e => {
                                                                setDivertSessionId(e.target.value);
                                                                setDivertError('');
                                                            }, children: [_jsx("option", { value: "", children: "\u9009\u62E9\u4F1A\u8BDD" }), sessions.filter(s => !s.child).map(s => (_jsxs("option", { value: s.id, children: [s.label, " \u00B7 ", s.workspace || '无目录'] }, s.id)))] })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-div-scope`, children: "\u751F\u6548\u8303\u56F4" }), _jsxs("select", { id: `${uid}-div-scope`, value: divertScope, onChange: e => setDivertScope(e.target.value), children: [_jsx("option", { value: "project", children: "\u5F53\u524D\u9879\u76EE" }), _jsx("option", { value: "session", children: "\u4EC5\u5F53\u524D\u4F1A\u8BDD" })] })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-div-kind`, children: "\u8BB0\u5FC6\u5206\u7C7B" }), _jsxs("select", { id: `${uid}-div-kind`, value: divertKind, onChange: e => setDivertKind(e.target.value), children: [_jsx("option", { value: "gotcha", children: "\u6CE8\u610F\u4E8B\u9879" }), _jsx("option", { value: "decision", children: "\u51B3\u7B56" })] })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-div-paths`, children: "\u9002\u7528\u8DEF\u5F84" }), _jsx("input", { id: `${uid}-div-paths`, placeholder: "\u5982 src/*.tsx", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, value: divertPaths, onChange: e => setDivertPaths(e.target.value) })] })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-div-title-in`, children: "\u6807\u9898" }), _jsx("input", { id: `${uid}-div-title-in`, value: divertTitle, placeholder: "\u53EF\u9009", onChange: e => setDivertTitle(e.target.value) })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-div-text`, children: "\u5185\u5BB9" }), _jsx("textarea", { ref: divertTextRef, id: `${uid}-div-text`, rows: 3, required: true, placeholder: "\u586B\u5199\u9700\u5728\u5F53\u524D\u9879\u76EE\u6216\u4F1A\u8BDD\u4E2D\u9075\u5B88\u7684\u5177\u4F53\u8981\u6C42", value: divertText, "aria-invalid": divertError && !divertText.trim() ? 'true' : undefined, onChange: e => {
                                                        setDivertText(e.target.value);
                                                        setDivertError('');
                                                    } })] }), _jsx("div", { className: "sg-inline-actions", children: _jsx("button", { type: "submit", className: "st-primary", disabled: busy, children: "\u4FDD\u5B58\u5230\u8BB0\u5FC6\u5E93" }) })] })] })] }) }), _jsx("div", { role: "tabpanel", "aria-labelledby": `${uid}-tab-audit`, hidden: tab !== 'audit', children: _jsxs("div", { className: "sg-panel-inner", children: [view && (_jsxs("p", { className: "sg-muted", children: ["\u5171 ", auditTotalCount, " \u9879\u5EFA\u8BAE", view.auditSummary.scannedSessions > 0 ? ` · 已分析 ${view.auditSummary.scannedSessions} 个会话` : ''] })), view && view.suggestedBindings?.length > 0 && (_jsxs("div", { className: "sg-form", children: [_jsxs("h4", { style: { margin: 0 }, children: ["\u63A8\u8350\u89C4\u5219\uFF08", view.suggestedBindings.length, "\uFF09"] }), _jsx("ul", { className: "sg-card-list", children: view.suggestedBindings.map(s => (_jsx("li", { className: "sg-card", children: _jsxs("div", { className: "sg-card-head", children: [_jsxs("div", { children: [_jsx("strong", { children: s.draft.name }), _jsx("p", { className: "sg-muted", children: s.reason })] }), _jsx("button", { type: "button", disabled: busy, onClick: () => void enableSuggestedBinding(s.draft), children: "\u542F\u7528" })] }) }, s.id))) })] })), view && view.duplicateGroups.length > 0 && (_jsx("ul", { className: "sg-card-list", children: view.duplicateGroups.map(group => (_jsx("li", { className: "sg-card", children: _jsxs("div", { className: "sg-card-head", children: [_jsxs("div", { children: [_jsxs("strong", { children: ["\u91CD\u590D\u6280\u80FD\uFF1A", group.skills.join(' / ')] }), _jsx("p", { className: "sg-muted", children: group.reason })] }), _jsxs("div", { className: "sg-inline-actions", children: [api.compareDuplicateSkills && group.skills.length >= 2 && (_jsx("button", { type: "button", disabled: busy, onClick: () => void openDuplicateCompare(group.skills), children: "\u5BF9\u6BD4" })), _jsx("button", { type: "button", disabled: busy, onClick: () => void keepOneQuarantineRest(group.skills[0], group.skills), children: "\u4EC5\u4FDD\u7559\u9996\u4E2A" })] })] }) }, group.key))) })), _jsxs("ul", { className: "sg-card-list", children: [nonDupRecommendations.map(rec => (_jsx("li", { className: "sg-card", children: _jsxs("div", { className: "sg-card-head", children: [_jsxs("div", { children: [_jsx("strong", { children: rec.title }), _jsx("p", { className: "sg-muted", children: rec.detail })] }), rec.suggestedAction && (_jsx("button", { type: "button", disabled: busy, onClick: () => void quickUpdateExposure(rec.skillName, {
                                                    exposure: rec.suggestedAction.exposure,
                                                    bindCurrentWorkspace: rec.suggestedAction.bindCurrentWorkspace,
                                                }), children: rec.suggestedAction.label }))] }) }, rec.id))), view && auditTotalCount === 0 && (_jsx("li", { className: "sg-card", children: "\u6682\u65E0\u5F85\u5904\u7406\u5EFA\u8BAE\u3002" }))] })] }) }), _jsx(NativeDialog, { open: Boolean(editingSkill), titleId: `${uid}-edit-title`, title: `技能设置：${editingSkill?.name ?? ''}`, onClose: () => setEditingSkill(undefined), footer: editingSkill && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "sg-inline-actions sg-edit-actions", children: [editingSkill.workspaceLockedByDefault && api.saveSkillPolicy && (_jsx("button", { type: "button", disabled: busy, onClick: () => void makeGlobal(editingSkill.name), children: "\u8BBE\u4E3A\u5168\u5C40" })), editingSkill.upstream?.url && (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", disabled: busy || !api.checkSkillUpstream, onClick: () => void handleCheckUpstream(editingSkill.name), children: "\u68C0\u67E5\u66F4\u65B0" }), _jsx("button", { type: "button", disabled: busy || !api.previewSkillUpstreamDiff, onClick: () => void openUpstreamDiff(editingSkill.name), children: "\u67E5\u770B\u5DEE\u5F02" })] })), api.quarantineSkill && editingSkill.provenance !== 'bundled' && (editingSkill.locations?.length ?? 0) > 0 && (_jsx("button", { type: "button", disabled: busy, onClick: () => openQuarantineModal(editingSkill), children: "\u79FB\u51FA" }))] }), _jsxs("div", { className: "sg-inline-actions", children: [_jsx("button", { type: "button", onClick: () => setEditingSkill(undefined), children: "\u53D6\u6D88" }), _jsx("button", { type: "submit", form: editFormId, className: "st-primary", disabled: busy || !api.saveSkillPolicy, children: "\u4FDD\u5B58" })] })] })), children: editingSkill && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "sg-edit-summary sg-muted", children: [_jsxs("p", { children: [skillProvenanceLabels[editingSkill.provenance], " \u00B7 ", skillKindLabels[editingSkill.functionalKind], " \u00B7 ", editingSkill.sources.join(' · '), " \u00B7 ", editingSkill.lineCount, " \u884C"] }), _jsxs("p", { children: ["\u8C03\u7528 ", editingSkill.metrics.modelLoads + editingSkill.metrics.explicitInvocations, " \u00B7 \u62E6\u622A ", editingSkill.metrics.gateBlocks, " \u00B7 \u6838\u67E5 ", editingSkill.metrics.postInjections] })] }), error && _jsx("p", { className: "sg-err", role: "alert", children: error }), notice && _jsx("p", { className: "sg-muted", role: "status", children: notice }), _jsxs("form", { id: editFormId, className: "sg-edit-form", onSubmit: e => void submitSkillPolicy(e), "aria-labelledby": `${uid}-edit-title`, noValidate: true, children: [_jsxs("div", { className: "sg-search-grid", children: [_jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-ed-prov`, children: "\u6765\u6E90" }), _jsx("select", { id: `${uid}-ed-prov`, name: "provenance", defaultValue: editingSkill.provenance, children: Object.entries(skillProvenanceLabels).map(([k, v]) => _jsx("option", { value: k, children: v }, k)) })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-ed-kind`, children: "\u7C7B\u578B" }), _jsx("select", { id: `${uid}-ed-kind`, name: "functionalKind", defaultValue: editingSkill.functionalKind, children: Object.entries(skillKindLabels).map(([k, v]) => _jsx("option", { value: k, children: v }, k)) })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-ed-exp`, children: "\u52A0\u8F7D\u65B9\u5F0F" }), _jsx("select", { id: `${uid}-ed-exp`, name: "exposure", defaultValue: editingSkill.exposure, children: Object.entries(skillExposureLabels).map(([k, v]) => _jsx("option", { value: k, children: v }, k)) })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-ed-days`, children: "\u7EDF\u8BA1\u5468\u671F\uFF08\u5929\uFF09" }), _jsx("input", { id: `${uid}-ed-days`, name: "reviewWindowDays", type: "number", min: 1, max: 365, defaultValue: editingSkill.reviewWindowDays })] })] }), _jsxs("div", { className: "sg-search-grid", children: [_jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-ed-ws`, children: "\u9650\u5B9A\u5DE5\u4F5C\u533A" }), _jsx("input", { id: `${uid}-ed-ws`, name: "boundWorkspaces", placeholder: "\u7559\u7A7A\u5219\u4E0D\u9650\uFF0C\u591A\u4E2A\u8DEF\u5F84\u7528\u9017\u53F7\u5206\u9694", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, defaultValue: editingSkill.boundWorkspaces.join(', ') })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-ed-markers`, children: "\u5DE5\u4F5C\u533A\u5173\u952E\u5B57" }), _jsx("input", { id: `${uid}-ed-markers`, name: "workspaceMarkers", placeholder: "\u76EE\u5F55\u6216\u540D\u79F0\u5173\u952E\u5B57\uFF0C\u9017\u53F7\u5206\u9694", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, defaultValue: editingSkill.workspaceMarkers.join(', ') })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-ed-paths`, children: "\u9002\u7528\u8DEF\u5F84" }), _jsx("input", { id: `${uid}-ed-paths`, name: "scopePaths", placeholder: "\u5982 src/*.tsx, *.css", autoCorrect: "off", autoCapitalize: "none", spellCheck: false, defaultValue: editingSkill.scopePaths.join(', ') })] })] }), _jsxs("div", { className: "sg-field", children: [_jsx("label", { htmlFor: `${uid}-ed-up`, children: "\u4E0A\u6E38\u5730\u5740" }), _jsx("input", { ref: upstreamInputRef, id: `${uid}-ed-up`, type: "url", placeholder: "https://... SKILL.md \u94FE\u63A5", value: upstreamDraft, autoCorrect: "off", autoCapitalize: "none", spellCheck: false, "aria-invalid": upstreamError ? 'true' : undefined, "aria-describedby": upstreamError ? `${uid}-ed-up-err` : undefined, onChange: e => {
                                                setUpstreamDraft(e.target.value);
                                                setUpstreamError('');
                                            }, onBlur: () => {
                                                if (!isValidUpstreamCandidate(upstreamDraft)) {
                                                    setUpstreamError('请输入有效的 https:// 链接');
                                                }
                                            } }), upstreamError && _jsx("span", { id: `${uid}-ed-up-err`, className: "sg-err", children: upstreamError })] })] }, editingSkill.name)] })) }), _jsx(NativeDialog, { open: Boolean(quarantineTarget), titleId: `${uid}-q-title`, title: `移出技能：${quarantineTarget?.name ?? ''}`, onClose: () => setQuarantineTarget(null), footer: quarantineTarget ? (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", onClick: () => setQuarantineTarget(null), children: "\u53D6\u6D88" }), _jsx("button", { type: "button", className: "st-primary", disabled: busy, onClick: () => void submitQuarantine(), children: "\u79FB\u51FA" })] })) : undefined, children: quarantineTarget && (_jsxs(_Fragment, { children: [error && _jsx("p", { className: "sg-err", role: "alert", children: error }), _jsx("p", { className: "sg-muted", children: "\u79FB\u51FA\u540E\u5916\u90E8 CLI \u5C06\u4E0D\u518D\u626B\u63CF\u8BE5\u76EE\u5F55\uFF0C\u53EF\u968F\u65F6\u5728\u5217\u8868\u5E95\u90E8\u300C\u5DF2\u79FB\u51FA\u300D\u4E2D\u8FD8\u539F\u3002" }), _jsxs("fieldset", { style: { border: '0.5px solid var(--divider)', borderRadius: 10, padding: '10px 12px', margin: 0 }, children: [_jsx("legend", { style: { fontSize: 12, color: 'var(--secondary)', paddingInline: 6 }, children: "\u6280\u80FD\u76EE\u5F55" }), (quarantineTarget.locations ?? []).map(loc => (_jsxs("label", { className: "sg-chip", style: { display: 'flex', marginBottom: 6 }, children: [_jsx("input", { type: "checkbox", checked: quarantineDirs[loc.dir] !== false, onChange: e => setQuarantineDirs(prev => ({ ...prev, [loc.dir]: e.target.checked })) }), _jsx("span", { children: loc.dir }), loc.gitTracked && _jsx("strong", { children: "\uFF08Git \u8DDF\u8E2A\uFF09" })] }, loc.dir)))] }), quarantineTarget.locations?.some(l => l.isProjectLocal && l.gitTracked) && (_jsxs("div", { className: "sg-warn-box", children: [_jsx("p", { style: { margin: '0 0 6px' }, children: "\u8BE5\u9879\u76EE\u76EE\u5F55\u53D7 Git \u8DDF\u8E2A\uFF0C\u9ED8\u8BA4\u4EC5\u5728\u5F53\u524D\u8BBE\u5907\u505C\u7528\uFF0C\u4E0D\u4FEE\u6539\u4ED3\u5E93\u6587\u4EF6\u3002" }), _jsxs("label", { children: [_jsx("input", { type: "checkbox", checked: allowGitMove, onChange: e => setAllowGitMove(e.target.checked) }), ' ', "\u540C\u65F6\u79FB\u51FA\u672C\u5730\u6587\u4EF6\uFF08\u4F1A\u4EA7\u751F Git \u5220\u9664\u53D8\u66F4\uFF09"] })] }))] })) }), _jsx(NativeDialog, { open: Boolean(diffPreview), titleId: `${uid}-diff-title`, title: `查看更新：${diffPreview?.skillName ?? ''}`, onClose: () => { setDiffPreview(null); setConfirmDiverged(false); }, footer: diffPreview ? (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", onClick: () => { setDiffPreview(null); setConfirmDiverged(false); }, children: "\u53D6\u6D88" }), _jsx("button", { type: "button", className: "st-primary", disabled: busy || (diffPreview.status === 'diverged' && !confirmDiverged), onClick: () => void handleSyncUpstream(diffPreview.skillName, diffPreview.status === 'diverged'), children: "\u66F4\u65B0" })] })) : undefined, children: diffPreview && (_jsxs(_Fragment, { children: [error && _jsx("p", { className: "sg-err", role: "alert", children: error }), _jsxs("div", { className: "sg-tags", children: [_jsx("span", { className: "sg-tag", "data-tone": "neutral", children: diffPreview.mode === 'git-dir' ? 'Git 目录更新' : '单文件更新' }), _jsx("span", { className: "sg-tag", "data-tone": diffPreview.status === 'diverged' ? 'warning' : 'outline', children: UPSTREAM_STATUS_LABELS[diffPreview.status] })] }), diffPreview.companionWarning && (_jsx("div", { className: "sg-warn-box", children: diffPreview.companionWarning })), _jsx("pre", { className: "sg-diff", role: "region", "aria-label": "\u66F4\u65B0\u5185\u5BB9\u5BF9\u6BD4", tabIndex: 0, children: _jsx("code", { children: renderDiffLines(diffPreview.diffText) }) }), diffPreview.status === 'diverged' && (_jsx("div", { className: "sg-warn-box", children: _jsxs("label", { children: [_jsx("input", { type: "checkbox", checked: confirmDiverged, onChange: e => setConfirmDiverged(e.target.checked) }), ' ', "\u672C\u5730\u4E0E\u4E0A\u6E38\u5747\u6709\u4FEE\u6539\uFF0C\u786E\u8BA4\u8986\u76D6\u672C\u5730\u5185\u5BB9"] }) }))] })) }), _jsx(NativeDialog, { open: Boolean(dupCompare), titleId: `${uid}-dup-title`, title: `对比技能：${dupCompare?.left.name ?? ''} / ${dupCompare?.right.name ?? ''}`, onClose: () => setDupCompare(null), footer: dupCompare ? (_jsxs(_Fragment, { children: [_jsxs("button", { type: "button", disabled: busy, onClick: () => void keepOneQuarantineRest(dupCompare.right.name, [dupCompare.left.name, dupCompare.right.name]), children: ["\u4EC5\u4FDD\u7559\u300C", dupCompare.right.name, "\u300D"] }), _jsxs("button", { type: "button", className: "st-primary", disabled: busy, onClick: () => void keepOneQuarantineRest(dupCompare.left.name, [dupCompare.left.name, dupCompare.right.name]), children: ["\u4EC5\u4FDD\u7559\u300C", dupCompare.left.name, "\u300D"] })] })) : undefined, children: dupCompare && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "sg-split", children: [_jsxs("div", { className: "sg-card", children: [_jsx("strong", { children: dupCompare.left.name }), _jsxs("span", { className: "sg-muted", children: [dupCompare.left.lineCount, " \u884C \u00B7 \u8C03\u7528 ", dupCompare.left.metrics.modelLoads + dupCompare.left.metrics.explicitInvocations, " \u00B7 \u8FD4\u5DE5 ", dupCompare.left.metrics.reworkAfterLoad] })] }), _jsxs("div", { className: "sg-card", children: [_jsx("strong", { children: dupCompare.right.name }), _jsxs("span", { className: "sg-muted", children: [dupCompare.right.lineCount, " \u884C \u00B7 \u8C03\u7528 ", dupCompare.right.metrics.modelLoads + dupCompare.right.metrics.explicitInvocations, " \u00B7 \u8FD4\u5DE5 ", dupCompare.right.metrics.reworkAfterLoad] })] })] }), _jsx("pre", { className: "sg-diff", role: "region", "aria-label": "\u6280\u80FD\u5185\u5BB9\u5BF9\u6BD4", tabIndex: 0, children: _jsx("code", { children: renderDiffLines(dupCompare.diffText) }) })] })) })] }));
}
