"use client";

import { useActionState } from "react";
import { saveCustomer } from "@/app/actions";
import type { Customer } from "@/db/schema";

export default function CustomerForm({ customer, societies, defaults }: {
  customer?: Customer; societies: string[]; defaults: { priceStd: number; priceDisp: number };
}) {
  const [state, action, pending] = useActionState(saveCustomer, undefined);
  const c = customer;
  return (
    <form action={action} className="card space-y-4 p-4">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label="Name" name="name" defaultValue={c?.name} required />
      <Field label="WhatsApp number" name="phone" defaultValue={c?.phone ? `0${c.phone.slice(2)}` : ""} placeholder="0300-1234567 (leave empty if not known)" inputMode="tel" />
      <div>
        <label htmlFor="society" className="label">Society</label>
        <input id="society" name="society" list="society-list" defaultValue={c?.society} required className="input" />
        <datalist id="society-list">{societies.map((s) => <option key={s} value={s} />)}</datalist>
      </div>
      <fieldset>
        <legend className="label">Delivery days</legend>
        <div className="grid grid-cols-7 gap-1">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <label key={d} className="flex h-10 cursor-pointer items-center justify-center rounded-lg border border-slate-300 text-xs font-semibold has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white">
              <input type="checkbox" name="days" value={d} defaultChecked={!!c?.days && c.days !== "-" && c.days.includes(String(d))} className="sr-only" />
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]}
            </label>
          ))}
        </div>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" name="onCall" defaultChecked={c?.days === "-"} className="size-4" /> On call (no fixed days)
        </label>
        <p className="mt-1 text-xs text-slate-600">Leave all empty to follow the area&apos;s days (Settings → Delivery days). Tick days only if this customer is different.</p>
      </fieldset>
      <Field label="House / street" name="address" defaultValue={c?.address} placeholder="A-Block, House 112" />
      <input type="hidden" name="defaultStd" value={c?.defaultStd ?? 1} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Empty bottles given" name="startingCans" type="number" min={0} defaultValue={c?.startingCans ?? 0} />
        <Field label="Bottle deposit received (PKR)" name="deposit" type="number" min={0} defaultValue={c?.deposit ?? 0} placeholder="e.g. 1000" />
      </div>
      <p className="-mt-2 text-xs text-slate-600">Empty bottles = how many of your bottles the customer keeps. Deposit = security money paid for them at the start (not part of his bill).</p>
      <details className="rounded-xl bg-slate-50 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-700">Special rate &amp; old balance</summary>
        <input type="hidden" name="defaultDisp" value={0} />
        <div className="mt-3">
          <Field label={`Special rate per bottle (default Rs ${defaults.priceStd})`} name="priceStd" type="number" min={0} defaultValue={c?.priceStd ?? ""} />
        </div>
        <div className="mt-3">
          <Field label="Old balance when added (Rs)" name="openingBalance" type="number" defaultValue={c?.openingBalance ?? 0} />
        </div>
      </details>
      <div>
        <label htmlFor="notes" className="label">Notes</label>
        <textarea id="notes" name="notes" defaultValue={c?.notes} rows={2} className="input h-auto py-2" />
      </div>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="active" defaultChecked={c?.active ?? true} className="size-5" /> Active (shows on route)
      </label>
      {state?.error && <p className="text-sm font-medium text-red-700" role="alert">{state.error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Saving…" : "Save customer"}</button>
    </form>
  );
}

function Field({ label, name, ...rest }: { label: string; name: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={name} className="label">{label}</label>
      <input id={name} name={name} className="input" {...rest} />
    </div>
  );
}
