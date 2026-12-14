import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const MAX_UNTRACKED_FILE_BYTES = 512 * 1024;
const MAX_UNTRACKED_CANDIDATES = 512;
const MAX_UNTRACKED_STAGE = 256;
const MAX_RETAINED_REFS_PER_SESSION = 32;
const GIT_TIMEOUT_MS = 10_000;

export interface WorkspaceTreeSnapshot {
  topLevel: string;
  gitDir: string;
  cwd: string;
  treeOid: string;
}

export interface TurnSnapshotDiff {
  changed: boolean;
  ref?: string;
  preTreeOid: string;
  postTreeOid: string;
  commitOid?: string;
  changedFiles: string[];
}

function runGit(
  cwd: string,
  args: readonly string[],
  options: { env?: Record<string, string | undefined>; signal?: AbortSignal } = {},
): Promise<string> {
  const timeoutSignal = AbortSignal.timeout(GIT_TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;
  return execFileAsync('git', [...args], {
    cwd,
    env: {
      ...process.env,
      GIT_OPTIONAL_LOCKS: '0',
      LC_ALL: 'C',
      ...options.env,
    },
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
    encoding: 'utf8',
    signal,
  }).then(res => res.stdout);
}

function sanitizeSegment(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]/gu, '_').replace(/\.{2,}/gu, '_').slice(0, 80);
  return cleaned || 'default';
}

