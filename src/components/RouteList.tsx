"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { addPayment, deleteDelivery, saveDelivery } from "@/app/actions";
import { deliveryMessage, waLink, weekdayDate } from "@/lib/messages";
import { addDays } from "@/lib/dates";
import { ChatIcon, CheckIcon } from "./icons";
import { itemsText } from "@/lib/products";

type Row = {
  id: number; name: string; address: string; phone: string;
  priceStd: number; priceDisp: number; price15: number; price05: number;
  std: number; disp: number; b15: number; b05: number; delivered: boolean;
  startingCans: number; balance: number; monthCans: number;
  nextDelivery: string | null; cycleDays: number; dueDays: number | null; // dueDays: 0 = due today, >0 = overdue by N days
  society?: string;
};

const rs = (n: number) => `Rs ${n.toLocaleString("en-US")}`;

export default function RouteList({ rows, date, business, notifyPhone = "", whatsapp = false }: {
  rows: Row[]; date: string; business: string; notifyPhone?: string;
  /** Owner only: send WhatsApp at delivery. Riders/managers just tap Delivered; the owner sends in the evening. */
  whatsapp?: boolean;
}) {
  const [q, setQ] = useState("");
  const [toast, setToast] = useState("");
  const shown = rows.filter((r) => `${r.name} ${r.address} ${r.society ?? ""}`.toLowerCase().includes(q.toLowerCase()));

  // Today's delivery view: one heading per area / society
  const groups: [string, Row[]][] = [];
  for (const r of shown) {
    const key = r.society ?? "";
    const last = groups[groups.length - 1];
    if (last && last[0] === key) last[1].push(r); else groups.push([key, [r]]);
  }

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  };

  return (
    <>
      {rows.length > 5 && (
        <div>
          <label htmlFor="route-search" className="sr-only">Search customers</label>
          <input id="route-search" className="input" placeholder="Search name or house…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      {groups.map(([area, list]) => (
        <section key={area || "-"} className="space-y-2">
          {area && (
            <h2 className="flex items-center justify-between rounded-lg bg-brand/10 px-3 py-1.5 text-sm font-bold text-brand-dark">
              <span>📍 {area}</span>
              <span className="text-xs font-semibold text-slate-600">{list.filter((r) => r.delivered).length}/{list.length} done</span>
            </h2>
          )}
          <ul className="grid gap-3 lg:grid-cols-2">
            {list.map((r) => <RouteRow key={r.id} row={r} date={date} business={business} notifyPhone={notifyPhone} whatsapp={whatsapp} onDone={flash} />)}
          </ul>
        </section>
      ))}
      {toast && (
        <div role="status" className="fixed inset-x-4 bottom-20 z-30 mx-auto max-w-md rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </>
  );
}

