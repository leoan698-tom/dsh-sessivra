export const docPaneStyles = `
.sessivra-doc-pane{position:absolute;box-sizing:border-box;display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);border-left:1px solid var(--dsw-alias-border-l2,#e5e7eb);pointer-events:auto;z-index:3;font-size:14px;line-height:1.65}
.sessivra-doc-pane[data-fullscreen=true]{border-left:0;z-index:6}
.sessivra-doc-topbar{display:flex;align-items:center;justify-content:space-between;gap:8px;height:44px;padding:0 12px;border-bottom:1px solid var(--dsw-alias-border-l2,#e5e7eb);flex:none;background:var(--dsw-alias-bg-layer-1,#fff)}
.sessivra-doc-topbar-left{display:flex;align-items:center;gap:6px;min-width:0;flex:1}
.sessivra-doc-topbar-right{display:flex;align-items:center;gap:4px;flex:none}
.sessivra-doc-switcher{display:inline-flex;align-items:center;gap:6px;max-width:100%;min-width:0;padding:4px 8px;border:0;border-radius:6px;background:transparent;color:inherit;font-size:13px;font-weight:600;cursor:pointer;text-align:left}
.sessivra-doc-switcher:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sessivra-doc-switcher-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sessivra-doc-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:7px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap}
.sessivra-doc-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sessivra-doc-btn-primary{background:var(--dsw-focus-ring-color,#2563eb);border-color:var(--dsw-focus-ring-color,#2563eb);color:#fff;font-weight:600}
.sessivra-doc-btn-primary:hover:not(:disabled){background:#1d4ed8;border-color:#1d4ed8}
.sessivra-doc-btn:disabled,.sessivra-doc-icon-btn:disabled,.sessivra-doc-icon-pill:disabled{opacity:.4;cursor:not-allowed}
.sessivra-doc-btn[data-active=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(59,130,246,.12));border-color:var(--dsw-focus-ring-color,#3b82f6)}
.sessivra-doc-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);cursor:pointer;position:relative;flex:none}
.sessivra-doc-icon-btn:hover,.sessivra-doc-icon-btn[data-active=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1f2328)}
.sessivra-doc-icon-btn[data-active=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(59,130,246,.12));color:var(--dsw-focus-ring-color,#2563eb)}
.sessivra-doc-icon-pill{display:inline-flex;align-items:center;justify-content:center;gap:3px;height:28px;padding:0 7px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:7px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap;flex:none}
.sessivra-doc-icon-pill:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sessivra-doc-icon-pill[data-active=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(59,130,246,.12));border-color:var(--dsw-focus-ring-color,#3b82f6);color:var(--dsw-focus-ring-color,#2563eb)}
.sessivra-doc-empty-btn{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;padding:0;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.05)}
.sessivra-doc-empty-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(59,130,246,.08));border-color:var(--dsw-focus-ring-color,#3b82f6);color:var(--dsw-focus-ring-color,#2563eb)}
.sessivra-doc-tooltip{position:fixed;z-index:1200;max-width:min(50vw,calc(100vw - 24px));padding:4px 8px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-tooltip-bg,#1f2328);color:var(--dsw-static-neutral-bluish-00,#fff);font-size:12px;line-height:18px;font-weight:500;white-space:nowrap;pointer-events:none;box-shadow:0 4px 14px rgba(0,0,0,.18)}
.sessivra-doc-badge{display:inline-flex;align-items:center;justify-content:center;min-width:15px;height:15px;padding:0 4px;border-radius:999px;background:#f59e0b;color:#fff;font-size:10px;font-weight:600;line-height:1}
.sessivra-doc-banner{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 14px;font-size:12px;border-bottom:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:var(--dsw-alias-bg-layer-2,#f9fafb)}
.sessivra-doc-banner[data-tone=error]{background:rgba(239,68,68,.1);color:#b91c1c}
.sessivra-doc-body{display:flex;flex:1;min-height:0;min-width:0;position:relative;overflow:hidden}
.sessivra-doc-scroll{flex:1;min-width:0;min-height:0;overflow:auto;padding:24px 28px 88px 36px;position:relative}
.sessivra-doc-page{max-width:740px;margin:0 auto}
.sessivra-doc-outline{width:204px;flex:none;border-right:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:var(--dsw-alias-bg-layer-2,#fafafa);display:flex;flex-direction:column;min-height:0;overflow:hidden}
.sessivra-doc-outline-head{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l2,#e5e7eb);font-size:12px;font-weight:600}
.sessivra-doc-outline-list{flex:1;overflow:auto;padding:8px 6px;display:flex;flex-direction:column;gap:2px}
.sessivra-doc-outline-item{display:block;width:100%;text-align:left;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#4b5563);font-size:12px;line-height:1.45;padding:5px 8px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sessivra-doc-outline-item:hover,.sessivra-doc-outline-item[data-active=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#1f2328);font-weight:500}
.sessivra-doc-ai-gutter{position:absolute;left:-28px;top:4px;z-index:4}
.sessivra-doc-ai-handle{width:24px;height:24px;padding:0;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#64748b);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;opacity:0;transition:opacity .12s ease,background .12s ease,color .12s ease}
.sessivra-doc-block:hover .sessivra-doc-ai-handle,.sessivra-doc-block:focus-within .sessivra-doc-ai-handle,.sessivra-doc-ai-handle[aria-expanded=true]{opacity:1}
.sessivra-doc-ai-handle:hover,.sessivra-doc-ai-handle[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(59,130,246,.1));color:var(--dsw-focus-ring-color,#2563eb);border-color:var(--dsw-alias-border-l2,#dbeafe)}
.sessivra-doc-ai-menu{position:absolute;left:0;top:28px;min-width:196px;padding:5px;border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#e5e7eb);box-shadow:0 8px 24px rgba(0,0,0,.14);display:flex;flex-direction:column;gap:2px;z-index:9}
.sessivra-doc-ai-menu-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;text-align:left;border:0;border-radius:7px;padding:6px 10px;background:transparent;color:var(--dsw-alias-label-primary,#1f2328);font-size:12.5px;cursor:pointer;white-space:nowrap}
.sessivra-doc-ai-menu-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.sessivra-doc-ai-menu-sep{height:1px;background:var(--dsw-alias-border-l2,#e5e7eb);margin:3px 4px}
.sessivra-doc-diagram{margin:12px 0;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:10px;background:var(--dsw-alias-bg-layer-2,#fafbfc);overflow:hidden}
.sessivra-doc-diagram-head{display:flex;align-items:center;justify-content:space-between;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l2,#e5e7eb);font-size:11.5px;color:var(--dsw-alias-label-secondary,#6b7280)}
.sessivra-doc-diagram-canvas{padding:14px 12px;overflow-x:auto}
.sessivra-doc-figure{margin:12px 0;padding:10px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:10px;background:var(--dsw-alias-bg-layer-2,#fafbfc);text-align:center}
.sessivra-doc-figure img{max-width:100%;max-height:420px;border-radius:6px;display:block;margin:0 auto}
.sessivra-doc-figure figcaption{margin-top:6px;font-size:12px;color:var(--dsw-alias-label-secondary,#6b7280)}
.sessivra-doc-tabs{display:flex;align-items:center;gap:4px;padding:4px 12px;border-bottom:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:var(--dsw-alias-bg-layer-2,#fafafa);overflow-x:auto;flex:none}
.sessivra-doc-tab{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap}
.sessivra-doc-tab:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1f2328)}
.sessivra-doc-tab[data-active=true]{background:var(--dsw-alias-bg-layer-1,#fff);border-color:var(--dsw-alias-border-l2,#e5e7eb);color:var(--dsw-alias-label-primary,#1f2328);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.sessivra-doc-tab-trigger{display:inline-flex;align-items:center;gap:5px;border:0;background:transparent;color:inherit;font:inherit;padding:0;cursor:pointer}
.sessivra-doc-tab-close{border:0;background:transparent;color:inherit;opacity:.6;cursor:pointer;padding:0 2px;font-size:12px;line-height:1}
.sessivra-doc-tab-close:hover{opacity:1}
.sessivra-doc-inspector-tabs{display:flex;border-bottom:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:var(--dsw-alias-bg-layer-1,#fff);flex:none}
.sessivra-doc-inspector-tab{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:34px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);font-size:12px;font-weight:500;cursor:pointer}
.sessivra-doc-inspector-tab[data-active=true]{color:var(--dsw-alias-label-primary,#1f2328);border-bottom-color:var(--dsw-focus-ring-color,#3b82f6);font-weight:600}
.sessivra-doc-diff-del{background:rgba(239,68,68,.15);color:#b91c1c;text-decoration:line-through;padding:1px 4px;border-radius:3px;word-break:break-word}
.sessivra-doc-diff-ins{background:rgba(34,197,94,.16);color:#15803d;padding:1px 4px;border-radius:3px;word-break:break-word}
.sessivra-doc-sug-inline{margin:6px 4px 2px;padding:8px 10px;border-radius:8px;border:1px dashed rgba(34,197,94,.55);background:rgba(34,197,94,.06);font-size:12.5px}
.sessivra-doc-sug-actions{display:flex;align-items:center;gap:6px;margin-top:8px}
.sessivra-doc-btn-accept{border-color:rgba(22,163,74,.4);color:#15803d;background:rgba(34,197,94,.08)}
.sessivra-doc-btn-accept:hover{background:rgba(34,197,94,.18)}
.sessivra-doc-btn-reject{border-color:rgba(220,38,38,.35);color:#b91c1c;background:rgba(239,68,68,.06)}
.sessivra-doc-btn-reject:hover{background:rgba(239,68,68,.15)}
.sessivra-doc-history-diff{margin-top:8px;max-height:220px;overflow:auto;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:6px;background:var(--dsw-alias-bg-layer-2,#f9fafb);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.5}
.sessivra-doc-diff-line{padding:1px 6px;white-space:pre-wrap;word-break:break-all}
.sessivra-doc-diff-line[data-kind=added]{background:rgba(34,197,94,.16);color:#15803d}
.sessivra-doc-diff-line[data-kind=removed]{background:rgba(239,68,68,.14);color:#b91c1c}
.sessivra-doc-title-input{width:100%;border:0;outline:0;background:transparent;color:inherit;font-size:22px;font-weight:700;line-height:1.35;margin:0 0 14px;padding:2px 0}
.sessivra-doc-meta{display:flex;align-items:center;gap:10px;font-size:11px;color:var(--dsw-alias-label-secondary,#6b7280);margin-bottom:18px;flex-wrap:wrap}
.sessivra-doc-block{position:relative;margin:8px 0;border-radius:6px;transition:background .12s ease}
.sessivra-doc-block[data-editable=true]:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.025))}
.sessivra-doc-block-actions{position:absolute;top:2px;right:4px;display:none;gap:2px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:6px;padding:2px;box-shadow:0 2px 6px rgba(0,0,0,.08);z-index:2}
.sessivra-doc-block:hover>.sessivra-doc-block-actions,.sessivra-doc-block:focus-within>.sessivra-doc-block-actions{display:flex}
.sessivra-doc-block-btn{border:0;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);width:22px;height:22px;border-radius:4px;cursor:pointer;font-size:11px;display:inline-flex;align-items:center;justify-content:center}
.sessivra-doc-block-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#1f2328)}
.sessivra-doc-h1{font-size:20px;font-weight:700;margin:14px 0 6px;padding:2px 4px;line-height:1.35}
.sessivra-doc-h2{font-size:17px;font-weight:650;margin:14px 0 6px;padding:2px 4px;line-height:1.4}
.sessivra-doc-h3{font-size:15px;font-weight:600;margin:10px 0 4px;padding:2px 4px}
.sessivra-doc-h4{font-size:14px;font-weight:600;margin:8px 0 4px;padding:2px 4px}
.sessivra-doc-p{margin:6px 0;padding:3px 4px;white-space:pre-wrap;word-break:break-word}
.sessivra-doc-quote{margin:8px 0;padding:6px 14px;border-left:3px solid var(--dsw-alias-border-l2,#d1d5db);color:var(--dsw-alias-label-secondary,#4b5563);white-space:pre-wrap}
.sessivra-doc-code{margin:10px 0;padding:12px 14px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l2,#e5e7eb);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;overflow-x:auto;white-space:pre}
.sessivra-doc-inline-code{background:var(--dsw-alias-bg-layer-2,#f3f4f6);padding:1px 5px;border-radius:4px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:0.88em}
.sessivra-doc-list{margin:6px 0;padding-left:22px}
.sessivra-doc-list[data-checklist=true]{list-style:none;padding-left:4px}
.sessivra-doc-list li{margin:4px 0;line-height:1.6}
.sessivra-doc-check-row{display:flex;align-items:flex-start;gap:8px}
.sessivra-doc-check-row input[type=checkbox]{margin-top:5px;cursor:pointer}
.sessivra-doc-table-wrap{overflow-x:auto;margin:12px 0;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:8px}
.sessivra-doc-table{width:100%;border-collapse:collapse;font-size:13px}
.sessivra-doc-table th,.sessivra-doc-table td{border-bottom:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-right:1px solid var(--dsw-alias-border-l2,#e5e7eb);padding:8px 10px;text-align:left;vertical-align:top;min-width:88px}
.sessivra-doc-table td{height:36px}
.sessivra-doc-cell-spacer{display:inline-block;min-height:20px;width:100%;vertical-align:middle}
.sessivra-doc-block[data-editable=true] .sessivra-doc-table td[data-empty=true]:hover .sessivra-doc-cell-spacer::after{content:'点击填写';color:var(--dsw-alias-label-secondary,#9ca3af);font-size:11.5px;opacity:.75}
.sessivra-doc-table th:last-child,.sessivra-doc-table td:last-child{border-right:0}
.sessivra-doc-table tr:last-child td{border-bottom:0}
.sessivra-doc-table th{background:var(--dsw-alias-bg-layer-2,#f8fafc);font-weight:600}
.sessivra-doc-table-controls{display:flex;gap:6px;padding:4px 8px;border-top:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:var(--dsw-alias-bg-layer-2,#f8fafc)}
.sessivra-doc-edit-input{width:100%;box-sizing:border-box;border:1px solid var(--dsw-focus-ring-color,#3b82f6);border-radius:6px;padding:6px 8px;background:var(--dsw-alias-bg-layer-1,#fff);color:inherit;font:inherit;line-height:inherit;resize:vertical;outline:0}
.sessivra-doc-source-area{width:100%;min-height:420px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:8px;padding:14px;background:var(--dsw-alias-bg-layer-2,#f9fafb);color:inherit;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.65;resize:vertical;outline:0}
.sessivra-doc-source-area:focus{border-color:var(--dsw-focus-ring-color,#3b82f6)}
.sessivra-doc-mark{background:rgba(250,204,21,.42);color:inherit;border-bottom:2px solid #eab308;border-radius:2px;padding:0 1px;cursor:pointer;transition:background .12s ease}
.sessivra-doc-mark:hover,.sessivra-doc-mark[data-selected=true]{background:rgba(250,204,21,.75)}
.sessivra-doc-comments{width:276px;flex:none;border-left:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:var(--dsw-alias-bg-layer-2,#fafafa);display:flex;flex-direction:column;min-height:0;overflow:hidden}
.sessivra-doc-comments-head{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l2,#e5e7eb);font-size:12px;font-weight:600}
.sessivra-doc-comments-list{flex:1;overflow:auto;padding:10px;display:flex;flex-direction:column;gap:10px}
.sessivra-doc-card{background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:12px;padding:10px 12px;box-shadow:0 2px 10px rgba(0,0,0,.04);transition:border-color .12s ease,box-shadow .12s ease}
.sessivra-doc-card[data-selected=true]{border-color:#eab308;box-shadow:0 4px 14px rgba(234,179,8,.16)}
.sessivra-doc-card[data-resolved=true]{opacity:.72}
.sessivra-doc-card-head{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px}
.sessivra-doc-card-author{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600}
.sessivra-doc-avatar{width:20px;height:20px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:#fff;background:#d97706}
.sessivra-doc-avatar[data-author=user]{background:#2563eb}
.sessivra-doc-card-time{font-size:11px;font-weight:400;color:var(--dsw-alias-label-secondary,#6b7280)}
.sessivra-doc-card-quote{font-size:11.5px;color:var(--dsw-alias-label-secondary,#6b7280);background:rgba(250,204,21,.22);border-left:2px solid #eab308;padding:3px 7px;border-radius:4px;margin-bottom:7px;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.sessivra-doc-card-body{font-size:12.5px;line-height:1.55;white-space:pre-wrap;word-break:break-word}
.sessivra-doc-replies{margin-top:8px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l2,#f1f5f9);display:flex;flex-direction:column;gap:6px}
.sessivra-doc-reply{font-size:12px;line-height:1.5}
.sessivra-doc-reply-meta{display:flex;align-items:center;gap:6px;font-weight:600;margin-bottom:2px}
.sessivra-doc-reply-box{margin-top:8px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:10px;padding:7px 8px;background:var(--dsw-alias-bg-layer-2,#f9fafb)}
.sessivra-doc-reply-box textarea{width:100%;box-sizing:border-box;border:0;outline:0;background:transparent;color:inherit;font:inherit;font-size:12px;resize:none;min-height:36px}
.sessivra-doc-reply-foot{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:4px}
.sessivra-doc-send-toggle{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--dsw-alias-label-secondary,#4b5563);cursor:pointer;user-select:none}
.sessivra-doc-send-btn{width:24px;height:24px;border:0;border-radius:999px;background:var(--dsw-alias-label-primary,#1f2328);color:var(--dsw-alias-bg-layer-1,#fff);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;font-size:12px}
.sessivra-doc-send-btn:disabled{opacity:.35;cursor:not-allowed}
.sessivra-doc-toolbar{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);max-width:calc(100% - 20px);overflow-x:auto;display:flex;align-items:center;gap:2px;padding:4px 6px;border-radius:12px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#e5e7eb);box-shadow:0 6px 22px rgba(0,0,0,.12);z-index:5}
.sessivra-doc-tool-btn{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-primary,#1f2328);font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap;flex:none}
.sessivra-doc-tool-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-focus-ring-color,#2563eb)}
.sessivra-doc-tool-sep{width:1px;height:16px;background:var(--dsw-alias-border-l2,#e5e7eb);margin:0 3px}
.sessivra-doc-selection-bar{position:absolute;z-index:6;display:flex;align-items:center;gap:4px;padding:4px 6px;border-radius:9px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#e5e7eb);box-shadow:0 4px 16px rgba(0,0,0,.14)}
.sessivra-doc-composer-pop{position:absolute;bottom:56px;left:50%;transform:translateX(-50%);width:min(420px,calc(100% - 28px));background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:12px;padding:12px;box-shadow:0 8px 28px rgba(0,0,0,.16);z-index:7}
.sessivra-doc-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;height:100%;padding:28px;text-align:center;color:var(--dsw-alias-label-secondary,#6b7280)}
.sessivra-doc-modal-backdrop{position:absolute;inset:0;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;z-index:10;padding:16px}
.sessivra-doc-modal{width:min(420px,100%);max-height:80%;display:flex;flex-direction:column;gap:10px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:12px;padding:14px;box-shadow:0 10px 32px rgba(0,0,0,.22)}
.sessivra-doc-file-list{overflow:auto;max-height:220px;display:flex;flex-direction:column;gap:4px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:8px;padding:6px}
.sessivra-doc-file-item{text-align:left;padding:6px 8px;border:0;border-radius:6px;background:transparent;color:inherit;cursor:pointer;font-size:12px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.sessivra-doc-file-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.sessivra-doc-header-trigger{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);font-size:12px;font-weight:500;cursor:pointer}
.sessivra-doc-header-trigger:hover,.sessivra-doc-header-trigger[data-active=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#1f2328)}
.sessivra-doc-pending-pill{display:inline-block;font-size:10px;padding:1px 6px;border-radius:999px;background:rgba(59,130,246,.12);color:#2563eb;font-weight:600}
.sessivra-sheet-page{display:flex;flex-direction:column;gap:10px;min-width:0}
.sessivra-sheet-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 8px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:8px;background:var(--dsw-alias-bg-layer-2,#f8fafc)}
.sessivra-sheet-ref-badge{display:inline-flex;align-items:center;justify-content:center;min-width:44px;height:26px;padding:0 7px;border-radius:6px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#d1d5db);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;font-weight:600}
.sessivra-sheet-fx{font-style:italic;font-weight:700;font-size:12px;color:var(--dsw-alias-label-secondary,#64748b);padding:0 2px}
.sessivra-sheet-formula-input{flex:1;min-width:140px;height:28px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2,#d1d5db);border-radius:6px;padding:0 8px;background:var(--dsw-alias-bg-layer-1,#fff);color:inherit;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;outline:0}
.sessivra-sheet-formula-input:focus{border-color:var(--dsw-focus-ring-color,#3b82f6)}
.sessivra-sheet-col-controls{display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-size:11.5px;color:var(--dsw-alias-label-secondary,#6b7280)}
.sessivra-sheet-select{height:26px;padding:0 6px;border:1px solid var(--dsw-alias-border-l2,#d1d5db);border-radius:6px;background:var(--dsw-alias-bg-layer-1,#fff);color:inherit;font-size:11.5px}
.sessivra-sheet-grid-wrap{overflow:auto;max-height:62vh;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:8px;background:var(--dsw-alias-bg-layer-1,#fff)}
.sessivra-sheet-grid{border-collapse:collapse;width:max-content;min-width:100%;font-size:12.5px;table-layout:fixed}
.sessivra-sheet-corner,.sessivra-sheet-col-head,.sessivra-sheet-row-head{background:var(--dsw-alias-bg-layer-2,#f3f4f6);color:var(--dsw-alias-label-secondary,#4b5563);font-weight:600;border-right:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-bottom:1px solid var(--dsw-alias-border-l2,#e5e7eb);user-select:none}
.sessivra-sheet-corner{width:38px;min-width:38px;text-align:center;position:sticky;top:0;left:0;z-index:3}
.sessivra-sheet-col-head{position:sticky;top:0;z-index:2;padding:5px 8px;text-align:left;cursor:pointer}
.sessivra-sheet-col-btn{display:inline-flex;align-items:center;width:100%;border:0;background:transparent;color:inherit;font:inherit;padding:0;cursor:pointer;text-align:left}
.sessivra-sheet-col-head[data-selected=true]{background:rgba(59,130,246,.12);color:var(--dsw-alias-label-primary,#1f2328)}
.sessivra-sheet-col-letter{font-size:10px;font-weight:500;opacity:.65;margin-right:4px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.sessivra-sheet-row-head{width:38px;min-width:38px;text-align:center;position:sticky;left:0;z-index:1;padding:4px;font-size:11px;cursor:pointer}
.sessivra-sheet-row-head[data-selected=true]{background:rgba(59,130,246,.12);color:var(--dsw-alias-label-primary,#1f2328)}
.sessivra-sheet-cell{position:relative;border-right:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-bottom:1px solid var(--dsw-alias-border-l2,#e5e7eb);padding:0;height:30px;vertical-align:middle;cursor:cell}
.sessivra-sheet-cell[data-in-range=true]{background:rgba(59,130,246,.08)}
.sessivra-sheet-cell[data-selected=true]{outline:2px solid var(--dsw-focus-ring-color,#3b82f6);outline-offset:-2px;background:rgba(59,130,246,.1)}
.sessivra-sheet-cell[data-commented=true]{background:rgba(250,204,21,.2)}
.sessivra-sheet-cell[data-commented=true]::after{content:'';position:absolute;top:0;right:0;width:0;height:0;border-style:solid;border-width:0 7px 7px 0;border-color:transparent #f59e0b transparent transparent}
.sessivra-sheet-cell[data-suggested=true]{background:rgba(34,197,94,.08);outline:1.5px dashed #16a34a;outline-offset:-2px}
.sessivra-sheet-sug-inline{display:flex;align-items:center;gap:4px;width:100%;overflow:hidden;white-space:nowrap;font-size:12px}
.sessivra-sheet-sug-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:6px 10px;border:1px solid #86efac;border-radius:8px;background:rgba(34,197,94,.08);font-size:12px}
.sessivra-sheet-cell-view{display:flex;align-items:center;width:100%;height:100%;box-sizing:border-box;padding:0 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sessivra-sheet-cell-view[data-align=right]{justify-content:flex-end}
.sessivra-sheet-cell-view[data-align=center]{justify-content:center}
.sessivra-sheet-cell-view[data-error=true]{color:#b91c1c;font-weight:600}
.sessivra-sheet-cell-input{width:100%;height:100%;box-sizing:border-box;border:0;outline:0;padding:0 7px;background:var(--dsw-alias-bg-layer-1,#fff);color:inherit;font:inherit}
.sessivra-sheet-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;position:relative}
.sessivra-sheet-actions-group{display:flex;align-items:center;gap:5px;flex-wrap:wrap;position:relative}
.sessivra-sheet-btn-ref{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-secondary,#4b5563)}
.sessivra-board-wrap{display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0;height:100%}
.sessivra-board-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:6px 8px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:8px;background:var(--dsw-alias-bg-layer-2,#f8fafc)}
.sessivra-board-bar-group{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.sessivra-board-color-dot{width:16px;height:16px;border-radius:999px;border:2px solid transparent;cursor:pointer;padding:0;flex:none}
.sessivra-board-color-dot[data-color=neutral]{background:#cbd5e1}
.sessivra-board-color-dot[data-color=blue]{background:#3b82f6}
.sessivra-board-color-dot[data-color=green]{background:#22c55e}
.sessivra-board-color-dot[data-color=amber]{background:#f59e0b}
.sessivra-board-color-dot[data-color=rose]{background:#f43f5e}
.sessivra-board-color-dot[data-color=purple]{background:#a855f7}
.sessivra-board-color-dot[aria-pressed=true]{border-color:var(--dsw-alias-label-primary,#0f172a);box-shadow:0 0 0 1px #fff inset}
.sessivra-board-viewport{position:relative;flex:1;min-height:420px;height:62vh;overflow:hidden;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:10px;background-color:var(--dsw-alias-bg-layer-1,#fcfcfd);background-image:radial-gradient(var(--dsw-alias-border-l2,#cbd5e1) 1px,transparent 1px);background-size:20px 20px;user-select:none;touch-action:none}
.sessivra-board-viewport[data-panning=true]{cursor:grabbing}
.sessivra-board-viewport[data-connect-mode=true]{cursor:crosshair}
.sessivra-board-stage{position:absolute;left:0;top:0;transform-origin:0 0;width:0;height:0}
.sessivra-board-svg{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}
.sessivra-board-edge-hit{pointer-events:stroke;cursor:pointer}
.sessivra-board-edge-label{position:absolute;transform:translate(-50%,-50%);padding:1px 7px;border-radius:5px;border:1px solid var(--dsw-alias-border-l2,#cbd5e1);background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#334155);font-size:11px;line-height:1.4;white-space:nowrap;cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,.06)}
.sessivra-board-edge-label[data-selected=true]{border-color:var(--dsw-focus-ring-color,#2563eb);box-shadow:0 0 0 2px rgba(37,99,235,.18)}
.sessivra-board-node{position:absolute;box-sizing:border-box;border-radius:10px;border:1.5px solid #94a3b8;background:#fff;color:#1e293b;padding:8px 10px;display:flex;flex-direction:column;justify-content:center;gap:3px;cursor:grab;box-shadow:0 2px 8px rgba(15,23,42,.06)}
.sessivra-board-node[data-type=sticky]{border-radius:4px;box-shadow:2px 4px 10px rgba(15,23,42,.1)}
.sessivra-board-node[data-type=frame]{justify-content:flex-start;border-style:dashed;background:rgba(248,250,252,.58);box-shadow:none}
.sessivra-board-node[data-type=text]{border-color:transparent;background:transparent;box-shadow:none;text-align:center}
.sessivra-board-node[data-type=diamond]{border-color:transparent;background:transparent;box-shadow:none;text-align:center}
.sessivra-board-node[data-color=blue]{background:#eff6ff;border-color:#3b82f6;color:#1e3a8a}
.sessivra-board-node[data-color=green]{background:#f0fdf4;border-color:#22c55e;color:#14532d}
.sessivra-board-node[data-color=amber]{background:#fffbeb;border-color:#f59e0b;color:#78350f}
.sessivra-board-node[data-color=rose]{background:#fff1f2;border-color:#f43f5e;color:#881337}
.sessivra-board-node[data-color=purple]{background:#faf5ff;border-color:#a855f7;color:#581c87}
.sessivra-board-node[data-type=frame][data-color=blue]{background:rgba(239,246,255,.55)}
.sessivra-board-node[data-type=frame][data-color=green]{background:rgba(240,253,244,.55)}
.sessivra-board-node[data-type=frame][data-color=amber]{background:rgba(255,251,235,.55)}
.sessivra-board-node[data-type=frame][data-color=rose]{background:rgba(255,241,242,.55)}
.sessivra-board-node[data-type=frame][data-color=purple]{background:rgba(250,245,255,.55)}
.sessivra-board-node[data-type=text],[data-type=diamond].sessivra-board-node{background:transparent}
.sessivra-board-node[data-selected=true]{outline:2px solid var(--dsw-focus-ring-color,#2563eb);outline-offset:2px}
.sessivra-board-node[data-commented=true]{box-shadow:0 0 0 2px rgba(245,158,11,.5),0 2px 8px rgba(15,23,42,.08)}
.sessivra-board-diamond-bg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.sessivra-board-node-title{position:relative;font-size:12.5px;font-weight:600;line-height:1.35;word-break:break-word}
.sessivra-board-node-body{position:relative;font-size:11px;line-height:1.4;opacity:.82;word-break:break-word;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
.sessivra-board-handle{position:absolute;width:10px;height:10px;border-radius:999px;border:1.5px solid var(--dsw-focus-ring-color,#2563eb);background:#fff;opacity:0;cursor:crosshair;z-index:3;padding:0}
.sessivra-board-node:hover .sessivra-board-handle,.sessivra-board-node[data-selected=true] .sessivra-board-handle{opacity:1}
.sessivra-board-handle[data-side=top]{left:50%;top:-5px;transform:translateX(-50%)}
.sessivra-board-handle[data-side=right]{right:-5px;top:50%;transform:translateY(-50%)}
.sessivra-board-handle[data-side=bottom]{left:50%;bottom:-5px;transform:translateX(-50%)}
.sessivra-board-handle[data-side=left]{left:-5px;top:50%;transform:translateY(-50%)}
.sessivra-board-resize{position:absolute;right:-3px;bottom:-3px;width:10px;height:10px;border-radius:2px;background:var(--dsw-focus-ring-color,#2563eb);cursor:nwse-resize;opacity:0;z-index:3}
.sessivra-board-node[data-selected=true] .sessivra-board-resize{opacity:1}
.sessivra-board-cmt-badge{position:absolute;top:-7px;right:-7px;min-width:18px;height:18px;padding:0 5px;border-radius:999px;border:1.5px solid #fff;background:#f59e0b;color:#fff;font-size:10px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;z-index:4}
.sessivra-board-zoom-pill{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;padding:0 6px;color:var(--dsw-alias-label-secondary,#4b5563);min-width:42px;text-align:center}
.sessivra-doc-tool-btn[aria-pressed=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(59,130,246,.14));color:var(--dsw-focus-ring-color,#2563eb);box-shadow:0 0 0 1px var(--dsw-focus-ring-color,#3b82f6) inset}
.sessivra-doc-tool-btn[aria-disabled=true]{opacity:.38;cursor:not-allowed}
.sessivra-doc-tool-btn:focus-visible,.sessivra-doc-icon-btn:focus-visible,.sessivra-doc-icon-pill:focus-visible,.sessivra-board-color-dot:focus-visible{outline:2px solid var(--dsw-focus-ring-color,#2563eb);outline-offset:2px}
`;
