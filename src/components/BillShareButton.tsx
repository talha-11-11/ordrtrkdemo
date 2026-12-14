"use client";

import { useRef, useState } from "react";
import { markBillSent } from "@/app/actions";
import { waLink } from "@/lib/messages";
import { ChatIcon } from "./icons";

/**
 * Sends the bill as a PDF FILE (not a link).
 * Phone: opens the share menu with the PDF attached + caption -> pick WhatsApp -> pick the customer.
 * Laptop without file sharing: downloads the PDF and opens the customer's WhatsApp chat to attach it.
 */
export default function BillShareButton({ billId, phone, customerName, caption, fileName, sent }: {
  billId: number; phone: string; customerName: string; caption: string; fileName: string; sent: boolean;
}) {
  const [done, setDone] = useState(sent);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [hint, setHint] = useState("");
  const file = useRef<File | null>(null);

  const markSent = () => { setDone(true); markBillSent(billId).catch(() => setDone(sent)); };

  const getFile = async () => {
    if (file.current) return file.current;
    const r = await fetch(`/api/bills/${billId}/pdf`, { cache: "no-store" });
    if (!r.ok) throw new Error("pdf");
    const blob = await r.blob();
    file.current = new File([blob], fileName.replace(/[\\/:*?"<>|]/g, "-"), { type: "application/pdf" });
    return file.current;
  };

  const share = async (f: File) => {
    await navigator.share({ files: [f], text: caption, title: fileName });
    markSent();
    setHint("");
    setState("idle");
  };

  const onClick = async () => {
    try {
      if (state === "ready" && file.current) return await share(file.current);
      setState("loading");
      const f = await getFile();
      if (navigator.canShare?.({ files: [f] })) {
        try {
          await share(f);
        } catch (e) {
          // The PDF took a moment to load and the browser wants a fresh tap
          if ((e as Error).name === "NotAllowedError") { setState("ready"); setHint("PDF ready. Tap again to share."); }
          else setState("idle"); // user closed the share menu
        }
        return;
      }
      // Laptop fallback: download the PDF, then open the customer's chat with the caption
      const url = URL.createObjectURL(f);
      const a = document.createElement("a");
      a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      window.open(waLink(phone, caption), "_blank", "noopener");
      setHint(`PDF downloaded. Attach it in ${customerName}'s WhatsApp chat.`);
      markSent();
      setState("idle");
    } catch {
      setState("error");
      setHint("Couldn't load the PDF. Check internet and try again.");
    }
  };

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <button type="button" onClick={onClick} disabled={state === "loading"}
        className={`inline-flex h-9 items-center gap-1 rounded-lg px-3 text-xs font-semibold ${state === "ready" ? "bg-leaf-ink text-white" : done ? "border border-slate-300 bg-white text-slate-700" : "bg-brand text-white"}`}>
        <ChatIcon className="size-4" />
        {state === "loading" ? "Loading…" : state === "ready" ? "Share PDF" : done ? "Send again" : "Send PDF"}
      </button>
      {hint && <p className="max-w-[12rem] text-right text-[11px] text-slate-600" role="status">{hint}</p>}
    </div>
  );
}
