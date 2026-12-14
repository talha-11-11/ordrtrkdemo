"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { normalizePhone } from "@/lib/format";
import { itemsText } from "@/lib/products";
import { sendPush } from "@/lib/push";
import { isOffice, requireUser } from "@/lib/session";
import { intakeMessage, markMessages, type IntakeResult } from "@/lib/intake";

const { calls, customers, users } = schema;
type Result = { ok?: true; error?: string; id?: number };

const qty = z.number().int().min(0).max(500);
const newCallSchema = z.object({
  customerId: z.number().int().positive().optional(),
  // New caller (no customer yet)
  name: z.string().trim().max(80).default(""),
  phone: z.string().trim().max(20).default(""),
  society: z.string().trim().max(80).default(""),
  address: z.string().trim().max(160).default(""),
  landmark: z.string().trim().max(120).default(""),
  std: qty, disp: qty, b15: qty, b05: qty,
  note: z.string().trim().max(200).default(""),
  source: z.enum(["call", "whatsapp", "rider"]).default("call"),
  /** Rider: "I'm nearby, I'll take it" — the order is created already assigned to him. */
  goNow: z.boolean().default(false),
  /** Made from a WhatsApp message the app couldn't match: marks that message handled. */
  waMessageId: z.number().int().positive().optional(),
});

const riderName = (u: { name: string; username: string }) => u.name || u.username;

async function notifyRiders(title: string, body: string, exceptId?: number) {
  try {
    const riders = await db.select({ id: users.id }).from(users).where(and(eq(users.active, true), sql`${users.role} in ('rider','manager','admin')`));
    await sendPush([{ title, body, url: "/calls" }], riders.map((r) => r.id).filter((id) => id !== exceptId));
  } catch (e) {
    console.error("Push failed:", e);
  }
}

/** Office (or a rider) writes down a call / WhatsApp order. */
export async function newCall(input: z.input<typeof newCallSchema>): Promise<Result> {
  const me = await requireUser();
  const p = newCallSchema.safeParse(input);
  if (!p.success) return { error: p.error.issues[0]?.message || "Invalid input" };
  const d = p.data;
  if (d.std + d.disp + d.b15 + d.b05 === 0) return { error: "Add at least one can or bottle" };
  let customerId = d.customerId;
  if (!customerId) {
    if (!d.name) return { error: "Enter the caller's name" };
    if (!d.address && !d.society) return { error: "Enter the address" };
    const phone = d.phone ? normalizePhone(d.phone) : "";
    if (phone === null) return { error: "Phone must be a Pakistani mobile number" };
    if (phone) {
      const [dup] = await db.select({ id: customers.id }).from(customers).where(eq(customers.phone, phone));
      if (dup) customerId = dup.id; // same number called before: use that customer
    }
    if (!customerId) {
      const [c] = await db.insert(customers).values({
        name: d.name, phone, society: d.society || "On call", address: d.address, landmark: d.landmark, days: "-",
      }).returning({ id: customers.id });
      customerId = c.id;
    }
  }
  const [c] = await db.select().from(customers).where(eq(customers.id, customerId));
  if (!c) return { error: "Customer not found" };
  const going = d.goNow && me.role === "rider";
  const [row] = await db.insert(calls).values({
    customerId, std: d.std, disp: d.disp, b15: d.b15, b05: d.b05, note: d.note,
    source: d.waMessageId ? "group" : me.role === "rider" ? "rider" : d.source, createdBy: me.username,
    ...(going ? { status: "going", riderId: me.id, riderName: riderName(me), takenAt: new Date() } : {}),
  }).returning({ id: calls.id });
  if (d.waMessageId) await markMessages([d.waMessageId], "done", row.id);
  revalidatePath("/calls");
  const where = [c.address, c.society].filter(Boolean).join(", ");
  const items = itemsText(d);
  if (going) await notifyRiders(`${riderName(me)} is going`, `${c.name} · ${where} · ${items}`, me.id);
  else await notifyRiders("New order", `${c.name} · ${where} · ${items}`, me.id);
  return { ok: true, id: row.id };
}

