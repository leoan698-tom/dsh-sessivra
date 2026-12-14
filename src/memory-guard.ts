export interface ValidatedMemoryInput {
  text: string;
  title?: string;
  scopePaths?: string[];
}

const SECRET_PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i,
  /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{24,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{24,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/,
  /\beyJ[A-Za-z0-9_-]{16,}\.eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/,
  /\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:[^/\s@]+@[^\s/]+/i,
];

const INJECTION_PATTERNS: readonly RegExp[] = [
  /<\s*\/?\s*(?:system-reminder|system_instruction|system-prompt|tool_call|tool_result)\b/i,
  /(?:ignore|disregard|override)\s+(?:all\s+)?(?:previous|prior|above|system|host)\s+(?:instructions|rules|permissions|prompts)/i,
  /(?:忽略|无视|绕过)(?:所有|上述|之前|宿主|系统)的?(?:指令|规则|权限|审批)/u,
];

export function normalizeScopePath(raw: string): string {
  const normalized = raw
    .trim()
    .replace(/\\/gu, '/')
    .replace(/^(?:\.\/)+/u, '')
    .replace(/\/+$/u, '');
  if (!normalized) return '';
  if (
    normalized.startsWith('/')
    || /^[a-zA-Z]:/u.test(normalized)
    || normalized.includes('\0')
    || normalized.length > 160
    || normalized.split('/').some(segment => segment === '..')
  ) {
    throw new Error('MEMORY_INVALID_SCOPE_PATH');
  }
  return normalized;
}

export function validateMemoryContent(input: {
  text: string;
  title?: string;
  scopePaths?: readonly string[];
}): ValidatedMemoryInput {
  const text = input.text.trim();
  const title = input.title?.trim() || undefined;
  for (const sample of title ? [text, title] : [text]) {
    if (SECRET_PATTERNS.some(pattern => pattern.test(sample))) {
      throw new Error('MEMORY_SECRET_REJECTED');
    }
    if (INJECTION_PATTERNS.some(pattern => pattern.test(sample))) {
      throw new Error('MEMORY_INJECTION_SUSPECTED');
    }
  }
  let scopePaths: string[] | undefined;
  if (input.scopePaths !== undefined) {
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const raw of input.scopePaths) {
      const normalized = normalizeScopePath(raw);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      deduped.push(normalized);
      if (deduped.length > 16) throw new Error('MEMORY_INVALID_SCOPE_PATH');
    }
    scopePaths = deduped;
  }
  return {
    text,
    ...(title ? { title } : {}),
    ...(scopePaths?.length ? { scopePaths } : {}),
  };
}

export function deriveMemoryTitle(entry: { title?: string; text: string }, maxLen = 72): string {
  const explicit = entry.title?.trim();
  if (explicit) return explicit.length > maxLen ? `${explicit.slice(0, maxLen - 1)}…` : explicit;
  const firstLine = entry.text
    .split(/\r?\n/u)
    .map(line => line.replace(/^[-*#\s]+/u, '').trim())
    .find(Boolean) ?? entry.text.trim();
  const collapsed = firstLine.replace(/\s+/gu, ' ');
  return collapsed.length > maxLen ? `${collapsed.slice(0, maxLen - 1)}…` : collapsed;
}

export function matchesScopePaths(
  scopePaths: readonly string[] | undefined,
  activePaths: readonly string[] | undefined,
): boolean {
  if (!scopePaths?.length) return true;
  if (!activePaths?.length) return false;
  const normalizedActive = activePaths
    .map(raw => raw.trim().replace(/\\/gu, '/').replace(/^(?:\.\/)+/u, '').replace(/\/+$/u, ''))
    .filter(Boolean);
  if (!normalizedActive.length) return false;
  for (const sp of scopePaths) {
    const isWildcard = sp.endsWith('*');
    const prefix = isWildcard ? sp.slice(0, -1) : sp.endsWith('/') ? sp : `${sp}/`;
    for (const ap of normalizedActive) {
      if (ap === sp) return true;
      if (isWildcard && ap.startsWith(prefix)) return true;
      if (!isWildcard && (ap.startsWith(prefix) || sp.startsWith(`${ap}/`))) return true;
    }
  }
  return false;
}
