import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  CAPABILITY_SKILL_MAX_LINES,
  SKILL_NATIVE_BUDGET_MAX,
  SKILL_NATIVE_BUDGET_MIN,
  skillExposureLabels,
  skillKindLabels,
  skillProvenanceLabels,
  skillToolKindLabels,
  type SkillActionBinding,
  type SkillCatalogEntryView,
  type SkillDuplicateComparisonView,
  type SkillExposureMode,
  type SkillFunctionalKind,
  type SkillGovernanceApi,
  type SkillGovernanceView,
  type SkillProvenance,
  type SkillTaskCategory,
  type SkillToolTriggerKind,
  type SkillUpstreamDiffView,
} from './skill-governance-contract.js';
import { dshTokensCss } from './task-panel-styles.js';

type GovernanceTab = 'ledger' | 'gates' | 'capability' | 'audit';

const TAB_ITEMS: readonly { id: GovernanceTab; label: string }[] = [
  { id: 'ledger', label: '全部技能' },
  { id: 'gates', label: '触发规则' },
  { id: 'capability', label: '验收标准' },
  { id: 'audit', label: '巡检建议' },
];

const TASK_CATEGORIES: readonly { id: SkillTaskCategory; label: string }[] = [
  { id: 'frontend', label: '前端界面' },
  { id: 'coding', label: '代码实现' },
  { id: 'review', label: '代码审查' },
  { id: 'research', label: '调研检索' },
  { id: 'general', label: '通用任务' },
];

const UPSTREAM_STATUS_LABELS: Record<SkillUpstreamDiffView['status'], string> = {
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
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 3 3" strokeLinecap="round" />
    </svg>
  );
}

function FilterGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M2 4h12M4.5 8h7M7 12h2" strokeLinecap="round" />
    </svg>
  );
}

function RefreshGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M13.5 6A5.75 5.75 0 1 0 13 11M13.5 2.5V6H10" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CloseGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M4 4 12 12M12 4 4 12" strokeLinecap="round" />
    </svg>
  );
}

function formatWorkspaceLabel(ws: string): string {
  const parts = ws.split(/[/\\]+/u).filter(Boolean);
  if (parts.length <= 2) return ws;
  return `${parts[parts.length - 1]} (…/${parts.slice(-2).join('/')})`;
}

function renderDiffLines(diffText: string) {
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
    return cls ? <span key={i} className={cls}>{line}{suffix}</span> : <React.Fragment key={i}>{line}{suffix}</React.Fragment>;
  });
}

type GovernancePanelApi = Pick<TaskPanelGovernanceApi, keyof SkillGovernanceApi>;
type TaskPanelGovernanceApi = Partial<SkillGovernanceApi>;

export interface GovernanceSessionOption {
  id: string;
  label: string;
  workspace?: string | null;
  child?: boolean;
  memoryEligible?: boolean;
}

function NativeDialog({
  open,
  titleId,
  title,
  onClose,
  footer,
  children,
}: {
  open: boolean;
  titleId: string;
  title: string;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open) {
      if (typeof el.showModal === 'function') {
        if (!el.open) el.showModal();
      } else {
        el.setAttribute('open', '');
      }
    } else if (typeof el.close === 'function') {
      if (el.open) el.close();
    } else {
      el.removeAttribute('open');
    }
  }, [open]);

  if (!open) return null;
  return (
    <dialog ref={ref} className="sg-dialog" aria-labelledby={titleId} onCancel={onClose}>
      <div className="sg-dialog-head">
        <h4 id={titleId}>{title}</h4>
        <form method="dialog">
          <button type="submit" value="cancel" className="sg-dialog-close" onClick={onClose}>
            <CloseGlyph />
            <span className="sg-visually-hidden">关闭</span>
          </button>
        </form>
      </div>
      <div className="sg-dialog-body">{children}</div>
      {footer && <div className="sg-dialog-foot">{footer}</div>}
    </dialog>
  );
}

