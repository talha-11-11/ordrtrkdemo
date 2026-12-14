"use client";

import { useState, useTransition } from "react";
import { markDeliveryMessage } from "@/app/actions";
import { waLink } from "@/lib/messages";
import { ChatIcon, CheckIcon } from "./icons";

type Msg = "pending" | "sent" | "skip";
type Row = { customerId: number; name: string; area: string; phone: string; bottles: number; amount: number; cash: number; by: string; msg: Msg; text: string };

const rs = (n: number) => `Rs ${n.toLocaleString("en-US")}`;

export default function DeliveryMessages({ date, rows }: { date: string; rows: Row[] }) {
  const [state, setState] = useState<Record<number, Msg>>(() => Object.fromEntries(rows.map((r) => [r.customerId, r.msg])));
  const [, start] = useTransition();
  const [open, setOpen] = useState<number | null>(null);

  const waiting = rows.filter((r) => state[r.customerId] === "pending");
  const sent = rows.filter((r) => state[r.customerId] === "sent").length;

  // WhatsApp must open inside the tap itself; the "sent" mark is saved right after.
  const send = (r: Row) => {
    window.open(waLink(r.phone, r.text), "_blank", "noopener");
    setState((s) => ({ ...s, [r.customerId]: "sent" }));
    start(async () => {
      try { await markDeliveryMessage(r.customerId, date, "sent"); }
      catch { setState((s) => ({ ...s, [r.customerId]: r.msg })); }
    });
  };
  const unmark = (r: Row) => {
    setState((s) => ({ ...s, [r.customerId]: "pending" }));
    start(async () => { await markDeliveryMessage(r.customerId, date, "pending"); });
  };

  return (
    <div className="space-y-3">
      <section className="brand-gradient flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-white">
        <div>
          <p className="text-sm text-sky-100">{rows.length} deliveries</p>
          <p className="text-xl font-extrabold">{sent} sent · {waiting.length} to send</p>
        </div>
        {waiting.length > 0 ? (
          <button onClick={() => send(waiting[0])} className="flex h-12 items-center gap-2 rounded-xl bg-white px-4 font-bold text-ocean shadow">
            <ChatIcon className="size-5" /> Send next: {waiting[0].name}
          </button>
        ) : <span className="flex items-center gap-1 rounded-xl bg-white/20 px-3 py-2 font-semibold"><CheckIcon /> All sent</span>}
      </section>
      <p className="text-xs text-slate-600">Tap <b>Send next</b>, press send in WhatsApp, come back and tap it again for the next customer.</p>

      <ul className="space-y-2">
        {rows.map((r, i) => {
          const st = state[r.customerId];
          const newArea = i === 0 || rows[i - 1].area !== r.area;
          return (
            <li key={r.customerId}>
              {newArea && r.area && <h2 className="mb-2 mt-3 rounded-lg bg-brand/10 px-3 py-1.5 text-sm font-bold text-brand-dark">📍 {r.area}</h2>}
              <div className={`card space-y-2 p-3 ${st === "sent" ? "opacity-70" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{r.name}</p>
                    <p className="text-xs text-slate-600">
                      {r.bottles} {r.bottles === 1 ? "bottle" : "bottles"} · {rs(r.amount)}{r.cash ? ` · cash ${rs(r.cash)}` : ""}{r.by ? ` · by ${r.by}` : ""}
                    </p>
                  </div>
                  {st === "sent" ? (
                    <button onClick={() => unmark(r)} title="Tap to mark as not sent"
                      className="flex shrink-0 items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800"><CheckIcon /> Sent</button>
                  ) : st === "skip" ? (
                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">Entered later</span>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <button onClick={() => send(r)} disabled={!r.phone}
                    className={`${st === "pending" ? "btn-primary" : "btn-outline"} h-10 flex-1`}>
                    <ChatIcon className="size-4" /> {!r.phone ? "No phone number" : st === "pending" ? "Send WhatsApp" : "Send again"}
                  </button>
                  <button onClick={() => setOpen(open === r.customerId ? null : r.customerId)} className="btn-outline h-10 px-3 text-xs" aria-expanded={open === r.customerId}>
                    Message
                  </button>
                </div>
                {open === r.customerId && <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-2 font-sans text-xs text-slate-700">{r.text}</pre>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
