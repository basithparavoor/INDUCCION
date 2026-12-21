"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { TeachingModulesPortal } from "@/components/TeachingModulesPortal";
import { StaffNoticesPanel } from "@/components/StaffNoticesPanel";
import { resolvePermissions } from "@/lib/permissions";
import {
  recordMatchesCamp,
  studentMatchesWing,
  userBelongsToWing,
} from "@/lib/campWing";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import {
  formatDateDmy,
  formatIstTimeOnly12h,
  formatTime12h,
  formatTimeRange12h,
} from "@/lib/dateTime";
import {
  createEmptyTeachingClassroomsConfig,
  getPeriodCustomRosterIds,
  type TeachingClassroomsConfig,
} from "@/lib/teachingClassrooms";
import {
  BriefcaseBusiness,
  CalendarDays,
  Clock,
  ClipboardCheck,
  UsersRound,
  Building2,
  Award,
  ArrowUpRight,
  RefreshCw,
  Eye,
  X,
  Download,
  FileText,
  Lock,
  UserCog,
  Footprints,
} from "lucide-react";

function getNowIst() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  const hh = get("hour") === "24" ? "00" : get("hour");
  return {
    dateStr: `${get("year")}-${get("month")}-${get("day")}`,
    timeStr: `${hh}:${get("minute")}:${get("second")}`,
  };
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function isWithinPeriodWindow(
  p: any,
  nowIst: { dateStr: string; timeStr: string }
): boolean {
  if (!p) return false;
  if (p.attendance_required === false) return false;
  if (!p.enforce_time_window) return true;
  const start = String(p.start_time || "").length === 5 ? `${p.start_time}:00` : String(p.start_time || "");
  const end = String(p.end_time || "").length === 5 ? `${p.end_time}:59` : String(p.end_time || "");
  if (end < start) {
    // Overnight window: period_date from start until 23:59:59, OR next day 00:00:00 until end
    if (nowIst.dateStr === p.period_date) return nowIst.timeStr >= start;
    if (nowIst.dateStr === addDaysIso(p.period_date, 1)) return nowIst.timeStr <= end;
    return false;
  }
  if (nowIst.dateStr !== p.period_date) return false;
  return nowIst.timeStr >= start && nowIst.timeStr <= end;
}

function fmtTimeIst(iso: string | null | undefined): string {
  return formatIstTimeOnly12h(iso);
}

type AttendanceSessionGroup = {
  key: string;
  period: any | null;
  date: string;
  timeDisplay: string;
  lastMarkedAt: string;
  sessionTitle: string;
  teamLabel: string;
  isWithinTime: boolean;
  counts: { present: number; absent: number; late: number; excused: number; total: number };
  records: any[];
};

