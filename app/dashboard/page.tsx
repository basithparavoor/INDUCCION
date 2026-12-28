"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  ClipboardCheck,
  UserRoundCheck,
  CalendarDays,
  ArrowUpRight,
  Clock3,
  ShieldAlert,
  Plus,
  QrCode,
  CheckCircle2,
  MapPin,
  UserCheck,
  FileSpreadsheet,
  Lock,
  Trophy,
  Award,
  Building2,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { TeachingModulesPortal } from "@/components/TeachingModulesPortal";
import { StaffNoticesPanel } from "@/components/StaffNoticesPanel";
import {
  buildAnalyticsFromStudents,
  studentBelongsToUserScope,
} from "@/lib/permissions";
import {
  recordMatchesCamp,
  studentMatchesWing,
  userBelongsToWing,
} from "@/lib/campWing";
import { PublishedResultsPanel } from "@/components/PublishedResultsPanel";
import {
  DivisionsOverviewPanels,
  type OverviewDivisionItem,
} from "@/components/DivisionsOverviewPanels";
import {
  formatDateDmy,
  formatIstDateTime12h,
  formatTimeRange12h,
} from "@/lib/dateTime";
import {
  createEmptyTeachingClassroomsConfig,
  getPeriodCustomRosterIds,
  type TeachingClassroomsConfig,
} from "@/lib/teachingClassrooms";

const statusStyle: Record<string, string> = {
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  verified: "bg-teal-50 text-teal-700 border-teal-200",
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  waitlisted: "bg-slate-100 text-slate-700 border-slate-200",
  cancelled: "bg-red-50 text-red-700 border-red-200",
};

