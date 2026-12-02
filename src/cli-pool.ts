import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import type { CliChatProvider } from './cli-mention.js';

const PROVIDERS: readonly CliChatProvider[] = ['claude', 'codex', 'grok', 'agy'];

/** Normalizes a workspace path into a canonical lock key safe for Windows case-insensitivity. */
export function normalizeWorkspaceLockKey(cwd: string): string {
  let canonical: string;
  try {
    canonical = realpathSync.native(cwd);
  } catch {
    canonical = resolve(cwd);
  }
  return process.platform === 'win32' ? canonical.toLowerCase() : canonical;
}

export type CwdLockHolder = {
  sessionId: string;
  provider: CliChatProvider;
  acquiredAt: number;
};

export type CwdLockSnapshot = {
  cwdKey: string;
  cwd: string;
  holder: CwdLockHolder;
  waiters: number;
};

export type CliPoolEntrySnapshot = {
  key: string;
  sessionId: string;
  provider: CliChatProvider;
  externalSessionId?: string;
  cwd: string;
  turnsServed: number;
  idleMs: number;
};

export type CliRuntimeStats = {
  poolSize: number;
  poolEntries: CliPoolEntrySnapshot[];
  cwdLocks: CwdLockSnapshot[];
  activeByProvider: Record<CliChatProvider, number>;
  waitingByProvider: Record<CliChatProvider, number>;
};

type CwdWaiter = {
  holder: Omit<CwdLockHolder, 'acquiredAt'>;
  signal: AbortSignal;
  resolve: (release: () => void) => void;
  reject: (error: Error) => void;
  cleanup: () => void;
};

type CwdEntry = {
  cwd: string;
  holder: CwdLockHolder;
  waiters: CwdWaiter[];
};

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error('CLI 操作已取消或超时。');
}

function emptyCounts(): Record<CliChatProvider, number> {
  return { claude: 0, codex: 0, grok: 0, agy: 0 };
}

/**
 * Per-workspace FIFO write mutex preventing concurrent external CLI turns
 * from mutating files in the exact same working directory simultaneously.
 */
export class CwdWriteMutex {
  private readonly locks = new Map<string, CwdEntry>();

  acquire(
    cwd: string,
    holder: { sessionId: string; provider: CliChatProvider },
    signal: AbortSignal,
    onContention?: (activeHolder: CwdLockHolder) => void,
  ): Promise<() => void> {
    if (signal.aborted) return Promise.reject(abortError(signal));
    const cwdKey = normalizeWorkspaceLockKey(cwd);
    const existing = this.locks.get(cwdKey);
    if (!existing) {
      const entry: CwdEntry = {
        cwd,
        holder: { ...holder, acquiredAt: Date.now() },
        waiters: [],
      };
      this.locks.set(cwdKey, entry);
      return Promise.resolve(this.makeRelease(cwdKey, entry));
    }

    onContention?.({ ...existing.holder });
    return new Promise<() => void>((resolve, reject) => {
      const onAbort = () => {
        const idx = existing.waiters.indexOf(waiter);
        if (idx !== -1) existing.waiters.splice(idx, 1);
        reject(abortError(signal));
      };
      const waiter: CwdWaiter = {
        holder,
        signal,
        resolve,
        reject,
        cleanup: () => signal.removeEventListener('abort', onAbort),
      };
      signal.addEventListener('abort', onAbort, { once: true });
      existing.waiters.push(waiter);
    });
  }

  private makeRelease(cwdKey: string, entry: CwdEntry): () => void {
    let released = false;
    const expectedHolder = entry.holder;
    return () => {
      if (released) return;
      released = true;
      const current = this.locks.get(cwdKey);
      if (current !== entry || current.holder !== expectedHolder) return;
      while (current.waiters.length > 0) {
        const next = current.waiters.shift()!;
        next.cleanup();
        if (next.signal.aborted) {
          next.reject(abortError(next.signal));
          continue;
        }
        current.holder = { ...next.holder, acquiredAt: Date.now() };
        next.resolve(this.makeRelease(cwdKey, current));
        return;
      }
      this.locks.delete(cwdKey);
    };
  }

  snapshots(): CwdLockSnapshot[] {
    const out: CwdLockSnapshot[] = [];
    for (const [cwdKey, entry] of this.locks) {
      out.push({
        cwdKey,
        cwd: entry.cwd,
        holder: { ...entry.holder },
        waiters: entry.waiters.length,
      });
    }
    return out;
  }

  closeAll() {
    for (const entry of this.locks.values()) {
      for (const waiter of entry.waiters) {
        waiter.cleanup();
        waiter.reject(new Error('工作目录写入锁已关闭。'));
      }
      entry.waiters.length = 0;
    }
    this.locks.clear();
  }
}

type ConcurrencyWaiter = {
  signal: AbortSignal;
  resolve: (release: () => void) => void;
  reject: (error: Error) => void;
  cleanup: () => void;
};

/**
 * Per-provider concurrency limiter enforcing `maxConcurrentPerCli` across all
 * Mode A and Mode B CLI executions.
 */
export class CliConcurrencyGate {
  private readonly active = emptyCounts();
  private readonly queues: Record<CliChatProvider, ConcurrencyWaiter[]> = {
    claude: [], codex: [], grok: [], agy: [],
  };

  constructor(private readonly getLimit: (provider: CliChatProvider) => number) {}

  acquire(provider: CliChatProvider, _sessionId: string, signal: AbortSignal): Promise<() => void> {
    if (signal.aborted) return Promise.reject(abortError(signal));
    const limit = Math.max(1, Math.floor(this.getLimit(provider) || 1));
    if (this.active[provider] < limit) {
      this.active[provider] += 1;
      return Promise.resolve(this.makeRelease(provider));
    }
    return new Promise<() => void>((resolve, reject) => {
      const queue = this.queues[provider];
      const onAbort = () => {
        const idx = queue.indexOf(waiter);
        if (idx !== -1) queue.splice(idx, 1);
        reject(abortError(signal));
      };
      const waiter: ConcurrencyWaiter = {
        signal,
        resolve,
        reject,
        cleanup: () => signal.removeEventListener('abort', onAbort),
      };
      signal.addEventListener('abort', onAbort, { once: true });
      queue.push(waiter);
    });
  }

  private makeRelease(provider: CliChatProvider): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active[provider] = Math.max(0, this.active[provider] - 1);
      this.drain(provider);
    };
  }

  private drain(provider: CliChatProvider) {
    const queue = this.queues[provider];
    const limit = Math.max(1, Math.floor(this.getLimit(provider) || 1));
    while (this.active[provider] < limit && queue.length > 0) {
      const next = queue.shift()!;
      next.cleanup();
      if (next.signal.aborted) {
        next.reject(abortError(next.signal));
        continue;
      }
      this.active[provider] += 1;
      next.resolve(this.makeRelease(provider));
    }
  }

  activeCounts(): Record<CliChatProvider, number> {
    return { ...this.active };
  }

  waitingCounts(): Record<CliChatProvider, number> {
    const out = emptyCounts();
    for (const p of PROVIDERS) out[p] = this.queues[p].length;
    return out;
  }

  closeAll() {
    for (const p of PROVIDERS) {
      for (const waiter of this.queues[p]) {
        waiter.cleanup();
        waiter.reject(new Error('CLI 并发控制器已关闭。'));
      }
      this.queues[p].length = 0;
      this.active[p] = 0;
    }
  }
}
