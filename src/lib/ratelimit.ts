import "server-only";

// Blocks password guessing: after 5 wrong tries, that username (and that
// internet address) must wait 15 minutes. Kept in memory on the server.
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const hits = new Map<string, { fails: number; until: number }>();

export function lockedFor(keys: string[]): number {
  const now = Date.now();
  let wait = 0;
  for (const k of keys) {
    const h = hits.get(k);
    if (h && h.until > now) wait = Math.max(wait, h.until - now);
  }
  return wait;
}

export function recordFail(keys: string[]) {
  const now = Date.now();
  for (const k of keys) {
    const h = hits.get(k);
    const fails = h && h.until <= now && h.fails >= MAX_FAILS ? 1 : (h?.fails ?? 0) + 1;
    hits.set(k, { fails, until: fails >= MAX_FAILS ? now + LOCK_MS : 0 });
  }
  if (hits.size > 5000) for (const [k, v] of hits) if (v.until < now && v.fails < MAX_FAILS) hits.delete(k);
}

export function clearFails(keys: string[]) {
  for (const k of keys) hits.delete(k);
}