export default function Dashboard() {
  const {
    profile,
    session,
    can,
    isStudentWindowOpen,
    campWindow,
    activeWing,
    activeCampId,
    boysCampId,
    roleTemplates,
  } = useAuth();
  const isDivHead = profile?.role === "divisional_head";
  const isSubUser = profile?.role === "sub_user";
  const isTeacher = profile?.role === "teacher";
  const isInvigilator = profile?.role === "invigilator";
  const isExecAnalytics =
    profile?.role === "hr_assistant" ||
    profile?.role === "joint_director" ||
    profile?.role === "hod_tma";

  const [stats, setStats] = useState({
    students: 0,
    teams: 0,
    staff: 0,
    present: 0,
    sessions: 0,
    approvedStudents: 0,
  });
  const [recent, setRecent] = useState<any[]>([]);
  const [statusChart, setStatusChart] = useState<{ name: string; count: number }[]>([]);
  const [analytics, setAnalytics] = useState<any[]>([]);
  const [subUsers, setSubUsers] = useState<any[]>([]);
  const [divZonesList, setDivZonesList] = useState<any[]>([]);
  const [overviewDivisions, setOverviewDivisions] = useState<OverviewDivisionItem[]>([]);
  const [allRegProfiles, setAllRegProfiles] = useState<any[]>([]);
  const [teacherData, setTeacherData] = useState<{
    periods: any[];
    specialSessions: any[];
    teams: any[];
    assignedStudents: any[];
    sickStudents: any[];
    markedCount: number;
    teachingConfig: TeachingClassroomsConfig;
  }>({
    periods: [],
    specialSessions: [],
    teams: [],
    assignedStudents: [],
    sickStudents: [],
    markedCount: 0,
    teachingConfig: createEmptyTeachingClassroomsConfig(),
  });
  const [invigilatorData, setInvigilatorData] = useState<{
    halls: any[];
    students: any[];
  }>({
    halls: [],
    students: [],
  });
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile) return;

    (async () => {
      setLoading(true);

      if (isDivHead) {
        const token =
          session?.access_token ||
          (await supabase.auth.getSession()).data.session?.access_token ||
          null;
        const [{ data: subs }, { data: allStudents }, { data: dzRows }, ovJson] =
          await Promise.all([
            supabase
              .from("profiles")
              .select("id,full_name,staff_code,zone,division,parent_user_id,active")
              .eq("role", "sub_user")
              .order("full_name"),
            supabase
              .from("students")
              .select(
                "id,full_name,registration_no,class_grade,division,zone,status,registered_by,created_at"
              )
              .order("created_at", { ascending: false }),
            supabase
              .from("division_zones")
              .select("id,division,zone_name")
              .order("zone_name", { ascending: true }),
            token
              ? fetch("/api/divisions-overview", {
                  headers: { Authorization: `Bearer ${token}` },
                })
                  .then((r) => (r.ok ? r.json() : null))
                  .catch(() => null)
              : Promise.resolve(null),
          ]);

        const myDiv = (profile?.division || "").trim().toLowerCase();
        const scopedSubs = (subs || []).filter(
          (su: any) =>
            su.parent_user_id === profile?.id ||
            (myDiv && (su.division || "").trim().toLowerCase() === myDiv)
        );
        const scopedDz = (dzRows || []).filter(
          (dz: any) => myDiv && (dz.division || "").trim().toLowerCase() === myDiv
        );
        const subIds = new Set<string>(scopedSubs.map((su: any) => su.id));
        const scopedStudents = (allStudents || []).filter((st: any) =>
          studentBelongsToUserScope(st, profile, subIds)
        );
        const scopedAgg = buildAnalyticsFromStudents(scopedStudents);

        const rawOvDivs: OverviewDivisionItem[] = Array.isArray(ovJson?.divisions)
          ? ovJson.divisions
          : [];
        const syncedDivs = rawOvDivs.map((d) =>
          myDiv && d.division.trim().toLowerCase() === myDiv
            ? { ...d, total: Math.max(d.total, scopedStudents.length) }
            : d
        );

        setAnalytics(scopedAgg);
        setSubUsers(scopedSubs);
        setDivZonesList(scopedDz);
        setOverviewDivisions(syncedDivs);
        setRecent(scopedStudents.slice(0, 6));
        setStats((prev) => ({
          ...prev,
          students: scopedStudents.length,
        }));
        setLoading(false);
        return;
      }

      if (isSubUser) {
        const token =
          session?.access_token ||
          (await supabase.auth.getSession()).data.session?.access_token ||
          null;
        const [{ data: allZone }, ovJson] = await Promise.all([
          supabase
            .from("students")
            .select(
              "id,full_name,registration_no,class_grade,gender,institution,division,zone,registered_by,created_at"
            )
            .order("created_at", { ascending: false }),
          token
            ? fetch("/api/divisions-overview", {
                headers: { Authorization: `Bearer ${token}` },
              })
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null)
            : Promise.resolve(null),
        ]);

        const scopedZone = (allZone || []).filter((st: any) =>
          studentBelongsToUserScope(st, profile)
        );
        setOverviewDivisions(
          Array.isArray(ovJson?.divisions) ? ovJson.divisions : []
        );
        setRecent(scopedZone.slice(0, 8));
        setAnalytics(scopedZone);
        setLoading(false);
        return;
      }

      if (isExecAnalytics) {
        const [{ data: agg }, { data: regProfs }, { data: rec }, { data: allSt }] =
          await Promise.all([
            supabase.rpc("get_registration_analytics"),
            supabase
              .from("profiles")
              .select("id,full_name,staff_code,role,division,zone,parent_user_id,active")
              .in("role", ["divisional_head", "sub_user"])
              .order("full_name"),
            supabase
              .from("students")
              .select("id,full_name,registration_no,class_grade,division,zone,created_at")
              .order("created_at", { ascending: false })
              .limit(6),
            supabase.from("students").select("class_grade,gender"),
          ]);

        setAnalytics(agg || []);
        setAllRegProfiles(regProfs || []);
        setRecent(rec || []);
        setSubUsers(allSt || []);
        setLoading(false);
        return;
      }

      if (isTeacher && profile?.id) {
        const token =
          session?.access_token ||
          (await supabase.auth.getSession()).data.session?.access_token ||
          null;
        const [
          { data: per },
          { data: tm },
          { data: spSess },
          { data: stu },
          { data: myAttRows },
          tcJson,
        ] = await Promise.all([
          supabase
            .from("camp_periods")
            .select("*")
            .order("period_date", { ascending: true })
            .order("start_time", { ascending: true }),
          supabase.from("teams").select("id,code,name,mentor_id,camp_id").order("code"),
          supabase
            .from("sessions")
            .select("id,title,session_date,start_time,end_time,venue,lead_name,notes,joint_teacher_ids,session_kind,camp_id")
            .in("session_kind", ["non_teaching", "morning_walk"])
            .order("session_date", { ascending: true })
            .order("start_time", { ascending: true }),
          supabase
            .from("students")
            .select("id,full_name,registration_no,class_grade,gender,team_id,arrived,is_sick,sick_reason,archived,camp_id")
            .eq("archived", false)
            .order("full_name"),
          supabase
            .from("attendance_records")
            .select("id,period_id,students(gender,camp_id)")
            .eq("marked_by", profile.id),
          token
            ? fetch(`/api/teaching-classrooms?wing=${activeWing}`, {
                headers: { Authorization: `Bearer ${token}` },
              })
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null)
            : Promise.resolve(null),
        ]);

        const teachingCfg = tcJson?.config || createEmptyTeachingClassroomsConfig();

        const scopedPer = (per || []).filter((p: any) =>
          recordMatchesCamp(p, activeCampId, boysCampId)
        );
        const allTeams = (tm || []).filter((t: any) =>
          recordMatchesCamp(t, activeCampId, boysCampId)
        );
        const scopedSpSess = (spSess || []).filter((s: any) =>
          recordMatchesCamp(s, activeCampId, boysCampId)
        );
        const scopedStu = (stu || []).filter((st: any) =>
          studentMatchesWing(st, activeWing, activeCampId)
        );
        const scopedPeriodIds = new Set(scopedPer.map((p: any) => p.id));
        const markedCnt = (myAttRows || []).filter((a: any) => {
          if (a.period_id && scopedPeriodIds.has(a.period_id)) return true;
          if (a.students) return studentMatchesWing(a.students, activeWing, activeCampId);
          return activeWing === "boys";
        }).length;

        const myMentoredIds = new Set(
          allTeams.filter((t: any) => t.mentor_id === profile.id).map((t: any) => t.id)
        );
        const myPeriods = scopedPer.filter(
          (p: any) =>
            p.teacher_id === profile.id ||
            (Array.isArray(p.teacher_ids) && p.teacher_ids.includes(profile.id)) ||
            (p.allow_team_mentor && p.team_id && myMentoredIds.has(p.team_id)) ||
            (p.allow_team_mentor && !p.team_id && myMentoredIds.size > 0)
        );
        const mySpecialSessions = scopedSpSess.filter(
          (s: any) => Array.isArray(s.joint_teacher_ids) && s.joint_teacher_ids.includes(profile.id)
        );

        const assignedTeamIds = new Set<string>(myMentoredIds);
        const assignedClassroomStudentIds = new Set<string>();
        let hasJointClass = false;
        myPeriods.forEach((p: any) => {
          const customRoster = getPeriodCustomRosterIds(p.id, teachingCfg);
          if (customRoster.studentIds !== null) {
            customRoster.studentIds.forEach((sid) => assignedClassroomStudentIds.add(sid));
          } else if (p.team_id) {
            assignedTeamIds.add(p.team_id);
          } else if (
            p.is_joint &&
            (p.teacher_id === profile.id ||
              (Array.isArray(p.teacher_ids) && p.teacher_ids.includes(profile.id)))
          ) {
            hasJointClass = true;
          }
        });

        const assignedTeams = allTeams.filter((t: any) => assignedTeamIds.has(t.id));
        const assignedStudents = scopedStu.filter((st: any) => {
          if (assignedClassroomStudentIds.has(st.id)) return true;
          if (st.team_id && assignedTeamIds.has(st.team_id)) return true;
          if (hasJointClass && st.arrived) return true;
          return false;
        });
        const sickStudents = assignedStudents.filter((st: any) => Boolean(st.is_sick));

        setTeacherData({
          periods: myPeriods,
          specialSessions: mySpecialSessions,
          teams: assignedTeams,
          assignedStudents,
          sickStudents,
          markedCount: markedCnt,
          teachingConfig: teachingCfg,
        });
        setLoading(false);
        return;
      }

      if (isInvigilator && profile?.id) {
        const { data: myHalls } = await supabase
          .from("exam_halls")
          .select("*")
          .eq("invigilator_id", profile.id)
          .order("hall_code");

        const hallList = (myHalls || []).filter((h: any) =>
          recordMatchesCamp(h, activeCampId, boysCampId)
        );
        let hallStudents: any[] = [];
        if (hallList.length > 0) {
          const { data: hs } = await supabase
            .from("students")
            .select("id,full_name,registration_no,exam_hall_id,hall_seat_no,written_exam_attendance,is_sick,sick_reason,division,gender,camp_id")
            .eq("archived", false)
            .in(
              "exam_hall_id",
              hallList.map((h: any) => h.id)
            )
            .order("hall_seat_no");
          hallStudents = (hs || []).filter((s: any) =>
            studentMatchesWing(s, activeWing, activeCampId)
          );
        }

        setInvigilatorData({
          halls: hallList,
          students: hallStudents,
        });
        setLoading(false);
        return;
      }

      // Central Admin / Other Staff Dashboard (scoped to active camp wing)
      const [allStudents, t, f, a, sess] = await Promise.all([
        supabase
          .from("students")
          .select("id,full_name,registration_no,status,division,gender,camp_id,archived,created_at")
          .eq("archived", false)
          .order("created_at", { ascending: false }),
        supabase.from("teams").select("id,camp_id"),
        supabase.from("profiles").select("id,role,permissions,active"),
        supabase
          .from("attendance_records")
          .select("id,status,students(gender,camp_id)")
          .eq("status", "present"),
        supabase.from("sessions").select("id,camp_id"),
      ]);

      const scopedStudents = (allStudents.data || []).filter((st: any) =>
        studentMatchesWing(st, activeWing, activeCampId)
      );
      const scopedTeams = (t.data || []).filter((tm: any) =>
        recordMatchesCamp(tm, activeCampId, boysCampId)
      );
      const scopedStaff = (f.data || []).filter((u: any) =>
        userBelongsToWing(u, activeWing, roleTemplates)
      );
      const scopedPresent = (a.data || []).filter((rec: any) =>
        rec.students
          ? studentMatchesWing(rec.students, activeWing, activeCampId)
          : activeWing === "boys"
      );
      const scopedSessions = (sess.data || []).filter((sn: any) =>
        recordMatchesCamp(sn, activeCampId, boysCampId)
      );

      const approvedCount = scopedStudents.filter((st: any) =>
        ["verified", "approved"].includes((st.status || "").toLowerCase())
      ).length;

      setStats({
        students: scopedStudents.length,
        teams: scopedTeams.length,
        staff: scopedStaff.length,
        present: scopedPresent.length,
        sessions: scopedSessions.length,
        approvedStudents: approvedCount,
      });

      setRecent(scopedStudents.slice(0, 6));

      const counts: Record<string, number> = {
        Pending: 0,
        Verified: 0,
        Approved: 0,
        Waitlisted: 0,
      };
      scopedStudents.forEach((st: any) => {
        const key = (st.status || "pending").toLowerCase();
        if (key === "verified") counts.Verified += 1;
        else if (key === "approved") counts.Approved += 1;
        else if (key === "waitlisted") counts.Waitlisted += 1;
        else if (key === "pending") counts.Pending += 1;
      });
      setStatusChart(Object.entries(counts).map(([name, count]) => ({ name, count })));

      if (allStudents.error) setErr(allStudents.error.message);
      setLoading(false);
    })();
  }, [
    profile?.id,
    profile?.role,
    profile?.division,
    profile?.zone,
    session?.access_token,
    isDivHead,
    isSubUser,
    isTeacher,
    isInvigilator,
    isExecAnalytics,
    activeWing,
    activeCampId,
    boysCampId,
    roleTemplates,
  ]);

  // Divisional Head Derived Data
  const divMetrics = useMemo(() => {
    const total = analytics.reduce((s, r) => s + Number(r.total || 0), 0);
    const direct = analytics
      .filter((r) => r.registered_by === profile?.id)
      .reduce((s, r) => s + Number(r.total || 0), 0);

    const zoneMap = new Map<string, { zone: string; total: number; subUsers: string[] }>();
    const ensureZone = (z: string) => {
      const k = (z || "Division Direct").trim();
      if (!zoneMap.has(k)) zoneMap.set(k, { zone: k, total: 0, subUsers: [] });
      return zoneMap.get(k)!;
    };

    divZonesList.forEach((dz) => {
      if (dz.zone_name) ensureZone(dz.zone_name);
    });
    subUsers.forEach((su) => {
      if (su.zone) ensureZone(su.zone).subUsers.push(su.full_name);
    });
    analytics.forEach((r) => {
      const z = r.zone && r.zone !== "Unassigned" ? r.zone : "Division Direct";
      ensureZone(z).total += Number(r.total || 0);
    });

    const bySubMap = new Map<string, number>();
    analytics.forEach((r) => {
      if (r.registered_by) {
        bySubMap.set(
          r.registered_by,
          (bySubMap.get(r.registered_by) || 0) + Number(r.total || 0)
        );
      }
    });

    const zones = Array.from(zoneMap.values()).sort((a, b) => b.total - a.total);
    const configuredZonesCount = zones.filter((z) => z.zone !== "Division Direct").length;
    const subRows = subUsers.map((su) => ({
      ...su,
      count: bySubMap.get(su.id) || 0,
    }));

    return { total, direct, zones, configuredZonesCount, subRows };
  }, [analytics, subUsers, divZonesList, profile?.id]);

  // HR Assistant & Joint Director Derived Analytics
  const execMetrics = useMemo(() => {
    const totalRegistrations = analytics.reduce(
      (s, r) => s + Number(r.total || 0),
      0
    );

    const divMap = new Map<
      string,
      { division: string; total: number; heads: string[]; subUsers: number }
    >();
    const ensureDiv = (div: string) => {
      const k = (div || "Unassigned").trim();
      if (!divMap.has(k)) {
        divMap.set(k, { division: k, total: 0, heads: [], subUsers: 0 });
      }
      return divMap.get(k)!;
    };

    const zoneMap = new Map<
      string,
      { division: string; zone: string; total: number; subUsers: string[] }
    >();
    const ensureZone = (div: string, zone: string) => {
      const d = (div || "Unassigned").trim();
      const z = (zone || "Unassigned").trim();
      const k = `${d}|||${z}`;
      if (!zoneMap.has(k)) {
        zoneMap.set(k, { division: d, zone: z, total: 0, subUsers: [] });
      }
      return zoneMap.get(k)!;
    };

    const byUserMap = new Map<string, number>();

    allRegProfiles.forEach((p) => {
      if (p.division) {
        const d = ensureDiv(p.division);
        if (p.role === "divisional_head") d.heads.push(p.full_name);
        else if (p.role === "sub_user") d.subUsers += 1;
      }
      if (p.role === "sub_user" && (p.division || p.zone)) {
        ensureZone(p.division || "Unassigned", p.zone || "Unassigned").subUsers.push(
          p.full_name
        );
      }
    });

    analytics.forEach((r) => {
      const cnt = Number(r.total || 0);
      ensureDiv(r.division).total += cnt;
      ensureZone(r.division, r.zone).total += cnt;
      if (r.registered_by) {
        byUserMap.set(r.registered_by, (byUserMap.get(r.registered_by) || 0) + cnt);
      }
    });

    const divisions = Array.from(divMap.values()).sort(
      (a, b) => b.total - a.total || a.division.localeCompare(b.division)
    );
    const zones = Array.from(zoneMap.values()).sort(
      (a, b) => b.total - a.total || a.zone.localeCompare(b.zone)
    );

    const bestDivision = divisions.find((d) => d.total > 0) || divisions[0] || null;
    const bestZone =
      zones.find((z) => z.total > 0 && z.zone !== "Unassigned") ||
      zones.find((z) => z.total > 0) ||
      zones[0] ||
      null;

    const headCount = allRegProfiles.filter((p) => p.role === "divisional_head").length;
    const subCount = allRegProfiles.filter((p) => p.role === "sub_user").length;

    const topRegistrars = allRegProfiles
      .map((p) => ({
        ...p,
        count: byUserMap.get(p.id) || 0,
      }))
      .sort((a, b) => b.count - a.count || a.full_name.localeCompare(b.full_name))
      .slice(0, 6);

    return {
      totalRegistrations,
      divisions,
      zones,
      bestDivision,
      bestZone,
      headCount,
      subCount,
      topRegistrars,
    };
  }, [analytics, allRegProfiles]);

  // =========================================================================
  // 1. DIVISIONAL HEAD DEDICATED DASHBOARD
  // =========================================================================
  if (isDivHead) {
    return (
      <div className="space-y-7">
        <div className="relative overflow-hidden rounded-2xl border border-[#194d43]/20 bg-gradient-to-r from-[#0e3029] via-forest to-[#185247] p-6 sm:p-8 text-white shadow-elevated">
          <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-gold/20 blur-3xl" />
          <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-light">
                <MapPin size={13} />
                {profile?.division || "Divisional Portal"} ·{" "}
                {profile?.staff_code || "Divisional Head"}
              </div>
              <h1 className="mt-3 font-serif text-3xl sm:text-4xl tracking-tight text-white">
                {profile?.division || "My Division"} Overview
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-white/75">
                Register students in your division, monitor zone-wise progress, and track
                sub-user counts under your division.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/students"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-forest shadow-sm transition hover:bg-mint-soft"
              >
                {isStudentWindowOpen ? <Plus size={16} /> : <Lock size={15} />}
                {isStudentWindowOpen ? "Register student" : "Window closed"}
              </Link>
              <Link
                href="/divisions"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <MapPin size={16} />
                Monitor Zones
              </Link>
              <Link
                href="/reports"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <FileSpreadsheet size={16} />
                Export Reports
              </Link>
            </div>
          </div>
        </div>

        {campWindow?.registration_window_enabled && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
              isStudentWindowOpen
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            {isStudentWindowOpen
              ? `Student registration window is OPEN${
                  campWindow.registration_end_at
                    ? ` until ${formatIstDateTime12h(campWindow.registration_end_at)}`
                    : ""
                }.`
              : campWindow.registration_window_note ||
                "Student registration window is currently CLOSED."}
          </div>
        )}

        {/* Division KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: "Division Students",
              val: divMetrics.total,
              note: profile?.division || "Assigned division",
              icon: Users,
              accent: "bg-emerald-50 text-forest border-emerald-100",
            },
            {
              label: "My Direct Entries",
              val: divMetrics.direct,
              note: "Registered by your account",
              icon: UserRoundCheck,
              accent: "bg-amber-50 text-amber-800 border-amber-100",
            },
            {
              label: "Total Zones",
              val: divMetrics.configuredZonesCount,
              note: `Zones under ${profile?.division || "your division"}`,
              icon: MapPin,
              accent: "bg-sky-50 text-sky-800 border-sky-100",
            },
            {
              label: "Zone Sub-Users",
              val: divMetrics.subRows.length,
              note: "Sub-users in your division",
              icon: UserCheck,
              accent: "bg-mint-soft text-forest border-emerald-100",
            },
          ].map(({ label, val, note, icon: Icon, accent }) => (
            <div key={label} className="card card-hover p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {label}
                  </div>
                  <div className="mt-3 text-3xl font-extrabold text-slate-900">
                    {loading ? "—" : val}
                  </div>
                </div>
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl border ${accent}`}
                >
                  <Icon size={20} />
                </div>
              </div>
              <div className="mt-3 text-xs text-slate-400">{note}</div>
            </div>
          ))}
        </div>

        {/* Zone Monitor + Sub-Users List */}
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="card p-6 xl:col-span-2">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Zones in {profile?.division || "My Division"}
                </h2>
                <p className="text-xs text-slate-500">
                  Student registrations across zones under you
                </p>
              </div>
              <Link
                href="/divisions"
                className="text-xs font-semibold text-forest hover:underline"
              >
                Full zone monitor →
              </Link>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={divMetrics.zones} barSize={36}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#edf2ef" vertical={false} />
                  <XAxis dataKey="zone" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="total" fill="#123D35" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-[#eaf0ec] px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">Zone Sub-Users</h2>
              <p className="text-xs text-slate-500">
                Sub-users reporting in your division
              </p>
            </div>
            <div className="divide-y divide-[#eef2ef] max-h-64 overflow-y-auto">
              {divMetrics.subRows.length ? (
                divMetrics.subRows.map((su) => (
                  <div
                    key={su.id}
                    className="flex items-center justify-between px-5 py-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {su.full_name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {su.zone || "Unassigned zone"}
                      </div>
                    </div>
                    <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-bold text-forest">
                      {su.count}
                    </span>
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-xs text-slate-400">
                  No zone sub-users assigned under your division yet.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Status of Other Divisions (Chart + Division Breakdown) */}
        <DivisionsOverviewPanels
          divisions={overviewDivisions}
          myDivision={profile?.division}
          loading={loading}
          hrefForDivision={(div, isOwn) =>
            isOwn ? "/divisions" : `/divisions?division=${encodeURIComponent(div)}`
          }
        />

        {/* Recent Students in Division */}
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#eaf0ec] px-6 py-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Recent Registrations in {profile?.division || "My Division"}
              </h2>
              <p className="text-xs text-slate-500">
                Latest student records from your division and zones
              </p>
            </div>
            <Link
              href="/students"
              className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-forest hover:bg-mint-soft"
            >
              Manage students <ArrowUpRight size={14} />
            </Link>
          </div>
          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-[#eef2ef]">
            {recent.length ? (
              recent.map((x) => (
                <div key={x.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-slate-900">
                      {x.full_name}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                        {x.registration_no || "—"}
                      </span>
                      <span>{x.zone || "Division Direct"}</span>
                    </div>
                  </div>
                  <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-forest">
                    {x.class_grade || "—"}
                  </span>
                </div>
              ))
            ) : (
              <div className="py-8 text-center text-sm text-slate-400">
                {isStudentWindowOpen
                  ? "No registrations in your division yet."
                  : "Student records are hidden outside the registration time window."}
              </div>
            )}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>Registration ID</th>
                  <th>Student Name</th>
                  <th>To Class</th>
                  <th>Zone</th>
                </tr>
              </thead>
              <tbody>
                {recent.length ? (
                  recent.map((x) => (
                    <tr key={x.id}>
                      <td>
                        <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-700">
                          {x.registration_no || "—"}
                        </span>
                      </td>
                      <td className="font-semibold text-slate-900">{x.full_name}</td>
                      <td>{x.class_grade || "—"}</td>
                      <td>{x.zone || "Division Direct"}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-sm text-slate-400">
                      {isStudentWindowOpen
                        ? "No registrations in your division yet."
                        : "Student records are hidden outside the registration time window."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Published Camp Results for Division & Zone Sub-Users */}
        <PublishedResultsPanel
          title={`Published Camp Results · ${profile?.division || "My Division"}`}
          subtitle="Final exam eligibility & scores for students in your division and sub-user zones once published by Admin"
        />
      </div>
    );
  }

  // =========================================================================
  // 2. ZONE SUB-USER DEDICATED DASHBOARD
  // =========================================================================
  if (isSubUser) {
    const totalZone = analytics.length;
    const myDirect = analytics.filter((s) => s.registered_by === profile?.id).length;
    const g7 = analytics.filter((s) => s.class_grade === "7TH").length;
    const g8 = analytics.filter((s) => s.class_grade === "8TH").length;
    const gOther = analytics.filter(
      (s) => s.class_grade && s.class_grade !== "7TH" && s.class_grade !== "8TH"
    ).length;

    return (
      <div className="space-y-7">
        <div className="relative overflow-hidden rounded-2xl border border-[#194d43]/20 bg-gradient-to-r from-[#0e3029] via-forest to-[#185247] p-6 sm:p-8 text-white shadow-elevated">
          <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-light">
                <MapPin size={13} />
                {[profile?.division, profile?.zone].filter(Boolean).join(" · ") ||
                  "Zone Registration Desk"}
              </div>
              <h1 className="mt-3 font-serif text-3xl sm:text-4xl tracking-tight text-white">
                {profile?.zone || "Zone"} Registration Portal
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-white/75">
                Register, edit, and export students for your assigned zone.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/students"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-forest shadow-sm transition hover:bg-mint-soft"
              >
                {isStudentWindowOpen ? <Plus size={16} /> : <Lock size={15} />}
                {isStudentWindowOpen ? "Register student" : "Window closed"}
              </Link>
              <Link
                href="/divisions"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <MapPin size={16} />
                Other Zones &amp; Divisions
              </Link>
              <Link
                href="/reports"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <FileSpreadsheet size={16} />
                Export Report
              </Link>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="card p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Zone Students
            </div>
            <div className="mt-3 text-3xl font-extrabold text-slate-900">
              {loading ? "—" : totalZone}
            </div>
            <div className="mt-2 text-xs text-slate-400">
              Total in {profile?.zone || "your zone"}
            </div>
          </div>
          <div className="card p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Registered By Me
            </div>
            <div className="mt-3 text-3xl font-extrabold text-forest">
              {loading ? "—" : myDirect}
            </div>
            <div className="mt-2 text-xs text-slate-400">Your direct entries</div>
          </div>
          <div className="card p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Class Breakdown
            </div>
            <div className="mt-3 text-2xl font-extrabold text-slate-900">
              {loading
                ? "—"
                : gOther > 0
                ? `7TH: ${g7} · 8TH: ${g8} · Other: ${gOther}`
                : `7TH: ${g7} · 8TH: ${g8}`}
            </div>
            <div className="mt-2 text-xs text-slate-400">By target grade</div>
          </div>
        </div>

        {/* Status of Other Divisions (Chart + Division Breakdown) */}
        <DivisionsOverviewPanels
          divisions={overviewDivisions}
          myDivision={profile?.division}
          loading={loading}
          hrefForDivision={(div, isOwn) =>
            isOwn
              ? "/divisions?zones=all"
              : `/divisions?division=${encodeURIComponent(div)}`
          }
        />

        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#eaf0ec] px-6 py-4">
            <h2 className="text-base font-bold text-slate-900">
              Recent Zone Registrations
            </h2>
            <Link
              href="/students"
              className="text-xs font-semibold text-forest hover:underline"
            >
              Open Student Management →
            </Link>
          </div>
          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-[#eef2ef]">
            {recent.length ? (
              recent.map((x) => (
                <div key={x.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900">
                      {x.full_name}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                      {x.registration_no || "—"}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {[x.gender, x.class_grade, x.institution].filter(Boolean).join(" · ")}
                  </div>
                </div>
              ))
            ) : (
              <div className="py-8 text-center text-sm text-slate-400">
                {isStudentWindowOpen
                  ? "No students registered in your zone yet."
                  : "Student records are hidden outside the registration time window."}
              </div>
            )}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>Registration ID</th>
                  <th>Student Name</th>
                  <th>Gender</th>
                  <th>To Class</th>
                  <th>Institution</th>
                </tr>
              </thead>
              <tbody>
                {recent.length ? (
                  recent.map((x) => (
                    <tr key={x.id}>
                      <td>
                        <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-700">
                          {x.registration_no || "—"}
                        </span>
                      </td>
                      <td className="font-semibold text-slate-900">{x.full_name}</td>
                      <td>{x.gender || "—"}</td>
                      <td>{x.class_grade || "—"}</td>
                      <td>{x.institution || "—"}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-slate-400">
                      {isStudentWindowOpen
                        ? "No students registered in your zone yet."
                        : "Student records are hidden outside the registration time window."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Published Camp Results for Added Students in This Zone */}
        <PublishedResultsPanel
          title={`Published Camp Results · ${profile?.zone || "My Zone"}`}
          subtitle="View final eligibility & scores for students you and your zone registered once published by Admin"
        />
      </div>
    );
  }

  // =========================================================================
  // 3. HR ASSISTANT & JOINT DIRECTOR ANALYTICS DASHBOARD
  // =========================================================================
  if (isExecAnalytics) {
    const g7 = subUsers.filter((s) => s.class_grade === "7TH").length;
    const g8 = subUsers.filter((s) => s.class_grade === "8TH").length;
    const gOther = subUsers.filter(
      (s) => s.class_grade && s.class_grade !== "7TH" && s.class_grade !== "8TH"
    ).length;
    const male = subUsers.filter((s) => s.gender === "MALE").length;
    const female = subUsers.filter((s) => s.gender === "FEMALE").length;

    return (
      <div className="space-y-7">
        {/* Hero */}
        <div className="relative overflow-hidden rounded-2xl border border-[#194d43]/20 bg-gradient-to-r from-[#0e3029] via-forest to-[#185247] p-6 sm:p-8 text-white shadow-elevated">
          <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-gold/20 blur-3xl" />
          <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-light">
                <Building2 size={13} />
                {profile?.role === "joint_director"
                  ? "Joint Director Command"
                  : "HR Assistant Analytics"}{" "}
                · INDUCCION 5.0
              </div>
              <h1 className="mt-3 font-serif text-3xl sm:text-4xl tracking-tight text-white">
                Division & Zone Registration Overview
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-white/75">
                Live student intake counts across all divisions, zones, divisional heads,
                and zone sub-users.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/divisions"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-forest shadow-sm transition hover:bg-mint-soft"
              >
                <MapPin size={16} />
                Divisions & Zones
              </Link>
              <Link
                href="/students"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <Users size={16} />
                View Students
              </Link>
              <Link
                href="/reports"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <FileSpreadsheet size={16} />
                Export Reports
              </Link>
            </div>
          </div>
        </div>

        {/* 4 Registration-Focused KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: "Total Registrations",
              value: execMetrics.totalRegistrations,
              note:
                gOther > 0
                  ? `7TH: ${g7} · 8TH: ${g8} · Other: ${gOther}`
                  : `7TH: ${g7} · 8TH: ${g8}`,
              icon: Users,
              accent: "bg-emerald-50 text-forest border-emerald-100",
            },
            {
              label: "Total Divisions",
              value: execMetrics.divisions.length,
              note: `${execMetrics.headCount} Divisional Heads`,
              icon: Building2,
              accent: "bg-amber-50 text-amber-800 border-amber-100",
            },
            {
              label: "Total Zones",
              value: execMetrics.zones.length,
              note: `${execMetrics.subCount} Zone Sub-Users`,
              icon: MapPin,
              accent: "bg-sky-50 text-sky-800 border-sky-100",
            },
            {
              label: "Gender Split",
              value: `${male} / ${female}`,
              note: "Male / Female registered",
              icon: UserCheck,
              accent: "bg-mint-soft text-forest border-emerald-100",
            },
          ].map(({ label, value, note, icon: Icon, accent }) => (
            <div key={label} className="card card-hover p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {label}
                  </div>
                  <div className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">
                    {loading ? "—" : value}
                  </div>
                </div>
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl border ${accent}`}
                >
                  <Icon size={20} />
                </div>
              </div>
              <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500/70" />
                {note}
              </div>
            </div>
          ))}
        </div>

        {/* Best Performing Division & Best Performing Zone */}
        <div className="grid gap-5 md:grid-cols-2">
          <div className="card card-hover p-6 flex items-center justify-between gap-4 border-l-4 border-l-gold">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gold">
                <Trophy size={14} /> Best Performing Division
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900">
                {execMetrics.bestDivision?.division || "No registrations yet"}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {execMetrics.bestDivision?.heads.length
                  ? `Head(s): ${execMetrics.bestDivision.heads.join(", ")}`
                  : "Awaiting student entries"}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-3xl font-extrabold text-forest">
                {execMetrics.bestDivision?.total ?? 0}
              </div>
              <div className="text-[11px] font-semibold text-slate-400">
                students
              </div>
            </div>
          </div>

          <div className="card card-hover p-6 flex items-center justify-between gap-4 border-l-4 border-l-emerald-500">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
                <Award size={14} /> Best Performing Zone
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900">
                {execMetrics.bestZone?.zone || "No zone entries yet"}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {execMetrics.bestZone
                  ? `${execMetrics.bestZone.division}${
                      execMetrics.bestZone.subUsers.length
                        ? ` · Sub-user(s): ${execMetrics.bestZone.subUsers.join(", ")}`
                        : ""
                    }`
                  : "Awaiting zone entries"}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-3xl font-extrabold text-forest">
                {execMetrics.bestZone?.total ?? 0}
              </div>
              <div className="text-[11px] font-semibold text-slate-400">
                students
              </div>
            </div>
          </div>
        </div>

        {/* Chart + Top Zones */}
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="card p-6 xl:col-span-2">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Registrations by Division
                </h2>
                <p className="text-xs text-slate-500">
                  Division comparison ranked by total registrations
                </p>
              </div>
              <Link
                href="/divisions"
                className="text-xs font-semibold text-forest hover:underline"
              >
                Full breakdown →
              </Link>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={execMetrics.divisions.slice(0, 10)}
                  layout="vertical"
                  margin={{ left: 10, right: 16 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#edf2ef"
                    horizontal={false}
                  />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="division"
                    width={125}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip />
                  <Bar dataKey="total" fill="#123D35" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-[#eaf0ec] px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">Top Zones</h2>
              <p className="text-xs text-slate-500">
                Highest registering zones across divisions
              </p>
            </div>
            <div className="divide-y divide-[#eef2ef] max-h-72 overflow-y-auto">
              {execMetrics.zones.length ? (
                execMetrics.zones.slice(0, 8).map((z, idx) => (
                  <div
                    key={`${z.division}-${z.zone}`}
                    className="flex items-center justify-between px-5 py-3"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {idx + 1}. {z.zone}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {z.division}
                        {z.subUsers.length ? ` · ${z.subUsers.join(", ")}` : ""}
                      </div>
                    </div>
                    <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-bold text-forest shrink-0">
                      {z.total}
                    </span>
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-xs text-slate-400">
                  No zone registrations yet.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Top Registrars & Recent Students */}
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="card overflow-hidden">
            <div className="border-b border-[#eaf0ec] px-6 py-4">
              <h2 className="text-base font-bold text-slate-900">
                Top Divisional Heads & Sub-Users
              </h2>
              <p className="text-xs text-slate-500">
                Direct registration counts per user
              </p>
            </div>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {execMetrics.topRegistrars.length ? (
                execMetrics.topRegistrars.map((u) => (
                  <div key={u.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">
                        {u.full_name}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {[u.division, u.zone].filter(Boolean).join(" · ") || "—"}
                      </div>
                    </div>
                    <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-extrabold text-forest shrink-0">
                      {u.count}
                    </span>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-sm text-slate-400">
                  No divisional heads or sub-users yet.
                </div>
              )}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Division / Zone</th>
                    <th>Count</th>
                  </tr>
                </thead>
                <tbody>
                  {execMetrics.topRegistrars.map((u) => (
                    <tr key={u.id}>
                      <td className="font-semibold text-slate-900">{u.full_name}</td>
                      <td className="text-xs text-slate-500">
                        {[u.division, u.zone].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="font-extrabold text-forest">{u.count}</td>
                    </tr>
                  ))}
                  {!execMetrics.topRegistrars.length && (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-sm text-slate-400">
                        No divisional heads or sub-users yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#eaf0ec] px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Recent Registrations
                </h2>
                <p className="text-xs text-slate-500">
                  Latest students registered across divisions
                </p>
              </div>
              <Link
                href="/students"
                className="text-xs font-semibold text-forest hover:underline"
              >
                View all →
              </Link>
            </div>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {recent.length ? (
                recent.map((x) => (
                  <div key={x.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">
                        {x.full_name}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {[x.division, x.zone].filter(Boolean).join(" · ") || "—"}
                      </div>
                    </div>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 shrink-0">
                      {x.registration_no || "—"}
                    </span>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-sm text-slate-400">
                  {isStudentWindowOpen
                    ? "No student registrations yet."
                    : "Student list is closed outside the registration time window."}
                </div>
              )}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Student</th>
                    <th>Division</th>
                    <th>Zone</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.length ? (
                    recent.map((x) => (
                      <tr key={x.id}>
                        <td>
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                            {x.registration_no || "—"}
                          </span>
                        </td>
                        <td className="font-semibold text-slate-900">{x.full_name}</td>
                        <td className="text-xs text-slate-600">{x.division || "—"}</td>
                        <td className="text-xs text-slate-500">{x.zone || "—"}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-sm text-slate-400">
                        {isStudentWindowOpen
                          ? "No student registrations yet."
                          : "Student list is closed outside the registration time window."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4. TEACHER DASHBOARD (ONLY ASSIGNED CLASSES, STUDENTS & SICK ALERTS)
  // =========================================================================
  if (isTeacher) {
    const teamById = new Map(teacherData.teams.map((t: any) => [t.id, t]));
    const attPeriodsCount = teacherData.periods.filter(
      (p) => p.attendance_required !== false
    ).length;

    return (
      <div className="space-y-7">
        <div className="relative overflow-hidden rounded-2xl border border-[#194d43]/20 bg-gradient-to-r from-[#0e3029] via-forest to-[#185247] p-6 sm:p-8 text-white shadow-elevated">
          <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-light">
                <CalendarDays size={13} />
                Teacher Portal · INDUCCION 5.0
              </div>
              <h1 className="mt-3 font-serif text-3xl sm:text-4xl tracking-tight text-white">
                Welcome, {profile?.full_name || "Teacher"}
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-white/75">
                View your assigned classes, walks, assigned students, sick alerts, and take attendance.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/my-schedule"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-forest shadow-sm transition hover:bg-mint-soft"
              >
                <Clock3 size={16} /> My Duties &amp; Classes
              </Link>
              <Link
                href="/attendance"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <ClipboardCheck size={16} /> Take Attendance
              </Link>
            </div>
          </div>
        </div>

        {/* Teacher-only KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: "Assigned Classes / Walks",
              val: teacherData.periods.length + teacherData.specialSessions.length,
              note: `${attPeriodsCount} with attendance marking`,
              icon: Clock3,
              accent: "bg-emerald-50 text-forest border-emerald-100",
            },
            {
              label: "My Assigned Students",
              val: teacherData.assignedStudents.length,
              note:
                teacherData.teams.length > 0
                  ? `${teacherData.teams.length} assigned team${teacherData.teams.length === 1 ? "" : "s"}`
                  : "Students in your assigned periods",
              icon: Users,
              accent: "bg-amber-50 text-amber-800 border-amber-100",
            },
            {
              label: "Sick (Assigned)",
              val: teacherData.sickStudents.length,
              note: "Medical rest in your classes",
              icon: ShieldAlert,
              accent: "bg-rose-50 text-rose-700 border-rose-100",
            },
            {
              label: "Attendance Marked",
              val: teacherData.markedCount,
              note: "Submitted by your account",
              icon: ClipboardCheck,
              accent: "bg-mint-soft text-forest border-emerald-100",
            },
          ].map(({ label, val, note, icon: Icon, accent }) => (
            <div key={label} className="card card-hover p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {label}
                  </div>
                  <div className="mt-3 text-3xl font-extrabold text-slate-900">
                    {loading ? "—" : val}
                  </div>
                </div>
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl border ${accent}`}
                >
                  <Icon size={20} />
                </div>
              </div>
              <div className="mt-3 text-xs text-slate-400">{note}</div>
            </div>
          ))}
        </div>

        <div className="grid gap-6 xl:grid-cols-5">
          {/* Assigned Periods & Morning Walks */}
          <div className="card overflow-hidden min-w-0 xl:col-span-3">
            <div className="flex items-center justify-between gap-2 border-b border-[#eaf0ec] px-4 py-4 sm:px-6">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">
                  My Assigned Periods &amp; Sessions
                </h2>
                <p className="text-xs text-slate-500">
                  Classes, walks, and monitoring sessions assigned to you
                </p>
              </div>
              <Link href="/my-schedule" className="shrink-0 text-xs font-semibold text-forest hover:underline">
                Full view →
              </Link>
            </div>
            <div className="divide-y divide-[#eef2ef]">
              {teacherData.periods.map((p) => {
                const tm = p.team_id ? teamById.get(p.team_id) : null;
                const cls = getPeriodCustomRosterIds(p.id, teacherData.teachingConfig).classroom;
                return (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 uppercase">
                        {p.subject && p.subject !== p.period_name
                          ? `${p.period_name} · ${p.subject}`
                          : p.period_name}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 font-mono">
                        {formatDateDmy(p.period_date)} · {formatTimeRange12h(p.start_time, p.end_time)} IST
                        {cls
                          ? ` · ${cls.code} ${cls.name} (MIXED)`
                          : tm
                          ? ` · ${tm.code} ${tm.name}`
                          : p.is_joint
                          ? " · JOINT SESSION"
                          : ""}
                        {p.venue ? ` · ${p.venue}` : ""}
                      </div>
                    </div>
                    {p.attendance_required !== false ? (
                      <Link href={`/attendance?periodId=${p.id}`} className="btn-secondary py-1.5 px-3 text-xs">
                        Attendance →
                      </Link>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500">
                        No Attendance
                      </span>
                    )}
                  </div>
                );
              })}
              {teacherData.specialSessions.map((sp) => (
                <div key={sp.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">{sp.title}</span>
                      <span className="rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-orange-800">
                        {sp.session_kind === "morning_walk" ? "Walk & Nasweeha" : "Monitoring"}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 font-mono">
                      {formatDateDmy(sp.session_date)} · {formatTimeRange12h(sp.start_time, sp.end_time)} IST
                      {sp.venue ? ` · ${sp.venue}` : ""}
                    </div>
                    {sp.notes && <div className="mt-0.5 text-xs text-orange-800">{sp.notes}</div>}
                  </div>
                </div>
              ))}
              {!loading &&
                teacherData.periods.length === 0 &&
                teacherData.specialSessions.length === 0 && (
                  <div className="py-10 text-center text-sm text-slate-400">
                    No classes, periods, or walks are assigned to you yet.
                  </div>
                )}
            </div>
          </div>

          {/* Assigned Students + Sick Alerts */}
          <div className="card overflow-hidden min-w-0 xl:col-span-2">
            <div className="flex items-center justify-between gap-2 border-b border-[#eaf0ec] px-4 py-4 sm:px-6">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">
                  Assigned Students ({teacherData.assignedStudents.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Only students in your assigned classes/teams
                </p>
              </div>
              <Link href="/attendance" className="shrink-0 text-xs font-semibold text-forest hover:underline">
                Attendance →
              </Link>
            </div>
            {teacherData.sickStudents.length > 0 && (
              <div className="border-b border-rose-200 bg-rose-50 px-5 py-3 text-xs text-rose-900">
                <span className="font-bold">
                  {teacherData.sickStudents.length} assigned student
                  {teacherData.sickStudents.length === 1 ? " is" : "s are"} sick:
                </span>{" "}
                {teacherData.sickStudents
                  .map((s) => `${s.full_name}${s.sick_reason ? ` (${s.sick_reason})` : ""}`)
                  .join(", ")}
              </div>
            )}
            <div className="divide-y divide-[#eef2ef] max-h-80 overflow-y-auto">
              {teacherData.assignedStudents.slice(0, 25).map((st) => {
                const tm = st.team_id ? teamById.get(st.team_id) : null;
                return (
                  <div key={st.id} className="flex items-center justify-between gap-2 px-5 py-3">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-sm text-slate-900">
                        {st.full_name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {st.registration_no || "—"}
                        {tm ? ` · ${tm.code}` : ""}
                      </div>
                    </div>
                    {st.is_sick ? (
                      <span className="shrink-0 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                        Sick{st.sick_reason ? ` · ${st.sick_reason}` : ""}
                      </span>
                    ) : st.arrived ? (
                      <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                        Arrived
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">
                        Assigned
                      </span>
                    )}
                  </div>
                );
              })}
              {!loading && teacherData.assignedStudents.length === 0 && (
                <div className="py-10 px-4 text-center text-sm text-slate-400">
                  No students are assigned to your classes or teams yet.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Notices & Duty Documents for this Teacher */}
        <StaffNoticesPanel compact />

        {/* Teaching Modules & Materials (Preview & Download inside Teacher Portal) */}
        <TeachingModulesPortal compact />
      </div>
    );
  }

  // =========================================================================
  // 4B. EXAM INVIGILATOR DASHBOARD (ONLY ASSIGNED HALLS & THEIR STUDENTS)
  // =========================================================================
  if (isInvigilator) {
    const presentCnt = invigilatorData.students.filter(
      (s) => s.written_exam_attendance === "present"
    ).length;
    const absentCnt = invigilatorData.students.filter(
      (s) => s.written_exam_attendance === "absent"
    ).length;
    const unmarkedCnt = invigilatorData.students.length - presentCnt - absentCnt;
    const hallById = new Map(invigilatorData.halls.map((h: any) => [h.id, h]));

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
              Exam Invigilator Portal · INDUCCION 5.0
            </div>
            <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
              Welcome, {profile?.full_name || "Invigilator"}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Only your assigned exam hall(s) and students seated in those halls are shown below.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/exams" className="btn">
              <QrCode size={15} /> Open Hall Attendance &amp; Bench Map
            </Link>
            <Link href="/my-schedule" className="btn-secondary">
              <CalendarDays size={15} /> My Duties
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {[
            {
              label: "Assigned Halls",
              val: invigilatorData.halls.length,
              note: "Halls under your invigilation",
              accent: "bg-emerald-50 text-forest border-emerald-100",
              icon: Building2,
            },
            {
              label: "Assigned Students",
              val: invigilatorData.students.length,
              note: "Seated in your hall(s)",
              accent: "bg-sky-50 text-sky-800 border-sky-100",
              icon: Users,
            },
            {
              label: "Marked Present",
              val: presentCnt,
              note: `${absentCnt} absent`,
              accent: "bg-emerald-50 text-emerald-800 border-emerald-200",
              icon: CheckCircle2,
            },
            {
              label: "Pending Check-In",
              val: unmarkedCnt,
              note: "Yet to scan/mark",
              accent: "bg-amber-50 text-amber-800 border-amber-100",
              icon: Clock3,
            },
          ].map((k) => {
            const Icon = k.icon;
            return (
              <div key={k.label} className="card p-4 sm:p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {k.label}
                    </div>
                    <div className="mt-1.5 font-serif text-3xl font-bold text-slate-900">
                      {loading ? "—" : k.val}
                    </div>
                  </div>
                  <div className={`rounded-xl border p-2 ${k.accent}`}>
                    <Icon size={17} />
                  </div>
                </div>
                <div className="mt-2 text-xs text-slate-500">{k.note}</div>
              </div>
            );
          })}
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#e8eeea] px-5 py-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Your Assigned Exam Halls</h2>
                <p className="text-xs text-slate-500">Click to mark attendance or view bench layout</p>
              </div>
              <Link href="/exams" className="text-xs font-semibold text-forest hover:underline inline-flex items-center gap-1">
                Hall Desk <ArrowUpRight size={13} />
              </Link>
            </div>
            <div className="divide-y divide-[#eef2ef]">
              {invigilatorData.halls.map((h) => {
                const count = invigilatorData.students.filter((s) => s.exam_hall_id === h.id).length;
                return (
                  <div key={h.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-mint-soft px-2 py-0.5 font-mono text-xs font-bold text-forest">
                          {h.hall_code}
                        </span>
                        <span className="font-semibold text-sm text-slate-900">{h.hall_name}</span>
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        {h.exam_date ? formatDateDmy(h.exam_date) : "Date TBD"}{" "}
                        {h.start_time ? `· ${formatTimeRange12h(h.start_time, h.end_time)}` : ""}{" "}
                        · {count} students
                      </div>
                    </div>
                    <Link href="/exams" className="btn py-1.5 text-xs">
                      Attendance
                    </Link>
                  </div>
                );
              })}
              {!loading && invigilatorData.halls.length === 0 && (
                <div className="py-10 px-4 text-center text-sm text-slate-400">
                  No exam halls are assigned to your invigilator account yet.
                </div>
              )}
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#e8eeea] px-5 py-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Hall Students ({invigilatorData.students.length})
                </h2>
                <p className="text-xs text-slate-500">Only students seated in your hall(s)</p>
              </div>
              <Link href="/exams" className="text-xs font-semibold text-forest hover:underline inline-flex items-center gap-1">
                Scan QR <ArrowUpRight size={13} />
              </Link>
            </div>
            <div className="divide-y divide-[#eef2ef] max-h-96 overflow-y-auto">
              {invigilatorData.students.slice(0, 40).map((st) => {
                const h = st.exam_hall_id ? hallById.get(st.exam_hall_id) : null;
                const att = st.written_exam_attendance || "unmarked";
                return (
                  <div key={st.id} className="flex items-center justify-between gap-2 px-5 py-3">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-sm text-slate-900">{st.full_name}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {h ? `${h.hall_code} · ` : ""}
                        {st.hall_seat_no || "—"} · {st.registration_no || "—"}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        att === "present"
                          ? "bg-emerald-50 text-emerald-700"
                          : att === "absent"
                          ? "bg-red-50 text-red-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {att.toUpperCase()}
                    </span>
                  </div>
                );
              })}
              {!loading && invigilatorData.students.length === 0 && (
                <div className="py-10 px-4 text-center text-sm text-slate-400">
                  No students have been assigned to your hall(s) yet.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 5. CENTRAL ADMIN / CAMP STAFF DASHBOARD
  // =========================================================================
  const cards = [
    {
      label: "Registered students",
      value: stats.students,
      icon: Users,
      note: "All camp registrations",
      accent: "bg-emerald-50 text-forest border-emerald-100",
    },
    {
      label: "Active teams",
      value: stats.teams,
      icon: UserRoundCheck,
      note: "House & mentor groups",
      accent: "bg-amber-50 text-amber-800 border-amber-100",
    },
    {
      label: "Staff accounts",
      value: stats.staff,
      icon: ShieldAlert,
      note: "Authorised portal users",
      accent: "bg-sky-50 text-sky-800 border-sky-100",
    },
    {
      label: "Attendance present",
      value: stats.present,
      icon: ClipboardCheck,
      note: "Recorded check-ins",
      accent: "bg-mint-soft text-forest border-emerald-100",
    },
  ];

  const readyPct = stats.students
    ? Math.round((stats.approvedStudents / stats.students) * 100)
    : 0;

  return (
    <div className="space-y-7">
      <div className="relative overflow-hidden rounded-2xl border border-[#194d43]/20 bg-gradient-to-r from-[#0e3029] via-forest to-[#185247] p-6 sm:p-8 text-white shadow-elevated">
        <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-gold/20 blur-3xl" />
        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-light">
              <CalendarDays size={13} />
              21–24 December 2026 · INDUCCION 5.0
            </div>
            <h1 className="mt-3 font-serif text-3xl sm:text-4xl tracking-tight text-white">
              Camp Operations Command
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-white/75">
              Monitor live student intake, division & zone counts, attendance, and
              programme schedules across Thaiba Garden College.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {can("students", "create") && (
              <Link
                href="/students"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-forest shadow-sm transition hover:bg-mint-soft"
              >
                <Plus size={16} />
                {isStudentWindowOpen ? "Register student" : "Student window closed"}
              </Link>
            )}
            {can("divisions", "view") && (
              <Link
                href="/divisions"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <MapPin size={16} />
                Divisions & Zones
              </Link>
            )}
            {can("attendance", "create") && (
              <Link
                href="/attendance"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <QrCode size={16} />
                Scan attendance
              </Link>
            )}
          </div>
        </div>
      </div>

      {err && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          Database notice: {err}. Follow SETUP.md if tables are not initialized.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, note, accent }) => (
          <div key={label} className="card card-hover p-5">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {label}
                </div>
                <div className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">
                  {loading ? "—" : value}
                </div>
              </div>
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl border ${accent}`}
              >
                <Icon size={20} />
              </div>
            </div>
            <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500/70" />
              {note}
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#eaf0ec] px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Recent registrations
                </h2>
                <p className="text-xs text-slate-500">
                  Latest student profiles added to the camp registry
                </p>
              </div>
              <Link
                href="/students"
                className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-forest hover:bg-mint-soft"
              >
                View all <ArrowUpRight size={14} />
              </Link>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {recent.length ? (
                recent.map((x) => {
                  const badge =
                    statusStyle[(x.status || "pending").toLowerCase()] ||
                    statusStyle.pending;
                  return (
                    <div key={x.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 truncate">
                          {x.full_name}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                            {x.registration_no || "—"}
                          </span>
                          <span>{x.division || "—"}</span>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize shrink-0 ${badge}`}
                      >
                        {x.status}
                      </span>
                    </div>
                  );
                })
              ) : (
                <div className="py-8 text-center text-sm text-slate-400">
                  {loading ? "Loading registrations..." : "No registrations yet."}
                </div>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Registration ID</th>
                    <th>Division</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.length ? (
                    recent.map((x) => {
                      const badge =
                        statusStyle[(x.status || "pending").toLowerCase()] ||
                        statusStyle.pending;
                      const initial = (x.full_name || "?").trim()[0]?.toUpperCase();
                      return (
                        <tr key={x.id}>
                          <td>
                            <div className="flex items-center gap-3">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint-soft text-xs font-bold text-forest">
                                {initial}
                              </div>
                              <span className="font-semibold text-slate-900">
                                {x.full_name}
                              </span>
                            </div>
                          </td>
                          <td>
                            <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-700">
                              {x.registration_no || "—"}
                            </span>
                          </td>
                          <td className="text-slate-500">{x.division || "—"}</td>
                          <td>
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${badge}`}
                            >
                              {x.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-sm text-slate-400">
                        {loading ? "Loading registrations..." : "No registrations yet."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Registration pipeline
                </h2>
                <p className="text-xs text-slate-500">
                  Student count by verification status
                </p>
              </div>
              <span className="rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-forest">
                {stats.students} total
              </span>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusChart} barSize={40}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#edf2ef" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 12, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "#f2f7f4" }}
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #dce6e0",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" fill="#123D35" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card p-6">
            <h2 className="text-base font-bold text-slate-900">Quick actions</h2>
            <p className="mt-1 mb-4 text-xs text-slate-500">
              Jump directly to common operational desks
            </p>
            <div className="space-y-2">
              {[
                { label: "Student registry", href: "/students", mod: "students" as const, desc: "View or register students" },
                { label: "Divisions & Zones", href: "/divisions", mod: "divisions" as const, desc: "Counts by head & sub-user" },
                { label: "Mark attendance", href: "/attendance", mod: "attendance" as const, desc: "QR or manual check-in" },
                { label: "Manage teams", href: "/teams", mod: "teams" as const, desc: "Assign house leaders" },
                { label: "Programme schedule", href: "/schedule", mod: "schedule" as const, desc: "Sessions & venues" },
                { label: "Reports & exports", href: "/reports", mod: "reports" as const, desc: "Download CSV & PDF" },
              ]
                .filter((i) => can(i.mod, "view"))
                .map((item) => (
                  <Link
                    href={item.href}
                    key={item.href}
                    className="group flex items-center justify-between rounded-xl border border-transparent bg-[#f7faf8] px-4 py-3 transition hover:border-[#d5e3dc] hover:bg-mint-soft"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-800 group-hover:text-forest">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-500">{item.desc}</div>
                    </div>
                    <ArrowUpRight
                      size={16}
                      className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-forest"
                    />
                  </Link>
                ))}
            </div>
          </div>

          <div className="card p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <CheckCircle2 size={16} className="text-gold" />
                Registration readiness
              </div>
              <span className="font-mono text-xs font-semibold text-forest">
                {readyPct}%
              </span>
            </div>
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-forest to-emerald-500 transition-all duration-500"
                style={{ width: `${readyPct}%` }}
              />
            </div>
            <p className="mt-2.5 text-xs text-slate-500">
              {stats.approvedStudents} of {stats.students} students verified or approved.
            </p>

            <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <CheckCircle2 size={14} className="text-emerald-600" />
                <span>{stats.teams} house teams configured</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <CheckCircle2 size={14} className="text-emerald-600" />
                <span>{stats.sessions} programme sessions scheduled</span>
              </div>
              <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 text-xs text-amber-900">
                <Clock3 size={14} className="mt-0.5 shrink-0" />
                <span>
                  Verify student approvals, team assignments, and staff duty rosters
                  before camp opening.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
