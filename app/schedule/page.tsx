"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { resolvePermissions } from "@/lib/permissions";
import {
  recordMatchesCamp,
  studentMatchesWing,
  userBelongsToWing,
} from "@/lib/campWing";
import { campOpsWrite } from "@/lib/campWrite";
import { exportRowsToCsv, exportRowsToPdf } from "@/lib/export";
import { formatDateDmy, formatTime12h } from "@/lib/dateTime";
import {
  createEmptyTeachingClassroomsConfig,
  type TeachingClassroomsConfig,
} from "@/lib/teachingClassrooms";
import { TeachingClassroomsModal } from "@/components/TeachingClassroomsModal";
import { TablePagination, usePagination } from "@/components/TablePagination";
import {
  Plus,
  RefreshCw,
  Search,
  X,
  CheckCircle2,
  AlertCircle,
  Eye,
  Pencil,
  Trash2,
  Download,
  FileText,
  ShieldCheck,
  Users,
  Layers,
  Calendar,
  MapPin,
  ArrowUpRight,
  Check,
  Utensils,
  UserCheck,
  Footprints,
  CopyPlus,
  Award,
  Building2,
  ClipboardCheck,
  UsersRound,
  BookOpen,
} from "lucide-react";

const NON_TEACHING_PRESETS = [
  "Fajr Prayer",
  "Breakfast",
  "Tea & Refreshments",
  "Dhuhr Prayer",
  "Lunch",
  "Asr Prayer",
  "Maghrib Prayer",
  "Dinner",
  "Isha Prayer",
  "Sleeping Time",
  "Rest & Dorm Time",
];

const VENUE_QUICK_CHIPS = [
  "Assigned Dormitories",
  "Dining Hall",
  "Masjid",
  "Campus Ground",
];

type StaffUser = {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
  permissions: Record<string, any> | null;
};

type TeamRow = {
  id: string;
  code: string;
  name: string;
};

type SessionKind =
  | "team"
  | "joint"
  | "students_and_parents"
  | "parents_only"
  | "exam_halls"
  | "viva_desks"
  | "mentor_activity"
  | "morning_walk"
  | "counter_staff"
  | "non_teaching";

type SessionRow = {
  id: string;
  title: string;
  session_date: string;
  start_time: string | null;
  end_time: string | null;
  venue: string | null;
  lead_name: string | null;
  notes: string | null;
  is_joint?: boolean;
  session_kind?: SessionKind | null;
  joint_teacher_ids?: string[] | null;
  attendance_required?: boolean;
  created_at?: string;
};

type CounterDeskRow = {
  id?: string;
  counter_code: string;
  counter_name: string;
  account_user_id: string | null;
  staff_1_name: string | null;
  staff_2_name: string | null;
  venue: string | null;
};

type ExamHallSummary = {
  id: string;
  hall_code: string;
  hall_name: string;
  capacity: number | null;
  invigilator_id: string | null;
  invigilator_name: string | null;
};

type VivaDeskSummary = {
  id: string;
  desk_code: string;
  desk_name: string;
  desk_user_id: string | null;
  judge_1_name: string | null;
  judge_2_name: string | null;
  room_location: string | null;
};

function getSessionKind(s: SessionRow): SessionKind {
  if (s.session_kind === "counter_staff") return "counter_staff";
  if (s.session_kind === "non_teaching") return "non_teaching";
  if (s.session_kind === "mentor_activity") return "mentor_activity";
  if (s.session_kind === "morning_walk") return "morning_walk";
  if (s.session_kind === "viva_desks") return "viva_desks";
  if (s.session_kind === "exam_halls") return "exam_halls";
  if (s.session_kind === "parents_only") return "parents_only";
  if (s.session_kind === "students_and_parents") return "students_and_parents";
  if (s.session_kind === "joint" || s.is_joint) return "joint";
  return "team";
}

const DEFAULT_WALK_FROM = "TGI MAIN CAMPUS";
const WALK_PLACE_CHIPS = [
  "TGI GROUND CHOUMINI",
  "Choumini Junction",
  "Riverside Walk",
  "Campus Hilltop",
];

function parseWalkRoute(venue: string | null | undefined): { from: string; to: string } {
  const raw = (venue || "").trim();
  if (!raw) return { from: DEFAULT_WALK_FROM, to: "" };
  const sep = raw.includes("→") ? "→" : raw.includes("->") ? "->" : null;
  if (!sep) return { from: DEFAULT_WALK_FROM, to: raw };
  const idx = raw.indexOf(sep);
  return {
    from: raw.slice(0, idx).trim() || DEFAULT_WALK_FROM,
    to: raw.slice(idx + sep.length).trim(),
  };
}

function formatWalkVenue(from: string, to: string): string {
  const f = from.trim() || DEFAULT_WALK_FROM;
  const t = to.trim();
  return t ? `${f} → ${t}` : f;
}

