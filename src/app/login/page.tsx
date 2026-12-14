"use client";

import Image from "next/image";
import InstallButton from "@/components/InstallButton";
import { useActionState } from "react";
import { login } from "../actions";
import { ChatIcon } from "@/components/icons";
import { APP_VERSION } from "@/lib/version";

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <main className="brand-gradient flex min-h-dvh flex-col items-center justify-center px-6 py-8">
      <form action={action} className="card w-full max-w-sm space-y-5 p-6 shadow-2xl shadow-sky-950/30">
        <div className="flex flex-col items-center gap-3">
          <Image src="/logo.png" alt="Logo" width={130} height={130} priority />
          <h1 className="text-xl font-bold">Blue Drop Water</h1>
          <p className="-mt-2 text-xs font-semibold text-brand">Water Plant Management by PokitBio</p>
        </div>
        <div>
          <label htmlFor="username" className="label">Username</label>
          <input id="username" name="username" required autoFocus className="input" autoCapitalize="none" autoCorrect="off" autoComplete="username" />
        </div>
        <div>
          <label htmlFor="password" className="label">Password</label>
          <input id="password" name="password" type="password" required className="input" autoComplete="current-password" />
        </div>
        {state?.error && <p className="text-sm font-medium text-red-700" role="alert">{state.error}</p>}
        <button className="btn-primary w-full" disabled={pending}>{pending ? "Checking…" : "Log in"}</button>
      </form>
      <div className="mt-3 w-full max-w-sm">
        <InstallButton className="h-11 w-full rounded-xl bg-white/15 text-sm font-semibold text-white hover:bg-white/25" />
      </div>
      <footer className="mt-6 flex w-full max-w-sm flex-col items-center gap-2 text-center text-white">
        <p className="text-xs font-medium text-brand-light">Powered by</p>
        <Image src="/pokitbio.png" alt="PokitBio" width={180} height={65} className="rounded-xl" />
        <a href="https://wa.me/923396886174" target="_blank" rel="noopener noreferrer"
          className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-white hover:bg-brand-dark">
          <ChatIcon className="size-4" /> WhatsApp: +92 339 6886174
        </a>
        <a href="https://pokitbio.com" target="_blank" rel="noopener noreferrer"
          className="inline-flex h-11 items-center rounded-xl px-3 text-sm font-semibold text-white underline-offset-4 hover:bg-brand-dark hover:underline">
          pokitbio.com
        </a>
        <p className="text-xs text-sky-100">App version {APP_VERSION}</p>
      </footer>
    </main>
  );
}
