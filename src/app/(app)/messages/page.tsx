import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import DeliveryMessages from "@/components/DeliveryMessages";
import { getSettings } from "@/lib/data";
import { isValidDate, pkToday, shortDate } from "@/lib/dates";
import { deliveryMessage } from "@/lib/messages";
import { pageUser } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Delivery messages" };

/**
 * Evening WhatsApp: riders only tap Delivered; the owner sends every delivery
 * message of the day from here, one tap each.
 */
export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await pageUser("owner");
  const sp = await searchParams;
  const today = pkToday();
  const date = sp.date && isValidDate(sp.date) && sp.date <= today ? sp.date : today;
  const [s, rows, cash] = await Promise.all([
    getSettings(),
    db.select({ d: schema.deliveries, c: schema.customers }).from(schema.deliveries)
      .innerJoin(schema.customers, eq(schema.customers.id, schema.deliveries.customerId))
      .where(eq(schema.deliveries.date, date))
      .orderBy(asc(schema.customers.society), asc(schema.customers.address), asc(schema.customers.name)),
    db.select({ customerId: schema.payments.customerId, amount: schema.payments.amount }).from(schema.payments)
      .where(and(eq(schema.payments.date, date), eq(schema.payments.method, "cash"))),
  ]);
  const cashBy = new Map<number, number>();
  for (const p of cash) cashBy.set(p.customerId, (cashBy.get(p.customerId) ?? 0) + p.amount);

  const list = rows.map(({ d, c }) => {
    const paid = cashBy.get(c.id) ?? 0;
    return {
      customerId: c.id, name: c.name, area: c.society, phone: c.phone, bottles: d.std + d.disp, amount: d.amount, cash: paid,
      by: d.createdBy, msg: d.msg as "pending" | "sent" | "skip",
      text: deliveryMessage({ date, std: d.std, disp: d.disp, business: s.businessName, cash: paid, notifyPhone: s.cashNotifyPhone }),
    };
  });

  return (
    <div className="space-y-4 lg:max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-brand-dark">Delivery messages</h1>
          <p className="text-sm text-slate-600">{date === today ? "Today" : shortDate(date)}: riders tap Delivered, you send the WhatsApp messages from here.</p>
        </div>
        <form className="flex items-center gap-2">
          <label htmlFor="date" className="sr-only">Date</label>
          <input id="date" type="date" name="date" defaultValue={date} max={today} className="input h-10 w-auto" />
          <button className="btn-outline h-10">Open</button>
        </form>
      </div>
      {list.length === 0 ? (
        <div className="card p-6 text-center text-slate-600">
          No deliveries on this day yet. <Link href="/" className="font-semibold text-brand">Route ›</Link>
        </div>
      ) : <DeliveryMessages key={date} date={date} rows={list} />}
    </div>
  );
}
