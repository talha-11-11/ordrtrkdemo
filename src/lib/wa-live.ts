import "server-only";

/**
 * The WhatsApp reader says "still connected" every minute. Writing that to the database each time would keep
 * the database (Neon) awake all day, so the app remembers it here in memory and only writes to the database
 * when something changes (QR, connected, group, phone). Pages use the newer of the two times.
 */
const g = globalThis as unknown as { __waLive?: { seen: Date | null; key: string } };
const live = (g.__waLive ??= { seen: null, key: "" });

/** Returns true when the status differs from the last one written to the database. */
export function noteReaderStatus(key: string) {
  live.seen = new Date();
  if (key === live.key) return false;
  live.key = key;
  return true;
}

export function readerSeen(fromDb: Date | null | undefined): Date | null {
  const a = fromDb ?? null, b = live.seen;
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}
