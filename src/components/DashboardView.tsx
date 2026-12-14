"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import Speedometer from "./Speedometer";

export type DashDay = { date: string; std: number; disp: number; amount: number; homes: number; received: number; cash: number };
export type DashCustomer = {
  id: number; name: string; society: string; address: string; active: boolean;
  balance: number; emptyCans: number; deposit: number; monthStd: number; monthDisp: number; monthAmount: number;
  prevBalance: number; monthPaid: number;
};
type Tab = "daily" | "areas" | "bottles" | "owes" | "empty" | "monthly";

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;
const n0 = (n: number) => n.toLocaleString("en-US");
const homes = (n: number) => `${n} ${n === 1 ? "home" : "homes"}`;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayLabel = (d: string) => `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]}`;
function cansText(std: number, disp: number): string {
  const n = std + disp;
  return n ? `${n} ${n === 1 ? "bottle" : "bottles"}` : "No bottles";
}

const bal = (x: number) => (x < 0 ? `adv ${rs(-x)}` : rs(x));

export default function DashboardView({ month, monthName, isCurrent, months, stats, days, customers, today, prevSales, prevName, userName, profit }: {
  month: string; monthName: string; isCurrent: boolean;
  months: { m: string; label: string }[];
  stats: { amount: number; collected: number; std: number; disp: number; prevDue: number };
  days: DashDay[]; customers: DashCustomer[];
  today: { homes: number; bottles: number }; prevSales: number; prevName: string; userName: string;
  profit?: { sales: number; spent: number; profit: number; cashLeft: number } | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("daily");
  const active = customers.filter((c) => c.active);
  const emptyTotal = active.reduce((n, c) => n + c.emptyCans, 0);
  const depositTotal = active.reduce((n, c) => n + c.deposit, 0);
  const owes = customers.filter((c) => c.balance > 0);
  const totalDue = owes.reduce((n, c) => n + c.balance, 0);
  const monthCans = stats.std + stats.disp;
  const short = monthName.split(" ")[0];
  // Month money flow: balance till the end of last month + this month's sales − collected = balance now / at month end.
  // Payments clear the old balance first, then this month's bills.
  const [yy, mm] = month.split("-").map(Number);
  const prevEnd = new Date(Date.UTC(yy, mm - 1, 0));
  const prevLabel = `${prevEnd.getUTCDate()} ${prevEnd.toLocaleString("en-US", { month: "short", timeZone: "UTC" })}`;
  const prevShort = prevEnd.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  const oldDue = Math.max(0, stats.prevDue);
  const toOld = Math.min(stats.collected, oldDue);
  const toNew = Math.max(0, stats.collected - oldDue);
  const oldPct = oldDue ? Math.round((toOld / oldDue) * 100) : 100;
  const newPct = stats.amount ? Math.min(100, Math.round((toNew / stats.amount) * 100)) : 0;
  const endBalance = stats.prevDue + stats.amount - stats.collected;
  const toCollect = oldDue + stats.amount;
  const collectPct = toCollect ? Math.min(100, Math.round((stats.collected / toCollect) * 100)) : 0;
  const pacePct = prevSales ? Math.round((stats.amount / prevSales) * 100) : stats.amount ? 100 : 0;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Karachi" }).format(new Date()));
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const tiles: { tab: Tab; label: string; value: string; sub: string; icon: React.ReactNode; accent: string; valueCls?: string }[] = [
    { tab: "daily", label: `Sales · ${short}`, value: rs(stats.amount), sub: `${cansText(stats.std, stats.disp)} · ${pacePct}% of ${prevName}${isCurrent ? " pace" : ""}`, icon: <IconTrend />, accent: "bg-sky-100 text-brand" },
    { tab: "daily", label: `Collected · ${short}`, value: rs(stats.collected), sub: toCollect ? `${collectPct}% of ${rs(toCollect)} to collect` : "—", icon: <IconWallet />, accent: "bg-lime-100 text-leaf-ink", valueCls: "text-leaf-ink" },
    { tab: "empty", label: "Empty bottles with customers", value: n0(emptyTotal), sub: `${homes(active.filter((c) => c.emptyCans > 0).length)} · ${rs(depositTotal)} deposit`, icon: <IconCan />, accent: "bg-aqua-soft text-ocean", valueCls: "text-ocean" },
    { tab: "bottles", label: `Bottles delivered · ${short}`, value: n0(monthCans), sub: `${customers.filter((c) => c.monthStd + c.monthDisp > 0).length} customers`, icon: <IconDrop />, accent: "bg-sky-100 text-brand" },
    { tab: "owes", label: "Total unpaid", value: rs(totalDue), sub: `${owes.length} customers`, icon: <IconAlert />, accent: "bg-red-100 text-red-700", valueCls: "text-red-700" },
    { tab: "areas", label: "Active customers", value: n0(active.length), sub: `${new Set(active.map((c) => c.society)).size} areas`, icon: <IconHome />, accent: "bg-lime-100 text-leaf-ink" },
    { tab: "bottles", label: `Average rate · ${short}`, value: monthCans ? rs(stats.amount / monthCans) : "–", sub: monthCans ? `per bottle (${rs(stats.amount)} ÷ ${n0(monthCans)} bottles)` : "no bottles yet", icon: <IconTrend />, accent: "bg-aqua-soft text-ocean", valueCls: "text-ocean" },
  ];
  const TABS: { id: Tab; label: string }[] = [
    { id: "daily", label: "Daily" }, { id: "areas", label: "Areas" }, { id: "bottles", label: "Bottles this month" },
    { id: "empty", label: "Empty bottles" }, { id: "owes", label: "Who owes" }, { id: "monthly", label: "Monthly report" },
  ];
  const top = [...customers].sort((a, b) => b.monthStd + b.monthDisp - (a.monthStd + a.monthDisp)).filter((c) => c.monthStd + c.monthDisp > 0).slice(0, 5);

  return (
    <div className="space-y-5">
      {/* Hero with speedometers */}
      <section className="brand-gradient relative overflow-hidden rounded-3xl p-5 text-white shadow-xl shadow-sky-900/20 lg:p-7">
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-aqua/30 blur-2xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-1/3 size-64 rounded-full bg-leaf/25 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-sky-100">{greet},</p>
            <h1 className="text-2xl font-extrabold lg:text-3xl">{userName}</h1>
            <p className="text-sm text-sky-100">Dashboard · {monthName}</p>
          </div>
          <label className="sr-only" htmlFor="dash-month">Month</label>
          <select id="dash-month" value={month} onChange={(e) => router.push(`/dashboard?m=${e.target.value}`)}
            className="h-11 rounded-xl border border-white/30 bg-white/15 px-3 text-sm font-semibold text-white backdrop-blur [&>option]:text-slate-900">
            {months.map((x) => <option key={x.m} value={x.m}>{x.label}</option>)}
          </select>
        </div>
        <div className="relative mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-white/10 p-2 lg:gap-6 lg:p-4">
          <Speedometer dark value={oldPct} max={100} display={`${oldPct}%`} label={`${prevShort.slice(0, 3)} balance paid`}
            sub={`${rs(toOld)} of ${rs(oldDue)}`} />
          <Speedometer dark value={newPct} max={100} display={`${newPct}%`} label={`${short.slice(0, 3)} bills paid`}
            sub={`${rs(toNew)} of ${rs(stats.amount)}`} />
          <Speedometer dark value={today.homes} max={Math.max(1, active.length)} display={`${today.homes}/${active.length}`} label="Today's route"
            sub={`${n0(today.bottles)} ${today.bottles === 1 ? "bottle" : "bottles"} today`} zones={[0.4, 0.75]} />
        </div>
        {/* Balance flow for the month */}
        <div className="relative mt-3 grid grid-cols-2 gap-2 rounded-2xl bg-white/10 p-3 text-sm lg:grid-cols-4">
          <div><p className="text-xs text-sky-100">Balance till {prevLabel}</p><p className="text-lg font-extrabold">{bal(stats.prevDue)}</p></div>
          <div><p className="text-xs text-sky-100">+ {short} sales</p><p className="text-lg font-extrabold">{rs(stats.amount)}</p></div>
          <div><p className="text-xs text-sky-100">− Collected in {short}</p><p className="text-lg font-extrabold text-lime-200">{rs(stats.collected)}</p></div>
          <div className="rounded-xl bg-white/15 p-2 -m-1">
            <p className="text-xs text-sky-100">= {isCurrent ? `Balance now (${short})` : `${short} closing balance`}</p>
            <p className="text-xl font-extrabold">{bal(endBalance)}</p>
          </div>
        </div>
      </section>

      <div className="grid gap-2 sm:grid-cols-2">
        <Link href="/summary"
          className="card lift flex items-center gap-3 p-4 font-semibold text-ocean">
          <span className="flex size-10 items-center justify-center rounded-xl bg-aqua/15 text-xl" aria-hidden="true">📄</span>
          <span className="flex-1"><span className="block">Today&apos;s summary</span>
            <span className="block text-xs font-normal text-slate-600">Bottles delivered, pending customers, cash, online · view or download PDF</span></span>
          <span aria-hidden="true">›</span>
        </Link>
        <div className="card flex items-center gap-3 p-4">
          <span className="flex size-10 items-center justify-center rounded-xl bg-leaf/20 text-xl" aria-hidden="true">📊</span>
          <span className="min-w-0 flex-1"><span className="block font-semibold text-ocean">Monthly report · {monthName}</span>
            <span className="block text-xs text-slate-600">Balance, sales, collection, day by day, areas, every customer, staff</span></span>
          <a href={`/api/reports/month?m=${month}`} target="_blank" className="btn-outline h-10 px-3 text-sm">View</a>
          <a href={`/api/reports/month?m=${month}&download=1`} download className="btn-primary h-10 px-3 text-sm">⬇</a>
        </div>
        {profit && (
          <Link href={`/expenses?m=${month}`} className="card lift overflow-hidden sm:col-span-2">
            <div className={`flex items-center gap-3 p-4 text-white ${profit.profit >= 0 ? "bg-gradient-to-r from-emerald-700 to-emerald-500" : "bg-gradient-to-r from-red-700 to-red-500"}`}>
              <span className="flex size-10 items-center justify-center rounded-xl bg-white/20 text-xl" aria-hidden="true">💰</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold opacity-90">{monthName} {profit.profit >= 0 ? "profit" : "loss"}{isCurrent ? " so far" : ""}</span>
                <span className="block text-2xl font-extrabold">{rs(Math.abs(profit.profit))}</span>
              </span>
              <span className="text-sm font-semibold">Expenses ›</span>
            </div>
            <div className="grid grid-cols-3 divide-x divide-slate-100 text-sm">
              <div className="p-3"><p className="text-xs text-slate-500">Sales</p><p className="font-bold">{rs(profit.sales)}</p></div>
              <div className="p-3"><p className="text-xs text-slate-500">Spent</p><p className="font-bold text-red-700">{rs(profit.spent)}</p></div>
              <div className="p-3"><p className="text-xs text-slate-500">Cash left</p><p className={`font-bold ${profit.cashLeft >= 0 ? "text-emerald-700" : "text-red-700"}`}>{rs(profit.cashLeft)}</p></div>
            </div>
          </Link>
        )}
        <form action="/summary" className="card flex items-center gap-2 p-3 sm:col-span-2">
          <label htmlFor="sum-date" className="text-sm font-semibold text-slate-700">Summary of another day</label>
          <input id="sum-date" type="date" name="date" className="input h-10 min-w-0 flex-1" required />
          <button className="btn-outline h-10 px-3">Open</button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-7">
        {tiles.map((t) => (
          <button key={t.label} type="button" onClick={() => setTab(t.tab)}
            className={`card lift p-3 text-left lg:p-4 ${tab === t.tab ? "border-aqua ring-2 ring-aqua/60" : ""}`}>
            <span className={`mb-2 flex size-9 items-center justify-center rounded-xl ${t.accent}`}>{t.icon}</span>
            <p className="text-xs font-medium text-slate-600">{t.label}</p>
            <p className={`text-xl font-extrabold tracking-tight ${t.valueCls ?? "text-slate-900"}`}>{t.value}</p>
            <p className="truncate text-xs text-slate-500">{t.sub}</p>
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-3">
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={`flex h-10 shrink-0 items-center rounded-full border px-4 text-sm font-semibold transition ${tab === t.id ? "border-transparent bg-ocean text-white shadow" : "border-slate-300 bg-white text-slate-700 hover:border-aqua"}`}>
                {t.label}
              </button>
            ))}
          </div>
          {tab === "daily" && <DailyChart days={days} isCurrent={isCurrent} />}
          {tab === "areas" && <Areas customers={customers} />}
          {tab === "bottles" && <CansList customers={customers} monthName={monthName} />}
          {tab === "empty" && <EmptyCans customers={active} total={emptyTotal} />}
          {tab === "owes" && <Owes customers={owes} total={totalDue} month={short} prevLabel={prevLabel} />}
          {tab === "monthly" && (
            <Monthly month={month} monthName={monthName} short={short} prevLabel={prevLabel} isCurrent={isCurrent}
              stats={stats} endBalance={endBalance} days={days} customers={customers} />
          )}
        </div>

        {/* Laptop side column */}
        <aside className="hidden space-y-4 lg:block">
          <button type="button" onClick={() => setTab("empty")}
            className="lift w-full rounded-3xl bg-gradient-to-br from-leaf to-lime-500 p-5 text-left text-ocean shadow-lg shadow-lime-900/10">
            <p className="text-sm font-semibold">Empty bottles with customers</p>
            <p className="text-5xl font-extrabold tracking-tight">{n0(emptyTotal)}</p>
            <p className="text-sm">at {homes(active.filter((c) => c.emptyCans > 0).length)} · {rs(depositTotal)} deposits held</p>
          </button>
          <section className="card p-4">
            <h2 className="mb-3 font-semibold">Top customers · {short}</h2>
            {top.length === 0 ? <p className="text-sm text-slate-600">No deliveries yet.</p> : (
              <ol className="space-y-2">
                {top.map((c, i) => (
                  <li key={c.id}>
                    <Link href={`/customers/${c.id}`} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-slate-50">
                      <span className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${i === 0 ? "bg-leaf text-ocean" : "bg-aqua-soft text-ocean"}`}>{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-sm"><b>{c.name}</b> <span className="text-slate-500">· {c.society}</span></span>
                      <span className="text-sm font-bold text-ocean">{c.monthStd + c.monthDisp}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

const ic = "size-5";
const sv = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, viewBox: "0 0 24 24", "aria-hidden": true };
function IconTrend() { return <svg {...sv} className={ic}><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></svg>; }
function IconWallet() { return <svg {...sv} className={ic}><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M16 12.5h2" /><path d="M3 10h18" /></svg>; }
function IconCan() { return <svg {...sv} className={ic}><path d="M9 3h6v2.5l2 2V20a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V7.5l2-2z" /><path d="M7 11h10M7 16h10" /></svg>; }
function IconDrop() { return <svg {...sv} className={ic}><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" /></svg>; }
function IconAlert() { return <svg {...sv} className={ic}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>; }
function IconHome() { return <svg {...sv} className={ic}><path d="M4 11l8-7 8 7" /><path d="M6 9.5V20h12V9.5" /></svg>; }

function DailyChart({ days, isCurrent }: { days: DashDay[]; isCurrent: boolean }) {
  // Bottles and Rs side by side for every day, each scaled to its own highest day
  const bottles = (d: DashDay) => d.std + d.disp;
  const maxB = Math.max(1, ...days.map(bottles));
  const maxR = Math.max(1, ...days.map((d) => d.amount));
  const maxC = Math.max(1, ...days.map((d) => d.received));
  const last = [...days].reverse().find((d) => d.homes > 0) ?? days[days.length - 1];
  const [sel, setSel] = useState<string | undefined>(last?.date);
  const picked = days.find((d) => d.date === sel);
  const worked = days.filter((d) => d.homes > 0);
  const best = worked.reduce<DashDay | undefined>((b, d) => (!b || d.amount > b.amount ? d : b), undefined);
  const avgB = worked.length ? worked.reduce((n, d) => n + bottles(d), 0) / worked.length : 0;
  const avgR = worked.length ? worked.reduce((n, d) => n + d.amount, 0) / worked.length : 0;
  const recDays = days.filter((d) => d.received > 0);
  const avgC = recDays.length ? recDays.reduce((n, d) => n + d.received, 0) / recDays.length : 0;
  const h = (v: number, max: number) => `${Math.max(v ? 4 : 1.5, (v / max) * 100)}%`;

  return (
    <section className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Day by day</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-700">
          <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-brand" />Bottles <span className="font-normal text-slate-500">(top {n0(maxB)})</span></span>
          <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-leaf" />Sales <span className="font-normal text-slate-500">(top {rs(maxR)})</span></span>
          <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-amber-400" />Money received <span className="font-normal text-slate-500">(top {rs(maxC)})</span></span>
        </div>
      </div>
      {days.length === 0 ? <p className="text-sm text-slate-600">No days yet.</p> : (
        <>
          <div className="flex h-44 items-end gap-[3px] border-b border-slate-200 lg:h-56 lg:gap-1.5" aria-label="Daily bottles and sales">
            {days.map((d) => {
              const on = d.date === sel;
              return (
                <button key={d.date} type="button" onClick={() => setSel(d.date)}
                  aria-label={`${dayLabel(d.date)}: ${n0(bottles(d))} bottles, sales ${rs(d.amount)}, received ${rs(d.received)}`}
                  className={`group flex h-full min-w-0 flex-1 items-end gap-px rounded-t ${on ? "bg-sky-100/70" : ""}`}>
                  <span className={`block w-1/3 rounded-t-sm transition ${bottles(d) ? (on ? "bg-ocean" : "bg-brand group-hover:bg-ocean") : "bg-slate-200"}`}
                    style={{ height: h(bottles(d), maxB) }} />
                  <span className={`block w-1/3 rounded-t-sm transition ${d.amount ? (on ? "bg-leaf-ink" : "bg-leaf group-hover:bg-leaf-ink") : "bg-slate-200"}`}
                    style={{ height: h(d.amount, maxR) }} />
                  <span className={`block w-1/3 rounded-t-sm transition ${d.received ? (on ? "bg-amber-600" : "bg-amber-400 group-hover:bg-amber-500") : "bg-slate-200"}`}
                    style={{ height: h(d.received, maxC) }} />
                </button>
              );
            })}
          </div>
          <div className="flex justify-between text-xs text-slate-600">
            <span>{dayLabel(days[0].date)}</span>
            <span>{dayLabel(days[days.length - 1].date)}{isCurrent ? " (today)" : ""}</span>
          </div>
          {picked && (
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-aqua-soft bg-sky-50 p-3 text-sm">
              <p className="col-span-3 font-semibold text-brand-ink">{dayLabel(picked.date)}</p>
              <div><p className="text-xs text-slate-600">Bottles</p><p className="font-bold text-brand">{n0(bottles(picked))}</p></div>
              <div><p className="text-xs text-slate-600">Sales</p><p className="font-bold text-leaf-ink">{rs(picked.amount)}</p></div>
              <div><p className="text-xs text-slate-600">Money received</p><p className="font-bold text-amber-700">{picked.received ? rs(picked.received) : "–"}</p></div>
              <p className="col-span-3 text-xs text-slate-500">
                {picked.homes ? `${picked.homes} homes delivered` : "No deliveries"}
                {picked.received ? ` · cash ${rs(picked.cash)} · online / bank ${rs(picked.received - picked.cash)}` : ""}
              </p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-600">Daily average</p><p className="font-bold">{n0(Math.round(avgB))} bottles · {rs(avgR)} · received {rs(avgC)}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-600">Best day</p><p className="font-bold">{best ? `${dayLabel(best.date)} · ${n0(bottles(best))} bottles · ${rs(best.amount)}` : "—"}</p></div>
          </div>
        </>
      )}
    </section>
  );
}

function groupBySociety(list: DashCustomer[]) {
  const g = new Map<string, DashCustomer[]>();
  for (const c of list) g.set(c.society, [...(g.get(c.society) ?? []), c]);
  return g;
}

function Areas({ customers }: { customers: DashCustomer[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = [...groupBySociety(customers).entries()].map(([society, cs]) => ({
    society, cs,
    amount: cs.reduce((n, c) => n + c.monthAmount, 0),
    std: cs.reduce((n, c) => n + c.monthStd, 0),
    disp: cs.reduce((n, c) => n + c.monthDisp, 0),
    empty: cs.filter((c) => c.active).reduce((n, c) => n + c.emptyCans, 0),
    due: cs.reduce((n, c) => n + Math.max(0, c.balance), 0),
  })).sort((a, b) => b.amount - a.amount);
  const max = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <section className="card divide-y divide-slate-100">
      {rows.map((r) => (
        <div key={r.society}>
          <button type="button" onClick={() => setOpen(open === r.society ? null : r.society)} aria-expanded={open === r.society}
            className="w-full space-y-1 p-4 text-left hover:bg-slate-50">
            <div className="flex justify-between text-sm"><span className="font-semibold">{r.society} <span className="font-normal text-slate-600">· {homes(r.cs.filter((c) => c.active).length)}</span></span><span className="font-semibold">{rs(r.amount)}</span></div>
            <div className="h-2.5 rounded-full bg-slate-200"><div className="h-2.5 rounded-full bg-gradient-to-r from-brand to-aqua" style={{ width: `${(r.amount / max) * 100}%` }} /></div>
            <p className="text-xs text-slate-600">{cansText(r.std, r.disp)} · {n0(r.empty)} empty bottles out{r.due ? ` · ${rs(r.due)} unpaid` : ""} · {open === r.society ? "▲" : "▼"}</p>
          </button>
          {open === r.society && <CustomerRows list={[...r.cs].sort((a, b) => b.monthStd + b.monthDisp - (a.monthStd + a.monthDisp))} />}
        </div>
      ))}
      {rows.length === 0 && <p className="p-4 text-sm text-slate-600">No customers yet.</p>}
    </section>
  );
}

function CustomerRows({ list }: { list: DashCustomer[] }) {
  return (
    <ul className="divide-y divide-slate-100 bg-slate-50 text-sm">
      {list.map((c) => (
        <li key={c.id}>
          <Link href={`/customers/${c.id}`} className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-white">
            <span className="min-w-0 truncate"><span className="font-medium">{c.name}</span>{c.address ? <span className="text-slate-600"> · {c.address}</span> : null}</span>
            <span className="shrink-0 text-right text-xs text-slate-600"><b className="text-slate-900">{c.monthStd + c.monthDisp}</b> this month · {c.emptyCans} empty</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function SearchBox({ q, setQ, id }: { q: string; setQ: (v: string) => void; id: string }) {
  return (
    <>
      <label htmlFor={id} className="sr-only">Search</label>
      <input id={id} value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder="Search name, area, house…" />
    </>
  );
}
const match = (c: DashCustomer, q: string) => `${c.name} ${c.society} ${c.address}`.toLowerCase().includes(q.trim().toLowerCase());

function CansList({ customers, monthName }: { customers: DashCustomer[]; monthName: string }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => customers
    .filter((c) => c.active || c.monthStd + c.monthDisp > 0)
    .filter((c) => match(c, q))
    .sort((a, b) => b.monthStd + b.monthDisp - (a.monthStd + a.monthDisp) || a.name.localeCompare(b.name)), [customers, q]);
  const max = Math.max(1, ...customers.map((c) => c.monthStd + c.monthDisp));
  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-semibold">Bottles per customer · {monthName}</h2>
      <SearchBox q={q} setQ={setQ} id="bottles-q" />
      <ul className="space-y-2">
        {list.map((c) => {
          const t = c.monthStd + c.monthDisp;
          return (
            <li key={c.id}>
              <Link href={`/customers/${c.id}`} className="block rounded-xl p-2 hover:bg-slate-50">
                <div className="flex justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate"><span className="font-medium">{c.name}</span> <span className="text-slate-600">· {c.society}</span></span>
                  <span className="shrink-0 font-semibold">{t} bottles</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-slate-200"><div className="h-2 rounded-full bg-gradient-to-r from-brand to-aqua" style={{ width: `${(t / max) * 100}%` }} /></div>
                <p className="mt-0.5 text-xs text-slate-600">{t ? `${cansText(c.monthStd, c.monthDisp)} · ${rs(c.monthAmount)}` : "No bottles yet this month"}</p>
              </Link>
            </li>
          );
        })}
        {list.length === 0 && <p className="text-sm text-slate-600">No match.</p>}
      </ul>
    </section>
  );
}

function EmptyCans({ customers, total }: { customers: DashCustomer[]; total: number }) {
  const [q, setQ] = useState("");
  const holders = customers.filter((c) => c.emptyCans > 0);
  const bySoc = [...groupBySociety(holders).entries()]
    .map(([s, cs]) => ({ s, n: cs.reduce((x, c) => x + c.emptyCans, 0), homes: cs.length }))
    .sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...bySoc.map((r) => r.n));
  const list = holders.filter((c) => match(c, q)).sort((a, b) => b.emptyCans - a.emptyCans);
  return (
    <section className="card space-y-4 p-4">
      <div className="brand-gradient rounded-2xl p-4 text-white">
        <p className="text-sm text-brand-light">Empty bottles with customers</p>
        <p className="text-4xl font-bold">{n0(total)}</p>
        <p className="text-sm text-brand-light">at {homes(holders.length)} · from each customer&apos;s &quot;Empty bottles given&quot;</p>
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">By area</h3>
        {bySoc.map((r) => (
          <div key={r.s} className="space-y-1">
            <div className="flex justify-between text-sm"><span>{r.s} <span className="text-slate-600">· {homes(r.homes)}</span></span><b>{n0(r.n)}</b></div>
            <div className="h-2.5 rounded-full bg-slate-200"><div className="h-2.5 rounded-full bg-gradient-to-r from-brand to-aqua" style={{ width: `${(r.n / max) * 100}%` }} /></div>
          </div>
        ))}
        {bySoc.length === 0 && <p className="text-sm text-slate-600">No empty bottles entered yet. Add them in each customer&apos;s Edit page.</p>}
      </div>
      {holders.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">By customer</h3>
          <SearchBox q={q} setQ={setQ} id="empty-q" />
          <ul className="divide-y divide-slate-100 text-sm">
            {list.map((c) => (
              <li key={c.id}>
                <Link href={`/customers/${c.id}`} className="flex justify-between gap-2 py-2 hover:bg-slate-50">
                  <span className="min-w-0 truncate"><span className="font-medium">{c.name}</span> <span className="text-slate-600">· {c.society}</span></span>
                  <b className="shrink-0">{c.emptyCans} bottles</b>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Owes({ customers, total, month, prevLabel }: { customers: DashCustomer[]; total: number; month: string; prevLabel: string }) {
  const [q, setQ] = useState("");
  const list = customers.filter((c) => match(c, q)).sort((a, b) => b.balance - a.balance);
  const sum = (k: (c: DashCustomer) => number) => list.reduce((n, c) => n + k(c), 0);
  const money = (x: number) => (x < 0 ? `adv ${rs(-x)}` : x ? rs(x) : "–");
  return (
    <section className="card space-y-3 p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">Who owes money · {customers.length}</h2>
        <span className="font-bold text-red-700">{rs(total)}</span>
      </div>
      {customers.length === 0 ? <p className="text-sm text-slate-600">Nobody — all clear.</p> : (
        <>
          <SearchBox q={q} setQ={setQ} id="owes-q" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] whitespace-nowrap text-sm">
              <thead className="text-left text-xs text-slate-600">
                <tr className="border-b border-slate-200">
                  <th className="py-2 pr-2">Customer</th>
                  <th className="px-2 py-2 text-right">Previous<span className="block font-normal">till {prevLabel}</span></th>
                  <th className="px-2 py-2 text-right">This month<span className="block font-normal">{month} bottles</span></th>
                  <th className="px-2 py-2 text-right">Paid<span className="block font-normal">in {month}</span></th>
                  <th className="py-2 pl-2 text-right">Total<span className="block font-normal">owes now</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="max-w-[210px] py-2 pr-2">
                      <Link href={`/customers/${c.id}`} className="block truncate font-medium hover:underline">{c.name}</Link>
                      <span className="block truncate text-xs text-slate-500">{c.society}</span>
                    </td>
                    <td className="px-2 py-2 text-right">{money(c.prevBalance)}</td>
                    <td className="px-2 py-2 text-right">{money(c.monthAmount)}{c.monthStd + c.monthDisp ? <span className="block text-xs text-slate-500">{c.monthStd + c.monthDisp} bottles</span> : null}</td>
                    <td className="px-2 py-2 text-right text-green-700">{c.monthPaid ? rs(c.monthPaid) : "–"}</td>
                    <td className="py-2 pl-2 text-right font-bold text-red-700">{rs(c.balance)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 font-bold">
                <tr>
                  <td className="py-2 pr-2">Total · {list.length}</td>
                  <td className="px-2 py-2 text-right">{rs(sum((c) => c.prevBalance))}</td>
                  <td className="px-2 py-2 text-right">{rs(sum((c) => c.monthAmount))}</td>
                  <td className="px-2 py-2 text-right text-green-700">{rs(sum((c) => c.monthPaid))}</td>
                  <td className="py-2 pl-2 text-right text-red-700">{rs(sum((c) => c.balance))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="text-xs text-slate-500">Total = previous + this month − paid (+ anything after the month for past months).</p>
        </>
      )}
    </section>
  );
}

function Monthly({ month, monthName, short, prevLabel, isCurrent, stats, endBalance, days, customers }: {
  month: string; monthName: string; short: string; prevLabel: string; isCurrent: boolean;
  stats: { amount: number; collected: number; std: number; disp: number; prevDue: number };
  endBalance: number; days: DashDay[]; customers: DashCustomer[];
}) {
  const bottles = stats.std + stats.disp;
  const worked = days.filter((d) => d.homes > 0 || d.received > 0);
  const received = days.reduce((n, d) => n + d.received, 0);
  const cash = days.reduce((n, d) => n + d.cash, 0);
  const areas = [...groupBySociety(customers).entries()].map(([a, cs]) => ({
    a, homes: cs.filter((c) => c.active).length,
    bottles: cs.reduce((n, c) => n + c.monthStd + c.monthDisp, 0),
    sales: cs.reduce((n, c) => n + c.monthAmount, 0),
    paid: cs.reduce((n, c) => n + c.monthPaid, 0),
    prev: cs.reduce((n, c) => n + c.prevBalance, 0),
    bal: cs.reduce((n, c) => n + c.balance, 0),
  })).filter((r) => r.bottles || r.paid || r.bal).sort((x, y) => y.sales - x.sales);
  const pdf = `/api/reports/month?m=${month}`;
  const money = (x: number) => (x < 0 ? `adv ${rs(-x)}` : x ? rs(x) : "–");
  const tiles: [string, string, string?][] = [
    [`Balance till ${prevLabel}`, money(stats.prevDue)],
    [`${short} sales`, rs(stats.amount), `${n0(bottles)} bottles`],
    ["Average rate", bottles ? rs(stats.amount / bottles) : "–", "per bottle"],
    [`Received in ${short}`, rs(stats.collected), `cash ${rs(cash)} · online/bank ${rs(received - cash)}`],
    [isCurrent ? "Balance now" : `Closing balance`, money(endBalance), "previous + sales − received"],
    ["Working days", String(worked.length), `${customers.filter((c) => c.monthStd + c.monthDisp > 0).length} customers got bottles`],
  ];
  return (
    <section className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="font-semibold">Monthly report · {monthName}</h2>
          <p className="text-xs text-slate-600">Full report with every customer, day by day, areas and staff is in the PDF.</p>
        </div>
        <div className="flex gap-2">
          <a href={pdf} target="_blank" className="btn-outline h-10 px-3 text-sm">👁 View PDF</a>
          <a href={`${pdf}&download=1`} download className="btn-primary h-10 px-3 text-sm">⬇ Download PDF</a>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {tiles.map(([l, v, sub]) => (
          <div key={l} className="card p-3">
            <p className="text-xs font-medium text-slate-600">{l}</p>
            <p className="text-xl font-extrabold text-ocean">{v}</p>
            {sub && <p className="truncate text-xs text-slate-500">{sub}</p>}
          </div>
        ))}
      </div>

      <section className="card p-4">
        <h3 className="mb-2 font-semibold">Day by day</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] whitespace-nowrap text-sm">
            <thead className="text-left text-xs text-slate-600">
              <tr className="border-b border-slate-200"><th className="py-2">Day</th><th className="px-2 text-center">Homes</th><th className="px-2 text-center">Bottles</th><th className="px-2 text-right">Sales</th><th className="pl-2 text-right">Received</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {worked.map((d) => (
                <tr key={d.date}><td className="py-1.5">{dayLabel(d.date)}</td><td className="px-2 text-center">{d.homes || "–"}</td>
                  <td className="px-2 text-center">{n0(d.std + d.disp) || "–"}</td><td className="px-2 text-right">{d.amount ? rs(d.amount) : "–"}</td>
                  <td className="pl-2 text-right text-green-700">{d.received ? rs(d.received) : "–"}</td></tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 font-bold">
              <tr><td className="py-2">Total</td><td className="px-2 text-center">{days.reduce((n, d) => n + d.homes, 0)}</td><td className="px-2 text-center">{n0(bottles)}</td>
                <td className="px-2 text-right">{rs(stats.amount)}</td><td className="pl-2 text-right text-green-700">{rs(received)}</td></tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section className="card p-4">
        <h3 className="mb-2 font-semibold">By area</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] whitespace-nowrap text-sm">
            <thead className="text-left text-xs text-slate-600">
              <tr className="border-b border-slate-200"><th className="py-2">Area</th><th className="px-2 text-center">Bottles</th><th className="px-2 text-right">Previous</th><th className="px-2 text-right">Sales</th><th className="px-2 text-right">Received</th><th className="pl-2 text-right">Balance</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {areas.map((r) => (
                <tr key={r.a}><td className="max-w-[160px] truncate py-1.5">{r.a} <span className="text-xs text-slate-500">· {r.homes}</span></td>
                  <td className="px-2 text-center">{r.bottles || "–"}</td><td className="px-2 text-right">{money(r.prev)}</td>
                  <td className="px-2 text-right">{r.sales ? rs(r.sales) : "–"}</td><td className="px-2 text-right text-green-700">{r.paid ? rs(r.paid) : "–"}</td>
                  <td className="pl-2 text-right font-semibold text-red-700">{money(r.bal)}</td></tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 font-bold">
              <tr><td className="py-2">Total</td><td className="px-2 text-center">{n0(areas.reduce((n, r) => n + r.bottles, 0))}</td>
                <td className="px-2 text-right">{money(areas.reduce((n, r) => n + r.prev, 0))}</td><td className="px-2 text-right">{rs(areas.reduce((n, r) => n + r.sales, 0))}</td>
                <td className="px-2 text-right text-green-700">{rs(areas.reduce((n, r) => n + r.paid, 0))}</td><td className="pl-2 text-right text-red-700">{money(areas.reduce((n, r) => n + r.bal, 0))}</td></tr>
            </tfoot>
          </table>
        </div>
      </section>
    </section>
  );
}
