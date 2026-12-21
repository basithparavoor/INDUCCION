"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import {
  SHORTCUT_DEFINITIONS,
  formatKeyEvent,
  getDefaultShortcutsConfig,
  type ShortcutActionId,
  type ShortcutsConfig,
} from "@/lib/shortcuts";
import {
  isDivisionOrZoneRole,
  studentBelongsToUserScope,
  type ModuleKey,
} from "@/lib/permissions";
import { studentMatchesWing } from "@/lib/campWing";
import {
  Command,
  Keyboard,
  Search,
  X,
  RotateCcw,
  Pin,
  ArrowRight,
  Moon,
  Sun,
  PanelLeft,
  LogOut,
  Check,
  User,
  Receipt,
  Loader2,
} from "lucide-react";

type QuickStudentHit = {
  id: string;
  registration_no: string | null;
  full_name: string;
  class_grade: string | null;
  gender: string | null;
  division: string | null;
  zone: string | null;
  parent_phone: string | null;
  emergency_phone: string | null;
  arrived: boolean | null;
  dorm_seat_no: string | null;
  is_sick: boolean | null;
  result_published: boolean | null;
};

type PaletteEntry =
  | {
      kind: "student";
      key: string;
      student: QuickStudentHit;
    }
  | {
      kind: "command";
      key: string;
      id: ShortcutActionId | "logout";
      label: string;
      category: string;
      keys?: string;
    };

