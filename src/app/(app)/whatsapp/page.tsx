import { desc } from "drizzle-orm";
import QRCode from "qrcode";
import { db, schema } from "@/db";
import { getSettings } from "@/lib/data";
import { itemsText } from "@/lib/products";
import { pageUser } from "@/lib/session";
import AutoRefresh from "@/components/AutoRefresh";
import { readerSeen } from "@/lib/wa-live";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = {
  connected: "Connected: reading the order group",
  qr: "Waiting: scan this QR code with the spare phone",
  connecting: "Connecting…",
  no_group: "Linked, but the order group was not found",
  logged_out: "Logged out: start the reader again and scan a new QR code",
};

export default async function WhatsAppPage() {
  await pageUser("owner");
  const [s, log] = await Promise.all([
    getSettings(),
    db.select().from(schema.waMessages).orderBy(desc(schema.waMessages.createdAt)).limit(50),
  ]);
  const seen = readerSeen(s.waSeenAt);
  const fresh = seen && Date.now() - seen.getTime() < 3 * 60_000;
  const state = !s.waStatus ? "never" : !fresh && s.waStatus !== "logged_out" ? "offline" : s.waStatus;
  const qrSvg = state === "qr" && s.waQr ? await QRCode.toString(s.waQr, { type: "svg", margin: 1, width: 260 }) : null;
  const groups = s.waGroups ? s.waGroups.split("\n").filter(Boolean) : [];
  const fmt = (d: Date) => d.toLocaleString("en-PK", { timeZone: "Asia/Karachi", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const badge: Record<string, string> = { order: "bg-green-100 text-green-800", check: "bg-violet-100 text-violet-800", ignored: "bg-slate-100 text-slate-600", done: "bg-sky-100 text-sky-800" };

  return (
    <div className="space-y-4 lg:max-w-4xl">
      <AutoRefresh seconds={state === "qr" || state === "connecting" ? 4 : 15} />
      <div className="flex items-center justify-between gap-2"><h1 className="text-2xl font-bold">WhatsApp order group</h1><a href="/calls" className="btn-outline">← Orders</a></div>

      <section className="card space-y-3 p-4">
        <p className={`flex items-center gap-2 font-semibold ${state === "connected" ? "text-green-700" : "text-slate-800"}`}>
          <span className={`inline-block size-2.5 rounded-full ${state === "connected" ? "bg-green-500" : state === "qr" ? "bg-amber-500" : "bg-slate-400"}`} aria-hidden="true" />
          {state === "never" ? "Not set up yet" : state === "offline" ? "Reader is not running on the laptop" : STATUS[state] ?? state}
        </p>
        {s.waGroup && state === "connected" && <p className="text-sm">Group: <b>{s.waGroup}</b>{s.waPhone && <> · linked phone +{s.waPhone}</>}</p>}
        {seen && <p className="text-xs text-slate-500">Last heard from the reader: {fmt(seen)}</p>}
        {qrSvg && (
          <div className="space-y-2">
            <div className="w-fit rounded-xl border border-slate-200 bg-white p-2" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <p className="text-sm text-slate-700">On the spare phone: WhatsApp → ⋮ / Settings → <b>Linked devices</b> → <b>Link a device</b> → scan.</p>
          </div>
        )}
        {state === "no_group" && groups.length > 0 && (
          <div className="text-sm">
            <p>The linked phone is in these groups. Put the exact name of the order group in the reader&apos;s <code>WA_GROUP_NAME</code>:</p>
            <ul className="mt-1 list-disc pl-5">{groups.map((g) => <li key={g}>{g}</li>)}</ul>
          </div>
        )}
      </section>

      <section className="card space-y-2 p-4 text-sm">
        <h2 className="font-semibold">How it works</h2>
        <ol className="list-decimal space-y-1 pl-5 text-slate-700">
          <li>A spare WhatsApp number (not the main business number) is added to the order group.</li>
          <li>The reader on the laptop is linked to that phone like WhatsApp Web (scan the QR above once).</li>
          <li>Every new message in that one group is read. Orders go straight onto the Orders screen and riders get a beep and notification.</li>
          <li>If the customer isn&apos;t known yet, the order is still made and the caller is added as a new customer (marked “new”) for the office to complete.</li>
          <li>Messages that aren&apos;t orders (greetings, “ok”, “delivered”) are skipped.</li>
          <li>The reader never sends anything and ignores all other chats.</li>
        </ol>
      </section>

      <section className="card p-4">
        <h2 className="mb-2 font-semibold">Last messages read ({log.length})</h2>
        {log.length === 0 ? <p className="text-sm text-slate-500">Nothing yet.</p> : (
          <ul className="divide-y divide-slate-100">
            {log.map((m) => (
              <li key={m.id} className="flex items-start gap-3 py-2 text-sm">
                <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${badge[m.status] ?? badge.ignored}`}>{m.status === "order" ? "Order" : m.status === "check" ? "To check" : m.status === "done" ? "Done" : "Not an order"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block">“{m.text}”</span>
                  <span className="block text-xs text-slate-500">{[m.source === "paste" ? "Pasted" : m.chat, m.fromName || (m.fromPhone ? `+${m.fromPhone}` : ""), fmt(m.createdAt), m.status !== "ignored" ? itemsText(m) : ""].filter(Boolean).join(" · ")}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
