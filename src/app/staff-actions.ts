"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { isValidDate, isValidMonth, monthOf, pkToday } from "@/lib/dates";
import { normalizePhone } from "@/lib/format";
import { hashPassword } from "../../scripts/password.mjs";
import { sendPush } from "@/lib/push";
import { requireUser } from "@/lib/session";
import { STATUS, type Status } from "@/lib/staff";
import { roleForJob } from "@/lib/jobs";

type FormState = { error?: string; ok?: boolean } | undefined;

const staffSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  phone: z.string().trim().max(20).default(""),
  job: z.string().trim().max(40).default("Rider"),
  salary: z.coerce.number().int().min(0).max(10_000_000).default(0),
  joinDate: z.string().trim().default(""),
  notes: z.string().trim().max(300).default(""),
});

/** Add or edit a staff member (owner only: salaries are private). */
export async function saveStaff(_: FormState, form: FormData): Promise<FormState> {
  await requireUser("owner");
  const id = Number(form.get("id") || 0);
  const p = staffSchema.safeParse(Object.fromEntries(form.entries()));
  if (!p.success) return { error: p.error.issues[0]?.message || "Invalid input" };
  const phone = p.data.phone ? normalizePhone(p.data.phone) : "";
  if (phone === null) return { error: "Phone must be a Pakistani mobile number" };
  const joinDate = p.data.joinDate && isValidDate(p.data.joinDate) ? p.data.joinDate : null;
  const values = { ...p.data, phone, joinDate };
  const role = roleForJob(p.data.job);
  if (id) {
    const [row] = await db.update(schema.staff).set(values).where(eq(schema.staff.id, id)).returning({ userId: schema.staff.userId });
    // The job decides the login's access: keep them in step
    if (row?.userId) {
      await db.update(schema.users).set({ role, name: p.data.name, sessionVersion: sql`${schema.users.sessionVersion} + 1` })
        .where(and(eq(schema.users.id, row.userId), sql`${schema.users.role} <> ${role}`, sql`${schema.users.role} not in ('admin','superadmin')`));
    }
  } else {
    const username = String(form.get("username") || "").trim().toLowerCase();
    const password = String(form.get("password") || "");
    let userId: number | null = null;
    if (username || password) {
      const err = await checkNewLogin(username, password);
      if (err) return { error: err };
      const [u] = await db.insert(schema.users).values({ username, name: p.data.name, role, passwordHash: hashPassword(password) }).returning({ id: schema.users.id });
      userId = u.id;
    }
    await db.insert(schema.staff).values({ ...values, userId });
  }
  revalidatePath("/staff");
  revalidatePath("/users");
  if (id) revalidatePath(`/staff/${id}`);
  return { ok: true };
}

export async function setStaffActive(form: FormData) {
  await requireUser("owner");
  const id = Number(form.get("id"));
  const active = form.get("active") === "true";
  const [row] = await db.update(schema.staff).set({ active }).where(eq(schema.staff.id, id)).returning({ userId: schema.staff.userId });
  // Left the job: block the login too (and unblock if he comes back)
  if (row?.userId) {
    await db.update(schema.users).set({ active, sessionVersion: sql`${schema.users.sessionVersion} + 1` })
      .where(and(eq(schema.users.id, row.userId), sql`${schema.users.role} not in ('admin','superadmin')`));
  }
  revalidatePath("/staff");
  revalidatePath(`/staff/${id}`);
}

/** Mark attendance (owner or manager): saved as approved. Same status again = clear it. */
export async function markAttendance(staffId: number, date: string, status: string) {
  const me = await requireUser("office");
  if (!isValidDate(date) || date > pkToday()) throw new Error("Bad date");
  if (!["P", "A", "H", "L", "O", ""].includes(status)) throw new Error("Bad status");
  if (me.role === "manager") {
    const [own] = await db.select({ id: schema.staff.id }).from(schema.staff).where(eq(schema.staff.userId, me.id));
    if (own?.id === staffId) throw new Error("Mark your own attendance on My attendance; the owner approves it");
  }
  const where = and(eq(schema.attendance.staffId, staffId), eq(schema.attendance.date, date));
  if (!status) await db.delete(schema.attendance).where(where);
  else {
    await db.insert(schema.attendance).values({ staffId, date, status, markedBy: me.username, approved: true, approvedBy: me.username })
      .onConflictDoUpdate({ target: [schema.attendance.staffId, schema.attendance.date], set: { status, markedBy: me.username, approved: true, approvedBy: me.username } });
  }
  revalidatePath("/staff");
  revalidatePath("/");
}

/** Owner approves a staff member's own mark as it is. */
export async function approveAttendance(staffId: number, date: string) {
  const me = await requireUser("owner");
  await db.update(schema.attendance).set({ approved: true, approvedBy: me.username })
    .where(and(eq(schema.attendance.staffId, staffId), eq(schema.attendance.date, date)));
  revalidatePath("/staff");
  revalidatePath("/");
}

/** Approve every waiting mark (all days). */
export async function approveAllAttendance() {
  const me = await requireUser("owner");
  await db.update(schema.attendance).set({ approved: true, approvedBy: me.username }).where(eq(schema.attendance.approved, false));
  revalidatePath("/staff");
  revalidatePath("/");
}

/** The staff record linked to this login (if any). */
export async function myStaff(userId: number) {
  const [s] = await db.select().from(schema.staff).where(and(eq(schema.staff.userId, userId), eq(schema.staff.active, true)));
  return s ?? null;
}

