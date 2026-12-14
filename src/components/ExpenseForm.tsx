"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { addExpense } from "@/app/expense-actions";
import { EXPENSE_CATEGORIES } from "@/lib/expense-types";

const QTY_HINT: Record<string, string> = {
  "Water vendor bill": "Bottles / gallons (optional)",
  "Cans / bottles stock": "Cans bought (optional)",
  "Caps, seals & stickers": "Quantity (optional)",
  Petrol: "Litres (optional)",
};

export default function ExpenseForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(addExpense, undefined);
  const [cat, setCat] = useState<string>(EXPENSE_CATEGORIES[0]);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) { ref.current?.reset(); setCat(EXPENSE_CATEGORIES[0]); } }, [state]);
  const qtyLabel = QTY_HINT[cat];
  return (
    <form ref={ref} action={action} className="card space-y-3 p-4">
      <h2 className="font-semibold">Add expense</h2>
      <div>
        <label htmlFor="category" className="label">Expense type</label>
        <select id="category" name="category" className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
          {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      {cat === "Other" && (
        <div>
          <label htmlFor="other" className="label">What was it for?</label>
          <input id="other" name="other" className="input" placeholder="e.g. Generator fuel" maxLength={60} required />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="amount" className="label">Amount (Rs)</label>
          <input id="amount" name="amount" type="number" min={1} inputMode="numeric" className="input" required />
        </div>
        <div>
          <label htmlFor="date" className="label">Date</label>
          <input id="date" name="date" type="date" defaultValue={today} max={today} className="input" required />
        </div>
        {qtyLabel && (
          <div>
            <label htmlFor="qty" className="label">{qtyLabel}</label>
            <input id="qty" name="qty" type="number" min={0} inputMode="numeric" className="input" />
          </div>
        )}
        <div className={qtyLabel ? "" : "col-span-2"}>
          <label htmlFor="note" className="label">Note</label>
          <input id="note" name="note" className="input" placeholder={cat === "Water vendor bill" ? "Vendor name" : "optional"} maxLength={200} />
        </div>
      </div>
      {state?.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
      {state?.ok && <p className="text-sm text-green-700" role="status">Saved.</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Saving…" : "Save expense"}</button>
    </form>
  );
}
