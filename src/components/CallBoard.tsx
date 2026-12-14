"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { assignCall, cancelCall, newCall, releaseCall, takeCall } from "@/app/call-actions";
import { saveDelivery } from "@/app/actions";
import type { Board, BoardCall } from "@/lib/calls";
import { PRODUCTS, ZERO, itemsText, totalQty, type Qty } from "@/lib/products";
import { Stepper } from "./RouteList";

type Me = { id: number; name: string; role: string; office: boolean };
type Cust = { id: number; name: string; society: string; address: string; landmark: string; phone: string; balance: number };

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;
const STEP: Record<string, number> = { b15: 6, b05: 12 };

function ago(iso: string, now: number) {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m ago`;
}
const tel = (p: string) => (p ? `tel:+${p}` : undefined);
const wa = (p: string) => (p ? `https://wa.me/${p}` : undefined);
const mapLink = (c: { address: string; society: string; landmark: string }) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([c.address, c.landmark, c.society].filter(Boolean).join(", "))}`;

/** A short beep + vibration when a new order arrives (riders keep the board open). */
function ping() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx(); const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.15; o.connect(g); g.connect(ctx.destination); o.start();
    setTimeout(() => { o.stop(); ctx.close(); }, 350);
  } catch { /* sound not allowed yet */ }
}

export default function CallBoard({ initial, customers, areas, business, me }: { initial: Board; customers: Cust[]; areas: string[]; business: string; me: Me }) {
  const [board, setBoard] = useState(initial);
  const [now, setNow] = useState(() => Date.parse(initial.now));
  const [toast, setToast] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [live, setLive] = useState(true);
  const lastOpen = useRef(new Set(initial.calls.filter((c) => c.status === "open").map((c) => c.id)));

  const flash = useCallback((m: string) => { setToast(m); setTimeout(() => setToast(""), 3000); }, []);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/calls", { cache: "no-store" });
      if (!r.ok) { setLive(false); return; }
      const b = (await r.json()) as Board;
      const open = b.calls.filter((c) => c.status === "open");
      if (open.some((c) => !lastOpen.current.has(c.id) && c.createdBy !== me.name)) ping();
      lastOpen.current = new Set(open.map((c) => c.id));
      setBoard(b); setNow(Date.parse(b.now)); setLive(true);
    } catch { setLive(false); }
  }, [me.name]);

  useEffect(() => {
    const t = setInterval(refresh, 5000);
    const tick = setInterval(() => setNow((n) => n + 15000), 15000);
    const onVis = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(t); clearInterval(tick); document.removeEventListener("visibilitychange", onVis); };
  }, [refresh]);

  const open = board.calls.filter((c) => c.status === "open").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const going = board.calls.filter((c) => c.status === "going").sort((a, b) => (a.riderId === me.id ? -1 : 0) - (b.riderId === me.id ? -1 : 0));
  const dayStart = Date.parse(`${board.today}T00:00:00+05:00`);
  const doneToday = board.calls.filter((c) => c.status === "delivered" && c.deliveredAt && Date.parse(c.deliveredAt) >= dayStart)
    .sort((a, b) => (b.deliveredAt ?? "").localeCompare(a.deliveredAt ?? ""));
  const isRider = me.role === "rider";
  const myGoing = going.filter((c) => c.riderId === me.id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Calls &amp; orders</h1>
          <p className="flex items-center gap-1.5 text-xs text-slate-600">
            <span className={`inline-block size-2 rounded-full ${live ? "animate-pulse bg-green-500" : "bg-red-500"}`} aria-hidden="true" />
            {live ? "Live · updates every 5 seconds" : "Offline · retrying…"}
          </p>
        </div>
        <button className="btn-primary" onClick={() => setFormOpen((v) => !v)} aria-expanded={formOpen}>
          {formOpen ? "Close" : isRider ? "+ I'm nearby, I'll deliver" : "+ New call / order"}
        </button>
      </div>

      {formOpen && <NewOrder customers={customers} areas={areas} me={me} onSaved={(m) => { setFormOpen(false); flash(m); refresh(); }} />}

      {/* Who is going where */}
      <section aria-label="Riders" className="card p-3">
        <h2 className="mb-2 text-sm font-bold text-slate-700">Riders right now</h2>
        {board.riders.length === 0 && <p className="text-sm text-slate-500">No rider logins yet. Add them in Settings → Logins.</p>}
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {board.riders.map((r) => (
            <li key={r.id} className={`rounded-xl border p-2.5 text-sm ${r.going.length ? "border-amber-300 bg-amber-50" : "border-green-200 bg-green-50"}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">🛵 {r.name}{r.id === me.id ? " (you)" : ""}</span>
                <span className="text-xs text-slate-600">{r.doneToday} done today</span>
              </div>
              {r.going.length ? r.going.map((g) => (
                <p key={g.callId} className="mt-1 truncate text-xs text-amber-900">
                  Going to <b>{g.name}</b> · {g.where || "—"} · {ago(g.since, now)}
                </p>
              )) : <p className="mt-1 text-xs font-semibold text-green-800">Free</p>}
            </li>
          ))}
        </ul>
      </section>

      {isRider && myGoing.length > 0 && (
        <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">
          You are going to {myGoing.map((c) => c.name).join(", ")}. Tap <b>Delivered</b> when done, or <b>Can&apos;t go</b> to free it for others.
        </p>
      )}

      <Section title="Waiting for a rider" count={open.length} tone="bg-red-600" empty="No waiting orders. New calls appear here.">
        {open.map((c) => <CallCard key={c.id} c={c} me={me} now={now} riders={board.riders} onMsg={flash} onChange={refresh} />)}
      </Section>

      <Section title="On the way" count={going.length} tone="bg-amber-500" empty="Nobody is on the way right now.">
        {going.map((c) => <CallCard key={c.id} c={c} me={me} now={now} riders={board.riders} onMsg={flash} onChange={refresh} />)}
      </Section>

      <Section title="Delivered today" count={doneToday.length} tone="bg-green-600" empty="Nothing delivered from calls yet today.">
        {doneToday.map((c) => (
          <li key={c.id} className="card flex items-center justify-between gap-2 p-3 text-sm">
            <span className="min-w-0">
              <span className="block truncate font-semibold">{c.name} <span className="font-normal text-slate-500">· {c.society}</span></span>
              <span className="block truncate text-xs text-slate-600">{itemsText(c)} · by {c.riderName} · {c.deliveredAt ? ago(c.deliveredAt, now) : ""}</span>
            </span>
            <span className="shrink-0 text-right">
              <b>{rs(c.amount)}</b>
              {c.cash > 0 && <span className="block text-xs text-green-700">cash {rs(c.cash)}</span>}
            </span>
          </li>
        ))}
      </Section>

      <p className="pb-2 text-center text-xs text-slate-500">{business} · on-call delivery board</p>
      {toast && <div role="status" className="fixed inset-x-4 bottom-20 z-30 mx-auto max-w-md rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">{toast}</div>}
    </div>
  );
}

