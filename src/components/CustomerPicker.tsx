"use client";

import { useMemo, useState } from "react";

export type PickCustomer = { id: number; name: string; society: string; address: string; phone: string; balance: number };

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;
const bal = (n: number) => (n > 0 ? `owes ${rs(n)}` : n < 0 ? `advance ${rs(-n)}` : "clear");

/** Search a customer by name, house, area or phone; fills a hidden customerId (and the amount box with the balance). */
export default function CustomerPicker({ customers, amountId }: { customers: PickCustomer[]; amountId?: string }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<PickCustomer | null>(null);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    const digits = t.replace(/\D/g, "");
    return customers.filter((c) =>
      c.name.toLowerCase().includes(t) || c.society.toLowerCase().includes(t) || c.address.toLowerCase().includes(t)
      || (digits.length >= 3 && c.phone.includes(digits.replace(/^0/, "")))).slice(0, 12);
  }, [q, customers]);

  const choose = (c: PickCustomer) => {
    setPicked(c); setQ("");
    if (amountId && c.balance > 0) {
      const el = document.getElementById(amountId) as HTMLInputElement | null;
      if (el && !el.value) el.value = String(c.balance);
    }
  };

  return (
    <div>
      <label htmlFor="cust-q" className="label">Customer</label>
      <input type="hidden" name="customerId" value={picked?.id ?? ""} />
      {picked ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-brand bg-sky-50 px-3 py-2">
          <span className="min-w-0">
            <span className="block truncate font-semibold">{picked.name}</span>
            <span className="block truncate text-xs text-slate-600">{picked.society}{picked.address ? ` · ${picked.address}` : ""} · <b className={picked.balance > 0 ? "text-red-700" : "text-green-700"}>{bal(picked.balance)}</b></span>
          </span>
          <button type="button" onClick={() => setPicked(null)} className="shrink-0 text-sm font-semibold text-brand">Change</button>
        </div>
      ) : (
        <div className="relative">
          <input id="cust-q" value={q} autoComplete="off" required
            onChange={(e) => { setQ(e.target.value); e.target.setCustomValidity(""); }}
            onInvalid={(e) => (e.target as HTMLInputElement).setCustomValidity("Type a name and tap the customer in the list")}
            ref={(el) => { if (el) el.setCustomValidity(q ? "Tap the customer in the list" : ""); }}
            placeholder="Type name, house, area or phone…" className="input" />
          {q && (
            <ul className="mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              {list.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No customer found</li>}
              {list.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => choose(c)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-sky-50">
                    <span className="min-w-0"><span className="block truncate text-sm font-medium">{c.name}</span>
                      <span className="block truncate text-xs text-slate-500">{c.society}{c.address ? ` · ${c.address}` : ""}</span></span>
                    <span className={`shrink-0 text-xs font-semibold ${c.balance > 0 ? "text-red-700" : "text-green-700"}`}>{bal(c.balance)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
