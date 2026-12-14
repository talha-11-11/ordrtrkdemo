import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Customer } from "@/db/schema";
import { parseOrder, type Parsed } from "./order-parse";
import { itemsText } from "./products";
import { sendPush } from "./push";

const { customers, calls, waMessages } = schema;

export type IncomingMessage = {
  waId?: string | null; source: "group" | "paste"; chat?: string;
  fromPhone?: string; fromName?: string; text: string; sentAt?: Date | null;
};
export type IntakeResult = { status: "order" | "check" | "ignored" | "duplicate"; callId?: number; customer?: string; items?: string };

const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

/** Which customer is this message about? Phone in the text → house + area → name → the sender's own number. */
export function matchCustomer(p: Parsed, text: string, fromPhone: string, list: Customer[]): Customer | null {
  const active = list.filter((c) => c.active);
  for (const ph of p.phones) {
    const c = active.find((x) => x.phone === ph);
    if (c) return c;
  }
  const t = ` ${clean(text)} `;
  const inText = (c: Customer) => c.society && t.includes(` ${clean(c.society)} `);
  const houseRe = p.house ? new RegExp(`(?:^|\\b)(?:house|h\\s*#?|h\\s*no\\.?|plot|flat)?\\s*#?\\s*${p.house.replace(/[^\w]/g, "")}\\b`, "i") : null;
  const streetOk = (c: Customer) => !p.street || new RegExp(`(?:street|st|gali)\\s*#?\\s*${p.street}\\b`, "i").test(c.address);
  if (houseRe) {
    const byHouse = active.filter((c) => houseRe.test(c.address) && streetOk(c));
    const inArea = byHouse.filter(inText);
    if (inArea.length === 1) return inArea[0];
    if (!inArea.length && byHouse.length === 1) return byHouse[0];
  }
  // Name: every part of the customer's name (3+ letters) appears in the message
  const named = active.filter((c) => {
    const parts = clean(c.name).split(" ").filter((w) => w.length >= 3 && !["general", "store", "shop", "house"].includes(w));
    return parts.length > 0 && parts.every((w) => t.includes(` ${w} `));
  });
  const namedArea = named.filter(inText);
  if (namedArea.length === 1) return namedArea[0];
  if (named.length === 1) return named[0];
  // The sender is the customer themselves
  if (fromPhone) {
    const c = active.find((x) => x.phone === fromPhone);
    if (c) return c;
  }
  return null;
}

/** One WhatsApp message in: saved, and turned into an order on the Calls board when it is one. */
export async function intakeMessage(m: IncomingMessage): Promise<IntakeResult> {
  const text = m.text.trim().slice(0, 1000);
  if (!text) return { status: "ignored" };
  if (m.waId) {
    const [dup] = await db.select({ id: waMessages.id }).from(waMessages).where(eq(waMessages.waId, m.waId));
    if (dup) return { status: "duplicate" };
  }
  const p = parseOrder(text);
  const fromPhone = (m.fromPhone ?? "").replace(/\D/g, "");
  const base = {
    waId: m.waId ?? null, source: m.source, chat: m.chat ?? "", fromPhone, fromName: m.fromName ?? "", text,
    std: p.qty.std, disp: p.qty.disp, b15: p.qty.b15, b05: p.qty.b05, sentAt: m.sentAt ?? null,
  };
  if (!p.isOrder) {
    await db.insert(waMessages).values({ ...base, status: "ignored" }).onConflictDoNothing();
    return { status: "ignored" };
  }
  const list = await db.select().from(customers);
  const c = matchCustomer(p, text, fromPhone, list);
  const items = itemsText(p.qty);
  if (!c) {
    await db.insert(waMessages).values({ ...base, status: "check" }).onConflictDoNothing();
    await notify("WhatsApp order to check", `${items} · "${text.slice(0, 80)}"`);
    return { status: "check", items };
  }
  const who = m.source === "paste" ? "office (pasted)" : `WhatsApp: ${m.fromName || (fromPhone ? `+${fromPhone}` : "group")}`;
  const callId = await db.transaction(async (tx) => {
    const [call] = await tx.insert(calls).values({
      customerId: c.id, ...p.qty, note: text.slice(0, 200), source: "group", createdBy: who.slice(0, 60),
    }).returning({ id: calls.id });
    const ins = await tx.insert(waMessages).values({ ...base, status: "order", customerId: c.id, callId: call.id }).onConflictDoNothing().returning({ id: waMessages.id });
    if (!ins.length) { tx.rollback(); }
    return call.id;
  }).catch(() => null);
  if (!callId) return { status: "duplicate" };
  await notify("New order from WhatsApp", `${c.name} · ${[c.address, c.society].filter(Boolean).join(", ")} · ${items}`);
  return { status: "order", callId, customer: c.name, items };
}

async function notify(title: string, body: string) {
  try {
    const us = await db.select({ id: schema.users.id }).from(schema.users)
      .where(and(eq(schema.users.active, true), sql`${schema.users.role} in ('rider','manager','admin')`));
    await sendPush([{ title, body, url: "/calls" }], us.map((u) => u.id));
  } catch (e) { console.error("Push failed:", e); }
}

/** Messages that look like orders but need the office to pick the customer. */
export async function messagesToCheck() {
  return db.select().from(waMessages).where(eq(waMessages.status, "check")).orderBy(sql`${waMessages.createdAt} desc`).limit(30);
}

export async function markMessages(ids: number[], status: "ignored" | "done", callId?: number) {
  if (!ids.length) return;
  await db.update(waMessages).set({ status, ...(callId ? { callId } : {}) }).where(inArray(waMessages.id, ids));
}
