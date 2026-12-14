"use server";

import { and, eq, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { clearFails, lockedFor, recordFail } from "@/lib/ratelimit";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { SESSION_COOKIE, SESSION_MAX_AGE, signSession } from "@/lib/auth";
import { isOffice, isOwner, requireUser } from "@/lib/session";
import { createBackup, restoreBackup } from "@/lib/backup";
import { hashPassword, verifyPassword } from "../../scripts/password.mjs";
import { generateBills } from "@/lib/billing";
import { getSettings, pricesFor } from "@/lib/data";
import { isValidDate, isValidMonth, pkToday } from "@/lib/dates";
import { normalizePhone } from "@/lib/format";
import { sendBills, sendSummaries, type RunResult } from "@/lib/notify";

const { customers, deliveries, payments, settings } = schema;

/** Secure cookie only over HTTPS (Cloudflare Tunnel / Render), so http://localhost on the laptop also works. */
async function isHttps() {
  if (process.env.COOKIE_SECURE === "1") return true;
  if (process.env.COOKIE_SECURE === "0") return false;
  return (await headers()).get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
}

const requireAuth = () => requireUser();
const requireOwner = () => requireUser("owner");
const requireOffice = () => requireUser("office");

/** Riders may only enter today's route; the owner can do back entries. */
function checkDate(me: { role: string }, date: string) {
  if (!isOffice(me) && date !== pkToday()) throw new Error("Riders can only enter today's deliveries");
}

/* ---------------- Auth ---------------- */

export async function login(_: unknown, form: FormData) {
  const username = String(form.get("username") || "").trim().toLowerCase();
  const pass = String(form.get("password") || "");
  const ip = ((await headers()).get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const keys = [`u:${username}`, `ip:${ip}`];
  const wait = lockedFor(keys);
  if (wait > 0) return { error: `Too many wrong tries. Try again in ${Math.ceil(wait / 60000)} minutes.` };
  const [u] = username
    ? await db.select().from(schema.users).where(eq(schema.users.username, username))
    : [];
  if (!u || !u.active || !verifyPassword(pass, u.passwordHash)) {
    recordFail(keys);
    await new Promise((r) => setTimeout(r, 600)); // slow down guessing
    return { error: "Wrong username or password" };
  }
  clearFails(keys);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await signSession({ u: u.id, r: u.role as "admin" | "rider", v: u.sessionVersion }), {
    httpOnly: true, sameSite: "lax", secure: await isHttps(),
    path: "/", maxAge: SESSION_MAX_AGE,
  });
  redirect(u.role === "staff" ? "/attendance" : "/calls");
}

export async function logout() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}

/* ---------------- Staff (owner adds riders; super admin manages all) ---------------- */

const usernameRule = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, "Username: 3–30 letters/numbers, no spaces");
const passwordRule = z.string().min(6, "Password must be at least 6 characters").max(100);

/** The login the owner wants to change. Owners can't touch PokitBio super admin logins. */
async function staffTarget(me: { id: number; role: string }, id: number) {
  const [t] = await db.select().from(schema.users).where(eq(schema.users.id, id));
  if (!t) throw new Error("Login not found");
  if (t.role === "superadmin" && me.role !== "superadmin") throw new Error("Not allowed");
  return t;
}

export async function createUser(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireOwner();
  const parsed = z.object({
    username: usernameRule,
    name: z.string().trim().max(60).default(""),
    role: z.enum(["admin", "superadmin"]), // riders, managers & other staff get logins on the Staff page
    password: passwordRule,
  }).safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message || "Invalid input" };
  if (parsed.data.role === "superadmin" && me.role !== "superadmin") return { error: "Not allowed" };
  const exists = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.username, parsed.data.username));
  if (exists.length) return { error: "That username is taken" };
  await db.insert(schema.users).values({
    username: parsed.data.username, name: parsed.data.name, role: parsed.data.role,
    passwordHash: hashPassword(parsed.data.password),
  });
  revalidatePath("/users");
  return { ok: true };
}

export async function resetUserPassword(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireOwner();
  const id = Number(form.get("id"));
  await staffTarget(me, id);
  const p = passwordRule.safeParse(form.get("password"));
  if (!p.success) return { error: p.error.issues[0]?.message };
  // Bumping sessionVersion logs that user out on every phone
  await db.update(schema.users)
    .set({ passwordHash: hashPassword(p.data), sessionVersion: sql`${schema.users.sessionVersion} + 1` })
    .where(eq(schema.users.id, id));
  revalidatePath("/users");
  return { ok: true };
}

