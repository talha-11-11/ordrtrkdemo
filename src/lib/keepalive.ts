import "server-only";

/**
 * Runs inside the server from the moment it starts (see src/instrumentation.ts):
 *
 * 1. Self-ping: every 10 minutes the app visits its own public /api/ping, so
 *    Render's free plan (sleeps after 15 quiet minutes) keeps it awake.
 *    Only on Render (RENDER_EXTERNAL_URL is set there automatically).
 *    Turn off with KEEP_AWAKE=false.
 *
 * 2. Morning reminders: checks every minute; from 8:30 AM Pakistan time it sends
 *    today's delivery reminders once. If the app was asleep at 8:30, it catches up
 *    as soon as it wakes (until 6 PM). The database makes sure it's once per day.
 */
const PING_EVERY_MS = Math.max(1, Number(process.env.PING_MINUTES || 10)) * 60 * 1000;
const CHECK_EVERY_MS = 60 * 1000;
// Reminder time in Pakistan time, "HH:MM" (default 08:30). Catch-up allowed until 6 PM.
const [rh, rm] = (process.env.REMINDER_TIME || "08:30").split(":").map(Number);
const SEND_FROM = (Number.isFinite(rh) ? rh : 8) * 60 + (Number.isFinite(rm) ? rm : 30);
const SEND_UNTIL = Math.max(SEND_FROM + 60, 18 * 60);

function pkMinutes(): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date());
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

let started = false;

export function startBackgroundJobs() {
  if (started) return;
  started = true;
  // Laptop hosting (JOBS_ON_DEMAND=true): no timers at all, so the database (Neon) can sleep when nobody uses the app.
  // Morning reminders then don't send by themselves; they can still be sent through the /api/cron/reminders route.
  if (process.env.JOBS_ON_DEMAND === "true") { console.log("Background jobs off (JOBS_ON_DEMAND)"); return; }

  const base = (process.env.RENDER_EXTERNAL_URL || process.env.APP_URL || "").replace(/\/$/, "");
  if (base && process.env.KEEP_AWAKE !== "false") {
    const ping = () => fetch(`${base}/api/ping`, { cache: "no-store", signal: AbortSignal.timeout(30_000) })
      .catch((e) => console.warn("self-ping failed:", (e as Error).message));
    setInterval(ping, PING_EVERY_MS);
    console.log(`Keep-awake: pinging ${base}/api/ping every ${PING_EVERY_MS / 60000} minutes`);
  }

  let running = false;
  const check = async () => {
    if (running || !process.env.DATABASE_URL) return;
    const now = pkMinutes();
    if (now < SEND_FROM || now >= SEND_UNTIL) return;
    running = true;
    try {
      const { runReminders } = await import("@/lib/reminders");
      const r = await runReminders();
      if (!("skipped" in r)) console.log("Morning reminders:", JSON.stringify(r));
    } catch (e) {
      console.warn("reminders failed:", (e as Error).message);
    } finally {
      running = false;
    }
  };
  setTimeout(check, 20_000);       // shortly after start (catch-up after waking)
  setInterval(check, CHECK_EVERY_MS);
}