export default function MyScheduleAndDutiesPage() {
  const router = useRouter();
  const {
    profile,
    isViewingAsUser,
    startViewingAsUser,
    roleTemplates,
    can,
    activeWing,
    activeCampId,
    boysCampId,
    campAccess,
  } = useAuth();
  const canViewMySchedule = can("my_schedule", "view");
  const canViewAllSchedule = can("schedule", "view");
  const canEditAttendance = can("attendance", "edit");
  const canUseCounter = can("counter", "view");

  const isAdmin =
    !isViewingAsUser &&
    (profile?.role === "super_admin" ||
      profile?.role === "girls_sub_admin" ||
      profile?.role === "camp_director" ||
      profile?.role === "camp_coordinator" ||
      campAccess.isSubAdmin ||
      campAccess.isCampusPrincipal);

  const [staffList, setStaffList] = useState<any[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>("");

  const effectiveUserId = (isAdmin && selectedUserId) || profile?.id || "";
  const effectiveUser = useMemo(() => {
    if (isAdmin && selectedUserId) {
      return staffList.find((u) => u.id === selectedUserId) || profile;
    }
    return profile;
  }, [isAdmin, selectedUserId, staffList, profile]);
  const isViewingOtherUser = Boolean(
    isAdmin && profile?.id && effectiveUserId && effectiveUserId !== profile.id
  );
  const targetCanUseCounter = useMemo(() => {
    if (!effectiveUser) return false;
    if (!isViewingOtherUser) return canUseCounter;
    return Boolean(
      resolvePermissions(effectiveUser.role, roleTemplates, effectiveUser.permissions).counter?.view
    );
  }, [effectiveUser, isViewingOtherUser, canUseCounter, roleTemplates]);

  const [duties, setDuties] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [allPeriods, setAllPeriods] = useState<any[]>([]);
  const [periods, setPeriods] = useState<any[]>([]);
  const [teachingConfig, setTeachingConfig] = useState<TeachingClassroomsConfig>(
    createEmptyTeachingClassroomsConfig
  );
  const [counterSessions, setCounterSessions] = useState<any[]>([]);
  const [monitorSessions, setMonitorSessions] = useState<any[]>([]);
  const [morningWalkSessions, setMorningWalkSessions] = useState<any[]>([]);
  const [eventSpeakerSessions, setEventSpeakerSessions] = useState<any[]>([]);
  const [counterDesks, setCounterDesks] = useState<any[]>([]);
  const [halls, setHalls] = useState<any[]>([]);
  const [desks, setDesks] = useState<any[]>([]);
  const [myMarks, setMyMarks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowIst, setNowIst] = useState(() => getNowIst());
  const [viewingGroup, setViewingGroup] = useState<AttendanceSessionGroup | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowIst(getNowIst()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    supabase
      .from("profiles")
      .select("id,full_name,email,role,permissions")
      .eq("active", true)
      .order("full_name")
      .then(({ data }) =>
        setStaffList(
          ((data as any[]) || []).filter((u) =>
            userBelongsToWing(u, activeWing, roleTemplates)
          )
        )
      );
  }, [isAdmin, activeWing, roleTemplates]);

  const load = async () => {
    if (!effectiveUserId) return;
    setLoading(true);

    const [
      { data: dt },
      { data: tm },
      { data: per },
      { data: hl },
      { data: dk },
      { data: att },
      { data: cs },
      { data: ms },
    ] = await Promise.all([
      supabase
        .from("staff_assignments")
        .select("*")
        .eq("profile_id", effectiveUserId)
        .order("created_at", { ascending: false }),
      supabase.from("teams").select("id,code,name,mentor_id,camp_id").order("code"),
      supabase
        .from("camp_periods")
        .select("*")
        .order("period_date", { ascending: true })
        .order("start_time", { ascending: true }),
      supabase
        .from("exam_halls")
        .select("*")
        .eq("invigilator_id", effectiveUserId)
        .order("hall_code"),
      supabase
        .from("viva_desks")
        .select("*")
        .eq("desk_user_id", effectiveUserId)
        .order("desk_code"),
      supabase
        .from("attendance_records")
        .select(
          "id,period_id,attendance_date,session_label,status,created_at,updated_at,students(id,registration_no,full_name,gender,camp_id)"
        )
        .eq("marked_by", effectiveUserId)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("sessions")
        .select("id,title,session_date,start_time,end_time,venue,lead_name,notes,joint_teacher_ids,session_kind,camp_id")
        .eq("session_kind", "counter_staff")
        .order("session_date", { ascending: true })
        .order("start_time", { ascending: true }),
      supabase
        .from("sessions")
        .select("id,title,session_date,start_time,end_time,venue,lead_name,notes,joint_teacher_ids,session_kind,camp_id")
        .in("session_kind", ["non_teaching", "morning_walk", "parents_only", "students_and_parents"])
        .order("session_date", { ascending: true })
        .order("start_time", { ascending: true }),
    ]);

    const scopedDuties = (dt || []).filter((d: any) =>
      recordMatchesCamp(d, activeCampId, boysCampId)
    );
    const allTeams = (tm || []).filter((t: any) =>
      recordMatchesCamp(t, activeCampId, boysCampId)
    );
    const scopedPeriods = (per || []).filter((p: any) =>
      recordMatchesCamp(p, activeCampId, boysCampId)
    );
    const scopedHalls = (hl || []).filter((h: any) =>
      recordMatchesCamp(h, activeCampId, boysCampId)
    );
    const scopedDesks = (dk || []).filter((d: any) =>
      recordMatchesCamp(d, activeCampId, boysCampId)
    );
    const scopedPeriodIds = new Set(scopedPeriods.map((p: any) => p.id));
    const scopedAtt = (att || []).filter((a: any) => {
      if (a.period_id && scopedPeriodIds.has(a.period_id)) return true;
      if (a.students) return studentMatchesWing(a.students, activeWing, activeCampId);
      return activeWing === "boys";
    });
    const scopedCs = (cs || []).filter((s: any) =>
      recordMatchesCamp(s, activeCampId, boysCampId)
    );
    const scopedMs = (ms || []).filter((s: any) =>
      recordMatchesCamp(s, activeCampId, boysCampId)
    );

    const myMentoredTeams = allTeams.filter((t: any) => t.mentor_id === effectiveUserId);
    const mentoredTeamIds = new Set(myMentoredTeams.map((t: any) => t.id));

    const assignedPeriods = scopedPeriods.filter(
      (p: any) =>
        p.teacher_id === effectiveUserId ||
        (Array.isArray(p.teacher_ids) && p.teacher_ids.includes(effectiveUserId)) ||
        (p.allow_team_mentor && p.team_id && mentoredTeamIds.has(p.team_id)) ||
        (p.allow_team_mentor && !p.team_id && myMentoredTeams.length > 0)
    );

    const targetRole = effectiveUser?.role;
    const myCounterSessions = scopedCs.filter((s: any) => {
      const assignedIds = Array.isArray(s.joint_teacher_ids) ? s.joint_teacher_ids : [];
      if (assignedIds.includes(effectiveUserId)) return true;
      return targetRole === "registration" || targetCanUseCounter;
    });

    const myNonTeaching = scopedMs.filter((s: any) => {
      const assignedIds = Array.isArray(s.joint_teacher_ids) ? s.joint_teacher_ids : [];
      return assignedIds.includes(effectiveUserId);
    });
    const myMonitorSessions = myNonTeaching.filter((s: any) => s.session_kind === "non_teaching");
    const myWalkSessions = myNonTeaching.filter((s: any) => s.session_kind === "morning_walk");
    const myEventSessions = myNonTeaching.filter(
      (s: any) => s.session_kind === "parents_only" || s.session_kind === "students_and_parents"
    );

    setDuties(scopedDuties);
    setTeams(allTeams);
    setAllPeriods(scopedPeriods);
    setPeriods(assignedPeriods);
    setCounterSessions(myCounterSessions);
    setMonitorSessions(myMonitorSessions);
    setMorningWalkSessions(myWalkSessions);
    setEventSpeakerSessions(myEventSessions);
    setHalls(scopedHalls);
    setDesks(scopedDesks);
    setMyMarks(scopedAtt);
    try {
      const {
        data: { session: s },
      } = await supabase.auth.getSession();
      if (s?.access_token) {
        const [tcRes, cdRes] = await Promise.all([
          fetch(`/api/teaching-classrooms?wing=${activeWing}`, {
            headers: { Authorization: `Bearer ${s.access_token}` },
          }),
          fetch(`/api/counter-desks?wing=${activeWing}`, {
            headers: { Authorization: `Bearer ${s.access_token}` },
          }),
        ]);
        if (tcRes.ok) {
          const tcJson = await tcRes.json();
          if (tcJson?.config) setTeachingConfig(tcJson.config);
        }
        if (cdRes.ok) {
          const cdJson = await cdRes.json();
          setCounterDesks(Array.isArray(cdJson.desks) ? cdJson.desks : []);
        }
      }
    } catch {
      // Ignore
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveUserId, targetCanUseCounter, activeWing, activeCampId]);

  const [enteringFullView, setEnteringFullView] = useState(false);

  const enterFullViewingMode = async () => {
    if (!selectedUserId) return;
    setEnteringFullView(true);
    const target = await startViewingAsUser(selectedUserId);
    setEnteringFullView(false);
    if (!target) return;
    setSelectedUserId("");
    const perms = resolvePermissions(target.role, roleTemplates, target.permissions);
    if (!perms.my_schedule?.view) {
      const fallbackRoutes: [keyof typeof perms, string][] = [
        ["dashboard", "/dashboard"],
        ["students", "/students"],
        ["counter", "/counter"],
        ["divisions", "/divisions"],
        ["attendance", "/attendance"],
        ["exams", "/exams"],
        ["schedule", "/schedule"],
        ["campuses", "/campuses"],
        ["reports", "/reports"],
      ];
      const next = fallbackRoutes.find(([mod]) => perms[mod]?.view)?.[1] || "/dashboard";
      router.push(next);
    }
  };

  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const periodMap = useMemo(
    () => new Map(allPeriods.map((p) => [p.id, p])),
    [allPeriods]
  );
  const myTeams = useMemo(
    () => teams.filter((t) => t.mentor_id === effectiveUserId),
    [teams, effectiveUserId]
  );

  // Group taken attendance by Date + Time + Period / Session
  const attendanceGroups = useMemo<AttendanceSessionGroup[]>(() => {
    const map = new Map<
      string,
      {
        period: any | null;
        date: string;
        sessionLabel: string;
        records: any[];
      }
    >();

    myMarks.forEach((m) => {
      const p = m.period_id ? periodMap.get(m.period_id) || null : null;
      const dateStr = p?.period_date || m.attendance_date;
      const key = p
        ? `period:${p.id}`
        : `custom:${dateStr}:${m.session_label || "General"}`;
      if (!map.has(key)) {
        map.set(key, {
          period: p,
          date: dateStr,
          sessionLabel: m.session_label || "General attendance",
          records: [],
        });
      }
      map.get(key)!.records.push(m);
    });

    return Array.from(map.entries())
      .map(([key, g]) => {
        const counts = g.records.reduce(
          (acc, r) => {
            acc.total += 1;
            if (r.status in acc) acc[r.status as keyof typeof acc] += 1;
            return acc;
          },
          { present: 0, absent: 0, late: 0, excused: 0, total: 0 }
        );

        const latestIso = g.records.reduce((max, r) => {
          const ts = r.updated_at || r.created_at || "";
          return ts > max ? ts : max;
        }, "");

        const p = g.period;
        const tm = p?.team_id ? teamMap.get(p.team_id) : null;
        const sessionTitle = p
          ? p.subject && p.subject !== p.period_name
            ? `${p.period_name} · ${p.subject}`
            : p.period_name
          : g.sessionLabel;
        const teamLabel = p?.is_joint
          ? "Joint · All Teams"
          : tm
          ? `${tm.code} · ${tm.name}`
          : "";

        const timeDisplay = p
          ? `${formatTimeRange12h(p.start_time, p.end_time)} IST`
          : fmtTimeIst(latestIso);

        const isWithinTime = p
          ? isWithinPeriodWindow(p, nowIst) && canEditAttendance
          : g.date === nowIst.dateStr && canEditAttendance;

        return {
          key,
          period: p,
          date: g.date,
          timeDisplay,
          lastMarkedAt: latestIso,
          sessionTitle,
          teamLabel,
          isWithinTime,
          counts,
          records: g.records,
        };
      })
      .sort((a, b) => (b.lastMarkedAt || b.date).localeCompare(a.lastMarkedAt || a.date));
  }, [myMarks, periodMap, teamMap, nowIst, canEditAttendance]);

  const exportGroupRows = (grp: AttendanceSessionGroup) =>
    grp.records.map((r) => ({
      registration_no: r.students?.registration_no || "—",
      full_name: r.students?.full_name || "—",
      date: formatDateDmy(grp.date),
      session: grp.sessionTitle,
      status: r.status,
      marked_at: fmtTimeIst(r.updated_at || r.created_at),
    }));

  const exportGroupCols: ExportColumn[] = [
    { key: "registration_no", label: "Registration ID" },
    { key: "full_name", label: "Student Name" },
    { key: "date", label: "Date" },
    { key: "session", label: "Period / Session" },
    { key: "status", label: "Status" },
    { key: "marked_at", label: "Marked Time (IST)" },
  ];

  if (!canViewMySchedule) {
    return (
      <div className="card p-10 text-center">
        <Lock size={28} className="mx-auto text-slate-400" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Restricted Access</h2>
        <p className="mt-1 text-sm text-slate-500">
          Your account does not have permission to view My Duties &amp; Classes. Ask an administrator in Users &amp; Roles to enable it.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Personal Assignment Portal
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            My Duties, Classes &amp; Periods
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            View your assigned duties, mentored teams, teaching periods, exam halls, viva desks, and attendance logs.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canViewAllSchedule && (
            <Link href="/schedule" className="btn-secondary">
              <CalendarDays size={15} /> All Camp Schedule <ArrowUpRight size={14} />
            </Link>
          )}
          <button type="button" onClick={load} disabled={loading} className="btn">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {/* Admin: Preview Any Staff / Teacher's View */}
      {isAdmin && (
        <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-forest">
              <UserCog size={18} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900">
                Inspect Another User&apos;s Duties &amp; Classes View
              </div>
              <div className="text-[11px] text-slate-500">
                {isViewingOtherUser
                  ? `Previewing duties of ${effectiveUser?.full_name || "User"} (${String(
                      effectiveUser?.role || ""
                    ).replaceAll("_", " ")}) — click "Stay in Full Viewing Mode" to view ALL tabs & options as this user until exit`
                  : "Select any user to inspect their duties or enter Full Viewing Mode across all tabs"}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="input sm:w-72 text-xs font-semibold"
              aria-label="Select user to view in My Duties & Classes"
            >
              <option value="">
                My Own View ({profile?.full_name || "Admin"})
              </option>
              {staffList
                .filter((u) => u.id !== profile?.id)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} — {String(u.role || "").replaceAll("_", " ")}
                  </option>
                ))}
            </select>
            {isViewingOtherUser && (
              <>
                <button
                  type="button"
                  disabled={enteringFullView}
                  onClick={enterFullViewingMode}
                  className="btn py-2 px-3 text-xs whitespace-nowrap"
                >
                  <Eye size={14} />{" "}
                  {enteringFullView ? "Switching..." : "Stay in Full Viewing Mode"}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedUserId("")}
                  className="btn-secondary py-2 px-3 text-xs whitespace-nowrap"
                >
                  Back to My View
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Assigned Duties
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{duties.length}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Classes / Periods
          </div>
          <div className="mt-1 text-2xl font-extrabold text-forest">{periods.length}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Mentored Teams
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{myTeams.length}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {isViewingOtherUser ? "Sessions Marked" : "Sessions Marked by Me"}
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">
            {attendanceGroups.length}
          </div>
        </div>
      </div>

      {/* Notices & Duty Documents targeted to this Staff / Teacher */}
      {effectiveUserId && (
        <StaffNoticesPanel
          compact
          forUserId={isViewingOtherUser ? effectiveUserId : undefined}
          forUserRole={isViewingOtherUser ? effectiveUser?.role : undefined}
        />
      )}

      {/* Counter Staff Pre-Teaming Schedule */}
      {counterSessions.length > 0 && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8eeea] px-6 py-4">
            <div className="flex items-center gap-2.5">
              <BriefcaseBusiness size={18} className="text-teal-700" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Counter Staff Sessions — Before Teaming ({counterSessions.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Held under Counter Staff for all arriving students prior to team allocation
                </p>
              </div>
            </div>
            {canUseCounter && (
              <Link href="/counter" className="btn py-2 text-xs">
                Open Arrival &amp; Fee Counter <ArrowUpRight size={14} />
              </Link>
            )}
          </div>
          <div className="divide-y divide-[#eef2ef]">
            {counterSessions.map((cs) => (
              <div
                key={cs.id}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900">{cs.title}</span>
                    <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                      2 Counters · Open Queue (Before Teaming)
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 font-mono">
                    {formatDateDmy(cs.session_date)} · {formatTimeRange12h(cs.start_time, cs.end_time)} IST
                    {cs.venue ? ` · Venue: ${cs.venue}` : ""}
                    {cs.lead_name && cs.lead_name !== "Counter Staff" ? ` · ${cs.lead_name}` : ""}
                  </div>
                  {counterDesks.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
                      {counterDesks.slice(0, 2).map((dk) => {
                        const isMine = dk.account_user_id === effectiveUserId;
                        const staffs = [dk.staff_1_name, dk.staff_2_name].filter(Boolean).join(" & ");
                        return (
                          <span
                            key={dk.counter_code}
                            className={`rounded-lg border px-2 py-0.5 font-semibold ${
                              isMine
                                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                : "border-[#dce4df] bg-[#f8faf9] text-slate-600"
                            }`}
                          >
                            {dk.counter_code} ({dk.counter_name}): {staffs || "2 Staffs (1 Account)"}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
                {canUseCounter && (
                  <Link href="/counter" className="btn-secondary py-1.5 px-3 text-xs">
                    Go to Counter →
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Morning Walk & Nasweeha Duties (Usthad Schedule) */}
      {morningWalkSessions.length > 0 && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8eeea] px-6 py-4">
            <div className="flex items-center gap-2.5">
              <Footprints size={18} className="text-orange-700" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Morning Walk &amp; Nasweeha Duties ({morningWalkSessions.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Assigned walk route from TGI Main Campus and post-walk Nasweeha schedule
                </p>
              </div>
            </div>
          </div>
          <div className="divide-y divide-[#eef2ef]">
            {morningWalkSessions.map((mw) => (
              <div
                key={mw.id}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900">{mw.title}</span>
                    <span className="rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-[11px] font-semibold text-orange-800">
                      Esteemed Usthad · Walk &amp; Nasweeha
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-600 font-mono">
                    {formatDateDmy(mw.session_date)} · {formatTimeRange12h(mw.start_time, mw.end_time)} IST
                    {mw.venue ? ` · Route: ${mw.venue}` : ""}
                  </div>
                  {mw.notes && (
                    <div className="mt-1 text-xs font-medium text-orange-800">{mw.notes}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Parents / Joint Event Speaker & Lead Duties */}
      {eventSpeakerSessions.length > 0 && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8eeea] px-6 py-4">
            <div className="flex items-center gap-2.5">
              <Award size={18} className="text-indigo-700" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Students &amp; Parents Event Duties ({eventSpeakerSessions.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Special sessions &amp; ceremonies you are assigned to lead (no attendance required)
                </p>
              </div>
            </div>
          </div>
          <div className="divide-y divide-[#eef2ef]">
            {eventSpeakerSessions.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900 uppercase">{ev.title}</span>
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800 uppercase">
                      {ev.session_kind === "parents_only"
                        ? "Parents Only"
                        : "Students & Parents · No Attendance"}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 font-mono">
                    {formatDateDmy(ev.session_date)} · {formatTimeRange12h(ev.start_time, ev.end_time)} IST
                    {ev.venue ? ` · Venue: ${ev.venue}` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Monitoring Duties for Meal / Prayer / Break */}
      {monitorSessions.length > 0 && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8eeea] px-6 py-4">
            <div className="flex items-center gap-2.5">
              <Clock size={18} className="text-sky-700" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Meal, Prayer &amp; Break Monitoring Duties ({monitorSessions.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Non-teaching camp blocks where you are assigned as monitoring teacher
                </p>
              </div>
            </div>
          </div>
          <div className="divide-y divide-[#eef2ef]">
            {monitorSessions.map((ms) => (
              <div
                key={ms.id}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900">{ms.title}</span>
                    <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
                      Monitoring Teacher
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 font-mono">
                    {formatDateDmy(ms.session_date)} · {formatTimeRange12h(ms.start_time, ms.end_time)} IST
                    {String(ms.end_time || "").slice(0, 5) < String(ms.start_time || "").slice(0, 5)
                      ? ` (Next morning ${formatDateDmy(addDaysIso(ms.session_date, 1))})`
                      : ""}
                    {ms.venue ? ` · Area: ${ms.venue}` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* My Assigned Periods & Classes */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8eeea] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Clock size={18} className="text-forest" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isViewingOtherUser
                  ? `${effectiveUser?.full_name}'s Assigned Periods & Classes`
                  : "My Assigned Periods & Classes"}{" "}
                ({periods.length})
              </h2>
              <p className="text-xs text-slate-500">
                {isViewingOtherUser
                  ? "Sessions assigned to this user as Teacher or Team Mentor"
                  : "Sessions assigned to you as Teacher or Team Mentor"}
              </p>
            </div>
          </div>
          {periods.length > 0 && (
            <Link href="/attendance" className="btn py-2 text-xs">
              <ClipboardCheck size={14} /> Open Attendance Desk
            </Link>
          )}
        </div>

        <div className="divide-y divide-[#eef2ef]">
          {periods.map((p) => {
            const tm = p.team_id ? teamMap.get(p.team_id) : null;
            const cls = getPeriodCustomRosterIds(p.id, teachingConfig).classroom;
            const isAssignedTeacher =
              p.teacher_id === effectiveUserId ||
              (Array.isArray(p.teacher_ids) && p.teacher_ids.includes(effectiveUserId));
            const roleLabel = isAssignedTeacher ? "Assigned Teacher" : "Team Mentor";
            return (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900 uppercase">
                      {p.subject && p.subject !== p.period_name
                        ? `${p.period_name} · ${p.subject}`
                        : p.period_name}
                    </span>
                    <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-[11px] font-bold uppercase text-forest">
                      {p.is_joint
                        ? "Joint Session · All Teams"
                        : cls
                        ? `${cls.code} · ${cls.name} (Mixed)`
                        : tm
                        ? `${tm.code} · ${tm.name}`
                        : "All Mentored Teams"}
                    </span>
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                      {roleLabel}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 font-mono">
                    {formatDateDmy(p.period_date)} · {formatTimeRange12h(p.start_time, p.end_time)} IST
                    {p.venue ? ` · Venue: ${p.venue}` : ""}
                  </div>
                </div>
                {p.attendance_required !== false ? (
                  <Link
                    href={`/attendance?periodId=${p.id}`}
                    className="btn-secondary py-1.5 px-3 text-xs"
                  >
                    Take Attendance →
                  </Link>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500">
                    Class Only (No Attendance)
                  </span>
                )}
              </div>
            );
          })}
          {!periods.length && (
            <div className="py-8 text-center text-sm text-slate-400">
              {isViewingOtherUser
                ? "No periods or classes are assigned to this user yet."
                : "No periods or classes are assigned to you yet."}
            </div>
          )}
        </div>
      </div>

      {/* Duties & Mentored Teams */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card overflow-hidden min-w-0">
          <div className="flex items-center gap-2.5 border-b border-[#e8eeea] px-4 py-4 sm:px-6">
            <BriefcaseBusiness size={18} className="text-gold" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isViewingOtherUser
                  ? `${effectiveUser?.full_name}'s Staff Duties`
                  : "My Staff Duties"}{" "}
                ({duties.length})
              </h2>
              <p className="text-xs text-slate-500">Assigned camp departments &amp; shifts</p>
            </div>
          </div>
          <div className="divide-y divide-[#eef2ef]">
            {duties.map((d) => (
              <div key={d.id} className="px-6 py-3.5 space-y-1">
                <div className="font-bold text-sm text-slate-900">
                  {d.department} — {d.duty}
                </div>
                <div className="text-xs text-slate-500">
                  {[d.venue && `Venue: ${d.venue}`, d.shift && `Shift: ${d.shift}`]
                    .filter(Boolean)
                    .join(" · ") || "General Camp Duty"}
                </div>
              </div>
            ))}
            {!duties.length && (
              <div className="py-8 text-center text-sm text-slate-400">
                No department duties assigned yet.
              </div>
            )}
          </div>
        </div>

        <div className="card overflow-hidden min-w-0">
            <div className="flex items-center justify-between gap-2 border-b border-[#e8eeea] px-4 py-4 sm:px-6">
              <div className="flex items-center gap-2.5">
                <UsersRound size={18} className="text-forest" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {isViewingOtherUser
                      ? `${effectiveUser?.full_name}'s Teams, Halls & Desks`
                      : "My Mentored Teams, Halls & Desks"}
                  </h2>
                  <p className="text-xs text-slate-500">Teams, Exam Halls &amp; Viva Desks</p>
                </div>
              </div>
              {myTeams.length > 0 && can("medical", "view") && (
                <Link
                  href="/sick-bay"
                  className="btn-secondary py-1.5 px-3 text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
                >
                  Sick Bay / Health Monitor →
                </Link>
              )}
            </div>
          <div className="divide-y divide-[#eef2ef]">
            {myTeams.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between px-6 py-3.5 text-sm"
              >
                <div>
                  <span className="rounded bg-mint-soft px-2 py-0.5 font-mono text-xs font-bold text-forest mr-2">
                    {t.code}
                  </span>
                  <span className="font-semibold text-slate-900">{t.name}</span>
                </div>
                <div className="flex items-center gap-3">
                  {can("medical", "view") && (
                    <Link
                      href="/sick-bay"
                      className="text-xs font-semibold text-rose-700 hover:underline"
                    >
                      Mark Sick / Health →
                    </Link>
                  )}
                  <Link href="/attendance" className="text-xs font-semibold text-forest hover:underline">
                    Attendance →
                  </Link>
                </div>
              </div>
            ))}
            {halls.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between gap-3 px-6 py-3.5 text-sm"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Building2 size={15} className="text-amber-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      Invigilator: {h.hall_code} — {h.hall_name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {h.exam_date ? formatDateDmy(h.exam_date) : "Date TBD"}
                      {h.start_time
                        ? ` · ${formatTimeRange12h(h.start_time, h.end_time)}`
                        : ""}
                    </div>
                  </div>
                </div>
                <Link href="/exams" className="text-xs font-semibold text-forest hover:underline shrink-0">
                  Hall Attendance →
                </Link>
              </div>
            ))}
            {desks.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between px-6 py-3.5 text-sm"
              >
                <div className="flex items-center gap-2">
                  <Award size={15} className="text-forest" />
                  <span className="font-semibold text-slate-900">
                    Viva Desk: {d.desk_code} — {d.desk_name}
                  </span>
                </div>
                <Link href="/exams" className="text-xs font-semibold text-forest hover:underline">
                  Viva Sheet →
                </Link>
              </div>
            ))}
            {!myTeams.length && !halls.length && !desks.length && (
              <div className="py-8 text-center text-sm text-slate-400">
                No teams, exam halls, or viva desks assigned yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Teaching Modules & Materials */}
      {effectiveUser?.role !== "invigilator" &&
        effectiveUser?.role !== "viva_desk" && (
          <TeachingModulesPortal
            compact
            forUserId={isViewingOtherUser ? effectiveUserId : undefined}
            forUserRole={isViewingOtherUser ? effectiveUser?.role : undefined}
          />
        )}

      {/* Recent Attendance Taken by Me — Grouped by Date, Time & Period/Session */}
      <div className="card overflow-hidden">
        <div className="border-b border-[#e8eeea] px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">
            {isViewingOtherUser
              ? `Recent Attendance Taken by ${effectiveUser?.full_name}`
              : "Recent Attendance Taken by Me"}{" "}
            ({attendanceGroups.length} sessions · {myMarks.length} marks)
          </h2>
          <p className="text-xs text-slate-500">
            Edit/Take attendance while the session time window is active, or inspect the submitted list after the time window ends
          </p>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#eef2ef]">
          {attendanceGroups.map((g) => (
            <div key={g.key} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900">{g.sessionTitle}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                      {formatDateDmy(g.date)} · {g.timeDisplay}
                    </span>
                    {g.teamLabel && (
                      <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[11px] font-semibold text-forest">
                        {g.teamLabel}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="text-[11px] text-slate-600">
                  <strong className="text-emerald-700">{g.counts.present} P</strong> ·{" "}
                  <strong className="text-red-700">{g.counts.absent} A</strong> ·{" "}
                  <strong className="text-amber-700">{g.counts.late} L</strong> ({g.counts.total} total)
                </div>

                <div className="flex items-center gap-2">
                  {g.isWithinTime ? (
                    <Link
                      href={g.period ? `/attendance?periodId=${g.period.id}` : "/attendance"}
                      className="btn py-1.5 px-3 text-xs"
                    >
                      Take / Edit Attendance →
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setViewingGroup(g)}
                      className="btn-secondary py-1.5 px-3 text-xs"
                    >
                      <Eye size={13} /> View Taken List
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
          {!attendanceGroups.length && (
            <div className="py-8 text-center text-sm text-slate-400">
              {isViewingOtherUser
                ? "This user has not recorded any attendance yet."
                : "You have not recorded any attendance yet."}
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>Date</th>
                <th>Time</th>
                <th>Period / Session</th>
                <th>Marked Summary</th>
                <th className="sticky right-0 z-10 bg-[#f6f9f7] text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {attendanceGroups.map((g) => (
                <tr key={g.key}>
                  <td className="font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                    {formatDateDmy(g.date)}
                  </td>
                  <td className="font-mono text-xs text-slate-700 whitespace-nowrap">
                    <div>{g.timeDisplay}</div>
                    {g.lastMarkedAt && (
                      <div className="text-[10px] text-slate-400">
                        Last mark: {fmtTimeIst(g.lastMarkedAt)}
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="font-semibold text-slate-900">{g.sessionTitle}</div>
                    {g.teamLabel && (
                      <span className="mt-0.5 inline-block rounded-full bg-mint-soft px-2 py-0.5 text-[11px] font-semibold text-forest">
                        {g.teamLabel}
                      </span>
                    )}
                  </td>
                  <td className="text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                        Present: {g.counts.present}
                      </span>
                      {g.counts.absent > 0 && (
                        <span className="rounded-md bg-red-50 px-2 py-0.5 font-semibold text-red-700">
                          Absent: {g.counts.absent}
                        </span>
                      )}
                      {g.counts.late > 0 && (
                        <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                          Late: {g.counts.late}
                        </span>
                      )}
                      {g.counts.excused > 0 && (
                        <span className="rounded-md bg-sky-50 px-2 py-0.5 font-semibold text-sky-700">
                          Excused: {g.counts.excused}
                        </span>
                      )}
                      <span className="text-slate-400">({g.counts.total})</span>
                    </div>
                  </td>
                  <td className="sticky right-0 z-10 bg-white whitespace-nowrap">
                    <div className="flex items-center justify-end gap-2">
                      {g.isWithinTime ? (
                        <>
                          <Link
                            href={
                              g.period
                                ? `/attendance?periodId=${g.period.id}`
                                : "/attendance"
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-forest px-3 py-1.5 text-xs font-semibold text-white hover:bg-forest/90 transition"
                          >
                            <ClipboardCheck size={13} /> Take / Edit Attendance
                          </Link>
                          <button
                            type="button"
                            onClick={() => setViewingGroup(g)}
                            className="btn-secondary py-1.5 px-2.5 text-xs"
                            title="View taken attendance list"
                          >
                            <Eye size={13} />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setViewingGroup(g)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-mint-soft hover:text-forest transition"
                        >
                          <Lock size={12} className="text-amber-700" /> Time Ended · View Taken List
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!attendanceGroups.length && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-slate-400">
                    {isViewingOtherUser
                      ? "This user has not recorded any attendance yet."
                      : "You have not recorded any attendance yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Taken Attendance List Modal */}
      {viewingGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {viewingGroup.sessionTitle}
                </h2>
                <p className="text-xs text-slate-500 font-mono">
                  {formatDateDmy(viewingGroup.date)} · {viewingGroup.timeDisplay}
                  {viewingGroup.teamLabel ? ` · ${viewingGroup.teamLabel}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportRowsToCsv(
                      exportGroupRows(viewingGroup),
                      exportGroupCols,
                      `attendance-${viewingGroup.date}.csv`
                    )
                  }
                  className="btn-secondary py-1.5 px-3 text-xs"
                >
                  <Download size={13} /> CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportRowsToPdf(exportGroupRows(viewingGroup), exportGroupCols, {
                      title: viewingGroup.sessionTitle,
                      subtitle: `Date: ${viewingGroup.date} · ${viewingGroup.timeDisplay}`,
                      filename: `attendance-${viewingGroup.date}.pdf`,
                    })
                  }
                  className="btn-secondary py-1.5 px-3 text-xs"
                >
                  <FileText size={13} /> PDF
                </button>
                <button
                  type="button"
                  onClick={() => setViewingGroup(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#eef2ef] px-6 py-2">
              {viewingGroup.records.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-3 py-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-sm text-slate-900">
                      {r.students?.full_name || "Student"}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {r.students?.registration_no || "—"} · Marked at{" "}
                      {fmtTimeIst(r.updated_at || r.created_at)} IST
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${
                      r.status === "present"
                        ? "bg-emerald-50 text-emerald-700"
                        : r.status === "absent"
                        ? "bg-red-50 text-red-700"
                        : r.status === "late"
                        ? "bg-amber-50 text-amber-800"
                        : "bg-sky-50 text-sky-700"
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 bg-[#f9fbfa] px-6 py-3.5 text-xs">
              <span className="text-slate-500">
                Total: <strong>{viewingGroup.counts.total}</strong> · Present:{" "}
                <strong>{viewingGroup.counts.present}</strong> · Absent:{" "}
                <strong>{viewingGroup.counts.absent}</strong>
              </span>
              <button
                type="button"
                onClick={() => setViewingGroup(null)}
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