function Section({ title, count, tone, empty, children }: { title: string; count: number; tone: string; empty: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 text-base font-bold">
        {title} <span className={`rounded-full px-2 py-0.5 text-xs text-white ${tone}`}>{count}</span>
      </h2>
      {count === 0 ? <p className="card p-4 text-center text-sm text-slate-500">{empty}</p> : <ul className="grid gap-3 lg:grid-cols-2">{children}</ul>}
    </section>
  );
}

function CallCard({ c, me, now, riders, onMsg, onChange }: {
  c: BoardCall; me: Me; now: number; riders: Board["riders"]; onMsg: (m: string) => void; onChange: () => void;
}) {
  const [pending, start] = useTransition();
  const mine = c.status === "going" && c.riderId === me.id;
  const canDeliver = mine || (c.status === "going" && me.office);
  const run = (fn: () => Promise<{ ok?: true; error?: string }>, okMsg: string) =>
    start(async () => {
      try {
        const r = await fn();
        onMsg(r.error ?? okMsg);
      } catch (e) { onMsg(e instanceof Error ? e.message : "Not saved. Check internet."); }
      onChange();
    });
  const ordered = { std: c.std, disp: c.disp, b15: c.b15, b05: c.b05 };
  const est = PRODUCTS.reduce((n, p) => n + ordered[p.key] * c.price[p.key], 0);

  return (
    <li className={`card min-w-0 space-y-3 p-4 ${mine ? "border-amber-400 ring-2 ring-amber-300" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{c.name}</p>
          <p className="text-sm text-slate-700">{[c.address, c.society].filter(Boolean).join(", ") || "—"}</p>
          {c.landmark && <p className="text-xs text-slate-600">📍 {c.landmark}</p>}
          <p className="mt-1 text-xs text-slate-600">
            {c.source === "whatsapp" ? "💬 WhatsApp" : c.source === "rider" ? "🛵 Rider" : "📞 Call"} · {ago(c.createdAt, now)} · by {c.createdBy}
            {c.balance > 0 && <> · <b className="text-red-700">owes {rs(c.balance)}</b></>}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-aqua-soft px-2.5 py-1 text-xs font-bold text-brand-ink">#{c.id}</span>
      </div>
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm"><b>{itemsText(ordered, true)}</b> · about {rs(est)}{c.note && <span className="block text-xs text-slate-600">Note: {c.note}</span>}</p>
      <div className="flex flex-wrap gap-2">
        {c.phone && <a href={tel(c.phone)} className="btn-outline h-9 px-3 text-sm">📞 Call</a>}
        {c.phone && <a href={wa(c.phone)} target="_blank" rel="noopener" className="btn-outline h-9 px-3 text-sm">💬 WhatsApp</a>}
        <a href={mapLink(c)} target="_blank" rel="noopener" className="btn-outline h-9 px-3 text-sm">🗺️ Map</a>
      </div>

      {c.status === "open" && (
        <>
          <button className="btn-primary h-12 w-full text-base" disabled={pending} onClick={() => run(() => takeCall(c.id), `You are going to ${c.name}. Other riders can see it.`)}>
            {pending ? "Saving…" : "🛵 I'm going"}
          </button>
          {me.office && <OfficeTools c={c} riders={riders} pending={pending} run={run} />}
        </>
      )}

      {c.status === "going" && !canDeliver && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">🛵 {c.riderName} is going · {c.takenAt ? ago(c.takenAt, now) : ""}</p>
      )}

      {c.status === "going" && canDeliver && (
        <>
          {!mine && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">🛵 {c.riderName} is going · {c.takenAt ? ago(c.takenAt, now) : ""}</p>}
          <DeliverPanel c={c} onMsg={onMsg} onChange={onChange} />
          <div className="flex flex-wrap gap-2">
            <button className="btn-outline h-9 flex-1 px-3 text-sm" disabled={pending} onClick={() => run(() => releaseCall(c.id), "Order is free again for other riders")}>Can&apos;t go</button>
            {me.office && <OfficeTools c={c} riders={riders} pending={pending} run={run} />}
          </div>
        </>
      )}
    </li>
  );
}

function OfficeTools({ c, riders, pending, run }: {
  c: BoardCall; riders: Board["riders"]; pending: boolean;
  run: (fn: () => Promise<{ ok?: true; error?: string }>, okMsg: string) => void;
}) {
  return (
    <div className="flex flex-1 flex-wrap items-center gap-2">
      <label htmlFor={`as-${c.id}`} className="sr-only">Send a rider</label>
      <select id={`as-${c.id}`} className="input h-9 min-w-0 flex-1 text-sm" defaultValue="" disabled={pending}
        onChange={(e) => { const id = Number(e.target.value); if (id) { const r = riders.find((x) => x.id === id); run(() => assignCall(c.id, id), `${r?.name ?? "Rider"} is sent`); e.target.value = ""; } }}>
        <option value="">{c.status === "going" ? "Send someone else…" : "Send a rider…"}</option>
        {riders.filter((r) => r.id !== c.riderId).map((r) => <option key={r.id} value={r.id}>{r.name}{r.going.length ? ` (busy · ${r.going.length})` : " (free)"}</option>)}
      </select>
      <button className="h-9 rounded-xl px-3 text-sm font-semibold text-red-700 hover:bg-red-50" disabled={pending}
        onClick={() => { if (confirm(`Cancel order #${c.id} for ${c.name}?`)) run(() => cancelCall(c.id), "Order cancelled"); }}>Cancel</button>
    </div>
  );
}

/** Rider at the door: what was actually given (starts with what was ordered) + cash. Saves a normal delivery. */
function DeliverPanel({ c, onMsg, onChange }: { c: BoardCall; onMsg: (m: string) => void; onChange: () => void }) {
  const [q, setQ] = useState<Qty>({ std: c.std, disp: c.disp, b15: c.b15, b05: c.b05 });
  const [cash, setCash] = useState("");
  const [pending, start] = useTransition();
  const amount = PRODUCTS.reduce((n, p) => n + q[p.key] * c.price[p.key], 0);
  const cashNum = Number(cash) || 0;
  const after = c.balance + amount - cashNum;
  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
  const save = () => start(async () => {
    try {
      await saveDelivery({ customerId: c.customerId, date: today, ...q, cash: cashNum || undefined, callId: c.id });
      onMsg(`Delivered to ${c.name} · ${rs(amount)}${cashNum ? ` · cash ${rs(cashNum)}` : ""}`);
    } catch (e) { onMsg(e instanceof Error ? e.message : "Not saved. Check internet and try again."); }
    onChange();
  });
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-3">
      {PRODUCTS.map((p) => (
        <Stepper key={p.key} label={p.label} price={c.price[p.key]} value={q[p.key]} step={STEP[p.key] ?? 1}
          onChange={(n) => setQ((o) => ({ ...o, [p.key]: n }))} />
      ))}
      <div className="flex flex-wrap gap-2">
        {[{ l: "No cash", v: "" }, { l: `This order · ${rs(amount)}`, v: String(amount) }, ...(c.balance > 0 ? [{ l: `Full · ${rs(c.balance + amount)}`, v: String(c.balance + amount) }] : [])].map((x) => (
          <button key={x.l} type="button" onClick={() => setCash(x.v)}
            className={`h-9 rounded-lg border px-3 text-xs font-semibold ${cash === x.v ? "border-leaf-ink bg-leaf-ink text-white" : "border-slate-300 bg-white text-slate-700"}`}>{x.l}</button>
        ))}
      </div>
      <label htmlFor={`cash-${c.id}`} className="sr-only">Cash received</label>
      <input id={`cash-${c.id}`} className="input" inputMode="numeric" placeholder="Cash received (Rs)" value={cash} onChange={(e) => setCash(e.target.value.replace(/\D/g, "").slice(0, 8))} />
      <p className="text-xs text-slate-700">Bill {rs(amount)}{cashNum ? ` − cash ${rs(cashNum)}` : ""} → <b className={after > 0 ? "text-red-700" : "text-green-700"}>{after > 0 ? `balance ${rs(after)}` : after < 0 ? `advance ${rs(-after)}` : "all clear"}</b></p>
      <button className="btn-primary h-12 w-full text-base" disabled={pending || totalQty(q) === 0} onClick={save}>
        {pending ? "Saving…" : `✓ Delivered · ${rs(amount)}`}
      </button>
    </div>
  );
}

