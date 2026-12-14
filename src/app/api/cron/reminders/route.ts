import { safeEqual } from "@/lib/auth";
import { runReminders } from "@/lib/reminders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Optional backup trigger for the morning reminders (the app also sends them by itself at 8:30).
 *   https://YOUR-APP.onrender.com/api/cron/reminders?key=CRON_SECRET   (or header: Authorization: Bearer CRON_SECRET)
 * Sends at most once per day; add &force=1 to send again (testing).
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const url = new URL(req.url);
  const auth = req.headers.get("authorization") || "";
  const key = url.searchParams.get("key") || "";
  if (!secret || !(safeEqual(auth, `Bearer ${secret}`) || safeEqual(key, secret))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return Response.json(await runReminders({ force: url.searchParams.get("force") === "1" }));
}
