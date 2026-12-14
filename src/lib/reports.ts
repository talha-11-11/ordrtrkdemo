import "server-only";
import { monthMoney } from "./expenses";
import { and, asc, eq, gte, isNotNull, lt, lte, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { areasOn, plannedOn, WEEKDAYS_LONG, weekdayOf } from "./areadays";
import { balances, getSettings } from "./data";
import { addDays, monthLabel, monthStart, nextMonthStart, pkToday, shortDate } from "./dates";
import { displayPhone, rs } from "./format";
import { fullDate } from "./pdf";
import { BOX, reportPdf, type Section } from "./report-pdf";

const n = (x: number) => (x ? x.toLocaleString("en-US") : "-");
const money = (x: number) => (x ? rs(x) : "-");
/** Balance: owed, paid ahead (adv) or clear. */
const bal = (x: number) => (x > 0 ? rs(x) : x < 0 ? `adv ${rs(-x)}` : "Clear");

/** Customers planned for a date (area days + own next date), optionally one area. */
async function plannedCustomers(date: string, area?: string) {
  const areas = await areasOn(date);
  return db.select().from(schema.customers)
    .where(and(eq(schema.customers.active, true),
      area ? eq(schema.customers.society, area)
        : or(and(isNotNull(schema.customers.nextDelivery), lte(schema.customers.nextDelivery, date)), plannedOn(date, areas))))
    .orderBy(asc(schema.customers.society), asc(schema.customers.address), asc(schema.customers.name));
}

/**
 * Route sheet to print for the rider: every planned customer, area by area, with the balance
 * before this day, empty bottles with them, and blank boxes for bottles and cash (filled by hand).
 */
export async function routeSheetPdf(date: string, area?: string) {
  const [s, list, before] = await Promise.all([getSettings(), plannedCustomers(date, area), balances(date)]);
  const groups = new Map<string, typeof list>();
  for (const c of list) groups.set(c.society, [...(groups.get(c.society) ?? []), c]);
  const cols = [
    { label: "#", w: 22, align: "c" as const },
    { label: "Customer", w: 150 },
    { label: "Phone", w: 72 },
    { label: "Previous balance", w: 74, align: "r" as const },
    { label: "Empty", w: 36, align: "c" as const },
    { label: "Bottles given", w: 62, align: "c" as const },
    { label: "Cash received", w: 75, align: "c" as const },
  ];
  let k = 0;
  const sections: Section[] = [...groups.entries()].map(([a, cs]) => ({
    heading: `${a} · ${cs.length} ${cs.length === 1 ? "customer" : "customers"}`,
    cols, rowH: 24,
    rows: cs.map((c) => [String(++k), c.name, c.phone ? displayPhone(c.phone) : "", bal(before.get(c.id) ?? 0), String(c.startingCans || "-"), BOX, BOX]),
    total: ["", "Area total", "", money(cs.reduce((t, c) => t + Math.max(0, before.get(c.id) ?? 0), 0)), "", BOX, BOX],
  }));
  const owed = list.reduce((t, c) => t + Math.max(0, before.get(c.id) ?? 0), 0);
  return reportPdf({
    title: "Route sheet", sub: `${WEEKDAYS_LONG[weekdayOf(date)]}, ${fullDate(date)}`, settings: s,
    form: {
      title: "RIDER DETAILS (filled by owner)",
      fields: ["Rider name", "Vehicle / bike no.", "Rider phone", "Bottles loaded (full)", "Time out", "Time back",
        "Full bottles returned", "Empty bottles collected", "Cash handed to owner (Rs)"],
    },
    tiles: [["Areas", String(groups.size)], ["Customers", String(list.length)], ["Empty bottles with them", n(list.reduce((t, c) => t + c.startingCans, 0))], ["Previous balance (all)", rs(owed)]],
    sections: sections.length ? sections : [{ cols, rows: [], empty: "No customers planned for this day." }],
    footNote: "Fill Bottles given and Cash received by hand. Previous balance = what the customer owed before this day.",
    signatures: ["Rider name & signature", "Bottles taken out / returned", "Checked by (owner)"],
  });
}

/** Everything that happened on one day (shared by the summary page and its PDF). */
export async function daySummaryData(date: string) {
  const [s, dels, pays, planned, after, staffUsers] = await Promise.all([
    getSettings(),
    db.select({ d: schema.deliveries, c: schema.customers }).from(schema.deliveries)
      .innerJoin(schema.customers, eq(schema.customers.id, schema.deliveries.customerId))
      .where(eq(schema.deliveries.date, date)).orderBy(asc(schema.customers.society), asc(schema.customers.name)),
    db.select({ p: schema.payments, c: schema.customers }).from(schema.payments)
      .innerJoin(schema.customers, eq(schema.customers.id, schema.payments.customerId))
      .where(eq(schema.payments.date, date)).orderBy(asc(schema.customers.society), asc(schema.customers.name)),
    plannedCustomers(date),
    balances(addDays(date, 1)),
    db.select({ username: schema.users.username, name: schema.users.name }).from(schema.users),
  ]);
  const who = new Map(staffUsers.map((u) => [u.username, u.name || u.username]));
  const cashBy = new Map<number, number>(), otherBy = new Map<number, number>();
  for (const { p } of pays) {
    const m = p.method === "cash" ? cashBy : otherBy;
    m.set(p.customerId, (m.get(p.customerId) ?? 0) + p.amount);
  }
  const delivered = new Set(dels.map((x) => x.c.id));
  const bottles = dels.reduce((t, x) => t + x.d.std + x.d.disp, 0);
  const sales = dels.reduce((t, x) => t + x.d.amount, 0);
  const cash = pays.filter((x) => x.p.method === "cash").reduce((t, x) => t + x.p.amount, 0);
  const other = pays.filter((x) => x.p.method !== "cash").reduce((t, x) => t + x.p.amount, 0);
  const payOnly = pays.filter((x) => !delivered.has(x.c.id));
  const byRider = new Map<string, { homes: number; bottles: number; amount: number; cash: number }>();
  for (const { d } of dels) {
    const r = byRider.get(d.createdBy) ?? { homes: 0, bottles: 0, amount: 0, cash: 0 };
    r.homes++; r.bottles += d.std + d.disp; r.amount += d.amount; byRider.set(d.createdBy, r);
  }
  for (const { p } of pays) if (p.method === "cash") {
    const r = byRider.get(p.createdBy) ?? { homes: 0, bottles: 0, amount: 0, cash: 0 };
    r.cash += p.amount; byRider.set(p.createdBy, r);
  }
  const missing = planned.filter((c) => !delivered.has(c.id));
  return { s, dels, pays, planned, after, who, cashBy, otherBy, bottles, sales, cash, other, payOnly, byRider, missing };
}

/** Day summary as a PDF: deliveries per customer, cash and other payments, staff, missing customers. */
export async function daySummaryPdf(date: string) {
  const { s, dels, planned, after, who, cashBy, otherBy, bottles, sales, cash, other, payOnly, byRider, missing } = await daySummaryData(date);

  const deliveries: Section = {
    heading: `Deliveries · ${dels.length} ${dels.length === 1 ? "home" : "homes"}`,
    cols: [
      { label: "#", w: 22, align: "c" }, { label: "Area", w: 92 }, { label: "Customer", w: 140 },
      { label: "Bottles", w: 42, align: "c" }, { label: "Rate", w: 40, align: "r" }, { label: "Amount", w: 58, align: "r" },
      { label: "Cash", w: 58, align: "r" }, { label: "Online/bank", w: 62, align: "r" }, { label: "Balance now", w: 66, align: "r" },
      { label: "By", w: 56 }, { label: "WhatsApp", w: 52 },
    ],
    rows: dels.map(({ d, c }, i) => [
      String(i + 1), c.society, c.name, String(d.std + d.disp), rs(d.priceStd), rs(d.amount),
      money(cashBy.get(c.id) ?? 0), money(otherBy.get(c.id) ?? 0), bal(after.get(c.id) ?? 0),
      who.get(d.createdBy) ?? d.createdBy, d.msg === "sent" ? "Sent" : d.msg === "skip" ? "Later" : "Not sent",
    ]),
    total: ["", "Total", "", String(bottles), "", rs(sales),
      money(dels.reduce((t, x) => t + (cashBy.get(x.c.id) ?? 0), 0)), money(dels.reduce((t, x) => t + (otherBy.get(x.c.id) ?? 0), 0)), "", "", ""],
    empty: "No deliveries on this day.",
  };
  const payments: Section = {
    heading: "Payments from customers with no delivery this day",
    cols: [{ label: "#", w: 22, align: "c" }, { label: "Area", w: 110 }, { label: "Customer", w: 170 }, { label: "Method", w: 80 }, { label: "Amount", w: 70, align: "r" }, { label: "Note", w: 150 }, { label: "Balance now", w: 80, align: "r" }],
    rows: payOnly.map(({ p, c }, i) => [String(i + 1), c.society, c.name, p.method, rs(p.amount), p.note, bal(after.get(c.id) ?? 0)]),
    total: payOnly.length ? ["", "Total", "", "", rs(payOnly.reduce((t, x) => t + x.p.amount, 0)), "", ""] : undefined,
    empty: "None.",
  };
  const riders: Section = {
    heading: "By staff (who entered it)",
    cols: [{ label: "Staff", w: 180 }, { label: "Homes", w: 70, align: "c" }, { label: "Bottles", w: 70, align: "c" }, { label: "Amount", w: 100, align: "r" }, { label: "Cash collected", w: 110, align: "r" }],
    rows: [...byRider.entries()].map(([u, r]) => [who.get(u) ?? u, String(r.homes), String(r.bottles), rs(r.amount), money(r.cash)]),
    empty: "Nothing entered.",
  };
  const notDelivered: Section = {
    heading: `Planned but no entry · ${missing.length} of ${planned.length}`,
    cols: [{ label: "#", w: 22, align: "c" }, { label: "Area", w: 140 }, { label: "Customer", w: 200 }, { label: "Phone", w: 100 }, { label: "Balance", w: 90, align: "r" }],
    rows: missing.map((c, i) => [String(i + 1), c.society, c.name, c.phone ? displayPhone(c.phone) : "", bal(after.get(c.id) ?? 0)]),
    empty: planned.length ? "Every planned customer has an entry." : "No areas planned for this day.",
  };
  return reportPdf({
    title: "Day summary", sub: `${WEEKDAYS_LONG[weekdayOf(date)]}, ${fullDate(date)}`, settings: s, landscape: true,
    tiles: [["Homes delivered", `${dels.length}${planned.length ? ` of ${planned.length} planned` : ""}`], ["Bottles", n(bottles)], ["Sales", rs(sales)],
      ["Online / bank", money(other)], ["Cash received", rs(cash)]],
    sections: [deliveries, payments, riders, notDelivered],
    footNote: `${s.businessName} · ${shortDate(date)} · Balance now = what the customer owes after this day.`,
  });
}

/** Whole month: money flow, day by day, areas, every customer, staff. */
export async function monthReportPdf(month: string, withProfit = false) {
  const start = monthStart(month), end = nextMonthStart(month);
  const today = pkToday();
  const current = today >= start && today < end;
  const [s, cs, before, after, dels, pays, users] = await Promise.all([
    getSettings(),
    db.select().from(schema.customers).orderBy(asc(schema.customers.society), asc(schema.customers.name)),
    balances(start),
    balances(end),
    db.select().from(schema.deliveries).where(and(gte(schema.deliveries.date, start), lt(schema.deliveries.date, end))),
    db.select().from(schema.payments).where(and(gte(schema.payments.date, start), lt(schema.payments.date, end))),
    db.select({ username: schema.users.username, name: schema.users.name }).from(schema.users),
  ]);
  const who = new Map(users.map((u) => [u.username, u.name || u.username]));
  const sumBy = <T,>(list: T[], key: (x: T) => number | string, val: (x: T) => number) => {
    const m = new Map<number | string, number>();
    for (const x of list) m.set(key(x), (m.get(key(x)) ?? 0) + val(x));
    return m;
  };
  const bottlesBy = sumBy(dels, (d) => d.customerId, (d) => d.std + d.disp);
  const salesBy = sumBy(dels, (d) => d.customerId, (d) => d.amount);
  const paidBy = sumBy(pays, (p) => p.customerId, (p) => p.amount);
  const bottles = dels.reduce((t, d) => t + d.std + d.disp, 0);
  const sales = dels.reduce((t, d) => t + d.amount, 0);
  const collected = pays.reduce((t, p) => t + p.amount, 0);
  const cash = pays.filter((p) => p.method === "cash").reduce((t, p) => t + p.amount, 0);
  const prevTotal = cs.reduce((t, c) => t + (before.get(c.id) ?? 0), 0);
  const endTotal = prevTotal + sales - collected;
  const mName = monthLabel(month).split(" ")[0];

  // Day by day
  const dayRows: string[][] = [];
  for (let d = start; d < end && d <= today; d = addDays(d, 1)) {
    const dd = dels.filter((x) => x.date === d), pp = pays.filter((x) => x.date === d);
    if (!dd.length && !pp.length) continue;
    dayRows.push([`${WEEKDAYS_LONG[weekdayOf(d)].slice(0, 3)} ${shortDate(d)}`, String(dd.length), n(dd.reduce((t, x) => t + x.std + x.disp, 0)),
      money(dd.reduce((t, x) => t + x.amount, 0)), money(pp.filter((x) => x.method === "cash").reduce((t, x) => t + x.amount, 0)),
      money(pp.filter((x) => x.method !== "cash").reduce((t, x) => t + x.amount, 0))]);
  }
  const days: Section = {
    heading: "Day by day",
    cols: [{ label: "Day", w: 110 }, { label: "Homes", w: 60, align: "c" }, { label: "Bottles", w: 70, align: "c" }, { label: "Sales", w: 100, align: "r" }, { label: "Cash received", w: 110, align: "r" }, { label: "Online / bank", w: 110, align: "r" }],
    rows: dayRows,
    total: ["Total", String(dels.length), n(bottles), rs(sales), money(cash), money(collected - cash)],
    empty: "No deliveries or payments this month.",
  };
  // Areas
  const areas = [...new Set(cs.map((c) => c.society))].sort();
  const areaRows = areas.map((a) => {
    const list = cs.filter((c) => c.society === a);
    const v = (m: Map<number | string, number>) => list.reduce((t, c) => t + (m.get(c.id) ?? 0), 0);
    return [a, String(list.filter((c) => c.active).length), n(v(bottlesBy)), money(v(salesBy)), money(v(paidBy)),
      bal(list.reduce((t, c) => t + (after.get(c.id) ?? 0), 0))];
  }).filter((r) => r[2] !== "-" || r[4] !== "-" || r[5] !== "Clear");
  const byArea: Section = {
    heading: "By area",
    cols: [{ label: "Area", w: 170 }, { label: "Customers", w: 70, align: "c" }, { label: "Bottles", w: 70, align: "c" }, { label: "Sales", w: 100, align: "r" }, { label: "Paid", w: 100, align: "r" }, { label: current ? "Balance now" : `Balance end of ${mName}`, w: 120, align: "r" }],
    rows: areaRows,
  };
  // Every customer
  const custRows = cs.filter((c) => (before.get(c.id) ?? 0) || bottlesBy.get(c.id) || paidBy.get(c.id) || (after.get(c.id) ?? 0)).map((c, i) => [
    String(i + 1), c.society, c.name, String(c.priceStd ?? s.priceStd), bal(before.get(c.id) ?? 0), n(bottlesBy.get(c.id) ?? 0),
    money(salesBy.get(c.id) ?? 0), money(paidBy.get(c.id) ?? 0), bal(after.get(c.id) ?? 0), String(c.startingCans || "-")]);
  const customers: Section = {
    heading: "Every customer",
    cols: [{ label: "#", w: 24, align: "c" }, { label: "Area", w: 110 }, { label: "Customer", w: 160 }, { label: "Rate", w: 40, align: "r" },
      { label: "Previous", w: 80, align: "r" }, { label: "Bottles", w: 50, align: "c" }, { label: `${mName} amount`, w: 80, align: "r" },
      { label: "Paid", w: 75, align: "r" }, { label: current ? "Balance now" : "Balance end", w: 85, align: "r" }, { label: "Empty", w: 44, align: "c" }],
    rows: custRows,
    total: ["", "Total", `${custRows.length} customers`, "", bal(prevTotal), n(bottles), rs(sales), rs(collected), bal(endTotal), String(cs.reduce((t, c) => t + c.startingCans, 0))],
  };
  // Staff
  const staffMap = new Map<string, { homes: number; bottles: number; amount: number; cash: number }>();
  for (const d of dels) { const r = staffMap.get(d.createdBy) ?? { homes: 0, bottles: 0, amount: 0, cash: 0 }; r.homes++; r.bottles += d.std + d.disp; r.amount += d.amount; staffMap.set(d.createdBy, r); }
  for (const p of pays) if (p.method === "cash") { const r = staffMap.get(p.createdBy) ?? { homes: 0, bottles: 0, amount: 0, cash: 0 }; r.cash += p.amount; staffMap.set(p.createdBy, r); }
  const staff: Section = {
    heading: "By staff (who entered it)",
    cols: [{ label: "Staff", w: 180 }, { label: "Deliveries", w: 80, align: "c" }, { label: "Bottles", w: 80, align: "c" }, { label: "Amount", w: 110, align: "r" }, { label: "Cash collected", w: 110, align: "r" }],
    rows: [...staffMap.entries()].map(([u, r]) => [who.get(u) ?? u, String(r.homes), n(r.bottles), rs(r.amount), money(r.cash)]),
    empty: "Nothing entered.",
  };
  // Expenses & profit (owner only)
  const extra: Section[] = [];
  if (withProfit) {
    const mm = await monthMoney(month);
    const rows: string[][] = [
      ...mm.byCategory.map((c) => [c.name, c.qty ? n(c.qty) : "", rs(c.amount)]),
      ...mm.staff.map((x) => [x.label, "", rs(x.amount)]),
      ...(mm.staffRepaid ? [["Staff loan repaid (comes back)", "", `- ${rs(mm.staffRepaid)}`]] : []),
      ["", "", ""],
      [`${mName} sales`, n(mm.bottles), rs(mm.sales)],
      ["Total spent", "", rs(mm.spent)],
      [mm.profit >= 0 ? "PROFIT (sales - spent)" : "LOSS (sales - spent)", "", rs(Math.abs(mm.profit))],
      ["Cash received from customers", "", rs(mm.received)],
      ["Cash left (received - spent)", "", rs(mm.cashLeft)],
    ];
    extra.push({
      heading: "Expenses & profit",
      keepTogether: true,
      cols: [{ label: "Expense", w: 300 }, { label: "Qty", w: 80, align: "c" }, { label: "Amount", w: 140, align: "r" }],
      rows,
    });
  }
  const prevEnd = addDays(start, -1);
  return reportPdf({
    title: "Monthly report", sub: monthLabel(month), settings: s, landscape: true,
    tiles: [[`Balance till ${shortDate(prevEnd)}`, bal(prevTotal)], [`${mName} sales`, rs(sales)], ["Bottles · avg rate", `${n(bottles)} · ${bottles ? rs(sales / bottles) : "-"}`],
      [`Collected in ${mName}`, rs(collected)], [current ? "Balance now" : `Closing balance ${mName}`, bal(endTotal)]],
    sections: [days, byArea, customers, staff, ...extra],
    footNote: `${s.businessName} · ${monthLabel(month)} · Balance = previous + sales - collected.`,
  });
}
