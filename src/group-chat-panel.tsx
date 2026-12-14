import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import { groupMessagePreview, parseGroupMentions } from './group-chat-contract.js';
import type {
  GroupAvatarTone, GroupChatRemoteApi, GroupMember, GroupRoomSummaryView,
  GroupRoomView, SubscribedCatalogView, SubscribedModelOption,
} from './group-chat-contract.js';
import { groupChatCss } from './group-chat-styles.js';

export const groupChatPanelTitle = '模型群聊';

interface PanelProps {
  api: GroupChatRemoteApi;
  renderMarkdown?: (text: string) => React.ReactNode;
  pickDirectory?: () => Promise<string | null | undefined>;
}

const phases = { direct: '首轮发言', discussion: '自由讨论', summary: '阶段总结' };
const readiness = {
  ready: '已就绪', 'not-enabled': '尚未启用', 'signed-out': '未登录',
  'rate-limited': '限流冷却', missing: '未安装',
};
const tones = { blue: '蓝色', violet: '紫色', emerald: '绿色', amber: '琥珀', rose: '玫红', cyan: '青色' };
const emptyCatalog: SubscribedCatalogView = { options: [], canEnableInstalledClis: false };

async function read<T>(request: Promise<RemoteResult<T>>) {
  const result = await request;
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

function describe(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function groupOptionsByProvider(options: SubscribedModelOption[], filter?: (o: SubscribedModelOption) => boolean) {
  const groups = new Map<string, SubscribedModelOption[]>();
  const readyProviders = new Set<string>();
  for (const o of options) {
    if (filter && !filter(o)) continue;
    if (!groups.has(o.providerLabel)) groups.set(o.providerLabel, []);
    groups.get(o.providerLabel)!.push(o);
    if (o.status === 'ready') readyProviders.add(o.providerLabel);
  }
  return [...groups].sort(([a], [b]) => Number(readyProviders.has(b)) - Number(readyProviders.has(a)));
}

function findModel(options: SubscribedModelOption[], member: GroupMember) {
  return options.find(o => o.provider === member.provider && o.backend === member.backend && o.model === member.model);
}

function Avatar({ name, tone }: { name: string; tone?: GroupAvatarTone }) {
  return <span aria-hidden="true" className="gc-avatar" data-tone={tone ?? 'blue'}>{Array.from(name)[0]}</span>;
}

function Modal({ title, close, children }: {
  title: string; close: () => void; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  function outside(e: React.PointerEvent<HTMLDialogElement>) {
    if (e.target !== e.currentTarget || (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype)) return false;
    const rect = e.currentTarget.getBoundingClientRect();
    return e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
  }
  const id = useId();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof el.showModal === 'function') el.showModal();
    else el.setAttribute('open', '');
    return () => {
      if (typeof el.close === 'function') el.close();
      else el.removeAttribute('open');
    };
  }, []);
  return (
    <dialog ref={ref} className="gc-dialog" aria-labelledby={id} {...({ closedby: 'any' } as Record<string, unknown>)}
      onClose={e => { if (!e.currentTarget.open) close(); }}
      onPointerDown={e => { pressedOutside.current = outside(e); }}
      onPointerCancel={() => { pressedOutside.current = false; }}
      onPointerUp={e => {
        const dismiss = pressedOutside.current && outside(e);
        pressedOutside.current = false;
        if (dismiss) close();
      }}>
      <div className="gc-row"><h2 className="gc-grow" id={id}>{title}</h2>
        <button type="button" onClick={close}>关闭</button>
      </div>
      {children}
    </dialog>
  );
}

function SummaryMenu({ speakers, disabled, onSelect }: {
  speakers: GroupMember[]; disabled: boolean; onSelect: (memberId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    if (disabled || !speakers.length) {
      setOpen(false);
      return;
    }
    function dismiss(e: Event) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open, disabled, speakers.length]);

  function focusItem(index: number) {
    menuRef.current?.querySelectorAll('button')[index]?.focus();
  }

  return <div className="gc-summary-wrap" ref={wrapRef}>
    <button ref={triggerRef} type="button" aria-haspopup="menu" aria-expanded={open} disabled={disabled}
      onClick={() => setOpen(v => !v)} onKeyDown={e => {
        if (e.key === 'ArrowDown' && !disabled && speakers.length) {
          e.preventDefault();
          setOpen(true);
          requestAnimationFrame(() => focusItem(0));
        } else if (e.key === 'Escape' && open) {
          e.preventDefault();
          setOpen(false);
        }
      }}>点名总结 <span aria-hidden="true">▾</span></button>
    {open && !disabled && <div ref={menuRef} className="gc-summary-menu" role="menu" aria-label="选择总结成员"
      onKeyDown={e => {
        const index = Array.from(e.currentTarget.children).indexOf(e.target as Element);
        const count = speakers.length;
        switch (e.key) {
          case 'ArrowDown': focusItem((index + 1) % count); break;
          case 'ArrowUp': focusItem((index + count - 1) % count); break;
          case 'Home': focusItem(0); break;
          case 'End': focusItem(count - 1); break;
          case 'Escape': setOpen(false); triggerRef.current?.focus(); break;
          case 'Tab': setOpen(false); return;
          default: return;
        }
        e.preventDefault();
      }}>
      {speakers.map(m => <button key={m.id} type="button" role="menuitem"
        onClick={() => { setOpen(false); onSelect(m.id); }}>{m.nickname}</button>)}
    </div>}
  </div>;
}