export async function setUserActive(form: FormData) {
  const me = await requireOwner();
  const id = Number(form.get("id"));
  if (id === me.id) throw new Error("You can't block yourself");
  await staffTarget(me, id);
  const active = form.get("active") === "true";
  await db.update(schema.users)
    .set({ active, sessionVersion: sql`${schema.users.sessionVersion} + 1` })
    .where(eq(schema.users.id, id));
  revalidatePath("/users");
}

/** Switch a login between Rider and Owner. */
export async function setUserRole(form: FormData) {
  const me = await requireOwner();
  const id = Number(form.get("id"));
  if (id === me.id) throw new Error("You can't change your own role");
  const t = await staffTarget(me, id);
  if (t.role === "superadmin") throw new Error("Not allowed");
  const r = String(form.get("role"));
  const role = r === "admin" || r === "manager" || r === "staff" ? r : "rider";
  await db.update(schema.users)
    .set({ role, sessionVersion: sql`${schema.users.sessionVersion} + 1` })
    .where(eq(schema.users.id, id));
  revalidatePath("/users");
}

export async function changeOwnPassword(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser("self");
  if (!verifyPassword(String(form.get("current") || ""), me.passwordHash)) return { error: "Current password is wrong" };
  const p = passwordRule.safeParse(form.get("password"));
  if (!p.success) return { error: p.error.issues[0]?.message };
  const nextVersion = me.sessionVersion + 1;
  await db.update(schema.users).set({ passwordHash: hashPassword(p.data), sessionVersion: nextVersion }).where(eq(schema.users.id, me.id));
  // Keep this phone logged in; other phones are logged out
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await signSession({ u: me.id, r: me.role as "admin" | "rider", v: nextVersion }), {
    httpOnly: true, sameSite: "lax", secure: await isHttps(), path: "/", maxAge: SESSION_MAX_AGE,
  });
  return { ok: true };
}

/* ---------------- Deliveries ---------------- */

const deliverySchema = z.object({
  customerId: z.number().int().positive(),
  date: z.string().refine(isValidDate),
  std: z.number().int().min(0).max(50),
  disp: z.number().int().min(0).max(50),
  b15: z.number().int().min(0).max(500).default(0),
  b05: z.number().int().min(0).max(500).default(0),
  /** Delivering an on-call order: added on top of anything already delivered to them today. */
  callId: z.number().int().positive().optional(),
  // v5: cash taken at the door and the next delivery date, saved together with the bottles
  cash: z.number().int().min(0).max(10_000_000).optional(),
  nextDate: z.string().refine(isValidDate).nullable().optional(), // null = no next date, undefined = leave as is
  // Only the owner sends WhatsApp at delivery; riders just save and the owner sends in the evening
  whatsapp: z.boolean().optional(),
});