function toDisplayPath(topLevel: string, cwd: string, repoRelativePath: string): string {
  const full = resolve(topLevel, repoRelativePath);
  const rel = relative(cwd, full);
  if (rel && !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`)) {
    return rel.replace(/\\/gu, '/');
  }
  return repoRelativePath.replace(/\\/gu, '/');
}

function parseDiffTreeZ(output: string, topLevel: string, cwd: string): string[] {
  const tokens = output.split('\0').filter(Boolean);
  const files: string[] = [];
  const seen = new Set<string>();
  const add = (repoPath: string | undefined) => {
    if (!repoPath) return;
    const display = toDisplayPath(topLevel, cwd, repoPath);
    if (!display || seen.has(display)) return;
    seen.add(display);
    files.push(display);
  };
  for (let i = 0; i < tokens.length;) {
    const status = tokens[i++];
    if (!status) break;
    if (status.startsWith('R') || status.startsWith('C')) {
      i += 1; // skip source path
      add(tokens[i++]);
    } else {
      add(tokens[i++]);
    }
  }
  return files.slice(0, 64);
}

export async function captureWorkspaceTree(
  cwd: string,
  signal?: AbortSignal,
): Promise<WorkspaceTreeSnapshot | null> {
  if (!cwd) return null;
  let topLevel: string;
  let gitDir: string;
  try {
    const probe = await runGit(cwd, ['rev-parse', '--show-toplevel', '--git-dir'], { signal });
    const lines = probe.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
    if (lines.length < 2) return null;
    topLevel = resolve(lines[0]!);
    gitDir = resolve(cwd, lines[1]!);
  } catch {
    return null;
  }

  const tempIndex = join(tmpdir(), `sessivra-idx-${randomUUID()}`);
  const gitEnv = { GIT_INDEX_FILE: tempIndex };
  try {
    const realIndex = join(gitDir, 'index');
    if (existsSync(realIndex)) {
      await copyFile(realIndex, tempIndex);
      await runGit(topLevel, ['add', '-u', '--', '.'], { env: gitEnv, signal });
    } else {
      const hasHead = await runGit(topLevel, ['rev-parse', '--verify', 'HEAD'], { signal })
        .then(() => true)
        .catch(() => false);
      if (hasHead) {
        await runGit(topLevel, ['read-tree', 'HEAD'], { env: gitEnv, signal });
        await runGit(topLevel, ['add', '-u', '--', '.'], { env: gitEnv, signal });
      } else {
        await runGit(topLevel, ['read-tree', '--empty'], { env: gitEnv, signal });
      }
    }

    const untrackedRaw = await runGit(
      topLevel,
      ['ls-files', '--others', '--exclude-standard', '-z'],
      { signal },
    ).catch(() => '');
    const candidates = untrackedRaw.split('\0').filter(Boolean).slice(0, MAX_UNTRACKED_CANDIDATES);
    const safeUntracked: string[] = [];
    for (const rel of candidates) {
      if (safeUntracked.length >= MAX_UNTRACKED_STAGE) break;
      const info = await stat(resolve(topLevel, rel)).catch(() => null);
      if (info && info.isFile() && info.size <= MAX_UNTRACKED_FILE_BYTES) {
        safeUntracked.push(rel);
      }
    }
    for (let offset = 0; offset < safeUntracked.length; offset += 64) {
      const chunk = safeUntracked.slice(offset, offset + 64);
      await runGit(topLevel, ['update-index', '--add', '--', ...chunk], { env: gitEnv, signal });
    }

    const treeOid = (await runGit(topLevel, ['write-tree'], { env: gitEnv, signal })).trim();
    if (!treeOid) return null;
    return { topLevel, gitDir, cwd, treeOid };
  } catch {
    return null;
  } finally {
    await rm(tempIndex, { force: true }).catch(() => {});
  }
}

export async function finalizeTurnSnapshot(
  pre: WorkspaceTreeSnapshot | null,
  options: {
    sessionId: string;
    provider: string;
    turnKey: string;
    signal?: AbortSignal;
  },
): Promise<TurnSnapshotDiff | null> {
  if (!pre) return null;
  try {
    const post = await captureWorkspaceTree(pre.cwd, options.signal);
    if (!post) return null;
    if (post.treeOid === pre.treeOid) {
      return {
        changed: false,
        preTreeOid: pre.treeOid,
        postTreeOid: post.treeOid,
        changedFiles: [],
      };
    }

    const diffRaw = await runGit(
      pre.topLevel,
      ['diff-tree', '-r', '-M', '--name-status', '--no-commit-id', '-z', pre.treeOid, post.treeOid],
      { signal: options.signal },
    );
    const changedFiles = parseDiffTreeZ(diffRaw, pre.topLevel, pre.cwd);

    const headOid = await runGit(pre.topLevel, ['rev-parse', '--verify', 'HEAD'], { signal: options.signal })
      .then(out => out.trim())
      .catch(() => '');
    const commitArgs = ['commit-tree', post.treeOid, ...(headOid ? ['-p', headOid] : []), '-m', `sessivra turn snapshot (${options.provider})`];
    const commitOid = (await runGit(pre.topLevel, commitArgs, {
      env: {
        GIT_AUTHOR_NAME: 'Sessivra',
        GIT_AUTHOR_EMAIL: 'sessivra@local',
        GIT_COMMITTER_NAME: 'Sessivra',
        GIT_COMMITTER_EMAIL: 'sessivra@local',
      },
      signal: options.signal,
    })).trim();

    const safeSession = sanitizeSegment(options.sessionId);
    const safeTurn = sanitizeSegment(options.turnKey);
    const refPrefix = `refs/sessivra/turns/${safeSession}`;
    const ref = `${refPrefix}/${safeTurn}`;
    await runGit(pre.topLevel, ['update-ref', ref, commitOid], { signal: options.signal });

    const existingRefsRaw = await runGit(
      pre.topLevel,
      ['for-each-ref', '--format=%(refname)', '--sort=-creatordate', refPrefix],
      { signal: options.signal },
    ).catch(() => '');
    const existingRefs = existingRefsRaw.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
    for (const staleRef of existingRefs.slice(MAX_RETAINED_REFS_PER_SESSION)) {
      await runGit(pre.topLevel, ['update-ref', '-d', staleRef], { signal: options.signal }).catch(() => {});
    }

    return {
      changed: true,
      ref,
      preTreeOid: pre.treeOid,
      postTreeOid: post.treeOid,
      commitOid,
      changedFiles,
    };
  } catch {
    return null;
  }
}
