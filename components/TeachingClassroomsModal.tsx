"use client";

import { useMemo, useState } from "react";
import {
  buildEqualMixedClassroomSplit,
  createDefaultTeachingClassrooms,
  type TeachingClassroom,
  type TeachingClassroomsConfig,
} from "@/lib/teachingClassrooms";
import { formatDateDmy, formatTimeRange12h } from "@/lib/dateTime";
import {
  X,
  Plus,
  Trash2,
  Wand2,
  Users,
  Search,
  Save,
  BookOpen,
  ArrowRightLeft,
  Check,
  Sparkles,
} from "lucide-react";

type TeamLite = { id: string; code: string; name: string };
type StaffLite = { id: string; full_name: string; role: string };
type SessionLite = {
  id: string;
  title: string;
  session_date: string;
  start_time: string | null;
  end_time: string | null;
  session_kind?: string | null;
  is_joint?: boolean;
};

export function TeachingClassroomsModal({
  config,
  students,
  teams,
  teachers,
  teachingSessions,
  onSave,
  onClose,
}: {
  config: TeachingClassroomsConfig;
  students: any[];
  teams: TeamLite[];
  teachers: StaffLite[];
  teachingSessions: SessionLite[];
  onSave: (nextConfig: TeachingClassroomsConfig, applyToAllSessions: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<TeachingClassroomsConfig>(() => ({
    classrooms: config.classrooms.map((c) => ({
      ...c,
      teacher_ids: [...(c.teacher_ids || [])],
      student_ids: [...(c.student_ids || [])],
    })),
    sessionModes: { ...(config.sessionModes || {}) },
    periodClassroomMap: { ...(config.periodClassroomMap || {}) },
    customPeriodStudentIds: { ...(config.customPeriodStudentIds || {}) },
  }));

  const [activeTab, setActiveTab] = useState<"classrooms" | "sessions">("classrooms");
  const [selectedCid, setSelectedCid] = useState<string>(
    () => config.classrooms[0]?.id || "all"
  );
  const [splitPool, setSplitPool] = useState<"all" | "arrived">(() =>
    students.some((s) => Boolean(s.arrived)) ? "arrived" : "all"
  );
  const [mixAcrossTeams, setMixAcrossTeams] = useState(true);
  const [keepExisting, setKeepExisting] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("all");
  const [saving, setSaving] = useState(false);
  const [applyToAllOnSave, setApplyToAllOnSave] = useState(true);

  const activeStudents = useMemo(
    () => students.filter((s) => !s.archived),
    [students]
  );
  const studentMap = useMemo(
    () => new Map(activeStudents.map((s) => [s.id, s])),
    [activeStudents]
  );
  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const teacherMap = useMemo(
    () => new Map(teachers.map((t) => [t.id, t])),
    [teachers]
  );

  // Map studentId -> classroomId
  const studentClassroomMap = useMemo(() => {
    const map = new Map<string, string>();
    draft.classrooms.forEach((c) => {
      (c.student_ids || []).forEach((sid) => {
        if (!map.has(sid)) map.set(sid, c.id);
      });
    });
    return map;
  }, [draft.classrooms]);

  const addClassroom = () => {
    const idx = draft.classrooms.length + 1;
    const newId = `cr-${Date.now().toString(36)}`;
    const nextCls: TeachingClassroom = {
      id: newId,
      code: `CR${String(idx).padStart(2, "0")}`,
      name: `CLASSROOM ${idx}`,
      venue: `CLASSROOM ${idx}`,
      teacher_ids: [],
      student_ids: [],
    };
    setDraft((prev) => ({
      ...prev,
      classrooms: [...prev.classrooms, nextCls],
    }));
    setSelectedCid(newId);
  };

  const resetFourClassrooms = () => {
    const defaults = createDefaultTeachingClassrooms();
    setDraft((prev) => ({
      ...prev,
      classrooms: defaults,
    }));
    setSelectedCid(defaults[0].id);
  };

  const updateClassroom = (cid: string, patch: Partial<TeachingClassroom>) => {
    setDraft((prev) => ({
      ...prev,
      classrooms: prev.classrooms.map((c) => (c.id === cid ? { ...c, ...patch } : c)),
    }));
  };

  const deleteClassroom = (cid: string) => {
    if (draft.classrooms.length <= 1) return;
    setDraft((prev) => {
      const remaining = prev.classrooms.filter((c) => c.id !== cid);
      if (selectedCid === cid) {
        setSelectedCid(remaining[0]?.id || "all");
      }
      return { ...prev, classrooms: remaining };
    });
  };

  const runEqualSplit = () => {
    const pool = activeStudents.filter((s) =>
      splitPool === "arrived" ? Boolean(s.arrived) : true
    );
    const nextClassrooms = buildEqualMixedClassroomSplit({
      candidateStudents: pool,
      targetClassrooms: draft.classrooms,
      allClassrooms: draft.classrooms,
      teams,
      mixAcrossTeams,
      keepExisting,
    });
    setDraft((prev) => ({ ...prev, classrooms: nextClassrooms }));
  };

  const moveStudentToClassroom = (studentId: string, targetClassroomId: string | null) => {
    setDraft((prev) => ({
      ...prev,
      classrooms: prev.classrooms.map((c) => {
        const filtered = (c.student_ids || []).filter((id) => id !== studentId);
        if (targetClassroomId && c.id === targetClassroomId) {
          return { ...c, student_ids: [...filtered, studentId] };
        }
        return { ...c, student_ids: filtered };
      }),
    }));
  };

  const toggleClassroomTeacher = (cid: string, tid: string) => {
    const cls = draft.classrooms.find((c) => c.id === cid);
    if (!cls) return;
    const exists = (cls.teacher_ids || []).includes(tid);
    updateClassroom(cid, {
      teacher_ids: exists
        ? cls.teacher_ids.filter((id) => id !== tid)
        : [...(cls.teacher_ids || []), tid],
    });
  };

  const selectedClassroom =
    draft.classrooms.find((c) => c.id === selectedCid) || null;

  const rosterList = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    const list =
      selectedCid === "unassigned"
        ? activeStudents.filter((s) => !studentClassroomMap.has(s.id))
        : selectedCid === "all"
        ? activeStudents
        : activeStudents.filter((s) => studentClassroomMap.get(s.id) === selectedCid);

    return list
      .filter((s) => {
        if (teamFilter !== "all" && (s.team_id || "") !== teamFilter) return false;
        if (!q) return true;
        return (
          s.full_name?.toLowerCase().includes(q) ||
          s.registration_no?.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        (a.full_name || "").localeCompare(b.full_name || "")
      );
  }, [activeStudents, selectedCid, studentClassroomMap, teamFilter, studentSearch]);

  const unassignedCount = useMemo(
    () => activeStudents.filter((s) => !studentClassroomMap.has(s.id)).length,
    [activeStudents, studentClassroomMap]
  );

  const handleSave = async () => {
    setSaving(true);
    try {
      const nextModes = { ...(draft.sessionModes || {}) };
      if (applyToAllOnSave) {
        teachingSessions.forEach((s) => {
          nextModes[s.id] = "classroom";
        });
      }
      await onSave(
        {
          ...draft,
          sessionModes: nextModes,
        },
        applyToAllOnSave
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center overflow-y-auto bg-black/50 p-3 sm:p-4 backdrop-blur-sm">
      <div className="card my-auto flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 sm:px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-forest">
              <BookOpen size={18} />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 uppercase">
                Teaching Session Classrooms (Mixed From Teams)
              </h2>
              <p className="text-xs text-slate-500">
                Split students equally across {draft.classrooms.length} classrooms for{" "}
                <strong>Teaching Sessions only</strong> — camp Teams remain unchanged.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-[#dce4df] bg-[#f8faf9] p-1">
              <button
                type="button"
                onClick={() => setActiveTab("classrooms")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTab === "classrooms"
                    ? "bg-forest text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Classrooms &amp; Equal Split
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("sessions")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTab === "sessions"
                    ? "bg-forest text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Teaching Sessions ({teachingSessions.length})
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
          {activeTab === "classrooms" ? (
            <>
              {/* Equal Auto-Split Toolbar */}
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-amber-950 uppercase flex items-center gap-1.5">
                      <Sparkles size={14} className="text-amber-700" /> Equal Team-Mixed Classroom Split
                    </div>
                    <p className="text-[11px] text-amber-900 mt-0.5">
                      Interleaves students from all {teams.length} teams and divides them equally across{" "}
                      <strong>{draft.classrooms.length} classrooms</strong>. You can manually move any student afterward.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={resetFourClassrooms}
                      className="btn-secondary py-1.5 text-xs"
                    >
                      4 Classrooms Preset
                    </button>
                    <button
                      type="button"
                      onClick={addClassroom}
                      className="btn-secondary py-1.5 text-xs"
                    >
                      <Plus size={13} /> Add Classroom
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <select
                    value={splitPool}
                    onChange={(e) => setSplitPool(e.target.value as "all" | "arrived")}
                    className="input w-auto py-1.5 text-xs font-semibold bg-white"
                  >
                    <option value="all">
                      All Active Students ({activeStudents.length})
                    </option>
                    <option value="arrived">
                      Arrived Students Only ({activeStudents.filter((s) => s.arrived).length})
                    </option>
                  </select>

                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mixAcrossTeams}
                      onChange={(e) => setMixAcrossTeams(e.target.checked)}
                      className="h-4 w-4 rounded accent-forest"
                    />
                    Mix across all teams equally
                  </label>

                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={keepExisting}
                      onChange={(e) => setKeepExisting(e.target.checked)}
                      className="h-4 w-4 rounded accent-forest"
                    />
                    Keep existing classroom placements
                  </label>

                  <button
                    type="button"
                    onClick={runEqualSplit}
                    className="btn py-1.5 text-xs ml-auto"
                  >
                    <Wand2 size={14} /> Split Equally Into {draft.classrooms.length} Classrooms
                  </button>
                </div>
              </div>

              {/* Classroom Cards */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {draft.classrooms.map((c) => {
                  const isSel = selectedCid === c.id;
                  const members = (c.student_ids || [])
                    .map((id) => studentMap.get(id))
                    .filter(Boolean);
                  const teamMix = new Map<string, number>();
                  members.forEach((m: any) => {
                    const code = m.team_id ? teamMap.get(m.team_id)?.code || "TM" : "NO-TM";
                    teamMix.set(code, (teamMix.get(code) || 0) + 1);
                  });

                  return (
                    <div
                      key={c.id}
                      onClick={() => setSelectedCid(c.id)}
                      className={`rounded-2xl border p-3.5 cursor-pointer transition space-y-2 ${
                        isSel
                          ? "border-forest bg-mint-soft/40 ring-2 ring-forest/20"
                          : "border-[#dce4df] bg-white hover:border-forest/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-forest px-2.5 py-0.5 font-mono text-[11px] font-bold text-white uppercase">
                          {c.code}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-forest">
                            {members.length} students
                          </span>
                          {draft.classrooms.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteClassroom(c.id);
                              }}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              title="Remove classroom"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="font-bold text-xs text-slate-900 uppercase truncate">
                        {c.name}
                      </div>
                      <div className="text-[11px] text-slate-500 uppercase truncate">
                        Venue: {c.venue || "Not set"}
                      </div>
                      <div className="text-[11px] text-slate-600 uppercase truncate">
                        Teacher:{" "}
                        {(c.teacher_ids || []).length
                          ? c.teacher_ids
                              .map((id) => teacherMap.get(id)?.full_name)
                              .filter(Boolean)
                              .join(", ")
                          : "Set per session"}
                      </div>
                      {teamMix.size > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {Array.from(teamMix.entries())
                            .sort((a, b) => a[0].localeCompare(b[0]))
                            .map(([tmCode, cnt]) => (
                              <span
                                key={tmCode}
                                className="rounded bg-white border border-[#dce4df] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700"
                              >
                                {tmCode}:{cnt}
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Selected Classroom Settings (Name, Venue, Default Teacher) */}
              {selectedClassroom && (
                <div className="rounded-2xl border border-[#dce4df] bg-[#f8faf9] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-forest">
                      Edit {selectedClassroom.code} — {selectedClassroom.name} Settings
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="block text-xs font-semibold text-slate-700">
                      Classroom Code
                      <input
                        className="input mt-1 font-mono uppercase bg-white"
                        value={selectedClassroom.code}
                        onChange={(e) =>
                          updateClassroom(selectedClassroom.id, {
                            code: e.target.value.toUpperCase(),
                          })
                        }
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Classroom Name
                      <input
                        className="input mt-1 uppercase bg-white"
                        value={selectedClassroom.name}
                        onChange={(e) =>
                          updateClassroom(selectedClassroom.id, {
                            name: e.target.value.toUpperCase(),
                          })
                        }
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Default Venue / Room
                      <input
                        className="input mt-1 uppercase bg-white"
                        value={selectedClassroom.venue || ""}
                        onChange={(e) =>
                          updateClassroom(selectedClassroom.id, {
                            venue: e.target.value.toUpperCase(),
                          })
                        }
                        placeholder="e.g. HALL A / ROOM 101"
                      />
                    </label>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-slate-700 mb-1.5">
                      Default Teaching Teacher(s) for {selectedClassroom.code} (optional — also editable per period)
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto rounded-xl border border-[#dce4df] bg-white p-2">
                      {teachers.map((t) => {
                        const checked = (selectedClassroom.teacher_ids || []).includes(t.id);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => toggleClassroomTeacher(selectedClassroom.id, t.id)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase transition ${
                              checked
                                ? "border-forest bg-forest text-white"
                                : "border-[#dce4df] bg-slate-50 text-slate-700 hover:bg-mint-soft"
                            }`}
                          >
                            {checked && <Check size={11} />}
                            {t.full_name}
                          </button>
                        );
                      })}
                      {!teachers.length && (
                        <span className="text-xs text-slate-400">No teacher profiles found.</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Student Mixing / Reassignment List */}
              <div className="rounded-2xl border border-[#dce4df] bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-[#f9fbfa] px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={selectedCid}
                      onChange={(e) => setSelectedCid(e.target.value)}
                      className="input w-auto py-1.5 text-xs font-bold uppercase"
                    >
                      {draft.classrooms.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} · {c.name} ({(c.student_ids || []).length})
                        </option>
                      ))}
                      <option value="all">ALL STUDENTS ({activeStudents.length})</option>
                      <option value="unassigned">UNASSIGNED ({unassignedCount})</option>
                    </select>

                    <select
                      value={teamFilter}
                      onChange={(e) => setTeamFilter(e.target.value)}
                      className="input w-auto py-1.5 text-xs font-semibold uppercase"
                    >
                      <option value="all">ALL CAMP TEAMS</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.code} · {t.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5">
                    <Search size={13} className="text-slate-400" />
                    <input
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Search student name or Reg ID..."
                      className="w-44 bg-transparent text-xs outline-none"
                    />
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-[#eef2ef]">
                  {rosterList.map((st) => {
                    const curCid = studentClassroomMap.get(st.id) || "";
                    const tm = st.team_id ? teamMap.get(st.team_id) : null;
                    return (
                      <div
                        key={st.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 uppercase truncate">
                            {st.full_name}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 font-mono text-[11px] text-slate-500">
                            <span>{st.registration_no || "—"}</span>
                            {tm && (
                              <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.2 text-[10px] font-bold text-amber-800 uppercase">
                                {tm.code} · {tm.name}
                              </span>
                            )}
                            {st.arrived && (
                              <span className="rounded bg-emerald-50 px-1.5 py-0.2 text-[10px] font-bold text-emerald-700 uppercase">
                                ARRIVED
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <ArrowRightLeft size={13} className="text-slate-400" />
                          <select
                            value={curCid}
                            onChange={(e) =>
                              moveStudentToClassroom(st.id, e.target.value || null)
                            }
                            className="input w-auto py-1 text-xs font-bold uppercase"
                          >
                            <option value="">Unassigned</option>
                            {draft.classrooms.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.code} · {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                  {!rosterList.length && (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No students in this filter. Click &ldquo;Split Equally&rdquo; above or switch filter.
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            /* Teaching Sessions Selection Tab */
            <div className="space-y-4">
              <div className="rounded-xl border border-[#dce4df] bg-[#f8faf9] px-4 py-3 text-xs text-slate-600">
                Only <strong>Teaching Sessions</strong> appear here. Toggle any Teaching Session between{" "}
                <strong>Mixed Classrooms ({draft.classrooms.length})</strong> and{" "}
                <strong>Camp Teams ({teams.length})</strong>. Meals, prayers, physical activities, walks, and ice-breaking stay untouched.
              </div>

              <div className="divide-y divide-[#eef2ef] rounded-2xl border border-[#dce4df] bg-white">
                {teachingSessions.map((s) => {
                  const mode = draft.sessionModes[s.id] === "classroom" ? "classroom" : "team";
                  return (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                    >
                      <div>
                        <div className="font-bold text-sm text-slate-900 uppercase">
                          {s.title}
                        </div>
                        <div className="text-xs font-mono text-slate-500 mt-0.5">
                          {formatDateDmy(s.session_date)} · {formatTimeRange12h(s.start_time, s.end_time)}
                        </div>
                      </div>
                      <div className="inline-flex rounded-xl border border-[#dce4df] bg-[#f8faf9] p-1">
                        <button
                          type="button"
                          onClick={() => {
                            setApplyToAllOnSave(false);
                            setDraft((prev) => ({
                              ...prev,
                              sessionModes: { ...prev.sessionModes, [s.id]: "team" },
                            }));
                          }}
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold uppercase transition ${
                            mode === "team"
                              ? "bg-forest text-white"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          Teams ({teams.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setApplyToAllOnSave(false);
                            setDraft((prev) => ({
                              ...prev,
                              sessionModes: { ...prev.sessionModes, [s.id]: "classroom" },
                            }));
                          }}
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold uppercase transition ${
                            mode === "classroom"
                              ? "bg-forest text-white"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          Classrooms ({draft.classrooms.length})
                        </button>
                      </div>
                    </div>
                  );
                })}
                {!teachingSessions.length && (
                  <div className="py-10 text-center text-sm text-slate-400">
                    No Teaching Sessions found in Programme Schedule yet.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-[#f9fbfa] px-5 sm:px-6 py-4">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={applyToAllOnSave}
              onChange={(e) => setApplyToAllOnSave(e.target.checked)}
              className="h-4 w-4 rounded accent-forest"
            />
            Apply {draft.classrooms.length} Mixed Classrooms to all Teaching Sessions now ({teachingSessions.length})
          </label>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="btn"
            >
              <Save size={14} />
              {saving ? "Saving & Syncing..." : "Save Classrooms & Sync Periods"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