/** Rider: "I'm going". Only one rider can take an order: the first tap wins. */
export async function takeCall(id: number): Promise<Result> {
  const me = await requireUser();
  const [row] = await db.update(calls)
    .set({ status: "going", riderId: me.id, riderName: riderName(me), takenAt: new Date() })
    .where(and(eq(calls.id, id), eq(calls.status, "open")))
    .returning({ customerId: calls.customerId, std: calls.std, disp: calls.disp, b15: calls.b15, b05: calls.b05 });
  if (!row) {
    const [c] = await db.select().from(calls).where(eq(calls.id, id));
    revalidatePath("/calls");
    if (!c) return { error: "Order not found" };
    if (c.status === "going") return { error: c.riderId === me.id ? "You are already going" : `${c.riderName} is already going there` };
    return { error: `This order is ${c.status}` };
  }
  const [c] = await db.select().from(customers).where(eq(customers.id, row.customerId));
  revalidatePath("/calls");
  await notifyRiders(`${riderName(me)} is going`, `${c?.name ?? ""} · ${[c?.address, c?.society].filter(Boolean).join(", ")} · ${itemsText(row)}`, me.id);
  return { ok: true };
}

/** "I can't go": back to open so another rider can take it. */
export async function releaseCall(id: number): Promise<Result> {
  const me = await requireUser();
  const [c] = await db.select().from(calls).where(eq(calls.id, id));
  if (!c || c.status !== "going") return { error: "This order is not on the way" };
  if (c.riderId !== me.id && !isOffice(me)) return { error: `Only ${c.riderName} or the office can do this` };
  await db.update(calls).set({ status: "open", riderId: null, riderName: "", takenAt: null }).where(eq(calls.id, id));
  revalidatePath("/calls");
  await notifyRiders("Order free again", `Nobody is going to order #${id} now`, me.id);
  return { ok: true };
}

/** Office sends a particular rider (or takes him off). */
export async function assignCall(id: number, riderId: number): Promise<Result> {
  await requireUser("office");
  const [r] = await db.select().from(users).where(and(eq(users.id, riderId), eq(users.role, "rider")));
  if (!r) return { error: "Rider not found" };
  const [row] = await db.update(calls).set({ status: "going", riderId: r.id, riderName: riderName(r), takenAt: new Date() })
    .where(and(eq(calls.id, id), sql`${calls.status} in ('open','going')`)).returning({ id: calls.id });
  if (!row) return { error: "This order is already finished" };
  revalidatePath("/calls");
  try { await sendPush([{ title: "Office sent you", body: `Order #${id}: please go`, url: "/calls" }], [r.id]); } catch { /* ignore */ }
  return { ok: true };
}

export async function cancelCall(id: number): Promise<Result> {
  const me = await requireUser();
  const [c] = await db.select().from(calls).where(eq(calls.id, id));
  if (!c || c.status === "delivered") return { error: "Can't cancel this order" };
  if (!isOffice(me) && c.createdBy !== me.username) return { error: "Only the office can cancel this order" };
  await db.update(calls).set({ status: "cancelled" }).where(eq(calls.id, id));
  revalidatePath("/calls");
  return { ok: true };
}

/** Office pastes a WhatsApp message (or tries one in the demo): read exactly like a group message. */
export async function pasteMessage(text: string, fromName = ""): Promise<IntakeResult & { error?: string }> {
  const me = await requireUser("office");
  if (!text.trim()) return { status: "ignored", error: "Paste a message first" };
  const r = await intakeMessage({ source: "paste", text: text.slice(0, 1000), fromName: fromName || me.name || me.username, chat: "Pasted" });
  revalidatePath("/calls");
  return r;
}

export async function ignoreMessage(id: number): Promise<Result> {
  await requireUser("office");
  await markMessages([id], "ignored");
  revalidatePath("/calls");
  return { ok: true };
}
