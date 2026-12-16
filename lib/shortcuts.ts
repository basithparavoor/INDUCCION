import type { ModuleKey } from "./permissions";

export type ShortcutActionId =
  | "nav_dashboard"
  | "nav_students"
  | "nav_attendance"
  | "nav_teams"
  | "nav_schedule"
  | "nav_staff"
  | "nav_divisions"
  | "nav_reports"
  | "nav_users"
  | "toggle_sidebar"
  | "open_palette"
  | "open_setup"
  | "toggle_dark";

export type ShortcutDef = {
  id: ShortcutActionId;
  label: string;
  category: "Navigation" | "Workspace";
  href?: string;
  mod?: ModuleKey;
  defaultKeys: string;
};

export const SHORTCUT_DEFINITIONS: ShortcutDef[] = [
  {
    id: "nav_dashboard",
    label: "Go to Dashboard",
    category: "Navigation",
    href: "/dashboard",
    mod: "dashboard",
    defaultKeys: "Alt+1",
  },
  {
    id: "nav_students",
    label: "Go to Students",
    category: "Navigation",
    href: "/students",
    mod: "students",
    defaultKeys: "Alt+2",
  },
  {
    id: "nav_attendance",
    label: "Go to Attendance",
    category: "Navigation",
    href: "/attendance",
    mod: "attendance",
    defaultKeys: "Alt+3",
  },
  {
    id: "nav_teams",
    label: "Go to Teams & Volunteers",
    category: "Navigation",
    href: "/teams",
    mod: "teams",
    defaultKeys: "Alt+4",
  },
  {
    id: "nav_schedule",
    label: "Go to Programme",
    category: "Navigation",
    href: "/schedule",
    mod: "schedule",
    defaultKeys: "Alt+5",
  },
  {
    id: "nav_staff",
    label: "Go to Staff & Duties",
    category: "Navigation",
    href: "/staff",
    mod: "staff",
    defaultKeys: "Alt+6",
  },
  {
    id: "nav_divisions",
    label: "Go to Divisions & Zones",
    category: "Navigation",
    href: "/divisions",
    mod: "divisions",
    defaultKeys: "Alt+9",
  },
  {
    id: "nav_reports",
    label: "Go to Reports",
    category: "Navigation",
    href: "/reports",
    mod: "reports",
    defaultKeys: "Alt+7",
  },
  {
    id: "nav_users",
    label: "Go to Users & Roles",
    category: "Navigation",
    href: "/users",
    mod: "users",
    defaultKeys: "Alt+8",
  },
  {
    id: "open_palette",
    label: "Open Quick Command Palette",
    category: "Workspace",
    defaultKeys: "Ctrl+K",
  },
  {
    id: "toggle_sidebar",
    label: "Collapse / Expand Sidebar",
    category: "Workspace",
    defaultKeys: "Ctrl+B",
  },
  {
    id: "open_setup",
    label: "Open Shortcuts Setup",
    category: "Workspace",
    defaultKeys: "Alt+/",
  },
  {
    id: "toggle_dark",
    label: "Toggle Dark Mode",
    category: "Workspace",
    defaultKeys: "Alt+D",
  },
];

export type ShortcutsConfig = {
  enabled: boolean;
  bindings: Record<ShortcutActionId, string>;
  pinnedNav: ShortcutActionId[];
  sidebarCollapsed: boolean;
  darkMode: boolean;
};

const STORAGE_KEY = "induccion_shortcuts_config_v1";

export function getDefaultShortcutsConfig(): ShortcutsConfig {
  const bindings = {} as Record<ShortcutActionId, string>;
  SHORTCUT_DEFINITIONS.forEach((d) => {
    bindings[d.id] = d.defaultKeys;
  });
  return {
    enabled: true,
    bindings,
    pinnedNav: ["nav_students", "nav_attendance", "nav_reports"],
    sidebarCollapsed: false,
    darkMode: false,
  };
}

export function loadShortcutsConfig(): ShortcutsConfig {
  const def = getDefaultShortcutsConfig();
  if (typeof window === "undefined") return def;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    return {
      enabled: parsed.enabled !== false,
      bindings: { ...def.bindings, ...(parsed.bindings || {}) },
      pinnedNav: Array.isArray(parsed.pinnedNav) ? parsed.pinnedNav : def.pinnedNav,
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
      darkMode: Boolean(parsed.darkMode),
    };
  } catch {
    return def;
  }
}

export function saveShortcutsConfig(cfg: ShortcutsConfig) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

export function formatKeyEvent(e: KeyboardEvent): string | null {
  const key = e.key;
  if (["Control", "Alt", "Shift", "Meta"].includes(key)) return null;

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");

  const normalizedKey =
    key === " "
      ? "Space"
      : key.length === 1
      ? key.toUpperCase()
      : key;

  parts.push(normalizedKey);
  return parts.join("+");
}

export function matchesShortcut(e: KeyboardEvent, binding: string): boolean {
  if (!binding) return false;
  const combo = formatKeyEvent(e);
  if (!combo) return false;
  return combo.toLowerCase() === binding.trim().toLowerCase();
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}