function RouteRow({ row, date, business, notifyPhone, whatsapp, onDone }: { row: Row; date: string; business: string; notifyPhone: string; whatsapp: boolean; onDone: (m: string) => void }) {
  const [std, setStd] = useState(row.std);
  const [disp, setDisp] = useState(row.disp);
  const [b15, setB15] = useState(row.b15);
  const [b05, setB05] = useState(row.b05);
  const items = std + disp + b15 + b05;
  const [editing, setEditing] = useState(!row.delivered);
  const [cashOpen, setCashOpen] = useState(false);
  const [pending, start] = useTransition();
  const amount = std * row.priceStd + disp * row.priceDisp + b15 * row.price15 + b05 * row.price05;
  const delivered = row.delivered && !editing;

  // Cash taken at the door (only for a new delivery; later cash uses the Cash button)
  const [cash, setCash] = useState("");
  const cashNum = row.delivered ? 0 : Number(cash) || 0;
  // Balance after this delivery: today's old amount (when editing) is swapped for the new one
  const oldAmount = row.delivered ? row.std * row.priceStd + row.disp * row.priceDisp + row.b15 * row.price15 + row.b05 * row.price05 : 0;
  const newBalance = row.balance - oldAmount + amount - cashNum;

  // Next delivery date: pre-selected from this customer's usual gap
  const initialNext = row.nextDelivery && row.nextDelivery > date ? row.nextDelivery
    : row.cycleDays > 0 ? addDays(date, row.cycleDays) : null;
  const [nextDate, setNextDate] = useState<string | null>(initialNext);

  const message = deliveryMessage({ date, std, disp, b15, b05, business, cash: cashNum, notifyPhone });
  const resendMessage = deliveryMessage({ date, std, disp, b15, b05, business });
  // Open WhatsApp inside the tap itself (browsers block it after an await), then save.
  const openWhatsApp = (text = message) => window.open(waLink(row.phone, text), "_blank", "noopener");

  const save = () => {
    if (whatsapp) openWhatsApp();
    start(async () => {
      try {
        await saveDelivery({ customerId: row.id, date, std, disp, b15, b05, cash: cashNum || undefined, nextDate, whatsapp });
        setEditing(false);
        setCash("");
        onDone(`Saved: ${row.name} · ${rs(amount)}${cashNum ? ` · cash ${rs(cashNum)}` : ""}${nextDate ? ` · next ${weekdayDate(nextDate)}` : ""}`);
      } catch {
        onDone("Not saved. Check internet and tap Deliver again.");
      }
    });
  };
  const undo = () =>
    start(async () => {
      await deleteDelivery(row.id, date);
      setEditing(true);
      onDone(`Removed delivery for ${row.name}`);
    });

  return (
    <li className="card min-w-0 space-y-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/customers/${row.id}`} className="block truncate text-base font-semibold text-slate-900 hover:underline">{row.name}</Link>
          <p className="truncate text-sm text-slate-600">{row.address || "—"}</p>
          <p className="text-xs text-slate-600">
            <span className="font-semibold text-brand-ink">This month: {row.monthCans} × 19L</span> ·{" "}
            {row.startingCans > 0 && <>{row.startingCans} empty with customer · </>}
            {row.balance > 0 ? <span className="font-semibold text-red-700">Owes {rs(row.balance)}</span> : <span className="text-green-700">Clear</span>}
          </p>
        </div>
        {row.delivered ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800">
            <CheckIcon /> Delivered
          </span>
        ) : row.dueDays !== null ? (
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${row.dueDays > 0 ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900"}`}>
            {row.dueDays > 0 ? `Late ${row.dueDays} ${row.dueDays === 1 ? "day" : "days"}` : "Due today"}
          </span>
        ) : null}
      </div>

      {delivered ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
          <span>
            {itemsText({ std, disp, b15, b05 })} · <b>{rs(amount)}</b>
            {row.nextDelivery && row.nextDelivery > date && <span className="ml-1 text-xs text-slate-600">· next {weekdayDate(row.nextDelivery)}</span>}
          </span>
          <div className="flex flex-wrap justify-end gap-2">
            {whatsapp && <button className="btn-outline h-9 px-3" onClick={() => openWhatsApp(resendMessage)} aria-label={`Send WhatsApp to ${row.name} again`}><ChatIcon className="size-4" /></button>}
            <button className="btn-outline h-9 px-3" onClick={() => setCashOpen((v) => !v)}>Cash</button>
            <button className="btn-outline h-9 px-3" onClick={() => setEditing(true)} disabled={pending}>Edit</button>
            <button className="btn-outline h-9 px-3" onClick={undo} disabled={pending}>Undo</button>
          </div>
        </div>
      ) : (
        <>
          <Stepper label="19L Standard" price={row.priceStd} value={std} onChange={setStd} />
          <Stepper label="19L Dispenser" price={row.priceDisp} value={disp} onChange={setDisp} />
          <Stepper label="1.5L bottle" price={row.price15} value={b15} onChange={setB15} step={6} />
          <Stepper label="500ml bottle" price={row.price05} value={b05} onChange={setB05} step={12} />
          {!row.delivered && (
            <CashBox id={row.id} value={cash} onChange={setCash} amount={amount} balanceBefore={row.balance} />
          )}
          <NextPicker id={row.id} date={date} value={nextDate} onChange={setNextDate} />
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
            Bill {rs(amount)}{cashNum ? <> − cash {rs(cashNum)}</> : null} →{" "}
            <b className={newBalance > 0 ? "text-red-700" : "text-green-700"}>
              {newBalance > 0 ? `balance ${rs(newBalance)}` : newBalance < 0 ? `advance ${rs(-newBalance)}` : "all clear"}
            </b>
          </p>
          <button className="btn-primary w-full" onClick={save} disabled={pending || items === 0}>
            {pending ? "Saving…" : items === 0 ? "Enter bottles first"
              : whatsapp
              ? <><ChatIcon className="size-4" /> Deliver &amp; WhatsApp · {rs(amount)}</>
              : <><CheckIcon /> Delivered · {rs(amount)}</>}
          </button>
        </>
      )}

      {cashOpen && delivered && (
        <CashForm customerId={row.id} date={date} std={std} disp={disp} priceStd={row.priceStd} priceDisp={row.priceDisp} extra={b15 * row.price15 + b05 * row.price05}
          onSaved={(amt) => { setCashOpen(false); onDone(`Cash received: ${rs(amt)} from ${row.name}`); }} />
      )}
    </li>
  );
}

/** step > 1 adds a "+pack" button (1.5L comes in 6s, 500ml in 12s). */
export function Stepper({ label, price, value, onChange, step = 1 }: { label: string; price: number; value: number; onChange: (n: number) => void; step?: number }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="text-sm font-semibold">{label}</p>
        {price >= 0 && <p className="text-xs text-slate-600">{price ? `${rs(price)} each` : "price not set"}</p>}
      </div>
      <div className="flex items-center overflow-hidden rounded-xl border border-slate-300">
        <button type="button" aria-label={`One less ${label}`} className="size-11 bg-slate-50 text-xl" onClick={() => onChange(Math.max(0, value - 1))}>−</button>
        <span className="w-10 text-center text-lg font-bold" aria-live="polite">{value}</span>
        <button type="button" aria-label={`One more ${label}`} className="size-11 bg-slate-50 text-xl" onClick={() => onChange(Math.min(500, value + 1))}>+</button>
        {step > 1 && <button type="button" aria-label={`Add ${step} ${label}`} className="h-11 border-l border-slate-300 bg-aqua-soft px-2 text-xs font-bold text-brand-ink" onClick={() => onChange(Math.min(500, value + step))}>+{step}</button>}
      </div>
    </div>
  );
}

