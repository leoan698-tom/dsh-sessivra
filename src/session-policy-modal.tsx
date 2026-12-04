import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Button as PrimitiveButton, Modal as PrimitiveModal } from '@deepseek-ai/dsh-client-ui-primitives';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { Mode, Policy, SessionPolicyView } from './core.js';

export interface SessionPolicyApi {
  sessionPolicyView(id: string): Promise<RemoteResult<SessionPolicyView>>;
  policy(id: string, input: Omit<Policy, 'workspace'>): Promise<RemoteResult<Policy>>;
  approveHeld(id: string): Promise<RemoteResult<{ id: string; status: string; reason?: string }>>;
  rejectHeld(id: string): Promise<RemoteResult<{ id: string; status: string; reason?: string }>>;
}

export interface PeerChoice {
  id: string;
  label: string;
  workspace: string | null;
}

const MODE_OPTIONS: readonly { value: Mode; label: string }[] = [
  { value: 'refuse', label: '仅配对接收（默认：仅响应你通过 @会话 主动发起的对话）' },
  { value: 'hold', label: '暂存待批（白名单会话发来的消息先进入下方待批列表，由你点放行）' },
  { value: 'accept', label: '自动接收（允许白名单会话直接投递并唤醒本会话）' },
];

const styles = `
.dshsm-policy-form{accent-color:var(--dsw-alias-state-business-primary);color-scheme:light dark;display:flex;flex-direction:column;gap:14px;margin:0;color:var(--dsw-alias-label-primary)}
.dshsm-policy-field{display:flex;flex-direction:column;gap:4px}
.dshsm-policy-field label{font-size:13px;font-weight:500;line-height:20px}
.dshsm-policy-field input[type=text]{box-sizing:border-box;width:100%;min-height:40px;padding:7px 12px;border:1px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:20px;outline:none}
.dshsm-policy-field input[type=text]:focus-visible,.dshsm-policy-choice input:focus-visible+label>span::before,.dshsm-policy-helper:focus-visible,.dshsm-policy-held-actions button:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.dshsm-policy-field input[aria-invalid=true]{border-color:var(--dsw-alias-state-error-primary)}
.dshsm-policy-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.dshsm-policy-fieldset{margin:0;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);display:flex;flex-direction:column;gap:8px}
.dshsm-policy-fieldset legend{padding:0 4px;font-size:13px;font-weight:500;line-height:18px;color:var(--dsw-alias-label-primary)}
.dshsm-policy-choice{display:flex;align-items:flex-start;gap:8px;font-size:13px;line-height:20px}
.dshsm-policy-choice input{flex:none;margin-top:3px;width:16px;height:16px;cursor:pointer}
.dshsm-policy-choice label{cursor:pointer;flex:1;min-width:0}
.dshsm-policy-peers{display:flex;flex-direction:column;gap:6px;max-height:160px;overflow:auto;padding-inline-end:2px}
.dshsm-policy-peers-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.dshsm-policy-helper{border:1px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;padding:2px 8px;cursor:pointer}
.dshsm-policy-helper:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dshsm-policy-held{display:flex;flex-direction:column;gap:8px}
.dshsm-policy-held-item{border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);padding:8px 10px;display:flex;flex-direction:column;gap:6px}
.dshsm-policy-held-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dshsm-policy-held-text{margin:0;font-size:13px;line-height:19px;white-space:pre-wrap;word-break:break-word}
.dshsm-policy-held-actions{display:flex;gap:8px;justify-content:flex-end}
.dshsm-policy-held-actions button{border:1px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;padding:3px 10px;cursor:pointer}
.dshsm-policy-held-actions button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dshsm-policy-error{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-state-error-primary)}
.dshsm-policy-status{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
@supports not (accent-color:auto){
  .dshsm-policy-choice input{position:absolute;clip-path:inset(50%);overflow:hidden;width:1px;height:1px;margin:-1px;padding:0;border:0;white-space:nowrap}
  .dshsm-policy-choice label>span{position:relative;display:inline-flex;align-items:center;padding-inline-start:24px}
  .dshsm-policy-choice label>span::before{content:"";position:absolute;inset-inline-start:0;top:2px;width:16px;height:16px;border:1.5px solid var(--dsw-alias-border-l4);border-radius:4px;background:transparent;box-sizing:border-box}
  .dshsm-policy-choice input[type=radio]+label>span::before{border-radius:50%}
  .dshsm-policy-choice input:checked+label>span::before{border-color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-state-business-primary);box-shadow:inset 0 0 0 3px var(--dsw-alias-bg-elevated,transparent)}
}
`;

function normalizeWorkspace(cwd?: string | null): string | null {
  if (!cwd) return null;
  const trimmed = cwd.trim().replace(/[\\/]+$/u, '');
  return /^[a-z]:/i.test(trimmed) || trimmed.startsWith('\\\\') ? trimmed.toLowerCase() : trimmed;
}