export async function saveDelivery(input: z.input<typeof deliverySchema>) {
  const me = await requireAuth();
  const d = deliverySchema.parse(input);
  checkDate(me, d.date);
  if (d.std + d.disp + d.b15 + d.b05 === 0) {
    if (d.callId) throw new Error("Enter what was delivered");
    return deleteDelivery(d.customerId, d.date);
  }
  const s = await getSettings();
  const [c] = await db.select().from(customers).where(eq(customers.id, d.customerId));
  if (!c) throw new Error("Customer not found");
  const p = pricesFor(c, s);
  if (d.nextDate && d.nextDate <= d.date) throw new Error("Next delivery must be after this delivery");
  const sentNow = !!d.whatsapp && isOwner(me);
  // Today's deliveries wait for the owner's evening WhatsApp; old days entered later get none
  const newMsg = sentNow ? "sent" : d.date < pkToday() ? "skip" : "pending";
  const callAmount = d.std * p.std + d.disp * p.disp + d.b15 * p.b15 + d.b05 * p.b05;
  let amount = callAmount;
  await db.transaction(async (tx) => {
    // An on-call order adds to whatever this customer already got today (one row per customer per day)
    let q = { std: d.std, disp: d.disp, b15: d.b15, b05: d.b05 };
    if (d.callId) {
      const [call] = await tx.select().from(schema.calls).where(eq(schema.calls.id, d.callId));
      if (!call || call.customerId !== d.customerId) throw new Error("Order not found");
      if (call.status === "delivered") throw new Error("This order is already delivered");
      if (call.status === "cancelled") throw new Error("This order was cancelled");
      if (call.riderId && call.riderId !== me.id && !isOffice(me)) throw new Error(`${call.riderName} is delivering this order`);
      const [old] = await tx.select().from(deliveries).where(and(eq(deliveries.customerId, d.customerId), eq(deliveries.date, d.date)));
      if (old) q = { std: old.std + d.std, disp: old.disp + d.disp, b15: old.b15 + d.b15, b05: old.b05 + d.b05 };
      await tx.update(schema.calls).set({
        status: "delivered", deliveredAt: new Date(), amount: callAmount, cash: d.cash ?? 0,
        riderId: call.riderId ?? me.id, riderName: call.riderName || me.name || me.username,
        takenAt: call.takenAt ?? new Date(), std: d.std, disp: d.disp, b15: d.b15, b05: d.b05,
      }).where(eq(schema.calls.id, d.callId));
    }
    amount = q.std * p.std + q.disp * p.disp + q.b15 * p.b15 + q.b05 * p.b05;
    const vals = { ...q, priceStd: p.std, priceDisp: p.disp, price15: p.b15, price05: p.b05, amount, createdBy: me.username };
    await tx.insert(deliveries)
      .values({ customerId: d.customerId, date: d.date, ...vals, msg: newMsg })
      .onConflictDoUpdate({
        target: [deliveries.customerId, deliveries.date],
        set: { ...vals, ...(sentNow ? { msg: "sent" } : {}) },
      });
    if (d.cash) {
      await tx.insert(payments).values({
        customerId: d.customerId, amount: d.cash, method: "cash", date: d.date, note: d.callId ? "At delivery (call order)" : "At delivery", createdBy: me.username,
      });
    }
    if (d.nextDate !== undefined) {
      const gap = d.nextDate ? Math.round((Date.parse(d.nextDate) - Date.parse(d.date)) / 86_400_000) : 0;
      await tx.update(customers)
        .set({ nextDelivery: d.nextDate, ...(gap > 0 ? { cycleDays: gap } : {}) })
        .where(eq(customers.id, d.customerId));
    }
  });
  revalidatePath("/", "layout");
  return { amount: callAmount };
}

/** Owner marks a delivery's WhatsApp message as sent (evening messages page). */
export async function markDeliveryMessage(customerId: number, date: string, msg: "sent" | "pending") {
  await requireUser("owner");
  if (!isValidDate(date)) throw new Error("Bad date");
  await db.update(deliveries).set({ msg }).where(and(eq(deliveries.customerId, customerId), eq(deliveries.date, date)));
  revalidatePath("/messages");
  revalidatePath("/");
}

const pastSchema = z.object({
  customerId: z.number().int().positive(),
  days: z.array(z.object({ date: z.string().refine(isValidDate), std: z.number().int().min(0).max(50) })).max(62),
});

/**
 * Owner / manager enters bottles for past days of one customer (e.g. 1-9 December when
 * the customer is added on the 10th, or a day that was missed). No WhatsApp for these.
 * 0 bottles on a day that had a delivery removes it.
 */
export async function savePastDeliveries(input: z.infer<typeof pastSchema>) {
  const me = await requireUser("office");
  const { customerId, days } = pastSchema.parse(input);
  const today = pkToday();
  if (days.some((d) => d.date > today)) throw new Error("Only today or past days");
  const s = await getSettings();
  const [c] = await db.select().from(customers).where(eq(customers.id, customerId));
  if (!c) throw new Error("Customer not found");
  const p = pricesFor(c, s);
  let saved = 0, removed = 0;
  await db.transaction(async (tx) => {
    for (const d of days) {
      if (d.std > 0) {
        await tx.insert(deliveries)
          .values({ customerId, date: d.date, std: d.std, disp: 0, priceStd: p.std, priceDisp: p.disp, amount: d.std * p.std, createdBy: me.username, msg: "skip" })
          .onConflictDoUpdate({
            target: [deliveries.customerId, deliveries.date],
            set: { std: d.std, disp: 0, priceStd: p.std, amount: d.std * p.std, createdBy: me.username },
          });
        saved++;
      } else {
        const r = await tx.delete(deliveries).where(and(eq(deliveries.customerId, customerId), eq(deliveries.date, d.date))).returning({ id: deliveries.id });
        removed += r.length;
      }
    }
  });
  revalidatePath("/", "layout");
  return { saved, removed };
}

