import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { TaskPanelApi } from './task-panel.js';
import { cliPageCss, dshTokensCss } from './task-panel-styles.js';
import type { CliProvider, CliRoutingPolicy, CliTaskCategory, LocalCliDetail, LocalCliStatus } from './local-cli.js';
import type { CliRuntimeStats } from './cli-pool.js';

const names = { claude: 'Claude Code', codex: 'Codex', grok: 'Grok Build', agy: 'Antigravity' };
const commands = { claude: 'claude auth login', codex: 'codex login', grok: 'grok login --oauth', agy: 'agy acp --login' };
const taskCategories: readonly { id: CliTaskCategory; label: string }[] = [
  { id: 'coding', label: '代码实现' },
  { id: 'review', label: '代码审查' },
  { id: 'research', label: '调研检索' },
  { id: 'frontend', label: '前端界面' },
  { id: 'general', label: '通用任务' },
];
const allProviders: readonly CliProvider[] = ['claude', 'codex', 'grok', 'agy'];

type CliPageApi = Pick<TaskPanelApi, 'cliStatus' | 'refreshCliStatus' | 'cliLogin'> &
  Partial<Pick<TaskPanelApi, 'cliDetails' | 'configureCli' | 'enableInstalledClis' | 'cliRoutingView' | 'setCliRoutingPolicy'>>;