function NewOrder({ customers, areas, me, onSaved }: { customers: Cust[]; areas: string[]; me: Me; onSaved: (m: string) => void }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Cust | null>(null);
  const [fresh, setFresh] = useState({ name: "", phone: "", society: "", address: "", landmark: "" });
  const [items, setItems] = useState<Qty>({ ...ZERO, std: 1 });
  const [source, setSource] = useState<"call" | "whatsapp">("call");
  const [note, setNote] = useState("");
  const [goNow, setGoNow] = useState(me.role === "rider");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    const digits = t.replace(/\D/g, "").replace(/^0/, "");
    return customers.filter((c) => `${c.name} ${c.society} ${c.address}`.toLowerCase().includes(t) || (digits.length >= 3 && c.phone.includes(digits))).slice(0, 8);
  }, [q, customers]);
  const isNew = !picked;
  const save = () => start(async () => {
    setErr("");
    const r = await newCall({
      ...(picked ? { customerId: picked.id } : { ...fresh, phone: fresh.phone || (/^\d{10,12}$/.test(q.replace(/\D/g, "")) ? q : "") }),
      ...items, note, source, goNow,
    });
    if (r.error) { setErr(r.error); return; }
    onSaved(goNow ? "Saved. Other riders can see you are going." : "Order saved. Riders can see it now.");
  });

  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-semibold">{me.role === "rider" ? "Customer called me / I'm nearby" : "New call or WhatsApp order"}</h2>
      {!picked ? (
        <div>
          <label htmlFor="call-q" className="label">Customer (name, phone or house)</label>
          <input id="call-q" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type to search, or fill new caller below" autoComplete="off" />
          {list.length > 0 && (
            <ul className="mt-1 max-h-64 divide-y divide-slate-100 overflow-auto rounded-xl border border-slate-200">
              {list.map((c) => (
                <li key={c.id}>
                  <button type="button" className="w-full px-3 py-2 text-left hover:bg-sky-50" onClick={() => { setPicked(c); setQ(""); }}>
                    <span className="block font-semibold">{c.name}</span>
                    <span className="block text-xs text-slate-600">{c.society}{c.address ? ` · ${c.address}` : ""}{c.balance > 0 ? ` · owes ${rs(c.balance)}` : ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-brand bg-sky-50 px-3 py-2">
          <span className="min-w-0"><span className="block truncate font-semibold">{picked.name}</span>
            <span className="block truncate text-xs text-slate-600">{picked.society}{picked.address ? ` · ${picked.address}` : ""}</span></span>
          <button type="button" className="text-sm font-semibold text-brand" onClick={() => setPicked(null)}>Change</button>
        </div>
      )}
      {isNew && (
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
          <p className="col-span-2 text-xs font-semibold text-slate-600">New caller (saved as a customer)</p>
          <input aria-label="Name" className="input" placeholder="Name" value={fresh.name} onChange={(e) => setFresh({ ...fresh, name: e.target.value })} />
          <input aria-label="Phone" className="input" inputMode="tel" placeholder="Phone 03xx" value={fresh.phone} onChange={(e) => setFresh({ ...fresh, phone: e.target.value })} />
          <input aria-label="Area" className="input" list="areas" placeholder="Area / block" value={fresh.society} onChange={(e) => setFresh({ ...fresh, society: e.target.value })} />
          <input aria-label="House / street" className="input" placeholder="House # / street" value={fresh.address} onChange={(e) => setFresh({ ...fresh, address: e.target.value })} />
          <input aria-label="Landmark" className="input col-span-2" placeholder="Landmark (near masjid, shop…)" value={fresh.landmark} onChange={(e) => setFresh({ ...fresh, landmark: e.target.value })} />
          <datalist id="areas">{areas.map((a) => <option key={a} value={a} />)}</datalist>
        </div>
      )}
      <div className="space-y-2">
        {PRODUCTS.map((p) => (
          <Stepper key={p.key} label={p.label} price={-1} value={items[p.key]} step={STEP[p.key] ?? 1}
            onChange={(n) => setItems((o) => ({ ...o, [p.key]: n }))} />
        ))}
      </div>
      {me.role !== "rider" && (
        <div className="flex gap-2">
          {(["call", "whatsapp"] as const).map((s) => (
            <button key={s} type="button" onClick={() => setSource(s)} className={`h-9 flex-1 rounded-lg border text-sm font-semibold ${source === s ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-700"}`}>
              {s === "call" ? "📞 Phone call" : "💬 WhatsApp"}
            </button>
          ))}
        </div>
      )}
      <input aria-label="Note" className="input" placeholder="Note (optional): e.g. ring the bell twice, 2nd floor" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      {me.role === "rider" && (
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="size-5" checked={goNow} onChange={(e) => setGoNow(e.target.checked)} /> I&apos;m going myself (others will see it)
        </label>
      )}
      {err && <p className="text-sm text-red-700" role="alert">{err}</p>}
      <button className="btn-primary h-12 w-full text-base" disabled={pending || totalQty(items) === 0} onClick={save}>
        {pending ? "Saving…" : goNow ? "🛵 Save · I'm going" : "Save order · tell riders"}
      </button>
    </section>
  );
}
