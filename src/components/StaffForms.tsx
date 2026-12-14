"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { addStaffMoney, approveAttendance, giveStaffLogin, markAttendance, markMyAttendance, saveStaff } from "@/app/staff-actions";
import { JOBS, accessForJob } from "@/lib/jobs";
import type { Staff } from "@/db/schema";

const STATUSES = [
  { s: "P", label: "Present", on: "bg-green-600 text-white border-green-600" },
  { s: "A", label: "Absent", on: "bg-red-600 text-white border-red-600" },
  { s: "H", label: "Half", on: "bg-amber-500 text-white border-amber-500" },
  { s: "L", label: "Leave", on: "bg-sky-600 text-white border-sky-600" },
  { s: "O", label: "Off", on: "bg-slate-600 text-white border-slate-600" },
];

/**
 * One row of attendance buttons for a staff member on a day (owner / manager). Tap again to clear.
 * If the staff member marked it himself, it waits: Approve keeps it, or tap another status.
 */
export function AttendanceButtons({ staffId, date, status, waiting = false, by = "", canApprove = true, locked = false }: { staffId: number; date: string; status: string; waiting?: boolean; by?: string; canApprove?: boolean; locked?: boolean }) {
  const [cur, setCur] = useState(status);
  const [wait, setWait] = useState(waiting);
  const [pending, start] = useTransition();
  const set = (s: string) => {
    if (locked || (wait && !canApprove)) return;
    const next = cur === s && !wait ? "" : s;
    const prev = cur, prevWait = wait;
    setCur(next); setWait(false);
    start(async () => { try { await markAttendance(staffId, date, next); } catch { setCur(prev); setWait(prevWait); } });
  };
  const approve = () => {
    setWait(false);
    start(async () => { try { await approveAttendance(staffId, date); } catch { setWait(true); } });
  };
  return (
    <div className="space-y-1.5">
    {wait && (
      <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
        <span>⏳ Marked <b>{STATUSES.find((x) => x.s === cur)?.label}</b>{by ? ` by ${by}` : ""}: waiting for {canApprove ? "your" : "the owner's"} approval</span>
        {canApprove && <button type="button" onClick={approve} className="h-8 shrink-0 rounded-lg bg-green-600 px-3 font-semibold text-white">Approve</button>}
      </div>
    )}
    <div className="grid grid-cols-5 gap-1.5" aria-busy={pending}>
      {STATUSES.map((x) => (
        <button key={x.s} type="button" onClick={() => set(x.s)} aria-pressed={cur === x.s} disabled={locked || (wait && !canApprove)}
          className={`h-10 disabled:cursor-not-allowed rounded-lg border text-xs font-semibold transition ${cur === x.s ? `${x.on} ${wait ? "opacity-60" : ""}` : "border-slate-300 bg-white text-slate-700"}`}>
          {x.label}
        </button>
      ))}
    </div>
    </div>
  );
}

/** Staff member's own buttons for today. */
export function MyAttendanceButtons({ status, approved }: { status: string; approved: boolean }) {
  const [cur, setCur] = useState(status);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const set = (s: string) => {
    if (approved) return;
    const prev = cur;
    setCur(s); setErr("");
    start(async () => { try { await markMyAttendance(s); } catch (e) { setCur(prev); setErr((e as Error).message); } });
  };
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-5 gap-1.5" aria-busy={pending}>
        {STATUSES.map((x) => (
          <button key={x.s} type="button" onClick={() => set(x.s)} aria-pressed={cur === x.s} disabled={approved}
            className={`h-14 rounded-xl border text-sm font-semibold transition disabled:cursor-not-allowed ${cur === x.s ? x.on : "border-slate-300 bg-white text-slate-700"} ${approved && cur !== x.s ? "opacity-40" : ""}`}>
            {x.label}
          </button>
        ))}
      </div>
      {cur && !err && (
        <p role="status" className={`rounded-lg px-3 py-2 text-sm font-semibold ${approved ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-900"}`}>
          {approved ? "✓ Approved by the owner" : "⏳ Sent. Waiting for the owner's approval (you can still change it)"}
        </p>
      )}
      {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
    </div>
  );
}

