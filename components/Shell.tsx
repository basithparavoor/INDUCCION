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
  ChartNoAxesCombined,
  MapPin,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  ChevronRight,
  UserCog,
  PanelLeftClose,
  PanelLeftOpen,
  Command,
  Keyboard,
  Moon,
  Sun,
  Receipt,
  GraduationCap,
  BedDouble,
  Clock3,
  Activity,
  HeartPulse,
  Building2,
  Eye,
  BookOpen,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "./Providers";
import type { ModuleKey } from "@/lib/permissions";
import {
  SHORTCUT_DEFINITIONS,
  getDefaultShortcutsConfig,
  isTypingTarget,
  loadShortcutsConfig,
  matchesShortcut,
  saveShortcutsConfig,
  type ShortcutActionId,
  type ShortcutsConfig,
} from "@/lib/shortcuts";
import ShortcutsModal from "./ShortcutsModal";

const navGroups: {
  title: string;
  items: { label: string; href: string; mod: ModuleKey; roles?: string[]; excludeRoles?: string[]; icon: any }[];
}[] = [
  {
    title: "Operations",
    items: [
      { label: "Dashboard", href: "/dashboard", mod: "dashboard", icon: LayoutDashboard },
      {
        label: "My Duties & Classes",
        href: "/my-schedule",
        mod: "my_schedule",
        icon: Clock3,
      },
      { label: "Students", href: "/students", mod: "students", icon: Users },
      {
        label: "Arrival & Fee Counter",
        href: "/counter",
        mod: "counter",
        icon: Receipt,
      },
      { label: "Divisions & Zones", href: "/divisions", mod: "divisions", icon: MapPin },
      { label: "Attendance", href: "/attendance", mod: "attendance", icon: ClipboardCheck },
      { label: "Final Exams & Viva", href: "/exams", mod: "exams", icon: GraduationCap },
      { label: "TGCIS Campuses", href: "/campuses", mod: "campuses", icon: Building2 },
      { label: "Teams & Volunteers", href: "/teams", mod: "teams", icon: UsersRound },
      {
        label: "Teaching Modules",
        href: "/modules",
        mod: "my_schedule",
        excludeRoles: ["divisional_head", "sub_user", "invigilator", "viva_desk"],
        icon: BookOpen,
      },
    ],
  },
  {
    title: "Logistics & Insights",
    items: [
      { label: "Programme", href: "/schedule", mod: "schedule", icon: CalendarDays },
      { label: "Dormitories & Seats", href: "/dormitories", mod: "dormitories", icon: BedDouble },
      { label: "Sick Bay & Health", href: "/sick-bay", mod: "medical", icon: HeartPulse },
      { label: "Staff & Duties", href: "/staff", mod: "staff", icon: BriefcaseBusiness },
      { label: "Reports", href: "/reports", mod: "reports", icon: ChartNoAxesCombined },
    ],
  },
  {
    title: "Administration",
    items: [
      { label: "Users & Roles", href: "/users", mod: "users", icon: UserCog },
      {
        label: "Activity & Audit Logs",
        href: "/logs",
        mod: "logs",
        icon: Activity,
      },
    ],
  },
];

