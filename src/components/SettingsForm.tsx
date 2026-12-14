"use client";

import { useActionState } from "react";
import { saveSettings } from "@/app/actions";
import type { Settings } from "@/db/schema";

function Field({ label, name, defaultValue, ...rest }: { label: string; name: string; defaultValue?: string | number } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={name} className="label">{label}</label>
      <input id={name} name={name} defaultValue={defaultValue} className="input" {...rest} />
    </div>
  );
}

export default function SettingsForm({ s }: { s: Settings }) {
  const [state, action, pending] = useActionState(saveSettings, undefined);
  return (
    <form action={action} className="card space-y-4 p-4">
      <h2 className="font-semibold">Business</h2>
      <Field label="Business name" name="businessName" defaultValue={s.businessName} required />
      <div className="grid grid-cols-2 gap-3">
        <Field label="19L Standard (Rs)" name="priceStd" type="number" min={0} defaultValue={s.priceStd} required />
        <Field label="19L Dispenser (Rs)" name="priceDisp" type="number" min={0} defaultValue={s.priceDisp} required />
        <Field label="1.5L bottle (Rs)" name="price15" type="number" min={0} defaultValue={s.price15} required />
        <Field label="500ml bottle (Rs)" name="price05" type="number" min={0} defaultValue={s.price05} required />
      </div>
      <p className="text-xs text-slate-600">A new price applies to new deliveries only. Old deliveries keep the price they were saved with.</p>
      <Field label="Your phone (on bills)" name="ownerPhone" defaultValue={s.ownerPhone ? `0${s.ownerPhone.slice(2)}` : ""} placeholder="0300-1234567" />

      <h2 className="pt-2 font-semibold">Payment accounts (on bills)</h2>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Easypaisa number" name="easypaisaNumber" defaultValue={s.easypaisaNumber} placeholder="0300-1234567" inputMode="tel" />
        <Field label="Easypaisa account name" name="easypaisaTitle" defaultValue={s.easypaisaTitle} />
      </div>
      <Field label="Bank name" name="bankName" defaultValue={s.bankName} placeholder="Meezan Bank" />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Bank account number" name="bankAccount" defaultValue={s.bankAccount} inputMode="numeric" />
        <Field label="Bank account title" name="bankTitle" defaultValue={s.bankTitle} />
      </div>
      <details className="rounded-xl bg-slate-50 p-3" open={!!(s.jazzcashNumber || s.paymentInfo)}>
        <summary className="cursor-pointer text-sm font-semibold text-slate-700">JazzCash / other (optional)</summary>
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="JazzCash number" name="jazzcashNumber" defaultValue={s.jazzcashNumber} placeholder="Leave empty if none" inputMode="tel" />
            <Field label="JazzCash account name" name="jazzcashTitle" defaultValue={s.jazzcashTitle} />
          </div>
          <Field label="Other payment note" name="paymentInfo" defaultValue={s.paymentInfo} placeholder="Optional" />
        </div>
      </details>
      <p className="text-xs text-slate-600">Only accounts that are filled in show on bills.</p>

      <h2 className="pt-2 font-semibold">Bill rules</h2>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Pay before (day of month)" name="payBeforeDay" type="number" min={1} max={28} defaultValue={s.payBeforeDay} />
        <Field label="Cash payers notify (WhatsApp)" name="cashNotifyPhone" defaultValue={s.cashNotifyPhone} placeholder="0300 1234567" />
      </div>
      <div>
        <label htmlFor="billNote" className="label">Note printed on every bill</label>
        <textarea id="billNote" name="billNote" defaultValue={s.billNote} rows={6} className="input h-auto py-2" />
      </div>

      {state?.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
      {state?.ok && <p className="text-sm text-green-700" role="status">Saved.</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Saving…" : "Save settings"}</button>
    </form>
  );
}
