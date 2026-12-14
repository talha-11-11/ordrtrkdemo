import "server-only";
import webpush from "web-push";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Free phone notifications (Web Push). The keys are made automatically the first
 * time they're needed and kept in the settings table, so nothing to set up on Render.
 */
export async function vapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const [s] = await db.select({ pub: schema.settings.vapidPublic, priv: schema.settings.vapidPrivate })
    .from(schema.settings).where(eq(schema.settings.id, 1));
  if (s?.pub && s.priv) return { publicKey: s.pub, privateKey: s.priv };
  const k = webpush.generateVAPIDKeys();
  await db.insert(schema.settings).values({ id: 1, vapidPublic: k.publicKey, vapidPrivate: k.privateKey })
    .onConflictDoUpdate({ target: schema.settings.id, set: { vapidPublic: k.publicKey, vapidPrivate: k.privateKey } });
  return k;
}

export type PushMessage = { title: string; body: string; url?: string; tag?: string; sticky?: boolean };

/** Send to every phone/laptop that turned on reminders (optionally only some users). */
export async function sendPush(messages: PushMessage[], userIds?: number[]) {
  const { publicKey, privateKey } = await vapidKeys();
  webpush.setVapidDetails("https://pokitbio.com", publicKey, privateKey);
  const active = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.active, true));
  const allowed = new Set(active.map((u) => u.id).filter((id) => !userIds || userIds.includes(id)));
  const subs = (await db.select().from(schema.pushSubscriptions)).filter((s) => allowed.has(s.userId));
  let sent = 0;
  const dead: number[] = [];
  for (const s of subs) {
    for (const m of messages) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(m),
          { TTL: 6 * 3600, urgency: "high" },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) { dead.push(s.id); break; } // phone unsubscribed or app removed
        console.error("Push failed:", code, (e as Error).message);
      }
    }
  }
  if (dead.length) await db.delete(schema.pushSubscriptions).where(inArray(schema.pushSubscriptions.id, dead));
  return { devices: subs.length, sent, removed: dead.length };
}
