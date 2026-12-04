export const terminalStyles = `
/* ── Fallbacks when DSH UI Primitives are mocked in isolated unit tests ── */
.sessivra-term-fb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 28px;
  padding: 0 10px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l3);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-family: var(--dsw-font-family);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background var(--ds-transition-duration-fast) var(--ds-ease-in-out);
}
.sessivra-term-fb-btn[data-size=md] { min-height: 36px; padding: 0 14px; border-radius: var(--dsw-radius-md, 12px); font-size: 13px; }
.sessivra-term-fb-btn[data-variant=primary] {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
}
.sessivra-term-fb-btn[data-variant=primary]:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
.sessivra-term-fb-btn[data-variant=ghost] { border-color: transparent; }
.sessivra-term-fb-btn:hover:not(:disabled):not([data-variant=primary]) { background: var(--dsw-alias-interactive-bg-hover); }
.sessivra-term-fb-btn:disabled { opacity: 0.45; cursor: not-allowed; }

.sessivra-term-fb-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 7px;
  border-radius: var(--dsw-radius-xs, 4px);
  border: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
}
.sessivra-term-fb-tag[data-tone=neutral] { border-color: transparent; background: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-secondary); }
.sessivra-term-fb-tag[data-tone=info] { border-color: transparent; background: var(--dsw-alias-state-business-tertiary); color: var(--dsw-alias-state-business-primary); }
.sessivra-term-fb-tag[data-tone=success] { border-color: transparent; background: var(--dsw-alias-state-success-tertiary); color: var(--dsw-alias-state-success-primary); }
.sessivra-term-fb-tag[data-tone=warning] { border-color: transparent; background: var(--dsw-alias-state-warn-tertiary); color: var(--dsw-alias-state-warn-label); }
.sessivra-term-fb-tag[data-tone=danger] { border-color: transparent; background: var(--dsw-alias-interactive-bg-hover-danger); color: var(--dsw-alias-state-error-primary); }

.sessivra-term-fb-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  corner-shape: round;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  cursor: pointer;
}
.sessivra-term-fb-pill[data-active=true] {
  background: var(--dsw-alias-button-ghost-active-fill);
  border-color: var(--dsw-alias-button-ghost-active-border);
  color: var(--dsw-alias-label-primary);
}

.sessivra-term-fb-dot {
  display: inline-block;
  border-radius: 50%;
  corner-shape: round;
  flex: none;
  background: var(--dsw-alias-state-idle-primary);
}
.sessivra-term-fb-dot[data-state=done] { background: var(--dsw-alias-state-success-primary); }
.sessivra-term-fb-dot[data-state=warning] { background: var(--dsw-alias-state-warn-primary); }
.sessivra-term-fb-dot[data-state=error] { background: var(--dsw-alias-state-error-primary); }
.sessivra-term-fb-dot[data-state=ongoing] { background: var(--dsw-alias-state-business-primary); }

.sessivra-term-fb-tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-specific-selector);
}
.sessivra-term-fb-tab {
  height: 28px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
}
.sessivra-term-fb-tab[data-selected=true] {
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
}

.sessivra-term-fb-modal-mask {
  box-sizing: border-box;
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px;
  background: var(--dsw-alias-bg-mask-1);
}

/* ── Managed Modal (body-portaled over DSH AppFrame, clamped inside non-fullscreen window) ── */
.sessivra-term-modal-dialog,
.sessivra-term-modal-dialog *,
.sessivra-term-modal-dialog *::before,
.sessivra-term-modal-dialog *::after {
  box-sizing: border-box;
}
[role="dialog"].sessivra-term-modal-dialog {
  width: min(680px, 100%);
  max-height: min(100%, calc(100dvh - max(24px, var(--dsh-frame-overlay-top, 24px)) - 20px));
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 0;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-panel, var(--dsw-radius-lg, 16px));
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-family: var(--dsw-font-family);
}
.sessivra-term-modal-head {
  flex: none;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 16px 12px 22px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
.sessivra-term-modal-head-text {
  min-width: 0;
  flex: 1;
}
.sessivra-term-modal-title {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sessivra-term-modal-desc {
  margin: 2px 0 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.sessivra-term-modal-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.sessivra-term-modal-close:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.sessivra-term-modal-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-padding-block: 12px;
  scrollbar-width: thin;
  scrollbar-color: var(--dsw-alias-border-l3) transparent;
  padding: 14px 22px 16px;
}
@supports not (scrollbar-color: auto) {
  .sessivra-term-modal-body { scrollbar-width: auto; }
  .sessivra-term-modal-body::-webkit-scrollbar { width: 8px; height: 8px; }
  .sessivra-term-modal-body::-webkit-scrollbar-thumb { background: var(--dsw-alias-border-l3); border-radius: 4px; }
  .sessivra-term-modal-body::-webkit-scrollbar-track { background: transparent; }
}
.sessivra-term-modal-live {
  flex: none;
  padding: 0 22px;
  background: var(--dsw-alias-bg-layer-2);
}
.sessivra-term-modal-probe {
  margin: 8px 0 6px;
  word-break: break-word;
}
.sessivra-term-modal-foot {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 12px 22px 14px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
}
.sessivra-term-modal-foot-left {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.sessivra-term-modal-foot-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-inline-start: auto;
}
@property --sessivra-arc-start {
  syntax: "<angle>";
  inherits: false;
  initial-value: 0deg;
}
@property --sessivra-arc-end {
  syntax: "<angle>";
  inherits: false;
  initial-value: 0deg;
}
@property --sessivra-dash-anim {
  syntax: "*";
  inherits: false;
  initial-value: , sessivra-progress-dash 3s ease-in-out infinite;
}
progress.sessivra-term-spinner:indeterminate::-webkit-progress-bar { display: none; background: none; }
progress.sessivra-term-spinner:indeterminate::-webkit-progress-value { display: none; background: none; }
progress.sessivra-term-spinner:indeterminate::-moz-progress-bar { display: none; background: none; }
progress.sessivra-term-spinner:indeterminate::slider-fill { display: none; background: none; }
progress.sessivra-term-spinner:indeterminate {
  --_from: calc(90deg + var(--sessivra-arc-start, 0deg));
  --_to: calc(90deg + var(--sessivra-arc-end, 158deg));
  --size: 16px;
  --thickness: 2px;
  --spinner-color: var(--dsw-alias-state-business-primary, currentColor);
  --track-color: var(--dsw-alias-border-l2, transparent);
  --spinner-duration: 1.2s;
  --_used-spinner-duration: var(--spinner-duration);

  position: relative;
  flex: none;
  width: var(--size);
  height: var(--size);
  margin: 0;
  border-radius: 50%;
  appearance: none;
  background: conic-gradient(
    from var(--_from),
    var(--spinner-color) calc(var(--_to) - var(--_from)),
    transparent 0
  ) var(--track-color);
  animation:
    sessivra-progress-spin var(--_used-spinner-duration) linear infinite
    var(--sessivra-dash-anim, );
}
@supports (background-clip: border-area) {
  progress.sessivra-term-spinner:indeterminate {
    background-clip: border-area;
    border: var(--thickness) solid transparent;
    background-origin: border-box;
  }
}
@supports not (background-clip: border-area) {
  progress.sessivra-term-spinner:indeterminate {
    --clip-boundary: calc(100% - var(--thickness));
    mask-image: radial-gradient(
      farthest-side,
      transparent var(--clip-boundary),
      CanvasText var(--clip-boundary)
    );
    border: 0;
  }
}
@media (forced-colors: active) {
  progress.sessivra-term-spinner:indeterminate {
    forced-color-adjust: none;
    --spinner-color: CanvasText;
    --track-color: Canvas;
  }
}
@media (prefers-reduced-motion: reduce) {
  progress.sessivra-term-spinner:indeterminate {
    --_used-spinner-duration: 6s;
    --sessivra-dash-anim: ;
    --sessivra-arc-end: 158deg;
  }
}
@keyframes sessivra-progress-spin {
  to { rotate: 1turn; }
}
@keyframes sessivra-progress-dash {
  from { --sessivra-arc-start: 0deg; --sessivra-arc-end: 3deg; }
  50% { --sessivra-arc-start: 100deg; --sessivra-arc-end: 358deg; }
  to { --sessivra-arc-start: 360deg; --sessivra-arc-end: 363deg; }
}

/* ── Top-Level Sidebar Page: 终端管理 ── */
.sessivra-term-page {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  border-start-start-radius: var(--dsw-radius-xl, 20px);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: var(--dsw-font-family);
  font-size: var(--dsh-content-font-size, 14px);
  line-height: 1.55;
}
.sessivra-term-page *, .sessivra-term-page *::before, .sessivra-term-page *::after { box-sizing: border-box; }
.sessivra-term-shell { max-width: 1056px; margin: 0 auto; padding: 28px clamp(20px, 4vw, 48px) 48px; }
.sessivra-term-head { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 16px; margin-bottom: 20px; }
.sessivra-term-head h2 { margin: 0; font-size: 20px; font-weight: 600; line-height: 28px; color: var(--dsw-alias-label-primary); }
.sessivra-term-head p { margin: 4px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.sessivra-term-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sessivra-term-toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-bottom: 18px; }
.sessivra-term-banner {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 10px 14px; margin-bottom: 16px;
  border-radius: var(--dsw-radius-md, 12px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-card-fill);
  font-size: 13px;
}
.sessivra-term-banner[data-tone=warn] { background: var(--dsw-alias-state-warn-tertiary); color: var(--dsw-alias-state-warn-label); border-color: transparent; }
.sessivra-term-banner[data-tone=error] { background: var(--dsw-alias-interactive-bg-hover-danger); color: var(--dsw-alias-state-error-primary); border-color: transparent; }

.sessivra-term-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr)); gap: 12px; }
.sessivra-term-card {
  display: flex; flex-direction: column; justify-content: space-between; gap: 12px;
  padding: 16px;
  border-radius: var(--dsw-radius-md, 12px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-card-fill);
  transition: background var(--ds-transition-duration-fast) var(--ds-ease-in-out), border-color var(--ds-transition-duration-fast) var(--ds-ease-in-out);
}
.sessivra-term-card:hover { background: var(--dsw-alias-card-fill-hover); border-color: var(--dsw-alias-border-l3); }
.sessivra-term-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.sessivra-term-card-title { font-size: 14.5px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sessivra-term-card-sub { margin-top: 2px; font-size: 12.5px; color: var(--dsw-alias-label-secondary); font-family: var(--ds-font-family-code); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sessivra-term-card-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.sessivra-term-card-foot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding-top: 8px; border-top: 1px solid var(--dsw-alias-border-l1); }
.sessivra-term-card-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sessivra-term-probe-result { font-size: 12px; color: var(--dsw-alias-label-secondary); padding: 6px 10px; border-radius: var(--dsw-radius-sm, 8px); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); }
.sessivra-term-probe-result[data-ok=true] { color: var(--dsw-alias-state-success-primary); background: var(--dsw-alias-state-success-tertiary); border-color: transparent; }
.sessivra-term-probe-result[data-ok=false] { color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-interactive-bg-hover-danger); border-color: transparent; }

.sessivra-term-form { display: grid; gap: 12px; }
.sessivra-term-grid-2col,
.sessivra-term-policy-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 12px;
}
.sessivra-term-col-full { grid-column: 1 / -1; }
@media (max-width: 520px) {
  .sessivra-term-grid-2col,
  .sessivra-term-policy-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.sessivra-term-section {
  display: grid;
  gap: 10px;
  padding-top: 12px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}
.sessivra-term-adv-toggle {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-family: var(--dsw-font-family);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
}
.sessivra-term-adv-toggle:hover { color: var(--dsw-alias-label-primary); }
.sessivra-term-field { display: grid; gap: 5px; min-width: 0; }
.sessivra-term-field label { font-size: 12.5px; font-weight: 500; color: var(--dsw-alias-label-secondary); }
.sessivra-term-input, .sessivra-term-select, .sessivra-term-textarea {
  width: 100%; min-width: 0;
  height: 34px;
  padding: 0 10px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 0.5px solid var(--dsw-alias-border-l4, var(--dsw-alias-border-l3));
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-family: var(--dsw-font-family);
  font-size: 13px;
  line-height: 20px;
}
.sessivra-term-input[aria-invalid="true"], .sessivra-term-input:user-invalid {
  border-color: var(--dsw-alias-state-error-primary);
}
.sessivra-term-input:focus-visible, .sessivra-term-select:focus-visible, .sessivra-term-textarea:focus-visible {
  outline: none;
  border-color: var(--dsw-alias-state-business-primary);
}
.sessivra-term-input:disabled, .sessivra-term-select:disabled, .sessivra-term-textarea:disabled {
  color: var(--dsw-alias-label-tertiary);
  background: var(--dsw-alias-bg-layer-3);
  cursor: default;
}
.sessivra-term-textarea { height: auto; font-family: var(--ds-font-family-code); font-size: 12px; min-height: 68px; padding: 7px 10px; resize: vertical; }
.sessivra-term-policy-option {
  display: flex; align-items: flex-start; gap: 8px; padding: 9px 11px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-card-fill);
  cursor: pointer; text-align: left;
}
.sessivra-term-policy-option input[type="radio"] {
  accent-color: var(--dsw-alias-button-primary-fill);
  margin: 3px 0 0;
  flex: none;
}
.sessivra-term-policy-option[data-selected=true] {
  border-color: var(--dsw-alias-border-selected);
  background: var(--dsw-alias-bg-layer-1);
}
.sessivra-term-allow-list { display: grid; gap: 6px; max-height: 140px; overflow-y: auto; overscroll-behavior: contain; }
.sessivra-term-allow-item {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 6px 10px; border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base);
  font-size: 12.5px;
}
.sessivra-term-allow-pattern { font-family: var(--ds-font-family-code); color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sessivra-term-btn-danger-confirm {
  border-color: var(--dsw-alias-state-error-primary) !important;
  background: var(--dsw-alias-interactive-bg-hover-danger) !important;
  color: var(--dsw-alias-state-error-primary) !important;
}

/* ── Header Trigger & Workbench Icon Buttons ── */
.sessivra-term-trigger,
.sessivra-term-icon-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-family: var(--dsw-font-family);
  cursor: pointer;
  flex: none;
  transition: background var(--ds-transition-duration-fast) var(--ds-ease-in-out), color var(--ds-transition-duration-fast) var(--ds-ease-in-out);
}
.sessivra-term-trigger:hover,
.sessivra-term-trigger[data-active=true],
.sessivra-term-icon-btn:hover,
.sessivra-term-icon-btn[data-active=true] {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.sessivra-term-icon-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.sessivra-term-trigger[data-busy=true],
.sessivra-term-icon-btn[data-tone=info] {
  color: var(--dsw-alias-state-business-primary);
}
.sessivra-term-icon-btn[data-tone=info][data-active=true] {
  background: var(--dsw-alias-state-business-tertiary);
}
.sessivra-term-trigger[data-approval=true],
.sessivra-term-icon-btn[data-tone=warning] {
  color: var(--dsw-alias-state-warn-label);
}
.sessivra-term-icon-btn[data-tone=warning][data-active=true] {
  background: var(--dsw-alias-state-warn-tertiary);
}
.sessivra-term-trigger-dot {
  position: absolute;
  top: 4px;
  right: 4px;
  display: inline-flex;
  pointer-events: none;
}

/* ── Right-Split Terminal Workbench ── */
.sessivra-term-workbench {
  position: absolute;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  border-left: 0.5px solid var(--dsw-alias-border-l2);
  pointer-events: auto;
  z-index: 3;
  font-family: var(--dsw-font-family);
  font-size: 13px;
}
.sessivra-term-workbench *, .sessivra-term-workbench *::before, .sessivra-term-workbench *::after { box-sizing: border-box; }
.sessivra-term-workbench[data-fullscreen=true] { border-left: 0; z-index: 6; }
.sessivra-term-tabbar {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  height: 36px; padding: 0 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  flex: none;
}
.sessivra-term-tabs-left {
  display: flex; align-items: safe center; gap: 2px;
  flex: 1 1 0; min-inline-size: 0; position: relative;
}
.sessivra-term-tabs-scroll {
  display: flex; align-items: safe center; gap: 4px;
  flex: 0 1 auto; min-inline-size: 0;
  overflow-x: auto; overscroll-behavior-x: contain;
  scrollbar-width: none;
}
@supports not (scrollbar-width: none) {
  .sessivra-term-tabs-scroll::-webkit-scrollbar { display: none; width: 0; height: 0; }
}
.sessivra-term-tab {
  position: relative;
  display: inline-flex; align-items: center; gap: 2px;
  height: 26px; flex: 0 1 auto;
  min-inline-size: 72px; max-inline-size: 168px;
  padding: 0 4px 0 7px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
}
.sessivra-term-tab:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.sessivra-term-tab[data-active=true] {
  min-inline-size: min(124px, 100%);
  background: var(--dsw-alias-card-fill);
  border-color: var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
}
.sessivra-term-tab[data-active=true]::after {
  content: "";
  position: absolute;
  inset: auto 6px -1px;
  border-block-end: 2px solid var(--dsw-alias-label-primary);
  pointer-events: none;
}
.sessivra-term-tab-trigger {
  display: inline-flex; align-items: center; gap: 5px;
  flex: 1 1 auto; min-inline-size: 0; height: 100%;
  padding: 0; border: 0; background: transparent; color: inherit;
  font-family: inherit; font-size: 12px; font-weight: 500; cursor: pointer;
}
.sessivra-term-tab-icon { flex: none; opacity: 0.78; }
.sessivra-term-tab-label { min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sessivra-term-tab-close {
  display: inline-flex; align-items: center; justify-content: center;
  flex: none; width: 18px; height: 18px; padding: 0;
  border: 0; border-radius: var(--dsw-radius-xs, 4px);
  background: transparent; color: inherit; opacity: 0.65; cursor: pointer;
}
.sessivra-term-tab-close:hover { opacity: 1; background: var(--dsw-alias-interactive-bg-hover); }
:where(.sessivra-term-tab-trigger, .sessivra-term-tab-close, .sessivra-term-icon-btn, .sessivra-term-adv-toggle):focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color);
  outline-offset: 1px;
}
.sessivra-term-tabbar-actions { display: flex; align-items: center; gap: 2px; flex: none; }

.sessivra-term-picker-menu {
  position: absolute; left: 0; top: 34px; z-index: 20;
  width: min(300px, calc(100vw - 32px)); max-height: min(340px, calc(100dvh - 120px)); overflow: auto; overscroll-behavior: contain;
  padding: 6px;
  border-radius: var(--dsw-radius-md, 12px);
  border: 1px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 8px 24px var(--dsw-alias-bg-mask-2);
}
.sessivra-term-picker-group { padding: 6px 8px 4px; font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-tertiary); }
.sessivra-term-picker-item {
  display: flex; align-items: center; justify-content: flex-start; gap: 8px;
  width: 100%; padding: 7px 8px; border: 0;
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent; color: var(--dsw-alias-label-primary);
  font-size: 12.5px; text-align: left; cursor: pointer;
}
.sessivra-term-picker-item:hover { background: var(--dsw-alias-interactive-bg-hover); }
.sessivra-term-picker-item-icon {
  display: inline-flex;
  align-items: center;
  flex: none;
  color: var(--dsw-alias-label-secondary);
}
.sessivra-term-picker-item-icon[data-kind="ssh"] { color: var(--dsw-alias-state-business-primary); }
.sessivra-term-picker-item-icon[data-kind="admin"] { color: var(--dsw-alias-state-warn-primary); }
.sessivra-term-picker-item-label {
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sessivra-term-approval {
  padding: 10px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-state-warn-tertiary);
  display: grid; gap: 8px; flex: none;
}
.sessivra-term-approval-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-state-warn-label); }
.sessivra-term-approval-cmd {
  margin: 0; padding: 7px 10px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code);
  font-size: 12px;
  overflow-x: auto; white-space: pre-wrap; word-break: break-all;
}
.sessivra-term-approval-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

.sessivra-term-viewport {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 10px 12px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: var(--dsh-font-family-terminal, var(--ds-font-family-code));
  font-size: var(--dsh-terminal-font-size, 13px);
  line-height: 1.5;
  cursor: text;
  outline: none;
}
.sessivra-term-line { min-height: 1.4em; white-space: pre-wrap; word-break: break-all; }
.sessivra-term-active-line {
  position: relative;
  min-height: 1.4em;
  white-space: pre-wrap;
  word-break: break-all;
}
.sessivra-term-ime-input {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 1px;
  height: 1em;
  opacity: 0;
  padding: 0;
  border: 0;
  resize: none;
  overflow: hidden;
  outline: none;
  background: transparent;
  color: transparent;
  pointer-events: none;
}
.sessivra-term-cursor {
  display: inline;
  white-space: pre-wrap;
}
.sessivra-term-cursor[data-focused=true] {
  background: var(--dsw-alias-label-primary);
  color: var(--dsw-alias-bg-base);
  animation: sessivraTermBlink 1.1s step-end infinite;
}
.sessivra-term-cursor[data-focused=false] {
  box-shadow: inset 0 0 0 1px var(--dsw-alias-label-secondary);
}
@keyframes sessivraTermBlink {
  0%, 50% { background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-base); }
  50.01%, 100% { background: transparent; color: inherit; }
}
.sessivra-term-span { white-space: pre-wrap; }
.sessivra-term-span[data-bold=true] { font-weight: 600; }
.sessivra-term-span[data-dim=true] { opacity: 0.72; }
.sessivra-term-span[data-fg=red] { color: var(--dsw-alias-state-error-primary); }
.sessivra-term-span[data-fg=green] { color: var(--dsw-alias-state-success-primary); }
.sessivra-term-span[data-fg=amber] { color: var(--dsw-alias-state-warn-label); }
.sessivra-term-span[data-fg=blue] { color: var(--dsw-alias-state-business-primary); }
.sessivra-term-span[data-fg=violet] { color: var(--dsw-alias-state-done-primary); }
.sessivra-term-span[data-fg=muted] { color: var(--dsw-alias-label-tertiary); }

/* ── Native DSH @xterm/xterm Screen & Contrast-Aware Cursor (Tokens Only) ── */
.sessivra-term-xterm-screen {
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  padding: 8px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-size: var(--dsh-terminal-font-size, 13px);
}
.sessivra-term-xterm-screen[hidden] { display: none !important; }
.sessivra-term-xterm-screen .xterm {
  cursor: text;
  -webkit-user-select: none;
  user-select: none;
  position: relative;
  height: 100%;
}
.sessivra-term-xterm-screen .xterm.focus,
.sessivra-term-xterm-screen .xterm:focus {
  outline: none;
}
.sessivra-term-xterm-screen .xterm .xterm-helpers {
  z-index: 5;
  position: absolute;
  top: 0;
}
.sessivra-term-xterm-screen .xterm .xterm-helper-textarea {
  opacity: 0;
  z-index: -5;
  white-space: nowrap;
  resize: none;
  border: 0;
  width: 0;
  height: 0;
  margin: 0;
  padding: 0;
  position: absolute;
  top: 0;
  left: -9999em;
  overflow: hidden;
}
.sessivra-term-xterm-screen .xterm .composition-view {
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
  z-index: 1;
  background: var(--dsw-alias-bg-base);
  display: none;
  position: absolute;
}
.sessivra-term-xterm-screen .xterm .composition-view.active {
  display: block;
}
.sessivra-term-xterm-screen .xterm .xterm-viewport {
  cursor: default;
  background-color: var(--dsw-alias-bg-base);
  position: absolute;
  inset: 0;
  overflow-y: scroll;
  scrollbar-width: thin;
}
.sessivra-term-xterm-screen .xterm .xterm-screen {
  position: relative;
}
.sessivra-term-xterm-screen .xterm .xterm-screen canvas {
  position: absolute;
  top: 0;
  left: 0;
}
.sessivra-term-xterm-screen .xterm-char-measure-element {
  visibility: hidden;
  line-height: normal;
  display: inline-block;
  position: absolute;
  top: 0;
  left: -9999em;
}
.sessivra-term-xterm-screen .xterm.enable-mouse-events { cursor: default; }
.sessivra-term-xterm-screen .xterm.xterm-cursor-pointer,
.sessivra-term-xterm-screen .xterm .xterm-cursor-pointer { cursor: pointer; }
.sessivra-term-xterm-screen .xterm.column-select.focus { cursor: crosshair; }
.sessivra-term-xterm-screen .xterm .xterm-accessibility:not(.debug),
.sessivra-term-xterm-screen .xterm .xterm-message {
  z-index: 10;
  color: transparent;
  pointer-events: none;
  position: absolute;
  inset: 0;
}
.sessivra-term-xterm-screen .xterm .xterm-accessibility-tree:not(.debug) ::selection { color: transparent; }
.sessivra-term-xterm-screen .xterm .xterm-accessibility-tree {
  user-select: text;
  white-space: pre;
  font-family: var(--dsh-font-family-terminal, var(--ds-font-family-code));
}
.sessivra-term-xterm-screen .xterm .xterm-accessibility-tree > div {
  transform-origin: 0;
  width: fit-content;
}
.sessivra-term-xterm-screen .xterm .live-region {
  width: 1px;
  height: 1px;
  position: absolute;
  left: -9999px;
  overflow: hidden;
}
.sessivra-term-xterm-screen .xterm-dim { opacity: 1 !important; }
.sessivra-term-xterm-screen .xterm-underline-1 { text-decoration: underline; }
.sessivra-term-xterm-screen .xterm-underline-2 { text-decoration: underline double; }
.sessivra-term-xterm-screen .xterm-underline-3 { text-decoration: underline wavy; }
.sessivra-term-xterm-screen .xterm-underline-4 { text-decoration: underline dotted; }
.sessivra-term-xterm-screen .xterm-underline-5 { text-decoration: underline dashed; }
.sessivra-term-xterm-screen .xterm-overline { text-decoration: overline; }
.sessivra-term-xterm-screen .xterm-strikethrough { text-decoration: line-through; }
.sessivra-term-xterm-screen .xterm-screen .xterm-decoration-container .xterm-decoration {
  z-index: 6;
  position: absolute;
}
.sessivra-term-xterm-screen .xterm-screen .xterm-decoration-container .xterm-decoration.xterm-decoration-top-layer {
  z-index: 7;
}
.sessivra-term-xterm-screen .xterm-decoration-overview-ruler {
  z-index: 8;
  pointer-events: none;
  position: absolute;
  top: 0;
  right: 0;
}
.sessivra-term-xterm-screen .xterm-decoration-top { z-index: 2; position: relative; }
.sessivra-term-xterm-screen .xterm .xterm-scrollable-element > .scrollbar { cursor: default; }
.sessivra-term-xterm-screen .xterm .xterm-scrollable-element > .scrollbar > .scra { cursor: pointer; font-size: 11px !important; }
.sessivra-term-xterm-screen .xterm .xterm-scrollable-element > .visible { opacity: 1; z-index: 11; background: 0 0; transition: opacity .1s linear; }
.sessivra-term-xterm-screen .xterm .xterm-scrollable-element > .invisible { opacity: 0; pointer-events: none; }
.sessivra-term-xterm-screen .xterm .xterm-scrollable-element > .invisible.fade { transition: opacity .8s linear; }
.sessivra-term-xterm-screen .xterm .xterm-scrollable-element > .shadow { display: none; position: absolute; }
.sessivra-term-xterm-screen .xterm-cursor { opacity: 1; }
.sessivra-term-xterm-screen .xterm .xterm-rows .xterm-cursor.xterm-cursor-block {
  background-color: var(--terminal-cursor);
  color: var(--terminal-cursor-accent);
}
.sessivra-term-xterm-screen .xterm .xterm-rows .xterm-cursor.xterm-cursor-block:not(.xterm-cursor-blink) {
  background-color: var(--terminal-cursor) !important;
  color: var(--terminal-cursor-accent) !important;
}
.sessivra-term-xterm-screen .xterm .xterm-rows .xterm-cursor.xterm-cursor-outline { outline-color: var(--terminal-cursor); }
.sessivra-term-xterm-screen .xterm .xterm-rows .xterm-cursor.xterm-cursor-bar { box-shadow: 1px 0 0 var(--terminal-cursor) inset; }
.sessivra-term-xterm-screen .xterm .xterm-rows .xterm-cursor.xterm-cursor-underline { border-bottom-color: var(--terminal-cursor); }
.sessivra-term-xterm-screen .xterm .xterm-rows.xterm-focus .xterm-cursor.xterm-cursor-block.xterm-cursor-blink {
  animation: sessivra-term-cursor-blink 1s step-end infinite;
}
@keyframes sessivra-term-cursor-blink {
  0% { background-color: var(--terminal-cursor); color: var(--terminal-cursor-accent); }
  50% { background-color: var(--terminal-cursor-cell-background); color: var(--terminal-cursor-cell-foreground); }
}

.sessivra-term-empty {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; padding: 24px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 13px;
}
.sessivra-term-hero-pill {
  position: absolute; top: 10px; right: 12px; z-index: 4; pointer-events: auto;
}

.sessivra-term-icon-btn-sm {
  width: 22px;
  height: 22px;
  border-radius: var(--dsw-radius-xs, 4px);
}
.sessivra-term-screen-stage {
  flex: 1 1 0;
  min-height: 110px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* ── Waiting-Input Banner & Open Error Notice ── */
.sessivra-term-waiting-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-state-warn-tertiary);
  color: var(--dsw-alias-state-warn-label);
  font-size: 12px;
  flex: none;
}
.sessivra-term-waiting-text {
  display: flex;
  align-items: center;
  gap: 6px;
  min-inline-size: 0;
  flex: 1 1 0;
  overflow: hidden;
}
.sessivra-term-waiting-icon {
  display: inline-flex;
  align-items: center;
  flex: none;
  color: var(--dsw-alias-state-warn-primary);
}
.sessivra-term-waiting-prompt {
  flex: 0 0 auto;
  max-inline-size: min(260px, 58%);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 6px;
  border-radius: var(--dsw-radius-xs, 4px);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code);
  font-size: 11.5px;
}
.sessivra-term-waiting-hint {
  flex: 1 1 0;
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sessivra-term-open-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-state-error-tertiary);
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  flex: none;
}

/* ── M2: 26px Monitor Bar & Top Processes Popover ── */
.sessivra-term-monitor-bar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 26px;
  padding: 0 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  flex: none;
}
.sessivra-term-monitor-metrics {
  container-type: inline-size;
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 0;
  min-inline-size: 0;
  overflow: hidden;
  white-space: nowrap;
}
.sessivra-term-metric {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  color: var(--dsw-alias-label-secondary);
}
.sessivra-term-metric-net {
  min-inline-size: 0;
  flex: 0 1 auto;
}
.sessivra-term-metric-net .sessivra-term-metric-v {
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sessivra-term-mem-short {
  display: none;
  user-select: none;
}
@container (inline-size < 460px) {
  .sessivra-term-mem-long {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .sessivra-term-mem-short {
    display: inline;
  }
}
@container (inline-size < 300px) {
  .sessivra-term-metric-bar {
    display: none;
  }
}
.sessivra-term-metric[data-warn=true] .sessivra-term-metric-v {
  color: var(--dsw-alias-state-warn-label);
}
.sessivra-term-metric[data-warn=true] .sessivra-term-metric-fill {
  background: var(--dsw-alias-state-warn-primary);
}
.sessivra-term-metric-k {
  color: var(--dsw-alias-label-tertiary);
  font-weight: 600;
  font-size: 10.5px;
}
.sessivra-term-metric-v {
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code);
}
.sessivra-term-metric-bar {
  display: inline-block;
  width: 24px;
  height: 6px;
  flex: none;
  border-radius: 3px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-2);
  overflow: hidden;
}
.sessivra-term-metric-fill {
  display: block;
  height: 100%;
  background: var(--dsw-alias-state-business-primary);
  transition: width 0.25s ease;
}
.sessivra-term-monitor-placeholder {
  color: var(--dsw-alias-label-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
}
.sessivra-term-monitor-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
}
.sessivra-term-top-popover {
  position: absolute;
  top: 28px;
  right: 8px;
  z-index: 25;
  width: min(368px, calc(100% - 16px));
  max-height: 240px;
  display: flex;
  flex-direction: column;
  border-radius: var(--dsw-radius-md, 10px);
  border: 1px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 8px 24px var(--dsw-alias-bg-mask-2);
  overflow: hidden;
}
.sessivra-term-top-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.sessivra-term-top-empty {
  padding: 16px;
  text-align: center;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.sessivra-term-top-table-wrap {
  overflow: auto;
  max-height: 196px;
}
.sessivra-term-top-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}
.sessivra-term-top-table thead {
  position: sticky;
  inset-block-start: 0;
  z-index: 1;
  background: var(--dsw-alias-bg-layer-2);
}
.sessivra-term-top-table th,
.sessivra-term-top-table td {
  padding: 4px 6px;
  text-align: left;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 400;
}
.sessivra-term-top-table thead th {
  font-weight: 600;
  color: var(--dsw-alias-label-tertiary);
}
.sessivra-term-top-table td:first-child,
.sessivra-term-top-table th:first-child { width: 72px; }
.sessivra-term-top-table td:nth-child(3),
.sessivra-term-top-table th:nth-child(3),
.sessivra-term-top-table td:nth-child(4),
.sessivra-term-top-table th:nth-child(4) { width: 54px; text-align: right; }

/* ── M2: Collapsible Bottom File Manager Drawer ── */
.sessivra-term-files-drawer {
  display: flex;
  flex-direction: column;
  min-height: 150px;
  background: var(--dsw-alias-bg-base);
  border-top: 1px solid var(--dsw-alias-border-l2);
  flex: none;
}
.sessivra-term-files-resizer {
  height: 5px;
  cursor: ns-resize;
  flex: none;
  background: transparent;
}
.sessivra-term-files-resizer:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.sessivra-term-files-toolbar {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px 5px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  flex: none;
}
.sessivra-term-files-path-form {
  flex: 1 1 0;
  min-inline-size: 0;
}
.sessivra-term-files-path-input {
  height: 24px;
  padding: 2px 7px;
  font-family: var(--ds-font-family-code);
  font-size: 11.5px;
}
.sessivra-term-files-inline-create {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  flex: none;
}
.sessivra-term-files-error {
  padding: 4px 10px;
  background: var(--dsw-alias-state-error-tertiary);
  color: var(--dsw-alias-state-error-primary);
  font-size: 11.5px;
  flex: none;
}
.sessivra-term-files-table-wrap {
  flex: 1 1 0;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
}
.sessivra-term-files-empty {
  padding: 18px;
  text-align: center;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.sessivra-term-files-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 12px;
}
.sessivra-term-files-table thead {
  position: sticky;
  inset-block-start: 0;
  z-index: 1;
  background: var(--dsw-alias-bg-layer-1);
}
.sessivra-term-files-table thead th {
  padding: 4px 8px;
  text-align: left;
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-tertiary);
  border-bottom: 1px solid var(--dsw-alias-border-l2);
}
.sessivra-term-files-table tbody th,
.sessivra-term-files-table tbody td {
  padding: 3px 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  font-weight: 400;
  vertical-align: middle;
}
.sessivra-term-files-table tbody tr:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.sessivra-term-files-name-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-inline-size: 0;
  padding: 1px 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.sessivra-term-files-entry-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  color: var(--dsw-alias-label-tertiary);
}
.sessivra-term-files-entry-icon[data-kind=dir] {
  color: var(--dsw-alias-state-business-primary);
}
.sessivra-term-filename {
  display: flex;
  min-inline-size: 0;
  white-space: nowrap;
}
.sessivra-term-filename > span {
  overflow: hidden;
  text-overflow: ellipsis;
}
.sessivra-term-files-size {
  font-family: var(--ds-font-family-code);
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.sessivra-term-files-row-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
}
.sessivra-term-file-editor-area {
  min-height: 260px;
  max-height: 55vh;
  font-family: var(--ds-font-family-code);
  font-size: 12px;
  line-height: 1.5;
}
`;
