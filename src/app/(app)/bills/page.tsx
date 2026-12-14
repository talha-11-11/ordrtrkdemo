import Link from "next/link";
import { pageUser } from "@/lib/session";
import { sendBillsAction } from "@/app/actions";
import BillShareButton from "@/components/BillShareButton";
import RunButton from "@/components/RunButton";
import { billsForMonth, generateBills } from "@/lib/billing";
import { balances, getSettings } from "@/lib/data";
import { and, gte, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { addMonths, isValidMonth, monthLabel, monthOf, monthStart, pkToday, prevMonth } from "@/lib/dates";
import { rs } from "@/lib/format";
import { billMessage, paymentLines, reminderMessage, waLink } from "@/lib/messages";
import { waMode } from "@/lib/whatsapp";

const n = (x: number) => x.toLocaleString("en-US");
/** "November" → the latest YYYY-MM with that name before `from`. */
const monthOfLabel = (label: string, from: string) => {
  let m = addMonths(from, -1);
  for (let k = 0; k < 13; k++, m = addMonths(m, -1)) if (monthLabel(m).startsWith(label)) return m;
  return addMonths(from, -1);
};

export default async function BillsPage({ searchParams }: { searchParams: Promise<{ m?: string; a?: string }> }) {
  await pageUser("office");
  const { m, a } = await searchParams;
  const current = monthOf(pkToday());
  const month = m && isValidMonth(m) ? m : current;
  await generateBills(month); // always up to date with the latest deliveries and payments
  const thisMonth = monthOf(pkToday());
  const startNow = monthStart(thisMonth);
  const [allRows, s, now, owedAtStart, paidSinceRows, chargeRows] = await Promise.all([
    billsForMonth(month), getSettings(), balances(),
    balances(startNow), // balance till the end of last month
    db.select({ id: schema.payments.customerId, amount: sql<string>`sum(${schema.payments.amount})` })
      .from(schema.payments).where(gte(schema.payments.date, startNow)).groupBy(schema.payments.customerId),
    // what each customer was charged in each of the last 12 months before this one
    db.select({ id: schema.deliveries.customerId, m: sql<string>`to_char(${schema.deliveries.date}, 'YYYY-MM')`, amount: sql<string>`sum(${schema.deliveries.amount})` })
      .from(schema.deliveries)
      .where(and(gte(schema.deliveries.date, monthStart(addMonths(thisMonth, -12))), lt(schema.deliveries.date, startNow)))
      .groupBy(schema.deliveries.customerId, sql`to_char(${schema.deliveries.date}, 'YYYY-MM')`),
  ]);
  const paidSince = new Map(paidSinceRows.map((r) => [r.id, Number(r.amount)]));
  const pendingOld = (id: number) => Math.max(0, (owedAtStart.get(id) ?? 0) - (paidSince.get(id) ?? 0));
  const charges = new Map<number, Map<string, number>>();
  for (const r of chargeRows) {
    const m = charges.get(r.id) ?? new Map<string, number>();
    m.set(r.m, Number(r.amount)); charges.set(r.id, m);
  }
  /** Pending split by month: unpaid money is the latest bills; anything older goes on the earliest month shown. */
  const pendingByMonth = (id: number) => {
    let left = pendingOld(id);
    const out: { label: string; amount: number }[] = [];
    let mm = addMonths(thisMonth, -1);
    for (let k = 0; k < 12 && left > 0; k++, mm = addMonths(mm, -1)) {
      const c = charges.get(id)?.get(mm) ?? 0;
      if (!c) continue;
      const take = Math.min(c, left);
      out.push({ label: monthLabel(mm).split(" ")[0], amount: take });
      left -= take;
    }
    if (left > 0) {
      const last = out.length ? addMonths(monthOfLabel(out[out.length - 1].label, thisMonth), -1) : addMonths(thisMonth, -1);
      const label = monthLabel(last).split(" ")[0];
      const same = out.find((o) => o.label === label);
      if (same) same.amount += left; else out.push({ label, amount: left });
    }
    return out;
  };
  const areas = [...new Set(allRows.map((r) => r.customer.society))].sort();
  const rows = a ? allRows.filter((r) => r.customer.society === a) : allRows;
  const sum = (k: (r: (typeof rows)[number]) => number) => rows.reduce((n, r) => n + k(r), 0);
  const total = rows.reduce((n, r) => n + Math.max(r.bill.totalDue, 0), 0);
  const unsent = rows.filter((r) => !r.bill.sentAt).length;
  const months = [current, prevMonth(current)];
  const live = waMode() === "live";

  // Caption that goes with the PDF file on WhatsApp
  const captions = rows.map(({ bill, customer }) => billMessage({
    name: customer.name, month, std: bill.std, disp: bill.disp, charges: bill.charges,
    previousBalance: bill.previousBalance, paid: bill.paymentsInMonth, totalDue: bill.totalDue,
    pay: paymentLines(s), business: s.businessName, payBeforeDay: s.payBeforeDay,
  }));

  // Payment reminder (previous months' pending amount) per customer
  const reminders = rows.map(({ customer }) => pendingOld(customer.id) > 0 && customer.phone
    ? waLink(customer.phone, reminderMessage({
      months: pendingByMonth(customer.id), easypaisaTitle: s.easypaisaTitle, easypaisaNumber: s.easypaisaNumber,
    }))
    : null);
  const remindCount = reminders.filter(Boolean).length;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Monthly bills</h1>
      <div className="flex gap-2">
        {months.map((mm) => (
          <Link key={mm} href={`/bills?m=${mm}`}
            className={`flex h-10 items-center rounded-full border px-4 text-sm font-semibold ${mm === month ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-700"}`}>
            {monthLabel(mm).split(" ")[0]}
          </Link>
        ))}
      </div>

      <section className="card space-y-3 p-4">
        <p className="text-sm text-slate-600">
          Bills update by themselves with every delivery and payment. Tap <b>Send PDF</b> next to a customer: on the phone the share menu opens with the bill PDF attached. Choose <b>WhatsApp</b>, then the customer. On a laptop the PDF downloads and the customer&apos;s WhatsApp chat opens, so you can attach it.
        </p>
        {live && rows.length > 0 && unsent > 0 && (
          <RunButton action={sendBillsAction} fields={{ month }}
            label={`Auto-send ${unsent} bill${unsent === 1 ? "" : "s"} via WhatsApp API`}
            confirmText={`Yes, send ${monthLabel(month)} bills to customers`} />
        )}
      </section>

      {allRows.length > 0 && (
        <form className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="m" value={month} />
          <label htmlFor="area" className="text-sm font-semibold text-slate-700">Area</label>
          <select id="area" name="a" defaultValue={a ?? ""} className="input h-10 w-auto min-w-0 flex-1 sm:flex-none">
            <option value="">All areas ({allRows.length} bills)</option>
            {areas.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <button className="btn-outline h-10">Show</button>
        </form>
      )}

      {rows.length > 0 ? (
        <section className="card p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-2">
            <h2 className="font-semibold">{rows.length} bills · {unsent} not sent{remindCount ? ` · ${remindCount} to remind` : ""}</h2>
            <span className="font-semibold">{rs(total)} due</span>
          </div>
          {/* Laptop: all columns fit, no sideways scrolling */}
          <table className="hidden w-full table-fixed text-sm lg:table">
            <colgroup>
              <col className="w-[17%]" /><col className="w-[5%]" /><col className="w-[6%]" /><col className="w-[7%]" /><col className="w-[8%]" />
              <col className="w-[7%]" /><col className="w-[8%]" /><col className="w-[8%]" /><col className="w-[5%]" /><col className="w-[6%]" />
              <col className="w-[7%]" /><col className="w-[16%]" />
            </colgroup>
            <thead className="bg-ocean text-left text-xs text-white">
              <tr>
                <th className="px-3 py-2">Customer</th>
                <th className="px-1 py-2 text-right">Rate</th>
                <th className="px-1 py-2 text-center">Bottles</th>
                <th className="px-1 py-2 text-right">This month</th>
                <th className="px-1 py-2 text-right">Previous</th>
                <th className="px-1 py-2 text-right">Paid</th>
                <th className="px-1 py-2 text-right">Bill total</th>
                <th className="px-1 py-2 text-right">Balance now</th>
                <th className="px-1 py-2 text-center">Empty</th>
                <th className="px-1 py-2 text-right">Deposit</th>
                <th className="px-1 py-2 text-center">Status</th>
                <th className="px-3 py-2 text-right">Bill</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(({ bill, customer }, i) => {
                const bal = now.get(customer.id) ?? 0;
                return (
                  <tr key={bill.id} className="align-middle odd:bg-white even:bg-slate-50">
                    <td className="px-3 py-2">
                      <Link href={`/customers/${customer.id}`} title={customer.name} className="block truncate font-medium hover:underline">{customer.name}</Link>
                      <span className="block truncate text-xs text-slate-500">{customer.society}</span>
                    </td>
                    <td className="px-1 py-2 text-right">{customer.priceStd ?? s.priceStd}</td>
                    <td className="px-1 py-2 text-center font-semibold">{bill.std + bill.disp}</td>
                    <td className="px-1 py-2 text-right">{n(bill.charges)}</td>
                    <td className="px-1 py-2 text-right">{bill.previousBalance ? n(bill.previousBalance) : "–"}</td>
                    <td className="px-1 py-2 text-right text-green-700">{bill.paymentsInMonth ? n(bill.paymentsInMonth) : "–"}</td>
                    <td className={`px-1 py-2 text-right font-bold ${bill.totalDue > 0 ? "text-ocean" : "text-green-700"}`}>{bill.totalDue < 0 ? `adv ${n(-bill.totalDue)}` : n(bill.totalDue)}</td>
                    <td className={`px-1 py-2 text-right ${bal > 0 ? "text-red-700" : "text-green-700"}`}>{bal < 0 ? `adv ${n(-bal)}` : bal ? n(bal) : "Clear"}</td>
                    <td className="px-1 py-2 text-center">{customer.startingCans}</td>
                    <td className="px-1 py-2 text-right">{customer.deposit ? n(customer.deposit) : "–"}</td>
                    <td className="px-1 py-2 text-center text-xs">{bill.sentAt ? <span className="font-semibold text-green-700">Sent</span> : <span className="text-amber-700">Not sent</span>}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                        <a href={`/api/bills/${bill.id}/pdf`} target="_blank" className="text-xs font-semibold text-brand hover:underline">PDF</a>
                        {reminders[i] && (
                          <a href={reminders[i]!} target="_blank" title={`Remind: ${rs(pendingOld(customer.id))} pending from previous months`}
                            className="text-xs font-semibold text-amber-700 hover:underline">🔔 Remind</a>
                        )}
                        <BillShareButton billId={bill.id} phone={customer.phone} customerName={customer.name}
                          caption={captions[i]} fileName={`${s.businessName} bill ${monthLabel(month)} - ${customer.name}.pdf`} sent={!!bill.sentAt} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-aqua-soft text-sm font-bold text-ocean">
              <tr>
                <td className="px-3 py-2">Total · {rows.length}</td>
                <td />
                <td className="px-1 py-2 text-center">{sum((r) => r.bill.std + r.bill.disp)}</td>
                <td className="px-1 py-2 text-right">{n(sum((r) => r.bill.charges))}</td>
                <td className="px-1 py-2 text-right">{n(sum((r) => Math.max(0, r.bill.previousBalance)))}</td>
                <td className="px-1 py-2 text-right">{n(sum((r) => r.bill.paymentsInMonth))}</td>
                <td className="px-1 py-2 text-right">{n(total)}</td>
                <td className="px-1 py-2 text-right">{n(sum((r) => Math.max(0, now.get(r.customer.id) ?? 0)))}</td>
                <td className="px-1 py-2 text-center">{sum((r) => r.customer.startingCans)}</td>
                <td className="px-1 py-2 text-right">{n(sum((r) => r.customer.deposit))}</td>
                <td className="px-1 py-2 text-center text-xs" colSpan={2}>{unsent} not sent</td>
              </tr>
            </tfoot>
          </table>

          {/* Phone: one card per bill, every figure visible without scrolling */}
          <ul className="divide-y divide-slate-100 lg:hidden">
            {rows.map(({ bill, customer }, i) => {
              const bal = now.get(customer.id) ?? 0;
              return (
                <li key={bill.id} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/customers/${customer.id}`} className="block truncate font-semibold hover:underline">{customer.name}</Link>
                      <p className="truncate text-xs text-slate-500">{customer.society} · Rs {customer.priceStd ?? s.priceStd} per bottle</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${bill.sentAt ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>{bill.sentAt ? "Sent" : "Not sent"}</span>
                  </div>
                  <dl className="grid grid-cols-3 gap-x-3 gap-y-1.5 text-xs">
                    <div><dt className="text-slate-500">Bottles</dt><dd className="font-semibold">{bill.std + bill.disp}</dd></div>
                    <div><dt className="text-slate-500">This month</dt><dd className="font-semibold">{rs(bill.charges)}</dd></div>
                    <div><dt className="text-slate-500">Previous</dt><dd className="font-semibold">{bill.previousBalance ? rs(bill.previousBalance) : "–"}</dd></div>
                    <div><dt className="text-slate-500">Paid</dt><dd className="font-semibold text-green-700">{bill.paymentsInMonth ? rs(bill.paymentsInMonth) : "–"}</dd></div>
                    <div><dt className="text-slate-500">Bill total</dt><dd className="font-bold text-ocean">{bill.totalDue < 0 ? `adv ${rs(-bill.totalDue)}` : rs(bill.totalDue)}</dd></div>
                    <div><dt className="text-slate-500">Balance now</dt><dd className={`font-semibold ${bal > 0 ? "text-red-700" : "text-green-700"}`}>{bal < 0 ? `adv ${rs(-bal)}` : bal ? rs(bal) : "Clear"}</dd></div>
                    <div><dt className="text-slate-500">Empty</dt><dd className="font-semibold">{customer.startingCans}</dd></div>
                    <div><dt className="text-slate-500">Deposit</dt><dd className="font-semibold">{customer.deposit ? rs(customer.deposit) : "–"}</dd></div>
                  </dl>
                  {reminders[i] && (
                    <p className="rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900">Pending from previous months: <b>{rs(pendingOld(customer.id))}</b></p>
                  )}
                  <div className="flex items-center justify-end gap-3">
                    <a href={`/api/bills/${bill.id}/pdf`} target="_blank" className="text-sm font-semibold text-brand">PDF</a>
                    {reminders[i] && (
                      <a href={reminders[i]!} target="_blank" className="flex h-10 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 text-sm font-semibold text-amber-800">🔔 Remind</a>
                    )}
                    <BillShareButton billId={bill.id} phone={customer.phone} customerName={customer.name}
                      caption={captions[i]} fileName={`${s.businessName} bill ${monthLabel(month)} - ${customer.name}.pdf`} sent={!!bill.sentAt} />
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="p-3 text-xs text-slate-600">Bill total = previous + this month − paid in the month. Balance now includes deliveries and payments after the month too. Amounts in Rs.</p>
        </section>
      ) : (
        <p className="card p-6 text-center text-slate-600">No bills made for {monthLabel(month)} yet.</p>
      )}
    </div>
  );
}