function Workspace({ initial, pickDirectory, onError }: {
  initial?: string | null; pickDirectory?: PanelProps['pickDirectory']; onError: (error: string) => void;
}) {
  const [path, setPath] = useState(initial ?? '');
  return <>
    <label>工作目录<input name="workspaceCwd" maxLength={500} placeholder="未绑定，仅读取对话" value={path}
      onChange={e => setPath(e.target.value)} /></label>
    <div className="gc-row">
      {pickDirectory && <button type="button" onClick={async () => {
        try {
          const dir = await pickDirectory();
          if (dir) setPath(dir);
        } catch (error) { onError(describe(error)); }
      }}>选择目录</button>}
      <button type="button" disabled={!path} onClick={() => setPath('')}>只读解除</button>
      <small>解除绑定后无法改文件</small>
    </div>
  </>;
}

function field(data: FormData, name: string) {
  return String(data.get(name) ?? '').trim();
}

function RoomFields({ room, pickDirectory, onError }: {
  room?: GroupRoomView; pickDirectory?: PanelProps['pickDirectory']; onError: (error: string) => void;
}) {
  return <>
    <label>群名称<input name="name" required maxLength={80} defaultValue={room?.name} /></label>
    <label>群公告<textarea name="announcement" rows={3} maxLength={4000} defaultValue={room?.announcement} /></label>
    <Workspace initial={room?.policy.workspaceCwd} pickDirectory={pickDirectory} onError={onError} />
  </>;
}

function roomFields(data: FormData) {
  return {
    name: field(data, 'name'), announcement: field(data, 'announcement'),
    policy: { workspaceCwd: field(data, 'workspaceCwd') || null },
  };
}

