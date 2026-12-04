import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
const MODE_OPTIONS = [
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
function normalizeWorkspace(cwd) {
    if (!cwd)
        return null;
    const trimmed = cwd.trim().replace(/[\\/]+$/u, '');
    return /^[a-z]:/i.test(trimmed) || trimmed.startsWith('\\\\') ? trimmed.toLowerCase() : trimmed;
}
export function SessionPolicyModal({ sessionId, sessionLabel, api, peerChoices, Modal, Button, onClose, onSaved, }) {
    const formId = useId();
    const titleId = useId();
    const aliasId = useId();
    const aliasHelpId = useId();
    const aliasErrId = useId();
    const crossId = useId();
    const composing = useRef(false);
    const [loading, setLoading] = useState(true);
    const [view, setView] = useState(null);
    const [mode, setMode] = useState('refuse');
    const [alias, setAlias] = useState('');
    const [aliasTouched, setAliasTouched] = useState(false);
    const [aliasError, setAliasError] = useState('');
    const [crossWorkspace, setCrossWorkspace] = useState(false);
    const [senders, setSenders] = useState([]);
    const [busy, setBusy] = useState(false);
    const [heldBusyId, setHeldBusyId] = useState(null);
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
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '无法加载通信设置。');
        }
        finally {
            setLoading(false);
        }
    }, [api, sessionId]);
    useEffect(() => {
        void loadView();
    }, [loadView]);
    const peerLabelMap = useMemo(() => {
        const map = new Map();
        for (const peer of peerChoices)
            map.set(peer.id, peer.label);
        return map;
    }, [peerChoices]);
    const availablePeers = useMemo(() => {
        const known = new Set();
        const list = [];
        for (const peer of peerChoices) {
            if (peer.id === sessionId || known.has(peer.id))
                continue;
            known.add(peer.id);
            list.push(peer);
        }
        for (const extraId of senders) {
            if (extraId === sessionId || known.has(extraId))
                continue;
            known.add(extraId);
            list.push({ id: extraId, label: extraId, workspace: null });
        }
        return list;
    }, [peerChoices, senders, sessionId]);
    const sameWorkspaceIds = useMemo(() => {
        const currentWs = normalizeWorkspace(view?.workspace);
        if (!currentWs)
            return [];
        return availablePeers
            .filter(peer => normalizeWorkspace(peer.workspace) === currentWs)
            .map(peer => peer.id);
    }, [availablePeers, view?.workspace]);
    const validateAlias = (value) => {
        if (value.trim().length > 80)
            return '别名不能超过 80 个字符。';
        return '';
    };
    const toggleSender = (id) => {
        setSenders(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
    };
    const handleSubmit = async (event) => {
        event.preventDefault();
        if (busy || loading || composing.current)
            return;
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
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '保存设置失败，请重试。');
        }
        finally {
            setBusy(false);
        }
    };
    const handleHeldDecision = async (messageId, decision) => {
        if (heldBusyId || busy)
            return;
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
        }
        catch (err) {
            setError(err instanceof Error ? err.message : '处理待批消息失败，请重试。');
        }
        finally {
            setHeldBusyId(null);
        }
    };
    const senderLabel = (senderId) => peerLabelMap.get(senderId) ?? senderId;
    return (_jsxs(Modal, { open: true, title: `通信与收件设置 · ${sessionLabel}`, closeLabel: "\u5173\u95ED", onClose: () => { if (!busy && !heldBusyId)
            onClose(); }, footer: _jsxs(_Fragment, { children: [_jsx(Button, { variant: "outline", type: "button", disabled: busy || Boolean(heldBusyId), onClick: onClose, children: "\u53D6\u6D88" }), _jsx(Button, { variant: "primary", type: "submit", form: formId, disabled: busy || loading || Boolean(heldBusyId), children: busy ? '保存中…' : '保存设置' })] }), children: [_jsx("style", { children: styles }), _jsxs("form", { id: formId, className: "dshsm-policy-form", "aria-labelledby": titleId, onSubmit: e => void handleSubmit(e), noValidate: true, children: [_jsx("span", { id: titleId, style: { display: 'none' }, children: `通信与收件设置：${sessionLabel}` }), loading && !view ? (_jsx("p", { role: "status", className: "dshsm-policy-status", children: "\u6B63\u5728\u8BFB\u53D6\u5F53\u524D\u4F1A\u8BDD\u901A\u4FE1\u8BBE\u7F6E\u2026" })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "dshsm-policy-field", children: [_jsx("label", { htmlFor: aliasId, children: "\u672C\u4F1A\u8BDD\u522B\u540D\uFF08\u53EF\u9009\uFF09" }), _jsx("input", { id: aliasId, name: "alias", type: "text", value: alias, disabled: busy, "aria-invalid": Boolean(aliasError) || undefined, "aria-describedby": aliasError ? `${aliasHelpId} ${aliasErrId}` : aliasHelpId, onChange: e => {
                                            setAlias(e.target.value);
                                            setAliasTouched(true);
                                            if (aliasError)
                                                setAliasError(validateAlias(e.target.value));
                                        }, onBlur: () => {
                                            if (aliasTouched)
                                                setAliasError(validateAlias(alias));
                                        }, onCompositionStart: () => { composing.current = true; }, onCompositionEnd: () => { composing.current = false; }, onKeyDown: e => {
                                            if (e.key === 'Enter' && (composing.current || e.nativeEvent.isComposing)) {
                                                e.preventDefault();
                                            }
                                        } }), _jsx("p", { id: aliasHelpId, className: "dshsm-policy-hint", children: "\u8BBE\u7F6E\u540E\uFF0C\u5DF2\u83B7\u6388\u6743\u7684 Peer \u4F1A\u8BDD\u53EF\u901A\u8FC7\u6B64\u522B\u540D\u8BC6\u522B\u672C\u4F1A\u8BDD\uFF08\u6700\u591A 80 \u5B57\u7B26\uFF09\u3002" }), aliasError && _jsx("p", { id: aliasErrId, role: "alert", className: "dshsm-policy-error", children: aliasError })] }), _jsxs("fieldset", { className: "dshsm-policy-fieldset", disabled: busy, children: [_jsx("legend", { children: "\u5165\u7AD9\u6D88\u606F\u7B56\u7565" }), MODE_OPTIONS.map(option => {
                                        const optionId = `${formId}-mode-${option.value}`;
                                        return (_jsxs("div", { className: "dshsm-policy-choice", children: [_jsx("input", { id: optionId, name: "inboundMode", type: "radio", value: option.value, checked: mode === option.value, onChange: () => setMode(option.value) }), _jsx("label", { htmlFor: optionId, children: _jsx("span", { children: option.label }) })] }, option.value));
                                    })] }), _jsxs("div", { className: "dshsm-policy-choice", children: [_jsx("input", { id: crossId, name: "crossWorkspace", type: "checkbox", checked: crossWorkspace, disabled: busy, onChange: e => setCrossWorkspace(e.target.checked) }), _jsx("label", { htmlFor: crossId, children: _jsx("span", { children: "\u5141\u8BB8\u8DE8\u5DE5\u4F5C\u76EE\u5F55\u901A\u4FE1\uFF08\u9700\u5BF9\u65B9\u4F1A\u8BDD\u4E5F\u5F00\u542F\u8DE8\u76EE\u5F55\uFF09" }) })] }), (mode === 'hold' || mode === 'accept') && (_jsxs("fieldset", { className: "dshsm-policy-fieldset", disabled: busy, children: [_jsx("legend", { children: "\u5141\u8BB8\u4E3B\u52A8\u53D1\u6765\u6D88\u606F\u7684\u4F1A\u8BDD\uFF08\u767D\u540D\u5355\uFF09" }), _jsxs("div", { className: "dshsm-policy-peers-head", children: [_jsx("p", { className: "dshsm-policy-hint", children: "\u4EC5\u52FE\u9009\u7684\u4F1A\u8BDD\u53EF\u4E3B\u52A8\u53D1\u8D77\u6295\u9012\uFF1B\u4FEE\u6539\u7B56\u7565\u4F1A\u6E05\u7406\u6B64\u524D\u7531 @ \u4E34\u65F6\u5EFA\u7ACB\u7684\u914D\u5BF9\u8BB8\u53EF\u3002" }), sameWorkspaceIds.length > 0 && (_jsx("button", { type: "button", className: "dshsm-policy-helper", onClick: () => setSenders(prev => [...new Set([...prev, ...sameWorkspaceIds])]), children: "\u5168\u9009\u540C\u76EE\u5F55\u4F1A\u8BDD" }))] }), availablePeers.length ? (_jsx("div", { className: "dshsm-policy-peers", children: availablePeers.map(peer => {
                                            const peerCheckId = `${formId}-peer-${peer.id}`;
                                            return (_jsxs("div", { className: "dshsm-policy-choice", children: [_jsx("input", { id: peerCheckId, name: "senders", type: "checkbox", value: peer.id, checked: senders.includes(peer.id), onChange: () => toggleSender(peer.id) }), _jsx("label", { htmlFor: peerCheckId, children: _jsx("span", { children: peer.label }) })] }, peer.id));
                                        }) })) : (_jsx("p", { className: "dshsm-policy-hint", children: "\u6682\u65E0\u5176\u4ED6\u53EF\u9009\u666E\u901A\u4F1A\u8BDD\u3002" }))] })), view && view.heldMessages.length > 0 && (_jsxs("section", { className: "dshsm-policy-held", "aria-label": "\u6682\u5B58\u5F85\u6279\u7684\u5165\u7AD9\u6D88\u606F", children: [_jsx("p", { className: "dshsm-policy-hint", children: `暂存待批的入站消息 (${view.heldMessages.length})` }), view.heldMessages.map(msg => {
                                        const acting = heldBusyId === msg.id;
                                        return (_jsxs("div", { className: "dshsm-policy-held-item", children: [_jsxs("div", { className: "dshsm-policy-held-meta", children: [_jsx("span", { children: `来自：${senderLabel(msg.sourceRoot ?? msg.sender)}` }), _jsx("span", { children: new Date(msg.created).toLocaleTimeString() })] }), _jsx("p", { className: "dshsm-policy-held-text", children: `${msg.textPreview}${msg.textTruncated ? '…' : ''}` }), _jsxs("div", { className: "dshsm-policy-held-actions", children: [_jsx("button", { type: "button", disabled: acting || busy, onClick: () => void handleHeldDecision(msg.id, 'reject'), children: "\u62D2\u7EDD" }), _jsx("button", { type: "button", disabled: acting || busy, onClick: () => void handleHeldDecision(msg.id, 'approve'), children: acting ? '处理中…' : '放行投递' })] })] }, msg.id));
                                    })] }))] })), statusMessage && _jsx("p", { role: "status", className: "dshsm-policy-status", children: statusMessage }), error && _jsx("p", { role: "alert", className: "dshsm-policy-error", children: error })] })] }));
}
