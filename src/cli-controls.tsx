import React, { useCallback, useEffect, useState } from 'react';
import type { MentionQuery, MentionRow } from './mention-menu.js';
import type { TaskPanelApi } from './task-panel.js';
import { cliChatNames } from './cli-mention.js';

export type CliSessionConfigView = Awaited<ReturnType<TaskPanelApi['cliSessionConfig']>> extends { ok: true; value: infer V } | { ok: false; error: unknown } ? V : never;

export function createCliSlashSource(
  load: (sessionId: string) => Promise<CliSessionConfigView | null>,
) {
  return {
    name: 'sessivra-cli-commands',
    trigger: '/',
    order: -30,
    showGroupTitle: true,
    async candidates(session: { sessionId?: string }, { query, quoted, signal }: MentionQuery): Promise<MentionRow[]> {
      if (quoted || signal.aborted || !session?.sessionId) return [];
      const info = await load(session.sessionId).catch(() => null);
      if (!info?.activeProvider || signal.aborted) return [];
      const search = query.trim().toLowerCase();
      const label = cliChatNames[info.activeProvider];
      return info.commands
        .filter(cmd => cmd.name.toLowerCase().includes(search) || (cmd.description ?? '').toLowerCase().includes(search))
        .map(cmd => ({
          name: '/' + cmd.name + (cmd.hint ? ' ' + cmd.hint : ''),
          value: '/' + cmd.name + (cmd.hint ? ' ' : ''),
          section: `${label} 指令`,
          description: cmd.description,
        }));
    },
    onPick({ candidate }: { candidate: MentionRow }) {
      return { text: candidate.value, continue: candidate.value.endsWith(' ') };
    },
  };
}

export function CliSessionControls({
  sessionId,
  api,
}: {
  sessionId: string;
  api: Pick<TaskPanelApi, 'cliSessionConfig' | 'setCliSessionConfig'>;
}) {
  const [info, setInfo] = useState<CliSessionConfigView | null>(null);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    if (!sessionId || typeof api.cliSessionConfig !== 'function') return;
    const res = await api.cliSessionConfig(sessionId).catch(() => null);
    if (res?.ok) setInfo(res.value);
  }, [api, sessionId]);

  useEffect(() => {
    void refresh();
    if (typeof window === 'undefined' || typeof window.setInterval !== 'function') return;
    const timer = window.setInterval(() => { void refresh(); }, 3000);
    return () => { window.clearInterval(timer); };
  }, [refresh]);

  if (!info?.activeProvider) return null;
  const providerName = cliChatNames[info.activeProvider];
  const modes = info.capabilities?.modes ?? [];
  const models = info.capabilities?.models ?? [];

  async function update(patch: { subModel?: string | null; mode?: string | null }) {
    setSaving(true);
    try {
      const res = await api.setCliSessionConfig(sessionId, patch);
      if (res.ok) setInfo(res.value);
    } finally {
      setSaving(false);
    }
  }

  return (
    <span
      className="sessivra-cli-controls"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, marginInlineEnd: 6 }}
      onPointerDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
    >
      <span style={{ opacity: 0.75, fontWeight: 500 }}>{providerName}</span>
      {modes.length > 0 && (
        <select
          aria-label={`${providerName} 执行模式`}
          title="切换 CLI 执行模式"
          value={info.settings.mode ?? 'default'}
          disabled={saving}
          style={{ fontSize: 12, padding: '1px 4px', borderRadius: 6, background: 'transparent', color: 'inherit' }}
          onChange={e => void update({ mode: e.target.value })}
        >
          {modes.map(m => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
      )}
      {models.length > 0 && (
        <select
          aria-label={`${providerName} 子模型`}
          title="切换 CLI 子模型"
          value={info.settings.subModel ?? ''}
          disabled={saving}
          style={{ fontSize: 12, padding: '1px 4px', borderRadius: 6, background: 'transparent', color: 'inherit', maxWidth: 140 }}
          onChange={e => void update({ subModel: e.target.value || null })}
        >
          <option value="">默认子模型</option>
          {models.map(m => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
      )}
    </span>
  );
}
