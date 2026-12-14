import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser } from "@/lib/session";
import { vapidKeys } from "@/lib/push";

export const dynamic = "force-dynamic";

/** The app asks for the public key before turning on reminders. */
export async function GET() {
  const me = await currentUser();
  if (!me) return Response.json({ error: "Login needed" }, { status: 401 });
  const { publicKey } = await vapidKeys();
  return Response.json({ publicKey });
}

const subSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});

/** Save this phone/laptop for reminders. */
export async function POST(req: Request) {
  const me = await currentUser();
  if (!me) return Response.json({ error: "Login needed" }, { status: 401 });
  if (me.role === "staff") return Response.json({ error: "Not for staff logins" }, { status: 403 });
  const parsed = subSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad subscription" }, { status: 400 });
  const s = parsed.data;
  await db.insert(schema.pushSubscriptions)
    .values({ userId: me.id, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth })
    .onConflictDoUpdate({ target: schema.pushSubscriptions.endpoint, set: { userId: me.id, p256dh: s.keys.p256dh, auth: s.keys.auth } });
  return Response.json({ ok: true });
}

/** Turn reminders off on this phone/laptop. */
export async function DELETE(req: Request) {
  const me = await currentUser();
  if (!me) return Response.json({ error: "Login needed" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  if (body?.endpoint) {
    await db.delete(schema.pushSubscriptions)
      .where(and(eq(schema.pushSubscriptions.endpoint, body.endpoint), eq(schema.pushSubscriptions.userId, me.id)));
  }
  return Response.json({ ok: true });
}