function isValidUpstreamCandidate(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function SkillGovernancePanel({
  api,
  sessions,
  initialSession,
}: {
  api: GovernancePanelApi & TaskPanelGovernanceApi;
  sessions: readonly GovernanceSessionOption[];
  initialSession?: string;
}) {
  const uid = useId();
  const [tab, setTab] = useState<GovernanceTab>('ledger');
  const tabRefs = useRef<Record<GovernanceTab, HTMLButtonElement | null>>({
    ledger: null,
    gates: null,
    capability: null,
    audit: null,
  });

  const workspaces = [...new Set(sessions.map(s => s.workspace).filter((w): w is string => Boolean(w)))];
  const initialWs = sessions.find(s => s.id === initialSession)?.workspace ?? workspaces[0] ?? '';
  const [workspace, setWorkspace] = useState(initialWs);
  const [view, setView] = useState<SkillGovernanceView>();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filters in Ledger tab
  const [query, setQuery] = useState('');
  const [provenanceFilter, setProvenanceFilter] = useState<string>('');
  const [kindFilter, setKindFilter] = useState<string>('');
  const [exposureFilter, setExposureFilter] = useState<string>('');
  const [issueFilter, setIssueFilter] = useState<string>('');

  const filterRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const pop = filterRef.current;
    if (!pop) return;
    const doc = pop.ownerDocument;
    const dismissOutside = (event: PointerEvent) => {
      if (pop.open && !event.composedPath().includes(pop)) pop.open = false;
    };
    const dismissEscape = (event: KeyboardEvent) => {
      if (!pop.open || event.key !== 'Escape' || event.isComposing) return;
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
  const budgetInputRef = useRef<HTMLInputElement>(null);

  // Selected skill policy editor
  const editFormId = uid + '-edit-form';
  const [editingSkill, setEditingSkill] = useState<SkillCatalogEntryView>();
  const [upstreamDraft, setUpstreamDraft] = useState('');
  const [upstreamError, setUpstreamError] = useState('');
  const upstreamInputRef = useRef<HTMLInputElement>(null);

  // Action binding editor
  const [editingBinding, setEditingBinding] = useState<SkillActionBinding | null>(null);
  const [bindingIdDraft, setBindingIdDraft] = useState('');
  const [bindingNameDraft, setBindingNameDraft] = useState('');
  const [bindingEnforcement, setBindingEnforcement] = useState<'pre-deny' | 'post-inject'>('pre-deny');
  const [bindingToolKind, setBindingToolKind] = useState<SkillToolTriggerKind>('file-write');
  const [bindingPathGlobs, setBindingPathGlobs] = useState('');
  const [bindingToolPatterns, setBindingToolPatterns] = useState('');
  const [bindingCategories, setBindingCategories] = useState<SkillTaskCategory[]>([]);
  const [bindingRequiredSkills, setBindingRequiredSkills] = useState('');
  const [bindingSatisfiedCmd, setBindingSatisfiedCmd] = useState('');
  const [bindingInjectSummary, setBindingInjectSummary] = useState('');
  const [bindingFormError, setBindingFormError] = useState('');
  const bindingNameRef = useRef<HTMLInputElement>(null);

  // Capability rubric + exception diversion
  const [rubricSkill, setRubricSkill] = useState('');
  const rubricInitialized = useRef(false);
  const [rubricText, setRubricText] = useState('');
  const [rubricPaths, setRubricPaths] = useState('');
  const [divertSessionId, setDivertSessionId] = useState(
    initialSession || sessions.find(s => !s.child)?.id || '',
  );
  const [divertScope, setDivertScope] = useState<'session' | 'project'>('project');
  const [divertKind, setDivertKind] = useState<'gotcha' | 'decision'>('gotcha');
  const [divertTitle, setDivertTitle] = useState('');
  const [divertText, setDivertText] = useState('');
  const [divertPaths, setDivertPaths] = useState('src/*.tsx');
  const [divertError, setDivertError] = useState('');
  const divertTextRef = useRef<HTMLTextAreaElement>(null);

  // Q2/Q9/Q13 Quarantine dialog state
  const [quarantineTarget, setQuarantineTarget] = useState<SkillCatalogEntryView | null>(null);
  const [quarantineDirs, setQuarantineDirs] = useState<Record<string, boolean>>({});
  const [allowGitMove, setAllowGitMove] = useState(false);

  // Q5/Q14 Upstream diff dialog state
  const [diffPreview, setDiffPreview] = useState<SkillUpstreamDiffView | null>(null);
  const [confirmDiverged, setConfirmDiverged] = useState(false);

  // Q9 Duplicate comparison dialog state
  const [dupCompare, setDupCompare] = useState<SkillDuplicateComparisonView | null>(null);

  const loadView = useCallback(async (ws?: string) => {
    if (!api.skillGovernanceView) return;
    setLoading(true);
    setError('');
    try {
      const targetWs = ws !== undefined ? ws : workspace;
      const res = await api.skillGovernanceView(targetWs ? { workspace: targetWs } : {});
      if (!res.ok) throw new Error(res.error.message);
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
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载技能列表失败');
    } finally {
      setLoading(false);
    }
  }, [api, workspace]);

  useEffect(() => {
    void loadView(workspace);
  }, [loadView, workspace]);

  useEffect(() => {
    if (filterRef.current) filterRef.current.open = false;
  }, [tab]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = TAB_ITEMS.findIndex(item => item.id === tab);
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TAB_ITEMS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TAB_ITEMS.length) % TAB_ITEMS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TAB_ITEMS.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const nextTab = TAB_ITEMS[nextIdx]!.id;
      setTab(nextTab);
      const btn = tabRefs.current[nextTab];
      btn?.focus();
      btn?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  };

  const selectTab = (nextTab: GovernanceTab) => {
    setTab(nextTab);
    tabRefs.current[nextTab]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  };

  const submitBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!api.setSkillBudget) return;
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
      if (!res.ok) throw new Error(res.error.message);
      if (filterRef.current?.open) {
        filterRef.current.open = false;
        filterRef.current.querySelector('summary')?.focus();
      }
      setNotice(`默认加载上限已更新为 ${parsed}。`);
      await loadView();
    } catch (err) {
      setBudgetError(err instanceof Error ? err.message : '保存上限失败');
    } finally {
      setBusy(false);
    }
  };

  const openSkillEditor = (skill: SkillCatalogEntryView) => {
    setError('');
    setNotice('');
    setEditingSkill(skill);
    setUpstreamDraft(skill.upstream?.url ?? '');
    setUpstreamError('');
  };

  const makeGlobal = async (skillName: string) => {
    if (!api.saveSkillPolicy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.saveSkillPolicy({ skillName, boundWorkspaces: [] });
      if (!res.ok) throw new Error(res.error.message);
      setEditingSkill(undefined);
      setNotice(`已将「${skillName}」设为全局。`);
      await loadView();
    } catch (err) {
      setError(err instanceof Error ? err.message : '设为全局失败');
    } finally {
      setBusy(false);
    }
  };

  const submitSkillPolicy = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!api.saveSkillPolicy || !editingSkill) return;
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
        provenance: f.get('provenance') as SkillProvenance,
        functionalKind: f.get('functionalKind') as SkillFunctionalKind,
        exposure: f.get('exposure') as SkillExposureMode,
        workspaceMarkers: markers,
        boundWorkspaces: workspacesList,
        scopePaths: scopePathsList,
        upstreamUrl: upstreamDraft.trim() || null,
        reviewWindowDays: Number.isInteger(reviewDays) && reviewDays >= 1 ? reviewDays : editingSkill.reviewWindowDays,
      });
      if (!res.ok) throw new Error(res.error.message);
      setEditingSkill(undefined);
      setNotice(`已保存「${editingSkill.name}」的设置。`);
      await loadView();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存设置失败');
    } finally {
      setBusy(false);
    }
  };

  const quickUpdateExposure = async (
    skillName: string,
    patch: { exposure?: SkillExposureMode; bindCurrentWorkspace?: boolean },
  ) => {
    if (!api.saveSkillPolicy) return;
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
        ...(nextWorkspaces ? { boundWorkspaces: nextWorkspaces, exposure: 'workspace-matched' as const } : {}),
      });
      if (!res.ok) throw new Error(res.error.message);
      setNotice(`已更新「${skillName}」。`);
      await loadView();
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新失败');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckUpstream = async (skillName: string) => {
    if (!api.checkSkillUpstream) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.checkSkillUpstream(skillName);
      if (!res.ok) throw new Error(res.error.message);
      const statusText = UPSTREAM_STATUS_LABELS[res.value.status as SkillUpstreamDiffView['status']] ?? '已检查';
      setNotice(`已检查「${skillName}」更新：${statusText}`);
      await loadView();
    } catch (err) {
      setError(err instanceof Error ? err.message : '检查更新失败');
    } finally {
      setBusy(false);
    }
  };

  const openUpstreamDiff = async (skillName: string) => {
    if (!api.previewSkillUpstreamDiff) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.previewSkillUpstreamDiff(skillName);
      if (!res.ok) throw new Error(res.error.message);
      setConfirmDiverged(false);
      setDiffPreview(res.value);
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取更新差异失败');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncUpstream = async (skillName: string, forceOverwrite = false) => {
    if (!api.syncSkillUpstream) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.syncSkillUpstream({ skillName, forceOverwrite });
      if (!res.ok) throw new Error(res.error.message);
      setDiffPreview(null);
      setConfirmDiverged(false);
      setNotice(`已更新「${skillName}」。`);
      await loadView();
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新失败');
    } finally {
      setBusy(false);
    }
  };

  const openQuarantineModal = (skill: SkillCatalogEntryView) => {
    const init: Record<string, boolean> = {};
    for (const loc of skill.locations ?? []) init[loc.dir] = true;
    setError('');
    setQuarantineDirs(init);
    setAllowGitMove(false);
    setQuarantineTarget(skill);
  };

  const submitQuarantine = async () => {
    if (!api.quarantineSkill || !quarantineTarget) return;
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
      if (!res.ok) throw new Error(res.error.message);
      setQuarantineTarget(null);
      setEditingSkill(undefined);
      if (res.value.runtimeDisabledOnly) {
        setNotice(`「${quarantineTarget.name}」受 Git 跟踪，仅在当前设备停用，未修改仓库文件。`);
      } else {
        setNotice(`已移出「${quarantineTarget.name}」，可随时还原。`);
      }
      await loadView();
    } catch (err) {
      setError(err instanceof Error ? err.message : '移出失败');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreQuarantined = async (quarantineId: string, overwriteConflict = false) => {
    if (!api.restoreQuarantinedSkill) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.restoreQuarantinedSkill({ quarantineId, overwriteConflict });
      if (!res.ok) throw new Error(res.error.message);
      setNotice(`已还原 ${res.value.restoredDirs.length} 个目录。`);
      await loadView();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!overwriteConflict && msg.includes('SKILL_RESTORE_CONFLICT')) {
        setError(`还原目标目录已存在同名技能（${msg}），如需覆盖请点击对应项旁的「覆盖还原」。`);
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const openDuplicateCompare = async (skillsPair: readonly string[]) => {
    if (!api.compareDuplicateSkills || skillsPair.length < 2) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.compareDuplicateSkills({
        leftSkill: skillsPair[0]!,
        rightSkill: skillsPair[1]!,
        ...(workspace ? { workspace } : {}),
      });
      if (!res.ok) throw new Error(res.error.message);
      setDupCompare(res.value);
    } catch (err) {
      setError(err instanceof Error ? err.message : '对比重复技能失败');
    } finally {
      setBusy(false);
    }
  };

  const keepOneQuarantineRest = async (keepName: string, others: readonly string[]) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      for (const target of others) {
        if (target === keepName) continue;
        const entry = view?.skills.find(s => s.name === target);
        if (entry?.provenance !== 'bundled' && api.quarantineSkill) {
          const qRes = await api.quarantineSkill({ skillName: target, ...(workspace ? { workspace } : {}) });
          if (!qRes.ok) throw new Error(qRes.error.message);
        } else if (api.saveSkillPolicy) {
          const pRes = await api.saveSkillPolicy({ skillName: target, exposure: 'user-only' });
          if (!pRes.ok) throw new Error(pRes.error.message);
        }
      }
      setDupCompare(null);
      setNotice(`已仅保留「${keepName}」。`);
      await loadView();
    } catch (err) {
      setError(err instanceof Error ? err.message : '处理重复技能失败');
    } finally {
      setBusy(false);
    }
  };

  const handleExtractRubric = async (mode: 'heuristic' | 'llm') => {
    if (!api.extractSkillRubric || !rubricSkill) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.extractSkillRubric({
        skillName: rubricSkill,
        mode,
        ...(divertSessionId ? { sessionId: divertSessionId } : {}),
      });
      if (!res.ok) throw new Error(res.error.message);
      setRubricText(res.value.items.join('\n'));
      setNotice(`已${res.value.source === 'llm' ? '提炼' : '提取'} ${res.value.items.length} 条检查项（未改动原文件）。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '提取检查项失败');
    } finally {
      setBusy(false);
    }
  };

  const enableSuggestedBinding = async (draft: SkillActionBinding) => {
    if (!api.saveSkillBinding) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.saveSkillBinding(draft);
      if (!res.ok) throw new Error(res.error.message);
      setNotice(`已启用规则「${res.value.name}」。`);
      await loadView();
    } catch (err) {
      setError(err instanceof Error ? err.message : '启用规则失败');
    } finally {
      setBusy(false);
    }
  };

  const startEditBinding = (binding: SkillActionBinding | null) => {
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
    } else {
      const next: SkillActionBinding = {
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

  const toggleBindingEnabled = async (binding: SkillActionBinding) => {
    if (!api.saveSkillBinding) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.saveSkillBinding({ ...binding, enabled: !binding.enabled });
      if (!res.ok) throw new Error(res.error.message);
      setNotice(`规则「${binding.name}」已${binding.enabled ? '停用' : '启用'}。`);
      await loadView();
    } catch (err) {
      setError(err instanceof Error ? err.message : '切换规则失败');
    } finally {
      setBusy(false);
    }
  };

  const submitBinding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!api.saveSkillBinding || !editingBinding) return;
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
      if (!res.ok) throw new Error(res.error.message);
      setEditingBinding(null);
      setNotice(`已保存规则「${res.value.name}」。`);
      await loadView();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存规则失败');
    } finally {
      setBusy(false);
    }
  };

  const removeBinding = async (id: string) => {
    if (!api.deleteSkillBinding) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.deleteSkillBinding({ id });
      if (!res.ok) throw new Error(res.error.message);
      setNotice('已删除规则。');
      await loadView();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除规则失败');
    } finally {
      setBusy(false);
    }
  };

  const submitRubrics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!api.saveSkillPolicy || !rubricSkill) return;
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
      if (!res.ok) throw new Error(res.error.message);
      setNotice(`已保存「${rubricSkill}」的 ${items.length} 条检查项。`);
      await loadView();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存检查项失败');
    } finally {
      setBusy(false);
    }
  };

  const submitDivert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!api.divertSkillException) return;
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
      if (!res.ok) throw new Error(res.error.message);
      setDivertTitle('');
      setDivertText('');
      setNotice('已保存到记忆库。');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '保存失败';
      setDivertError(
        msg.includes('MEMORY_SECRET_REJECTED') ? '检测到疑似密钥或凭据，已拒绝保存。'
          : msg.includes('MEMORY_SCOPE_UNAVAILABLE') ? '该会话未绑定项目目录，请改选「仅当前会话」或其他工作区会话。'
            : msg,
      );
    } finally {
      setBusy(false);
    }
  };

  const terms = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  const filteredSkills = (view?.skills ?? []).filter(skill => {
    if (provenanceFilter && skill.provenance !== provenanceFilter) return false;
    if (kindFilter && skill.functionalKind !== kindFilter) return false;
    if (exposureFilter && skill.exposure !== exposureFilter) return false;
    if (issueFilter === 'visible' && !skill.effectiveModelVisible) return false;
    if (issueFilter === 'duplicate' && !skill.similarSkills.length) return false;
    if (issueFilter === 'bloat' && !skill.overCapabilityBudget) return false;
    if (issueFilter === 'zombie' && !skill.reviewDue) return false;
    if (terms.length) {
      const hay = `${skill.name} ${skill.description} ${skill.sources.join(' ')}`.toLowerCase();
      if (!terms.every(t => hay.includes(t))) return false;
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

  return (
    <section className="sg-root" aria-labelledby={`${uid}-title`}>
      <style>{governanceCss}</style>
      <h3 id={`${uid}-title`} className="sg-visually-hidden">技能</h3>

      <div className="sg-toolbar">
        <div
          role="tablist"
          aria-label="技能视图"
          className="sg-tablist"
          onKeyDown={handleTabKeyDown}
        >
          {TAB_ITEMS.map(item => {
            const selected = tab === item.id;
            return (
              <button
                key={item.id}
                ref={el => { tabRefs.current[item.id] = el; }}
                type="button"
                role="tab"
                id={`${uid}-tab-${item.id}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(item.id)}
              >
                {item.label}
                {item.id === 'audit' && auditTotalCount > 0 && <span className="sg-tab-badge">{auditTotalCount}</span>}
              </button>
            );
          })}
        </div>

        <div className="sg-toolbar-right">
          <search className="sg-filter-search" hidden={tab !== 'ledger'}>
            <div className="sg-search-box">
              <SearchGlyph />
              <label htmlFor={`${uid}-q`} className="sg-visually-hidden">搜索技能</label>
              <input
                id={`${uid}-q`}
                className="sg-search-input"
                type="search"
                name="q"
                value={query}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="搜索技能…"
                onChange={e => setQuery(e.target.value)}
              />
            </div>
          </search>
          <details className="sg-filter-pop" ref={filterRef}>
            <summary>
              <FilterGlyph />
              筛选
              {filterCount > 0 && <span className="sg-tab-badge">{filterCount}</span>}
            </summary>
            <div className="sg-filter-panel">
              <select
                id={`${uid}-ws`}
                aria-label="工作区"
                title={workspace || '全部工作区'}
                value={workspace}
                onChange={e => setWorkspace(e.target.value)}
              >
                <option value="">全部工作区</option>
                {workspaces.map(ws => (
                  <option key={ws} value={ws} title={ws}>{formatWorkspaceLabel(ws)}</option>
                ))}
              </select>
              <label htmlFor={`${uid}-prov`} className="sg-visually-hidden">来源</label>
              <select id={`${uid}-prov`} aria-label="来源" value={provenanceFilter} onChange={e => setProvenanceFilter(e.target.value)}>
                <option value="">全部来源</option>
                {Object.entries(skillProvenanceLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <label htmlFor={`${uid}-kind`} className="sg-visually-hidden">类型</label>
              <select id={`${uid}-kind`} aria-label="类型" value={kindFilter} onChange={e => setKindFilter(e.target.value)}>
                <option value="">全部类型</option>
                {Object.entries(skillKindLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <label htmlFor={`${uid}-exp`} className="sg-visually-hidden">加载方式</label>
              <select id={`${uid}-exp`} aria-label="加载方式" value={exposureFilter} onChange={e => setExposureFilter(e.target.value)}>
                <option value="">全部加载方式</option>
                {Object.entries(skillExposureLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <label htmlFor={`${uid}-issue`} className="sg-visually-hidden">状态</label>
              <select id={`${uid}-issue`} aria-label="状态" value={issueFilter} onChange={e => setIssueFilter(e.target.value)}>
                <option value="">全部状态</option>
                <option value="visible">当前生效</option>
                <option value="duplicate">疑似重复</option>
                <option value="bloat">超过 {CAPABILITY_SKILL_MAX_LINES} 行</option>
                <option value="zombie">长期未使用</option>
              </select>
              {hasActiveFilters && (
                <button type="button" onClick={clearFilters}>重置筛选</button>
              )}
              <form className="sg-budget-inline" onSubmit={e => void submitBudget(e)} noValidate>
                <label htmlFor={`${uid}-budget`}>默认加载上限</label>
                <span>{view?.budget.modelVisibleCount ?? 0} /</span>
                <input
                  ref={budgetInputRef}
                  id={`${uid}-budget`}
                  name="maxModelExposed"
                  type="number"
                  min={SKILL_NATIVE_BUDGET_MIN}
                  max={SKILL_NATIVE_BUDGET_MAX}
                  value={budgetDraft}
                  aria-invalid={budgetError ? 'true' : undefined}
                  aria-describedby={budgetError ? `${uid}-budget-err` : undefined}
                  onChange={e => {
                    setBudgetDraft(e.target.value);
                    setBudgetError('');
                  }}
                  onBlur={() => {
                    const n = Number(budgetDraft);
                    if (!Number.isInteger(n) || n < SKILL_NATIVE_BUDGET_MIN || n > SKILL_NATIVE_BUDGET_MAX) {
                      setBudgetError(`请输入 ${SKILL_NATIVE_BUDGET_MIN}-${SKILL_NATIVE_BUDGET_MAX} 之间的整数`);
                    }
                  }}
                />
                <button type="submit" className="sg-budget-btn" disabled={busy || loading || !api.setSkillBudget}>保存</button>
              </form>
              {budgetError && <p id={`${uid}-budget-err`} className="sg-err" role="alert">{budgetError}</p>}
            </div>
          </details>
          <button
            type="button"
            className="sg-icon-btn"
            aria-label="刷新"
            title="刷新"
            aria-busy={loading}
            onClick={() => void loadView()}
            disabled={loading || busy}
          >
            <RefreshGlyph />
          </button>
        </div>
      </div>

      {error && <p className="sg-err-banner" role="alert">{error}</p>}
      <p className={notice ? 'sg-notice' : 'sg-visually-hidden'} role="status" aria-live="polite">{notice}</p>

      {/* Tab 1: Ledger */}
      <div role="tabpanel" aria-labelledby={`${uid}-tab-ledger`} hidden={tab !== 'ledger'}>
        <div className="sg-panel-inner">
          {view && (hasActiveFilters || view.budget.overBudget) && (
            <p className="sg-ledger-hint">
              显示 {filteredSkills.length} / {view.skills.length} 个 · 默认加载 {view.budget.modelVisibleCount}/{view.budget.maxModelExposed}
            </p>
          )}
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={`${uid}-table-cap`}
            className="sg-table-wrap"
          >
            <table className="sg-table">
              <caption id={uid + '-table-cap'} className="sg-visually-hidden">共 {filteredSkills.length} 个技能</caption>
              <thead>
                <tr>
                  <th scope="col">技能</th>
                  <th scope="col">生效方式</th>
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredSkills.map(skill => (
                  <tr key={skill.name}>
                    <th scope="row">
                      <div className="sg-skill-heading">
                        <span className="sg-skill-name">{skill.name}</span>
                        {skill.similarSkills.length > 0 && <span className="sg-tag" data-tone="warning">疑似重复</span>}
                        {skill.overCapabilityBudget && <span className="sg-tag" data-tone="warning">超长</span>}
                      </div>
                      <p className="sg-skill-desc" title={skill.description}>
                        {skill.description || skillProvenanceLabels[skill.provenance]}
                      </p>
                    </th>
                    <td data-label="生效方式">
                      <div className="sg-status-line">
                        <span className="sg-dot" data-visible={skill.effectiveModelVisible} aria-hidden="true" />
                        <span>{skillExposureLabels[skill.exposure]}</span>
                      </div>
                      {skill.exposure !== 'user-only' && skill.exposure !== 'disabled' &&
                        !skill.effectiveModelVisible && view?.budget.overBudget && (
                          <small className="sg-muted">（超出上限）</small>
                        )}
                    </td>
                    <td data-label="操作">
                      <button type="button" className="sg-ghost-btn" onClick={() => openSkillEditor(skill)}>设置</button>
                    </td>
                  </tr>
                ))}
                {!filteredSkills.length && (
                  <tr>
                    <td colSpan={3} className="sg-muted">暂无匹配的技能。</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {view && view.quarantined?.length > 0 && (
            <details className="sg-quarantine-box">
              <summary>已移出（{view.quarantined.length}）</summary>
              <ul className="sg-card-list" style={{ paddingBottom: 12 }}>
                {view.quarantined.map(item => (
                  <li className="sg-card" key={item.id}>
                    <div className="sg-card-head">
                      <div>
                        <strong>{item.skillName}</strong>
                        <p className="sg-muted">{item.items.map(i => i.originalDir).join(' · ')}</p>
                      </div>
                      <div className="sg-inline-actions">
                        <button type="button" disabled={busy} onClick={() => void handleRestoreQuarantined(item.id, false)}>
                          还原
                        </button>
                        <button type="button" disabled={busy} onClick={() => void handleRestoreQuarantined(item.id, true)}>
                          覆盖还原
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>

      {/* Tab 2: Action Gates */}
      <div role="tabpanel" aria-labelledby={`${uid}-tab-gates`} hidden={tab !== 'gates'}>
        <div className="sg-panel-inner">
          <div className="sg-card-head">
            <span className="sg-muted">共 {view?.bindings.length ?? 0} 条规则</span>
            <button type="button" className="st-primary" onClick={() => startEditBinding(null)}>
              新增规则
            </button>
          </div>

          {editingBinding && (
            <form
              className="sg-form"
              onSubmit={e => void submitBinding(e)}
              aria-labelledby={`${uid}-bind-title`}
              noValidate
            >
              <div className="sg-card-head">
                <h4 id={`${uid}-bind-title`}>{editingBinding.builtin ? '编辑内置规则' : '触发规则'}</h4>
                <button type="button" onClick={() => setEditingBinding(null)}>取消</button>
              </div>
              {bindingFormError && <p className="sg-err" role="alert">{bindingFormError}</p>}
              <div className="sg-search-grid">
                <div className="sg-field">
                  <label htmlFor={`${uid}-b-name`}>规则名称</label>
                  <input
                    ref={bindingNameRef}
                    id={`${uid}-b-name`}
                    required
                    value={bindingNameDraft}
                    aria-invalid={bindingFormError && !bindingNameDraft.trim() ? 'true' : undefined}
                    onChange={e => {
                      setBindingNameDraft(e.target.value);
                      setBindingFormError('');
                    }}
                  />
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-b-enf`}>执行方式</label>
                  <select
                    id={`${uid}-b-enf`}
                    value={bindingEnforcement}
                    onChange={e => setBindingEnforcement(e.target.value as 'pre-deny' | 'post-inject')}
                  >
                    <option value="pre-deny">执行前拦截</option>
                    <option value="post-inject">完成后核查</option>
                  </select>
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-b-tk`}>触发动作</label>
                  <select
                    id={`${uid}-b-tk`}
                    value={bindingToolKind}
                    onChange={e => setBindingToolKind(e.target.value as SkillToolTriggerKind)}
                  >
                    {Object.entries(skillToolKindLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
              </div>
              <div className="sg-search-grid">
                <div className="sg-field">
                  <label htmlFor={`${uid}-b-globs`}>匹配路径</label>
                  <input
                    id={`${uid}-b-globs`}
                    placeholder="如 *.tsx, src/*.css"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={bindingPathGlobs}
                    onChange={e => setBindingPathGlobs(e.target.value)}
                  />
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-b-pats`}>匹配工具</label>
                  <input
                    id={`${uid}-b-pats`}
                    placeholder="如 sessivra_term_*, figma*"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={bindingToolPatterns}
                    onChange={e => setBindingToolPatterns(e.target.value)}
                  />
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-b-skills`}>必读技能</label>
                  <input
                    id={`${uid}-b-skills`}
                    placeholder="技能名，逗号分隔"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={bindingRequiredSkills}
                    onChange={e => {
                      setBindingRequiredSkills(e.target.value);
                      setBindingFormError('');
                    }}
                  />
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-b-cmd`}>放行命令</label>
                  <input
                    id={`${uid}-b-cmd`}
                    placeholder="可选，如 modern-web-guidance"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={bindingSatisfiedCmd}
                    onChange={e => setBindingSatisfiedCmd(e.target.value)}
                  />
                </div>
              </div>
              <fieldset>
                <legend>适用任务类型</legend>
                <div className="sg-tags">
                  {TASK_CATEGORIES.map(cat => (
                    <label key={cat.id} className="sg-chip">
                      <input
                        type="checkbox"
                        checked={bindingCategories.includes(cat.id)}
                        onChange={e => {
                          setBindingCategories(prev =>
                            e.target.checked ? [...prev, cat.id] : prev.filter(x => x !== cat.id));
                        }}
                      />
                      {cat.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="sg-field">
                <label htmlFor={`${uid}-b-sum`}>核查要求</label>
                <textarea
                  id={`${uid}-b-sum`}
                  rows={3}
                  placeholder="完成后自动附加的检查项或要求"
                  value={bindingInjectSummary}
                  onChange={e => {
                    setBindingInjectSummary(e.target.value);
                    setBindingFormError('');
                  }}
                />
              </div>
              <div className="sg-inline-actions">
                <button type="submit" className="st-primary" disabled={busy}>保存</button>
              </div>
            </form>
          )}

          {view && view.suggestedBindings?.length > 0 && (
            <div className="sg-form">
              <h4 style={{ margin: 0 }}>推荐规则（{view.suggestedBindings.length}）</h4>
              <ul className="sg-card-list">
                {view.suggestedBindings.map(s => (
                  <li className="sg-card" key={s.id}>
                    <div className="sg-card-head">
                      <div>
                        <strong>{s.draft.name}</strong>
                        <p className="sg-muted">{s.reason}</p>
                      </div>
                      <button type="button" disabled={busy} onClick={() => void enableSuggestedBinding(s.draft)}>
                        启用
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <ul className="sg-card-list">
            {(view?.bindings ?? []).map(binding => (
              <li className="sg-card" key={binding.id}>
                <div className="sg-card-head">
                  <div className="sg-rule-info">
                    <div className="sg-status-line">
                      <span className="sg-dot" data-visible={binding.enabled} aria-hidden="true" />
                      <strong>{binding.name}</strong>
                    </div>
                    <p className="sg-rule-desc">
                      {binding.enforcement === 'pre-deny' ? '执行前拦截' : '完成后核查'} · {' '}
                      {[...(binding.trigger.pathGlobs ?? []), ...(binding.trigger.toolPatterns ?? [])].join(', ') || skillToolKindLabels[binding.trigger.toolKind]}
                      {binding.requiredSkills.length ? ` → ${binding.requiredSkills.join(', ')}` : ''}
                    </p>
                  </div>
                  <div className="sg-inline-actions">
                    <button type="button" disabled={busy} onClick={() => void toggleBindingEnabled(binding)}>
                      {binding.enabled ? '停用' : '启用'}
                    </button>
                    <button type="button" onClick={() => startEditBinding(binding)}>编辑</button>
                    {!binding.builtin && (
                      <button type="button" disabled={busy} onClick={() => void removeBinding(binding.id)}>删除</button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Tab 3: Capability Rubrics & Exception Diversion */}
      <div role="tabpanel" aria-labelledby={`${uid}-tab-capability`} hidden={tab !== 'capability'}>
        <div className="sg-panel-inner">
          <form className="sg-form" onSubmit={e => void submitRubrics(e)} aria-labelledby={`${uid}-rub-title`}>
            <h4 id={`${uid}-rub-title`}>验收标准</h4>
            <div className="sg-search-grid">
              <div className="sg-field">
                <label htmlFor={`${uid}-rub-skill`}>技能</label>
                <select
                  id={`${uid}-rub-skill`}
                  value={rubricSkill}
                  onChange={e => {
                    const nextName = e.target.value;
                    setRubricSkill(nextName);
                    const found = capabilitySkills.find(s => s.name === nextName);
                    setRubricText((found?.rubricItems ?? []).join('\n'));
                    setRubricPaths((found?.scopePaths ?? []).join(', '));
                  }}
                >
                  {capabilitySkills.map(s => (
                    <option key={s.name} value={s.name}>
                      {s.name}（{s.lineCount} 行）
                    </option>
                  ))}
                  {!capabilitySkills.length && <option value="ui-ux-pro-max">ui-ux-pro-max</option>}
                </select>
              </div>
              <div className="sg-field">
                <label htmlFor={`${uid}-rub-paths`}>适用路径</label>
                <input
                  id={`${uid}-rub-paths`}
                  placeholder="留空则适用全部代码改动，如 src/*.tsx"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={rubricPaths}
                  onChange={e => setRubricPaths(e.target.value)}
                />
              </div>
            </div>
            <div className="sg-field">
              <label htmlFor={`${uid}-rub-items`}>检查项</label>
              <textarea
                id={`${uid}-rub-items`}
                rows={4}
                placeholder="每行一条，最多 10 条"
                value={rubricText}
                onChange={e => setRubricText(e.target.value)}
              />
            </div>
            <div className="sg-inline-actions">
              <button type="submit" className="st-primary" disabled={busy || !rubricSkill}>保存</button>
              {api.extractSkillRubric && (
                <>
                  <button type="button" disabled={busy || !rubricSkill} onClick={() => void handleExtractRubric('heuristic')}>
                    从技能提取
                  </button>
                  <button type="button" disabled={busy || !rubricSkill} onClick={() => void handleExtractRubric('llm')}>
                    AI 提炼
                  </button>
                </>
              )}
            </div>
          </form>

          <details className="sg-disclosure">
            <summary id={`${uid}-div-title`}>将特定要求转为项目记忆</summary>
            <form
              className="sg-form"
              onSubmit={e => void submitDivert(e)}
              aria-labelledby={`${uid}-div-title`}
              noValidate
            >
              {divertError && <p className="sg-err" role="alert">{divertError}</p>}
              <div className="sg-search-grid">
                <div className="sg-field">
                  <label htmlFor={`${uid}-div-sess`}>关联会话</label>
                  <select
                    id={`${uid}-div-sess`}
                    value={divertSessionId}
                    onChange={e => {
                      setDivertSessionId(e.target.value);
                      setDivertError('');
                    }}
                  >
                    <option value="">选择会话</option>
                    {sessions.filter(s => !s.child).map(s => (
                      <option key={s.id} value={s.id}>{s.label} · {s.workspace || '无目录'}</option>
                    ))}
                  </select>
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-div-scope`}>生效范围</label>
                  <select
                    id={`${uid}-div-scope`}
                    value={divertScope}
                    onChange={e => setDivertScope(e.target.value as 'session' | 'project')}
                  >
                    <option value="project">当前项目</option>
                    <option value="session">仅当前会话</option>
                  </select>
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-div-kind`}>记忆分类</label>
                  <select
                    id={`${uid}-div-kind`}
                    value={divertKind}
                    onChange={e => setDivertKind(e.target.value as 'gotcha' | 'decision')}
                  >
                    <option value="gotcha">注意事项</option>
                    <option value="decision">决策</option>
                  </select>
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-div-paths`}>适用路径</label>
                  <input
                    id={`${uid}-div-paths`}
                    placeholder="如 src/*.tsx"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={divertPaths}
                    onChange={e => setDivertPaths(e.target.value)}
                  />
                </div>
              </div>
              <div className="sg-field">
                <label htmlFor={`${uid}-div-title-in`}>标题</label>
                <input
                  id={`${uid}-div-title-in`}
                  value={divertTitle}
                  placeholder="可选"
                  onChange={e => setDivertTitle(e.target.value)}
                />
              </div>
              <div className="sg-field">
                <label htmlFor={`${uid}-div-text`}>内容</label>
                <textarea
                  ref={divertTextRef}
                  id={`${uid}-div-text`}
                  rows={3}
                  required
                  placeholder="填写需在当前项目或会话中遵守的具体要求"
                  value={divertText}
                  aria-invalid={divertError && !divertText.trim() ? 'true' : undefined}
                  onChange={e => {
                    setDivertText(e.target.value);
                    setDivertError('');
                  }}
                />
              </div>
              <div className="sg-inline-actions">
                <button type="submit" className="st-primary" disabled={busy}>保存到记忆库</button>
              </div>
            </form>
          </details>
        </div>
      </div>

      {/* Tab 4: Audit & Recommendations */}
      <div role="tabpanel" aria-labelledby={`${uid}-tab-audit`} hidden={tab !== 'audit'}>
        <div className="sg-panel-inner">
          {view && (
            <p className="sg-muted">
              共 {auditTotalCount} 项建议{view.auditSummary.scannedSessions > 0 ? ` · 已分析 ${view.auditSummary.scannedSessions} 个会话` : ''}
            </p>
          )}
          {view && view.suggestedBindings?.length > 0 && (
            <div className="sg-form">
              <h4 style={{ margin: 0 }}>推荐规则（{view.suggestedBindings.length}）</h4>
              <ul className="sg-card-list">
                {view.suggestedBindings.map(s => (
                  <li className="sg-card" key={s.id}>
                    <div className="sg-card-head">
                      <div>
                        <strong>{s.draft.name}</strong>
                        <p className="sg-muted">{s.reason}</p>
                      </div>
                      <button type="button" disabled={busy} onClick={() => void enableSuggestedBinding(s.draft)}>
                        启用
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {view && view.duplicateGroups.length > 0 && (
            <ul className="sg-card-list">
              {view.duplicateGroups.map(group => (
                <li className="sg-card" key={group.key}>
                  <div className="sg-card-head">
                    <div>
                      <strong>重复技能：{group.skills.join(' / ')}</strong>
                      <p className="sg-muted">{group.reason}</p>
                    </div>
                    <div className="sg-inline-actions">
                      {api.compareDuplicateSkills && group.skills.length >= 2 && (
                        <button type="button" disabled={busy} onClick={() => void openDuplicateCompare(group.skills)}>
                          对比
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void keepOneQuarantineRest(group.skills[0]!, group.skills)}
                      >
                        仅保留首个
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <ul className="sg-card-list">
            {nonDupRecommendations.map(rec => (
              <li className="sg-card" key={rec.id}>
                <div className="sg-card-head">
                  <div>
                    <strong>{rec.title}</strong>
                    <p className="sg-muted">{rec.detail}</p>
                  </div>
                  {rec.suggestedAction && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void quickUpdateExposure(rec.skillName, {
                        exposure: rec.suggestedAction!.exposure,
                        bindCurrentWorkspace: rec.suggestedAction!.bindCurrentWorkspace,
                      })}
                    >
                      {rec.suggestedAction.label}
                    </button>
                  )}
                </div>
              </li>
            ))}
            {view && auditTotalCount === 0 && (
              <li className="sg-card">暂无待处理建议。</li>
            )}
          </ul>
        </div>
      </div>

      <NativeDialog
        open={Boolean(editingSkill)}
        titleId={`${uid}-edit-title`}
        title={`技能设置：${editingSkill?.name ?? ''}`}
        onClose={() => setEditingSkill(undefined)}
        footer={editingSkill && (
          <>
            <div className="sg-inline-actions sg-edit-actions">
              {editingSkill.workspaceLockedByDefault && api.saveSkillPolicy && (
                <button type="button" disabled={busy} onClick={() => void makeGlobal(editingSkill.name)}>设为全局</button>
              )}
              {editingSkill.upstream?.url && (
                <>
                  <button type="button" disabled={busy || !api.checkSkillUpstream} onClick={() => void handleCheckUpstream(editingSkill.name)}>
                    检查更新
                  </button>
                  <button type="button" disabled={busy || !api.previewSkillUpstreamDiff} onClick={() => void openUpstreamDiff(editingSkill.name)}>
                    查看差异
                  </button>
                </>
              )}
              {api.quarantineSkill && editingSkill.provenance !== 'bundled' && (editingSkill.locations?.length ?? 0) > 0 && (
                <button type="button" disabled={busy} onClick={() => openQuarantineModal(editingSkill)}>移出</button>
              )}
            </div>
            <div className="sg-inline-actions">
              <button type="button" onClick={() => setEditingSkill(undefined)}>取消</button>
              <button type="submit" form={editFormId} className="st-primary" disabled={busy || !api.saveSkillPolicy}>保存</button>
            </div>
          </>
        )}
      >
        {editingSkill && (
          <>
            <div className="sg-edit-summary sg-muted">
              <p>{skillProvenanceLabels[editingSkill.provenance]} · {skillKindLabels[editingSkill.functionalKind]} · {editingSkill.sources.join(' · ')} · {editingSkill.lineCount} 行</p>
              <p>调用 {editingSkill.metrics.modelLoads + editingSkill.metrics.explicitInvocations} · 拦截 {editingSkill.metrics.gateBlocks} · 核查 {editingSkill.metrics.postInjections}</p>
            </div>
            {error && <p className="sg-err" role="alert">{error}</p>}
            {notice && <p className="sg-muted" role="status">{notice}</p>}
            <form
              id={editFormId}
              className="sg-edit-form"
              key={editingSkill.name}
              onSubmit={e => void submitSkillPolicy(e)}
              aria-labelledby={`${uid}-edit-title`}
              noValidate
            >
              <div className="sg-search-grid">
                <div className="sg-field">
                  <label htmlFor={`${uid}-ed-prov`}>来源</label>
                  <select id={`${uid}-ed-prov`} name="provenance" defaultValue={editingSkill.provenance}>
                    {Object.entries(skillProvenanceLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-ed-kind`}>类型</label>
                  <select id={`${uid}-ed-kind`} name="functionalKind" defaultValue={editingSkill.functionalKind}>
                    {Object.entries(skillKindLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-ed-exp`}>加载方式</label>
                  <select id={`${uid}-ed-exp`} name="exposure" defaultValue={editingSkill.exposure}>
                    {Object.entries(skillExposureLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-ed-days`}>统计周期（天）</label>
                  <input
                    id={`${uid}-ed-days`}
                    name="reviewWindowDays"
                    type="number"
                    min={1}
                    max={365}
                    defaultValue={editingSkill.reviewWindowDays}
                  />
                </div>
              </div>
              <div className="sg-search-grid">
                <div className="sg-field">
                  <label htmlFor={`${uid}-ed-ws`}>限定工作区</label>
                  <input
                    id={`${uid}-ed-ws`}
                    name="boundWorkspaces"
                    placeholder="留空则不限，多个路径用逗号分隔"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    defaultValue={editingSkill.boundWorkspaces.join(', ')}
                  />
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-ed-markers`}>工作区关键字</label>
                  <input
                    id={`${uid}-ed-markers`}
                    name="workspaceMarkers"
                    placeholder="目录或名称关键字，逗号分隔"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    defaultValue={editingSkill.workspaceMarkers.join(', ')}
                  />
                </div>
                <div className="sg-field">
                  <label htmlFor={`${uid}-ed-paths`}>适用路径</label>
                  <input
                    id={`${uid}-ed-paths`}
                    name="scopePaths"
                    placeholder="如 src/*.tsx, *.css"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    defaultValue={editingSkill.scopePaths.join(', ')}
                  />
                </div>
              </div>
              <div className="sg-field">
                <label htmlFor={`${uid}-ed-up`}>上游地址</label>
                <input
                  ref={upstreamInputRef}
                  id={`${uid}-ed-up`}
                  type="url"
                  placeholder="https://... SKILL.md 链接"
                  value={upstreamDraft}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={upstreamError ? 'true' : undefined}
                  aria-describedby={upstreamError ? `${uid}-ed-up-err` : undefined}
                  onChange={e => {
                    setUpstreamDraft(e.target.value);
                    setUpstreamError('');
                  }}
                  onBlur={() => {
                    if (!isValidUpstreamCandidate(upstreamDraft)) {
                      setUpstreamError('请输入有效的 https:// 链接');
                    }
                  }}
                />
                {upstreamError && <span id={`${uid}-ed-up-err`} className="sg-err">{upstreamError}</span>}
              </div>
            </form>
          </>
        )}
      </NativeDialog>

      {/* Modal 1: Multi-location Quarantine with Git-tracked Protection */}
      <NativeDialog
        open={Boolean(quarantineTarget)}
        titleId={`${uid}-q-title`}
        title={`移出技能：${quarantineTarget?.name ?? ''}`}
        onClose={() => setQuarantineTarget(null)}
        footer={quarantineTarget ? (
          <>
            <button type="button" onClick={() => setQuarantineTarget(null)}>取消</button>
            <button type="button" className="st-primary" disabled={busy} onClick={() => void submitQuarantine()}>
              移出
            </button>
          </>
        ) : undefined}
      >
        {quarantineTarget && (
          <>
            {error && <p className="sg-err" role="alert">{error}</p>}
            <p className="sg-muted">移出后外部 CLI 将不再扫描该目录，可随时在列表底部「已移出」中还原。</p>
            <fieldset style={{ border: '0.5px solid var(--divider)', borderRadius: 10, padding: '10px 12px', margin: 0 }}>
              <legend style={{ fontSize: 12, color: 'var(--secondary)', paddingInline: 6 }}>技能目录</legend>
              {(quarantineTarget.locations ?? []).map(loc => (
                <label key={loc.dir} className="sg-chip" style={{ display: 'flex', marginBottom: 6 }}>
                  <input
                    type="checkbox"
                    checked={quarantineDirs[loc.dir] !== false}
                    onChange={e => setQuarantineDirs(prev => ({ ...prev, [loc.dir]: e.target.checked }))}
                  />
                  <span>{loc.dir}</span>
                  {loc.gitTracked && <strong>（Git 跟踪）</strong>}
                </label>
              ))}
            </fieldset>
            {quarantineTarget.locations?.some(l => l.isProjectLocal && l.gitTracked) && (
              <div className="sg-warn-box">
                <p style={{ margin: '0 0 6px' }}>该项目目录受 Git 跟踪，默认仅在当前设备停用，不修改仓库文件。</p>
                <label>
                  <input
                    type="checkbox"
                    checked={allowGitMove}
                    onChange={e => setAllowGitMove(e.target.checked)}
                  />
                  {' '}同时移出本地文件（会产生 Git 删除变更）
                </label>
              </div>
            )}
          </>
        )}
      </NativeDialog>

      {/* Modal 2: Upstream Diff Preview & Sync Confirmation */}
      <NativeDialog
        open={Boolean(diffPreview)}
        titleId={`${uid}-diff-title`}
        title={`查看更新：${diffPreview?.skillName ?? ''}`}
        onClose={() => { setDiffPreview(null); setConfirmDiverged(false); }}
        footer={diffPreview ? (
          <>
            <button type="button" onClick={() => { setDiffPreview(null); setConfirmDiverged(false); }}>取消</button>
            <button
              type="button"
              className="st-primary"
              disabled={busy || (diffPreview.status === 'diverged' && !confirmDiverged)}
              onClick={() => void handleSyncUpstream(diffPreview.skillName, diffPreview.status === 'diverged')}
            >
              更新
            </button>
          </>
        ) : undefined}
      >
        {diffPreview && (
          <>
            {error && <p className="sg-err" role="alert">{error}</p>}
            <div className="sg-tags">
              <span className="sg-tag" data-tone="neutral">{diffPreview.mode === 'git-dir' ? 'Git 目录更新' : '单文件更新'}</span>
              <span className="sg-tag" data-tone={diffPreview.status === 'diverged' ? 'warning' : 'outline'}>
                {UPSTREAM_STATUS_LABELS[diffPreview.status]}
              </span>
            </div>
            {diffPreview.companionWarning && (
              <div className="sg-warn-box">{diffPreview.companionWarning}</div>
            )}
            <pre className="sg-diff" role="region" aria-label="更新内容对比" tabIndex={0}>
              <code>{renderDiffLines(diffPreview.diffText)}</code>
            </pre>
            {diffPreview.status === 'diverged' && (
              <div className="sg-warn-box">
                <label>
                  <input
                    type="checkbox"
                    checked={confirmDiverged}
                    onChange={e => setConfirmDiverged(e.target.checked)}
                  />
                  {' '}本地与上游均有修改，确认覆盖本地内容
                </label>
              </div>
            )}
          </>
        )}
      </NativeDialog>

      {/* Modal 3: Duplicate Group Side-by-Side Comparison */}
      <NativeDialog
        open={Boolean(dupCompare)}
        titleId={`${uid}-dup-title`}
        title={`对比技能：${dupCompare?.left.name ?? ''} / ${dupCompare?.right.name ?? ''}`}
        onClose={() => setDupCompare(null)}
        footer={dupCompare ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void keepOneQuarantineRest(dupCompare.right.name, [dupCompare.left.name, dupCompare.right.name])}
            >
              仅保留「{dupCompare.right.name}」
            </button>
            <button
              type="button"
              className="st-primary"
              disabled={busy}
              onClick={() => void keepOneQuarantineRest(dupCompare.left.name, [dupCompare.left.name, dupCompare.right.name])}
            >
              仅保留「{dupCompare.left.name}」
            </button>
          </>
        ) : undefined}
      >
        {dupCompare && (
          <>
            <div className="sg-split">
              <div className="sg-card">
                <strong>{dupCompare.left.name}</strong>
                <span className="sg-muted">
                  {dupCompare.left.lineCount} 行 · 调用 {dupCompare.left.metrics.modelLoads + dupCompare.left.metrics.explicitInvocations} · 返工 {dupCompare.left.metrics.reworkAfterLoad}
                </span>
              </div>
              <div className="sg-card">
                <strong>{dupCompare.right.name}</strong>
                <span className="sg-muted">
                  {dupCompare.right.lineCount} 行 · 调用 {dupCompare.right.metrics.modelLoads + dupCompare.right.metrics.explicitInvocations} · 返工 {dupCompare.right.metrics.reworkAfterLoad}
                </span>
              </div>
            </div>
            <pre className="sg-diff" role="region" aria-label="技能内容对比" tabIndex={0}>
              <code>{renderDiffLines(dupCompare.diffText)}</code>
            </pre>
          </>
        )}
      </NativeDialog>
    </section>
  );
}
