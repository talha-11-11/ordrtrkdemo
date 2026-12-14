import { and, gte, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { areaDaysMap, daysLabel } from "@/lib/areadays";
import { balances, getSettings } from "@/lib/data";
import { monthLabel, monthOf, monthStart, nextMonthStart, pkToday } from "@/lib/dates";
import { currentUser, isOffice } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const csv = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** All customers with every detail, as a spreadsheet file (CSV opens in Excel / Google Sheets). Owner / manager. */
export async function GET() {
  const me = await currentUser();
  if (!me || !isOffice(me)) return new Response("Only the owner or manager can download customer data", { status: 403 });
  const today = pkToday(), m = monthOf(today), start = monthStart(m), end = nextMonthStart(m);
  const [s, cs, now, before, plan, month, paid, last, unsent] = await Promise.all([
    getSettings(),
    db.select().from(schema.customers).orderBy(schema.customers.society, schema.customers.name),
    balances(),
    balances(start),
    areaDaysMap(),
    db.select({ id: schema.deliveries.customerId, bottles: sql<string>`sum(${schema.deliveries.std} + ${schema.deliveries.disp})`, amount: sql<string>`sum(${schema.deliveries.amount})` })
      .from(schema.deliveries).where(and(gte(schema.deliveries.date, start), lt(schema.deliveries.date, end))).groupBy(schema.deliveries.customerId),
    db.select({ id: schema.payments.customerId, amount: sql<string>`sum(${schema.payments.amount})` })
      .from(schema.payments).where(and(gte(schema.payments.date, start), lt(schema.payments.date, end))).groupBy(schema.payments.customerId),
    db.select({ id: schema.deliveries.customerId, date: sql<string>`max(${schema.deliveries.date})` }).from(schema.deliveries).groupBy(schema.deliveries.customerId),
    db.select({ id: schema.bills.customerId, n: sql<string>`count(*)` }).from(schema.bills).where(sql`${schema.bills.sentAt} is null and ${schema.bills.totalDue} > 0`).groupBy(schema.bills.customerId),
  ]);
  const mon = new Map(month.map((r) => [r.id, r]));
  const pay = new Map(paid.map((r) => [r.id, Number(r.amount)]));
  const lastBy = new Map(last.map((r) => [r.id, r.date]));
  const unsentBy = new Map(unsent.map((r) => [r.id, Number(r.n)]));
  const mName = monthLabel(m).split(" ")[0];

  const head = ["#", "Customer", "WhatsApp number", "Area", "House / address", "Delivery days", "Rate per bottle (Rs)",
    "Empty bottles with customer", "Bottle deposit (Rs)", `Previous balance till end of last month (Rs)`, `${mName} bottles`,
    `${mName} amount (Rs)`, `Paid in ${mName} (Rs)`, "Balance now (Rs)", "Bills not sent", "Last delivery", "Active", "Notes"];
  const rows = cs.map((c, i) => {
    const t = mon.get(c.id);
    const days = c.days === "-" ? "On call" : c.days ? [...c.days].map((d) => WD[Number(d)]).join(", ") : daysLabel(plan.get(c.society)) || "-";
    return [i + 1, c.name, c.phone ? `0${c.phone.slice(2)}` : "", c.society, c.address, days, c.priceStd ?? s.priceStd,
      c.startingCans, c.deposit, before.get(c.id) ?? 0, Number(t?.bottles ?? 0), Number(t?.amount ?? 0), pay.get(c.id) ?? 0,
      now.get(c.id) ?? 0, unsentBy.get(c.id) ?? 0, lastBy.get(c.id) ?? "", c.active ? "Yes" : "No", c.notes];
  });
  const sum = (k: number) => rows.reduce((n, r) => n + Number(r[k] || 0), 0);
  const total = ["", `Total · ${rows.length} customers`, "", "", "", "", "", sum(7), sum(8), sum(9), sum(10), sum(11), sum(12), sum(13), sum(14), "", "", ""];
  // Phone numbers as text so Excel keeps the leading 0
  const body = [head, ...rows, total].map((r, ri) => r.map((v, ci) => (ci === 2 && ri > 0 && v ? `="${v}"` : csv(v))).join(",")).join("\r\n");
  return new Response(`﻿${body}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${s.businessName.replace(/\s+/g, "-")}-customers-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
