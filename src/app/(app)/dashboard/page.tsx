import Link from "next/link";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import DashboardView, { type DashCustomer, type DashDay } from "@/components/DashboardView";
import { balances, deliveryTotals, monthStats } from "@/lib/data";
import { ROLE_LABEL, isOwner, pageUser } from "@/lib/session";
import { monthMoney } from "@/lib/expenses";
import { rs } from "@/lib/format";
import { addDays, isValidMonth, monthLabel, monthOf, monthStart, nextMonthStart, pkToday, prevMonth } from "@/lib/dates";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const user = await pageUser("office");
  const { m } = await searchParams;
  const today = pkToday();
  const current = monthOf(today);
  const month = m && isValidMonth(m) && m <= current ? m : current;
  const start = monthStart(month);
  const end = nextMonthStart(month);
  const lastDay = month === current ? today : addDays(end, -1);

  // Same days of the previous month, for the "pace" speedometer.
  const pm = prevMonth(month);
  const dayN = Number(lastDay.slice(8, 10));
  const pmEnd = addDays(monthStart(pm), dayN - 1) < nextMonthStart(pm) ? addDays(monthStart(pm), dayN - 1) : addDays(nextMonthStart(pm), -1);

  const [stats, bal, cs, totals, dailyRows, logs, todayRows, prevRows, staffDel, staffPay, staff, before, balStart, paidRows, cashRows] = await Promise.all([
    monthStats(month),
    balances(),
    db.select().from(schema.customers),
    deliveryTotals(start, addDays(end, -1)),
    db.select({
      date: schema.deliveries.date,
      std: sql<string>`sum(${schema.deliveries.std})`,
      disp: sql<string>`sum(${schema.deliveries.disp})`,
      amount: sql<string>`sum(${schema.deliveries.amount})`,
      homes: sql<string>`count(*)`,
    }).from(schema.deliveries)
      .where(and(gte(schema.deliveries.date, start), lt(schema.deliveries.date, end)))
      .groupBy(schema.deliveries.date),
    db.select({ l: schema.messageLog, name: schema.customers.name })
      .from(schema.messageLog)
      .leftJoin(schema.customers, eq(schema.customers.id, schema.messageLog.customerId))
      .orderBy(desc(schema.messageLog.id)).limit(8),
    db.select({ homes: sql<string>`count(*)`, bottles: sql<string>`coalesce(sum(${schema.deliveries.std} + ${schema.deliveries.disp}),0)` })
      .from(schema.deliveries).where(eq(schema.deliveries.date, today)),
    db.select({ amount: sql<string>`coalesce(sum(${schema.deliveries.amount}),0)` })
      .from(schema.deliveries)
      .where(and(gte(schema.deliveries.date, monthStart(pm)), lt(schema.deliveries.date, addDays(pmEnd, 1)))),
    db.select({ by: schema.deliveries.createdBy, homes: sql<string>`count(*)`, bottles: sql<string>`sum(${schema.deliveries.std} + ${schema.deliveries.disp})` })
      .from(schema.deliveries).where(eq(schema.deliveries.date, today)).groupBy(schema.deliveries.createdBy),
    db.select({ by: schema.payments.createdBy, cash: sql<string>`sum(case when ${schema.payments.method} = 'cash' then ${schema.payments.amount} else 0 end)` })
      .from(schema.payments).where(eq(schema.payments.date, today)).groupBy(schema.payments.createdBy),
    db.select({ username: schema.users.username, name: schema.users.name, role: schema.users.role }).from(schema.users),
    // What customers already owed when the month started (old balance + earlier months)
    db.execute(sql`select
        coalesce((select sum(opening_balance) from customers), 0)
      + coalesce((select sum(amount) from deliveries where date < ${start}), 0)
      - coalesce((select sum(amount) from payments where date < ${start}), 0) as due`),
    balances(start), // what each customer owed when the month started
    db.select({ customerId: schema.payments.customerId, amount: sql<string>`sum(${schema.payments.amount})` })
      .from(schema.payments).where(and(gte(schema.payments.date, start), lt(schema.payments.date, end)))
      .groupBy(schema.payments.customerId),
    // money received per day, all methods, and the cash part (for the chart)
    db.select({
      date: schema.payments.date,
      amount: sql<string>`sum(${schema.payments.amount})`,
      cash: sql<string>`sum(case when ${schema.payments.method} = 'cash' then ${schema.payments.amount} else 0 end)`,
    }).from(schema.payments)
      .where(and(gte(schema.payments.date, start), lt(schema.payments.date, end)))
      .groupBy(schema.payments.date),
  ]);
  // Today by staff: what each login delivered and the cash he has to hand over.
  const names = new Map(staff.map((u) => [u.username, u]));
  const byStaff = new Map<string, { homes: number; bottles: number; cash: number }>();
  for (const r of staffDel) byStaff.set(r.by, { homes: Number(r.homes), bottles: Number(r.bottles), cash: 0 });
  for (const r of staffPay) byStaff.set(r.by, { ...(byStaff.get(r.by) ?? { homes: 0, bottles: 0 }), cash: Number(r.cash) });
  const staffRows = [...byStaff.entries()].map(([by, v]) => ({
    by, label: by ? (names.get(by)?.name || by) : "Before staff logins", role: names.get(by)?.role ?? "", ...v,
  })).sort((a, b) => b.cash - a.cash);

  // One bar per day of the month (up to today), empty days included.
  const byDate = new Map(dailyRows.map((r) => [r.date, r]));
  const recByDate = new Map(cashRows.map((r) => [r.date, { all: Number(r.amount), cash: Number(r.cash) }]));
  const days: DashDay[] = [];
  for (let d = start; d <= lastDay; d = addDays(d, 1)) {
    const r = byDate.get(d);
    days.push({
      date: d, std: Number(r?.std ?? 0), disp: Number(r?.disp ?? 0),
      amount: Number(r?.amount ?? 0), homes: Number(r?.homes ?? 0),
      received: recByDate.get(d)?.all ?? 0, cash: recByDate.get(d)?.cash ?? 0,
    });
  }

  const paidBy = new Map(paidRows.map((r) => [r.customerId, Number(r.amount)]));
  const customers: DashCustomer[] = cs.map((c) => {
    const t = totals.get(c.id);
    return {
      id: c.id, name: c.name, society: c.society || "Other", address: c.address, active: c.active,
      balance: bal.get(c.id) ?? 0, emptyCans: c.startingCans, deposit: c.deposit,
      monthStd: t?.std ?? 0, monthDisp: t?.disp ?? 0, monthAmount: t?.amount ?? 0,
      prevBalance: balStart.get(c.id) ?? 0, monthPaid: paidBy.get(c.id) ?? 0,
    };
  });

  const money = isOwner(user) ? await monthMoney(month) : null;
  const months: { m: string; label: string }[] = [];
  for (let i = 0, mm = current; i < 6; i++, mm = prevMonth(mm)) months.push({ m: mm, label: monthLabel(mm) });

  return (
    <div className="space-y-4">
      {isOwner(user) && (
        <div className="grid grid-cols-2 gap-2 lg:hidden">
          <Link href="/staff" className="card lift p-3 text-center text-sm font-semibold text-ocean">👥 Staff</Link>
          <Link href="/expenses" className="card lift p-3 text-center text-sm font-semibold text-ocean">💸 Expenses</Link>
        </div>
      )}
      <DashboardView
        month={month}
        monthName={monthLabel(month)}
        isCurrent={month === current}
        months={months}
        stats={{ amount: stats.amount, collected: stats.collected, std: stats.std, disp: stats.disp, prevDue: Number(before.rows[0]?.due ?? 0) }}
        today={{ homes: Number(todayRows[0]?.homes ?? 0), bottles: Number(todayRows[0]?.bottles ?? 0) }}
        prevSales={Number(prevRows[0]?.amount ?? 0)}
        prevName={monthLabel(pm).split(" ")[0]}
        userName={user.name || user.username}
        days={days}
        customers={customers}
        profit={money && { sales: money.sales, spent: money.spent, profit: money.profit, cashLeft: money.cashLeft }}
      />

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 p-4 pb-2">
          <h2 className="font-semibold">Today by staff</h2>
          <span className="text-xs text-slate-500">cash each person must hand over</span>
        </div>
        {staffRows.length === 0 ? <p className="px-4 pb-4 text-sm text-slate-600">No deliveries or cash entered today yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-600">
                <tr><th className="px-4 py-2 font-semibold">Staff</th><th className="px-2 py-2 text-right font-semibold">Homes</th><th className="px-2 py-2 text-right font-semibold">Bottles</th><th className="px-4 py-2 text-right font-semibold">Cash</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffRows.map((r) => (
                  <tr key={r.by || "-"}>
                    <td className="px-4 py-2.5">
                      <span className="font-medium">{r.label}</span>
                      {r.role && <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${r.role === "rider" ? "bg-lime-100 text-leaf-ink" : "bg-sky-100 text-ocean"}`}>{ROLE_LABEL[r.role] ?? r.role}</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right">{r.homes}</td>
                    <td className="px-2 py-2.5 text-right">{r.bottles}</td>
                    <td className="px-4 py-2.5 text-right font-bold text-leaf-ink">{rs(r.cash)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card p-4">
        <h2 className="mb-2 font-semibold">WhatsApp API log</h2>
        {logs.length === 0 ? <p className="text-sm text-slate-600">No automatic messages. Updates are sent from your own WhatsApp when you tap Deliver.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {logs.map(({ l, name }) => (
              <li key={l.id} className="py-2">
                <p><span className="font-medium">{name ?? "—"}</span> · {l.kind} · <StatusBadge s={l.status} /></p>
                <p className="line-clamp-2 text-xs text-slate-600">{l.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function StatusBadge({ s }: { s: string }) {
  const cls = s === "sent" ? "bg-green-100 text-green-800" : s === "failed" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900";
  return <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${cls}`}>{s === "dry_run" ? "test" : s}</span>;
}