/** Owner: give an existing staff member an app login. What it can do comes from the job. */
export function StaffLoginForm({ staffId, job }: { staffId: number; job: string }) {
  const [state, action, pending] = useActionState(giveStaffLogin, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="staffId" value={staffId} />
      <p className="text-sm text-slate-600">Job <b>{job}</b>: the login can do <b>{accessForJob(job)}</b>. Attendance waits for your approval.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Username" name="username" autoCapitalize="none" autoComplete="off" required />
        <Field label="Password" name="password" type="text" autoComplete="new-password" minLength={6} required />
      </div>
      {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Give login"}</button>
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

export function StaffForm({ staff }: { staff?: Staff }) {
  const [state, action, pending] = useActionState(saveStaff, undefined);
  const ref = useRef<HTMLFormElement>(null);
  const [job, setJob] = useState(staff?.job ?? "Rider");
  useEffect(() => { if (state?.ok && !staff) { ref.current?.reset(); setJob("Rider"); } }, [state, staff]);
  return (
    <form ref={ref} action={action} className="card space-y-3 p-4">
      <h2 className="font-semibold">{staff ? "Edit details" : "Add staff member"}</h2>
      <p className="text-xs text-slate-600">Riders, managers, helpers: everyone is staff. The job decides what their app login can do.</p>
      {staff && <input type="hidden" name="id" value={staff.id} />}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name" name="name" defaultValue={staff?.name} required />
        <div>
          <label htmlFor="job" className="label">Job</label>
          <select id="job" name="job" className="input" value={job} onChange={(e) => setJob(e.target.value)}>
            {JOBS.map((j) => <option key={j.job} value={j.job}>{j.job}</option>)}
            {!JOBS.some((j) => j.job === job) && <option value={job}>{job}</option>}
          </select>
        </div>
        <Field label="Monthly salary (Rs)" name="salary" type="number" min={0} defaultValue={staff?.salary ?? ""} required />
        <Field label="Phone" name="phone" defaultValue={staff?.phone ? `0${staff.phone.slice(2)}` : ""} inputMode="tel" placeholder="0300-1234567" />
        <Field label="Joining date" name="joinDate" type="date" defaultValue={staff?.joinDate ?? ""} />
        <Field label="Notes" name="notes" defaultValue={staff?.notes} placeholder="CNIC, address…" />
      </div>
      <p className="rounded-lg bg-aqua-soft px-3 py-2 text-xs text-ocean">App login for a {job}: <b>{accessForJob(job)}</b>{staff ? "" : ". Leave the login empty if he doesn't use the app."}</p>
      {!staff && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Login username (optional)" name="username" autoCapitalize="none" autoComplete="off" />
          <Field label="Login password" name="password" type="text" autoComplete="new-password" />
        </div>
      )}
      {state?.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
      {state?.ok && <p className="text-sm text-green-700" role="status">Saved.</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Saving…" : staff ? "Save" : "Add staff"}</button>
    </form>
  );
}

const KINDS = [
  { k: "advance", label: "Advance (cut from salary)" },
  { k: "loan", label: "Loan given" },
  { k: "repay", label: "Loan repayment (cut from salary)" },
  { k: "bonus", label: "Bonus" },
  { k: "deduction", label: "Deduction (fine / damage)" },
  { k: "salary", label: "Salary paid" },
];

export function MoneyForm({ staffId, today, month }: { staffId: number; today: string; month: string }) {
  const [state, action, pending] = useActionState(addStaffMoney, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="card space-y-3 p-4">
      <h2 className="font-semibold">Add advance, loan or payment</h2>
      <input type="hidden" name="staffId" value={staffId} />
      <div>
        <label htmlFor="kind" className="label">Type</label>
        <select id="kind" name="kind" className="input" defaultValue="advance">
          {KINDS.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (Rs)" name="amount" type="number" min={1} required inputMode="numeric" />
        <Field label="Date" name="date" type="date" defaultValue={today} max={today} required />
        <Field label="For salary month" name="month" type="month" defaultValue={month} />
        <Field label="Note" name="note" placeholder="optional" />
      </div>
      {state?.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
      {state?.ok && <p className="text-sm text-green-700" role="status">Saved.</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}