export function GroupChatPanel({ api, renderMarkdown, pickDirectory }: PanelProps) {
  const [rooms, setRooms] = useState<GroupRoomSummaryView[]>();
  const [room, setRoom] = useState<GroupRoomView>();
  const [selected, setSelected] = useState('');
  const [catalog, setCatalog] = useState(emptyCatalog);
  const [drawer, setDrawer] = useState(false);
  const [creating, setCreating] = useState(false);
  const [pickedKeys, setPickedKeys] = useState<string[]>([]);
  const [confirming, setConfirming] = useState('');
  const [scrollTick, setScrollTick] = useState(0);
  const nudgeScroll = () => setScrollTick(n => n + 1);
  const [quick, setQuick] = useState(false);
  const [editing, setEditing] = useState<GroupMember | 'new'>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const listVersion = useRef(0);
  const mounted = useRef(false);

  const refresh = useCallback(async () => {
    const version = ++listVersion.current;
    try {
      const list = await read(api.listRooms());
      if (!mounted.current || version !== listVersion.current) return;
      setRooms(list);
      setSelected(id => list.some(item => item.id === id) ? id : list[0]?.id ?? '');
    } catch (err) {
      if (mounted.current && version === listVersion.current) setError(describe(err));
    }
  }, [api]);

  useEffect(() => {
    mounted.current = true;
    let disposed = false;
    void refresh();
    void read(api.catalog({})).then(value => {
      if (!disposed) setCatalog(value);
    }).catch(err => { if (!disposed) setError(describe(err)); });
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
    if (!selected || (loaded && !running)) return;
    let disposed = false;
    let polling = false;
    async function fetchRoom() {
      if (polling) return;
      polling = true;
      const version = generation.current;
      try {
        const next = await read(api.getRoom({ roomId: selected }));
        if (disposed || version !== generation.current) return;
        setRoom(next);
        if (running && !next.activeRun) void refresh();
      } catch (err) {
        if (!disposed && version === generation.current) setError(describe(err));
      } finally { polling = false; }
    }
    if (!loaded) void fetchRoom();
    const timer = running ? setInterval(fetchRoom, 300) : undefined;
    return () => { disposed = true; clearInterval(timer); };
  }, [api, selected, loaded, running, refresh, retry]);

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (err) { if (mounted.current) setError(describe(err)); }
    finally { if (mounted.current) setBusy(false); }
  }

  function close() {
    setPickedKeys([]);
    setCreating(false);
    setEditing(undefined);
    setError('');
  }

  function change(action: () => ReturnType<GroupChatRemoteApi['getRoom']>, done?: () => void) {
    return perform(async () => {
      const next = await read(action());
      if (!mounted.current) return;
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
      if (mounted.current) setCatalog(value);
    }).catch(err => { if (mounted.current) setError(describe(err)); });
  }
  const create = () => { setPickedKeys([]); setQuick(false); setError(''); setCreating(true); };
  const notice = error && <div role="alert" className="gc-error gc-row">
    <span className="gc-grow">{error}</span>
    <button type="button" onClick={() => {
      setError('');
      if (!rooms) void refresh();
      if (!loaded) setRetry(n => n + 1);
    }}>{loaded ? '知道了' : '重试'}</button>
  </div>;
  const roomId = selected;
  useEffect(() => { setConfirming(''); }, [roomId, drawer]);
  const run = activeRoom?.activeRun;
  const speakers = activeRoom?.members.filter(m => !m.muted) ?? [];
  const summarize = (memberId: string) => change(() => api.summarize({ roomId, memberId }), nudgeScroll);
  function confirmAction(id: string, label: string, confirmLabel: string, action: () => void) {
    if (confirming !== id) return <button type="button" disabled={busy || running}
      className={id === 'delete' ? 'gc-danger' : undefined} onClick={() => setConfirming(id)}>{label}</button>;
    return <>
      <button type="button" className="gc-danger" disabled={busy || running}
        onClick={() => { setConfirming(''); action(); }}>{confirmLabel}</button>
      <button type="button" disabled={busy || running} onClick={() => setConfirming('')}>取消</button>
    </>;
  }
  const openDrawer = () => { setDrawer(true); };
  const editAnnouncement = () => {
    openDrawer();
    requestAnimationFrame(() => announcementForm.current?.querySelector('textarea')?.focus());
  };
  const announcementForm = useRef<HTMLFormElement>(null);
  const [settingsVersion, setSettingsVersion] = useState(0);

  return <div className="gc-root" data-drawer={drawer && loaded}>
    <style>{groupChatCss}</style>
    <aside className="gc-sidebar" aria-label="群聊列表">
      <div className="gc-row"><h2 className="gc-grow">{groupChatPanelTitle}</h2>
        <button type="button" onClick={create} disabled={busy}>+ 新建群聊</button>
      </div>
      <div className="gc-rooms">
        {rooms?.map(item => {
          const current = item.id === selected;
          const last = current ? activeRoom?.messages.at(-1) : undefined;
          const preview = current && activeRoom
            ? last && { senderName: last.senderName, text: groupMessagePreview(last) }
            : item.lastMessagePreview;
          return <button type="button" className="gc-room" key={item.id} aria-current={current} disabled={busy}
            onClick={() => {
              if (current) return;
              generation.current++;
              setRoom(undefined);
              setSelected(item.id);
              setDrawer(false);
              setError('');
            }}>
            <span className="gc-row">
              {item.pinned && <span className="gc-tag">置顶</span>}
              <strong className="gc-grow gc-ellipsis">{current && activeRoom ? activeRoom.name : item.name}</strong>
              <small>{current && activeRoom ? activeRoom.members.length : item.memberCount} 人</small>
            </span>
            <span className="gc-row">
              {(current && activeRoom ? run : item.activeRun) && <span className="gc-tag gc-live">发言中…</span>}
              <small className="gc-grow gc-ellipsis">{preview ? preview.senderName + '：' + preview.text : '暂无消息'}</small>
            </span>
          </button>;
        })}
      </div>
    </aside>
    <main className="gc-main">
      {!creating && !editing && notice}
      {!activeRoom && rooms?.length === 0 ? <div className="gc-empty">
        <h2>创建第一个模型群聊</h2>
        <button type="button" className="gc-primary" disabled={busy}
          onClick={() => change(() => api.createRoom({ name: '多模型研讨群', quickBootstrap: true }), created)}>一键拉起本机已订阅模型建群</button>
        <button type="button" onClick={create} disabled={busy}>手动创建群聊</button>
      </div> : !activeRoom ? <div className="gc-empty">{error ? '群聊加载失败' : '正在加载群聊…'}</div> : <>
        <header className="gc-header gc-row">
          <h2 className="gc-ellipsis">{activeRoom.name}</h2><span className="gc-tag">群主</span>
          <small>{activeRoom.members.length} 人</small>
          <button type="button" className="gc-path gc-ellipsis" title={activeRoom.policy.workspaceCwd ?? '绑定工作目录'}
            disabled={busy || Boolean(run)} onClick={() => {
              if (!pickDirectory) return openDrawer();
              void perform(async () => {
                const path = await pickDirectory();
                if (!path) return;
                const next = await read(api.updateRoom({ roomId, policy: { workspaceCwd: path } }));
                setRoom(next);
                void refresh();
              });
            }}>{activeRoom.policy.workspaceCwd ?? '选择工作目录'}</button>
          <div className="gc-header-actions">
            <SummaryMenu speakers={speakers} disabled={busy || running || !speakers.length} onSelect={summarize} />
            <button type="button" aria-expanded={drawer} onClick={() => setDrawer(!drawer)}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <rect x="2" y="3" width="16" height="14" rx="3"/><path d="M12 3v14"/>
              </svg>群管理
            </button>
          </div>
        </header>
        {run && <div className="gc-row gc-progress">
          <span className="gc-grow">{phases[run.phase]}{run.round > 0 && ' · 第 ' + run.round + ' 轮'} {run.activeMemberNames.join('、')}</span>
          <button type="button" className="gc-danger" disabled={busy} onClick={() => change(() => api.stop({ roomId }))}>一键全群喊停</button>
        </div>}
        <div className="gc-row gc-announcement">
          <details className="gc-grow" key={roomId} open>
            <summary>群公告</summary><div>{activeRoom.announcement || '设置群公告，让成员了解讨论目标。'}</div>
          </details>
          <button type="button" onClick={editAnnouncement}>编辑公告</button>
        </div>
        <Conversation key={roomId} room={activeRoom} api={api} renderMarkdown={renderMarkdown} change={change}
          onSummarize={summarize} scrollTick={scrollTick} nudgeScroll={nudgeScroll}
          busy={busy} invite={() => setEditing('new')} />
      </>}
    </main>
    {activeRoom && drawer && <aside className="gc-drawer" aria-label="群主管理">
      <div className="gc-row"><h2 className="gc-grow">群设置</h2>
        <button type="button" onClick={() => setDrawer(false)}>收起</button>
      </div>
      <form ref={announcementForm} className="gc-stack" key={`${roomId}:${activeRoom.revision}:${settingsVersion}`}
        onSubmit={e => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const values = roomFields(data);
          void change(() => api.updateRoom({
            roomId, ...values, pinned: data.has('pinned'), policy: {
              ...values.policy, defaultTrigger: data.get('defaultTrigger') === 'mentioned-only' ? 'mentioned-only' : 'all-active',
              freeDiscussionRounds: Number(data.get('freeDiscussionRounds')),
            },
          }), () => setSettingsVersion(n => n + 1));
        }}>
        <RoomFields room={activeRoom} pickDirectory={pickDirectory} onError={setError} />
        <label>默认发言方式<select name="defaultTrigger" defaultValue={activeRoom.policy.defaultTrigger}>
          <option value="all-active">全体未禁言成员</option><option value="mentioned-only">仅点名成员</option>
        </select></label>
        <label>自由讨论轮数<select name="freeDiscussionRounds" defaultValue={activeRoom.policy.freeDiscussionRounds}>
          {[0, 1, 2, 3].map(n => <option key={n} value={n}>{n} 轮</option>)}
        </select></label>
        <label className="gc-row"><input type="checkbox" name="pinned" defaultChecked={activeRoom.pinned} />置顶此群聊</label>
        <button type="submit" className="gc-primary" disabled={busy || running}>保存群设置</button>
        <div className="gc-row">
          {confirmAction('clear', '清空记录', '确认清空', () => change(() => api.clearMessages({ roomId }), nudgeScroll))}
          {confirmAction('delete', '删除本群', '确认删除', () => {
            void perform(async () => {
              const result = await read(api.deleteRoom({ roomId }));
              if (!result.deleted) throw new Error('群聊未删除');
              setDrawer(false);
              setRoom(undefined);
              const remaining = rooms?.filter(item => item.id !== roomId) ?? [];
              setRooms(remaining);
              setSelected(remaining[0]?.id ?? '');
              await refresh();
            });
          })}
        </div>
      </form>
      <div className="gc-row"><h2 className="gc-grow">群成员</h2>
        <button type="button" disabled={busy || running} onClick={() => setEditing('new')}>+ 拉入订阅模型</button>
      </div>
      {activeRoom.members.map(member => {
        const option = findModel(catalog.options, member);
        const memberId = member.id;
        const status = option?.status ?? 'missing';
        const bound = Boolean(activeRoom.policy.workspaceCwd);
        return <section key={memberId} className="gc-card gc-stack" data-muted={member.muted}>
          <div className="gc-row"><Avatar name={member.nickname} tone={member.avatarTone} />
            <div className="gc-grow"><strong>{member.nickname}</strong> <small>{member.roleTitle}</small></div>
          </div>
          <span className="gc-tag">{[option?.providerLabel ?? member.provider, option?.modelLabel ?? member.model, member.effort].filter(Boolean).join(' · ')}</span>
          <div className="gc-row">
            <span className={status === 'ready' ? 'gc-live' : 'gc-warn'} title={option?.statusNote}>{option ? readiness[status] : '模型不可用'}</span>
            {member.muted && <span className="gc-tag gc-muted-badge">已禁言</span>}
            {status === 'not-enabled' && <button type="button" disabled={busy} onClick={enable}>一键启用 CLI</button>}
          </div>
          <div className="gc-row">
            <button type="button" aria-pressed={member.muted} className={member.muted ? 'gc-muted-toggle' : undefined} disabled={busy || running}
              onClick={() => change(() => api.updateMember({ roomId, memberId, muted: !member.muted }))}>禁言</button>
            <button type="button" aria-pressed={member.allowWorkspaceWrite}
              disabled={busy || running || (!member.allowWorkspaceWrite && (!bound || !option?.supportsWorkspaceWrite))}
              onClick={() => change(() => api.updateMember({ roomId, memberId, allowWorkspaceWrite: !member.allowWorkspaceWrite }))}>允许改文件</button>
            {!bound && <small>请先绑定工作目录</small>}
          </div>
          <div className="gc-row">
            <button type="button" disabled={busy || running || member.muted} onClick={() => summarize(memberId)}>点名总结</button>
            <button type="button" disabled={busy || running} onClick={() => setEditing(member)}>编辑</button>
            {confirmAction('remove:' + memberId, '移出', '确认移出',
              () => change(() => api.removeMember({ roomId, memberId }), nudgeScroll))}
          </div>
        </section>;
      })}
    </aside>}
    {creating && <Modal title="新建群聊" close={close}>
      {notice}
      <form className="gc-stack" onSubmit={e => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const keys = data.getAll('model');
        const used = new Set<string>();
        const initialMembers = catalog.options.filter(o => keys.includes(o.key)).map(o => {
          const base = (o.model && o.modelLabel.trim() || o.providerLabel.trim()).slice(0, 60);
          let nickname = base;
          for (let n = 2; used.has(nickname.toLowerCase()); n++) nickname = base.slice(0, 55) + '-' + n;
          used.add(nickname.toLowerCase());
          return { nickname, backend: o.backend, provider: o.provider, model: o.model };
        });
        void change(() => api.createRoom({ ...roomFields(data), quickBootstrap: quick, initialMembers: quick ? undefined : initialMembers }), created);
      }}>
        <RoomFields pickDirectory={pickDirectory} onError={setError} />
        <label className="gc-row"><input type="checkbox" checked={quick} onChange={e => setQuick(e.target.checked)} />自动拉入本机已订阅模型</label>
        {!quick && <fieldset><legend>初始成员</legend>
          <div className="gc-checklist">
            {groupOptionsByProvider(catalog.options).map(([providerLabel, models]) =>
              <div key={providerLabel} className="gc-group">
                <strong className="gc-group-title">{providerLabel}</strong>
                {models.map(o => <label key={o.key} className="gc-row">
                  <input type="checkbox" name="model" value={o.key} disabled={o.status === 'missing'}
                    checked={pickedKeys.includes(o.key)} onChange={e => {
                      const checked = e.target.checked;
                      setPickedKeys(keys => checked ? [...keys, o.key] : keys.filter(key => key !== o.key));
                    }} />{o.modelLabel} · {readiness[o.status]}
                </label>)}
              </div>)}
            {!catalog.options.length && <small>暂无订阅模型，可稍后邀请</small>}
          </div>
        </fieldset>}
        {!quick && catalog.options.some(o => pickedKeys.includes(o.key) && o.status !== 'ready') &&
          <small className="gc-warn" role="status">已勾选未就绪模型，入群后需先登录或启用才能发言。</small>}
        {catalog.canEnableInstalledClis && <button type="button" disabled={busy} onClick={enable}>一键启用本机 CLI</button>}
        <button type="submit" disabled={busy} className="gc-primary">创建群聊</button>
      </form>
    </Modal>}
    {editing && activeRoom && <Modal title={editing === 'new' ? '拉入订阅模型' : '编辑成员'} close={close}>
      {notice}
      <MemberForm key={editing === 'new' ? 'new' : editing.id} member={editing === 'new' ? undefined : editing} catalog={catalog} busy={busy}
        bound={Boolean(activeRoom.policy.workspaceCwd)} enable={enable} save={(option, values) => {
          if (editing === 'new') {
            void change(() => api.addMember({
              roomId, backend: option.backend, provider: option.provider, model: option.model, ...values,
            }), () => { close(); nudgeScroll(); });
          } else {
            void change(() => api.updateMember({
              roomId, memberId: editing.id, ...values, model: option.model ?? null, effort: values.effort ?? null,
            }), close);
          }
        }} />
    </Modal>}
  </div>;
}