export function SessionPolicyModal({
  sessionId,
  sessionLabel,
  api,
  peerChoices,
  Modal,
  Button,
  onClose,
  onSaved,
}: {
  sessionId: string;
  sessionLabel: string;
  api: SessionPolicyApi;
  peerChoices: readonly PeerChoice[];
  Modal: typeof PrimitiveModal;
  Button: typeof PrimitiveButton;
  onClose(): void;
  onSaved?(): void;
}) {
  const formId = useId();
  const titleId = useId();
  const aliasId = useId();
  const aliasHelpId = useId();
  const aliasErrId = useId();
  const crossId = useId();
  const composing = useRef(false);

  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<SessionPolicyView | null>(null);
  const [mode, setMode] = useState<Mode>('refuse');
  const [alias, setAlias] = useState('');
  const [aliasTouched, setAliasTouched] = useState(false);
  const [aliasError, setAliasError] = useState('');
  const [crossWorkspace, setCrossWorkspace] = useState(false);
  const [senders, setSenders] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [heldBusyId, setHeldBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const loadView = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.sessionPolicyView(sessionId);
      if (!result.ok) {
        setError(result.error.message || '无法加载通信设置。');
        return;
      }
      setView(result.value);
      setMode(result.value.policy.mode);
      setAlias(result.value.policy.alias);
      setCrossWorkspace(result.value.policy.crossWorkspace);
      setSenders(result.value.policy.senders);
      setAliasError('');
      setAliasTouched(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '无法加载通信设置。');
    } finally {
      setLoading(false);
    }
  }, [api, sessionId]);

  useEffect(() => {
    void loadView();
  }, [loadView]);

  const peerLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const peer of peerChoices) map.set(peer.id, peer.label);
    return map;
  }, [peerChoices]);

  const availablePeers = useMemo(() => {
    const known = new Set<string>();
    const list: PeerChoice[] = [];
    for (const peer of peerChoices) {
      if (peer.id === sessionId || known.has(peer.id)) continue;
      known.add(peer.id);
      list.push(peer);
    }
    for (const extraId of senders) {
      if (extraId === sessionId || known.has(extraId)) continue;
      known.add(extraId);
      list.push({ id: extraId, label: extraId, workspace: null });
    }
    return list;
  }, [peerChoices, senders, sessionId]);

  const sameWorkspaceIds = useMemo(() => {
    const currentWs = normalizeWorkspace(view?.workspace);
    if (!currentWs) return [];
    return availablePeers
      .filter(peer => normalizeWorkspace(peer.workspace) === currentWs)
      .map(peer => peer.id);
  }, [availablePeers, view?.workspace]);

  const validateAlias = (value: string) => {
    if (value.trim().length > 80) return '别名不能超过 80 个字符。';
    return '';
  };

  const toggleSender = (id: string) => {
    setSenders(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || loading || composing.current) return;
    const nextAliasError = validateAlias(alias);
    if (nextAliasError) {
      setAliasError(nextAliasError);
      return;
    }
    setBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const result = await api.policy(sessionId, {
        mode,
        senders,
        operatorSources: view?.policy.operatorSources ?? [],
        crossWorkspace,
        alias: alias.trim(),
      });
      if (!result.ok) {
        setError(result.error.message || '保存设置失败，请重试。');
        return;
      }
      setStatusMessage('通信设置已保存。');
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存设置失败，请重试。');
    } finally {
      setBusy(false);
    }
  };

  const handleHeldDecision = async (messageId: string, decision: 'approve' | 'reject') => {
    if (heldBusyId || busy) return;
    setHeldBusyId(messageId);
    setError('');
    setStatusMessage('');
    try {
      const res = decision === 'approve'
        ? await api.approveHeld(messageId)
        : await api.rejectHeld(messageId);
      if (!res.ok) {
        setError(res.error.message || '处理待批消息失败，请重试。');
        return;
      }
      setStatusMessage(decision === 'approve' ? '已放行该条消息。' : '已拒绝该条消息。');
      await loadView();
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '处理待批消息失败，请重试。');
    } finally {
      setHeldBusyId(null);
    }
  };

  const senderLabel = (senderId: string) => peerLabelMap.get(senderId) ?? senderId;

  return (
    <Modal
      open
      title={`通信与收件设置 · ${sessionLabel}`}
      closeLabel="关闭"
      onClose={() => { if (!busy && !heldBusyId) onClose(); }}
      footer={
        <>
          <Button variant="outline" type="button" disabled={busy || Boolean(heldBusyId)} onClick={onClose}>取消</Button>
          <Button variant="primary" type="submit" form={formId} disabled={busy || loading || Boolean(heldBusyId)}>
            {busy ? '保存中…' : '保存设置'}
          </Button>
        </>
      }
    >
      <style>{styles}</style>
      <form id={formId} className="dshsm-policy-form" aria-labelledby={titleId} onSubmit={e => void handleSubmit(e)} noValidate>
        <span id={titleId} style={{ display: 'none' }}>{`通信与收件设置：${sessionLabel}`}</span>
        {loading && !view ? (
          <p role="status" className="dshsm-policy-status">正在读取当前会话通信设置…</p>
        ) : (
          <>
            <div className="dshsm-policy-field">
              <label htmlFor={aliasId}>本会话别名（可选）</label>
              <input
                id={aliasId}
                name="alias"
                type="text"
                value={alias}
                disabled={busy}
                aria-invalid={Boolean(aliasError) || undefined}
                aria-describedby={aliasError ? `${aliasHelpId} ${aliasErrId}` : aliasHelpId}
                onChange={e => {
                  setAlias(e.target.value);
                  setAliasTouched(true);
                  if (aliasError) setAliasError(validateAlias(e.target.value));
                }}
                onBlur={() => {
                  if (aliasTouched) setAliasError(validateAlias(alias));
                }}
                onCompositionStart={() => { composing.current = true; }}
                onCompositionEnd={() => { composing.current = false; }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && (composing.current || e.nativeEvent.isComposing)) {
                    e.preventDefault();
                  }
                }}
              />
              <p id={aliasHelpId} className="dshsm-policy-hint">设置后，已获授权的 Peer 会话可通过此别名识别本会话（最多 80 字符）。</p>
              {aliasError && <p id={aliasErrId} role="alert" className="dshsm-policy-error">{aliasError}</p>}
            </div>

            <fieldset className="dshsm-policy-fieldset" disabled={busy}>
              <legend>入站消息策略</legend>
              {MODE_OPTIONS.map(option => {
                const optionId = `${formId}-mode-${option.value}`;
                return (
                  <div key={option.value} className="dshsm-policy-choice">
                    <input
                      id={optionId}
                      name="inboundMode"
                      type="radio"
                      value={option.value}
                      checked={mode === option.value}
                      onChange={() => setMode(option.value)}
                    />
                    <label htmlFor={optionId}><span>{option.label}</span></label>
                  </div>
                );
              })}
            </fieldset>

            <div className="dshsm-policy-choice">
              <input
                id={crossId}
                name="crossWorkspace"
                type="checkbox"
                checked={crossWorkspace}
                disabled={busy}
                onChange={e => setCrossWorkspace(e.target.checked)}
              />
              <label htmlFor={crossId}><span>允许跨工作目录通信（需对方会话也开启跨目录）</span></label>
            </div>

            {(mode === 'hold' || mode === 'accept') && (
              <fieldset className="dshsm-policy-fieldset" disabled={busy}>
                <legend>允许主动发来消息的会话（白名单）</legend>
                <div className="dshsm-policy-peers-head">
                  <p className="dshsm-policy-hint">仅勾选的会话可主动发起投递；修改策略会清理此前由 @ 临时建立的配对许可。</p>
                  {sameWorkspaceIds.length > 0 && (
                    <button
                      type="button"
                      className="dshsm-policy-helper"
                      onClick={() => setSenders(prev => [...new Set([...prev, ...sameWorkspaceIds])])}
                    >
                      全选同目录会话
                    </button>
                  )}
                </div>
                {availablePeers.length ? (
                  <div className="dshsm-policy-peers">
                    {availablePeers.map(peer => {
                      const peerCheckId = `${formId}-peer-${peer.id}`;
                      return (
                        <div key={peer.id} className="dshsm-policy-choice">
                          <input
                            id={peerCheckId}
                            name="senders"
                            type="checkbox"
                            value={peer.id}
                            checked={senders.includes(peer.id)}
                            onChange={() => toggleSender(peer.id)}
                          />
                          <label htmlFor={peerCheckId}><span>{peer.label}</span></label>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="dshsm-policy-hint">暂无其他可选普通会话。</p>
                )}
              </fieldset>
            )}

            {view && view.heldMessages.length > 0 && (
              <section className="dshsm-policy-held" aria-label="暂存待批的入站消息">
                <p className="dshsm-policy-hint">{`暂存待批的入站消息 (${view.heldMessages.length})`}</p>
                {view.heldMessages.map(msg => {
                  const acting = heldBusyId === msg.id;
                  return (
                    <div key={msg.id} className="dshsm-policy-held-item">
                      <div className="dshsm-policy-held-meta">
                        <span>{`来自：${senderLabel(msg.sourceRoot ?? msg.sender)}`}</span>
                        <span>{new Date(msg.created).toLocaleTimeString()}</span>
                      </div>
                      <p className="dshsm-policy-held-text">{`${msg.textPreview}${msg.textTruncated ? '…' : ''}`}</p>
                      <div className="dshsm-policy-held-actions">
                        <button
                          type="button"
                          disabled={acting || busy}
                          onClick={() => void handleHeldDecision(msg.id, 'reject')}
                        >
                          拒绝
                        </button>
                        <button
                          type="button"
                          disabled={acting || busy}
                          onClick={() => void handleHeldDecision(msg.id, 'approve')}
                        >
                          {acting ? '处理中…' : '放行投递'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </section>
            )}
          </>
        )}
        {statusMessage && <p role="status" className="dshsm-policy-status">{statusMessage}</p>}
        {error && <p role="alert" className="dshsm-policy-error">{error}</p>}
      </form>
    </Modal>
  );
}