export async function deleteDelivery(customerId: number, date: string) {
  const me = await requireAuth();
  if (!isValidDate(date)) throw new Error("Bad date");
  checkDate(me, date);
  await db.delete(deliveries).where(and(eq(deliveries.customerId, customerId), eq(deliveries.date, date)));
  revalidatePath("/", "layout");
  return { amount: 0 };
}

/* ---------------- Payments ---------------- */

const paymentSchema = z.object({
  customerId: z.coerce.number().int().positive(),
  amount: z.coerce.number().int().positive().max(10_000_000),
  method: z.enum(["cash", "jazzcash", "easypaisa", "bank", "online"]).default("cash"),
  date: z.string().refine(isValidDate).optional(),
  note: z.string().max(200).optional(),
});

export async function addPayment(input: z.input<typeof paymentSchema>) {
  const me = await requireAuth();
  const p = paymentSchema.parse(input);
  // Riders always record cash for today
  const date = isOffice(me) ? p.date || pkToday() : pkToday();
  if (date > pkToday()) throw new Error("A payment can't be in the future");
  await db.insert(payments).values({
    customerId: p.customerId, amount: p.amount, method: p.method, date, note: p.note || "", createdBy: me.username,
  });
  revalidatePath("/", "layout");
}

export async function addPaymentForm(form: FormData) {
  await addPayment({
    customerId: form.get("customerId") as string,
    amount: form.get("amount") as string,
    method: (form.get("method") as "cash") || "cash",
    date: (form.get("date") as string) || undefined,
    note: (form.get("note") as string) || "",
  });
  const back = form.get("redirect");
  if (typeof back === "string" && back.startsWith("/")) redirect(back);
}

export async function deletePayment(form: FormData) {
  await requireOwner();
  const id = Number(form.get("id"));
  if (id > 0) await db.delete(payments).where(eq(payments.id, id));
  revalidatePath("/", "layout");
}

/* ---------------- Customers ---------------- */

const optInt = z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(0).nullable());

const customerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  phone: z.string().trim().default(""),
  society: z.string().trim().min(1, "Society is required").max(100),
  address: z.string().trim().max(200).default(""),
  defaultStd: z.coerce.number().int().min(0).max(50).default(0),
  defaultDisp: z.coerce.number().int().min(0).max(50).default(0),
  priceStd: optInt,
  priceDisp: optInt,
  openingBalance: z.coerce.number().int().default(0),
  startingCans: z.coerce.number().int().min(0).max(500).default(0),
  deposit: z.coerce.number().int().min(0).max(10_000_000).default(0),
  notes: z.string().max(500).default(""),
  active: z.boolean().default(true),
});

export type FormState = { error?: string; ok?: boolean } | undefined;

