import Image from "next/image";
import Link from "next/link";
import BottomNav from "@/components/BottomNav";
import SideNav from "@/components/SideNav";
import { GearIcon } from "@/components/icons";
import { getSettings } from "@/lib/data";
import { ROLE_LABEL, isOffice, isOwner, pageUser } from "@/lib/session";
import { ensureDailyBackup } from "@/lib/backup";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, s] = await Promise.all([pageUser("self"), getSettings()]);
  // First visit of the day saves a start-of-day copy of all data (for "go back to yesterday")
  await ensureDailyBackup().catch((e) => console.error("Daily backup failed:", e));
  const owner = isOwner(user);
  const office = isOffice(user);
  const nav = office ? "office" : user.role === "staff" ? "staff" : "rider";
  const userLabel = `${user.name || user.username}${user.role === "admin" ? "" : ` · ${ROLE_LABEL[user.role] ?? user.role}`}`;
  return (
    <div className="min-h-dvh pb-24 lg:pb-10 lg:pl-64">
      <SideNav business={s.businessName} userLabel={userLabel} owner={owner} nav={nav} />
      {/* Phone header */}
      <header className="brand-gradient sticky top-0 z-10 text-white lg:hidden">
        <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-3">
          <Link href={nav === "staff" ? "/attendance" : "/"} className="flex min-w-0 items-center gap-3">
            <Image src="/logo.png" alt="" width={40} height={40} className="rounded-full bg-white ring-2 ring-white/30" priority />
            <span className="min-w-0">
              <span className="block truncate text-lg font-bold leading-tight">{s.businessName}</span>
              <span className="block truncate text-xs text-sky-100">{userLabel}</span>
            </span>
          </Link>
          <Link href={owner ? "/settings" : "/me"} aria-label={owner ? "Settings" : "My account"} className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-white/10">
            <GearIcon />
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pt-4 lg:max-w-6xl lg:px-8 lg:pt-8">{children}</main>
      <BottomNav nav={nav} />
    </div>
  );
}
