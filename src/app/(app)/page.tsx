import Link from "next/link";
import { and, asc, eq, isNotNull, lte, or } from "drizzle-orm";
import { db, schema } from "@/db";
import RouteList from "@/components/RouteList";
import { balances, deliveryTotals, getSettings, pricesFor, societies } from "@/lib/data";
import { addDays, isValidDate, monthOf, monthStart, pkToday, shortDate } from "@/lib/dates";

import { rs } from "@/lib/format";
import { WEEKDAYS_LONG, areasOn, plannedOn, weekdayOf } from "@/lib/areadays";
import { pendingAttendance } from "@/lib/staff";

const DUE = "__due";
import { isOffice, isOwner, pageUser } from "@/lib/session";

export default async function RoutePage({ searchParams }: { searchParams: Promise<{ s?: string; date?: string; missing?: string }> }) {
  const sp = await searchParams;
  const me = await pageUser();
  const owner = isOffice(me);
  const today = pkToday();
  // Riders always work on today; only the owner can open a past day.
  const date = owner && sp.date && isValidDate(sp.date) && sp.date <= today ? sp.date : today;
  const [allSocieties, todayAreas, waitingAtt, unsent] = await Promise.all([
    societies(), areasOn(date), isOwner(me) ? pendingAttendance() : Promise.resolve(0),
    isOwner(me) ? db.select({ id: schema.deliveries.id }).from(schema.deliveries)
      .where(and(eq(schema.deliveries.date, date), eq(schema.deliveries.msg, "pending"))).then((r) => r.length) : Promise.resolve(0),
  ]);
  // Today's delivery = areas planned for this weekday + customers whose own next date has come
  const todayWhere = and(eq(schema.customers.active, true), or(
    and(isNotNull(schema.customers.nextDelivery), lte(schema.customers.nextDelivery, date)),
    plannedOn(date, todayAreas),
  ));
  const dueAll = await db.select({ id: schema.customers.id, name: schema.customers.name, society: schema.customers.society })
    .from(schema.customers).where(todayWhere).orderBy(asc(schema.customers.society), asc(schema.customers.name));
  const dueView = sp.s === DUE || (!sp.s && dueAll.length > 0);
  const society = dueView ? DUE : sp.s && allSocieties.includes(sp.s) ? sp.s : allSocieties[0];
  const planned = new Set(todayAreas);

  const s = await getSettings();
  const [list, dayDeliveries, myPays, allActive, bal, monthTotals] = await Promise.all([
    db.select().from(schema.customers)
      .where(dueView
        ? todayWhere
        : and(eq(schema.customers.active, true), eq(schema.customers.society, society ?? "")))
      .orderBy(asc(schema.customers.society), asc(schema.customers.address), asc(schema.customers.name)),
    db.select().from(schema.deliveries).where(eq(schema.deliveries.date, date)),
    db.select({ amount: schema.payments.amount }).from(schema.payments)
      .where(and(eq(schema.payments.date, today), eq(schema.payments.createdBy, me.username), eq(schema.payments.method, "cash"))),
    db.select({ id: schema.customers.id, society: schema.customers.society })
      .from(schema.customers).where(eq(schema.customers.active, true)),
    balances(),
    deliveryTotals(monthStart(monthOf(date)), date),
  ]);
  const myCash = myPays.reduce((n, p) => n + p.amount, 0);
  const byCustomer = new Map(dayDeliveries.map((d) => [d.customerId, d]));
  const bottles = dayDeliveries.reduce((n, d) => n + d.std + d.disp, 0);
  const amount = dayDeliveries.reduce((n, d) => n + d.amount, 0);
  const counts = new Map<string, number>();
  for (const c of allActive) counts.set(c.society, (counts.get(c.society) ?? 0) + 1);

  const rows = list.map((c) => {
    const d = byCustomer.get(c.id);
    const p = pricesFor(c, s);
    return {
      id: c.id, name: c.name, address: c.address, phone: c.phone,
      priceStd: p.std, priceDisp: p.disp, price15: p.b15, price05: p.b05,
      std: d?.std ?? 0, disp: d?.disp ?? 0, b15: d?.b15 ?? 0, b05: d?.b05 ?? 0, // nothing pre-filled: enter what was actually given
      delivered: !!d,
      startingCans: c.startingCans,
      balance: bal.get(c.id) ?? 0,
      monthCans: (monthTotals.get(c.id)?.std ?? 0) + (monthTotals.get(c.id)?.disp ?? 0),
      nextDelivery: c.nextDelivery, cycleDays: c.cycleDays,
      dueDays: !d && c.nextDelivery && c.nextDelivery <= date
        ? Math.round((Date.parse(date) - Date.parse(c.nextDelivery)) / 86_400_000) : null,
      society: dueView ? c.society : undefined,
    };
  });
  const missing = dueAll.filter((c) => !byCustomer.has(c.id));
  const dueLeft = missing.length;
  const onlyMissing = dueView && sp.missing === "1";
  const shown = onlyMissing ? rows.filter((r) => !r.delivered) : rows;
  const qs = (extra: Record<string, string>) =>
    "?" + new URLSearchParams({ ...(date !== today ? { date } : {}), ...extra }).toString();

  return (
    <div className="space-y-4">
      <section className="brand-gradient rounded-2xl p-4 text-white shadow-lg shadow-sky-900/15">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-brand-light">{date === today ? "Today" : "Back entry"} · {shortDate(date)}</p>
            <h1 className="text-2xl font-bold">Route</h1>
          </div>
          {isOwner(me) && (
            <Link href={`/messages${date !== today ? `?date=${date}` : ""}`}
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-bold text-ocean shadow">
              📨 Messages{unsent ? <span className="rounded-full bg-green-600 px-2 py-0.5 text-xs text-white">{unsent}</span> : null}
            </Link>
          )}
        </div>
        {owner && (
          <div className="mt-3 flex items-center gap-2">
            <Link href={`/?date=${addDays(date, -1)}`} aria-label="Previous day" className="flex h-11 items-center rounded-xl bg-white/20 px-3 text-lg font-bold">‹</Link>
            <form className="flex flex-1 items-center gap-2">
              <label htmlFor="date" className="sr-only">Date</label>
              <input id="date" type="date" name="date" defaultValue={date} max={today}
                className="h-11 min-w-0 flex-1 rounded-xl bg-white px-2 text-sm text-slate-900" />
              <button className="h-11 rounded-xl bg-brand-dark px-3 text-sm font-semibold">Open</button>
            </form>
            {date < today && <Link href={`/?date=${addDays(date, 1)}`} aria-label="Next day" className="flex h-11 items-center rounded-xl bg-white/20 px-3 text-lg font-bold">›</Link>}
            {date !== today && <Link href="/" className="flex h-11 items-center rounded-xl bg-white/20 px-3 text-sm font-semibold">Today</Link>}
          </div>
        )}
        {owner && (
          <a href={`/api/reports/route-sheet?date=${date}${!dueView && society ? `&area=${encodeURIComponent(society)}` : ""}`} target="_blank"
            className="mt-2 flex h-10 items-center justify-center gap-2 rounded-xl bg-white/15 text-sm font-semibold hover:bg-white/25">
            🖨 Print route sheet{!dueView && society ? ` · ${society}` : ` · ${date === today ? "today" : shortDate(date)}`}
          </a>
        )}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <Stat label="Homes" value={`${dayDeliveries.length}/${allActive.length}`} />
          <Stat label="Bottles" value={String(bottles)} />
          {owner ? <Stat label="Sales" value={rs(amount)} /> : <Stat label="My cash" value={rs(myCash)} />}
        </div>
      </section>

      {date !== today && (
        <p className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-900">
          📝 <b>Old entry for {WEEKDAYS_LONG[weekdayOf(date)]}, {shortDate(date)}.</b> That day&apos;s areas and customers are below: enter the bottles and tap Delivered. No WhatsApp is sent for old days.
        </p>
      )}

      {unsent > 0 && date === today && (
        <Link href={`/messages${date !== today ? `?date=${date}` : ""}`} className="flex items-center justify-between rounded-xl border border-green-300 bg-green-50 px-3 py-2 text-sm font-semibold text-green-900">
          <span>📨 {unsent} delivery {unsent === 1 ? "message" : "messages"} to send on WhatsApp</span><span aria-hidden="true">›</span>
        </Link>
      )}

      {waitingAtt > 0 && (
        <Link href="/staff" className="flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
          <span>⏳ {waitingAtt} staff attendance waiting for approval</span><span aria-hidden="true">›</span>
        </Link>
      )}

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {dueAll.length > 0 && (
          <Link href={qs({ s: DUE })}
            className={`flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold ${dueView ? "border-amber-500 bg-amber-500 text-white" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
            🚚 {date === today ? "Today's delivery" : "That day's delivery"} · {dueLeft} left
          </Link>
        )}
        {allSocieties.map((name) => (
          <Link key={name} href={qs({ s: name })}
            className={`flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${name === society ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-700"}`}>
            {planned.has(name) && <span aria-label="planned today">📅 </span>}{name} · {counts.get(name) ?? 0}
          </Link>
        ))}
      </div>

      {dueView && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <b>{WEEKDAYS_LONG[weekdayOf(date)]}:</b>{" "}
          {todayAreas.length ? todayAreas.join(", ") : "no area planned"}
          {" "}· plus anyone whose next delivery date has come. Area by area below.
        </p>
      )}

      {dueAll.length > 0 && (missing.length === 0 ? (
        <p role="status" className="rounded-xl border border-green-300 bg-green-50 px-3 py-2 text-sm font-semibold text-green-900">
          ✓ Entries are already done for all {dueAll.length} customers of {date === today ? "today" : `${WEEKDAYS_LONG[weekdayOf(date)]}, ${shortDate(date)}`}.
        </p>
      ) : (
        <div role="status" className="space-y-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          <p className="font-semibold">
            {missing.length === dueAll.length
              ? `No entries yet for ${date === today ? "today" : shortDate(date)}: all ${dueAll.length} customers are missing.`
              : `${dueAll.length - missing.length} of ${dueAll.length} done. ${missing.length} ${missing.length === 1 ? "customer has" : "customers have"} no entry for ${date === today ? "today" : shortDate(date)}:`}
          </p>
          {missing.length < dueAll.length && (
            <ul className="flex flex-wrap gap-1.5">
              {missing.slice(0, 30).map((c) => (
                <li key={c.id} className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold shadow-sm">{c.name} <span className="font-normal text-slate-500">· {c.society}</span></li>
              ))}
              {missing.length > 30 && <li className="px-1 py-1 text-xs">and {missing.length - 30} more</li>}
            </ul>
          )}
          {dueView && (
            <Link href={qs(onlyMissing ? { s: DUE } : { s: DUE, missing: "1" })} className="inline-flex h-9 items-center rounded-lg bg-white px-3 text-xs font-bold text-red-800 shadow-sm">
              {onlyMissing ? "Show all customers" : `Show only the ${missing.length} missing`}
            </Link>
          )}
        </div>
      ))}

      {shown.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="text-slate-600">{onlyMissing ? "Nobody missing." : dueView ? "Nothing planned for today." : "No customers here yet."}</p>
          {owner && <Link href="/customers/new" className="btn-primary mt-3">Add customer</Link>}
        </div>
      ) : (
        <RouteList key={`${date}-${society}-${onlyMissing}`} rows={shown} date={date} business={s.businessName} notifyPhone={s.cashNotifyPhone} whatsapp={false} />
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/15 px-3 py-2">
      <p className="text-xs text-brand-light">{label}</p>
      <p className="text-lg font-bold">{value}</p>
    </div>
  );
}
