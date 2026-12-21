"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import { formatIstDateTime12h } from "@/lib/dateTime";
import { recordMatchesCamp, studentMatchesWing } from "@/lib/campWing";
import {
  HeartPulse,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Download,
  FileText,
  Shield,
  X,
  UserCheck,
  Clock,
  Phone,
  Stethoscope,
} from "lucide-react";

const SICK_REASON_PRESETS = [
  "Fever / High Temp",
  "Headache / Migraine",
  "Stomach Ache / Gastric",
  "Cold / Cough / Flu",
  "Dizziness / Fatigue",
  "Injury / Sprain",
  "Allergy / Skin Issue",
  "Resting in Dorm / Sick Bay",
];

function fmtIst(iso: string | null | undefined): string {
  return formatIstDateTime12h(iso, true);
}

export default function SickBayPage() {
  const { profile, can, activeWing, activeCampId, boysCampId, campAccess } = useAuth();
  const canView = can("medical", "view");
  const canEdit = can("medical", "edit") || can("medical", "create");
  const canExport = can("medical", "export");

  const isFullAdminOrMedical =
    profile?.role === "super_admin" ||
    profile?.role === "girls_sub_admin" ||
    profile?.role === "camp_director" ||
    profile?.role === "camp_coordinator" ||
    profile?.role === "medical" ||
    campAccess.isSubAdmin ||
    campAccess.isCampusPrincipal;

  const [students, setStudents] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [dorms, setDorms] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [userNames, setUserNames] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const [tab, setTab] = useState<"sick" | "roster" | "history">("sick");
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("all");

  // Mark Sick Modal
  const [sickModalStudent, setSickModalStudent] = useState<any | null>(null);
  const [reasonInput, setReasonInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    const [{ data: st }, { data: tm }, { data: dm }, { data: lg }, { data: profs }] =
      await Promise.all([
        supabase
          .from("students")
          .select(
            "id,registration_no,full_name,gender,class_grade,division,team_id,dormitory_id,dorm_seat_no,parent_phone,emergency_phone,arrived,is_sick,sick_reason,sick_notes,sick_since,sick_marked_by,sick_recovered_at,camp_id"
          )
          .eq("archived", false)
          .eq("arrived", true)
          .order("full_name"),
        supabase.from("teams").select("id,code,name,mentor_id,camp_id").order("code"),
        supabase.from("dormitories").select("id,room_name,camp_id"),
        supabase
          .from("student_sick_logs")
          .select("*, students(registration_no,full_name,team_id,gender,camp_id)")
          .order("marked_at", { ascending: false })
          .limit(300),
        supabase.from("profiles").select("id,full_name"),
      ]);

    const scopedStudentsList = ((st as any[]) || []).filter((s) =>
      studentMatchesWing(s, activeWing, activeCampId)
    );
    const scopedStudentIds = new Set(scopedStudentsList.map((s) => s.id));
    setStudents(scopedStudentsList);
    setTeams(
      ((tm as any[]) || []).filter((t) =>
        recordMatchesCamp(t, activeCampId, boysCampId)
      )
    );
    setDorms(
      ((dm as any[]) || []).filter((d) =>
        recordMatchesCamp(d, activeCampId, boysCampId)
      )
    );
    setLogs(
      ((lg as any[]) || []).filter((l) => {
        if (l.student_id && scopedStudentIds.has(l.student_id)) return true;
        if (l.students) {
          return studentMatchesWing(l.students, activeWing, activeCampId);
        }
        return false;
      })
    );
    setUserNames(new Map((profs || []).map((p: any) => [p.id, p.full_name])));
    setLoading(false);
  };

  useEffect(() => {
    if (canView) loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, activeWing, activeCampId]);

  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const dormMap = useMemo(
    () => new Map(dorms.map((d) => [d.id, d.room_name])),
    [dorms]
  );

  const mentoredTeamIds = useMemo(() => {
    if (!profile?.id) return new Set<string>();
    return new Set(teams.filter((t) => t.mentor_id === profile.id).map((t) => t.id));
  }, [teams, profile?.id]);

  // Scope: Admins & Medical see all arrived students; Team Mentors see their mentored team(s) only!
  const scopedStudents = useMemo(() => {
    if (isFullAdminOrMedical) return students;
    if (mentoredTeamIds.size > 0) {
      return students.filter((s) => s.team_id && mentoredTeamIds.has(s.team_id));
    }
    return students;
  }, [students, isFullAdminOrMedical, mentoredTeamIds]);

  const sickStudents = useMemo(
    () => scopedStudents.filter((s) => Boolean(s.is_sick)),
    [scopedStudents]
  );

  const canManageStudent = (s: any) => {
    if (isFullAdminOrMedical) return true;
    if (!canEdit) return false;
    if (mentoredTeamIds.size > 0) {
      return Boolean(s.team_id && mentoredTeamIds.has(s.team_id));
    }
    return true;
  };

  const openMarkSickModal = (s: any) => {
    setSickModalStudent(s);
    setReasonInput(s.sick_reason || "");
    setNotesInput(s.sick_notes || "");
  };

  const submitMarkSick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sickModalStudent || !reasonInput.trim()) return;
    setSaving(true);
    const { error } = await supabase.rpc("mark_student_sick", {
      p_student_id: sickModalStudent.id,
      p_is_sick: true,
      p_reason: reasonInput.trim(),
      p_notes: notesInput.trim() || null,
    });
    setSaving(false);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Marked ${sickModalStudent.full_name} as SICK (${reasonInput.trim()}). Class teachers cannot mark attendance until recovered.`,
      });
      setSickModalStudent(null);
      await loadData();
    }
  };

  const markRecovered = async (s: any) => {
    setSaving(true);
    const { error } = await supabase.rpc("mark_student_sick", {
      p_student_id: s.id,
      p_is_sick: false,
      p_reason: null,
      p_notes: null,
    });
    setSaving(false);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Cleared sick status for ${s.full_name}. Student can now attend classes and have attendance taken.`,
      });
      await loadData();
    }
  };

  const filteredList = useMemo(() => {
    const base = tab === "sick" ? sickStudents : scopedStudents;
    const q = search.trim().toLowerCase();
    return base.filter((s) => {
      if (teamFilter !== "all" && s.team_id !== teamFilter) return false;
      if (!q) return true;
      return (
        (s.full_name || "").toLowerCase().includes(q) ||
        (s.registration_no || "").toLowerCase().includes(q) ||
        (s.sick_reason || "").toLowerCase().includes(q) ||
        (s.division || "").toLowerCase().includes(q)
      );
    });
  }, [tab, sickStudents, scopedStudents, teamFilter, search]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (
        !isFullAdminOrMedical &&
        mentoredTeamIds.size > 0 &&
        !mentoredTeamIds.has(l.students?.team_id)
      ) {
        return false;
      }
      if (teamFilter !== "all" && l.students?.team_id !== teamFilter) return false;
      if (!q) return true;
      return (
        (l.students?.full_name || "").toLowerCase().includes(q) ||
        (l.students?.registration_no || "").toLowerCase().includes(q) ||
        (l.reason || "").toLowerCase().includes(q)
      );
    });
  }, [logs, isFullAdminOrMedical, mentoredTeamIds, teamFilter, search]);

  const handleExport = (kind: "csv" | "pdf") => {
    const cols: ExportColumn[] = [
      { key: "registration_no", label: "Reg ID" },
      { key: "full_name", label: "Student Name" },
      { key: "team", label: "Team" },
      { key: "health", label: "Status" },
      { key: "sick_reason", label: "Reason / Condition" },
      { key: "sick_notes", label: "Care Notes" },
      { key: "since", label: "Marked Sick At (IST)" },
      { key: "dorm", label: "Dorm / Seat" },
      { key: "emergency_phone", label: "Emergency Contact" },
    ];
    const rows = filteredList.map((s) => {
      const tm = s.team_id ? teamMap.get(s.team_id) : null;
      return {
        registration_no: s.registration_no || "—",
        full_name: s.full_name,
        team: tm ? `${tm.code} · ${tm.name}` : "—",
        health: s.is_sick ? "SICK" : "Fit / Active",
        sick_reason: s.sick_reason || "—",
        sick_notes: s.sick_notes || "—",
        since: s.is_sick ? fmtIst(s.sick_since) : "—",
        dorm: s.dorm_seat_no
          ? `${s.dormitory_id ? dormMap.get(s.dormitory_id) || "" : ""} (${s.dorm_seat_no})`
          : "—",
        emergency_phone: s.emergency_phone || s.parent_phone || "—",
      };
    });
    if (kind === "csv") exportRowsToCsv(rows, cols, "induccion-sick-bay.csv");
    else exportRowsToPdf(rows, cols, { title: "Sick Bay & Student Health Report", filename: "induccion-sick-bay.pdf" });
  };

  if (!canView) {
    return (
      <div className="card p-10 text-center">
        <Shield size={28} className="mx-auto text-slate-400" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Restricted Access</h2>
        <p className="mt-1 text-sm text-slate-500">
          Ask an administrator in Users &amp; Roles to grant Sick Bay &amp; Health access.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Medical &amp; Team Mentor Care
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            Sick Bay &amp; Student Health Monitor
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Mark students as Sick with symptoms/reasons, monitor recovery, and automatically block class attendance while resting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <button
                type="button"
                disabled={!filteredList.length}
                onClick={() => handleExport("csv")}
                className="btn-secondary"
              >
                <Download size={15} /> CSV
              </button>
              <button
                type="button"
                disabled={!filteredList.length}
                onClick={() => handleExport("pdf")}
                className="btn-secondary"
              >
                <FileText size={15} /> PDF
              </button>
            </>
          )}
          <button type="button" onClick={loadData} disabled={loading} className="btn">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Currently Sick
            </div>
            <div className="mt-1 text-2xl font-extrabold text-rose-700">
              {sickStudents.length}
            </div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
            <HeartPulse size={18} />
          </div>
        </div>
        <div className="card p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Fit / In Class
            </div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-700">
              {scopedStudents.length - sickStudents.length}
            </div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <UserCheck size={18} />
          </div>
        </div>
        <div className="card p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Total Cases Logged
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">{logs.length}</div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <Stethoscope size={18} />
          </div>
        </div>
        <div className="card p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Recovered Cases
            </div>
            <div className="mt-1 text-2xl font-extrabold text-forest">
              {logs.filter((l) => l.status === "recovered").length}
            </div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint-soft text-forest">
            <CheckCircle2 size={18} />
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 size={16} className="text-emerald-600" />
            ) : (
              <AlertCircle size={16} className="text-red-600" />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 opacity-60 hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#e4ebe7] pb-3">
        <button
          type="button"
          onClick={() => setTab("sick")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${
            tab === "sick"
              ? "bg-rose-700 text-white shadow-sm"
              : "bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-700"
          }`}
        >
          <HeartPulse size={15} /> Currently Sick ({sickStudents.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("roster")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${
            tab === "roster"
              ? "bg-forest text-white shadow-sm"
              : "bg-white text-slate-600 hover:bg-mint-soft"
          }`}
        >
          <UserCheck size={15} />{" "}
          {isFullAdminOrMedical ? `All Arrived Students (${scopedStudents.length})` : `My Team Students (${scopedStudents.length})`}
        </button>
        <button
          type="button"
          onClick={() => setTab("history")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${
            tab === "history"
              ? "bg-forest text-white shadow-sm"
              : "bg-white text-slate-600 hover:bg-mint-soft"
          }`}
        >
          <Clock size={15} /> Monitoring &amp; Recovery History ({filteredLogs.length})
        </button>
      </div>

      {/* Filters */}
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-1 items-center gap-2 min-w-[200px] rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-2">
          <Search size={15} className="text-slate-400 shrink-0" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student name, Reg ID, or reason..."
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>
        {(isFullAdminOrMedical || mentoredTeamIds.size > 1) && (
          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="input w-auto text-xs font-semibold"
          >
            <option value="all">All Teams</option>
            {(isFullAdminOrMedical
              ? teams
              : teams.filter((t) => mentoredTeamIds.has(t.id))
            ).map((t) => (
              <option key={t.id} value={t.id}>
                {t.code} · {t.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* List View: Sick / All Roster */}
      {tab !== "history" ? (
        <div className="card overflow-hidden">
          <div className="md:hidden divide-y divide-[#eef2ef]">
            {filteredList.map((s) => {
              const tm = s.team_id ? teamMap.get(s.team_id) : null;
              const allowed = canManageStudent(s);
              return (
                <div key={s.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900">{s.full_name}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          {s.registration_no}
                        </span>
                        {tm && (
                          <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[10px] font-semibold text-forest">
                            {tm.code}
                          </span>
                        )}
                        {s.is_sick && (
                          <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-bold text-rose-800">
                            SICK
                          </span>
                        )}
                      </div>
                    </div>
                    {allowed && (
                      s.is_sick ? (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => openMarkSickModal(s)}
                            className="btn-secondary py-1.5 px-2.5 text-xs"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => markRecovered(s)}
                            className="rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Recover
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openMarkSickModal(s)}
                          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                        >
                          Mark Sick
                        </button>
                      )
                    )}
                  </div>
                  {s.is_sick && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-900 space-y-1">
                      <div>
                        <strong>Reason:</strong> {s.sick_reason}
                      </div>
                      {s.sick_notes && (
                        <div>
                          <strong>Notes:</strong> {s.sick_notes}
                        </div>
                      )}
                      <div className="text-[11px] text-rose-700 font-mono">
                        Since {fmtIst(s.sick_since)}
                        {s.dorm_seat_no ? ` · Seat: ${s.dorm_seat_no}` : ""}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {!filteredList.length && (
              <div className="py-10 text-center text-sm text-slate-400">
                {tab === "sick"
                  ? "No students are currently marked sick."
                  : "No arrived students in your scope yet."}
              </div>
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Reg ID</th>
                  <th>Team / Dorm</th>
                  <th>Health Status &amp; Reason</th>
                  <th>Contact</th>
                  <th className="sticky right-0 z-10 bg-[#f6f9f7] text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredList.map((s) => {
                  const tm = s.team_id ? teamMap.get(s.team_id) : null;
                  const dorm = s.dormitory_id ? dormMap.get(s.dormitory_id) : null;
                  const allowed = canManageStudent(s);
                  return (
                    <tr key={s.id} className={s.is_sick ? "bg-rose-50/40" : undefined}>
                      <td className="font-semibold text-slate-900">{s.full_name}</td>
                      <td>
                        <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-700">
                          {s.registration_no || "—"}
                        </span>
                      </td>
                      <td className="text-xs">
                        <div>
                          {tm ? (
                            <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-semibold text-forest">
                              {tm.code} · {tm.name}
                            </span>
                          ) : (
                            "—"
                          )}
                        </div>
                        {s.dorm_seat_no && (
                          <div className="text-[11px] text-slate-500 mt-1">
                            {dorm ? `${dorm} · ` : ""}Seat {s.dorm_seat_no}
                          </div>
                        )}
                      </td>
                      <td>
                        {s.is_sick ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-200 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                              <HeartPulse size={11} /> SICK · {s.sick_reason}
                            </span>
                            {s.sick_notes && (
                              <div className="text-xs text-slate-600">{s.sick_notes}</div>
                            )}
                            <div className="font-mono text-[10px] text-rose-600">
                              Since {fmtIst(s.sick_since)}
                              {s.sick_marked_by && userNames.get(s.sick_marked_by)
                                ? ` · Marked by ${userNames.get(s.sick_marked_by)}`
                                : ""}
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                            Fit / In Class
                          </span>
                        )}
                      </td>
                      <td className="font-mono text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Phone size={11} className="text-slate-400" />
                          {s.emergency_phone || s.parent_phone || "—"}
                        </span>
                      </td>
                      <td className="sticky right-0 z-10 bg-white whitespace-nowrap text-right">
                        {allowed ? (
                          s.is_sick ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openMarkSickModal(s)}
                                className="btn-secondary py-1.5 px-3 text-xs"
                              >
                                Update Reason
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => markRecovered(s)}
                                className="rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                              >
                                Mark Recovered ✓
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openMarkSickModal(s)}
                              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-700 hover:text-white transition"
                            >
                              Mark Sick
                            </button>
                          )
                        ) : (
                          <span className="text-xs text-slate-400">Read-Only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!filteredList.length && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-400">
                      {tab === "sick"
                        ? "No students are currently marked sick."
                        : "No matching arrived students found."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>Marked At (IST)</th>
                  <th>Student</th>
                  <th>Status</th>
                  <th>Reason &amp; Notes</th>
                  <th>Marked By / Recovered By</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="font-mono text-xs text-slate-700 whitespace-nowrap">
                      <div>{fmtIst(l.marked_at)}</div>
                      {l.recovered_at && (
                        <div className="text-[10px] text-emerald-700">
                          Recovered: {fmtIst(l.recovered_at)}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="font-semibold text-slate-900">
                        {l.students?.full_name || "—"}
                      </div>
                      <div className="font-mono text-[10px] text-forest">
                        {l.students?.registration_no || "—"}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${
                          l.status === "sick"
                            ? "bg-rose-100 text-rose-800 border border-rose-200"
                            : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        }`}
                      >
                        {l.status}
                      </span>
                    </td>
                    <td className="text-xs text-slate-700">
                      <div className="font-semibold">{l.reason}</div>
                      {l.notes && <div className="text-slate-500">{l.notes}</div>}
                    </td>
                    <td className="text-xs text-slate-600">
                      <div>
                        Marked: <strong>{l.marked_by ? userNames.get(l.marked_by) || "Staff" : "—"}</strong>
                      </div>
                      {l.recovered_by && (
                        <div className="text-emerald-700">
                          Recovered: {userNames.get(l.recovered_by) || "Staff"}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
                {!filteredLogs.length && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-400">
                      No sick bay logs recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Mark / Edit Sick Student Modal */}
      {sickModalStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={submitMarkSick}
            className="card my-auto flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {sickModalStudent.is_sick ? "Update Sick Details" : "Mark Student Sick"}
                </h2>
                <p className="text-xs text-slate-500">
                  {sickModalStudent.full_name} ({sickModalStudent.registration_no})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSickModalStudent(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                  Common Symptoms / Reasons (tap to fill):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SICK_REASON_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setReasonInput(preset)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        reasonInput === preset
                          ? "bg-rose-700 text-white"
                          : "bg-[#f8faf9] border border-[#dce4df] text-slate-700 hover:bg-rose-50 hover:text-rose-700"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Sick Reason / Condition <span className="text-red-500">*</span>
                <input
                  required
                  className="input mt-1.5"
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  placeholder="e.g. Fever 101°F, Resting in Dorm"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Care / Medication / Doctor Notes (optional)
                <textarea
                  rows={2}
                  className="input mt-1.5"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="e.g. Given paracetamol, parent informed, check after 2 hours"
                />
              </label>

              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                While marked <strong>SICK</strong>, teachers taking class attendance will see this student as Sick and <strong>cannot take attendance</strong> until marked Recovered.
              </div>
            </div>

            <div className="flex shrink-0 justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSickModalStudent(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Confirm Sick Status"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
