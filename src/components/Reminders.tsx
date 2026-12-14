"use client";

import { useEffect, useState } from "react";

type State = "loading" | "unsupported" | "denied" | "off" | "on";

function urlB64ToUint8(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** "Turn on morning reminders" for this phone/laptop. */
export default function Reminders() {
  const [state, setState] = useState<State>("loading");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState("unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  const turnOn = async () => {
    setBusy(true); setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const { publicKey } = await (await fetch("/api/push/subscribe")).json();
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8(publicKey) });
      const r = await fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub) });
      if (!r.ok) throw new Error();
      setState("on");
      setMsg("Reminders are on for this phone.");
    } catch {
      setMsg("Couldn't turn on reminders. Check internet and try again.");
    } finally { setBusy(false); }
  };

  const turnOff = async () => {
    setBusy(true); setMsg("");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setState("off");
    } finally { setBusy(false); }
  };

  const test = async () => {
    setBusy(true); setMsg("");
    try {
      const r = await (await fetch("/api/push/test", { method: "POST" })).json();
      setMsg(r.sent ? "Test sent. It should appear in a few seconds." : "No phone is turned on for reminders yet.");
    } catch { setMsg("Couldn't send the test."); } finally { setBusy(false); }
  };

  return (
    <section className="card space-y-3 p-4">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-xl">🔔</span>
        <div>
          <h2 className="font-semibold">Morning delivery reminders</h2>
          <p className="text-sm text-slate-600">Every day at 8:30 AM this phone shows who is due today, with their colony.</p>
        </div>
      </div>
      {state === "on" && (
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-outline" onClick={test} disabled={busy}>Send test</button>
          <button className="btn-outline" onClick={turnOff} disabled={busy}>Turn off</button>
        </div>
      )}
      {state === "off" && <button className="btn-primary w-full" onClick={turnOn} disabled={busy}>{busy ? "Turning on…" : "Turn on reminders"}</button>}
      {state === "denied" && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Notifications are blocked. Open phone Settings → Apps → Blue Drop Water (or Chrome) → Notifications → Allow, then come back.</p>}
      {state === "unsupported" && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">This browser can&apos;t show reminders. Use the installed app on Android, or Chrome / Edge on a laptop.</p>}
      {state === "on" && <p className="text-sm font-medium text-green-700">✓ On for this phone</p>}
      {msg && <p className="text-sm text-slate-700" role="status">{msg}</p>}
    </section>
  );
}