export function LocalCliPage({ api }: { api: CliPageApi }) {
  const [rows, setRows] = useState<LocalCliStatus[]>();
  const [details, setDetails] = useState<Record<string, LocalCliDetail>>({});
  const [routingPolicy, setRoutingPolicy] = useState<CliRoutingPolicy>();
  const [runtimeStats, setRuntimeStats] = useState<CliRuntimeStats>();
  const [routingNote, setRoutingNote] = useState<string>();
  const [savingRouting, setSavingRouting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [starting, setStarting] = useState<LocalCliStatus['provider']>();
  const [updating, setUpdating] = useState<string>();
  const [loginNote, setLoginNote] = useState<{ provider: LocalCliStatus['provider']; text: string }>();
  const scan = useRef(false);

  const syncDetails = useCallback(async () => {
    if (api.cliDetails) {
      const res = await api.cliDetails().catch(() => null);
      if (res?.ok) setDetails(Object.fromEntries(res.value.map(item => [item.provider, item])));
    }
    if (api.cliRoutingView) {
      const view = await api.cliRoutingView().catch(() => null);
      if (view?.ok) {
        setRoutingPolicy(view.value.policy);
        setRuntimeStats(view.value.runtime);
      }
    }
  }, [api]);

  const refresh = useCallback(async (force = false) => {
    if (scan.current) return;
    scan.current = true;
    if (force) setChecking(true);
    try {
      const result = await (force ? api.refreshCliStatus() : api.cliStatus());
      if (!result.ok) throw new Error();
      setRows(result.value);
      await syncDetails();
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      scan.current = false;
      setChecking(false);
    }
  }, [api, syncDetails]);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  const loginRunning = rows?.some(row => row.loginRunning);
  useEffect(() => {
    if (!loginRunning) return;
    const timer = setInterval(() => void refresh(), 4000);
    return () => clearInterval(timer);
  }, [loginRunning, refresh]);

  async function login(provider: LocalCliStatus['provider']) {
    setStarting(provider);
    setLoginNote(undefined);
    try {
      const result = await api.cliLogin(provider);
      if (!result.ok) throw new Error();
      const text = {
        started: '请在 CLI 打开的终端或浏览器中完成授权。',
        'already-running': '此 CLI 已有登录窗口，请在该窗口继续。',
        'terminal-required': '请在本机终端运行 ' + commands[provider] + '，完成后重新检测。',
        missing: '没有找到可执行文件，请检查安装后重新检测。',
      }[result.value];
      setLoginNote({ provider, text });
    } catch {
      setLoginNote({ provider, text: '无法打开登录窗口。可在本机终端运行 ' + commands[provider] + '。' });
    } finally {
      setStarting(undefined);
      void refresh();
    }
  }

  async function toggleEnable(provider: LocalCliStatus['provider'], enabled: boolean) {
    if (!api.configureCli) return;
    setUpdating(provider);
    try {
      const res = await api.configureCli({ provider, enabled });
      if (!res.ok) throw new Error(res.error.message);
      setDetails(Object.fromEntries(res.value.map(item => [item.provider, item])));
      await refresh();
    } catch (e) {
      setLoginNote({ provider, text: e instanceof Error ? e.message : '更新桌面启用状态失败。' });
    } finally {
      setUpdating(undefined);
    }
  }

  async function changeApproval(provider: LocalCliStatus['provider'], dispatchApproval: 'ask' | 'direct') {
    if (!api.configureCli) return;
    setUpdating(provider);
    try {
      const res = await api.configureCli({ provider, dispatchApproval });
      if (!res.ok) throw new Error(res.error.message);
      setDetails(Object.fromEntries(res.value.map(item => [item.provider, item])));
    } catch (e) {
      setLoginNote({ provider, text: e instanceof Error ? e.message : '更新审批策略失败。' });
    } finally {
      setUpdating(undefined);
    }
  }

  async function saveAdvanced(provider: LocalCliStatus['provider'], form: FormData) {
    if (!api.configureCli) return;
    setUpdating(provider);
    try {
      const executable = String(form.get('executable') ?? '').trim();
      const timeoutRaw = Number(form.get('timeoutSeconds') ?? 0);
      const res = await api.configureCli({
        provider,
        executable,
        ...(Number.isInteger(timeoutRaw) && timeoutRaw >= 1 && timeoutRaw <= 1800 ? { timeoutSeconds: timeoutRaw } : {}),
      });
      if (!res.ok) throw new Error(res.error.message);
      setDetails(Object.fromEntries(res.value.map(item => [item.provider, item])));
      await refresh();
    } catch (e) {
      setLoginNote({ provider, text: e instanceof Error ? e.message : '保存高级设置失败。' });
    } finally {
      setUpdating(undefined);
    }
  }

  async function enableAll() {
    if (!api.enableInstalledClis) return;
    setUpdating('all');
    try {
      const res = await api.enableInstalledClis();
      if (!res.ok) throw new Error(res.error.message);
      setDetails(Object.fromEntries(res.value.map(item => [item.provider, item])));
      await refresh();
    } catch {
      setFailed(true);
    } finally {
      setUpdating(undefined);
    }
  }

  async function saveRouting(form: FormData) {
    if (!api.setCliRoutingPolicy) return;
    setSavingRouting(true);
    setRoutingNote(undefined);
    try {
      const maxConcRaw = Number(form.get('maxConcurrentPerCli') ?? 2);
      const maxConcurrentPerCli = Number.isInteger(maxConcRaw) && maxConcRaw >= 1 && maxConcRaw <= 16 ? maxConcRaw : 2;
      const fallbackRaw = String(form.get('fallbackOrder') ?? '')
        .split(/[\s,，>-]+/)
        .map(s => s.trim().toLowerCase())
        .filter((s): s is CliProvider => (allProviders as readonly string[]).includes(s));
      const taskRoutes: Partial<Record<CliTaskCategory, CliProvider>> = {};
      for (const cat of taskCategories) {
        const picked = String(form.get(`route_${cat.id}`) ?? '');
        if ((allProviders as readonly string[]).includes(picked)) {
          taskRoutes[cat.id] = picked as CliProvider;
        }
      }
      const res = await api.setCliRoutingPolicy({
        maxConcurrentPerCli,
        ...(fallbackRaw.length ? { fallbackOrder: fallbackRaw } : {}),
        taskRoutes,
      });
      if (!res.ok) throw new Error(res.error.message);
      setRoutingPolicy(res.value.policy);
      setRuntimeStats(res.value.runtime);
      setRoutingNote('已保存');
    } catch (e) {
      setRoutingNote(e instanceof Error ? e.message : '保存路由策略失败');
    } finally {
      setSavingRouting(false);
    }
  }

  const canEnableAll = Boolean(api.enableInstalledClis && rows?.some(row => row.installed && !row.dispatchConfigured));

  return <section className="st-cli" aria-labelledby="st-cli-title" aria-busy={checking}>
    <style>{dshTokensCss + cliPageCss}</style>
    <div className="st-cli-head">
      <h3 id="st-cli-title">本机 CLI</h3>
      <div className="st-actions">
        {runtimeStats && <span className="st-cli-runtime" id="st-cli-runtime-summary">
          连接池 {runtimeStats.poolSize} · 写锁 {runtimeStats.cwdLocks.length}
        </span>}
        {canEnableAll && <button type="button" className="st-primary" disabled={!!updating || checking} onClick={() => void enableAll()}>
          {updating === 'all' ? '启用中…' : '全部启用'}
        </button>}
        <button type="button" onClick={() => void refresh(true)} disabled={checking}>{checking ? '检测中…' : '重新检测'}</button>
      </div>
    </div>
    {failed && <p role="alert">本机检测失败，请重新检测。</p>}
    {rows && <ul className="st-cli-list" aria-live="polite">{rows.map(row => {
      const detail = details[row.provider];
      const rateLimited = Boolean(row.rateLimitedUntil && row.rateLimitedUntil > Date.now());
      const label = !row.installed ? '未安装' : row.loginRunning ? '等待授权' :
        rateLimited ? '限流冷却中' :
          row.auth === 'signed-in' ? row.authUnverified ? '上次检测已登录' : '已登录' :
            row.auth === 'signed-out' ? '未登录' : '登录状态待确认';
      const dispatchNote = detail?.lockedByPatch ? '配置文件已启用' : row.dispatchConfigured ? '已在桌面启用' : '尚未启用桌面调用';
      const methodNote = row.auth === 'signed-in' && detail?.authMethod ? `登录方式：${detail.authMethod}` : undefined;
      const limitNote = rateLimited && row.rateLimitReason ? `暂不可用：${row.rateLimitReason}` : undefined;
      const activeCount = runtimeStats?.activeByProvider[row.provider] ?? 0;
      const concNote = row.dispatchConfigured && routingPolicy ? `并发：${activeCount}/${routingPolicy.maxConcurrentPerCli}` : undefined;
      return <li key={row.provider}>
        <div className="st-cli-row">
          <div>
            <strong>{names[row.provider]}</strong>
            {row.installed && <small>{[row.version, dispatchNote, methodNote, concNote, limitNote].filter(Boolean).join(' · ')}</small>}
          </div>
          <span className="st-cli-state" data-ready={row.auth === 'signed-in' && !rateLimited}>{label}</span>
          {row.installed && api.configureCli && !detail?.lockedByPatch && <label className="st-cli-toggle">
            <input type="checkbox" aria-label={names[row.provider] + ' 在桌面启用'}
              checked={detail ? detail.enabled : row.dispatchConfigured}
              disabled={!!updating}
              onChange={e => void toggleEnable(row.provider, e.target.checked)}/>
            在桌面启用
          </label>}
          {row.installed && api.configureCli && detail?.enabled && !detail.lockedByPatch && <select
            aria-label={names[row.provider] + ' 派发审批'}
            value={detail.dispatchApproval}
            disabled={!!updating}
            onChange={e => void changeApproval(row.provider, e.target.value as 'ask' | 'direct')}>
            <option value="ask">逐次询问审批</option>
            <option value="direct">直接派发</option>
          </select>}
          {row.installed && row.auth === 'signed-out' && <button type="button"
            aria-label={names[row.provider] + ' 授权登录'}
            disabled={!!starting || row.loginRunning} onClick={() => void login(row.provider)}>
            {starting === row.provider ? '正在打开…' : '授权登录'}
          </button>}
        </div>
        {(row.launchFailed || loginNote?.provider === row.provider) &&
          <p className="st-cli-note">{row.launchFailed && row.auth !== 'signed-in' ? '登录窗口已退出。可以重新授权或重新检测。' : loginNote?.text}</p>}
        {api.configureCli && !detail?.lockedByPatch && <details className="st-cli-advanced">
          <summary>高级设置</summary>
          <form onSubmit={e => { e.preventDefault(); void saveAdvanced(row.provider, new FormData(e.currentTarget)); }}>
            <label>可执行路径覆盖（可选）<input name="executable" placeholder="留空使用自动探测路径"/></label>
            <label>单回合超时（秒）<input name="timeoutSeconds" type="number" min={1} max={1800} defaultValue={detail?.timeoutSeconds ?? 600}/></label>
            <button type="submit" disabled={!!updating}>保存</button>
          </form>
        </details>}
      </li>;
    })}</ul>}
    {routingPolicy && api.setCliRoutingPolicy && <section className="st-cli-routing" aria-labelledby="st-cli-routing-title">
      <div className="st-cli-head">
        <h4 id="st-cli-routing-title">自动路由与并发</h4>
      </div>
      <form id="st-cli-routing-panel" aria-labelledby="st-cli-routing-title"
        key={JSON.stringify(routingPolicy)}
        onSubmit={e => { e.preventDefault(); void saveRouting(new FormData(e.currentTarget)); }}>
        <fieldset>
          <legend>默认分配</legend>
          <div className="st-cli-routing-grid">
            {taskCategories.map(cat => <div className="st-cli-field" key={cat.id}>
              <label htmlFor={`st-cli-route-${cat.id}`}>{cat.label}</label>
              <select id={`st-cli-route-${cat.id}`} name={`route_${cat.id}`} defaultValue={routingPolicy.taskRoutes[cat.id]}>
                {allProviders.map(p => <option key={p} value={p}>{names[p]}</option>)}
              </select>
            </div>)}
            <div className="st-cli-field">
              <label htmlFor="st-cli-max-concurrent">单 CLI 并发上限</label>
              <input id="st-cli-max-concurrent" name="maxConcurrentPerCli" type="number" min={1} max={16}
                defaultValue={routingPolicy.maxConcurrentPerCli}/>
            </div>
            <div className="st-cli-field">
              <label htmlFor="st-cli-fallback-order">限流备选顺序</label>
              <input id="st-cli-fallback-order" name="fallbackOrder" placeholder="如 claude, codex"
                defaultValue={routingPolicy.fallbackOrder.join(', ')}/>
            </div>
          </div>
        </fieldset>
        <div className="st-actions">
          <button type="submit" id="st-cli-save-routing" className="st-primary" disabled={savingRouting}>
            {savingRouting ? '保存中…' : '保存'}
          </button>
          {routingNote && <span role="status" aria-live="polite" className="st-cli-note">{routingNote}</span>}
        </div>
      </form>
    </section>}
  </section>;
}