function parseWalkNotes(raw: string | null | undefined): {
  hasNasweeha: boolean;
  nasweehaTopic: string;
  extraNotes: string;
} {
  const lines = (raw || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let hasNasweeha = false;
  let nasweehaTopic = "";
  const rest: string[] = [];
  for (const line of lines) {
    const low = line.toLowerCase();
    if (low.startsWith("nasweeha after walk:") || low.startsWith("nasweeha:")) {
      hasNasweeha = true;
      nasweehaTopic = line.slice(line.indexOf(":") + 1).trim();
    } else if (
      low === "small nasweeha after the walk" ||
      low === "includes small nasweeha after the walk"
    ) {
      hasNasweeha = true;
    } else {
      rest.push(line);
    }
  }
  return { hasNasweeha, nasweehaTopic, extraNotes: rest.join("\n") };
}

function buildWalkNotes(
  hasNasweeha: boolean,
  nasweehaTopic: string,
  extraNotes: string
): string | null {
  const parts: string[] = [];
  if (hasNasweeha) {
    parts.push(
      nasweehaTopic.trim()
        ? `Nasweeha after walk: ${nasweehaTopic.trim()}`
        : "Small Nasweeha after the walk"
    );
  }
  if (extraNotes.trim()) parts.push(extraNotes.trim());
  return parts.join("\n") || null;
}

type PeriodSummary = {
  id: string;
  session_id: string | null;
  team_id: string | null;
  teacher_id: string | null;
  teacher_ids: string[] | null;
  teacher_name: string | null;
  venue: string | null;
  subject: string | null;
  is_joint: boolean;
  attendance_required?: boolean;
  allow_team_mentor?: boolean;
};

function fmtTime(t: string | null | undefined) {
  return formatTime12h(t) || "—";
}

function isOvernightRange(
  start: string | null | undefined,
  end: string | null | undefined
): boolean {
  if (!start || !end) return false;
  return end.slice(0, 5) < start.slice(0, 5);
}

function addDaysIso(isoDate: string | null | undefined, days: number): string {
  if (!isoDate) return "";
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function Schedule() {
  const {
    profile,
    session,
    roleTemplates,
    can,
    activeWing,
    activeCampId,
    boysCampId,
    campAccess,
    isWingReadOnly,
  } = useAuth();
  const canCreate = can("schedule", "create");
  const canEdit = can("schedule", "edit");
  const canDelete = can("schedule", "delete");
  const canExport = can("schedule", "export");
  const canOpenCounter = can("counter", "view");
  const canOpenExams = can("exams", "view");

  const isAdmin =
    !isWingReadOnly &&
    (profile?.role === "super_admin" ||
      profile?.role === "girls_sub_admin" ||
      profile?.role === "camp_director" ||
      profile?.role === "camp_coordinator" ||
      campAccess.isSubAdmin ||
      campAccess.isCampusPrincipal);

  const canManagePeriods =
    !isWingReadOnly && (isAdmin || profile?.role === "academic");

  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [periods, setPeriods] = useState<PeriodSummary[]>([]);
  const [counterDesks, setCounterDesks] = useState<CounterDeskRow[]>([]);
  const [editCounterDesks, setEditCounterDesks] = useState<CounterDeskRow[]>([]);
  const [examHalls, setExamHalls] = useState<ExamHallSummary[]>([]);
  const [vivaDesks, setVivaDesks] = useState<VivaDeskSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Filters
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<SessionRow | null>(null);
  const [title, setTitle] = useState("");
  const [sessionDate, setSessionDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [sessionKind, setSessionKind] = useState<SessionKind>("team");
  const [attendanceRequired, setAttendanceRequired] = useState(true);
  const [jointMentorAttendance, setJointMentorAttendance] = useState(false);
  const [venue, setVenue] = useState("");
  const [jointTeacherIds, setJointTeacherIds] = useState<string[]>([]);
  const [teacherSearch, setTeacherSearch] = useState("");
  const [showAllCounterCandidates, setShowAllCounterCandidates] = useState(false);
  const [leadNameOverride, setLeadNameOverride] = useState("");
  const [walkFrom, setWalkFrom] = useState(DEFAULT_WALK_FROM);
  const [walkTo, setWalkTo] = useState("");
  const [hasNasweeha, setHasNasweeha] = useState(true);
  const [nasweehaTopic, setNasweehaTopic] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Teaching Classrooms (Mixed Groups for Teaching Sessions ONLY)
  const [teachingConfig, setTeachingConfig] = useState<TeachingClassroomsConfig>(
    createEmptyTeachingClassroomsConfig
  );
  const [teamGroupingMode, setTeamGroupingMode] = useState<"team" | "classroom">("team");
  const [classroomsOpen, setClassroomsOpen] = useState(false);
  const [studentsList, setStudentsList] = useState<any[]>([]);

  // View Drawer & Delete Confirm
  const [viewingSession, setViewingSession] = useState<SessionRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SessionRow | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);

  // Schedule Access Modal
  const [accessOpen, setAccessOpen] = useState(false);
  const [accessSearch, setAccessSearch] = useState("");
  const [savingAccessId, setSavingAccessId] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    const token =
      session?.access_token ||
      (await supabase.auth.getSession()).data.session?.access_token ||
      null;
    const [
      { data: sess, error },
      { data: tms },
      { data: profs },
      { data: pers },
      { data: stRows },
      { data: hallRows },
      { data: deskRows },
      tcJson,
      cdJson,
    ] = await Promise.all([
      supabase
        .from("sessions")
        .select("*")
        .order("session_date", { ascending: true })
        .order("start_time", { ascending: true }),
      supabase.from("teams").select("id,code,name,camp_id").order("code"),
      supabase
        .from("profiles")
        .select("id,full_name,email,role,permissions")
        .eq("active", true)
        .not("role", "in", "(divisional_head,sub_user)")
        .order("full_name"),
      supabase
        .from("camp_periods")
        .select("id,session_id,team_id,teacher_id,teacher_ids,teacher_name,venue,subject,is_joint,allow_team_mentor,camp_id"),
      supabase
        .from("students")
        .select("id,full_name,registration_no,gender,team_id,arrived,archived,camp_id")
        .eq("archived", false)
        .order("full_name"),
      supabase
        .from("exam_halls")
        .select("id,hall_code,hall_name,capacity,invigilator_id,invigilator_name,camp_id")
        .order("hall_code"),
      supabase
        .from("viva_desks")
        .select("id,desk_code,desk_name,desk_user_id,judge_1_name,judge_2_name,room_location,camp_id")
        .order("desk_code"),
      token
        ? fetch(`/api/teaching-classrooms?wing=${activeWing}`, {
            headers: { Authorization: `Bearer ${token}` },
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
      token
        ? fetch(`/api/counter-desks?wing=${activeWing}`, {
            headers: { Authorization: `Bearer ${token}` },
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    if (tcJson?.config) setTeachingConfig(tcJson.config);
    setStudentsList(
      ((stRows as any[]) || []).filter((s) =>
        studentMatchesWing(s, activeWing, activeCampId)
      )
    );

    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setSessions(
        ((sess as any[]) || []).filter((r) =>
          recordMatchesCamp(r, activeCampId, boysCampId)
        ) as SessionRow[]
      );
    }
    setTeams(
      ((tms as any[]) || []).filter((r) =>
        recordMatchesCamp(r, activeCampId, boysCampId)
      ) as TeamRow[]
    );
    setUsers(
      ((profs as any[]) || []).filter((u) =>
        userBelongsToWing(u, activeWing, roleTemplates)
      ) as StaffUser[]
    );
    setPeriods(
      ((pers as any[]) || []).filter((r) =>
        recordMatchesCamp(r, activeCampId, boysCampId)
      ) as PeriodSummary[]
    );
    setExamHalls(
      ((hallRows as any[]) || []).filter((r) =>
        recordMatchesCamp(r, activeCampId, boysCampId)
      ) as ExamHallSummary[]
    );
    setVivaDesks(
      ((deskRows as any[]) || []).filter((r) =>
        recordMatchesCamp(r, activeCampId, boysCampId)
      ) as VivaDeskSummary[]
    );
    const loadedDesks: CounterDeskRow[] = Array.isArray(cdJson?.desks) ? cdJson.desks : [];
    if (loadedDesks.length > 0) {
      setCounterDesks(loadedDesks);
    } else {
      setCounterDesks([
        {
          counter_code: "C01",
          counter_name: "Counter 1",
          account_user_id: null,
          staff_1_name: "",
          staff_2_name: "",
          venue: "MAIN GATE",
        },
        {
          counter_code: "C02",
          counter_name: "Counter 2",
          account_user_id: null,
          staff_1_name: "",
          staff_2_name: "",
          venue: "MAIN GATE",
        },
      ]);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWing, activeCampId]);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const periodsBySession = useMemo(() => {
    const map = new Map<string, PeriodSummary[]>();
    periods.forEach((p) => {
      if (!p.session_id) return;
      const arr = map.get(p.session_id) || [];
      arr.push(p);
      map.set(p.session_id, arr);
    });
    return map;
  }, [periods]);

  const callTeachingApi = async (payload: any) => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const res = await fetch("/api/teaching-classrooms", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
      },
      body: JSON.stringify({ ...payload, wing: activeWing }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "Teaching classrooms update failed.");
    if (json.config) setTeachingConfig(json.config);
    return json.config as TeachingClassroomsConfig;
  };

  const periodWrite = async (
    action: "insert" | "update" | "delete",
    opts: { payload?: any; id?: string; ids?: string[]; campId?: string | null }
  ) => {
    const campId = opts.campId || activeCampId || undefined;
    if (action === "insert") {
      const rows = Array.isArray(opts.payload)
        ? opts.payload.map((r) => ({ ...r, ...(campId ? { camp_id: r.camp_id || campId } : {}) }))
        : { ...opts.payload, ...(campId ? { camp_id: opts.payload?.camp_id || campId } : {}) };
      const { data, error } = await supabase.from("camp_periods").insert(rows).select("*");
      if (!error) return { data, error: null };
      return await campOpsWrite({
        table: "camp_periods",
        action: "insert",
        payload: rows,
        wing: activeWing,
        token: session?.access_token,
      });
    }
    if (action === "update" && opts.id) {
      const row = { ...opts.payload, ...(campId ? { camp_id: opts.payload?.camp_id || campId } : {}) };
      const { data, error } = await supabase.from("camp_periods").update(row).eq("id", opts.id).select("*");
      if (!error) return { data, error: null };
      return await campOpsWrite({
        table: "camp_periods",
        action: "update",
        id: opts.id,
        payload: row,
        wing: activeWing,
        token: session?.access_token,
      });
    }
    if (action === "delete") {
      if (opts.ids && opts.ids.length === 0) return { data: null, error: null };
      const { error } = opts.ids?.length
        ? await supabase.from("camp_periods").delete().in("id", opts.ids)
        : await supabase.from("camp_periods").delete().eq("id", opts.id!);
      if (!error) return { data: null, error: null };
      return await campOpsWrite({
        table: "camp_periods",
        action: "delete",
        id: opts.id,
        ids: opts.ids,
        wing: activeWing,
        token: session?.access_token,
      });
    }
    return { data: null, error: null };
  };

  const syncSessionToPeriods = async (
    saved: SessionRow,
    allTeams: TeamRow[],
    allUsersMap: Map<string, StaffUser>,
    overrideJointAllowMentor?: boolean,
    overrideTeamGrouping?: "team" | "classroom",
    cfgOverride?: TeachingClassroomsConfig
  ) => {
    const sStart = saved.start_time || "09:00";
    const sEnd = saved.end_time || "10:00";
    const kind = getSessionKind(saved);
    const attReq = saved.attendance_required !== false;
    const campIdForSession = (saved as any).camp_id || activeCampId || undefined;

    const { data: existingRows } = await supabase
      .from("camp_periods")
      .select("id,team_id,is_joint,subject,allow_team_mentor")
      .eq("session_id", saved.id);

    const existing = existingRows || [];

    if (
      kind === "counter_staff" ||
      kind === "viva_desks" ||
      kind === "exam_halls" ||
      kind === "parents_only"
    ) {
      if (existing.length > 0) {
        await periodWrite("delete", { ids: existing.map((r) => r.id), campId: campIdForSession });
      }
      return;
    }

    if (kind === "students_and_parents" && !attReq) {
      if (existing.length > 0) {
        await periodWrite("delete", { ids: existing.map((r) => r.id), campId: campIdForSession });
      }
      return;
    }

    if (kind === "non_teaching" || kind === "morning_walk") {
      const tIds = (saved.joint_teacher_ids || []).filter(Boolean);
      const computedNames = tIds
        .map((id) => allUsersMap.get(id)?.full_name)
        .filter(Boolean)
        .join(", ");
      const finalLead = computedNames || saved.lead_name || null;

      if (!attReq) {
        if (existing.length > 0) {
          await periodWrite("delete", { ids: existing.map((r) => r.id), campId: campIdForSession });
        }
        return;
      }
      const nonJointIds = existing
        .filter((r) => r.team_id !== null || !r.is_joint)
        .map((r) => r.id);
      if (nonJointIds.length > 0) {
        await periodWrite("delete", { ids: nonJointIds, campId: campIdForSession });
      }
      const existingJoint = existing.find((r) => r.team_id === null && r.is_joint);
      const actPayload = {
        session_id: saved.id,
        team_id: null,
        is_joint: true,
        period_date: saved.session_date,
        period_name: saved.title,
        subject: saved.title,
        start_time: sStart,
        end_time: sEnd,
        venue: saved.venue || null,
        teacher_id: tIds[0] || null,
        teacher_ids: tIds,
        teacher_name: finalLead,
        allow_team_mentor: true,
        attendance_required: true,
        enforce_time_window: true,
      };
      if (existingJoint?.id) {
        await periodWrite("update", { id: existingJoint.id, payload: actPayload, campId: campIdForSession });
      } else {
        await periodWrite("insert", { payload: actPayload, campId: campIdForSession });
      }
      return;
    }

    if (kind === "mentor_activity") {
      const tIds = (saved.joint_teacher_ids || []).filter(Boolean);
      const computedNames = tIds
        .map((id) => allUsersMap.get(id)?.full_name)
        .filter(Boolean)
        .join(", ");
      const finalLead = computedNames || saved.lead_name || "Team Mentors";

      // Remove any per-team period rows; Team Mentors mark attendance for their own team on 1 shared period
      const nonJointIds = existing
        .filter((r) => r.team_id !== null || !r.is_joint)
        .map((r) => r.id);
      if (nonJointIds.length > 0) {
        await periodWrite("delete", { ids: nonJointIds, campId: campIdForSession });
      }

      const existingJoint = existing.find((r) => r.team_id === null && r.is_joint);
      const mentorActPayload = {
        session_id: saved.id,
        team_id: null,
        is_joint: true,
        period_date: saved.session_date,
        period_name: saved.title,
        subject: saved.title,
        start_time: sStart,
        end_time: sEnd,
        venue: saved.venue || null,
        teacher_id: tIds[0] || null,
        teacher_ids: tIds,
        teacher_name: finalLead,
        allow_team_mentor: true,
        attendance_required: attReq,
        enforce_time_window: true,
      };

      if (existingJoint?.id) {
        await periodWrite("update", { id: existingJoint.id, payload: mentorActPayload, campId: campIdForSession });
      } else {
        await periodWrite("insert", { payload: mentorActPayload, campId: campIdForSession });
      }
      return;
    }

    if (kind === "joint" || kind === "students_and_parents") {
      const tIds = (saved.joint_teacher_ids || []).filter(Boolean);
      const computedNames = tIds
        .map((id) => allUsersMap.get(id)?.full_name)
        .filter(Boolean)
        .join(", ");
      const finalLead = computedNames || saved.lead_name || null;

      // Remove any non-joint team rows for this session
      const nonJointIds = existing
        .filter((r) => r.team_id !== null || !r.is_joint)
        .map((r) => r.id);
      if (nonJointIds.length > 0) {
        await periodWrite("delete", { ids: nonJointIds, campId: campIdForSession });
      }

      const existingJoint = existing.find((r) => r.team_id === null && r.is_joint);
      const allowMentorDuty =
        overrideJointAllowMentor !== undefined
          ? overrideJointAllowMentor
          : existingJoint
          ? Boolean((existingJoint as any).allow_team_mentor)
          : false;
      const jointPayload = {
        session_id: saved.id,
        team_id: null,
        is_joint: true,
        period_date: saved.session_date,
        period_name: saved.title,
        subject: saved.title,
        start_time: sStart,
        end_time: sEnd,
        venue: saved.venue || null,
        teacher_id: tIds[0] || null,
        teacher_ids: tIds,
        teacher_name: finalLead,
        allow_team_mentor: attReq ? allowMentorDuty : false,
        attendance_required: attReq,
        enforce_time_window: true,
      };

      if (existingJoint?.id) {
        await periodWrite("update", { id: existingJoint.id, payload: jointPayload, campId: campIdForSession });
      } else {
        await periodWrite("insert", { payload: jointPayload, campId: campIdForSession });
      }
      return;
    }

    // Non-joint session: either Mixed Classrooms (if teaching session set to classroom mode) OR 1 period per team
    const activeCfg = cfgOverride || teachingConfig;
    const groupingMode =
      overrideTeamGrouping ||
      (activeCfg.sessionModes?.[saved.id] === "classroom" ? "classroom" : "team");

    const jointIdsToDelete = existing.filter((r) => r.is_joint).map((r) => r.id);
    if (jointIdsToDelete.length > 0) {
      await periodWrite("delete", { ids: jointIdsToDelete, campId: campIdForSession });
    }

    if (groupingMode === "classroom") {
      // Remove any old team-based rows for this session
      const teamRowIds = existing.filter((r) => r.team_id !== null).map((r) => r.id);
      if (teamRowIds.length > 0) {
        await periodWrite("delete", { ids: teamRowIds, campId: campIdForSession });
      }

      const periodMapCopy = activeCfg.periodClassroomMap || {};
      const existingByClassroom = new Map<string, any>();
      const orphanClassroomIds: string[] = [];
      existing
        .filter((r) => r.team_id === null && !r.is_joint)
        .forEach((r) => {
          const cid = periodMapCopy[r.id];
          if (cid && activeCfg.classrooms.some((c) => c.id === cid) && !existingByClassroom.has(cid)) {
            existingByClassroom.set(cid, r);
          } else {
            orphanClassroomIds.push(r.id);
          }
        });

      if (orphanClassroomIds.length > 0) {
        await periodWrite("delete", { ids: orphanClassroomIds, campId: campIdForSession });
      }

      const nextPeriodMapPatch: Record<string, string> = {};
      for (const cls of activeCfg.classrooms) {
        const prev = existingByClassroom.get(cls.id);
        const clsTeachers = (cls.teacher_ids || []).filter(Boolean);
        const clsTeacherNames = clsTeachers
          .map((id) => allUsersMap.get(id)?.full_name)
          .filter(Boolean)
          .join(", ");

        if (prev) {
          await periodWrite("update", {
            id: prev.id,
            campId: campIdForSession,
            payload: {
              period_date: saved.session_date,
              period_name: saved.title,
              subject: prev.subject || saved.title,
              start_time: sStart,
              end_time: sEnd,
              is_joint: false,
              allow_team_mentor: false,
              attendance_required: attReq,
              enforce_time_window: true,
              venue: prev.venue || cls.venue || null,
            },
          });
          nextPeriodMapPatch[prev.id] = cls.id;
        } else {
          const { data: insertedRaw, error: pErr } = await periodWrite("insert", {
            campId: campIdForSession,
            payload: {
              session_id: saved.id,
              team_id: null,
              is_joint: false,
              period_date: saved.session_date,
              period_name: saved.title,
              subject: saved.title,
              start_time: sStart,
              end_time: sEnd,
              venue: cls.venue || null,
              teacher_id: clsTeachers[0] || null,
              teacher_ids: clsTeachers,
              teacher_name: clsTeacherNames || null,
              allow_team_mentor: false,
              attendance_required: attReq,
              enforce_time_window: true,
            },
          });
          if (pErr) throw pErr;
          const insertedPeriod = Array.isArray(insertedRaw) ? insertedRaw[0] : insertedRaw;
          if (insertedPeriod?.id) {
            nextPeriodMapPatch[insertedPeriod.id] = cls.id;
          }
        }
      }

      await callTeachingApi({
        action: "set_session_mapping",
        sessionId: saved.id,
        mode: "classroom",
        removePeriodIds: [...jointIdsToDelete, ...teamRowIds, ...orphanClassroomIds],
        periodClassroomMap: nextPeriodMapPatch,
      });
      return;
    }

    // Team-based mode: remove any leftover classroom (team_id === null) rows
    const nonTeamIdsToDelete = existing.filter((r) => r.team_id === null).map((r) => r.id);
    if (nonTeamIdsToDelete.length > 0) {
      await periodWrite("delete", { ids: nonTeamIdsToDelete, campId: campIdForSession });
    }

    if (activeCfg.sessionModes?.[saved.id] === "classroom" || nonTeamIdsToDelete.length > 0) {
      await callTeachingApi({
        action: "set_session_mapping",
        sessionId: saved.id,
        mode: "team",
        removePeriodIds: [...jointIdsToDelete, ...nonTeamIdsToDelete],
      });
    }

    const existingByTeam = new Map<string, any>();
    existing.forEach((r) => {
      if (r.team_id) existingByTeam.set(r.team_id, r);
    });

    const toInsert: any[] = [];
    for (const tm of allTeams) {
      const prev = existingByTeam.get(tm.id);
      if (prev) {
        await periodWrite("update", {
          id: prev.id,
          campId: campIdForSession,
          payload: {
            period_date: saved.session_date,
            period_name: saved.title,
            subject: prev.subject || saved.title,
            start_time: sStart,
            end_time: sEnd,
            is_joint: false,
            attendance_required: attReq,
            enforce_time_window: true,
          },
        });
      } else {
        toInsert.push({
          session_id: saved.id,
          team_id: tm.id,
          is_joint: false,
          period_date: saved.session_date,
          period_name: saved.title,
          subject: saved.title,
          start_time: sStart,
          end_time: sEnd,
          allow_team_mentor: true,
          attendance_required: attReq,
          enforce_time_window: true,
        });
      }
    }

    if (toInsert.length > 0) {
      await periodWrite("insert", { payload: toInsert, campId: campIdForSession });
    }
  };

  const openCreateModal = () => {
    setEditingSession(null);
    setTitle("");
    setSessionDate(new Date().toISOString().slice(0, 10));
    setStartTime("09:00");
    setEndTime("10:00");
    setSessionKind("team");
    setTeamGroupingMode("team");
    setAttendanceRequired(true);
    setJointMentorAttendance(false);
    setVenue("");
    setJointTeacherIds([]);
    setTeacherSearch("");
    setShowAllCounterCandidates(false);
    setLeadNameOverride("");
    setWalkFrom(DEFAULT_WALK_FROM);
    setWalkTo("");
    setHasNasweeha(true);
    setNasweehaTopic("");
    setNotes("");
    setEditCounterDesks(counterDesks.slice(0, 2).map((d) => ({ ...d })));
    setModalOpen(true);
  };

  const openEditModal = (s: SessionRow) => {
    const k = getSessionKind(s);
    const parsedRoute = parseWalkRoute(s.venue);
    const parsedWalkNotes = parseWalkNotes(s.notes);
    setEditingSession(s);
    setTitle(s.title);
    setSessionDate(s.session_date);
    setStartTime(s.start_time ? s.start_time.slice(0, 5) : "09:00");
    setEndTime(s.end_time ? s.end_time.slice(0, 5) : "10:00");
    const linked = periodsBySession.get(s.id) || [];
    const hasLinkedMentorDuty = linked.some((p) => Boolean(p.allow_team_mentor));
    setSessionKind(k);
    setTeamGroupingMode(
      k === "team" && teachingConfig.sessionModes?.[s.id] === "classroom"
        ? "classroom"
        : "team"
    );
    setAttendanceRequired(
      k === "parents_only"
        ? false
        : k === "students_and_parents" || k === "viva_desks"
        ? s.attendance_required === true
        : s.attendance_required !== false
    );
    setJointMentorAttendance(
      k === "joint" && s.attendance_required !== false
        ? hasLinkedMentorDuty || /mentor/i.test(s.lead_name || "")
        : false
    );
    setVenue(s.venue || "");
    setWalkFrom(parsedRoute.from);
    setWalkTo(k === "morning_walk" ? parsedRoute.to : "");
    setHasNasweeha(k === "morning_walk" ? parsedWalkNotes.hasNasweeha || !s.notes : true);
    setNasweehaTopic(k === "morning_walk" ? parsedWalkNotes.nasweehaTopic : "");
    setJointTeacherIds(Array.isArray(s.joint_teacher_ids) ? s.joint_teacher_ids : []);
    setTeacherSearch("");
    setShowAllCounterCandidates(false);
    setLeadNameOverride(s.lead_name || "");
    setNotes(k === "morning_walk" ? parsedWalkNotes.extraNotes : s.notes || "");
    setEditCounterDesks(counterDesks.slice(0, 2).map((d) => ({ ...d })));
    setModalOpen(true);
  };

  const openCloneWalkNextDay = (s: SessionRow) => {
    const parsedRoute = parseWalkRoute(s.venue);
    setEditingSession(null);
    setTitle(s.title || "MORNING WALK");
    setSessionDate(addDaysIso(s.session_date, 1));
    setStartTime(s.start_time ? s.start_time.slice(0, 5) : "06:00");
    setEndTime(s.end_time ? s.end_time.slice(0, 5) : "06:40");
    setSessionKind("morning_walk");
    setAttendanceRequired(s.attendance_required === true);
    setVenue("");
    setWalkFrom(parsedRoute.from || DEFAULT_WALK_FROM);
    setWalkTo("");
    setHasNasweeha(true);
    setNasweehaTopic("");
    setJointTeacherIds([]);
    setTeacherSearch("");
    setShowAllCounterCandidates(false);
    setLeadNameOverride("");
    setNotes("");
    setEditCounterDesks(counterDesks.slice(0, 2).map((d) => ({ ...d })));
    setModalOpen(true);
  };

  const toggleJointTeacher = (uid: string) => {
    setJointTeacherIds((prev) => {
      const next = prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid];
      const names = next
        .map((id) => userMap.get(id)?.full_name)
        .filter(Boolean)
        .join(", ");
      setLeadNameOverride(names);
      return next;
    });
  };

  const persistSession = async (advanceNextWalkDay = false) => {
    if (!title.trim() || !sessionDate) return;
    if (startTime && endTime && endTime === startTime) {
      setFeedback({ type: "err", text: "Start time and end time cannot be the same." });
      return;
    }
    if (sessionKind === "morning_walk" && !walkTo.trim()) {
      setFeedback({
        type: "err",
        text: "Please enter the destination / selected place for this day's Morning Walk.",
      });
      return;
    }

    setSaving(true);
    const teacherNames = jointTeacherIds
      .map((id) => userMap.get(id)?.full_name)
      .filter(Boolean)
      .join(", ");

    const deskAccountIds = Array.from(
      new Set([
        ...editCounterDesks.map((d) => d.account_user_id).filter(Boolean) as string[],
        ...jointTeacherIds,
      ])
    );
    const deskSummaryLabel = editCounterDesks
      .map((d) => {
        const staffs = [d.staff_1_name, d.staff_2_name].filter(Boolean).join(" & ");
        const accName = d.account_user_id ? userMap.get(d.account_user_id)?.full_name : "";
        if (staffs) return `${d.counter_name}: ${staffs}`;
        if (accName) return `${d.counter_name}: ${accName}`;
        return null;
      })
      .filter(Boolean)
      .join(" · ");

    const walkRouteLabel = formatWalkVenue(walkFrom, walkTo);
    const walkCombinedNotes = buildWalkNotes(hasNasweeha, nasweehaTopic, notes);

    const payload =
      sessionKind === "joint"
        ? {
            title: title.trim(),
            session_date: sessionDate,
            start_time: startTime || "09:00",
            end_time: endTime || "10:00",
            is_joint: true,
            session_kind: "joint",
            attendance_required: attendanceRequired,
            venue: venue.trim() || null,
            joint_teacher_ids: jointTeacherIds,
            lead_name: leadNameOverride.trim() || teacherNames || null,
            notes: notes.trim() || null,
          }
        : sessionKind === "morning_walk"
        ? {
            title: title.trim(),
            session_date: sessionDate,
            start_time: startTime || "06:00",
            end_time: endTime || "06:40",
            is_joint: true,
            session_kind: "morning_walk",
            attendance_required: attendanceRequired,
            venue: walkRouteLabel,
            joint_teacher_ids: jointTeacherIds,
            lead_name: leadNameOverride.trim() || teacherNames || null,
            notes: walkCombinedNotes,
          }
        : sessionKind === "mentor_activity"
        ? {
            title: title.trim(),
            session_date: sessionDate,
            start_time: startTime || "09:00",
            end_time: endTime || "10:00",
            is_joint: true,
            session_kind: "mentor_activity",
            attendance_required: attendanceRequired,
            venue: venue.trim() || null,
            joint_teacher_ids: jointTeacherIds,
            lead_name: leadNameOverride.trim() || teacherNames || "Team Mentors",
            notes: notes.trim() || null,
          }
        : sessionKind === "counter_staff"
        ? {
            title: title.trim(),
            session_date: sessionDate,
            start_time: startTime || "09:00",
            end_time: endTime || "10:00",
            is_joint: false,
            session_kind: "counter_staff",
            attendance_required: false,
            venue: venue.trim() || null,
            joint_teacher_ids: deskAccountIds,
            lead_name:
              leadNameOverride.trim() ||
              deskSummaryLabel ||
              teacherNames ||
              "2 Counters (2 Staffs each · Open Queue)",
            notes: notes.trim() || null,
          }
        : sessionKind === "parents_only"
        ? {
            title: title.trim(),
            session_date: sessionDate,
            start_time: startTime || "10:00",
            end_time: endTime || "10:30",
            is_joint: true,
            session_kind: "parents_only",
            attendance_required: false,
            venue: venue.trim() || null,
            joint_teacher_ids: jointTeacherIds,
            lead_name: leadNameOverride.trim() || teacherNames || null,
            notes: notes.trim() || "PARENTS ONLY SESSION (NO STUDENT ATTENDANCE)",
          }
        : sessionKind === "students_and_parents"
        ? {
            title: title.trim(),
            session_date: sessionDate,
            start_time: startTime || "11:00",
            end_time: endTime || "12:00",
            is_joint: true,
            session_kind: "students_and_parents",
            attendance_required: attendanceRequired,
            venue: venue.trim() || null,
            joint_teacher_ids: jointTeacherIds,
            lead_name: leadNameOverride.trim() || teacherNames || null,
            notes:
              notes.trim() ||
              (attendanceRequired ? null : "FOR BOTH STUDENTS AND PARENTS (NO ATTENDANCE)"),
          }
        : sessionKind === "exam_halls"
        ? {
            title: title.trim(),
            session_date: sessionDate,
            start_time: startTime || "07:15",
            end_time: endTime || "09:00",
            is_joint: false,
            session_kind: "exam_halls",
            attendance_required: attendanceRequired,
            venue: venue.trim() || "EXAM HALLS",
            joint_teacher_ids: [],
            lead_name: leadNameOverride.trim() || "EXAM HALL INVIGILATORS",
            notes: notes.trim() || null,
          }
        : sessionKind === "viva_desks"
        ? {
            title: title.trim(),
            session_date: sessionDate,
            start_time: startTime || "09:30",
            end_time: endTime || "11:00",
            is_joint: false,
            session_kind: "viva_desks",
            attendance_required: false,
            venue: venue.trim() || `${vivaDesks.length || 6} VIVA DESKS`,
            joint_teacher_ids: [],
            lead_name:
              leadNameOverride.trim() ||
              `VIVA DESK JUDGES (${vivaDesks.length || 6} DESKS)`,
            notes: notes.trim() || null,
          }
        : sessionKind === "non_teaching"
        ? {
            title: title.trim(),
            session_date: sessionDate,
            start_time: startTime || "09:00",
            end_time: endTime || "10:00",
            is_joint: false,
            session_kind: "non_teaching",
            attendance_required: attendanceRequired,
            venue: venue.trim() || null,
            joint_teacher_ids: jointTeacherIds,
            lead_name: leadNameOverride.trim() || teacherNames || null,
            notes: notes.trim() || null,
          }
        : {
            title: title.trim(),
            session_date: sessionDate,
            start_time: startTime || "09:00",
            end_time: endTime || "10:00",
            is_joint: false,
            session_kind: "team",
            attendance_required: attendanceRequired,
            venue: null,
            joint_teacher_ids: [],
            lead_name: null,
            notes: notes.trim() || null,
          };

    const finalPayload = {
      ...payload,
      ...(activeCampId ? { camp_id: activeCampId } : {}),
    };

    let res: { data: any; error: any } = editingSession
      ? await supabase
          .from("sessions")
          .update(finalPayload)
          .eq("id", editingSession.id)
          .select("*")
          .single()
      : await supabase.from("sessions").insert(finalPayload).select("*").single();

    if (res.error) {
      const fb = await campOpsWrite({
        table: "sessions",
        action: editingSession ? "update" : "insert",
        id: editingSession?.id,
        payload: finalPayload,
        wing: activeWing,
        token: session?.access_token,
      });
      if (!fb.error) {
        const row = Array.isArray(fb.data) ? fb.data[0] : fb.data;
        res = { data: row, error: null };
      } else {
        res = { data: null, error: fb.error };
      }
    }

    if (res.error || !res.data) {
      setFeedback({
        type: "err",
        text: res.error?.message || "Failed to save session.",
      });
      setSaving(false);
      return;
    }

    if (sessionKind === "counter_staff" && editCounterDesks.length > 0) {
      try {
        const {
          data: { session: s },
        } = await supabase.auth.getSession();
        if (s?.access_token) {
          const normalizedDesks = editCounterDesks.map((dk) => ({
            ...dk,
            venue: venue.trim() || dk.venue || "MAIN GATE",
          }));
          await fetch("/api/counter-desks", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${s.access_token}`,
            },
            body: JSON.stringify({ desks: normalizedDesks, wing: activeWing }),
          });
        }
      } catch {
        // Ignore counter desk sync errors
      }
    }

    try {
      await syncSessionToPeriods(
        res.data as SessionRow,
        teams,
        userMap,
        sessionKind === "joint" ? attendanceRequired && jointMentorAttendance : undefined,
        sessionKind === "team" ? teamGroupingMode : undefined
      );
    } catch (err: any) {
      setFeedback({
        type: "err",
        text: `Session saved, but period sync failed: ${err?.message || "error"}`,
      });
      setSaving(false);
      await loadData();
      setModalOpen(false);
      return;
    }

    setSaving(false);
    if (advanceNextWalkDay && sessionKind === "morning_walk") {
      setEditingSession(null);
      setSessionDate(addDaysIso(sessionDate, 1));
      setWalkTo("");
      setJointTeacherIds([]);
      setLeadNameOverride("");
      setNasweehaTopic("");
      setTeacherSearch("");
      setNotes("");
      setFeedback({
        type: "ok",
        text: `Saved Morning Walk for ${sessionDate} (${walkRouteLabel}). Now enter destination & Usthad for ${addDaysIso(sessionDate, 1)}.`,
      });
      await loadData();
      return;
    }

    setModalOpen(false);
    setFeedback({
      type: "ok",
      text:
        sessionKind === "counter_staff"
          ? `${editingSession ? "Updated" : "Added"} Counter Staff session "${title.trim()}" for all students before teaming.`
          : sessionKind === "parents_only"
          ? `${editingSession ? "Updated" : "Added"} Parents Only session "${title.trim()}" (no student attendance).`
          : sessionKind === "students_and_parents"
          ? `${editingSession ? "Updated" : "Added"} Students & Parents session "${title.trim()}".`
          : sessionKind === "exam_halls"
          ? `${editingSession ? "Updated" : "Saved"} Exam Halls session "${title.trim()}" — managed per hall & invigilator in Final Exams & Viva.`
          : sessionKind === "viva_desks"
          ? `${editingSession ? "Updated" : "Saved"} Viva Desks session "${title.trim()}" (${vivaDesks.length || 6} Desks) — managed in Final Exams & Viva.`
          : sessionKind === "non_teaching"
          ? `${editingSession ? "Updated" : "Added"} schedule block "${title.trim()}".`
          : sessionKind === "morning_walk"
          ? `${editingSession ? "Updated" : "Created"} Morning Walk "${title.trim()}" (${walkRouteLabel})${hasNasweeha ? " with Short Nasweeha" : ""}.`
          : sessionKind === "mentor_activity"
          ? `${editingSession ? "Updated" : "Created"} Team Activity / Ground "${title.trim()}" — Team Mentors take own-team attendance at ${venue.trim() || "Joint Venue"}.`
          : sessionKind === "joint"
          ? `${editingSession ? "Updated" : "Created"} Joint Session "${title.trim()}" & synced 1 joint period for all teams.`
          : `${editingSession ? "Updated" : "Created"} Session "${title.trim()}" & synced periods for all ${teams.length} team${teams.length === 1 ? "" : "s"}. Assign teachers, subjects & venues in Periods & Teachers.`,
    });
    await loadData();
  };

  const saveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistSession(false);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    let { error } = await supabase
      .from("sessions")
      .delete()
      .eq("id", deleteTarget.id);
    if (error) {
      const fb = await campOpsWrite({
        table: "sessions",
        action: "delete",
        id: deleteTarget.id,
        wing: activeWing,
        token: session?.access_token,
      });
      error = fb.error as any;
    }
    setSaving(false);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Deleted session "${deleteTarget.title}" and its linked periods.`,
      });
      if (viewingSession?.id === deleteTarget.id) setViewingSession(null);
      await loadData();
    }
    setDeleteTarget(null);
  };

  const unlinkedSessionsCount = useMemo(
    () =>
      sessions.filter((s) => {
        const k = getSessionKind(s);
        return (
          k !== "non_teaching" &&
          k !== "counter_staff" &&
          k !== "morning_walk" &&
          k !== "viva_desks" &&
          k !== "exam_halls" &&
          k !== "parents_only" &&
          k !== "students_and_parents" &&
          (periodsBySession.get(s.id) || []).length === 0
        );
      }).length,
    [sessions, periodsBySession]
  );

  const syncAllUnlinkedSessions = async () => {
    const targets = sessions.filter((s) => {
      const k = getSessionKind(s);
      return (
        k !== "non_teaching" &&
        k !== "counter_staff" &&
        k !== "morning_walk" &&
        k !== "viva_desks" &&
        k !== "exam_halls" &&
        k !== "parents_only" &&
        k !== "students_and_parents" &&
        (periodsBySession.get(s.id) || []).length === 0
      );
    });
    if (!targets.length) return;
    setSyncingAll(true);
    try {
      for (const s of targets) {
        await syncSessionToPeriods(s, teams, userMap);
      }
      setFeedback({
        type: "ok",
        text: `Synced ${targets.length} session${targets.length > 1 ? "s" : ""} into Periods & Teachers.`,
      });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Sync failed." });
    } finally {
      setSyncingAll(false);
    }
  };

  const dateOptions = useMemo(
    () => Array.from(new Set(sessions.map((s) => s.session_date))).sort(),
    [sessions]
  );

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((s) => {
      const k = getSessionKind(s);
      if (dateFilter !== "all" && s.session_date !== dateFilter) return false;
      if (typeFilter !== "all" && k !== typeFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        (s.venue || "").toLowerCase().includes(q) ||
        (s.lead_name || "").toLowerCase().includes(q) ||
        (s.notes || "").toLowerCase().includes(q)
      );
    });
  }, [sessions, dateFilter, typeFilter, search]);

  const {
    page: schedulePage,
    setPage: setSchedulePage,
    pageSize: schedulePageSize,
    setPageSize: setSchedulePageSize,
    totalItems: scheduleTotalItems,
    pagedItems: pagedSessions,
  } = usePagination(filteredSessions, 10);

  useEffect(() => {
    setSchedulePage(1);
  }, [dateFilter, typeFilter, search, setSchedulePage]);

  const exportCols = [
    {
      key: "session_date",
      label: "Date",
      format: (v: any) => formatDateDmy(v),
    },
    { key: "start_time", label: "Start", format: (v: any) => fmtTime(v) },
    {
      key: "end_time",
      label: "End",
      format: (v: any, r: SessionRow) =>
        isOvernightRange(r.start_time, v)
          ? `${fmtTime(v)} (Next day ${formatDateDmy(addDaysIso(r.session_date, 1))})`
          : fmtTime(v),
    },
    {
      key: "title",
      label: "Session",
      format: (v: any) => (v ? String(v).toUpperCase() : "—"),
    },
    {
      key: "session_kind",
      label: "Mode",
      format: (_v: any, r: SessionRow) => {
        const k = getSessionKind(r);
        if (k === "counter_staff") return "COUNTER STAFF · ALL STUDENTS (BEFORE TEAMING)";
        if (k === "viva_desks") return `VIVA DESKS (${vivaDesks.length || 6} DESKS)`;
        if (k === "exam_halls") return "EXAM HALLS · INVIGILATOR ATTENDANCE";
        if (k === "parents_only") return "PARENTS ONLY (NO STUDENTS)";
        if (k === "students_and_parents") return "STUDENTS & PARENTS";
        if (k === "non_teaching") return "NON-TEACHING (MEAL / PRAYER / ACTIVITY)";
        if (k === "morning_walk") return "MORNING WALK & NASWEEHA";
        if (k === "mentor_activity") return "TEAM ACTIVITY / GROUND (TEAM MENTORS · JOINT VENUE)";
        return k === "joint" ? "JOINT SESSION (ALL TEAMS)" : "TEAM-WISE PERIODS";
      },
    },
    {
      key: "venue",
      label: "Venue",
      format: (v: any, r: SessionRow) => {
        const k = getSessionKind(r);
        if (k === "team") return "PER-TEAM VENUES IN PERIODS";
        return v ? String(v).toUpperCase() : "—";
      },
    },
    {
      key: "lead_name",
      label: "Conducted By / Teachers",
      format: (v: any, r: SessionRow) => {
        const k = getSessionKind(r);
        if (k === "counter_staff") {
          return v && v !== "Counter Staff" ? `COUNTER STAFF (${String(v).toUpperCase()})` : "COUNTER STAFF";
        }
        if (k === "viva_desks") return v ? String(v).toUpperCase() : `VIVA DESK JUDGES (${vivaDesks.length || 6} DESKS)`;
        if (k === "exam_halls") return v ? String(v).toUpperCase() : "EXAM HALL INVIGILATORS";
        if (k === "parents_only") return v ? `${String(v).toUpperCase()} (PARENTS ONLY)` : "ORIENTATION TEAM (PARENTS ONLY)";
        if (k === "students_and_parents") return v ? `${String(v).toUpperCase()} (STUDENTS & PARENTS)` : "STUDENTS & PARENTS";
        if (k === "non_teaching") return v ? `MONITOR: ${String(v).toUpperCase()}` : "NON-TEACHING (OPTIONAL)";
        if (k === "morning_walk") return v ? `USTHAD: ${String(v).toUpperCase()}` : "USTHAD TBA";
        if (k === "mentor_activity") return v && v !== "Team Mentors" ? `TEAM MENTORS (${String(v).toUpperCase()})` : "TEAM MENTORS (OWN TEAM)";
        return k === "joint" ? (v ? String(v).toUpperCase() : "—") : "PER-TEAM TEACHERS IN PERIODS";
      },
    },
  ];

  // Schedule Access helpers
  const toggleUserScheduleAccess = async (u: StaffUser, currentAllowed: boolean) => {
    setSavingAccessId(u.id);
    const nextPerms = {
      ...(u.permissions || {}),
      schedule: {
        ...((u.permissions || {}).schedule || {}),
        view: !currentAllowed,
      },
    };
    const { error } = await supabase
      .from("profiles")
      .update({ permissions: nextPerms })
      .eq("id", u.id);
    setSavingAccessId(null);
    if (!error) {
      setUsers((prev) =>
        prev.map((row) => (row.id === u.id ? { ...row, permissions: nextPerms } : row))
      );
    }
  };

  const hasScheduleOverrideOrDefault = (u: StaffUser): boolean => {
    return Boolean(resolvePermissions(u.role, roleTemplates, u.permissions).schedule?.view);
  };

  const filteredAccessUsers = useMemo(() => {
    const q = accessSearch.trim().toLowerCase();
    return users
      .filter((u) => u.role !== "super_admin")
      .filter((u) => {
        if (!q) return true;
        return (
          u.full_name?.toLowerCase().includes(q) ||
          u.email?.toLowerCase().includes(q) ||
          u.role?.toLowerCase().includes(q)
        );
      });
  }, [users, accessSearch]);

  const walkPlaceSuggestions = useMemo(() => {
    const used = sessions
      .filter((s) => getSessionKind(s) === "morning_walk")
      .map((s) => parseWalkRoute(s.venue).to)
      .filter(Boolean);
    return Array.from(new Set([...used, ...WALK_PLACE_CHIPS]));
  }, [sessions]);

  const filteredJointTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return users
      .filter((u) => {
        if (!q) return true;
        return (
          u.full_name?.toLowerCase().includes(q) ||
          u.role?.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const at = a.role === "teacher" ? 0 : 1;
        const bt = b.role === "teacher" ? 0 : 1;
        if (at !== bt) return at - bt;
        return a.full_name.localeCompare(b.full_name);
      });
  }, [users, teacherSearch]);

  const counterStaffCandidates = useMemo(() => {
    const regOnly = users.filter(
      (u) => u.role === "registration" || jointTeacherIds.includes(u.id)
    );
    const pool = showAllCounterCandidates || regOnly.length === 0 ? users : regOnly;
    const q = teacherSearch.trim().toLowerCase();
    return pool.filter((u) => {
      if (!q) return true;
      return (
        u.full_name?.toLowerCase().includes(q) ||
        u.role?.toLowerCase().includes(q)
      );
    });
  }, [users, jointTeacherIds, showAllCounterCandidates, teacherSearch]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Camp Operations
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            Programme Schedule
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Schedule team-wise classes, Joint Sessions,{" "}
            <strong>Counter Staff pre-teaming sessions</strong>, and meals/prayers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <button
                type="button"
                disabled={!filteredSessions.length}
                onClick={() =>
                  exportRowsToCsv(
                    filteredSessions,
                    exportCols,
                    `induccion-schedule-${new Date().toISOString().slice(0, 10)}.csv`
                  )
                }
                className="btn-secondary"
              >
                <Download size={15} /> CSV
              </button>
              <button
                type="button"
                disabled={!filteredSessions.length}
                onClick={() =>
                  exportRowsToPdf(filteredSessions, exportCols, {
                    title: "Programme Schedule",
                    subtitle: "Camp sessions (Joint & Team-wise Periods)",
                    filename: `induccion-schedule-${new Date().toISOString().slice(0, 10)}.pdf`,
                  })
                }
                className="btn-secondary"
              >
                <FileText size={15} /> PDF
              </button>
            </>
          )}
          {canManagePeriods && (
            <>
              <button
                type="button"
                onClick={() => setClassroomsOpen(true)}
                className="btn-secondary border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
              >
                <Users size={15} /> Teaching Classrooms ({teachingConfig.classrooms.length})
              </button>
              <Link href="/attendance?tab=periods" className="btn-secondary">
                <Layers size={15} /> Periods &amp; Teachers <ArrowUpRight size={14} />
              </Link>
              <Link href="/modules" className="btn-secondary">
                <BookOpen size={15} /> Teaching Modules <ArrowUpRight size={14} />
              </Link>
            </>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setAccessOpen(true)}
              className="btn-secondary"
            >
              <ShieldCheck size={15} /> Schedule Access
            </button>
          )}
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="btn-secondary"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          {canCreate && (
            <button type="button" onClick={openCreateModal} className="btn">
              <Plus size={16} /> Add Session
            </button>
          )}
        </div>
      </div>

      {canEdit && unlinkedSessionsCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          <span>
            <strong>{unlinkedSessionsCount}</strong> existing session
            {unlinkedSessionsCount > 1 ? "s do" : " does"} not have synced entries in{" "}
            <strong>Periods &amp; Teachers</strong> yet.
          </span>
          <button
            type="button"
            disabled={syncingAll}
            onClick={syncAllUnlinkedSessions}
            className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {syncingAll ? "Syncing..." : "Sync All Sessions to Periods"}
          </button>
        </div>
      )}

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

      {/* Search & Filters */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-5 py-3.5">
          <div className="flex flex-1 items-center gap-2.5 min-w-[200px]">
            <Search size={16} className="text-slate-400 shrink-0" />
            <input
              className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none"
              placeholder="Search session title, venue, or teacher..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
            >
              <option value="all">All Dates</option>
              {dateOptions.map((d) => (
                <option key={d} value={d}>
                  {formatDateDmy(d)}
                </option>
              ))}
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
            >
              <option value="all">All Session Types</option>
              <option value="team">Team-wise Sessions</option>
              <option value="joint">Joint Sessions</option>
              <option value="students_and_parents">Students &amp; Parents</option>
              <option value="parents_only">Parents Only</option>
              <option value="exam_halls">Final Exam (Exam Halls)</option>
              <option value="viva_desks">Viva (6 Desks)</option>
              <option value="morning_walk">Morning Walk &amp; Nasweeha</option>
              <option value="mentor_activity">Team Activity / Ground (Mentors)</option>
              <option value="counter_staff">Counter Staff (Before Teaming)</option>
              <option value="non_teaching">Non-Teaching (Meals / Prayer)</option>
            </select>
            <span className="rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-forest">
              {filteredSessions.length} session{filteredSessions.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-[#eef2ef]">
          {pagedSessions.map((s) => {
            const linked = periodsBySession.get(s.id) || [];
            const assignedCount = linked.filter(
              (p) => p.teacher_id || (p.teacher_ids && p.teacher_ids.length > 0) || p.venue
            ).length;
            return (
              <div key={s.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 uppercase">{s.title}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                        {isOvernightRange(s.start_time, s.end_time)
                          ? `${formatDateDmy(s.session_date)} → ${formatDateDmy(addDaysIso(s.session_date, 1))} · ${fmtTime(s.start_time)}–${fmtTime(s.end_time)} (+1d)`
                          : `${formatDateDmy(s.session_date)} · ${fmtTime(s.start_time)}–${fmtTime(s.end_time)}`}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          getSessionKind(s) === "counter_staff"
                            ? "bg-teal-50 text-teal-800 border border-teal-200"
                            : getSessionKind(s) === "viva_desks"
                            ? "bg-amber-50 text-amber-900 border border-amber-200"
                            : getSessionKind(s) === "exam_halls"
                            ? "bg-indigo-50 text-indigo-800 border border-indigo-200"
                            : getSessionKind(s) === "parents_only"
                            ? "bg-purple-50 text-purple-800 border border-purple-200"
                            : getSessionKind(s) === "students_and_parents"
                            ? "bg-cyan-50 text-cyan-800 border border-cyan-200"
                            : getSessionKind(s) === "non_teaching"
                            ? "bg-sky-50 text-sky-800 border border-sky-200"
                            : getSessionKind(s) === "morning_walk"
                            ? "bg-orange-50 text-orange-800 border border-orange-200"
                            : getSessionKind(s) === "mentor_activity"
                            ? "bg-lime-50 text-lime-800 border border-lime-200"
                            : s.is_joint
                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                            : "bg-mint-soft text-forest border border-emerald-200"
                        }`}
                      >
                        {getSessionKind(s) === "counter_staff"
                          ? "Counter Staff · Before Teaming"
                          : getSessionKind(s) === "viva_desks"
                          ? `Viva · ${vivaDesks.length || 6} Desks`
                          : getSessionKind(s) === "exam_halls"
                          ? `Exam Halls (${examHalls.length || 0} Halls)`
                          : getSessionKind(s) === "parents_only"
                          ? "Parents Only"
                          : getSessionKind(s) === "students_and_parents"
                          ? "Students & Parents"
                          : getSessionKind(s) === "non_teaching"
                          ? "Meal / Prayer / Break"
                          : getSessionKind(s) === "morning_walk"
                          ? "Morning Walk & Nasweeha"
                          : getSessionKind(s) === "mentor_activity"
                          ? "Ground / Activity · Team Mentors"
                          : s.is_joint
                          ? "Joint Session"
                          : teachingConfig.sessionModes?.[s.id] === "classroom"
                          ? `Mixed Classrooms (${teachingConfig.classrooms.length})`
                          : "All Teams · Per-Team Periods"}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          getSessionKind(s) === "counter_staff" ||
                          getSessionKind(s) === "exam_halls"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : getSessionKind(s) === "viva_desks"
                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                            : getSessionKind(s) === "parents_only"
                            ? "bg-purple-50 text-purple-700 border border-purple-200"
                            : s.attendance_required !== false
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-500 border border-slate-200"
                        }`}
                      >
                        {getSessionKind(s) === "counter_staff"
                          ? "All Students · Pre-Teaming"
                          : getSessionKind(s) === "exam_halls"
                          ? "Invigilator Hall Attendance"
                          : getSessionKind(s) === "viva_desks"
                          ? "Desk Judges Marks"
                          : getSessionKind(s) === "parents_only"
                          ? "No Student Attendance"
                          : s.attendance_required !== false
                          ? "Attendance On"
                          : "No Attendance"}
                      </span>
                      {getSessionKind(s) === "joint" &&
                        s.attendance_required !== false &&
                        linked.some((p) => p.allow_team_mentor) && (
                          <span className="rounded-full border border-lime-200 bg-lime-50 px-2 py-0.5 text-[10px] font-bold uppercase text-lime-800">
                            Mentors Take Own Team
                          </span>
                        )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {canCreate && getSessionKind(s) === "morning_walk" && (
                      <button
                        type="button"
                        title="Plan Next Day Walk"
                        onClick={() => openCloneWalkNextDay(s)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-orange-50 hover:text-orange-700"
                      >
                        <CopyPlus size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setViewingSession(s)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-mint-soft hover:text-forest"
                    >
                      <Eye size={15} />
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditModal(s)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>

                {getSessionKind(s) === "counter_staff" ? (
                  <div className="rounded-xl bg-[#f8faf9] p-3 text-xs space-y-1 uppercase">
                    <div>
                      <span className="font-semibold text-slate-500">Venue:</span>{" "}
                      <span className="text-slate-800 font-medium">
                        {s.venue || "Registration Counter"}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-500">Held Under:</span>{" "}
                      <span className="text-teal-800 font-bold">
                        {s.lead_name && s.lead_name !== "Counter Staff"
                          ? `Counter Staff · ${s.lead_name}`
                          : "Counter Staff (Before Teaming)"}
                      </span>
                    </div>
                  </div>
                ) : getSessionKind(s) === "viva_desks" ? (
                  <div className="flex items-center justify-between rounded-xl bg-[#f8faf9] px-3 py-2 text-xs uppercase">
                    <span className="text-slate-600">
                      Held in <strong>{vivaDesks.length || 6} Viva Desks</strong> (2 Judges / Desk)
                    </span>
                    {canOpenExams && (
                      <Link
                        href="/exams?tab=desks"
                        className="font-semibold text-forest hover:underline"
                      >
                        Manage Desks →
                      </Link>
                    )}
                  </div>
                ) : getSessionKind(s) === "exam_halls" ? (
                  <div className="flex items-center justify-between rounded-xl bg-[#f8faf9] px-3 py-2 text-xs uppercase">
                    <span className="text-slate-600">
                      Held at <strong>{examHalls.length || 0} Exam Hall(s)</strong> · Invigilator Attendance
                    </span>
                    {canOpenExams && (
                      <Link
                        href="/exams?tab=halls"
                        className="font-semibold text-forest hover:underline"
                      >
                        Exam Halls →
                      </Link>
                    )}
                  </div>
                ) : getSessionKind(s) === "parents_only" ||
                  getSessionKind(s) === "students_and_parents" ? (
                  <div className="rounded-xl bg-[#f8faf9] p-3 text-xs space-y-1 uppercase">
                    <div>
                      <span className="font-semibold text-slate-500">Audience:</span>{" "}
                      <span className="font-bold text-slate-800">
                        {getSessionKind(s) === "parents_only"
                          ? "Parents Only (No Students)"
                          : "Students & Parents"}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-500">Venue:</span>{" "}
                      <span className="text-slate-800 font-medium">{s.venue || "—"}</span>
                    </div>
                    {s.lead_name && (
                      <div>
                        <span className="font-semibold text-slate-500">Led By:</span>{" "}
                        <span className="text-slate-800 font-medium">{s.lead_name}</span>
                      </div>
                    )}
                  </div>
                ) : getSessionKind(s) === "non_teaching" ? (
                  <div className="rounded-xl bg-[#f8faf9] px-3 py-2 text-xs text-slate-600 space-y-0.5 uppercase">
                    <div>{s.venue ? `Venue: ${s.venue}` : "General camp schedule block"}</div>
                    {s.lead_name && (
                      <div>
                        Monitoring Teacher(s):{" "}
                        <strong className="text-forest">{s.lead_name}</strong>
                      </div>
                    )}
                  </div>
                ) : getSessionKind(s) === "morning_walk" ? (
                  <div className="rounded-xl bg-[#f8faf9] p-3 text-xs space-y-1 uppercase">
                    <div>
                      <span className="font-semibold text-slate-500">Route:</span>{" "}
                      <span className="text-slate-800 font-semibold">
                        {parseWalkRoute(s.venue).from} → {parseWalkRoute(s.venue).to || "Select place"}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-500">Esteemed Usthad(s):</span>{" "}
                      <span className="text-forest font-bold">{s.lead_name || "Assign Usthad"}</span>
                    </div>
                    {parseWalkNotes(s.notes).hasNasweeha && (
                      <div className="text-[11px] font-medium text-orange-800">
                        Short Nasweeha after walk
                        {parseWalkNotes(s.notes).nasweehaTopic
                          ? ` — ${parseWalkNotes(s.notes).nasweehaTopic}`
                          : ""}
                      </div>
                    )}
                  </div>
                ) : getSessionKind(s) === "mentor_activity" ? (
                  <div className="rounded-xl bg-[#f8faf9] p-3 text-xs space-y-1 uppercase">
                    <div>
                      <span className="font-semibold text-slate-500">Joint Venue:</span>{" "}
                      <span className="text-slate-800 font-medium">{s.venue || "Not set"}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-500">Attendance By:</span>{" "}
                      <span className="text-forest font-bold">
                        Team Mentors (Each Mentor · Own Team)
                      </span>
                    </div>
                  </div>
                ) : s.is_joint ? (
                  <div className="rounded-xl bg-[#f8faf9] p-3 text-xs space-y-1 uppercase">
                    <div>
                      <span className="font-semibold text-slate-500">Joint Venue:</span>{" "}
                      <span className="text-slate-800 font-medium">{s.venue || "—"}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-500">Teachers:</span>{" "}
                      <span className="text-slate-800 font-medium">{s.lead_name || "—"}</span>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-xl bg-[#f8faf9] px-3 py-2 text-xs uppercase">
                    <span className="text-slate-600">
                      Team periods configured:{" "}
                      <strong>
                        {assignedCount}/{linked.length || teams.length}
                      </strong>
                    </span>
                    {canManagePeriods && (
                      <Link
                        href="/attendance?tab=periods"
                        className="font-semibold text-forest hover:underline"
                      >
                        Assign in Periods →
                      </Link>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {!filteredSessions.length && (
            <div className="py-12 text-center text-sm text-slate-400">
              No sessions scheduled yet.
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>Date &amp; Time</th>
                <th>Session</th>
                <th>Mode</th>
                <th>Venue</th>
                <th>Conducted By / Period Setup</th>
                <th className="sticky right-0 z-10 bg-[#f6f9f7] text-right whitespace-nowrap shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {pagedSessions.map((s) => {
                const linked = periodsBySession.get(s.id) || [];
                const assignedCount = linked.filter(
                  (p) =>
                    p.teacher_id ||
                    (p.teacher_ids && p.teacher_ids.length > 0) ||
                    p.venue
                ).length;

                return (
                  <tr key={s.id}>
                    <td className="font-mono text-xs whitespace-nowrap">
                      <div className="font-semibold text-slate-800">
                        {formatDateDmy(s.session_date)}
                        {isOvernightRange(s.start_time, s.end_time) && (
                          <span className="ml-1 text-[10px] font-bold text-indigo-600">
                            → {formatDateDmy(addDaysIso(s.session_date, 1))}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-500">
                        {fmtTime(s.start_time)} – {fmtTime(s.end_time)}
                        {isOvernightRange(s.start_time, s.end_time) && (
                          <span className="ml-1 text-[10px] font-semibold text-amber-700">
                            (Next morning)
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="font-bold text-slate-900 uppercase">{s.title}</div>
                      {s.notes && (
                        <div className="text-xs text-slate-400 truncate max-w-xs">
                          {s.notes}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5 uppercase">
                        {getSessionKind(s) === "counter_staff" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800 whitespace-nowrap">
                            <UserCheck size={11} /> Counter Staff · Before Teaming
                          </span>
                        ) : getSessionKind(s) === "viva_desks" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 whitespace-nowrap">
                            <Award size={11} /> Viva · {vivaDesks.length || 6} Desks
                          </span>
                        ) : getSessionKind(s) === "exam_halls" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800 whitespace-nowrap">
                            <Building2 size={11} /> Exam Halls ({examHalls.length || 0} Halls)
                          </span>
                        ) : getSessionKind(s) === "parents_only" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-[11px] font-bold text-purple-800 whitespace-nowrap">
                            <UsersRound size={11} /> Parents Only
                          </span>
                        ) : getSessionKind(s) === "students_and_parents" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-0.5 text-[11px] font-bold text-cyan-800 whitespace-nowrap">
                            <UsersRound size={11} /> Students &amp; Parents
                          </span>
                        ) : getSessionKind(s) === "non_teaching" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-800 whitespace-nowrap">
                            <Utensils size={11} /> Meal / Prayer / Break
                          </span>
                        ) : getSessionKind(s) === "morning_walk" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-[11px] font-bold text-orange-800 whitespace-nowrap">
                            <Footprints size={11} /> Morning Walk &amp; Nasweeha
                          </span>
                        ) : getSessionKind(s) === "mentor_activity" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-lime-200 bg-lime-50 px-2.5 py-0.5 text-[11px] font-bold text-lime-800 whitespace-nowrap">
                            <Users size={11} /> Ground / Activity (Mentors)
                          </span>
                        ) : s.is_joint ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 whitespace-nowrap">
                            <Users size={11} /> Joint Session
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-mint-soft px-2.5 py-0.5 text-[11px] font-bold text-forest whitespace-nowrap">
                            <Layers size={11} />{" "}
                            {teachingConfig.sessionModes?.[s.id] === "classroom"
                              ? `Classrooms (${teachingConfig.classrooms.length} Mixed)`
                              : `All Teams (${linked.length || teams.length})`}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                            getSessionKind(s) === "counter_staff" ||
                            getSessionKind(s) === "exam_halls"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : getSessionKind(s) === "viva_desks"
                              ? "border-amber-200 bg-amber-50 text-amber-800"
                              : getSessionKind(s) === "parents_only"
                              ? "border-purple-200 bg-purple-50 text-purple-700"
                              : s.attendance_required !== false
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-slate-200 bg-slate-100 text-slate-500"
                          }`}
                        >
                          {getSessionKind(s) === "counter_staff"
                            ? "All Students · Pre-Teaming"
                            : getSessionKind(s) === "exam_halls"
                            ? "Invigilator Hall Attendance"
                            : getSessionKind(s) === "viva_desks"
                            ? "Desk Judges Marks"
                            : getSessionKind(s) === "parents_only"
                            ? "No Student Attendance"
                            : s.attendance_required !== false
                            ? "Attendance Required"
                            : "No Attendance"}
                        </span>
                        {getSessionKind(s) === "joint" &&
                          s.attendance_required !== false &&
                          linked.some((p) => p.allow_team_mentor) && (
                            <span className="inline-flex items-center rounded-full border border-lime-200 bg-lime-50 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-lime-800">
                              Mentors Take Own Team
                            </span>
                          )}
                      </div>
                    </td>
                    <td className="text-xs text-slate-700 uppercase">
                      {getSessionKind(s) === "counter_staff" ? (
                        <span className="font-medium">{s.venue || "Registration Counter"}</span>
                      ) : getSessionKind(s) === "viva_desks" ? (
                        <span className="font-medium">{s.venue || `${vivaDesks.length || 6} Viva Desks`}</span>
                      ) : getSessionKind(s) === "exam_halls" ? (
                        <span className="font-medium">{s.venue || "Exam Halls"}</span>
                      ) : getSessionKind(s) === "parents_only" ||
                        getSessionKind(s) === "students_and_parents" ? (
                        <span className="font-medium">{s.venue || "—"}</span>
                      ) : getSessionKind(s) === "non_teaching" ? (
                        <span className="font-medium">{s.venue || "All Areas"}</span>
                      ) : getSessionKind(s) === "morning_walk" ? (
                        <div>
                          <div className="font-semibold text-slate-900">
                            {parseWalkRoute(s.venue).from} → {parseWalkRoute(s.venue).to || "Select place"}
                          </div>
                          {parseWalkNotes(s.notes).hasNasweeha && (
                            <div className="text-[11px] font-medium text-orange-700">
                              + Small Nasweeha
                              {parseWalkNotes(s.notes).nasweehaTopic
                                ? `: ${parseWalkNotes(s.notes).nasweehaTopic}`
                                : ""}
                            </div>
                          )}
                        </div>
                      ) : s.is_joint ? (
                        <span className="font-medium">{s.venue || "—"}</span>
                      ) : (
                        <span className="text-slate-400 italic">
                          Set per team in Periods
                        </span>
                      )}
                    </td>
                    <td className="text-xs text-slate-700 uppercase">
                      {getSessionKind(s) === "counter_staff" ? (
                        <div>
                          <div className="font-bold text-teal-800">
                            {s.lead_name && s.lead_name !== "Counter Staff"
                              ? `Counter Staff · ${s.lead_name}`
                              : "Counter Staff"}
                          </div>
                          <div className="text-[11px] text-slate-500 normal-case">
                            For all arriving students (no team/teacher period)
                          </div>
                        </div>
                      ) : getSessionKind(s) === "viva_desks" ? (
                        <div className="space-y-0.5">
                          <div className="font-bold text-amber-900">
                            {vivaDesks.length || 6} Viva Desks · 2 Judges/Desk
                          </div>
                          <div className="flex items-center gap-2 text-[11px] normal-case">
                            <span className="text-slate-500">
                              {vivaDesks.filter((d) => d.desk_user_id).length}/{vivaDesks.length || 6} accounts linked
                            </span>
                            {canOpenExams && (
                              <Link
                                href="/exams?tab=desks"
                                className="font-semibold text-forest hover:underline whitespace-nowrap"
                              >
                                Manage Desks →
                              </Link>
                            )}
                          </div>
                        </div>
                      ) : getSessionKind(s) === "exam_halls" ? (
                        <div className="space-y-0.5">
                          <div className="font-bold text-indigo-900">
                            Exam Hall Invigilators ({examHalls.length} Hall{examHalls.length === 1 ? "" : "s"})
                          </div>
                          <div className="flex items-center gap-2 text-[11px] normal-case">
                            <span className="text-slate-500">
                              Hall-wise attendance by assigned Invigilator
                            </span>
                            {canOpenExams && (
                              <Link
                                href="/exams?tab=halls"
                                className="font-semibold text-forest hover:underline whitespace-nowrap"
                              >
                                Manage Halls →
                              </Link>
                            )}
                          </div>
                        </div>
                      ) : getSessionKind(s) === "parents_only" ? (
                        <div>
                          <div className="font-bold text-purple-900">
                            {s.lead_name || "Orientation Team"}
                          </div>
                          <div className="text-[11px] text-slate-500 normal-case">
                            Parents only — no student attendance
                          </div>
                        </div>
                      ) : getSessionKind(s) === "students_and_parents" ? (
                        <div>
                          <div className="font-semibold text-cyan-900">
                            {s.lead_name || "Camp Leadership"}
                          </div>
                          <div className="text-[11px] text-slate-500 normal-case">
                            For both Students &amp; Parents
                          </div>
                        </div>
                      ) : getSessionKind(s) === "non_teaching" ? (
                        s.lead_name ? (
                          <div>
                            <div className="font-semibold text-forest">{s.lead_name}</div>
                            <div className="text-[11px] text-slate-400">Monitoring Teacher(s)</div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Non-teaching block</span>
                        )
                      ) : getSessionKind(s) === "morning_walk" ? (
                        <div>
                          <div className="font-bold text-forest">
                            {s.lead_name || "Assign Usthad"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Daily Usthad · Walk &amp; Nasweeha
                          </div>
                        </div>
                      ) : getSessionKind(s) === "mentor_activity" ? (
                        <div>
                          <div className="font-bold text-forest">
                            Team Mentors (Own Team Only)
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {s.lead_name && s.lead_name !== "Team Mentors"
                              ? `Lead: ${s.lead_name}`
                              : "Each mentor marks their team at joint venue"}
                          </div>
                        </div>
                      ) : s.is_joint ? (
                        <div>
                          <div className="font-medium">{s.lead_name || "Unassigned"}</div>
                          {s.attendance_required !== false &&
                            linked.some((p) => p.allow_team_mentor) && (
                              <div className="text-[11px] font-semibold text-lime-800">
                                Attendance Duty: Own Team Mentors
                              </div>
                            )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-slate-600">
                            <strong>{assignedCount}</strong>/{linked.length || teams.length} configured
                          </span>
                          {canManagePeriods && (
                            <Link
                              href="/attendance?tab=periods"
                              className="font-semibold text-forest hover:underline whitespace-nowrap"
                            >
                              Edit in Periods →
                            </Link>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="sticky right-0 z-10 bg-white whitespace-nowrap shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]">
                      <div className="flex items-center justify-end gap-1">
                        {canCreate && getSessionKind(s) === "morning_walk" && (
                          <button
                            type="button"
                            title="Plan Next Day Walk (same route start, new place & Usthad)"
                            onClick={() => openCloneWalkNextDay(s)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-orange-50 hover:text-orange-700"
                          >
                            <CopyPlus size={15} />
                          </button>
                        )}
                        <button
                          type="button"
                          title="View details"
                          onClick={() => setViewingSession(s)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-mint-soft hover:text-forest"
                        >
                          <Eye size={15} />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            title="Edit session"
                            onClick={() => openEditModal(s)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            title="Delete session"
                            onClick={() => setDeleteTarget(s)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!filteredSessions.length && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-slate-400">
                    {loading ? "Loading programme schedule..." : "No matching sessions found."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          page={schedulePage}
          pageSize={schedulePageSize}
          totalItems={scheduleTotalItems}
          onPageChange={setSchedulePage}
          onPageSizeChange={setSchedulePageSize}
        />
      </div>

      {/* Add / Edit Session Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveSession}
            className="card my-auto w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingSession ? "Edit Programme Session" : "Add Programme Session"}
                </h2>
                <p className="text-xs text-slate-500">
                  Choose Team-wise Class, Joint Session, Counter Staff (Pre-Teaming), or Break
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <label className="block text-xs font-semibold text-slate-700">
                Session Title <span className="text-red-500">*</span>
                <input
                  required
                  className="input mt-1.5"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Morning Period 1 / Keynote Session"
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Date <span className="text-red-500">*</span>
                  <input
                    type="date"
                    required
                    className="input mt-1.5"
                    value={sessionDate}
                    onChange={(e) => setSessionDate(e.target.value)}
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Start Time <span className="text-red-500">*</span>
                  <input
                    type="time"
                    required
                    className="input mt-1.5"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  End Time <span className="text-red-500">*</span>
                  <input
                    type="time"
                    required
                    className="input mt-1.5"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                  />
                </label>
              </div>

              {isOvernightRange(startTime, endTime) && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-900">
                  Overnight Schedule (+1 Day): Starts <strong>{sessionDate}</strong> at{" "}
                  <strong>{startTime}</strong> → Ends next morning{" "}
                  <strong>{addDaysIso(sessionDate, 1)}</strong> at <strong>{endTime}</strong>.
                </div>
              )}

              {/* Session Type Selector (Team-wise vs Joint vs Counter Staff vs Non-Teaching) */}
              <div className="rounded-2xl border border-[#dce4df] bg-[#f8faf9] p-4 space-y-3">
                <div className="text-xs font-bold text-slate-900">Session Type</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    {
                      key: "team" as const,
                      label: "Team-wise Class",
                      desc: "Per-team teacher, subject & venue",
                    },
                    {
                      key: "joint" as const,
                      label: "Joint Session",
                      desc: "1 shared venue & teacher(s)",
                    },
                    {
                      key: "students_and_parents" as const,
                      label: "Students & Parents",
                      desc: "Joint event for students & parents (no attendance)",
                    },
                    {
                      key: "parents_only" as const,
                      label: "Parents Only",
                      desc: "Orientation/session exclusively for parents (no students)",
                    },
                    {
                      key: "exam_halls" as const,
                      label: "Final Exam (Exam Halls)",
                      desc: "Held at Exam Halls · Invigilator takes hall attendance",
                    },
                    {
                      key: "viva_desks" as const,
                      label: "Viva (6 Desks)",
                      desc: "Held in 6 Viva Desks · 2 Judges per desk",
                    },
                    {
                      key: "mentor_activity" as const,
                      label: "Team Activity / Ground",
                      desc: "Not a class · Joint venue · Mentors mark own team",
                    },
                    {
                      key: "morning_walk" as const,
                      label: "Morning Walk & Nasweeha",
                      desc: "TGI Campus → daily place · separate Usthad(s) + Nasweeha",
                    },
                    {
                      key: "counter_staff" as const,
                      label: "Counter Staff (Pre-Teaming)",
                      desc: "Held under Counter Staff · All students before teaming",
                    },
                    {
                      key: "non_teaching" as const,
                      label: "Meal / Prayer / Sleep / Break",
                      desc: "Lunch, salah, sleeping time (overnight), break",
                    },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setSessionKind(opt.key);
                        if (opt.key === "morning_walk") {
                          if (!title.trim()) setTitle("MORNING WALK");
                          if (startTime === "09:00" && endTime === "10:00") {
                            setStartTime("06:00");
                            setEndTime("06:40");
                          }
                          if (!walkFrom.trim()) setWalkFrom(DEFAULT_WALK_FROM);
                          setHasNasweeha(true);
                          setAttendanceRequired(false);
                        } else if (opt.key === "viva_desks") {
                          if (!title.trim()) setTitle("VIVA");
                          if (!venue.trim()) setVenue("6 VIVA DESKS");
                          setAttendanceRequired(false);
                        } else if (opt.key === "exam_halls") {
                          if (!title.trim()) setTitle("FINAL EXAMINATION");
                          if (!venue.trim()) setVenue("EXAM HALLS");
                          setAttendanceRequired(true);
                        } else if (
                          opt.key === "non_teaching" ||
                          opt.key === "counter_staff" ||
                          opt.key === "parents_only" ||
                          opt.key === "students_and_parents"
                        ) {
                          setAttendanceRequired(false);
                        } else if (
                          sessionKind === "non_teaching" ||
                          sessionKind === "counter_staff" ||
                          sessionKind === "morning_walk" ||
                          sessionKind === "parents_only" ||
                          sessionKind === "students_and_parents" ||
                          sessionKind === "viva_desks"
                        ) {
                          setAttendanceRequired(true);
                        }
                      }}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        sessionKind === opt.key
                          ? "border-forest bg-mint-soft text-forest shadow-xs"
                          : "border-[#dce4df] bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div className="text-[10px] opacity-80 mt-0.5">{opt.desc}</div>
                    </button>
                  ))}
                </div>

                {sessionKind === "counter_staff" && (
                  <div className="space-y-3 pt-2 border-t border-[#e3eae6]">
                    <div className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-[11px] font-medium text-teal-800">
                      <strong>2 Registration Counters (Open Queue · Before Teaming):</strong> Only 2 counters total — each counter has 2 staffs sharing 1 login account. Any student can walk up to either counter, and arrival auto-assigns teams (up to 20 per team).
                    </div>

                    <label className="block text-xs font-semibold text-slate-700">
                      Counter / Reporting Venue <span className="text-red-500">*</span>
                      <input
                        required={sessionKind === "counter_staff"}
                        className="input mt-1.5"
                        value={venue}
                        onChange={(e) => setVenue(e.target.value)}
                        placeholder="e.g. MAIN GATE / Registration Counter"
                      />
                    </label>

                    <div className="grid gap-3 sm:grid-cols-2">
                      {editCounterDesks.map((dk, idx) => (
                        <div
                          key={dk.counter_code}
                          className="rounded-xl border border-[#dce4df] bg-white p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="rounded bg-forest px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                              {dk.counter_code}
                            </span>
                            <span className="text-[10px] font-semibold text-teal-800">
                              1 Account · 2 Staffs
                            </span>
                          </div>
                          <input
                            className="input py-1.5 text-xs font-semibold"
                            value={dk.counter_name}
                            onChange={(e) =>
                              setEditCounterDesks((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, counter_name: e.target.value } : row
                                )
                              )
                            }
                            placeholder={`Counter ${idx + 1}`}
                          />
                          <select
                            className="input py-1.5 text-xs"
                            value={dk.account_user_id || ""}
                            onChange={(e) =>
                              setEditCounterDesks((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, account_user_id: e.target.value || null }
                                    : row
                                )
                              )
                            }
                          >
                            <option value="">Shared Counter Account (optional)...</option>
                            {counterStaffCandidates.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.full_name} ({u.role === "registration" ? "Counter" : u.role.replaceAll("_", " ")})
                              </option>
                            ))}
                          </select>
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              className="input py-1.5 text-[11px]"
                              value={dk.staff_1_name || ""}
                              onChange={(e) =>
                                setEditCounterDesks((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, staff_1_name: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Staff 1 name"
                            />
                            <input
                              className="input py-1.5 text-[11px]"
                              value={dk.staff_2_name || ""}
                              onChange={(e) =>
                                setEditCounterDesks((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, staff_2_name: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Staff 2 name"
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Need other staff roles in the account picker?</span>
                      <button
                        type="button"
                        onClick={() => setShowAllCounterCandidates((v) => !v)}
                        className="font-semibold text-forest hover:underline"
                      >
                        {showAllCounterCandidates ? "Counter roles only" : "Show all staff"}
                      </button>
                    </div>

                    <label className="block text-xs font-semibold text-slate-700">
                      Counter Summary Label (optional override)
                      <input
                        className="input mt-1.5"
                        value={leadNameOverride}
                        onChange={(e) => setLeadNameOverride(e.target.value)}
                        placeholder="Auto-built from Counter 1 & Counter 2 staffs"
                      />
                    </label>
                  </div>
                )}

                {sessionKind === "non_teaching" && (
                  <div className="space-y-3 pt-2 border-t border-[#e3eae6]">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                        Quick Non-Teaching Presets (tap to fill title):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {NON_TEACHING_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setTitle(preset);
                              if (preset === "Sleeping Time" || preset === "Rest & Dorm Time") {
                                if (!venue.trim() || VENUE_QUICK_CHIPS.includes(venue.trim())) {
                                  setVenue("Assigned Dormitories");
                                }
                                if (preset === "Sleeping Time" && startTime === "09:00" && endTime === "10:00") {
                                  setStartTime("22:30");
                                  setEndTime("05:30");
                                }
                              }
                            }}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                              title === preset
                                ? "bg-forest text-white"
                                : "bg-white border border-[#dce4df] text-slate-700 hover:bg-mint-soft hover:text-forest"
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        Area / Venue (optional)
                        <input
                          className="input mt-1.5"
                          value={venue}
                          onChange={(e) => setVenue(e.target.value)}
                          placeholder="e.g. Assigned Dormitories / Dining Hall / Masjid"
                        />
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {VENUE_QUICK_CHIPS.map((vChip) => (
                          <button
                            key={vChip}
                            type="button"
                            onClick={() => setVenue(vChip)}
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold border transition ${
                              venue === vChip
                                ? "border-forest bg-mint-soft text-forest"
                                : "border-[#dce4df] bg-white text-slate-600 hover:bg-mint-soft"
                            }`}
                          >
                            {vChip}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-semibold text-slate-700">
                          Monitoring Teacher(s) — Optional ({jointTeacherIds.length} selected)
                        </span>
                        <input
                          type="text"
                          value={teacherSearch}
                          onChange={(e) => setTeacherSearch(e.target.value)}
                          placeholder="Filter teachers..."
                          className="rounded-full border border-[#d6e0da] bg-white px-3 py-1 text-[11px] outline-none w-36"
                        />
                      </div>

                      <div className="max-h-36 overflow-y-auto rounded-xl border border-[#dce4df] bg-white divide-y divide-[#eef2ef]">
                        {filteredJointTeachers.map((u) => {
                          const checked = jointTeacherIds.includes(u.id);
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => toggleJointTeacher(u.id)}
                              className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                                checked ? "bg-mint-soft text-forest font-semibold" : "hover:bg-slate-50 text-slate-700"
                              }`}
                            >
                              <span>
                                {u.full_name}{" "}
                                <span className="text-[10px] opacity-70 capitalize">
                                  ({u.role.replaceAll("_", " ")})
                                </span>
                              </span>
                              {checked && <Check size={14} className="text-forest shrink-0" />}
                            </button>
                          );
                        })}
                        {!filteredJointTeachers.length && (
                          <div className="p-3 text-center text-xs text-slate-400">
                            No matching teacher/staff accounts.
                          </div>
                        )}
                      </div>
                    </div>

                    <label className="block text-xs font-semibold text-slate-700">
                      Monitoring In-Charge Label (optional)
                      <input
                        className="input mt-1.5"
                        value={leadNameOverride}
                        onChange={(e) => setLeadNameOverride(e.target.value)}
                        placeholder="Auto-filled from selected teachers or leave blank"
                      />
                    </label>
                  </div>
                )}

                {sessionKind === "team" && (
                  <div className="space-y-3 pt-2 border-t border-[#e3eae6]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Student Grouping for this Teaching Session
                      </span>
                      <button
                        type="button"
                        onClick={() => setClassroomsOpen(true)}
                        className="text-[11px] font-bold text-forest hover:underline"
                      >
                        Manage {teachingConfig.classrooms.length} Classrooms &amp; Mix Students →
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setTeamGroupingMode("team")}
                        className={`rounded-xl border px-3 py-2.5 text-left transition ${
                          teamGroupingMode === "team"
                            ? "border-forest bg-mint-soft/70 text-forest ring-1 ring-forest/20"
                            : "border-[#dce4df] bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <div className="text-xs font-bold uppercase">
                          Camp Teams ({teams.length} Teams)
                        </div>
                        <div className="text-[10px] opacity-80 mt-0.5">
                          Each team has its own period, teacher &amp; venue
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTeamGroupingMode("classroom")}
                        className={`rounded-xl border px-3 py-2.5 text-left transition ${
                          teamGroupingMode === "classroom"
                            ? "border-forest bg-mint-soft/70 text-forest ring-1 ring-forest/20"
                            : "border-[#dce4df] bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <div className="text-xs font-bold uppercase">
                          Mixed Classrooms ({teachingConfig.classrooms.length} Classes)
                        </div>
                        <div className="text-[10px] opacity-80 mt-0.5">
                          Mixes teams equally across {teachingConfig.classrooms.length} classrooms; Teacher marks classroom attendance
                        </div>
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {teamGroupingMode === "classroom"
                        ? `Creates ${teachingConfig.classrooms.length} Classroom period(s) using your Mixed Classrooms roster. Assign Teacher & Venue per classroom in Teaching Classrooms or Periods.`
                        : `Creates ${teams.length} Team period(s) — set each team's Teacher, Subject, and Venue in Periods & Teachers.`}
                    </div>
                  </div>
                )}

                {sessionKind === "morning_walk" && (
                  <div className="space-y-3 pt-2 border-t border-[#e3eae6]">
                    <div className="rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-[11px] font-medium text-orange-900">
                      <strong>Daily Morning Walk &amp; Short Nasweeha:</strong> Set this day&apos;s destination from <strong>{DEFAULT_WALK_FROM}</strong> and select the esteemed <strong>Usthad(s)</strong> leading the walk &amp; Nasweeha on <strong>{sessionDate}</strong>.
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-xs font-semibold text-slate-700">
                        From Campus / Start
                        <input
                          className="input mt-1.5"
                          value={walkFrom}
                          onChange={(e) => setWalkFrom(e.target.value)}
                          placeholder={DEFAULT_WALK_FROM}
                        />
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">
                        Selected Destination / Place (Day&apos;s Route){" "}
                        <span className="text-red-500">*</span>
                        <input
                          required={sessionKind === "morning_walk"}
                          className="input mt-1.5"
                          value={walkTo}
                          onChange={(e) => setWalkTo(e.target.value)}
                          placeholder="Enter destination (changes each day)..."
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {walkPlaceSuggestions.map((pChip) => (
                        <button
                          key={pChip}
                          type="button"
                          onClick={() => setWalkTo(pChip)}
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold border transition ${
                            walkTo === pChip
                              ? "border-forest bg-mint-soft text-forest"
                              : "border-[#dce4df] bg-white text-slate-600 hover:bg-mint-soft"
                          }`}
                        >
                          → {pChip}
                        </button>
                      ))}
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-semibold text-slate-700">
                          Esteemed Usthad(s) for {sessionDate} ({jointTeacherIds.length} selected)
                        </span>
                        <input
                          type="text"
                          value={teacherSearch}
                          onChange={(e) => setTeacherSearch(e.target.value)}
                          placeholder="Search Usthad / staff..."
                          className="rounded-full border border-[#d6e0da] bg-white px-3 py-1 text-[11px] outline-none w-40"
                        />
                      </div>

                      <div className="max-h-36 overflow-y-auto rounded-xl border border-[#dce4df] bg-white divide-y divide-[#eef2ef]">
                        {filteredJointTeachers.map((u) => {
                          const checked = jointTeacherIds.includes(u.id);
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => toggleJointTeacher(u.id)}
                              className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                                checked ? "bg-mint-soft text-forest font-semibold" : "hover:bg-slate-50 text-slate-700"
                              }`}
                            >
                              <span>
                                {u.full_name}{" "}
                                <span className="text-[10px] opacity-70 capitalize">
                                  ({u.role.replaceAll("_", " ")})
                                </span>
                              </span>
                              {checked && <Check size={14} className="text-forest shrink-0" />}
                            </button>
                          );
                        })}
                        {!filteredJointTeachers.length && (
                          <div className="p-3 text-center text-xs text-slate-400">
                            No matching Usthad / staff accounts.
                          </div>
                        )}
                      </div>
                    </div>

                    <label className="block text-xs font-semibold text-slate-700">
                      Usthad Name(s) Display / Guest Usthad
                      <input
                        className="input mt-1.5"
                        value={leadNameOverride}
                        onChange={(e) => setLeadNameOverride(e.target.value)}
                        placeholder="Auto-filled from selected Usthad(s) or type guest Usthad name"
                      />
                    </label>

                    <div className="rounded-xl border border-[#dce4df] bg-white p-3 space-y-2">
                      <label className="flex items-center gap-2.5 cursor-pointer text-xs font-bold text-slate-800">
                        <input
                          type="checkbox"
                          checked={hasNasweeha}
                          onChange={(e) => setHasNasweeha(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 accent-forest"
                        />
                        Includes Small Nasweeha after the Walk
                      </label>
                      {hasNasweeha && (
                        <input
                          className="input py-1.5 text-xs"
                          value={nasweehaTopic}
                          onChange={(e) => setNasweehaTopic(e.target.value)}
                          placeholder="Optional Nasweeha topic / speaker (e.g. Morning Adab by Usthad...)"
                        />
                      )}
                    </div>
                  </div>
                )}

                {sessionKind === "mentor_activity" && (
                  <div className="space-y-3 pt-2 border-t border-[#e3eae6]">
                    <div className="rounded-xl border border-lime-200 bg-lime-50 px-3.5 py-2.5 text-[11px] font-medium text-lime-900">
                      <strong>Not a Class (Ground / Activity Session):</strong> Held at a shared{" "}
                      <strong>Joint Venue</strong> (you can update it here anytime). Each{" "}
                      <strong>Team Mentor</strong> automatically gets this in their schedule and marks attendance <strong>only for their own team</strong>.
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        Joint Venue / Ground <span className="text-red-500">*</span>
                        <input
                          required={sessionKind === "mentor_activity"}
                          className="input mt-1.5"
                          value={venue}
                          onChange={(e) => setVenue(e.target.value)}
                          placeholder="e.g. TGI GROUND CHOUMINI (changeable anytime)"
                        />
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {["TGI MAIN CAMPUS LIBRARY HALL", "TGI GROUND CHOUMINI", "Main Auditorium", "Campus Ground"].map((vChip) => (
                          <button
                            key={vChip}
                            type="button"
                            onClick={() => setVenue(vChip)}
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold border transition ${
                              venue === vChip
                                ? "border-forest bg-mint-soft text-forest"
                                : "border-[#dce4df] bg-white text-slate-600 hover:bg-mint-soft"
                            }`}
                          >
                            {vChip}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-semibold text-slate-700">
                          Optional Coordinator / Lead ({jointTeacherIds.length} selected)
                        </span>
                        <input
                          type="text"
                          value={teacherSearch}
                          onChange={(e) => setTeacherSearch(e.target.value)}
                          placeholder="Filter staff..."
                          className="rounded-full border border-[#d6e0da] bg-white px-3 py-1 text-[11px] outline-none w-36"
                        />
                      </div>

                      <div className="max-h-32 overflow-y-auto rounded-xl border border-[#dce4df] bg-white divide-y divide-[#eef2ef]">
                        {filteredJointTeachers.map((u) => {
                          const checked = jointTeacherIds.includes(u.id);
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => toggleJointTeacher(u.id)}
                              className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                                checked ? "bg-mint-soft text-forest font-semibold" : "hover:bg-slate-50 text-slate-700"
                              }`}
                            >
                              <span>
                                {u.full_name}{" "}
                                <span className="text-[10px] opacity-70 capitalize">
                                  ({u.role.replaceAll("_", " ")})
                                </span>
                              </span>
                              {checked && <Check size={14} className="text-forest shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className="block text-xs font-semibold text-slate-700">
                      Duty Label (defaults to Team Mentors)
                      <input
                        className="input mt-1.5"
                        value={leadNameOverride}
                        onChange={(e) => setLeadNameOverride(e.target.value)}
                        placeholder="Team Mentors"
                      />
                    </label>
                  </div>
                )}

                {(sessionKind === "joint" ||
                  sessionKind === "parents_only" ||
                  sessionKind === "students_and_parents") && (
                  <div className="space-y-3 pt-2 border-t border-[#e3eae6]">
                    {sessionKind === "parents_only" && (
                      <div className="rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2.5 text-[11px] font-medium text-purple-900">
                        <strong>Parents Only Session:</strong> Exclusively for parents — students do not attend and no student attendance period is created.
                      </div>
                    )}
                    {sessionKind === "students_and_parents" && (
                      <div className="rounded-xl border border-cyan-200 bg-cyan-50 px-3.5 py-2.5 text-[11px] font-medium text-cyan-900">
                        <strong>Students &amp; Parents Joint Event:</strong> Both students and parents attend together (no student attendance required by default).
                      </div>
                    )}
                    <label className="block text-xs font-semibold text-slate-700">
                      Venue <span className="text-red-500">*</span>
                      <input
                        required={
                          sessionKind === "joint" ||
                          sessionKind === "parents_only" ||
                          sessionKind === "students_and_parents"
                        }
                        className="input mt-1.5"
                        value={venue}
                        onChange={(e) => setVenue(e.target.value)}
                        placeholder="e.g. TGI MAIN CAMPUS LIBRARY HALL"
                      />
                    </label>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-semibold text-slate-700">
                          {sessionKind === "parents_only" ||
                          sessionKind === "students_and_parents"
                            ? `Assigned Speaker(s) / Lead (${jointTeacherIds.length} selected)`
                            : `Assigned Teacher(s) for Joint Session (${jointTeacherIds.length} selected)`}
                        </span>
                        <input
                          type="text"
                          value={teacherSearch}
                          onChange={(e) => setTeacherSearch(e.target.value)}
                          placeholder="Filter teachers..."
                          className="rounded-full border border-[#d6e0da] bg-white px-3 py-1 text-[11px] outline-none w-40"
                        />
                      </div>

                      <div className="max-h-40 overflow-y-auto rounded-xl border border-[#dce4df] bg-white divide-y divide-[#eef2ef]">
                        {filteredJointTeachers.map((u) => {
                          const checked = jointTeacherIds.includes(u.id);
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => toggleJointTeacher(u.id)}
                              className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                                checked ? "bg-mint-soft text-forest font-semibold" : "hover:bg-slate-50 text-slate-700"
                              }`}
                            >
                              <span>
                                {u.full_name}{" "}
                                <span className="text-[10px] opacity-70 capitalize">
                                  ({u.role.replaceAll("_", " ")})
                                </span>
                              </span>
                              {checked && <Check size={14} className="text-forest shrink-0" />}
                            </button>
                          );
                        })}
                        {!filteredJointTeachers.length && (
                          <div className="p-3 text-center text-xs text-slate-400">
                            No matching teacher/staff accounts.
                          </div>
                        )}
                      </div>
                    </div>

                    <label className="block text-xs font-semibold text-slate-700">
                      Facilitator / Display Label (auto-filled or custom)
                      <input
                        className="input mt-1.5"
                        value={leadNameOverride}
                        onChange={(e) => setLeadNameOverride(e.target.value)}
                        placeholder="Auto-filled from selected teachers or type speaker/team label"
                      />
                    </label>
                  </div>
                )}

                {sessionKind === "exam_halls" && (
                  <div className="space-y-3 pt-2 border-t border-[#e3eae6]">
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-[11px] font-medium text-indigo-900">
                      <strong>Final Exam in Exam Halls ({examHalls.length} Hall{examHalls.length === 1 ? "" : "s"}):</strong> Attendance is marked per hall ONLY by the Invigilator assigned to that Exam Hall in{" "}
                      <strong>Final Exams &amp; Viva → Exam Halls</strong> (not in general team periods).
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-xs font-semibold text-slate-700">
                        Venue Display Label
                        <input
                          className="input mt-1.5"
                          value={venue}
                          onChange={(e) => setVenue(e.target.value)}
                          placeholder="EXAM HALLS"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">
                        Conducted By Label
                        <input
                          className="input mt-1.5"
                          value={leadNameOverride}
                          onChange={(e) => setLeadNameOverride(e.target.value)}
                          placeholder="EXAM HALL INVIGILATORS"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {sessionKind === "viva_desks" && (
                  <div className="space-y-3 pt-2 border-t border-[#e3eae6]">
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] font-medium text-amber-950">
                      <strong>Viva across {vivaDesks.length || 6} Desks:</strong> Each desk has 2 judges and its own Desk Account in{" "}
                      <strong>Final Exams &amp; Viva → Viva Desks</strong>. Students are assigned to each desk (no per-team class period needed).
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-xs font-semibold text-slate-700">
                        Venue Display Label
                        <input
                          className="input mt-1.5"
                          value={venue}
                          onChange={(e) => setVenue(e.target.value)}
                          placeholder="6 VIVA DESKS"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">
                        Panel / Judges Label
                        <input
                          className="input mt-1.5"
                          value={leadNameOverride}
                          onChange={(e) => setLeadNameOverride(e.target.value)}
                          placeholder="VIVA DESK JUDGES (6 DESKS)"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Attendance Needed Toggle */}
              {sessionKind === "counter_staff" ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
                  <div className="font-bold text-emerald-900">
                    Arrival &amp; Fee Counter Check-In (Before Teaming)
                  </div>
                  <div className="text-[11px] text-emerald-800 mt-0.5">
                    Counter Staff mark arriving students for this session on the Arrival &amp; Fee Counter page — not in teacher/team attendance.
                  </div>
                </div>
              ) : sessionKind === "parents_only" ? (
                <div className="rounded-2xl border border-purple-200 bg-purple-50/70 p-4 text-xs">
                  <div className="font-bold text-purple-900">
                    Parents Only Session — No Student Attendance
                  </div>
                  <div className="text-[11px] text-purple-800 mt-0.5">
                    This session is exclusively for parents, so student attendance is turned off automatically.
                  </div>
                </div>
              ) : sessionKind === "viva_desks" ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs">
                  <div className="font-bold text-amber-950">
                    6 Viva Desks Evaluation (Managed in Final Exams &amp; Viva)
                  </div>
                  <div className="text-[11px] text-amber-900 mt-0.5">
                    Each Desk Account enters Viva marks (Judge 1 &amp; Judge 2) directly for students assigned to their desk on the Viva Marks tab.
                  </div>
                </div>
              ) : sessionKind === "exam_halls" ? (
                <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs">
                  <div className="font-bold text-indigo-950">
                    Hall-Wise Invigilator Attendance
                  </div>
                  <div className="text-[11px] text-indigo-900 mt-0.5">
                    Each Hall&apos;s assigned Invigilator marks attendance ONLY for the students seated in their Exam Hall on the Final Exams &amp; Viva page.
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#dce4df] bg-[#f8faf9] p-4 space-y-3">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={attendanceRequired}
                      onChange={(e) => setAttendanceRequired(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-forest"
                    />
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Attendance Needed for this Session
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {attendanceRequired
                          ? sessionKind === "mentor_activity"
                            ? isOvernightRange(startTime, endTime)
                              ? `Enabled — each Team Mentor marks attendance ONLY for their own team from ${formatDateDmy(sessionDate)} ${formatTime12h(startTime)} through ${formatDateDmy(addDaysIso(sessionDate, 1))} ${formatTime12h(endTime)} IST.`
                              : `Enabled — each Team Mentor marks attendance ONLY for their own team during ${formatTime12h(startTime)}–${formatTime12h(endTime)} IST on ${formatDateDmy(sessionDate)}.`
                            : sessionKind === "joint" && jointMentorAttendance
                            ? `Enabled — Joint session attendance duty is assigned to Own Team Mentors (each mentor marks ONLY their own team during ${formatTime12h(startTime)}–${formatTime12h(endTime)} IST on ${formatDateDmy(sessionDate)}).`
                            : isOvernightRange(startTime, endTime)
                            ? `Enabled — assigned teacher(s) can mark attendance ONLY for their team students from ${formatDateDmy(sessionDate)} ${formatTime12h(startTime)} through ${formatDateDmy(addDaysIso(sessionDate, 1))} ${formatTime12h(endTime)} IST.`
                            : `Enabled — assigned teacher(s) can mark attendance ONLY for their team students and ONLY during ${formatTime12h(startTime)}–${formatTime12h(endTime)} IST on ${formatDateDmy(sessionDate)}.`
                          : "Unchecked — schedule entry only; teachers will not take attendance for this session."}
                      </div>
                    </div>
                  </label>

                  {sessionKind === "joint" && attendanceRequired && (
                    <label className="flex items-start gap-3 rounded-xl border border-lime-200 bg-lime-50/70 p-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={jointMentorAttendance}
                        onChange={(e) => setJointMentorAttendance(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-forest"
                      />
                      <div>
                        <div className="text-xs font-bold text-lime-950">
                          Assign Attendance Duty to Own Team Mentors
                        </div>
                        <div className="text-[11px] text-lime-900 mt-0.5">
                          When checked, every <strong>Team Mentor</strong> receives this joint session in <strong>My Duties &amp; Classes</strong> &amp; <strong>Attendance</strong> and marks attendance for <strong>only their own team</strong> inside the hall/venue.
                        </div>
                      </div>
                    </label>
                  )}
                </div>
              )}

              <label className="block text-xs font-semibold text-slate-700">
                Session Notes (optional)
                <textarea
                  rows={2}
                  className="input mt-1.5"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional instructions or description"
                />
              </label>
            </div>

            <div className="flex flex-wrap shrink-0 items-center justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </button>
              {sessionKind === "morning_walk" && !editingSession && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => persistSession(true)}
                  className="btn-secondary border-orange-300 text-orange-800 hover:bg-orange-50"
                >
                  <CopyPlus size={14} /> Save &amp; Add Next Day
                </button>
              )}
              <button type="submit" disabled={saving} className="btn">
                {saving
                  ? "Saving & Syncing..."
                  : editingSession
                  ? "Save Changes"
                  : sessionKind === "morning_walk"
                  ? "Save Morning Walk"
                  : "Create Session"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* View Detail Drawer */}
      {viewingSession && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm">
          <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  Session Overview
                </div>
                <h2 className="mt-0.5 text-lg font-bold text-slate-900">
                  {viewingSession.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setViewingSession(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-3">
              <div className="rounded-xl border border-[#edf2ef] bg-[#f9fbfa] p-4 text-xs space-y-2">
                <div className="flex items-center gap-2 text-slate-700 font-semibold">
                  <Calendar size={14} className="text-forest" />
                  {isOvernightRange(viewingSession.start_time, viewingSession.end_time)
                    ? `${formatDateDmy(viewingSession.session_date)} ${fmtTime(viewingSession.start_time)} → ${formatDateDmy(addDaysIso(viewingSession.session_date, 1))} ${fmtTime(viewingSession.end_time)} (Overnight)`
                    : `${formatDateDmy(viewingSession.session_date)} · ${fmtTime(viewingSession.start_time)}–${fmtTime(viewingSession.end_time)}`}
                </div>
                <div>
                  Mode:{" "}
                  <strong>
                    {getSessionKind(viewingSession) === "counter_staff"
                      ? "Counter Staff Session — All Students (Before Teaming)"
                      : getSessionKind(viewingSession) === "viva_desks"
                      ? `Viva Voce (${vivaDesks.length || 6} Desks · 2 Judges/Desk)`
                      : getSessionKind(viewingSession) === "exam_halls"
                      ? "Final Written Examination (Held at Exam Halls)"
                      : getSessionKind(viewingSession) === "parents_only"
                      ? "Parents Only Session (No Student Attendance)"
                      : getSessionKind(viewingSession) === "students_and_parents"
                      ? "Joint Session — Students & Parents"
                      : getSessionKind(viewingSession) === "non_teaching"
                      ? "Non-Teaching Schedule Block (Meal / Prayer / Break)"
                      : getSessionKind(viewingSession) === "morning_walk"
                      ? "Morning Walk & Short Nasweeha (Daily Route & Usthad)"
                      : getSessionKind(viewingSession) === "mentor_activity"
                      ? "Team Activity / Ground (Joint Venue · Team Mentors Take Own-Team Attendance)"
                      : viewingSession.is_joint
                      ? "Joint Session (Single Venue & Teacher(s))"
                      : "Team-wise Session (Per-Team Subject, Teacher & Venue)"}
                  </strong>
                </div>
                {getSessionKind(viewingSession) === "counter_staff" && (
                  <>
                    <div className="flex items-center gap-1.5">
                      <MapPin size={13} className="text-slate-500" />
                      Venue: <strong>{viewingSession.venue || "Registration Counter"}</strong>
                    </div>
                    <div>
                      Held Under:{" "}
                      <strong className="text-teal-800">
                        {viewingSession.lead_name && viewingSession.lead_name !== "Counter Staff"
                          ? `Counter Staff (${viewingSession.lead_name})`
                          : "Counter Staff (Before Teaming)"}
                      </strong>
                    </div>
                  </>
                )}
                {getSessionKind(viewingSession) === "non_teaching" && (
                  <>
                    <div className="flex items-center gap-1.5">
                      <MapPin size={13} className="text-slate-500" />
                      Venue: <strong>{viewingSession.venue || "All Areas"}</strong>
                    </div>
                    {viewingSession.lead_name && (
                      <div>
                        Monitoring Teacher(s):{" "}
                        <strong className="text-forest">{viewingSession.lead_name}</strong>
                      </div>
                    )}
                  </>
                )}
                {getSessionKind(viewingSession) === "morning_walk" && (
                  <>
                    <div className="flex items-center gap-1.5">
                      <MapPin size={13} className="text-slate-500" />
                      Route:{" "}
                      <strong>
                        {parseWalkRoute(viewingSession.venue).from} →{" "}
                        {parseWalkRoute(viewingSession.venue).to || "Select place"}
                      </strong>
                    </div>
                    <div>
                      Esteemed Usthad(s):{" "}
                      <strong className="text-forest">
                        {viewingSession.lead_name || "Not assigned yet"}
                      </strong>
                    </div>
                    {parseWalkNotes(viewingSession.notes).hasNasweeha && (
                      <div className="text-orange-800 font-semibold">
                        Short Nasweeha after walk
                        {parseWalkNotes(viewingSession.notes).nasweehaTopic
                          ? ` — ${parseWalkNotes(viewingSession.notes).nasweehaTopic}`
                          : ""}
                      </div>
                    )}
                  </>
                )}
                {getSessionKind(viewingSession) === "mentor_activity" && (
                  <>
                    <div className="flex items-center gap-1.5">
                      <MapPin size={13} className="text-slate-500" />
                      Joint Venue: <strong>{viewingSession.venue || "Not set"}</strong>
                    </div>
                    <div>
                      Attendance By:{" "}
                      <strong className="text-forest">
                        Team Mentors (Each Mentor Marks Own Team Only)
                      </strong>
                    </div>
                  </>
                )}
                {(getSessionKind(viewingSession) === "joint" ||
                  getSessionKind(viewingSession) === "parents_only" ||
                  getSessionKind(viewingSession) === "students_and_parents") && (
                  <>
                    <div className="flex items-center gap-1.5">
                      <MapPin size={13} className="text-slate-500" />
                      Venue: <strong>{viewingSession.venue || "—"}</strong>
                    </div>
                    <div>
                      Conducted By: <strong>{viewingSession.lead_name || "—"}</strong>
                    </div>
                  </>
                )}
                {(getSessionKind(viewingSession) === "viva_desks" ||
                  getSessionKind(viewingSession) === "exam_halls") && (
                  <>
                    <div className="flex items-center gap-1.5">
                      <MapPin size={13} className="text-slate-500" />
                      Venue: <strong>{viewingSession.venue || "—"}</strong>
                    </div>
                    <div>
                      In Charge: <strong>{viewingSession.lead_name || "—"}</strong>
                    </div>
                  </>
                )}
                {viewingSession.notes && (
                  <div className="pt-1 text-slate-600">{viewingSession.notes}</div>
                )}
              </div>

              {getSessionKind(viewingSession) === "viva_desks" ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 space-y-1">
                    <div className="font-bold">
                      Held in {vivaDesks.length || 6} Viva Desks (2 Judges per Desk)
                    </div>
                    <p>
                      Each Viva Desk has its own Judge Desk account and assigned student list in Final Exams &amp; Viva. Judges enter scores directly for students allotted to their desk.
                    </p>
                  </div>
                  <div className="space-y-2">
                    {vivaDesks.map((dk) => {
                      const acc = dk.desk_user_id ? userMap.get(dk.desk_user_id) : null;
                      const judges = [dk.judge_1_name, dk.judge_2_name].filter(Boolean).join(" & ");
                      return (
                        <div
                          key={dk.id}
                          className="rounded-xl border border-[#e8eeea] bg-white px-4 py-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">
                              {dk.desk_code} · {dk.desk_name}
                            </span>
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              {dk.room_location || "Location TBA"}
                            </span>
                          </div>
                          <div className="text-slate-600">
                            Judges (2): <strong className="text-slate-900">{judges || "Assign in Viva Desks"}</strong>
                          </div>
                          <div className="text-slate-500">
                            Desk Login: <strong>{acc ? `${acc.full_name} (${acc.email || ""})` : "Not linked yet"}</strong>
                          </div>
                        </div>
                      );
                    })}
                    {!vivaDesks.length && (
                      <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                        No Viva Desks configured yet. Open Final Exams &amp; Viva → Viva Desks to add your 6 desks.
                      </div>
                    )}
                  </div>
                </div>
              ) : getSessionKind(viewingSession) === "exam_halls" ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-xs text-indigo-950 space-y-1">
                    <div className="font-bold">
                      Exam Halls Seating &amp; Invigilator Hall Attendance
                    </div>
                    <p>
                      Exam Hall seating (benches &amp; seats) and hall attendance are managed in Final Exams &amp; Viva. Each assigned Invigilator views and marks attendance only for students in their hall.
                    </p>
                  </div>
                  <div className="space-y-2">
                    {examHalls.map((h) => (
                      <div
                        key={h.id}
                        className="rounded-xl border border-[#e8eeea] bg-white px-4 py-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">
                            {h.hall_code} · {h.hall_name}
                          </span>
                          <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[10px] font-bold text-forest">
                            Cap: {h.capacity ?? "—"}
                          </span>
                        </div>
                        <div className="text-slate-600">
                          Invigilator: <strong className="text-slate-900">{h.invigilator_name || "Unassigned"}</strong>
                        </div>
                      </div>
                    ))}
                    {!examHalls.length && (
                      <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                        No Exam Halls created yet. Open Final Exams &amp; Viva → Exam Halls to set up halls, benches, and invigilators.
                      </div>
                    )}
                  </div>
                </div>
              ) : getSessionKind(viewingSession) === "parents_only" ||
                (getSessionKind(viewingSession) === "students_and_parents" &&
                  viewingSession.attendance_required === false) ? (
                <div className="rounded-xl border border-[#e8eeea] bg-[#f9fbfa] p-4 text-xs text-slate-600">
                  {getSessionKind(viewingSession) === "parents_only"
                    ? "Exclusively for Parents — students do not attend and no student attendance register is required."
                    : "Combined event for Students & Parents — attendance is disabled for this session."}
                </div>
              ) : getSessionKind(viewingSession) === "counter_staff" ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-xs text-teal-800 space-y-1">
                    <div className="font-bold">2 Counters · Open Queue (Before Teaming)</div>
                    <p>
                      Only 2 counters are active (2 staffs per counter sharing 1 login account). Any arriving student can meet either counter, and teams auto-assign on arrival (up to 20 per team).
                    </p>
                  </div>
                  <div className="space-y-2">
                    {counterDesks.slice(0, 2).map((dk) => {
                      const acc = dk.account_user_id ? userMap.get(dk.account_user_id) : null;
                      const staffs = [dk.staff_1_name, dk.staff_2_name].filter(Boolean).join(" & ");
                      return (
                        <div
                          key={dk.counter_code}
                          className="rounded-xl border border-[#e8eeea] bg-white px-4 py-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">
                              {dk.counter_code} · {dk.counter_name}
                            </span>
                            <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[10px] font-bold text-forest">
                              1 Shared Account · 2 Staffs
                            </span>
                          </div>
                          <div className="text-slate-600">
                            Staffs: <strong className="text-slate-900">{staffs || "Not assigned yet"}</strong>
                          </div>
                          <div className="text-slate-500">
                            Login Account: <strong>{acc ? `${acc.full_name} (${acc.email || ""})` : "Not linked yet"}</strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400 pt-2">
                    Synced Team Periods ({(periodsBySession.get(viewingSession.id) || []).length})
                  </div>
                  <div className="space-y-2">
                    {(periodsBySession.get(viewingSession.id) || []).map((p) => {
                      const tm = teams.find((t) => t.id === p.team_id);
                      return (
                        <div
                          key={p.id}
                          className="rounded-xl border border-[#e8eeea] bg-white px-4 py-3 text-xs flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-bold text-slate-900">
                              {getSessionKind(viewingSession) === "mentor_activity"
                                ? "Joint Venue · All Teams (Mentors Mark Own Team)"
                                : p.is_joint
                                ? "All Teams (Joint)"
                                : tm
                                ? `${tm.code} · ${tm.name}`
                                : "Team"}
                            </div>
                            <div className="text-slate-500 mt-0.5">
                              {getSessionKind(viewingSession) !== "mentor_activity" && (
                                <>
                                  Subject: <strong className="text-slate-700">{p.subject || "—"}</strong>
                                  {" · "}
                                </>
                              )}
                              Venue: <strong className="text-slate-700">{p.venue || "—"}</strong>
                            </div>
                          </div>
                          <span className="text-right font-semibold text-forest">
                            {p.teacher_name || "Unassigned"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="flex shrink-0 justify-between gap-2 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              {getSessionKind(viewingSession) === "viva_desks" ? (
                canOpenExams ? (
                  <Link href="/exams?tab=desks" className="btn-secondary text-xs">
                    Manage 6 Viva Desks <ArrowUpRight size={14} />
                  </Link>
                ) : (
                  <span />
                )
              ) : getSessionKind(viewingSession) === "exam_halls" ? (
                canOpenExams ? (
                  <Link href="/exams?tab=halls" className="btn-secondary text-xs">
                    Manage Exam Halls <ArrowUpRight size={14} />
                  </Link>
                ) : (
                  <span />
                )
              ) : getSessionKind(viewingSession) === "counter_staff" ? (
                canOpenCounter ? (
                  <Link href="/counter" className="btn-secondary text-xs">
                    Arrival &amp; Fee Counter <ArrowUpRight size={14} />
                  </Link>
                ) : (
                  <span />
                )
              ) : canManagePeriods ? (
                <Link href="/attendance?tab=periods" className="btn-secondary text-xs">
                  Edit Team Periods <ArrowUpRight size={14} />
                </Link>
              ) : (
                <span />
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingSession;
                    setViewingSession(null);
                    openEditModal(target);
                  }}
                  className="btn text-xs"
                >
                  <Pencil size={14} /> Edit Session
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-md p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Delete Session?</h3>
            <p className="mt-2 text-sm text-slate-600">
              Delete <strong>{deleteTarget.title}</strong> and its linked period
              schedules? This cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={confirmDelete}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Schedule Access Modal */}
      {accessOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Who Can See All Programme Schedules
                </h2>
                <p className="text-xs text-slate-500">
                  Toggle ON or OFF for any staff, mentor, teacher, or user to access the
                  full camp schedule
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAccessOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="border-b border-slate-100 bg-[#f9fbfa] px-6 py-3">
              <div className="flex items-center gap-2 rounded-full border border-[#d9e2dd] bg-white px-4 h-9">
                <Search size={14} className="text-slate-400" />
                <input
                  value={accessSearch}
                  onChange={(e) => setAccessSearch(e.target.value)}
                  placeholder="Search staff, teacher, mentor, email..."
                  className="w-full bg-transparent text-xs outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#eef2ef] px-6">
              {filteredAccessUsers.map((u) => {
                const allowed = hasScheduleOverrideOrDefault(u);
                return (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900">
                        {u.full_name}
                      </div>
                      <div className="text-xs text-slate-500">
                        <span className="font-mono">{u.email}</span> ·{" "}
                        <span className="capitalize">
                          {u.role.replaceAll("_", " ")}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingAccessId === u.id}
                      onClick={() => toggleUserScheduleAccess(u, allowed)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        allowed
                          ? "bg-forest text-white shadow-sm"
                          : "border border-slate-200 bg-slate-100 text-slate-600 hover:bg-mint-soft hover:text-forest"
                      }`}
                    >
                      <Eye size={13} />
                      {allowed ? "All Schedule: ON" : "All Schedule: OFF"}
                    </button>
                  </div>
                );
              })}
              {!filteredAccessUsers.length && (
                <div className="py-10 text-center text-sm text-slate-400">
                  No staff or teacher accounts found.
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-slate-100 bg-[#f9fbfa] px-6 py-3.5">
              <button
                type="button"
                onClick={() => setAccessOpen(false)}
                className="btn-secondary text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {classroomsOpen && (
        <TeachingClassroomsModal
          config={teachingConfig}
          students={studentsList}
          teams={teams}
          teachers={users}
          teachingSessions={sessions.filter((s) => getSessionKind(s) === "team")}
          onSave={async (nextCfg) => {
            const savedCfg = await callTeachingApi({
              action: "save_config",
              config: nextCfg,
            });
            const teachingTargets = sessions.filter((s) => getSessionKind(s) === "team");
            for (const s of teachingTargets) {
              const mode =
                savedCfg.sessionModes?.[s.id] === "classroom" ? "classroom" : "team";
              if (mode === "classroom" || (periodsBySession.get(s.id) || []).some((p) => savedCfg.periodClassroomMap?.[p.id])) {
                await syncSessionToPeriods(
                  s,
                  teams,
                  userMap,
                  undefined,
                  mode,
                  savedCfg
                );
              }
            }
            setFeedback({
              type: "ok",
              text: `Saved ${savedCfg.classrooms.length} Teaching Classrooms & synced Teaching Session periods.`,
            });
            await loadData();
          }}
          onClose={() => setClassroomsOpen(false)}
        />
      )}
    </div>
  );
}