/** Cash at the door. Quick buttons for paying for only some of the bottles. */
function CashForm({ customerId, date, std, disp, priceStd, priceDisp, extra = 0, onSaved }: {
  customerId: number; date: string; std: number; disp: number; priceStd: number; priceDisp: number; extra?: number; onSaved: (amt: number) => void;
}) {
  const full = std * priceStd + disp * priceDisp + extra;
  const [amt, setAmt] = useState(String(full));
  const [pending, start] = useTransition();
  const chips: { label: string; value: number }[] = [];
  for (let k = 1; k < std; k++) chips.push({ label: `${k} bottle${k > 1 ? "s" : ""}`, value: k * priceStd });
  chips.push({ label: "All", value: full });

  return (
    <div className="space-y-2 rounded-xl bg-brand-tint p-3">
      <p className="text-sm font-semibold">Customer paid for</p>
      <div className="flex flex-wrap gap-2">
        {chips.map((c) => (
          <button key={c.label} type="button" onClick={() => setAmt(String(c.value))}
            className={`h-9 rounded-lg border px-3 text-sm font-semibold ${Number(amt) === c.value ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-700"}`}>
            {c.label} · {rs(c.value)}
          </button>
        ))}
      </div>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label htmlFor={`cash-${customerId}`} className="label">Amount received (Rs)</label>
          <input id={`cash-${customerId}`} className="input" inputMode="numeric" value={amt} onChange={(e) => setAmt(e.target.value.replace(/\D/g, ""))} />
        </div>
        <button className="btn-primary" disabled={pending || !Number(amt)}
          onClick={() => start(async () => {
            await addPayment({ customerId, amount: Number(amt), method: "cash", date });
            onSaved(Number(amt));
          })}>
          Save
        </button>
      </div>
      <p className="text-xs text-slate-600">The rest stays as the customer&apos;s balance and shows on the bill.</p>
    </div>
  );
}

/** Cash at the door, entered before Deliver so it goes in the same save and WhatsApp message. */
function CashBox({ id, value, onChange, amount, balanceBefore }: {
  id: number; value: string; onChange: (v: string) => void; amount: number; balanceBefore: number;
}) {
  const full = balanceBefore + amount;
  const chips = [
    { label: "No cash", v: "" },
    { label: `This delivery · ${rs(amount)}`, v: String(amount) },
    ...(balanceBefore > 0 ? [{ label: `Full balance · ${rs(full)}`, v: String(full) }] : []),
  ];
  return (
    <div className="space-y-2 rounded-xl border border-lime-200 bg-lime-50 p-3">
      <label htmlFor={`cash-${id}`} className="text-sm font-semibold text-leaf-ink">Cash received now (optional)</label>
      <div className="flex flex-wrap gap-2">
        {chips.map((c) => (
          <button key={c.label} type="button" onClick={() => onChange(c.v)}
            className={`h-9 rounded-lg border px-3 text-xs font-semibold ${value === c.v ? "border-leaf-ink bg-leaf-ink text-white" : "border-slate-300 bg-white text-slate-700"}`}>
            {c.label}
          </button>
        ))}
      </div>
      <input id={`cash-${id}`} className="input" inputMode="numeric" placeholder="Rs 0" value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 8))} />
    </div>
  );
}

/** When to deliver next. The 8:30 AM reminder lists customers due that day. */
function NextPicker({ id, date, value, onChange }: { id: number; date: string; value: string | null; onChange: (v: string | null) => void }) {
  const opts = [1, 2, 3, 7].map((n) => ({ n, d: addDays(date, n), label: n === 1 ? "Tomorrow" : n === 7 ? "1 week" : `${n} days` }));
  const custom = value && !opts.some((o) => o.d === value);
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">Next delivery {value && <span className="font-normal text-slate-600">· {weekdayDate(value)}</span>}</p>
      <div className="flex flex-wrap gap-2">
        {opts.map((o) => (
          <button key={o.n} type="button" onClick={() => onChange(o.d)}
            className={`h-9 rounded-lg border px-3 text-xs font-semibold ${value === o.d ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-700"}`}>
            {o.label}
          </button>
        ))}
        <label htmlFor={`next-${id}`} className={`relative flex h-9 cursor-pointer items-center rounded-lg border px-3 text-xs font-semibold ${custom ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-700"}`}>
          {custom ? weekdayDate(value!) : "Pick date"}
          <input id={`next-${id}`} type="date" min={addDays(date, 1)} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}
            className="absolute inset-0 cursor-pointer opacity-0" aria-label="Pick next delivery date" />
        </label>
        <button type="button" onClick={() => onChange(null)}
          className={`h-9 rounded-lg border px-3 text-xs font-semibold ${value === null ? "border-slate-500 bg-slate-600 text-white" : "border-slate-300 bg-white text-slate-700"}`}>
          Not set
        </button>
      </div>
    </div>
  );
}