function MemberForm({ member, catalog, busy, bound, enable, save }: {
  member?: GroupMember; catalog: SubscribedCatalogView; busy: boolean; bound: boolean;
  enable: () => void;
  save: (option: SubscribedModelOption, values: Pick<GroupMember, 'nickname' | 'roleTitle' | 'persona' | 'effort' | 'allowWorkspaceWrite' | 'avatarTone'>) => void;
}) {
  const providers = groupOptionsByProvider(catalog.options,
    o => !member || (o.provider === member.provider && o.backend === member.backend));
  const options = providers.flatMap(([, models]) => models);
  const initial = member && findModel(options, member);
  const [key, setKey] = useState(initial?.key);
  const option = options.find(o => o.key === key) ?? (member ? undefined : options.find(o => o.status === 'ready') ?? options[0]);
  const canWrite = bound && option?.supportsWorkspaceWrite;
  return <form className="gc-stack" onSubmit={e => {
    e.preventDefault();
    if (!option) return;
    const data = new FormData(e.currentTarget);
    save(option, {
      nickname: field(data, 'nickname'), roleTitle: field(data, 'roleTitle'), persona: field(data, 'persona'),
      effort: field(data, 'effort') || undefined, avatarTone: field(data, 'avatarTone') as GroupAvatarTone,
      allowWorkspaceWrite: Boolean(canWrite && data.has('allowWorkspaceWrite')),
    });
  }}>
    <label>订阅模型<select required value={option?.key ?? ''} onChange={e => setKey(e.target.value)}>
      {!option && <option value="">请选择可用模型</option>}
      {providers.map(([providerLabel, models]) => <optgroup key={providerLabel} label={providerLabel}>
        {models.map(o => <option value={o.key} key={o.key}>{o.modelLabel} · {readiness[o.status]}</option>)}
      </optgroup>)}
    </select></label>
    {option && option.status !== 'ready' && <small className="gc-warn" role="status">当前模型状态为「{readiness[option.status]}」（{option.statusNote}），拉入后暂无法发言。</small>}
    {catalog.canEnableInstalledClis && <button type="button" disabled={busy} onClick={enable}>一键启用本机 CLI</button>}
    <label>昵称<input required name="nickname" maxLength={60} defaultValue={member?.nickname} placeholder={option?.modelLabel} /></label>
    <label>角色名称<input name="roleTitle" maxLength={60} defaultValue={member?.roleTitle} /></label>
    <label>角色设定<textarea name="persona" rows={4} maxLength={1200} defaultValue={member?.persona} /></label>
    <label>推理强度<select name="effort" key={option?.key} defaultValue={option === initial ? member?.effort : ''}>
      <option value="">默认</option>{option?.efforts.map(e => <option key={e}>{e}</option>)}
    </select></label>
    <label>头像颜色<select name="avatarTone" defaultValue={member?.avatarTone ?? 'blue'}>
      {Object.entries(tones).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    <label className="gc-row"><input name="allowWorkspaceWrite" type="checkbox" key={option?.key}
      disabled={!canWrite} defaultChecked={Boolean(canWrite && option === initial && member?.allowWorkspaceWrite)} />
      允许改文件{!bound ? '（请先绑定工作目录）' : !canWrite ? '（模型不支持）' : ''}
    </label>
    <button type="submit" className="gc-primary" disabled={busy || !option}>{member ? '保存成员' : '拉入群聊'}</button>
  </form>;
}

function Conversation({ room, api, renderMarkdown, busy, change, invite, onSummarize, scrollTick, nudgeScroll }: Pick<PanelProps, 'api' | 'renderMarkdown'> & {
  room: GroupRoomView; busy: boolean; invite: () => void;
  onSummarize: (memberId: string) => Promise<void> | void;
  scrollTick: number;
  nudgeScroll: () => void;
  change: (action: () => ReturnType<GroupChatRemoteApi['getRoom']>, done?: () => void) => Promise<void>;
}) {
  const roomId = room.id;
  const composerId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const stream = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [above, setAbove] = useState(false);
  const [content, setContent] = useState('');
  const [replyId, setReplyId] = useState('');
  const [authorizeWrite, setAuthorizeWrite] = useState(false);
  const [menu, setMenu] = useState<{ start: number; end: number; index: number }>();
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
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [room.messages]);
  useLayoutEffect(() => {
    if (scrollTick > 0) bottom();
  }, [scrollTick]);

  function bottom() {
    pinned.current = true;
    setAbove(false);
    if (stream.current) stream.current.scrollTop = stream.current.scrollHeight;
  }

  function mention(name: string) {
    const el = input.current;
    if (!el) return;
    const before = content.slice(0, menu?.start ?? el.selectionStart);
    const prefix = before + (before && !/\s$/.test(before) ? ' ' : '') + '@' + name + ' ';
    const next = prefix + content.slice(menu?.end ?? el.selectionEnd);
    if (next.length > 24000) return;
    setContent(next);
    setMenu(undefined);
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(prefix.length, prefix.length));
  }

  return <>
    <div className="gc-history">
      <div ref={stream} className="gc-stream" role="log" aria-label="群聊消息" onScroll={e => {
        const el = e.currentTarget;
        pinned.current = el.scrollHeight - el.clientHeight - el.scrollTop <= 64;
        setAbove(!pinned.current);
      }}>
        {!room.messages.length && <div className="gc-empty">
          {room.members.length ? '发送第一条消息，或用 @ 点名成员。' :
            <button type="button" onClick={invite} disabled={busy}>+ 拉入订阅模型</button>}
        </div>}
        {room.messages.map(msg => {
          if (msg.status === 'recalled') return <div className="gc-msg-system" key={msg.id}>{msg.senderName} 的消息已撤回</div>;
          const recall = <button type="button" disabled={busy}
            onClick={() => change(() => api.recallMessage({ roomId, messageId: msg.id }))}>撤回</button>;
          if (msg.senderKind === 'system') return <div className="gc-msg-system" key={msg.id}>
            {msg.content} <span className="gc-actions">{recall}</span>
          </div>;
          const member = room.members.find(m => m.id === msg.senderId);
          const owner = msg.senderKind === 'owner';
          const quoted = room.messages.find(item => item.id === msg.replyToMessageId);
          return <article key={msg.id} className={owner ? 'gc-msg-owner' : 'gc-msg-member'} data-status={msg.status}>
            {!owner && <Avatar name={msg.senderName} tone={member?.avatarTone} />}
            <div className="gc-body">
              {owner ? <div className="gc-row gc-meta gc-meta-owner">
                <span className="gc-tag">群主</span>
                {msg.writeAuthorized && <span className="gc-tag gc-warn">本条授权改文件</span>}
              </div> : <div className="gc-row gc-meta">
                <strong>{msg.senderName}</strong>
                {msg.senderRoleTitle && <small>{msg.senderRoleTitle}</small>}
                {msg.providerBadge && <span className="gc-tag">{msg.providerBadge}</span>}
                {msg.roundKind && <span className="gc-tag">{phases[msg.roundKind]}{msg.roundKind === 'discussion' && ' #' + (msg.roundNumber ?? 1)}</span>}
                {msg.writeAuthorized && <span className="gc-tag gc-warn">已授权改文件</span>}
                {msg.status === 'streaming' && <span className="gc-live">发言中…</span>}
              </div>}
              {quoted && <div className="gc-quote gc-ellipsis">{quoted.status === 'recalled' ? '引用消息已撤回' : quoted.senderName + '：' + quoted.content}</div>}
              {msg.reasoning && <details className="gc-reason"><summary>推理过程</summary>{msg.reasoning}</details>}
              <div className={renderMarkdown && !owner ? 'gc-markdown' : 'gc-text'}>
                {renderMarkdown && !owner ? renderMarkdown(msg.content) : msg.content}
              </div>
              {msg.status === 'failed' && <div className="gc-error">{msg.error || '发言失败'}</div>}
              {msg.status === 'stopped' && <span className="gc-tag">已停止</span>}
              {!!msg.changedFiles?.length && <div className="gc-row">{msg.changedFiles.map(file =>
                <code className="gc-tag" key={file}>{file}</code>)}</div>}
              <div className="gc-actions gc-row">
                {!owner && member && !member.muted && !(msg.status === 'failed' && !msg.content.trim()) && <button type="button" onClick={() => {
                  setReplyId(msg.id);
                  mention(member.nickname);
                }}>@Ta 追问</button>}
                {!owner && member && !member.muted && msg.status === 'failed' && msg.roundKind === 'summary' && !room.activeRun &&
                  <button type="button" disabled={busy} onClick={() => onSummarize(member.id)}>重试总结</button>}
                {msg.status === 'streaming' && <button type="button" className="gc-danger" disabled={busy}
                  onClick={() => change(() => api.stop({ roomId, memberId: msg.senderId }))}>停止此成员</button>}
                {recall}
              </div>
            </div>
          </article>;
        })}
      </div>
      {above && <button type="button" className="gc-bottom" onClick={bottom}>回到底部</button>}
    </div>
    <form className="gc-composer" onSubmit={e => {
      e.preventDefault();
      if (!content.trim() || busy || needsMention) return;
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
    }}>
      {reply && <div className="gc-quote gc-row">
        <span className="gc-grow gc-ellipsis">{reply.senderName}：{reply.content}</span>
        <button type="button" onClick={() => setReplyId('')}>取消引用</button>
      </div>}
      <div className="gc-chips">{names.map(name => <button key={name} type="button" disabled={busy}
        onClick={() => mention(name)}>@{name}</button>)}</div>
      <div className="gc-editor">
        {matches.length > 0 && <div role="listbox" id={composerId + '-list'} aria-label="点名成员" className="gc-menu">
          {matches.map((name, i) => <button type="button" role="option" key={name} id={composerId + '-' + i}
            aria-selected={index === i} tabIndex={-1} onMouseDown={e => e.preventDefault()}
            onClick={() => mention(name)}>@{name}</button>)}
        </div>}
        <label htmlFor={composerId} className="gc-sr-only">群主发言输入框</label>
        <textarea id={composerId} className="gc-composer-input" ref={input} value={content} readOnly={busy}
          maxLength={24000} placeholder="输入消息，@ 点名成员，Shift + Enter 换行"
          aria-autocomplete="list" aria-controls={matches.length ? composerId + '-list' : undefined}
          aria-activedescendant={matches.length ? composerId + '-' + index : undefined}
          onClick={() => setMenu(undefined)} onBlur={() => setMenu(undefined)}
          onChange={e => {
            const { value, selectionStart } = e.currentTarget;
            setContent(value);
            const token = /@[^@\s]*$/.exec(value.slice(0, selectionStart));
            setMenu(token ? { start: token.index, end: selectionStart, index: 0 } : undefined);
          }}
          onKeyDown={e => {
            if (menu && matches.length && ['ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(e.key)) {
              e.preventDefault();
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Escape') setMenu(undefined);
              else if (e.key === 'Enter') mention(matches[index]);
              else {
                const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
                setMenu({ ...menu, index: next });
                document.getElementById(composerId + '-' + next)?.scrollIntoView?.({ block: 'nearest' });
              }
              return;
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              e.currentTarget.form?.requestSubmit();
            }
          }} />
      </div>
      <div className="gc-row">
        {room.policy.workspaceCwd !== null && <label className="gc-row">
          <input type="checkbox" checked={authorizeWrite} disabled={busy} onChange={e => setAuthorizeWrite(e.target.checked)} />
          本条授权点名成员改文件
        </label>}
        {needsMention && <small role="status">请先 @ 未禁言成员，或取消授权</small>}
        {targets?.mentionAll && <span className="gc-warn" role="status">本条将授权全体未禁言成员</span>}
        <div className="gc-grow" />
        {!room.activeRun && speakers.length > 0 && Boolean(lastValidTurn) && !(lastValidTurn?.roundKind === 'summary' && lastValidTurn?.status === 'completed') &&
          <button type="button" disabled={busy} onClick={() => change(() => api.continueDiscussion({ roomId, rounds: 1 }), nudgeScroll)}>继续自由评议 1 轮</button>}
        <button type="submit" className="gc-primary" disabled={busy || needsMention || !content.trim()}>发送</button>
      </div>
    </form>
  </>;
}
