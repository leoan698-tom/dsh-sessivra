import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { groupMessagePreview, parseGroupMentions } from './group-chat-contract.js';
import { groupChatCss } from './group-chat-styles.js';
export const groupChatPanelTitle = '模型群聊';
const phases = { direct: '首轮发言', discussion: '自由讨论', summary: '阶段总结' };
const readiness = {
    ready: '已就绪', 'not-enabled': '尚未启用', 'signed-out': '未登录',
    'rate-limited': '限流冷却', missing: '未安装',
};
const tones = { blue: '蓝色', violet: '紫色', emerald: '绿色', amber: '琥珀', rose: '玫红', cyan: '青色' };
const emptyCatalog = { options: [], canEnableInstalledClis: false };
async function read(request) {
    const result = await request;
    if (!result.ok)
        throw new Error(result.error.message);
    return result.value;
}
function describe(error) {
    return error instanceof Error ? error.message : String(error);
}
function groupOptionsByProvider(options, filter) {
    const groups = new Map();
    const readyProviders = new Set();
    for (const o of options) {
        if (filter && !filter(o))
            continue;
        if (!groups.has(o.providerLabel))
            groups.set(o.providerLabel, []);
        groups.get(o.providerLabel).push(o);
        if (o.status === 'ready')
            readyProviders.add(o.providerLabel);
    }
    return [...groups].sort(([a], [b]) => Number(readyProviders.has(b)) - Number(readyProviders.has(a)));
}
function findModel(options, member) {
    return options.find(o => o.provider === member.provider && o.backend === member.backend && o.model === member.model);
}
function Avatar({ name, tone }) {
    return _jsx("span", { "aria-hidden": "true", className: "gc-avatar", "data-tone": tone ?? 'blue', children: Array.from(name)[0] });
}
function Modal({ title, close, children }) {
    const ref = useRef(null);
    const pressedOutside = useRef(false);
    function outside(e) {
        if (e.target !== e.currentTarget || (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype))
            return false;
        const rect = e.currentTarget.getBoundingClientRect();
        return e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
    }
    const id = useId();
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el)
            return;
        if (typeof el.showModal === 'function')
            el.showModal();
        else
            el.setAttribute('open', '');
        return () => {
            if (typeof el.close === 'function')
                el.close();
            else
                el.removeAttribute('open');
        };
    }, []);
    return (_jsxs("dialog", { ref: ref, className: "gc-dialog", "aria-labelledby": id, ...{ closedby: 'any' }, onClose: e => { if (!e.currentTarget.open)
            close(); }, onPointerDown: e => { pressedOutside.current = outside(e); }, onPointerCancel: () => { pressedOutside.current = false; }, onPointerUp: e => {
            const dismiss = pressedOutside.current && outside(e);
            pressedOutside.current = false;
            if (dismiss)
                close();
        }, children: [_jsxs("div", { className: "gc-row", children: [_jsx("h2", { className: "gc-grow", id: id, children: title }), _jsx("button", { type: "button", onClick: close, children: "\u5173\u95ED" })] }), children] }));
}
function SummaryMenu({ speakers, disabled, onSelect }) {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef(null);
    const triggerRef = useRef(null);
    const menuRef = useRef(null);
    useEffect(() => {
        if (!open)
            return;
        if (disabled || !speakers.length) {
            setOpen(false);
            return;
        }
        function dismiss(e) {
            if (!wrapRef.current?.contains(e.target))
                setOpen(false);
        }
        document.addEventListener('pointerdown', dismiss);
        document.addEventListener('focusin', dismiss);
        return () => {
            document.removeEventListener('pointerdown', dismiss);
            document.removeEventListener('focusin', dismiss);
        };
    }, [open, disabled, speakers.length]);
    function focusItem(index) {
        menuRef.current?.querySelectorAll('button')[index]?.focus();
    }
    return _jsxs("div", { className: "gc-summary-wrap", ref: wrapRef, children: [_jsxs("button", { ref: triggerRef, type: "button", "aria-haspopup": "menu", "aria-expanded": open, disabled: disabled, onClick: () => setOpen(v => !v), onKeyDown: e => {
                    if (e.key === 'ArrowDown' && !disabled && speakers.length) {
                        e.preventDefault();
                        setOpen(true);
                        requestAnimationFrame(() => focusItem(0));
                    }
                    else if (e.key === 'Escape' && open) {
                        e.preventDefault();
                        setOpen(false);
                    }
                }, children: ["\u70B9\u540D\u603B\u7ED3 ", _jsx("span", { "aria-hidden": "true", children: "\u25BE" })] }), open && !disabled && _jsx("div", { ref: menuRef, className: "gc-summary-menu", role: "menu", "aria-label": "\u9009\u62E9\u603B\u7ED3\u6210\u5458", onKeyDown: e => {
                    const index = Array.from(e.currentTarget.children).indexOf(e.target);
                    const count = speakers.length;
                    switch (e.key) {
                        case 'ArrowDown':
                            focusItem((index + 1) % count);
                            break;
                        case 'ArrowUp':
                            focusItem((index + count - 1) % count);
                            break;
                        case 'Home':
                            focusItem(0);
                            break;
                        case 'End':
                            focusItem(count - 1);
                            break;
                        case 'Escape':
                            setOpen(false);
                            triggerRef.current?.focus();
                            break;
                        case 'Tab':
                            setOpen(false);
                            return;
                        default: return;
                    }
                    e.preventDefault();
                }, children: speakers.map(m => _jsx("button", { type: "button", role: "menuitem", onClick: () => { setOpen(false); onSelect(m.id); }, children: m.nickname }, m.id)) })] });
}
function Workspace({ initial, pickDirectory, onError }) {
    const [path, setPath] = useState(initial ?? '');
    return _jsxs(_Fragment, { children: [_jsxs("label", { children: ["\u5DE5\u4F5C\u76EE\u5F55", _jsx("input", { name: "workspaceCwd", maxLength: 500, placeholder: "\u672A\u7ED1\u5B9A\uFF0C\u4EC5\u8BFB\u53D6\u5BF9\u8BDD", value: path, onChange: e => setPath(e.target.value) })] }), _jsxs("div", { className: "gc-row", children: [pickDirectory && _jsx("button", { type: "button", onClick: async () => {
                            try {
                                const dir = await pickDirectory();
                                if (dir)
                                    setPath(dir);
                            }
                            catch (error) {
                                onError(describe(error));
                            }
                        }, children: "\u9009\u62E9\u76EE\u5F55" }), _jsx("button", { type: "button", disabled: !path, onClick: () => setPath(''), children: "\u53EA\u8BFB\u89E3\u9664" }), _jsx("small", { children: "\u89E3\u9664\u7ED1\u5B9A\u540E\u65E0\u6CD5\u6539\u6587\u4EF6" })] })] });
}
function field(data, name) {
    return String(data.get(name) ?? '').trim();
}
function RoomFields({ room, pickDirectory, onError }) {
    return _jsxs(_Fragment, { children: [_jsxs("label", { children: ["\u7FA4\u540D\u79F0", _jsx("input", { name: "name", required: true, maxLength: 80, defaultValue: room?.name })] }), _jsxs("label", { children: ["\u7FA4\u516C\u544A", _jsx("textarea", { name: "announcement", rows: 3, maxLength: 4000, defaultValue: room?.announcement })] }), _jsx(Workspace, { initial: room?.policy.workspaceCwd, pickDirectory: pickDirectory, onError: onError })] });
}
function roomFields(data) {
    return {
        name: field(data, 'name'), announcement: field(data, 'announcement'),
        policy: { workspaceCwd: field(data, 'workspaceCwd') || null },
    };
}
export function GroupChatPanel({ api, renderMarkdown, pickDirectory }) {
    const [rooms, setRooms] = useState();
    const [room, setRoom] = useState();
    const [selected, setSelected] = useState('');
    const [catalog, setCatalog] = useState(emptyCatalog);
    const [drawer, setDrawer] = useState(false);
    const [creating, setCreating] = useState(false);
    const [pickedKeys, setPickedKeys] = useState([]);
    const [confirming, setConfirming] = useState('');
    const [scrollTick, setScrollTick] = useState(0);
    const nudgeScroll = () => setScrollTick(n => n + 1);
    const [quick, setQuick] = useState(false);
    const [editing, setEditing] = useState();
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const generation = useRef(0);
    const listVersion = useRef(0);
    const mounted = useRef(false);
    const refresh = useCallback(async () => {
        const version = ++listVersion.current;
        try {
            const list = await read(api.listRooms());
            if (!mounted.current || version !== listVersion.current)
                return;
            setRooms(list);
            setSelected(id => list.some(item => item.id === id) ? id : list[0]?.id ?? '');
        }
        catch (err) {
            if (mounted.current && version === listVersion.current)
                setError(describe(err));
        }
    }, [api]);
    useEffect(() => {
        mounted.current = true;
        let disposed = false;
        void refresh();
        void read(api.catalog({})).then(value => {
            if (!disposed)
                setCatalog(value);
        }).catch(err => { if (!disposed)
            setError(describe(err)); });
        return () => {
            disposed = true;
            mounted.current = false;
            generation.current++;
        };
    }, [api, refresh]);
    const activeRoom = room?.id === selected ? room : undefined;
    const running = Boolean(activeRoom?.activeRun);
    const loaded = Boolean(activeRoom);
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        if (!selected || (loaded && !running))
            return;
        let disposed = false;
        let polling = false;
        async function fetchRoom() {
            if (polling)
                return;
            polling = true;
            const version = generation.current;
            try {
                const next = await read(api.getRoom({ roomId: selected }));
                if (disposed || version !== generation.current)
                    return;
                setRoom(next);
                if (running && !next.activeRun)
                    void refresh();
            }
            catch (err) {
                if (!disposed && version === generation.current)
                    setError(describe(err));
            }
            finally {
                polling = false;
            }
        }
        if (!loaded)
            void fetchRoom();
        const timer = running ? setInterval(fetchRoom, 300) : undefined;
        return () => { disposed = true; clearInterval(timer); };
    }, [api, selected, loaded, running, refresh, retry]);
    async function perform(action) {
        if (busy)
            return;
        setBusy(true);
        setError('');
        try {
            await action();
        }
        catch (err) {
            if (mounted.current)
                setError(describe(err));
        }
        finally {
            if (mounted.current)
                setBusy(false);
        }
    }
    function close() {
        setPickedKeys([]);
        setCreating(false);
        setEditing(undefined);
        setError('');
    }
    function change(action, done) {
        return perform(async () => {
            const next = await read(action());
            if (!mounted.current)
                return;
            generation.current++;
            setRoom(next);
            setSelected(next.id);
            done?.();
            void refresh();
        });
    }
    const enable = () => perform(async () => { setCatalog(await read(api.enableClis())); });
    function created() {
        close();
        setDrawer(false);
        void read(api.catalog({})).then(value => {
            if (mounted.current)
                setCatalog(value);
        }).catch(err => { if (mounted.current)
            setError(describe(err)); });
    }
    const create = () => { setPickedKeys([]); setQuick(false); setError(''); setCreating(true); };
    const notice = error && _jsxs("div", { role: "alert", className: "gc-error gc-row", children: [_jsx("span", { className: "gc-grow", children: error }), _jsx("button", { type: "button", onClick: () => {
                    setError('');
                    if (!rooms)
                        void refresh();
                    if (!loaded)
                        setRetry(n => n + 1);
                }, children: loaded ? '知道了' : '重试' })] });
    const roomId = selected;
    useEffect(() => { setConfirming(''); }, [roomId, drawer]);
    const run = activeRoom?.activeRun;
    const speakers = activeRoom?.members.filter(m => !m.muted) ?? [];
    const summarize = (memberId) => change(() => api.summarize({ roomId, memberId }), nudgeScroll);
    function confirmAction(id, label, confirmLabel, action) {
        if (confirming !== id)
            return _jsx("button", { type: "button", disabled: busy || running, className: id === 'delete' ? 'gc-danger' : undefined, onClick: () => setConfirming(id), children: label });
        return _jsxs(_Fragment, { children: [_jsx("button", { type: "button", className: "gc-danger", disabled: busy || running, onClick: () => { setConfirming(''); action(); }, children: confirmLabel }), _jsx("button", { type: "button", disabled: busy || running, onClick: () => setConfirming(''), children: "\u53D6\u6D88" })] });
    }
    const openDrawer = () => { setDrawer(true); };
    const editAnnouncement = () => {
        openDrawer();
        requestAnimationFrame(() => announcementForm.current?.querySelector('textarea')?.focus());
    };
    const announcementForm = useRef(null);
    const [settingsVersion, setSettingsVersion] = useState(0);
    return _jsxs("div", { className: "gc-root", "data-drawer": drawer && loaded, children: [_jsx("style", { children: groupChatCss }), _jsxs("aside", { className: "gc-sidebar", "aria-label": "\u7FA4\u804A\u5217\u8868", children: [_jsxs("div", { className: "gc-row", children: [_jsx("h2", { className: "gc-grow", children: groupChatPanelTitle }), _jsx("button", { type: "button", onClick: create, disabled: busy, children: "+ \u65B0\u5EFA\u7FA4\u804A" })] }), _jsx("div", { className: "gc-rooms", children: rooms?.map(item => {
                            const current = item.id === selected;
                            const last = current ? activeRoom?.messages.at(-1) : undefined;
                            const preview = current && activeRoom
                                ? last && { senderName: last.senderName, text: groupMessagePreview(last) }
                                : item.lastMessagePreview;
                            return _jsxs("button", { type: "button", className: "gc-room", "aria-current": current, disabled: busy, onClick: () => {
                                    if (current)
                                        return;
                                    generation.current++;
                                    setRoom(undefined);
                                    setSelected(item.id);
                                    setDrawer(false);
                                    setError('');
                                }, children: [_jsxs("span", { className: "gc-row", children: [item.pinned && _jsx("span", { className: "gc-tag", children: "\u7F6E\u9876" }), _jsx("strong", { className: "gc-grow gc-ellipsis", children: current && activeRoom ? activeRoom.name : item.name }), _jsxs("small", { children: [current && activeRoom ? activeRoom.members.length : item.memberCount, " \u4EBA"] })] }), _jsxs("span", { className: "gc-row", children: [(current && activeRoom ? run : item.activeRun) && _jsx("span", { className: "gc-tag gc-live", children: "\u53D1\u8A00\u4E2D\u2026" }), _jsx("small", { className: "gc-grow gc-ellipsis", children: preview ? preview.senderName + '：' + preview.text : '暂无消息' })] })] }, item.id);
                        }) })] }), _jsxs("main", { className: "gc-main", children: [!creating && !editing && notice, !activeRoom && rooms?.length === 0 ? _jsxs("div", { className: "gc-empty", children: [_jsx("h2", { children: "\u521B\u5EFA\u7B2C\u4E00\u4E2A\u6A21\u578B\u7FA4\u804A" }), _jsx("button", { type: "button", className: "gc-primary", disabled: busy, onClick: () => change(() => api.createRoom({ name: '多模型研讨群', quickBootstrap: true }), created), children: "\u4E00\u952E\u62C9\u8D77\u672C\u673A\u5DF2\u8BA2\u9605\u6A21\u578B\u5EFA\u7FA4" }), _jsx("button", { type: "button", onClick: create, disabled: busy, children: "\u624B\u52A8\u521B\u5EFA\u7FA4\u804A" })] }) : !activeRoom ? _jsx("div", { className: "gc-empty", children: error ? '群聊加载失败' : '正在加载群聊…' }) : _jsxs(_Fragment, { children: [_jsxs("header", { className: "gc-header gc-row", children: [_jsx("h2", { className: "gc-ellipsis", children: activeRoom.name }), _jsx("span", { className: "gc-tag", children: "\u7FA4\u4E3B" }), _jsxs("small", { children: [activeRoom.members.length, " \u4EBA"] }), _jsx("button", { type: "button", className: "gc-path gc-ellipsis", title: activeRoom.policy.workspaceCwd ?? '绑定工作目录', disabled: busy || Boolean(run), onClick: () => {
                                            if (!pickDirectory)
                                                return openDrawer();
                                            void perform(async () => {
                                                const path = await pickDirectory();
                                                if (!path)
                                                    return;
                                                const next = await read(api.updateRoom({ roomId, policy: { workspaceCwd: path } }));
                                                setRoom(next);
                                                void refresh();
                                            });
                                        }, children: activeRoom.policy.workspaceCwd ?? '选择工作目录' }), _jsxs("div", { className: "gc-header-actions", children: [_jsx(SummaryMenu, { speakers: speakers, disabled: busy || running || !speakers.length, onSelect: summarize }), _jsxs("button", { type: "button", "aria-expanded": drawer, onClick: () => setDrawer(!drawer), children: [_jsxs("svg", { width: "16", height: "16", viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true", children: [_jsx("rect", { x: "2", y: "3", width: "16", height: "14", rx: "3" }), _jsx("path", { d: "M12 3v14" })] }), "\u7FA4\u7BA1\u7406"] })] })] }), run && _jsxs("div", { className: "gc-row gc-progress", children: [_jsxs("span", { className: "gc-grow", children: [phases[run.phase], run.round > 0 && ' · 第 ' + run.round + ' 轮', " ", run.activeMemberNames.join('、')] }), _jsx("button", { type: "button", className: "gc-danger", disabled: busy, onClick: () => change(() => api.stop({ roomId })), children: "\u4E00\u952E\u5168\u7FA4\u558A\u505C" })] }), _jsxs("div", { className: "gc-row gc-announcement", children: [_jsxs("details", { className: "gc-grow", open: true, children: [_jsx("summary", { children: "\u7FA4\u516C\u544A" }), _jsx("div", { children: activeRoom.announcement || '设置群公告，让成员了解讨论目标。' })] }, roomId), _jsx("button", { type: "button", onClick: editAnnouncement, children: "\u7F16\u8F91\u516C\u544A" })] }), _jsx(Conversation, { room: activeRoom, api: api, renderMarkdown: renderMarkdown, change: change, onSummarize: summarize, scrollTick: scrollTick, nudgeScroll: nudgeScroll, busy: busy, invite: () => setEditing('new') }, roomId)] })] }), activeRoom && drawer && _jsxs("aside", { className: "gc-drawer", "aria-label": "\u7FA4\u4E3B\u7BA1\u7406", children: [_jsxs("div", { className: "gc-row", children: [_jsx("h2", { className: "gc-grow", children: "\u7FA4\u8BBE\u7F6E" }), _jsx("button", { type: "button", onClick: () => setDrawer(false), children: "\u6536\u8D77" })] }), _jsxs("form", { ref: announcementForm, className: "gc-stack", onSubmit: e => {
                            e.preventDefault();
                            const data = new FormData(e.currentTarget);
                            const values = roomFields(data);
                            void change(() => api.updateRoom({
                                roomId, ...values, pinned: data.has('pinned'), policy: {
                                    ...values.policy, defaultTrigger: data.get('defaultTrigger') === 'mentioned-only' ? 'mentioned-only' : 'all-active',
                                    freeDiscussionRounds: Number(data.get('freeDiscussionRounds')),
                                },
                            }), () => setSettingsVersion(n => n + 1));
                        }, children: [_jsx(RoomFields, { room: activeRoom, pickDirectory: pickDirectory, onError: setError }), _jsxs("label", { children: ["\u9ED8\u8BA4\u53D1\u8A00\u65B9\u5F0F", _jsxs("select", { name: "defaultTrigger", defaultValue: activeRoom.policy.defaultTrigger, children: [_jsx("option", { value: "all-active", children: "\u5168\u4F53\u672A\u7981\u8A00\u6210\u5458" }), _jsx("option", { value: "mentioned-only", children: "\u4EC5\u70B9\u540D\u6210\u5458" })] })] }), _jsxs("label", { children: ["\u81EA\u7531\u8BA8\u8BBA\u8F6E\u6570", _jsx("select", { name: "freeDiscussionRounds", defaultValue: activeRoom.policy.freeDiscussionRounds, children: [0, 1, 2, 3].map(n => _jsxs("option", { value: n, children: [n, " \u8F6E"] }, n)) })] }), _jsxs("label", { className: "gc-row", children: [_jsx("input", { type: "checkbox", name: "pinned", defaultChecked: activeRoom.pinned }), "\u7F6E\u9876\u6B64\u7FA4\u804A"] }), _jsx("button", { type: "submit", className: "gc-primary", disabled: busy || running, children: "\u4FDD\u5B58\u7FA4\u8BBE\u7F6E" }), _jsxs("div", { className: "gc-row", children: [confirmAction('clear', '清空记录', '确认清空', () => change(() => api.clearMessages({ roomId }), nudgeScroll)), confirmAction('delete', '删除本群', '确认删除', () => {
                                        void perform(async () => {
                                            const result = await read(api.deleteRoom({ roomId }));
                                            if (!result.deleted)
                                                throw new Error('群聊未删除');
                                            setDrawer(false);
                                            setRoom(undefined);
                                            const remaining = rooms?.filter(item => item.id !== roomId) ?? [];
                                            setRooms(remaining);
                                            setSelected(remaining[0]?.id ?? '');
                                            await refresh();
                                        });
                                    })] })] }, `${roomId}:${activeRoom.revision}:${settingsVersion}`), _jsxs("div", { className: "gc-row", children: [_jsx("h2", { className: "gc-grow", children: "\u7FA4\u6210\u5458" }), _jsx("button", { type: "button", disabled: busy || running, onClick: () => setEditing('new'), children: "+ \u62C9\u5165\u8BA2\u9605\u6A21\u578B" })] }), activeRoom.members.map(member => {
                        const option = findModel(catalog.options, member);
                        const memberId = member.id;
                        const status = option?.status ?? 'missing';
                        const bound = Boolean(activeRoom.policy.workspaceCwd);
                        return _jsxs("section", { className: "gc-card gc-stack", "data-muted": member.muted, children: [_jsxs("div", { className: "gc-row", children: [_jsx(Avatar, { name: member.nickname, tone: member.avatarTone }), _jsxs("div", { className: "gc-grow", children: [_jsx("strong", { children: member.nickname }), " ", _jsx("small", { children: member.roleTitle })] })] }), _jsx("span", { className: "gc-tag", children: [option?.providerLabel ?? member.provider, option?.modelLabel ?? member.model, member.effort].filter(Boolean).join(' · ') }), _jsxs("div", { className: "gc-row", children: [_jsx("span", { className: status === 'ready' ? 'gc-live' : 'gc-warn', title: option?.statusNote, children: option ? readiness[status] : '模型不可用' }), member.muted && _jsx("span", { className: "gc-tag gc-muted-badge", children: "\u5DF2\u7981\u8A00" }), status === 'not-enabled' && _jsx("button", { type: "button", disabled: busy, onClick: enable, children: "\u4E00\u952E\u542F\u7528 CLI" })] }), _jsxs("div", { className: "gc-row", children: [_jsx("button", { type: "button", "aria-pressed": member.muted, className: member.muted ? 'gc-muted-toggle' : undefined, disabled: busy || running, onClick: () => change(() => api.updateMember({ roomId, memberId, muted: !member.muted })), children: "\u7981\u8A00" }), _jsx("button", { type: "button", "aria-pressed": member.allowWorkspaceWrite, disabled: busy || running || (!member.allowWorkspaceWrite && (!bound || !option?.supportsWorkspaceWrite)), onClick: () => change(() => api.updateMember({ roomId, memberId, allowWorkspaceWrite: !member.allowWorkspaceWrite })), children: "\u5141\u8BB8\u6539\u6587\u4EF6" }), !bound && _jsx("small", { children: "\u8BF7\u5148\u7ED1\u5B9A\u5DE5\u4F5C\u76EE\u5F55" })] }), _jsxs("div", { className: "gc-row", children: [_jsx("button", { type: "button", disabled: busy || running || member.muted, onClick: () => summarize(memberId), children: "\u70B9\u540D\u603B\u7ED3" }), _jsx("button", { type: "button", disabled: busy || running, onClick: () => setEditing(member), children: "\u7F16\u8F91" }), confirmAction('remove:' + memberId, '移出', '确认移出', () => change(() => api.removeMember({ roomId, memberId }), nudgeScroll))] })] }, memberId);
                    })] }), creating && _jsxs(Modal, { title: "\u65B0\u5EFA\u7FA4\u804A", close: close, children: [notice, _jsxs("form", { className: "gc-stack", onSubmit: e => {
                            e.preventDefault();
                            const data = new FormData(e.currentTarget);
                            const keys = data.getAll('model');
                            const used = new Set();
                            const initialMembers = catalog.options.filter(o => keys.includes(o.key)).map(o => {
                                const base = (o.model && o.modelLabel.trim() || o.providerLabel.trim()).slice(0, 60);
                                let nickname = base;
                                for (let n = 2; used.has(nickname.toLowerCase()); n++)
                                    nickname = base.slice(0, 55) + '-' + n;
                                used.add(nickname.toLowerCase());
                                return { nickname, backend: o.backend, provider: o.provider, model: o.model };
                            });
                            void change(() => api.createRoom({ ...roomFields(data), quickBootstrap: quick, initialMembers: quick ? undefined : initialMembers }), created);
                        }, children: [_jsx(RoomFields, { pickDirectory: pickDirectory, onError: setError }), _jsxs("label", { className: "gc-row", children: [_jsx("input", { type: "checkbox", checked: quick, onChange: e => setQuick(e.target.checked) }), "\u81EA\u52A8\u62C9\u5165\u672C\u673A\u5DF2\u8BA2\u9605\u6A21\u578B"] }), !quick && _jsxs("fieldset", { children: [_jsx("legend", { children: "\u521D\u59CB\u6210\u5458" }), _jsxs("div", { className: "gc-checklist", children: [groupOptionsByProvider(catalog.options).map(([providerLabel, models]) => _jsxs("div", { className: "gc-group", children: [_jsx("strong", { className: "gc-group-title", children: providerLabel }), models.map(o => _jsxs("label", { className: "gc-row", children: [_jsx("input", { type: "checkbox", name: "model", value: o.key, disabled: o.status === 'missing', checked: pickedKeys.includes(o.key), onChange: e => {
                                                                    const checked = e.target.checked;
                                                                    setPickedKeys(keys => checked ? [...keys, o.key] : keys.filter(key => key !== o.key));
                                                                } }), o.modelLabel, " \u00B7 ", readiness[o.status]] }, o.key))] }, providerLabel)), !catalog.options.length && _jsx("small", { children: "\u6682\u65E0\u8BA2\u9605\u6A21\u578B\uFF0C\u53EF\u7A0D\u540E\u9080\u8BF7" })] })] }), !quick && catalog.options.some(o => pickedKeys.includes(o.key) && o.status !== 'ready') &&
                                _jsx("small", { className: "gc-warn", role: "status", children: "\u5DF2\u52FE\u9009\u672A\u5C31\u7EEA\u6A21\u578B\uFF0C\u5165\u7FA4\u540E\u9700\u5148\u767B\u5F55\u6216\u542F\u7528\u624D\u80FD\u53D1\u8A00\u3002" }), catalog.canEnableInstalledClis && _jsx("button", { type: "button", disabled: busy, onClick: enable, children: "\u4E00\u952E\u542F\u7528\u672C\u673A CLI" }), _jsx("button", { type: "submit", disabled: busy, className: "gc-primary", children: "\u521B\u5EFA\u7FA4\u804A" })] })] }), editing && activeRoom && _jsxs(Modal, { title: editing === 'new' ? '拉入订阅模型' : '编辑成员', close: close, children: [notice, _jsx(MemberForm, { member: editing === 'new' ? undefined : editing, catalog: catalog, busy: busy, bound: Boolean(activeRoom.policy.workspaceCwd), enable: enable, save: (option, values) => {
                            if (editing === 'new') {
                                void change(() => api.addMember({
                                    roomId, backend: option.backend, provider: option.provider, model: option.model, ...values,
                                }), () => { close(); nudgeScroll(); });
                            }
                            else {
                                void change(() => api.updateMember({
                                    roomId, memberId: editing.id, ...values, model: option.model ?? null, effort: values.effort ?? null,
                                }), close);
                            }
                        } }, editing === 'new' ? 'new' : editing.id)] })] });
}
function MemberForm({ member, catalog, busy, bound, enable, save }) {
    const providers = groupOptionsByProvider(catalog.options, o => !member || (o.provider === member.provider && o.backend === member.backend));
    const options = providers.flatMap(([, models]) => models);
    const initial = member && findModel(options, member);
    const [key, setKey] = useState(initial?.key);
    const option = options.find(o => o.key === key) ?? (member ? undefined : options.find(o => o.status === 'ready') ?? options[0]);
    const canWrite = bound && option?.supportsWorkspaceWrite;
    return _jsxs("form", { className: "gc-stack", onSubmit: e => {
            e.preventDefault();
            if (!option)
                return;
            const data = new FormData(e.currentTarget);
            save(option, {
                nickname: field(data, 'nickname'), roleTitle: field(data, 'roleTitle'), persona: field(data, 'persona'),
                effort: field(data, 'effort') || undefined, avatarTone: field(data, 'avatarTone'),
                allowWorkspaceWrite: Boolean(canWrite && data.has('allowWorkspaceWrite')),
            });
        }, children: [_jsxs("label", { children: ["\u8BA2\u9605\u6A21\u578B", _jsxs("select", { required: true, value: option?.key ?? '', onChange: e => setKey(e.target.value), children: [!option && _jsx("option", { value: "", children: "\u8BF7\u9009\u62E9\u53EF\u7528\u6A21\u578B" }), providers.map(([providerLabel, models]) => _jsx("optgroup", { label: providerLabel, children: models.map(o => _jsxs("option", { value: o.key, children: [o.modelLabel, " \u00B7 ", readiness[o.status]] }, o.key)) }, providerLabel))] })] }), option && option.status !== 'ready' && _jsxs("small", { className: "gc-warn", role: "status", children: ["\u5F53\u524D\u6A21\u578B\u72B6\u6001\u4E3A\u300C", readiness[option.status], "\u300D\uFF08", option.statusNote, "\uFF09\uFF0C\u62C9\u5165\u540E\u6682\u65E0\u6CD5\u53D1\u8A00\u3002"] }), catalog.canEnableInstalledClis && _jsx("button", { type: "button", disabled: busy, onClick: enable, children: "\u4E00\u952E\u542F\u7528\u672C\u673A CLI" }), _jsxs("label", { children: ["\u6635\u79F0", _jsx("input", { required: true, name: "nickname", maxLength: 60, defaultValue: member?.nickname, placeholder: option?.modelLabel })] }), _jsxs("label", { children: ["\u89D2\u8272\u540D\u79F0", _jsx("input", { name: "roleTitle", maxLength: 60, defaultValue: member?.roleTitle })] }), _jsxs("label", { children: ["\u89D2\u8272\u8BBE\u5B9A", _jsx("textarea", { name: "persona", rows: 4, maxLength: 1200, defaultValue: member?.persona })] }), _jsxs("label", { children: ["\u63A8\u7406\u5F3A\u5EA6", _jsxs("select", { name: "effort", defaultValue: option === initial ? member?.effort : '', children: [_jsx("option", { value: "", children: "\u9ED8\u8BA4" }), option?.efforts.map(e => _jsx("option", { children: e }, e))] }, option?.key)] }), _jsxs("label", { children: ["\u5934\u50CF\u989C\u8272", _jsx("select", { name: "avatarTone", defaultValue: member?.avatarTone ?? 'blue', children: Object.entries(tones).map(([value, label]) => _jsx("option", { value: value, children: label }, value)) })] }), _jsxs("label", { className: "gc-row", children: [_jsx("input", { name: "allowWorkspaceWrite", type: "checkbox", disabled: !canWrite, defaultChecked: Boolean(canWrite && option === initial && member?.allowWorkspaceWrite) }, option?.key), "\u5141\u8BB8\u6539\u6587\u4EF6", !bound ? '（请先绑定工作目录）' : !canWrite ? '（模型不支持）' : ''] }), _jsx("button", { type: "submit", className: "gc-primary", disabled: busy || !option, children: member ? '保存成员' : '拉入群聊' })] });
}
function Conversation({ room, api, renderMarkdown, busy, change, invite, onSummarize, scrollTick, nudgeScroll }) {
    const roomId = room.id;
    const composerId = useId();
    const input = useRef(null);
    const stream = useRef(null);
    const pinned = useRef(true);
    const [above, setAbove] = useState(false);
    const [content, setContent] = useState('');
    const [replyId, setReplyId] = useState('');
    const [authorizeWrite, setAuthorizeWrite] = useState(false);
    const [menu, setMenu] = useState();
    const speakers = room.members.filter(m => !m.muted);
    const lastValidTurn = [...room.messages].reverse().find(m => m.senderKind !== 'system' && m.status !== 'recalled' && m.status !== 'failed');
    const names = ['全体成员', ...speakers.map(m => m.nickname)];
    const matches = menu ? names.filter(name => name.toLowerCase().startsWith(content.slice(menu.start + 1, menu.end).toLowerCase())) : [];
    const index = menu && menu.index < matches.length ? menu.index : 0;
    const reply = room.messages.find(msg => msg.id === replyId && msg.status !== 'recalled');
    const targets = authorizeWrite ? parseGroupMentions(content, room.members) : undefined;
    const needsMention = Boolean(targets && !targets.mentionAll && !speakers.some(m => targets.memberIds.includes(m.id)));
    useEffect(() => { setAuthorizeWrite(false); }, [room.policy.workspaceCwd]);
    useLayoutEffect(() => {
        const el = stream.current;
        if (el && pinned.current)
            el.scrollTop = el.scrollHeight;
    }, [room.messages]);
    useLayoutEffect(() => {
        if (scrollTick > 0)
            bottom();
    }, [scrollTick]);
    function bottom() {
        pinned.current = true;
        setAbove(false);
        if (stream.current)
            stream.current.scrollTop = stream.current.scrollHeight;
    }
    function mention(name) {
        const el = input.current;
        if (!el)
            return;
        const before = content.slice(0, menu?.start ?? el.selectionStart);
        const prefix = before + (before && !/\s$/.test(before) ? ' ' : '') + '@' + name + ' ';
        const next = prefix + content.slice(menu?.end ?? el.selectionEnd);
        if (next.length > 24000)
            return;
        setContent(next);
        setMenu(undefined);
        el.focus();
        requestAnimationFrame(() => el.setSelectionRange(prefix.length, prefix.length));
    }
    return _jsxs(_Fragment, { children: [_jsxs("div", { className: "gc-history", children: [_jsxs("div", { ref: stream, className: "gc-stream", role: "log", "aria-label": "\u7FA4\u804A\u6D88\u606F", onScroll: e => {
                            const el = e.currentTarget;
                            pinned.current = el.scrollHeight - el.clientHeight - el.scrollTop <= 64;
                            setAbove(!pinned.current);
                        }, children: [!room.messages.length && _jsx("div", { className: "gc-empty", children: room.members.length ? '发送第一条消息，或用 @ 点名成员。' :
                                    _jsx("button", { type: "button", onClick: invite, disabled: busy, children: "+ \u62C9\u5165\u8BA2\u9605\u6A21\u578B" }) }), room.messages.map(msg => {
                                if (msg.status === 'recalled')
                                    return _jsxs("div", { className: "gc-msg-system", children: [msg.senderName, " \u7684\u6D88\u606F\u5DF2\u64A4\u56DE"] }, msg.id);
                                const recall = _jsx("button", { type: "button", disabled: busy, onClick: () => change(() => api.recallMessage({ roomId, messageId: msg.id })), children: "\u64A4\u56DE" });
                                if (msg.senderKind === 'system')
                                    return _jsxs("div", { className: "gc-msg-system", children: [msg.content, " ", _jsx("span", { className: "gc-actions", children: recall })] }, msg.id);
                                const member = room.members.find(m => m.id === msg.senderId);
                                const owner = msg.senderKind === 'owner';
                                const quoted = room.messages.find(item => item.id === msg.replyToMessageId);
                                return _jsxs("article", { className: owner ? 'gc-msg-owner' : 'gc-msg-member', "data-status": msg.status, children: [!owner && _jsx(Avatar, { name: msg.senderName, tone: member?.avatarTone }), _jsxs("div", { className: "gc-body", children: [owner ? _jsxs("div", { className: "gc-row gc-meta gc-meta-owner", children: [_jsx("span", { className: "gc-tag", children: "\u7FA4\u4E3B" }), msg.writeAuthorized && _jsx("span", { className: "gc-tag gc-warn", children: "\u672C\u6761\u6388\u6743\u6539\u6587\u4EF6" })] }) : _jsxs("div", { className: "gc-row gc-meta", children: [_jsx("strong", { children: msg.senderName }), msg.senderRoleTitle && _jsx("small", { children: msg.senderRoleTitle }), msg.providerBadge && _jsx("span", { className: "gc-tag", children: msg.providerBadge }), msg.roundKind && _jsxs("span", { className: "gc-tag", children: [phases[msg.roundKind], msg.roundKind === 'discussion' && ' #' + (msg.roundNumber ?? 1)] }), msg.writeAuthorized && _jsx("span", { className: "gc-tag gc-warn", children: "\u5DF2\u6388\u6743\u6539\u6587\u4EF6" }), msg.status === 'streaming' && _jsx("span", { className: "gc-live", children: "\u53D1\u8A00\u4E2D\u2026" })] }), quoted && _jsx("div", { className: "gc-quote gc-ellipsis", children: quoted.status === 'recalled' ? '引用消息已撤回' : quoted.senderName + '：' + quoted.content }), msg.reasoning && _jsxs("details", { className: "gc-reason", children: [_jsx("summary", { children: "\u63A8\u7406\u8FC7\u7A0B" }), msg.reasoning] }), _jsx("div", { className: renderMarkdown && !owner ? 'gc-markdown' : 'gc-text', children: renderMarkdown && !owner ? renderMarkdown(msg.content) : msg.content }), msg.status === 'failed' && _jsx("div", { className: "gc-error", children: msg.error || '发言失败' }), msg.status === 'stopped' && _jsx("span", { className: "gc-tag", children: "\u5DF2\u505C\u6B62" }), !!msg.changedFiles?.length && _jsx("div", { className: "gc-row", children: msg.changedFiles.map(file => _jsx("code", { className: "gc-tag", children: file }, file)) }), _jsxs("div", { className: "gc-actions gc-row", children: [!owner && member && !member.muted && !(msg.status === 'failed' && !msg.content.trim()) && _jsx("button", { type: "button", onClick: () => {
                                                                setReplyId(msg.id);
                                                                mention(member.nickname);
                                                            }, children: "@Ta \u8FFD\u95EE" }), !owner && member && !member.muted && msg.status === 'failed' && msg.roundKind === 'summary' && !room.activeRun &&
                                                            _jsx("button", { type: "button", disabled: busy, onClick: () => onSummarize(member.id), children: "\u91CD\u8BD5\u603B\u7ED3" }), msg.status === 'streaming' && _jsx("button", { type: "button", className: "gc-danger", disabled: busy, onClick: () => change(() => api.stop({ roomId, memberId: msg.senderId })), children: "\u505C\u6B62\u6B64\u6210\u5458" }), recall] })] })] }, msg.id);
                            })] }), above && _jsx("button", { type: "button", className: "gc-bottom", onClick: bottom, children: "\u56DE\u5230\u5E95\u90E8" })] }), _jsxs("form", { className: "gc-composer", onSubmit: e => {
                    e.preventDefault();
                    if (!content.trim() || busy || needsMention)
                        return;
                    void change(() => api.sendMessage({
                        roomId, content: content.trim(), replyToMessageId: reply?.id,
                        authorizeWrite: Boolean(room.policy.workspaceCwd && authorizeWrite),
                    }), () => {
                        setContent('');
                        setMenu(undefined);
                        setReplyId('');
                        setAuthorizeWrite(false);
                        bottom();
                        input.current?.focus();
                    });
                }, children: [reply && _jsxs("div", { className: "gc-quote gc-row", children: [_jsxs("span", { className: "gc-grow gc-ellipsis", children: [reply.senderName, "\uFF1A", reply.content] }), _jsx("button", { type: "button", onClick: () => setReplyId(''), children: "\u53D6\u6D88\u5F15\u7528" })] }), _jsx("div", { className: "gc-chips", children: names.map(name => _jsxs("button", { type: "button", disabled: busy, onClick: () => mention(name), children: ["@", name] }, name)) }), _jsxs("div", { className: "gc-editor", children: [matches.length > 0 && _jsx("div", { role: "listbox", id: composerId + '-list', "aria-label": "\u70B9\u540D\u6210\u5458", className: "gc-menu", children: matches.map((name, i) => _jsxs("button", { type: "button", role: "option", id: composerId + '-' + i, "aria-selected": index === i, tabIndex: -1, onMouseDown: e => e.preventDefault(), onClick: () => mention(name), children: ["@", name] }, name)) }), _jsx("label", { htmlFor: composerId, className: "gc-sr-only", children: "\u7FA4\u4E3B\u53D1\u8A00\u8F93\u5165\u6846" }), _jsx("textarea", { id: composerId, className: "gc-composer-input", ref: input, value: content, readOnly: busy, maxLength: 24000, placeholder: "\u8F93\u5165\u6D88\u606F\uFF0C@ \u70B9\u540D\u6210\u5458\uFF0CShift + Enter \u6362\u884C", "aria-autocomplete": "list", "aria-controls": matches.length ? composerId + '-list' : undefined, "aria-activedescendant": matches.length ? composerId + '-' + index : undefined, onClick: () => setMenu(undefined), onBlur: () => setMenu(undefined), onChange: e => {
                                    const { value, selectionStart } = e.currentTarget;
                                    setContent(value);
                                    const token = /@[^@\s]*$/.exec(value.slice(0, selectionStart));
                                    setMenu(token ? { start: token.index, end: selectionStart, index: 0 } : undefined);
                                }, onKeyDown: e => {
                                    if (menu && matches.length && ['ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(e.key)) {
                                        e.preventDefault();
                                        if (e.nativeEvent.isComposing || e.keyCode === 229)
                                            return;
                                        if (e.key === 'Escape')
                                            setMenu(undefined);
                                        else if (e.key === 'Enter')
                                            mention(matches[index]);
                                        else {
                                            const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
                                            setMenu({ ...menu, index: next });
                                            document.getElementById(composerId + '-' + next)?.scrollIntoView?.({ block: 'nearest' });
                                        }
                                        return;
                                    }
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault();
                                        if (e.nativeEvent.isComposing || e.keyCode === 229)
                                            return;
                                        e.currentTarget.form?.requestSubmit();
                                    }
                                } })] }), _jsxs("div", { className: "gc-row", children: [room.policy.workspaceCwd !== null && _jsxs("label", { className: "gc-row", children: [_jsx("input", { type: "checkbox", checked: authorizeWrite, disabled: busy, onChange: e => setAuthorizeWrite(e.target.checked) }), "\u672C\u6761\u6388\u6743\u70B9\u540D\u6210\u5458\u6539\u6587\u4EF6"] }), needsMention && _jsx("small", { role: "status", children: "\u8BF7\u5148 @ \u672A\u7981\u8A00\u6210\u5458\uFF0C\u6216\u53D6\u6D88\u6388\u6743" }), targets?.mentionAll && _jsx("span", { className: "gc-warn", role: "status", children: "\u672C\u6761\u5C06\u6388\u6743\u5168\u4F53\u672A\u7981\u8A00\u6210\u5458" }), _jsx("div", { className: "gc-grow" }), !room.activeRun && speakers.length > 0 && Boolean(lastValidTurn) && !(lastValidTurn?.roundKind === 'summary' && lastValidTurn?.status === 'completed') &&
                                _jsx("button", { type: "button", disabled: busy, onClick: () => change(() => api.continueDiscussion({ roomId, rounds: 1 }), nudgeScroll), children: "\u7EE7\u7EED\u81EA\u7531\u8BC4\u8BAE 1 \u8F6E" }), _jsx("button", { type: "submit", className: "gc-primary", disabled: busy || needsMention || !content.trim(), children: "\u53D1\u9001" })] })] })] });
}
