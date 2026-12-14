import { and, asc, desc, eq, ilike, or } from "drizzle-orm";
import CustomerPicker from "@/components/CustomerPicker";
import { balances } from "@/lib/data";
import { pageUser } from "@/lib/session";
import { db, schema } from "@/db";
import { addPaymentForm, deletePayment } from "@/app/actions";
import { pkToday, shortDate } from "@/lib/dates";
import { rs } from "@/lib/format";

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await pageUser("office");
  const q = ((await searchParams).q ?? "").trim();
  const like = `%${q}%`;
  const [cs, recent, bal] = await Promise.all([
    db.select({ id: schema.customers.id, name: schema.customers.name, society: schema.customers.society, address: schema.customers.address, phone: schema.customers.phone })
      .from(schema.customers).where(eq(schema.customers.active, true)).orderBy(asc(schema.customers.name)),
    db.select({ p: schema.payments, name: schema.customers.name, society: schema.customers.society })
      .from(schema.payments)
      .innerJoin(schema.customers, eq(schema.customers.id, schema.payments.customerId))
      .where(q ? and(or(ilike(schema.customers.name, like), ilike(schema.customers.society, like), ilike(schema.customers.address, like))) : undefined)
      .orderBy(desc(schema.payments.date), desc(schema.payments.id))
      .limit(q ? 200 : 50),
    balances(),
  ]);
  const found = q ? recent.reduce((t, r) => t + r.p.amount, 0) : 0;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Payments</h1>
      <form action={addPaymentForm} className="card space-y-3 p-4">
        <input type="hidden" name="redirect" value="/payments" />
        <CustomerPicker amountId="amount" customers={cs.map((c) => ({ ...c, balance: bal.get(c.id) ?? 0 }))} />
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="amount" className="label">Amount (Rs)</label>
            <input id="amount" name="amount" type="number" min={1} required className="input" />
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
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="date" className="label">Date</label>
            <input id="date" name="date" type="date" defaultValue={pkToday()} max={pkToday()} className="input" />
          </div>
          <div>
            <label htmlFor="note" className="label">Note</label>
            <input id="note" name="note" className="input" placeholder="Optional" />
          </div>
        </div>
        <button className="btn-primary w-full">Save payment</button>
      </form>

      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{q ? `Payments matching "${q}"` : "Recent payments"}</h2>
          {q && <span className="text-sm font-semibold text-green-700">{recent.length} payments · {rs(found)}</span>}
        </div>
        <form className="flex gap-2">
          <label htmlFor="pq" className="sr-only">Search payments by customer</label>
          <input id="pq" name="q" defaultValue={q} className="input h-10 flex-1" placeholder="Search customer, house or area…" />
          <button className="btn-outline h-10 px-3">Search</button>
          {q && <a href="/payments" className="btn-outline h-10 px-3">Clear</a>}
        </form>
        {recent.length === 0 ? <p className="text-sm text-slate-600">No payments yet.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {recent.map(({ p, name, society }) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{name}</p>
                  <p className="text-xs text-slate-600">{society} · {shortDate(p.date)} · {p.method}{p.createdBy ? ` · by ${p.createdBy}` : ""}{p.note ? ` · ${p.note}` : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-green-700">{rs(p.amount)}</span>
                  <form action={deletePayment}>
                    <input type="hidden" name="id" value={p.id} />
                    <button className="h-9 rounded-lg px-2 text-xs font-semibold text-red-700 hover:bg-red-50" aria-label={`Delete payment from ${name}`}>Delete</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
