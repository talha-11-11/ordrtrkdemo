"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { APP_VERSION } from "@/lib/version";
import InstallButton from "./InstallButton";
import { GearIcon } from "./icons";
import { isActive, navFor, type NavKind } from "./BottomNav";

/** Laptop navigation: fixed sidebar on the left (hidden on phones). */
export default function SideNav({ business, userLabel, owner = true, nav = "office" }: { business: string; userLabel: string; owner?: boolean; nav?: NavKind }) {
  const path = usePathname();
  const link = (active: boolean) =>
    `flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition ${active ? "bg-white text-brand-ink shadow-sm" : "text-sky-50 hover:bg-white/10"}`;
  return (
    <aside className="brand-gradient fixed inset-y-0 left-0 z-20 hidden w-64 flex-col p-4 text-white lg:flex">
      <Link href="/" className="mb-6 flex items-center gap-3 rounded-2xl bg-white/10 p-3">
        <Image src="/logo.png" alt="" width={48} height={48} className="rounded-full bg-white" priority />
        <span className="min-w-0">
          <span className="block truncate text-lg font-bold leading-tight">{business}</span>
          <span className="block truncate text-xs text-sky-100">{userLabel}</span>
        </span>
      </Link>
      <nav className="flex flex-1 flex-col gap-1">
        {navFor(nav).map(({ href, label, Icon }) => {
          const active = isActive(path, href);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} className={link(active)}>
              <Icon className="size-5" /> {label}
            </Link>
          );
        })}
        {owner && (
          <Link href="/settings" aria-current={path.startsWith("/settings") ? "page" : undefined} className={`mt-auto ${link(path.startsWith("/settings"))}`}>
            <GearIcon className="size-5" /> Settings
          </Link>
        )}
      </nav>
      <InstallButton className="mt-3 w-full rounded-xl bg-white/15 px-3 py-2.5 text-sm font-semibold text-white hover:bg-white/25" />
      <div className="mt-4 flex items-center justify-between border-t border-white/15 pt-3 text-xs text-sky-100">
        <span>Powered by PokitBio</span>
        <span className="rounded-full bg-leaf px-2 py-0.5 font-bold text-ocean">v{APP_VERSION}</span>
      </div>
    </aside>
  );
}
