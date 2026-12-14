"use client";

import { useEffect, useState } from "react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/**
 * "Install app" for laptops (Chrome / Edge) and Android. Shows only when the browser
 * offers installing, and hides once the app is installed or opened as the app.
 */
export default function InstallButton({ className = "" }: { className?: string }) {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(display-mode: standalone)").matches) { setInstalled(true); return; }
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as BIPEvent); };
    const onInstalled = () => { setInstalled(true); setEvt(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (installed || !evt) return null;
  return (
    <button type="button" className={className || "btn-outline w-full"}
      onClick={async () => { await evt.prompt(); const r = await evt.userChoice; if (r.outcome === "accepted") setEvt(null); }}>
      ⬇ Install app on this device
    </button>
  );
}