/** Staff marks their own attendance for today. Waits for the owner's approval; locked once approved. */
export async function markMyAttendance(status: string) {
  const me = await requireUser("self");
  const s = await myStaff(me.id);
  if (!s) throw new Error("Your login is not linked to a staff member. Ask the owner.");
  if (!(status in STATUS)) throw new Error("Bad status");
  const date = pkToday();
  const where = and(eq(schema.attendance.staffId, s.id), eq(schema.attendance.date, date));
  const [cur] = await db.select().from(schema.attendance).where(where);
  if (cur?.approved) throw new Error("Already approved by the owner. Ask the owner to change it.");
  await db.insert(schema.attendance).values({ staffId: s.id, date, status, markedBy: me.username, approved: false })
    .onConflictDoUpdate({ target: [schema.attendance.staffId, schema.attendance.date], set: { status, markedBy: me.username, approved: false, approvedBy: "" } });
  revalidatePath("/attendance");
  revalidatePath("/staff");
  revalidatePath("/");
  // Tell the owner and managers (phones with reminders on)
  if (!cur || cur.status !== status) {
    const office = await db.select({ id: schema.users.id, role: schema.users.role }).from(schema.users).where(eq(schema.users.active, true));
    const ids = office.filter((u) => u.role === "admin" || u.role === "superadmin").map((u) => u.id);
    sendPush([{
      title: `Attendance: ${s.name} – ${STATUS[status as Status].label}`,
      body: "Tap to approve on the Staff page",
      url: "/staff",
      tag: `aqn-att-${s.id}-${date}`,
    }], ids).catch((e) => console.error("Attendance push failed:", e));
  }
}

async function checkNewLogin(username: string, password: string) {
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) return "Login username: 3–30 letters/numbers, no spaces";
  if (password.length < 6) return "Login password must be at least 6 characters";
  const taken = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.username, username));
  if (taken.length) return "That username is taken";
  return null;
}

/** Owner gives an existing staff member an app login. Access comes from the job. */
export async function giveStaffLogin(_: FormState, form: FormData): Promise<FormState> {
  await requireUser("owner");
  const staffId = Number(form.get("staffId"));
  const username = String(form.get("username") || "").trim().toLowerCase();
  const password = String(form.get("password") || "");
  const [st] = await db.select().from(schema.staff).where(eq(schema.staff.id, staffId));
  if (!st) return { error: "Staff not found" };
  if (st.userId) return { error: "Already has a login" };
  const err = await checkNewLogin(username, password);
  if (err) return { error: err };
  const [u] = await db.insert(schema.users).values({ username, name: st.name, role: roleForJob(st.job), passwordHash: hashPassword(password) })
    .returning({ id: schema.users.id });
  await db.update(schema.staff).set({ userId: u.id }).where(eq(schema.staff.id, staffId));
  revalidatePath(`/staff/${staffId}`);
  revalidatePath("/users");
  return { ok: true };
}

/** Remove a staff member's login: it is blocked (logged out everywhere) and unlinked. */
export async function removeStaffLogin(form: FormData) {
  await requireUser("owner");
  const staffId = Number(form.get("staffId"));
  const [st] = await db.select().from(schema.staff).where(eq(schema.staff.id, staffId));
  if (st?.userId) {
    await db.update(schema.users).set({ active: false, sessionVersion: sql`${schema.users.sessionVersion} + 1` })
      .where(and(eq(schema.users.id, st.userId), sql`${schema.users.role} not in ('admin','superadmin')`));
    await db.update(schema.staff).set({ userId: null }).where(eq(schema.staff.id, staffId));
  }
  revalidatePath(`/staff/${staffId}`);
  revalidatePath("/users");
}

const moneySchema = z.object({
  staffId: z.coerce.number().int().positive(),
  kind: z.enum(["advance", "loan", "repay", "bonus", "deduction", "salary"]),
  amount: z.coerce.number().int().positive("Amount must be more than 0").max(10_000_000),
  date: z.string().refine(isValidDate, "Bad date"),
  month: z.string().default(""),
  note: z.string().trim().max(200).default(""),
});

/** Advance / loan / repayment / bonus / deduction / salary paid (owner only). */
export async function addStaffMoney(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser("owner");
  const p = moneySchema.safeParse(Object.fromEntries(form.entries()));
  if (!p.success) return { error: p.error.issues[0]?.message || "Invalid input" };
  const month = isValidMonth(p.data.month) ? p.data.month : monthOf(p.data.date);
  await db.insert(schema.staffMoney).values({ ...p.data, month, createdBy: me.username });
  revalidatePath("/staff");
  revalidatePath(`/staff/${p.data.staffId}`);
  return { ok: true };
}

export async function deleteStaffMoney(form: FormData) {
  await requireUser("owner");
  const id = Number(form.get("id"));
  const [row] = await db.delete(schema.staffMoney).where(eq(schema.staffMoney.id, id)).returning({ staffId: schema.staffMoney.staffId });
  revalidatePath("/staff");
  if (row) revalidatePath(`/staff/${row.staffId}`);
}

/** "Pay salary" on the salary sheet: records the remaining amount as paid. */
export async function paySalary(form: FormData) {
  const me = await requireUser("owner");
  const staffId = Number(form.get("staffId"));
  const month = String(form.get("month"));
  const amount = Number(form.get("amount"));
  if (!isValidMonth(month) || !(amount > 0)) throw new Error("Nothing to pay");
  await db.insert(schema.staffMoney).values({ staffId, kind: "salary", amount, date: pkToday(), month, note: "Salary", createdBy: me.username });
  revalidatePath("/staff/salary");
  revalidatePath(`/staff/${staffId}`);
}

export async function goSalaryMonth(form: FormData) {
  const m = String(form.get("m"));
  redirect(`/staff/salary${isValidMonth(m) ? `?m=${m}` : ""}`);
}