export default function ShortcutsModal({
  mode,
  config,
  can,
  onClose,
  onModeChange,
  onConfigChange,
  onRunAction,
}: {
  mode: "palette" | "setup" | null;
  config: ShortcutsConfig;
  can: (mod: ModuleKey, action?: "view") => boolean;
  onClose: () => void;
  onModeChange: (m: "palette" | "setup") => void;
  onConfigChange: (next: ShortcutsConfig) => void;
  onRunAction: (id: ShortcutActionId | "logout") => void;
}) {
  const router = useRouter();
  const { profile, activeWing, activeCampId } = useAuth();
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [recordingId, setRecordingId] = useState<ShortcutActionId | null>(null);
  const [studentHits, setStudentHits] = useState<QuickStudentHit[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);

  const canViewStudents = can("students", "view");
  const canViewCounter = can("counter", "view");

  useEffect(() => {
    if (mode) {
      setQuery("");
      setActiveIdx(0);
      setRecordingId(null);
      setStudentHits([]);
    }
  }, [mode]);

  // Global live Student Quick-Search when typing 2+ characters
  useEffect(() => {
    if (mode !== "palette" || !canViewStudents) {
      setStudentHits([]);
      setSearchingStudents(false);
      return;
    }
    const raw = query.trim();
    if (raw.length < 2) {
      setStudentHits([]);
      setSearchingStudents(false);
      return;
    }
    const safe = raw.replace(/[,()]/g, " ").trim();
    if (!safe) {
      setStudentHits([]);
      setSearchingStudents(false);
      return;
    }
    let cancelled = false;
    setSearchingStudents(true);
    const timer = setTimeout(async () => {
      const { data, error } = await supabase
        .from("students")
        .select(
          "id,registration_no,full_name,class_grade,gender,camp_id,division,zone,registered_by,parent_phone,emergency_phone,arrived,dorm_seat_no,is_sick,result_published"
        )
        .eq("archived", false)
        .or(
          `full_name.ilike.%${safe}%,registration_no.ilike.%${safe}%,parent_phone.ilike.%${safe}%,emergency_phone.ilike.%${safe}%,division.ilike.%${safe}%,zone.ilike.%${safe}%`
        )
        .order("full_name")
        .limit(40);
      if (cancelled) return;
      if (!error && data) {
        const isGeoScoped = isDivisionOrZoneRole(profile?.role);
        const scoped = (data as any[])
          .filter((st) => {
            if (!studentBelongsToUserScope(st, profile)) return false;
            if (!isGeoScoped && !studentMatchesWing(st, activeWing, activeCampId)) {
              return false;
            }
            return true;
          })
          .slice(0, 8);
        setStudentHits(scoped as QuickStudentHit[]);
      } else {
        setStudentHits([]);
      }
      setSearchingStudents(false);
    }, 170);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mode, query, canViewStudents, profile, activeWing, activeCampId]);

  const jumpToStudent = (s: QuickStudentHit, dest: "students" | "counter" = "students") => {
    const q = s.registration_no || s.full_name;
    if (dest === "counter") {
      router.push(`/counter?search=${encodeURIComponent(q)}`);
      window.dispatchEvent(new CustomEvent("induccion:counter-jump", { detail: { search: q } }));
    } else {
      router.push(`/students?search=${encodeURIComponent(q)}&view=${encodeURIComponent(s.id)}`);
      window.dispatchEvent(
        new CustomEvent("induccion:student-jump", { detail: { id: s.id, search: q } })
      );
    }
    onClose();
  };

  useEffect(() => {
    if (!recordingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecordingId(null);
        return;
      }
      const combo = formatKeyEvent(e);
      if (!combo) return;

      const updatedBindings = { ...config.bindings };
      (Object.keys(updatedBindings) as ShortcutActionId[]).forEach((k) => {
        if (k !== recordingId && updatedBindings[k]?.toLowerCase() === combo.toLowerCase()) {
          updatedBindings[k] = "";
        }
      });
      updatedBindings[recordingId] = combo;

      onConfigChange({ ...config, bindings: updatedBindings });
      setRecordingId(null);
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recordingId, config, onConfigChange]);

  const paletteItems = useMemo<PaletteEntry[]>(() => {
    const allowedDefs = SHORTCUT_DEFINITIONS.filter((d) =>
      d.mod ? can(d.mod, "view") : d.id !== "open_palette"
    );
    const cmdList: Extract<PaletteEntry, { kind: "command" }>[] = allowedDefs.map((d) => ({
      kind: "command",
      key: `cmd-${d.id}`,
      id: d.id,
      label: d.label,
      category: d.category,
      keys: config.bindings[d.id] || "",
    }));

    cmdList.push({
      kind: "command",
      key: "cmd-logout",
      id: "logout",
      label: "Sign out of workspace",
      category: "Workspace",
      keys: "",
    });

    const q = query.trim().toLowerCase();
    const filteredCmds = !q
      ? cmdList
      : cmdList.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q)
        );

    const studentEntries: Extract<PaletteEntry, { kind: "student" }>[] = studentHits.map(
      (s) => ({
        kind: "student",
        key: `stu-${s.id}`,
        student: s,
      })
    );

    return [...studentEntries, ...filteredCmds];
  }, [query, can, config.bindings, studentHits]);

  useEffect(() => {
    if (mode !== "palette") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => (paletteItems.length ? (i + 1) % paletteItems.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) =>
          paletteItems.length ? (i - 1 + paletteItems.length) % paletteItems.length : 0
        );
      } else if (e.key === "Enter" && paletteItems[activeIdx]) {
        e.preventDefault();
        const selected = paletteItems[activeIdx];
        if (selected.kind === "student") {
          jumpToStudent(selected.student, "students");
        } else {
          onRunAction(selected.id);
          onClose();
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, paletteItems, activeIdx, onRunAction, onClose]);

  if (!mode) return null;

  const togglePinned = (id: ShortcutActionId) => {
    const exists = config.pinnedNav.includes(id);
    if (exists) {
      onConfigChange({
        ...config,
        pinnedNav: config.pinnedNav.filter((x) => x !== id),
      });
    } else if (config.pinnedNav.length < 4) {
      onConfigChange({
        ...config,
        pinnedNav: [...config.pinnedNav, id],
      });
    }
  };

  const resetDefaults = () => {
    const def = getDefaultShortcutsConfig();
    onConfigChange({
      ...config,
      enabled: true,
      bindings: def.bindings,
      pinnedNav: def.pinnedNav,
    });
  };

  const navDefs = SHORTCUT_DEFINITIONS.filter(
    (d) => d.category === "Navigation" && (!d.mod || can(d.mod, "view"))
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 pt-14 sm:pt-20 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !recordingId) onClose();
      }}
    >
      <div className="card w-full max-w-2xl max-h-[85dvh] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Mode Tabs */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#e8eeea] bg-[#f8faf9] px-5 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onModeChange("palette")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                mode === "palette"
                  ? "bg-forest text-white shadow-sm"
                  : "text-slate-600 hover:bg-mint-soft"
              }`}
            >
              <Command size={13} />
              Quick Command
            </button>
            <button
              type="button"
              onClick={() => onModeChange("setup")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                mode === "setup"
                  ? "bg-forest text-white shadow-sm"
                  : "text-slate-600 hover:bg-mint-soft"
              }`}
            >
              <Keyboard size={13} />
              Shortcuts Setup
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
          >
            <X size={16} />
          </button>
        </div>

        {mode === "palette" ? (
          <div>
            <div className="flex items-center gap-3 border-b border-[#edf2ef] px-5 py-3.5">
              <Search size={17} className="text-slate-400 shrink-0" />
              <input
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIdx(0);
                }}
                placeholder={
                  canViewStudents
                    ? "Search student name, Reg ID, mobile — or jump to a page/command..."
                    : "Jump to a page or run a workspace command..."
                }
                className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
              />
              {searchingStudents && (
                <Loader2 size={15} className="animate-spin text-forest shrink-0" />
              )}
              <kbd className="hidden sm:inline-block rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                ESC
              </kbd>
            </div>

            <div className="max-h-96 overflow-y-auto p-2.5 space-y-1">
              {paletteItems.length ? (
                paletteItems.map((item, idx) =>
                  item.kind === "student" ? (
                    <div
                      key={item.key}
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={() => jumpToStudent(item.student, "students")}
                      role="button"
                      tabIndex={0}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left cursor-pointer transition ${
                        idx === activeIdx
                          ? "bg-mint-soft text-forest"
                          : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-forest">
                          <User size={15} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-slate-900">
                              {item.student.full_name}
                            </span>
                            {item.student.registration_no && (
                              <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-forest">
                                {item.student.registration_no}
                              </span>
                            )}
                            {item.student.arrived && (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                Arrived
                              </span>
                            )}
                            {item.student.is_sick && (
                              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                                Sick
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">
                            {[
                              item.student.class_grade,
                              item.student.gender,
                              item.student.division,
                              item.student.zone,
                              item.student.parent_phone,
                              item.student.dorm_seat_no ? `Seat ${item.student.dorm_seat_no}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "Student Record"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {canViewCounter && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              jumpToStudent(item.student, "counter");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#d6e2dc] bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-forest hover:text-forest"
                          >
                            <Receipt size={11} /> Counter
                          </button>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-lg bg-forest px-2 py-1 text-[11px] font-semibold text-white">
                          View <ArrowRight size={11} />
                        </span>
                      </div>
                    </div>
                  ) : (
                    <button
                      key={item.key}
                      type="button"
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={() => {
                        onRunAction(item.id);
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition ${
                        idx === activeIdx
                          ? "bg-mint-soft text-forest"
                          : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {item.id === "toggle_dark" ? (
                          config.darkMode ? (
                            <Sun size={15} className="text-gold" />
                          ) : (
                            <Moon size={15} className="text-slate-400" />
                          )
                        ) : item.id === "toggle_sidebar" ? (
                          <PanelLeft size={15} className="text-slate-400" />
                        ) : item.id === "logout" ? (
                          <LogOut size={15} className="text-red-500" />
                        ) : (
                          <ArrowRight size={15} className="text-emerald-600" />
                        )}
                        <div>
                          <div className="text-sm font-semibold">{item.label}</div>
                          <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                            {item.category}
                          </div>
                        </div>
                      </div>
                      {item.keys && (
                        <kbd className="rounded-lg border border-[#d6e2dc] bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 shadow-sm">
                          {item.keys}
                        </kbd>
                      )}
                    </button>
                  )
                )
              ) : (
                <div className="py-10 text-center text-sm text-slate-400">
                  No matching students, pages, or commands.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-6">
            {/* Master Toggles */}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center justify-between rounded-2xl border border-[#e3eae6] bg-[#f8faf9] px-4 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Keyboard Shortcuts
                  </div>
                  <div className="text-xs text-slate-500">
                    Enable global key combinations
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={config.enabled}
                  onChange={(e) =>
                    onConfigChange({ ...config, enabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-forest"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl border border-[#e3eae6] bg-[#f8faf9] px-4 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-slate-900">Dark Mode</div>
                  <div className="text-xs text-slate-500">
                    OLED dark theme (with pickers)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={config.darkMode}
                  onChange={(e) =>
                    onConfigChange({ ...config, darkMode: e.target.checked })
                  }
                  className="h-4 w-4 accent-forest"
                />
              </label>
            </div>

            {/* Pinned Header Shortcuts */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <Pin size={14} className="text-gold" />
                    Pinned Top-Bar Shortcuts
                  </div>
                  <p className="text-xs text-slate-500">
                    Choose up to 4 quick-jump pills displayed in the top bar
                  </p>
                </div>
                <span className="text-xs font-semibold text-forest">
                  {config.pinnedNav.length}/4 pinned
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {navDefs.map((d) => {
                  const pinned = config.pinnedNav.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => togglePinned(d.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        pinned
                          ? "border-forest bg-mint-soft text-forest"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      {pinned && <Check size={12} />}
                      {d.label.replace("Go to ", "")}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Keybinding Editor */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Keybinding Customization
                  </h3>
                  <p className="text-xs text-slate-500">
                    Click any key badge to record a new shortcut combination
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetDefaults}
                  className="btn-secondary py-1.5 text-xs"
                >
                  <RotateCcw size={13} /> Reset defaults
                </button>
              </div>

              <div className="overflow-hidden rounded-2xl border border-[#e3eae6]">
                <table className="table w-full">
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>Category</th>
                      <th className="text-right">Shortcut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SHORTCUT_DEFINITIONS.filter((d) =>
                      d.mod ? can(d.mod, "view") : true
                    ).map((d) => {
                      const isRec = recordingId === d.id;
                      const current = config.bindings[d.id] || "";
                      return (
                        <tr key={d.id}>
                          <td className="font-semibold text-slate-800">{d.label}</td>
                          <td className="text-xs text-slate-500">{d.category}</td>
                          <td className="text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setRecordingId(isRec ? null : d.id)}
                                className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                                  isRec
                                    ? "border-emerald-500 bg-emerald-50 text-emerald-700 animate-pulse"
                                    : "border-slate-200 bg-white text-slate-700 hover:border-forest"
                                }`}
                              >
                                {isRec
                                  ? "Press keys…"
                                  : current || "Unbound (click to set)"}
                              </button>
                              {current && !isRec && (
                                <button
                                  type="button"
                                  title="Clear shortcut"
                                  onClick={() =>
                                    onConfigChange({
                                      ...config,
                                      bindings: { ...config.bindings, [d.id]: "" },
                                    })
                                  }
                                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                                >
                                  <X size={13} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