const pageTitles: Record<string, { title: string; subtitle: string }> = {
  "/dashboard": { title: "Executive Dashboard", subtitle: "Live operational overview" },
  "/my-schedule": { title: "My Duties & Classes", subtitle: "Assigned periods, duties, teams & attendance" },
  "/students": { title: "Student Registry", subtitle: "Registrations, edits & exports" },
  "/counter": { title: "Arrival & Fee Counter", subtitle: "Camp check-in, required arrival details, fee & receipts" },
  "/divisions": { title: "Divisions & Zones", subtitle: "Division, zone & sub-user registration counts" },
  "/attendance": { title: "Attendance Desk", subtitle: "QR scan & session register" },
  "/exams": { title: "Final Exams & Viva", subtitle: "Exam halls, hall tickets, viva desks & final marks" },
  "/campuses": { title: "TGCIS Campuses & Allotment", subtitle: "Manage campuses, max seats, passed students & per-campus lists" },
  "/teams": { title: "Teams & Houses", subtitle: "Team structure & mentorship" },
  "/schedule": { title: "Programme Schedule", subtitle: "Sessions, venues & leads" },
  "/modules": {
    title: "Teaching Modules",
    subtitle: "Study materials, PDFs & Google Drive previews for teachers",
  },
  "/dormitories": { title: "Dormitories & Seats", subtitle: "Rooms, seat numbering & arrival auto-allocation" },
  "/sick-bay": { title: "Sick Bay & Student Health", subtitle: "Track sick students, medical reasons, mentor monitoring & recovery" },
  "/staff": { title: "Staff & Duties", subtitle: "Departments & shift assignments" },
  "/reports": { title: "Reports & Analytics", subtitle: "PDF & CSV data exports" },
  "/users": { title: "Users, Staff & Permissions", subtitle: "Access governance & roles" },
  "/logs": { title: "Activity, Online & Audit Logs", subtitle: "Live users online, login/logout history, edit & attendance logs" },
};

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"palette" | "setup" | null>(null);
  const [config, setConfig] = useState<ShortcutsConfig>(() =>
    getDefaultShortcutsConfig()
  );
  const [hydrated, setHydrated] = useState(false);

  const {
    profile,
    actualProfile,
    isViewingAsUser,
    exitViewingAsUser,
    session,
    can,
    rolesList,
    logoutAndTrack,
    activeWing,
    setActiveWing,
    campAccess,
    isWingReadOnly,
  } = useAuth();

  useEffect(() => {
    setConfig(loadShortcutsConfig());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveShortcutsConfig(config);
    document.documentElement.classList.toggle("dark-hall-mode", config.darkMode);
    document.body.classList.toggle("dark-hall-mode", config.darkMode);
  }, [config, hydrated]);

  const logout = useCallback(async () => {
    await logoutAndTrack();
    router.push("/login");
  }, [logoutAndTrack, router]);

  const updateConfig = useCallback((next: ShortcutsConfig) => {
    setConfig(next);
  }, []);

  const runAction = useCallback(
    (id: ShortcutActionId | "logout") => {
      if (id === "logout") {
        logout();
        return;
      }
      if (id === "toggle_sidebar") {
        setConfig((c) => ({ ...c, sidebarCollapsed: !c.sidebarCollapsed }));
        return;
      }
      if (id === "open_palette") {
        setModalMode((m) => (m === "palette" ? null : "palette"));
        return;
      }
      if (id === "open_setup") {
        setModalMode((m) => (m === "setup" ? null : "setup"));
        return;
      }
      if (id === "toggle_dark") {
        setConfig((c) => ({ ...c, darkMode: !c.darkMode }));
        return;
      }
      const def = SHORTCUT_DEFINITIONS.find((d) => d.id === id);
      if (def?.href && (!def.mod || can(def.mod, "view"))) {
        router.push(def.href);
      }
    },
    [can, logout, router]
  );

  useEffect(() => {
    if (!config.enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalMode) return;
      const typing = isTypingTarget(e.target);
      const hasModifier = e.ctrlKey || e.metaKey || e.altKey;
      if (typing && !hasModifier) return;

      for (const def of SHORTCUT_DEFINITIONS) {
        const binding = config.bindings[def.id];
        if (!binding) continue;
        if (matchesShortcut(e, binding)) {
          if (typing && !["open_palette", "toggle_sidebar"].includes(def.id)) {
            continue;
          }
          e.preventDefault();
          runAction(def.id);
          return;
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [config.enabled, config.bindings, modalMode, runAction]);

  const collapsed = config.sidebarCollapsed && !open;

  const displayName =
    profile?.full_name || session?.user?.email?.split("@")[0] || "Camp User";
  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p: string) => p[0]?.toUpperCase())
    .join("");
  const roleLabel =
    rolesList.find((r) => r.value === profile?.role)?.label ||
    (profile?.role || "staff").replaceAll("_", " ");
  const activeMeta = pageTitles[path] || {
    title: "Camp Operations",
    subtitle: "21–24 December 2026 · Thaiba Garden College",
  };

  const pinnedItems = config.pinnedNav
    .map((id) => SHORTCUT_DEFINITIONS.find((d) => d.id === id))
    .filter(
      (d): d is NonNullable<typeof d> =>
        Boolean(d && d.href && (!d.mod || can(d.mod, "view")))
    );

  return (
    <div className="min-h-screen bg-[#f6f8f6] md:flex">
      <aside
        className={`festos-sidebar ${
          open ? "fixed inset-y-0 left-0 z-50 flex w-72" : "hidden"
        } ${
          collapsed ? "md:w-[78px]" : "md:w-72"
        } flex-col bg-gradient-to-b from-[#0c2b24] via-forest to-[#0e322a] text-white shadow-2xl transition-all duration-200 md:sticky md:top-0 md:flex md:h-screen`}
      >
        {/* Brand Header */}
        <div
          className={`relative overflow-hidden border-b border-white/10 ${
            collapsed ? "px-3 py-5" : "px-5 py-5"
          }`}
        >
          <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-gold/15 blur-2xl" />
          <div
            className={`flex items-center ${
              collapsed ? "flex-col gap-3" : "justify-between"
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-sm ring-1 ring-gold/30">
                <img
                  src="/logo.jpg"
                  alt="INDUCCION 5.0 Logo"
                  className="h-full w-full object-contain"
                />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="truncate text-lg font-extrabold tracking-tight text-white">
                    INDUCCION <span className="text-gold-light">5.0</span>
                  </div>
                  <div className="truncate text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                    {campAccess.isDualGenderScope
                      ? "Boys & Girls · Div/Zone"
                      : activeWing === "girls"
                      ? "Girls Campus"
                      : "Boys Campus"}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={
                collapsed
                  ? `Expand sidebar (${config.bindings.toggle_sidebar || "Ctrl+B"})`
                  : `Collapse sidebar (${config.bindings.toggle_sidebar || "Ctrl+B"})`
              }
              onClick={() =>
                setConfig((c) => ({ ...c, sidebarCollapsed: !c.sidebarCollapsed }))
              }
              className="hidden md:inline-flex rounded-lg p-1.5 text-white/65 hover:bg-white/10 hover:text-white transition"
            >
              {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>

            <button
              aria-label="Close navigation"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 md:hidden"
            >
              <X size={18} />
            </button>
          </div>
          {!collapsed && campAccess.canSwitchWings && (
            <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-white/15 bg-black/20 p-1 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setActiveWing("boys")}
                className={`rounded-lg px-2 py-1.5 transition ${
                  activeWing === "boys"
                    ? "bg-white text-forest shadow-sm"
                    : "text-white/75 hover:bg-white/10 hover:text-white"
                }`}
              >
                Boys{campAccess.boysAccess === "view" ? " (View)" : ""}
              </button>
              <button
                type="button"
                onClick={() => setActiveWing("girls")}
                className={`rounded-lg px-2 py-1.5 transition ${
                  activeWing === "girls"
                    ? "bg-white text-forest shadow-sm"
                    : "text-white/75 hover:bg-white/10 hover:text-white"
                }`}
              >
                Girls Camp
              </button>
            </div>
          )}
        </div>

        {/* Navigation Groups */}
        <nav className="no-scrollbar flex-1 space-y-4 overflow-y-auto px-3 py-4">
          {navGroups.map((group) => {
            const visibleItems = group.items.filter(
              (it) =>
                can(it.mod, "view") &&
                (!it.roles || (profile?.role && it.roles.includes(profile.role))) &&
                (!it.excludeRoles || !profile?.role || !it.excludeRoles.includes(profile.role))
            );
            if (!visibleItems.length) return null;
            return (
              <div key={group.title}>
                {!collapsed ? (
                  <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">
                    {group.title}
                  </div>
                ) : (
                  <div className="mx-3 mb-2 border-t border-white/10" />
                )}
                <div className="space-y-1">
                  {visibleItems.map(({ label, href, icon: Icon }) => {
                    const active = path === href;
                    const displayLabel = label;
                    return (
                      <Link
                        key={href}
                        href={href}
                        title={collapsed ? displayLabel : undefined}
                        onClick={() => setOpen(false)}
                        className={`group flex items-center rounded-xl transition-all duration-150 ${
                          collapsed
                            ? "justify-center px-2 py-2"
                            : "justify-between px-3.5 py-2"
                        } text-sm ${
                          active
                            ? "festos-nav-active bg-white font-semibold text-forest shadow-md"
                            : "text-white/75 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Icon
                            size={18}
                            className={`shrink-0 ${
                              active
                                ? "text-forest"
                                : "text-white/60 transition-colors group-hover:text-gold-light"
                            }`}
                          />
                          {!collapsed && <span className="truncate">{displayLabel}</span>}
                        </span>
                        {!collapsed && active && (
                          <ChevronRight size={14} className="text-gold shrink-0" />
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Footer Controls */}
        <div className="border-t border-white/10 bg-black/15 p-3 space-y-2">
          {!collapsed ? (
            <>
              <button
                type="button"
                onClick={() => setModalMode("setup")}
                className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
              >
                <span className="flex items-center gap-2">
                  <Keyboard size={14} className="text-gold-light" />
                  Shortcuts Setup
                </span>
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/70">
                  {config.bindings.open_setup || "Alt+/"}
                </kbd>
              </button>

              <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-xs font-bold text-gold-light ring-1 ring-gold/30">
                  {initials || "CU"}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-white">
                    {displayName}
                  </div>
                  <div className="truncate text-[11px] font-medium capitalize text-emerald-200/70">
                    {roleLabel}
                    {isViewingAsUser ? " · Viewing" : ""}
                  </div>
                </div>
              </div>

              <button
                onClick={logout}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-white/75 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
              >
                <LogOut size={14} />
                Sign out
              </button>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                title="Shortcuts Setup"
                onClick={() => setModalMode("setup")}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-gold-light hover:bg-white/10"
              >
                <Keyboard size={16} />
              </button>
              <div
                title={`${displayName} (${roleLabel})`}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold/20 text-xs font-bold text-gold-light ring-1 ring-gold/30"
              >
                {initials || "CU"}
              </div>
              <button
                title="Sign out"
                onClick={logout}
                className="flex h-9 w-10 items-center justify-center rounded-xl border border-white/10 text-white/75 hover:bg-white/10 hover:text-white"
              >
                <LogOut size={15} />
              </button>
            </div>
          )}
        </div>
      </aside>

      {open && (
        <button
          aria-label="Close menu"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
        />
      )}

      <main className="min-w-0 flex-1 overflow-x-clip">
        <div className="sticky top-0 z-30">
          {isViewingAsUser && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-950 shadow-sm md:px-8">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/80 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-amber-950">
                  <Eye size={12} /> Viewing Mode
                </span>
                <span className="font-medium">
                  Viewing all tabs &amp; options as{" "}
                  <strong className="font-bold">{displayName}</strong>{" "}
                  <span className="capitalize opacity-85">({roleLabel})</span>
                </span>
                {actualProfile?.full_name && (
                  <span className="hidden lg:inline text-[11px] opacity-75">
                    · Signed in as {actualProfile.full_name}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={exitViewingAsUser}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1 text-xs font-bold text-amber-950 shadow-xs transition hover:bg-amber-100"
                >
                  <X size={13} /> Exit Viewing Mode
                </button>
              </div>
            </div>
          )}
          {isWingReadOnly && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-300 bg-sky-50 px-4 py-2 text-xs text-sky-950 shadow-sm md:px-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-200/80 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-sky-950">
                  <Eye size={12} /> Read-Only View
                </span>
                <span className="font-medium">
                  You are viewing <strong>Boys Camp</strong> in read-only mode. Full administration is active in{" "}
                  <strong>Girls Camp</strong>.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveWing("girls")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400 bg-white px-3 py-1 text-xs font-bold text-sky-950 shadow-xs transition hover:bg-sky-100"
              >
                Switch to Girls Camp
              </button>
            </div>
          )}
          <header className="flex h-16 items-center justify-between gap-2 border-b border-[#e4ebe7] bg-white/85 px-3 backdrop-blur-md sm:px-4 md:px-8">
          <div className="flex flex-1 items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              aria-label="Open menu"
              className="shrink-0 rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 md:hidden"
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-slate-900">
                {activeMeta.title}
              </div>
              <div className="truncate text-[11px] sm:text-xs text-slate-500">
                {activeMeta.subtitle}
              </div>
            </div>
          </div>

          {/* Pinned Shortcuts + Quick Command + Dark Mode */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {campAccess.canSwitchWings ? (
              <div className="inline-flex items-center rounded-full border border-[#d6e2dc] bg-[#f4f8f6] p-0.5 text-[11px] sm:text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setActiveWing("boys")}
                  className={`rounded-full px-2 py-0.5 sm:px-2.5 sm:py-1 transition ${
                    activeWing === "boys"
                      ? "bg-forest text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Boys{campAccess.boysAccess === "view" ? " · View" : ""}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWing("girls")}
                  className={`rounded-full px-2 py-0.5 sm:px-2.5 sm:py-1 transition ${
                    activeWing === "girls"
                      ? "bg-rose-700 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Girls
                </button>
              </div>
            ) : (
              !campAccess.isDualGenderScope &&
              activeWing === "girls" && (
                <span className="hidden sm:inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-rose-800">
                  Girls Campus
                </span>
              )
            )}
            {pinnedItems.length > 0 && (
              <div className="hidden xl:flex items-center gap-1.5 rounded-full border border-[#e3eae6] bg-[#f7faf8] px-2 py-1">
                {pinnedItems.map((item) => {
                  const isActive = path === item.href;
                  const bind = config.bindings[item.id];
                  const shortLabel =
                    item.href === "/divisions" && profile?.role === "divisional_head"
                      ? "My Zones"
                      : item.label.replace("Go to ", "");
                  return (
                    <Link
                      key={item.id}
                      href={item.href!}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                        isActive
                          ? "festos-nav-active bg-forest text-white shadow-sm"
                          : "text-slate-600 hover:bg-mint-soft hover:text-forest"
                      }`}
                    >
                      <span>{shortLabel}</span>
                      {bind && (
                        <span
                          className={`text-[10px] ${
                            isActive ? "text-white/75" : "text-slate-400"
                          }`}
                        >
                          {bind}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setModalMode("palette")}
              title="Search Students & Quick Jump (Ctrl+K)"
              className="inline-flex items-center gap-2 rounded-full border border-[#dce6e0] bg-[#f7faf8] p-2 sm:px-3 sm:py-1.5 text-xs font-semibold text-slate-700 transition hover:border-forest hover:bg-mint-soft"
            >
              <Command size={13} className="text-forest" />
              <span className="hidden sm:inline">Search / Jump</span>
              <kbd className="hidden md:inline-block rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-500 border border-slate-200">
                {config.bindings.open_palette || "Ctrl+K"}
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setModalMode("setup")}
              title="Shortcuts Setup"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#dce6e0] bg-[#f7faf8] p-2 text-slate-600 transition hover:border-forest hover:bg-mint-soft hover:text-forest"
            >
              <Keyboard size={14} />
            </button>

            <button
              type="button"
              onClick={() =>
                setConfig((c) => ({ ...c, darkMode: !c.darkMode }))
              }
              title={config.darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="inline-flex items-center justify-center rounded-full border border-[#dce6e0] bg-[#f7faf8] p-2 text-slate-600 transition hover:border-forest hover:bg-mint-soft hover:text-forest"
            >
              {config.darkMode ? (
                <Sun size={14} className="text-gold" />
              ) : (
                <Moon size={14} />
              )}
            </button>

            <div className="hidden lg:flex items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-forest">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <ShieldCheck size={13} />
              <span>Secure</span>
            </div>
            </div>
          </header>
        </div>

        <div className="mx-auto w-full max-w-[1440px] min-w-0 p-3.5 sm:p-6 md:p-8">{children}</div>
      </main>

      <ShortcutsModal
        mode={modalMode}
        config={config}
        can={can}
        onClose={() => setModalMode(null)}
        onModeChange={setModalMode}
        onConfigChange={updateConfig}
        onRunAction={runAction}
      />
    </div>
  );
}
