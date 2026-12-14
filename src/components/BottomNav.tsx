"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BillIcon, CashIcon, ChartIcon, RouteIcon, UsersIcon } from "./icons";

function StaffIcon({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="4" y="3" width="16" height="18" rx="2" /><path d="M9 3v3h6V3" /><circle cx="12" cy="11" r="2.5" /><path d="M8 18c.6-2 2.2-3 4-3s3.4 1 4 3" />
    </svg>
  );
}

function WalletIcon({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v3" /><path d="M3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3" /><path d="M21 12h-4a2 2 0 0 0 0 4h4z" />
    </svg>
  );
}

function PhoneIcon({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
    </svg>
  );
}

/** phone: false = laptop sidebar only (bottom bar has room for six). */
export const NAV_ITEMS = [
  { href: "/calls", label: "Calls", Icon: PhoneIcon },
  { href: "/", label: "Route", Icon: RouteIcon },
  { href: "/customers", label: "Customers", Icon: UsersIcon },
  { href: "/payments", label: "Payments", Icon: CashIcon },
  { href: "/bills", label: "Bills", Icon: BillIcon },
  { href: "/staff", label: "Staff", Icon: StaffIcon, phone: false },
  { href: "/expenses", label: "Expenses", Icon: WalletIcon, phone: false },
  { href: "/whatsapp", label: "WhatsApp group", Icon: PhoneIcon, phone: false },
  { href: "/dashboard", label: "Dashboard", Icon: ChartIcon },
];

export const RIDER_ITEMS = [
  { href: "/calls", label: "Calls", Icon: PhoneIcon },
  { href: "/", label: "Route", Icon: RouteIcon },
  { href: "/customers", label: "Customers", Icon: UsersIcon },
  { href: "/attendance", label: "Attendance", Icon: StaffIcon },
  { href: "/me", label: "My day", Icon: CashIcon },
];

export const STAFF_ITEMS = [
  { href: "/attendance", label: "Attendance", Icon: StaffIcon },
  { href: "/me", label: "My account", Icon: UsersIcon },
];
export type NavKind = "office" | "rider" | "staff";
export const navFor = (nav: NavKind) => (nav === "office" ? NAV_ITEMS : nav === "staff" ? STAFF_ITEMS : RIDER_ITEMS);

export const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

/** Phone navigation: fixed bar at the bottom (hidden on laptops). */
export default function BottomNav({ nav = "office" }: { nav?: NavKind }) {
  const items = (navFor(nav) as { href: string; label: string; Icon: typeof RouteIcon; phone?: boolean }[]).filter((i) => i.phone !== false);
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <div className={`mx-auto grid max-w-xl ${items.length === 7 ? "grid-cols-7" : items.length === 6 ? "grid-cols-6" : items.length === 5 ? "grid-cols-5" : items.length === 4 ? "grid-cols-4" : "grid-cols-2"}`}>
        {items.map(({ href, label, Icon }) => {
          const active = isActive(path, href);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined}
              className={`flex h-16 min-w-0 flex-col items-center justify-center gap-1 text-[10px] font-semibold ${active ? "text-brand" : "text-slate-600"}`}>
              <span className={`flex h-7 w-11 items-center justify-center rounded-full transition ${active ? "bg-aqua-soft" : ""}`}>
                <Icon className="size-6" />
              </span>
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
