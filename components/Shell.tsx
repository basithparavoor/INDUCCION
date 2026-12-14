"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  ClipboardCheck,
  UsersRound,
  CalendarDays,
  BriefcaseBusiness,
  Package,
  ChartNoAxesCombined,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  ChevronRight,
  UserCog,
} from "lucide-react";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "./Providers";
import type { ModuleKey } from "@/lib/permissions";

const navGroups: {
  title: string;
  items: { label: string; href: string; mod: ModuleKey; icon: any }[];
}[] = [
  {
    title: "Operations",
    items: [
      { label: "Dashboard", href: "/dashboard", mod: "dashboard", icon: LayoutDashboard },
      { label: "Students", href: "/students", mod: "students", icon: Users },
      { label: "Attendance", href: "/attendance", mod: "attendance", icon: ClipboardCheck },
      { label: "Teams & Volunteers", href: "/teams", mod: "teams", icon: UsersRound },
    ],
  },
  {
    title: "Logistics & Insights",
    items: [
      { label: "Programme", href: "/schedule", mod: "schedule", icon: CalendarDays },
      { label: "Staff & Duties", href: "/staff", mod: "staff", icon: BriefcaseBusiness },
      { label: "Inventory", href: "/inventory", mod: "inventory", icon: Package },
      { label: "Reports", href: "/reports", mod: "reports", icon: ChartNoAxesCombined },
    ],
  },
  {
    title: "Administration",
    items: [
      { label: "Users & Roles", href: "/users", mod: "users", icon: UserCog },
    ],
  },
];

const pageTitles: Record<string, { title: string; subtitle: string }> = {
  "/dashboard": { title: "Executive Dashboard", subtitle: "Live operational overview" },
  "/students": { title: "Student Registry", subtitle: "Registrations, edits & exports" },
  "/attendance": { title: "Attendance Desk", subtitle: "QR scan & session register" },
  "/teams": { title: "Teams & Houses", subtitle: "Team structure & mentorship" },
  "/schedule": { title: "Programme Schedule", subtitle: "Sessions, venues & leads" },
  "/staff": { title: "Staff & Duties", subtitle: "Departments & shift assignments" },
  "/inventory": { title: "Inventory & Procurement", subtitle: "Supplies & stock readiness" },
  "/reports": { title: "Reports & Analytics", subtitle: "PDF & CSV data exports" },
  "/users": { title: "Users, Roles & Permissions", subtitle: "Access governance & roles" },
};

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { profile, session, can } = useAuth();

  const logout = async () => {
    await supabase.auth.signOut();
    router.push("/login");
  };

  const displayName =
    profile?.full_name || session?.user?.email?.split("@")[0] || "Camp User";
  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p: string) => p[0]?.toUpperCase())
    .join("");
  const roleLabel = (profile?.role || "staff").replaceAll("_", " ");
  const activeMeta = pageTitles[path] || {
    title: "Camp Operations",
    subtitle: "21–24 December 2026 · Thaiba Garden College",
  };

  return (
    <div className="min-h-screen bg-[#f6f8f6] md:flex">
      <aside
        className={`${
          open ? "fixed inset-y-0 left-0 z-50 flex" : "hidden"
        } w-72 flex-col bg-gradient-to-b from-[#0c2b24] via-forest to-[#0e322a] text-white shadow-2xl md:sticky md:top-0 md:flex md:h-screen`}
      >
        <div className="relative overflow-hidden border-b border-white/10 px-6 py-6">
          <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-gold/15 blur-2xl" />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-sm ring-1 ring-gold/30">
                <img
                  src="/logo.jpg"
                  alt="INDUCCION 5.0 Logo"
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <div className="text-lg font-extrabold tracking-tight text-white">
                  INDUCCION <span className="text-gold-light">5.0</span>
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                  Camp Management
                </div>
              </div>
            </div>
            <button
              aria-label="Close navigation"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 md:hidden"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3.5 py-5">
          {navGroups.map((group) => {
            const visibleItems = group.items.filter((it) => can(it.mod, "view"));
            if (!visibleItems.length) return null;
            return (
              <div key={group.title}>
                <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">
                  {group.title}
                </div>
                <div className="space-y-1">
                  {visibleItems.map(({ label, href, icon: Icon }) => {
                    const active = path === href;
                    return (
                      <Link
                        key={href}
                        href={href}
                        onClick={() => setOpen(false)}
                        className={`group flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm transition-all duration-150 ${
                          active
                            ? "bg-white font-semibold text-forest shadow-md"
                            : "text-white/75 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon
                            size={17}
                            className={
                              active
                                ? "text-forest"
                                : "text-white/60 transition-colors group-hover:text-gold-light"
                            }
                          />
                          {label}
                        </span>
                        {active && <ChevronRight size={14} className="text-gold" />}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-white/10 bg-black/15 p-4">
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-xs font-bold text-gold-light ring-1 ring-gold/30">
              {initials || "CU"}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-white">{displayName}</div>
              <div className="truncate text-[11px] font-medium capitalize text-emerald-200/70">
                {roleLabel}
              </div>
            </div>
          </div>
          <button
            onClick={logout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-white/75 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
          >
            <LogOut size={14} />
            Sign out
          </button>
        </div>
      </aside>

      {open && (
        <button
          aria-label="Close menu"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
        />
      )}

      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#e4ebe7] bg-white/85 px-5 backdrop-blur-md md:px-8">
          <div className="flex items-center gap-3">
            <button
              aria-label="Open menu"
              className="rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 md:hidden"
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
            <div>
              <div className="text-sm font-bold text-slate-900">{activeMeta.title}</div>
              <div className="text-xs text-slate-500">{activeMeta.subtitle}</div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden items-center gap-2 rounded-full border border-[#dce6e0] bg-[#f7faf8] px-3.5 py-1.5 text-xs font-medium text-slate-600 sm:flex">
              <CalendarDays size={13} className="text-gold" />
              21–24 Dec 2026 · Thaiba Garden
            </div>
            <div className="flex items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-forest">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <ShieldCheck size={13} />
              <span className="hidden sm:inline">Secure workspace</span>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1440px] p-5 md:p-8">{children}</div>
      </main>
    </div>
  );
}
