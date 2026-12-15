import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { safeEqual } from "@/lib/auth";
import { intakeMessage } from "@/lib/intake";
import { noteReaderStatus } from "@/lib/wa-live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The WhatsApp group reader on the laptop (scripts/whatsapp-reader.mjs) posts here:
 *  { type: "status", status, qr?, group?, groups?, phone? }  — connection state / QR to scan
 *  { type: "message", id, chat, fromPhone, fromName, text, at }  — a new group message
 * Protected by WA_READER_SECRET (same value in the reader's .env).
 */
export async function POST(req: Request) {
  const secret = process.env.WA_READER_SECRET ?? "";
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (secret.length < 16 || !safeEqual(got, secret)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Bad JSON" }, { status: 400 });
  const str = (v: unknown, n = 2000) => (typeof v === "string" ? v.slice(0, n) : "");

  if (body.type === "status") {
    const groups = Array.isArray(body.groups) ? body.groups.map((g) => str(g, 80)).join("\n").slice(0, 4000) : "";
    // Same status as last time (the reader's 1-minute "still connected"): remember it in memory only, no database write
    if (!noteReaderStatus([str(body.status, 20), str(body.qr, 2000), str(body.group, 120), groups, str(body.phone, 20)].join("|"))) return Response.json({ ok: true });
    await db.update(schema.settings).set({
      waStatus: str(body.status, 20), waQr: str(body.qr, 2000), waGroup: str(body.group, 120),
      waGroups: groups,
      waPhone: str(body.phone, 20).replace(/\D/g, ""), waSeenAt: new Date(),
    }).where(eq(schema.settings.id, 1));
    return Response.json({ ok: true });
  }
  if (body.type === "message") {
    const text = str(body.text, 1000);
    if (!text.trim()) return Response.json({ ok: true, status: "ignored" });
    const at = typeof body.at === "number" ? new Date(body.at * 1000) : null;
    const r = await intakeMessage({
      waId: str(body.id, 120) || null, source: "group", chat: str(body.chat, 120),
      fromPhone: str(body.fromPhone, 20), fromName: str(body.fromName, 80), text, sentAt: at,
    });
    await db.update(schema.settings).set({ waSeenAt: new Date() }).where(eq(schema.settings.id, 1));
    return Response.json({ ok: true, ...r });
  }
  return Response.json({ error: "Unknown type" }, { status: 400 });
}
