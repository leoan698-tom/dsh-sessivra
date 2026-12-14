import { dshTokensCss } from './task-panel-styles.js';

export const groupChatCss = `
${dshTokensCss}
.gc-root, dialog.gc-dialog {
  color-scheme: light dark;
  box-sizing: border-box;
  min-width: 0;
  color: var(--text);
  background: var(--paper);
  font-family: var(--dsw-font-family, inherit);
  font-size: 13px;
  line-height: 1.55;
  overflow-wrap: anywhere;
  text-align: start;
}
.gc-root {
  display: grid;
  position: relative;
  grid-template-columns: 248px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
.gc-root[data-drawer="true"] { grid-template-columns: 248px minmax(0, 1fr) 304px; }
.gc-root *, .gc-dialog * { box-sizing: border-box; min-width: 0; }
.gc-root h2 { margin: 0; font-size: 15px; font-weight: 600; }
.gc-root small { color: var(--secondary); font-size: 12px; }
.gc-root :is(button, input, textarea, select) {
  font: inherit;
  color: inherit;
  max-width: 100%;
  background: var(--layer-2);
  border: 1px solid var(--stroke);
  border-radius: var(--radius-sm);
  padding: 6px 9px;
}
.gc-root :is(button, select, summary, input[type=checkbox]) { cursor: pointer; }
.gc-root button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 5px 10px;
  transition: background-color 120ms ease;
}
.gc-root button:hover:enabled { background: var(--hover); }
.gc-root button:is([aria-pressed=true], [aria-selected=true], [aria-current=true]) {
  background: var(--active);
  border-color: var(--focus);
}
.gc-root :disabled { opacity: .5; cursor: default; }
.gc-root button.gc-primary { background: var(--fill); color: var(--on-fill); border-color: transparent; padding-inline: 18px; }
.gc-root button.gc-primary:hover:enabled { background: var(--fill-hover); }
.gc-root :focus-visible, .gc-dialog :focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.gc-root .gc-danger, .gc-error { color: var(--danger); }
.gc-error { background: color-mix(in srgb, var(--danger) 8%, transparent); padding: 10px; border-radius: var(--radius-sm); }
.gc-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.gc-grow { flex: 1 1 0; }
.gc-ellipsis { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.gc-stack { display: grid; gap: 10px; }
.gc-stack label:not(.gc-row) { display: grid; gap: 4px; color: var(--secondary); }
.gc-stack :is(input:not([type=checkbox]), select, textarea) { width: 100%; color: var(--text); }
.gc-stack textarea { resize: vertical; }
.gc-stack input[type=checkbox], .gc-composer input { margin: 0; accent-color: var(--focus); }
.gc-stack fieldset { border: 1px solid var(--divider); border-radius: var(--radius); padding: 8px 12px 10px; margin: 0; }
.gc-checklist { display: grid; gap: 10px; max-height: 220px; overflow: auto; padding-block-start: 2px; }
.gc-sidebar, .gc-drawer, .gc-main { min-height: 0; display: flex; flex-direction: column; }
.gc-sidebar, .gc-drawer { padding: 16px 12px; gap: 14px; background: var(--layer-1); overflow: auto; }
.gc-sidebar { border-inline-end: 1px solid var(--divider); }
.gc-drawer { border-inline-start: 1px solid var(--divider); }
.gc-drawer > form { border-bottom: 1px solid var(--divider); padding-bottom: 16px; }
.gc-rooms { display: flex; flex-direction: column; gap: 4px; }
.gc-root button.gc-room {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  text-align: start;
  padding: 11px;
  background: transparent;
  border-color: transparent;
}
.gc-root button.gc-room[aria-current=true] { background: var(--active); border-color: var(--divider); }
.gc-room small.gc-ellipsis { color: var(--muted); }
.gc-main { overflow: auto; }
.gc-main > * { flex-shrink: 0; }
.gc-header { flex-wrap: nowrap; padding: 10px 16px; border-bottom: 1px solid var(--divider); gap: 8px; }
.gc-header h2 { flex: 0 1 auto; min-width: 60px; max-width: 38%; }
.gc-header > :is(.gc-tag, small) { flex-shrink: 0; white-space: nowrap; }
.gc-header .gc-path { display: block; flex: 0 1 180px; min-width: 68px; max-width: 180px; background: var(--module-bg); border-radius: 99px; border: none; }
.gc-header-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; margin-inline-start: auto; }
.gc-summary-wrap { position: relative; }
.gc-summary-menu {
  position: absolute;
  z-index: 4;
  top: calc(100% + 4px);
  inset-inline-end: 0;
  display: grid;
  min-width: 168px;
  max-width: 260px;
  max-height: min(45vh, 260px);
  overflow: auto;
  padding: 6px;
  border: 1px solid var(--stroke);
  border-radius: var(--radius);
  background: var(--layer-2);
  box-shadow: 0 8px 24px color-mix(in srgb, CanvasText 14%, transparent);
}
.gc-summary-menu button { border: 0; justify-content: flex-start; width: 100%; text-align: start; background: transparent; }
.gc-progress { color: var(--info); padding: 8px 18px; border-bottom: 1px solid var(--divider); }
.gc-announcement {
  border-bottom: 1px solid var(--divider);
  padding: 8px 18px;
  color: var(--secondary);
  background: var(--layer-1);
  align-items: flex-start;
}
.gc-announcement details > div { max-height: 6lh; overflow: auto; white-space: pre-wrap; }
.gc-announcement summary { font-weight: 600; }
.gc-empty { display: flex; flex-direction: column; align-items: center; margin: auto; gap: 14px; padding: 20px; }
.gc-card, .gc-body { padding: 12px; border-radius: var(--radius-lg); background: var(--card-fill); border: 1px solid var(--divider); }
.gc-card .gc-row { gap: 5px; }
.gc-card button { font-size: 12px; padding: 4px 8px; }
.gc-card:hover { background: var(--card-fill-hover); }
.gc-card[data-muted="true"] { border-style: dashed; }
.gc-tag.gc-muted-badge, .gc-root button.gc-muted-toggle[aria-pressed="true"] {
  color: var(--warning);
  border: 1px solid color-mix(in srgb, var(--warning) 45%, var(--stroke));
  background: color-mix(in srgb, var(--warning) 14%, var(--layer-2));
  font-weight: 600;
}
.gc-tag {
  display: inline-block;
  max-width: 100%;
  padding: 2px 7px;
  border-radius: var(--radius-sm);
  color: var(--secondary);
  background: var(--module-bg);
  font-size: 12px;
}
.gc-live { color: var(--success); }
.gc-warn { color: var(--warning); }
.gc-avatar {
  display: grid;
  place-items: center;
  flex: 0 0 32px;
  height: 32px;
  font-size: 15px;
  font-weight: 600;
  border-radius: 50%;
  color: var(--tone);
  background: color-mix(in srgb, var(--tone) 14%, transparent);
}
.gc-avatar[data-tone="blue"] { --tone: var(--info); }
.gc-avatar[data-tone="violet"] { --tone: color-mix(in srgb, var(--info) 55%, var(--danger)); }
.gc-avatar[data-tone="emerald"] { --tone: var(--success); }
.gc-avatar[data-tone="amber"] { --tone: var(--warning); }
.gc-avatar[data-tone="rose"] { --tone: var(--danger); }
.gc-avatar[data-tone="cyan"] { --tone: color-mix(in srgb, var(--info) 55%, var(--success)); }
.gc-history { position: relative; flex: 1 0 120px; }
.gc-stream {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  gap: 18px;
  overflow: auto;
  padding: 22px clamp(12px, 3%, 36px);
  overscroll-behavior: contain;
}
.gc-stream > * { flex-shrink: 0; }
.gc-root .gc-bottom { position: absolute; z-index: 2; bottom: 12px; left: 50%; transform: translateX(-50%); border-radius: 99px; background: var(--paper); box-shadow: 0 4px 14px color-mix(in srgb, CanvasText 14%, transparent); }
.gc-msg-system { align-self: center; border-radius: 18px; background: var(--module-bg); font-size: 12px; color: var(--secondary); padding: 3px 12px; }
.gc-msg-owner { align-self: flex-end; max-width: 82%; }
.gc-msg-owner .gc-body { background: color-mix(in srgb, var(--info) 9%, var(--paper)); border-start-end-radius: 3px; }
.gc-msg-owner .gc-actions { justify-content: flex-end; }
.gc-msg-member { align-self: flex-start; display: flex; align-items: flex-start; gap: 10px; max-width: 96%; }
.gc-msg-member .gc-body { border-start-start-radius: 3px; }
.gc-meta { margin-bottom: 8px; }
.gc-meta-owner { justify-content: flex-end; }
.gc-reason { color: var(--secondary); padding: 8px; border-inline-start: 2px solid var(--stroke); margin-block: 8px; }
.gc-reason, .gc-text { white-space: pre-wrap; }
.gc-text, .gc-markdown { font-size: 14px; line-height: 1.7; }
.gc-markdown, .gc-markdown pre { overflow-x: auto; }
.gc-markdown > :first-child { margin-block-start: 0; }
.gc-markdown > :last-child { margin-block-end: 0; }
.gc-markdown img { max-width: 100%; }
.gc-actions { opacity: 0; transition: opacity 120ms ease; margin-top: 6px; }
.gc-actions button, .gc-chips button, .gc-announcement button { background: transparent; font-size: 12px; padding: 3px 7px; color: var(--secondary); }
:is(.gc-body, .gc-msg-system):is(:hover, :focus-within) .gc-actions { opacity: 1; }
.gc-msg-member:is([data-status="streaming"], [data-status="failed"]) .gc-actions { opacity: 1; }
.gc-actions button.gc-danger { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 40%, var(--stroke)); }
@media (hover: none) { .gc-actions { opacity: 1; } }
.gc-composer {
  margin: 0 16px 16px;
  padding: 10px 12px;
  border: 1px solid var(--stroke);
  border-radius: var(--radius-lg);
  background: var(--layer-2);
  display: grid;
  justify-items: start;
  gap: 8px;
}
.gc-composer > :is(.gc-row, .gc-chips, .gc-editor) { width: 100%; }
.gc-chips { display: flex; flex-wrap: wrap; gap: 6px; max-height: 4.8lh; overflow-y: auto; padding: 2px; }
.gc-chips button { flex-shrink: 0; border-radius: 99px; }
.gc-quote { padding: 6px 10px; color: var(--secondary); background: var(--module-bg); border-inline-start: 2px solid var(--info); }
.gc-editor { position: relative; }
.gc-composer-input {
  field-sizing: content;
  height: auto;
  width: 100%;
  min-block-size: 2.5lh;
  max-block-size: 9lh;
  resize: none;
}
.gc-composer:has(.gc-composer-input:focus-visible) { outline: 2px solid var(--focus); outline-offset: 1px; }
.gc-root .gc-composer-input { display: block; border: none; padding: 4px; font-size: 14px; }
.gc-root .gc-composer-input:focus-visible { outline: none; }
.gc-menu {
  position: absolute;
  z-index: 2;
  bottom: 100%;
  display: grid;
  width: min(260px, 100%);
  max-height: min(35vh, 240px);
  overflow: auto;
  padding: 6px;
  border: 1px solid var(--stroke);
  border-radius: var(--radius);
  background: var(--layer-2);
  box-shadow: 0 6px 24px color-mix(in srgb, CanvasText 12%, transparent);
}
.gc-summary-menu button:focus-visible, .gc-menu button:focus-visible { background: var(--hover); outline-offset: -2px; }
.gc-menu button { border: 0; justify-content: flex-start; }
.gc-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
dialog.gc-dialog {
  margin: auto;
  width: min(460px, 94vw);
  max-height: 88vh;
  overflow: auto;
  border: 1px solid var(--stroke);
  border-radius: var(--radius-lg);
  padding: 20px;
  box-shadow: 0 18px 64px color-mix(in srgb, CanvasText 18%, transparent);
}
dialog.gc-dialog[open] { display: grid; gap: 16px; }
.gc-group { display: grid; gap: 4px; }
.gc-group-title { font-size: 12px; font-weight: 600; color: var(--text); }
.gc-group + .gc-group { padding-top: 6px; border-top: 1px solid var(--divider); }
dialog.gc-dialog, dialog.gc-dialog:modal { overscroll-behavior: contain; }
dialog.gc-dialog::backdrop { overflow: hidden; overscroll-behavior: contain; background: color-mix(in srgb, CanvasText 35%, transparent); backdrop-filter: blur(2px); }
@media (max-width: 920px) {
  .gc-root, .gc-root[data-drawer="true"] { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .gc-sidebar { padding: 8px 12px; gap: 6px; border: none; border-bottom: 1px solid var(--divider); }
  .gc-rooms { flex-direction: row; overflow-x: auto; }
  .gc-root button.gc-room { flex: 0 0 180px; padding: 6px 9px; }
  .gc-drawer { position: absolute; inset: 0 0 0 auto; width: min(100%, 320px); z-index: 3; box-shadow: -8px 0 28px color-mix(in srgb, CanvasText 12%, transparent); }
  .gc-header, .gc-announcement { padding: 8px 12px; }
  .gc-composer { margin: 0 8px 8px; }
}
@media (max-width: 640px) {
  .gc-header { flex-wrap: wrap; }
}
@media (prefers-reduced-motion: reduce) {
  .gc-root *, .gc-dialog *, dialog.gc-dialog::backdrop { animation: none !important; transition: none !important; }
}
`;