export async function saveCustomer(_: FormState, form: FormData): Promise<FormState> {
  await requireOffice();
  const id = Number(form.get("id") || 0);
  const parsed = customerSchema.safeParse({
    ...Object.fromEntries(form.entries()),
    active: form.get("active") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message || "Invalid input" };
  const phone = parsed.data.phone ? normalizePhone(parsed.data.phone) : "";
  if (phone === null) return { error: "Phone must be a Pakistani mobile number, e.g. 0300-1234567 (or leave it empty)" };
  const days = form.get("onCall") === "on" ? "-"
    : [...new Set(form.getAll("days").map(String).filter((d) => /^[0-6]$/.test(d)))].sort().join("");
  // Same area typed in other capitals/spaces ("Arif Arcade" vs "ARIF ARCADE"): use the existing spelling
  const typed = parsed.data.society.replace(/\s+/g, " ").trim();
  const [same] = await db.select({ society: customers.society }).from(customers)
    .where(sql`upper(regexp_replace(trim(${customers.society}), '\\s+', ' ', 'g')) = ${typed.toUpperCase()}`)
    .groupBy(customers.society).orderBy(sql`count(*) desc`).limit(1);
  const values = { ...parsed.data, society: same?.society ?? typed, phone, days };

  let customerId = id;
  if (id) {
    await db.update(customers).set(values).where(eq(customers.id, id));
  } else {
    const [row] = await db.insert(customers).values(values).returning({ id: customers.id });
    customerId = row.id;
  }
  revalidatePath("/", "layout");
  // New customer: open the day-by-day grid so earlier days of the month can be entered
  redirect(id ? `/customers/${customerId}` : `/customers/${customerId}?new=1#past`);
}

export async function deleteCustomer(form: FormData) {
  await requireOwner();
  const id = Number(form.get("id"));
  if (id > 0) await db.delete(customers).where(eq(customers.id, id));
  revalidatePath("/", "layout");
  redirect("/customers");
}

/* ---------------- Settings ---------------- */

const settingsSchema = z.object({
  businessName: z.string().trim().min(1).max(80),
  priceStd: z.coerce.number().int().min(0).max(100000),
  priceDisp: z.coerce.number().int().min(0).max(100000),
  price15: z.coerce.number().int().min(0).max(100000),
  price05: z.coerce.number().int().min(0).max(100000),
  paymentInfo: z.string().trim().max(150).default(""),
  jazzcashNumber: z.string().trim().max(20).default(""),
  jazzcashTitle: z.string().trim().max(60).default(""),
  easypaisaNumber: z.string().trim().max(20).default(""),
  easypaisaTitle: z.string().trim().max(60).default(""),
  ownerPhone: z.string().trim().max(20),
  bankName: z.string().trim().max(60).default(""),
  bankAccount: z.string().trim().max(40).default(""),
  bankTitle: z.string().trim().max(60).default(""),
  payBeforeDay: z.coerce.number().int().min(1).max(28).default(5),
  billNote: z.string().trim().max(800).default(""),
  cashNotifyPhone: z.string().trim().max(20).default(""),
});

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const parsed = settingsSchema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message || "Invalid input" };
  const ownerPhone = parsed.data.ownerPhone ? normalizePhone(parsed.data.ownerPhone) : "";
  if (ownerPhone === null) return { error: "Owner phone must be a Pakistani mobile number" };
  await getSettings();
  await db.update(settings).set({ ...parsed.data, ownerPhone }).where(eq(settings.id, 1));
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ---------------- Bills & WhatsApp ---------------- */

export async function generateBillsAction(form: FormData) {
  await requireOffice();
  const month = String(form.get("month"));
  if (!isValidMonth(month)) throw new Error("Bad month");
  await generateBills(month);
  revalidatePath("/bills");
}

export async function markBillSent(billId: number) {
  await requireOffice();
  if (!Number.isInteger(billId) || billId <= 0) return;
  await db.update(schema.bills).set({ sentAt: new Date() }).where(eq(schema.bills.id, billId));
  revalidatePath("/bills");
}

export async function sendBillsAction(_: unknown, form: FormData): Promise<RunResult | { error: string }> {
  await requireOffice();
  const month = String(form.get("month"));
  if (!isValidMonth(month)) return { error: "Bad month" };
  const r = await sendBills(month);
  revalidatePath("/", "layout");
  return r;
}

export async function sendSummaryAction(_: unknown, form: FormData): Promise<RunResult | { error: string }> {
  await requireOffice();
  const from = String(form.get("from"));
  const to = String(form.get("to"));
  if (!isValidDate(from) || !isValidDate(to) || from > to) return { error: "Bad dates" };
  const r = await sendSummaries(from, to);
  revalidatePath("/", "layout");
  return r;
}

/* ---------------- Backups ---------------- */

export async function backupNowAction() {
  const me = await requireOwner();
  await createBackup("manual", me.username);
  revalidatePath("/backups");
}

export async function restoreAction(_: unknown, form: FormData): Promise<{ error?: string; ok?: string } | undefined> {
  const me = await requireOwner();
  const id = Number(form.get("id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "Choose a backup" };
  if (form.get("confirm") !== "on") return { error: "Tick the box to confirm" };
  try {
    const r = await restoreBackup(id, me.username);
    revalidatePath("/", "layout");
    return { ok: `Restored: ${r.summary}. Your data from just before this restore was saved too, so you can undo it.` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Restore failed" };
  }
}
