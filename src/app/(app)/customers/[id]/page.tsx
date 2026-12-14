import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { addPaymentForm, deletePayment } from "@/app/actions";
import { BackIcon, ChatIcon } from "@/components/icons";
import { customerBalance, getSettings, pricesFor } from "@/lib/data";
import { dayOf, isValidMonth, monthLabel, monthOf, monthStart, nextMonthStart, periodLabel, pkToday, prevMonth, shortDate } from "@/lib/dates";
import PastBottles from "@/components/PastBottles";
import { cansText, displayPhone, rs } from "@/lib/format";
import { summaryParams, summaryText } from "@/lib/notify";
import { weekdayDate } from "@/lib/messages";
import { isOffice, isOwner, pageUser } from "@/lib/session";

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pm?: string; new?: string }> }) {
  const me = await pageUser();
  const owner = isOwner(me);
  const office = isOffice(me);
  const id = Number((await params).id);
  const [c] = await db.select().from(schema.customers).where(eq(schema.customers.id, id));
  if (!c) notFound();

  const today = pkToday();
  const m = monthOf(today);
  const s = await getSettings();
  const [balance, monthDeliveries, recentPayments, billRows] = await Promise.all([
    customerBalance(id),
    db.select().from(schema.deliveries)
      .where(and(eq(schema.deliveries.customerId, id), gte(schema.deliveries.date, monthStart(m)), lt(schema.deliveries.date, nextMonthStart(m))))
      .orderBy(desc(schema.deliveries.date)),
    db.select().from(schema.payments).where(eq(schema.payments.customerId, id)).orderBy(desc(schema.payments.date), desc(schema.payments.id)).limit(10),
    db.select().from(schema.bills).where(eq(schema.bills.customerId, id)).orderBy(desc(schema.bills.month)).limit(6),
  ]);
  const p = pricesFor(c, s);
  // Month for the day-by-day bottles grid (owner/manager), never in the future
  const sp = await searchParams;
  const pm = sp.pm && isValidMonth(sp.pm) && sp.pm <= m ? sp.pm : m;
  const pmRows = !office ? [] : pm === m ? monthDeliveries
    : await db.select().from(schema.deliveries)
      .where(and(eq(schema.deliveries.customerId, id), gte(schema.deliveries.date, monthStart(pm)), lt(schema.deliveries.date, nextMonthStart(pm))));
  const mStd = monthDeliveries.reduce((n, d) => n + d.std, 0);
  const mDisp = monthDeliveries.reduce((n, d) => n + d.disp, 0);
  const mAmt = monthDeliveries.reduce((n, d) => n + d.amount, 0);

  // Free WhatsApp fallback: summary of the current 10-day block, opened on the owner's phone.
  const day = dayOf(today);
  const from = day <= 10 ? `${m}-01` : day <= 20 ? `${m}-11` : `${m}-21`;
  const period = monthDeliveries.filter((d) => d.date >= from);
  const shareText = summaryText(summaryParams({
    name: c.name, period: periodLabel(from, today),
    std: period.reduce((n, d) => n + d.std, 0), disp: period.reduce((n, d) => n + d.disp, 0),
    amount: period.reduce((n, d) => n + d.amount, 0), monthToDate: mAmt, business: s.businessName,
  }));
  const waLink = `https://wa.me/${c.phone}?text=${encodeURIComponent(shareText)}`;

  return (
    <div className="space-y-4">
      <Link href="/customers" className="inline-flex items-center gap-1 text-sm font-semibold text-brand"><BackIcon /> Customers</Link>

      <section className="card space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{c.name}</h1>
            <p className="text-slate-600">{c.society}{c.address ? ` · ${c.address}` : ""}</p>
            <p className="text-slate-600">{c.phone ? displayPhone(c.phone) : "No WhatsApp number yet: add it with Edit"}</p>
          </div>
          {office && <Link href={`/customers/${c.id}/edit`} className="btn-outline">Edit</Link>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className={`rounded-xl p-3 ${balance > 0 ? "bg-red-50" : "bg-green-50"}`}>
            <p className="text-xs font-medium text-slate-600">{balance >= 0 ? "Owes" : "Advance"}</p>
            <p className={`text-xl font-bold ${balance > 0 ? "text-red-700" : "text-green-700"}`}>{rs(Math.abs(balance))}</p>
          </div>
          <div className="rounded-xl bg-brand-tint p-3">
            <p className="text-xs font-medium text-slate-600">{monthLabel(m)} so far</p>
            <p className="text-xl font-bold text-brand-ink">{mStd + mDisp} {mStd + mDisp === 1 ? "bottle" : "bottles"}</p>
            <p className="text-xs text-slate-600">{mDisp ? `${cansText(mStd, mDisp)} · ` : ""}{rs(mAmt)}</p>
          </div>
        </div>
        <p className="text-sm text-slate-600">
          Next delivery: <b className={c.nextDelivery && c.nextDelivery <= pkToday() ? "text-amber-700" : "text-slate-900"}>{c.nextDelivery ? weekdayDate(c.nextDelivery) : "not set"}</b>
          {c.cycleDays > 0 && <> (every {c.cycleDays} {c.cycleDays === 1 ? "day" : "days"})</>}
        </p>
        <p className="text-sm text-slate-600">
          Delivery days: <b>{c.days === "-" ? "On call" : c.days ? [...c.days].map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][Number(d)]).join(", ") : "Same as area"}</b> ·{" "}
          Empty bottles with customer: <b>{c.startingCans}</b> · Rate: Rs {p.std} · Deposit: <b>{rs(c.deposit)}</b>
          {(c.priceStd != null || c.priceDisp != null) && " (special)"}
        </p>
        <a href={waLink} target="_blank" rel="noopener noreferrer" className="btn-outline w-full">
          <ChatIcon /> Send update from my WhatsApp
        </a>
      </section>

      <section className="card p-4">
        <h2 className="mb-3 font-semibold">Receive payment</h2>
        <form action={addPaymentForm} className="space-y-3">
          <input type="hidden" name="customerId" value={c.id} />
          <input type="hidden" name="redirect" value={`/customers/${c.id}`} />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="amount" className="label">Amount (Rs)</label>
              <input id="amount" name="amount" type="number" min={1} required defaultValue={balance > 0 ? balance : ""} className="input" />
            </div>
            <div>
              <label htmlFor="method" className="label">Method</label>
              <select id="method" name="method" className="input">
                <option value="cash">Cash</option>
                <option value="easypaisa">Easypaisa</option>
                <option value="bank">Bank</option>
                <option value="online">Online (not sure which)</option>
                <option value="jazzcash">JazzCash</option>
              </select>
            </div>
          </div>
          {office && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pay-date" className="label">Date received</label>
                <input id="pay-date" name="date" type="date" defaultValue={today} max={today} required className="input" />
              </div>
              <div>
                <label htmlFor="pay-note" className="label">Note (optional)</label>
                <input id="pay-note" name="note" maxLength={200} placeholder="e.g. paid to rider" className="input" />
              </div>
            </div>
          )}
          <button className="btn-primary w-full">Save payment</button>
        </form>
      </section>

      {office && sp.new && dayOf(today) > 1 && (
        <p className="rounded-xl border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          ✓ Customer added. If they already took bottles earlier this month, enter them day by day below.
        </p>
      )}
      {office && (
        <PastBottles key={pm}
          customerId={id} month={pm} label={monthLabel(pm)} prev={prevMonth(pm)} next={pm < m ? monthOf(nextMonthStart(pm)) : null}
          prevLabel={monthLabel(prevMonth(pm)).split(" ")[0]} nextLabel={pm < m ? monthLabel(monthOf(nextMonthStart(pm))).split(" ")[0] : ""}
          today={today} price={p.std} initial={Object.fromEntries(pmRows.map((d) => [d.date, d.std]))} />
      )}

      <section className="card p-4">
        <h2 className="mb-2 font-semibold">Deliveries this month</h2>
        {monthDeliveries.length === 0 ? <p className="text-sm text-slate-600">None yet.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {monthDeliveries.map((d) => (
              <li key={d.id} className="flex justify-between py-2">
                <span>{shortDate(d.date)} · {cansText(d.std, d.disp)}</span>
                <span className="font-medium">{rs(d.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-4">
        <h2 className="mb-2 font-semibold">Recent payments</h2>
        {recentPayments.length === 0 ? <p className="text-sm text-slate-600">No payments yet.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {recentPayments.map((pm) => (
              <li key={pm.id} className="flex items-center justify-between gap-2 py-2">
                <span>{shortDate(pm.date)} · {pm.method}{pm.createdBy ? <span className="text-slate-500"> · by {pm.createdBy}</span> : null}</span>
                <span className="flex items-center gap-2">
                  <span className="font-medium text-green-700">{rs(pm.amount)}</span>
                  {owner && (
                    <form action={deletePayment}>
                      <input type="hidden" name="id" value={pm.id} />
                      <button className="h-9 rounded-lg px-2 text-xs font-semibold text-red-700 hover:bg-red-50" aria-label={`Delete payment of ${rs(pm.amount)}`}>Delete</button>
                    </form>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {office && billRows.length > 0 && (
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">Bills</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {billRows.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-2">
                <span>{monthLabel(b.month)}{b.sentAt ? " · sent" : ""}</span>
                <a className="font-semibold text-brand hover:underline" href={`/api/bills/${b.id}/pdf`} target="_blank">{rs(b.totalDue)} · PDF</a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
