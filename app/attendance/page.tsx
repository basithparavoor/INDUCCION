"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { exportRowsToCsv, exportRowsToPdf } from "@/lib/export";
import {
  formatDateDmy,
  formatIstDateTime12h,
  formatIstTimeOnly12h,
  formatTime12h,
} from "@/lib/dateTime";
import {
  createEmptyTeachingClassroomsConfig,
  getPeriodCustomRosterIds,
  type TeachingClassroomsConfig,
} from "@/lib/teachingClassrooms";
import { TeachingClassroomsModal } from "@/components/TeachingClassroomsModal";
import { QrCameraScannerModal, type QrScanStatusMessage } from "@/components/QrCameraScanner";
import { TablePagination, usePagination } from "@/components/TablePagination";
import { announceScanResult, unlockScanAudio } from "@/lib/scan-audio";
import {
  recordMatchesCamp,
  studentMatchesWing,
  userBelongsToWing,
} from "@/lib/campWing";
import { campOpsWrite } from "@/lib/campWrite";
import {
  ClipboardCheck,
  QrCode,
  Camera,
  Search,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Download,
  FileText,
  Trash2,
  X,
  UserCheck,
  Clock,
  Plus,
  Pencil,
  Lock,
  BookOpen,
  Check,
  Volume2,
  VolumeX,
} from "lucide-react";

const presets = [
  "General attendance",
  "Morning Assembly",
  "Afternoon Session",
  "Evening Reflection",
];

type TeamRow = {
  id: string;
  code: string;
  name: string;
  mentor_id: string | null;
};

type TeacherProfile = {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
};

type PeriodRow = {
  id: string;
  session_id?: string | null;
  team_id: string | null;
  period_date: string;
  period_name: string;
  subject?: string | null;
  start_time: string;
  end_time: string;
  teacher_id: string | null;
  teacher_ids?: string[] | null;
  teacher_name: string | null;
  is_joint?: boolean;
  attendance_required?: boolean;
  allow_team_mentor: boolean;
  enforce_time_window: boolean;
  venue: string | null;
};

function getPeriodTeacherIds(p: PeriodRow): string[] {
  const ids = new Set<string>();
  if (p.teacher_id) ids.add(p.teacher_id);
  if (Array.isArray(p.teacher_ids)) {
    p.teacher_ids.forEach((id) => {
      if (id) ids.add(id);
    });
  }
  return Array.from(ids);
}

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

function fmtTimeHm(t: string | null | undefined) {
  if (!t) return "";
  return t.slice(0, 5);
}

function fmtTimeShort(t: string | null | undefined) {
  return formatTime12h(t);
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function isWithinPeriodWindow(p: PeriodRow, nowIst: { dateStr: string; timeStr: string }) {
  if (!p.enforce_time_window) return true;
  const start = p.start_time.length === 5 ? `${p.start_time}:00` : p.start_time;
  const end = p.end_time.length === 5 ? `${p.end_time}:59` : p.end_time;
  if (end < start) {
    if (nowIst.dateStr === p.period_date) return nowIst.timeStr >= start;
    if (nowIst.dateStr === addDaysIso(p.period_date, 1)) return nowIst.timeStr <= end;
    return false;
  }
  if (nowIst.dateStr !== p.period_date) return false;
  return nowIst.timeStr >= start && nowIst.timeStr <= end;
}

export default function Attendance() {
  const {
    can,
    profile,
    session: authSession,
    roleTemplates,
    activeWing,
    activeCampId,
    boysCampId,
    campAccess,
    isWingReadOnly,
  } = useAuth();
  const canEdit = can("attendance", "edit");
  const canDelete = can("attendance", "delete");
  const canExport = can("attendance", "export");

  const isCentralAdmin =
    !isWingReadOnly &&
    (profile?.role === "super_admin" ||
      profile?.role === "girls_sub_admin" ||
      profile?.role === "camp_director" ||
      profile?.role === "camp_coordinator" ||
      campAccess.isSubAdmin ||
      campAccess.isCampusPrincipal);

  const isFullAttendanceAdmin =
    isCentralAdmin || (!isWingReadOnly && profile?.role === "academic");

  const canManagePeriods =
    !isWingReadOnly && (isCentralAdmin || profile?.role === "academic");

  const canManageArrival =
    !isWingReadOnly && (isCentralAdmin || profile?.role === "registration");

  const [mode, setMode] = useState<"session" | "arrival" | "periods">("session");
  const [students, setStudents] = useState<any[]>([]);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [teachers, setTeachers] = useState<TeacherProfile[]>([]);
  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [sessionsList, setSessionsList] = useState<any[]>([]);
  const [teachingConfig, setTeachingConfig] = useState<TeachingClassroomsConfig>(
    createEmptyTeachingClassroomsConfig
  );
  const [classroomsOpen, setClassroomsOpen] = useState(false);

  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("custom");
  const [session, setSession] = useState("General attendance");
  const [date, setDate] = useState(() => getNowIst().dateStr);
  const [status, setStatus] = useState<Record<string, string>>({});
  const [markTimes, setMarkTimes] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [qr, setQr] = useState("");
  const qrInputRef = useRef<HTMLInputElement | null>(null);
  const [scanAudioVoice, setScanAudioVoice] = useState(true);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [camScanFeedback, setCamScanFeedback] = useState<QrScanStatusMessage>(null);
  const [bulkMarking, setBulkMarking] = useState(false);
  const [search, setSearch] = useState("");
  const [attStatusFilter, setAttStatusFilter] = useState("all");
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [teamFilter, setTeamFilter] = useState("all");
  const [genderFilter, setGenderFilter] = useState("all");
  const [nowIst, setNowIst] = useState(() => getNowIst());

  // Admin Period Manager Modal & Filters
  const [periodTeamFilter, setPeriodTeamFilter] = useState("all");
  const [periodDateFilter, setPeriodDateFilter] = useState("all");
  const [periodSessionFilter, setPeriodSessionFilter] = useState("all");
  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [editingPeriodId, setEditingPeriodId] = useState<string | null>(null);
  const [pSessionId, setPSessionId] = useState<string | null>(null);
  const [pIsJoint, setPIsJoint] = useState(false);
  const [pTeamId, setPTeamId] = useState("");
  const [pName, setPName] = useState("");
  const [pSubject, setPSubject] = useState("");
  const [pDate, setPDate] = useState(() => getNowIst().dateStr);
  const [pStart, setPStart] = useState("09:00");
  const [pEnd, setPEnd] = useState("10:00");
  const [pTeacherId, setPTeacherId] = useState("");
  const [pTeacherIds, setPTeacherIds] = useState<string[]>([]);
  const [pTeacherSearch, setPTeacherSearch] = useState("");
  const [pTeacherName, setPTeacherName] = useState("");
  const [pVenue, setPVenue] = useState("");
  const [pAllowMentor, setPAllowMentor] = useState(true);
  const [pEnforceWindow, setPEnforceWindow] = useState(true);
  const [pAttendanceRequired, setPAttendanceRequired] = useState(true);
  const [savingPeriod, setSavingPeriod] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNowIst(getNowIst()), 30000);
    return () => clearInterval(id);
  }, []);

  const loadAllBaseData = async () => {
    const token =
      authSession?.access_token ||
      (await supabase.auth.getSession()).data.session?.access_token ||
      null;
    const [
      { data: st },
      { data: tm },
      { data: profs },
      { data: per },
      { data: sessRows },
      tcJson,
    ] = await Promise.all([
      supabase
        .from("students")
        .select("id,full_name,registration_no,gender,division,zone,team_id,arrived,arrived_at,is_sick,sick_reason,sick_since,camp_id")
        .eq("archived", false)
        .order("full_name"),
      supabase
        .from("teams")
        .select("id,code,name,mentor_id,camp_id")
        .order("code"),
      supabase
        .from("profiles")
        .select("id,full_name,email,role,permissions")
        .eq("active", true)
        .not("role", "in", "(divisional_head,sub_user)")
        .order("full_name"),
      supabase
        .from("camp_periods")
        .select("*")
        .order("period_date", { ascending: true })
        .order("start_time", { ascending: true }),
      supabase
        .from("sessions")
        .select("id,title,session_date,start_time,end_time,session_kind,is_joint,attendance_required,camp_id")
        .order("session_date", { ascending: true })
        .order("start_time", { ascending: true }),
      token
        ? fetch(`/api/teaching-classrooms?wing=${activeWing}`, {
            headers: { Authorization: `Bearer ${token}` },
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    if (tcJson?.config) setTeachingConfig(tcJson.config);

    setStudents(
      ((st as any[]) || []).filter((s) =>
        studentMatchesWing(s, activeWing, activeCampId)
      )
    );
    setTeams(
      ((tm as any[]) || []).filter((r) =>
        recordMatchesCamp(r, activeCampId, boysCampId)
      ) as TeamRow[]
    );
    setTeachers(
      ((profs as any[]) || []).filter((u) =>
        userBelongsToWing(u, activeWing, roleTemplates)
      ) as TeacherProfile[]
    );
    setPeriods(
      ((per as any[]) || []).filter((r) =>
        recordMatchesCamp(r, activeCampId, boysCampId)
      ) as PeriodRow[]
    );
    setSessionsList(
      ((sessRows as any[]) || []).filter((r) =>
        recordMatchesCamp(r, activeCampId, boysCampId)
      )
    );
  };

  useEffect(() => {
    loadAllBaseData();
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("tab") === "periods" && canManagePeriods) {
        setMode("periods");
      } else if (!canManagePeriods && !canManageArrival) {
        setMode("session");
      }
      const pid = sp.get("periodId");
      if (pid) {
        setSelectedPeriodId(pid);
        setMode("session");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManagePeriods, canManageArrival, profile?.id, profile?.role, activeWing, activeCampId]);

  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const teacherMap = useMemo(
    () => new Map(teachers.map((t) => [t.id, t])),
    [teachers]
  );
  const classroomMap = useMemo(
    () => new Map(teachingConfig.classrooms.map((c) => [c.id, c])),
    [teachingConfig.classrooms]
  );

  const formatPeriodTeachers = (p: PeriodRow): string => {
    const ids = getPeriodTeacherIds(p);
    const names = ids
      .map((id) => teacherMap.get(id)?.full_name)
      .filter(Boolean) as string[];
    if (names.length > 0) return names.join(", ");
    if (p.is_joint && p.allow_team_mentor && (!p.teacher_name || p.teacher_name === "Team Mentors")) {
      return "Team Mentors (Own Team)";
    }
    return p.teacher_name || "Unassigned";
  };

  const mentoredTeamIds = useMemo(() => {
    if (!profile?.id) return new Set<string>();
    return new Set(teams.filter((t) => t.mentor_id === profile.id).map((t) => t.id));
  }, [teams, profile?.id]);

  // Periods relevant to current user for taking attendance (only periods where attendance is needed)
  const visiblePeriods = useMemo(() => {
    const attPeriods = periods.filter((p) => p.attendance_required !== false);
    if (isFullAttendanceAdmin) return attPeriods;
    if (!profile?.id) return [];
    return attPeriods.filter((p) => {
      if (getPeriodTeacherIds(p).includes(profile.id)) return true;
      if (p.allow_team_mentor && p.team_id) {
        return mentoredTeamIds.has(p.team_id);
      }
      if (p.allow_team_mentor && !p.team_id) {
        return mentoredTeamIds.size > 0;
      }
      return false;
    });
  }, [periods, isFullAttendanceAdmin, profile?.id, mentoredTeamIds]);

  // Auto-select open or first assigned period for non-admin teachers / mentors
  useEffect(() => {
    if (isFullAttendanceAdmin) return;
    if (!visiblePeriods.length) {
      if (selectedPeriodId !== "custom" && selectedPeriodId !== "") {
        setSelectedPeriodId("custom");
      }
      return;
    }
    if (
      selectedPeriodId === "custom" ||
      !visiblePeriods.some((p) => p.id === selectedPeriodId)
    ) {
      const activeOpen = visiblePeriods.find((p) => isWithinPeriodWindow(p, nowIst));
      setSelectedPeriodId((activeOpen || visiblePeriods[0]).id);
    }
  }, [isFullAttendanceAdmin, visiblePeriods, selectedPeriodId, nowIst]);

  const selectedPeriod = useMemo(
    () =>
      selectedPeriodId !== "custom"
        ? periods.find((p) => p.id === selectedPeriodId) || null
        : null,
    [periods, selectedPeriodId]
  );

  const selectedPeriodTeam = selectedPeriod?.team_id
    ? teamMap.get(selectedPeriod.team_id) || null
    : null;

  const selectedPeriodRosterInfo = useMemo(
    () => getPeriodCustomRosterIds(selectedPeriod?.id, teachingConfig),
    [selectedPeriod?.id, teachingConfig]
  );
  const selectedPeriodClassroom = selectedPeriodRosterInfo.classroom;

  const isPeriodOpenNow = selectedPeriod
    ? isWithinPeriodWindow(selectedPeriod, nowIst)
    : true;

  const isAssignedToSelectedPeriod = useMemo(() => {
    if (!selectedPeriod || !profile?.id) return false;
    if (getPeriodTeacherIds(selectedPeriod).includes(profile.id)) return true;
    if (selectedPeriod.allow_team_mentor) {
      if (selectedPeriod.team_id && mentoredTeamIds.has(selectedPeriod.team_id)) return true;
      if (!selectedPeriod.team_id && mentoredTeamIds.size > 0) {
        return true;
      }
    }
    return false;
  }, [selectedPeriod, profile?.id, mentoredTeamIds]);

  const canUseCustomSession =
    isFullAttendanceAdmin || (canEdit && mentoredTeamIds.size > 0);

  const canMarkSelectedPeriod = selectedPeriod
    ? selectedPeriod.attendance_required === false
      ? false
      : isCentralAdmin || (isAssignedToSelectedPeriod && isPeriodOpenNow && canEdit)
    : canUseCustomSession;

  const effectiveSessionLabel = selectedPeriod
    ? `${selectedPeriod.period_name}${
        selectedPeriodTeam
          ? ` · ${selectedPeriodTeam.code}`
          : selectedPeriodClassroom
          ? ` · ${selectedPeriodClassroom.code}`
          : ""
      }`
    : session.trim() || "General attendance";

  const effectiveDate = selectedPeriod ? selectedPeriod.period_date : date;

  const loadSessionStatus = async () => {
    if (selectedPeriod) {
      const { data } = await supabase
        .from("attendance_records")
        .select("student_id,status,created_at,updated_at")
        .eq("period_id", selectedPeriod.id);
      const map: Record<string, string> = {};
      const times: Record<string, string> = {};
      (data || []).forEach((row: any) => {
        map[row.student_id] = row.status;
        times[row.student_id] = row.updated_at || row.created_at;
      });
      setStatus(map);
      setMarkTimes(times);
      return;
    }

    const label = session.trim() || "General attendance";
    const { data } = await supabase
      .from("attendance_records")
      .select("student_id,status,created_at,updated_at")
      .is("period_id", null)
      .eq("session_label", label)
      .eq("attendance_date", date);
    const map: Record<string, string> = {};
    const times: Record<string, string> = {};
    (data || []).forEach((row: any) => {
      map[row.student_id] = row.status;
      times[row.student_id] = row.updated_at || row.created_at;
    });
    setStatus(map);
    setMarkTimes(times);
  };

  useEffect(() => {
    loadSessionStatus();
  }, [selectedPeriod?.id, session, date]);

  const mark = async (id: string, value: string, studentName?: string) => {
    const targetSt = students.find((x) => x.id === id);
    if (targetSt?.is_sick) {
      setFeedback({
        type: "err",
        text: `${targetSt.full_name} is marked SICK (${targetSt.sick_reason || "Medical rest"}). Teachers cannot mark attendance while sick.`,
      });
      return;
    }

    if (selectedPeriod && !canMarkSelectedPeriod) {
      setFeedback({
        type: "err",
        text: !isAssignedToSelectedPeriod
          ? "Only the assigned teacher or team mentor can mark attendance for this period."
          : `Attendance window is locked. Allowed time: ${formatDateDmy(selectedPeriod.period_date)} (${fmtTimeShort(selectedPeriod.start_time)}–${fmtTimeShort(selectedPeriod.end_time)}).`,
      });
      return;
    }

    setStatus((s) => ({ ...s, [id]: value }));
    setMarkTimes((t) => ({ ...t, [id]: new Date().toISOString() }));
    const { data: user } = await supabase.auth.getUser();

    let error: any = null;
    if (selectedPeriod) {
      const { data: existing } = await supabase
        .from("attendance_records")
        .select("id")
        .eq("student_id", id)
        .eq("period_id", selectedPeriod.id)
        .maybeSingle();

      if (existing?.id) {
        const res = await supabase
          .from("attendance_records")
          .update({
            status: value,
            marked_by: user.user?.id,
            session_label: effectiveSessionLabel,
            attendance_date: effectiveDate,
          })
          .eq("id", existing.id);
        error = res.error;
      } else {
        const res = await supabase.from("attendance_records").insert({
          student_id: id,
          period_id: selectedPeriod.id,
          session_label: effectiveSessionLabel,
          attendance_date: effectiveDate,
          status: value,
          marked_by: user.user?.id,
        });
        error = res.error;
      }
    } else {
      const res = await supabase.from("attendance_records").upsert(
        {
          student_id: id,
          session_label: effectiveSessionLabel,
          attendance_date: effectiveDate,
          status: value,
          marked_by: user.user?.id,
        },
        { onConflict: "student_id,session_label,attendance_date" }
      );
      error = res.error;
    }

    if (error) {
      setFeedback({ type: "err", text: error.message });
      loadSessionStatus();
    } else {
      setFeedback({
        type: "ok",
        text: studentName
          ? `Marked ${studentName} as ${value}.`
          : `Attendance saved (${value}).`,
      });
    }
  };

  const clearMark = async (id: string, studentName: string) => {
    const query = selectedPeriod
      ? supabase
          .from("attendance_records")
          .delete()
          .eq("student_id", id)
          .eq("period_id", selectedPeriod.id)
      : supabase
          .from("attendance_records")
          .delete()
          .eq("student_id", id)
          .eq("session_label", effectiveSessionLabel)
          .eq("attendance_date", effectiveDate);

    const { error } = await query;
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setStatus((s) => {
        const next = { ...s };
        delete next[id];
        return next;
      });
      setMarkTimes((t) => {
        const next = { ...t };
        delete next[id];
        return next;
      });
      setFeedback({ type: "ok", text: `Cleared mark for ${studentName}.` });
    }
  };

  const toggleArrival = async (id: string, nextArrived: boolean, studentName?: string) => {
    setStudents((prev) =>
      prev.map((st) =>
        st.id === id
          ? {
              ...st,
              arrived: nextArrived,
              arrived_at: nextArrived ? st.arrived_at || new Date().toISOString() : null,
            }
          : st
      )
    );
    const { error } = await supabase.rpc("mark_student_arrival", {
      target_ids: [id],
      is_arrived: nextArrived,
    });
    if (error) {
      setFeedback({ type: "err", text: error.message });
      loadAllBaseData();
      return;
    }

    let assignedTeamText = "";
    if (nextArrived) {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.access_token) {
          const res = await fetch("/api/checkin/auto-assign", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({ studentIds: [id] }),
          });
          if (res.ok) {
            const json = await res.json();
            const updatedSt = Array.isArray(json.students) ? json.students[0] : null;
            if (updatedSt) {
              setStudents((prev) =>
                prev.map((st) => (st.id === id ? { ...st, ...updatedSt } : st))
              );
              const tm = updatedSt.team_id ? teamMap.get(updatedSt.team_id) : null;
              if (tm) assignedTeamText = ` · Team: ${tm.code} — ${tm.name}`;
              if (updatedSt.dorm_seat_no) {
                assignedTeamText += ` · Dorm Seat: ${updatedSt.dorm_seat_no}`;
              }
            }
          }
        }
      } catch {
        // Ignore auto-assign network errors; arrival mark succeeded
      }
    }

    setFeedback({
      type: "ok",
      text: nextArrived
        ? `${studentName || "Student"} checked in as Arrived at camp${assignedTeamText}.`
        : `Arrival check-in removed for ${studentName || "student"}.`,
    });
  };

  const processQrCode = async (rawCode: string): Promise<boolean> => {
    const code = rawCode.trim();
    if (!code) return false;

    if (mode === "arrival" && !canManageArrival) {
      const msg = "Only Admin or Registration Counter staff can mark camp arrival.";
      setFeedback({ type: "err", text: msg });
      setCamScanFeedback({ type: "err", text: msg });
      announceScanResult({ kind: "err", speech: "Unauthorized", audioEnabled: scanAudioVoice, voiceEnabled: scanAudioVoice });
      return false;
    }

    if (mode === "session" && !canMarkSelectedPeriod) {
      const msg = !isAssignedToSelectedPeriod && selectedPeriod
        ? "Only the assigned teacher or team mentor can mark attendance for this period."
        : selectedPeriod
        ? `Attendance window is locked (${fmtTimeShort(selectedPeriod.start_time)}–${fmtTimeShort(selectedPeriod.end_time)}).`
        : "You do not have an assigned team/period for general attendance.";
      setFeedback({ type: "err", text: msg });
      setCamScanFeedback({ type: "err", text: msg });
      announceScanResult({ kind: "err", speech: "Window locked", audioEnabled: scanAudioVoice, voiceEnabled: scanAudioVoice });
      return false;
    }

    const qrSearchPool =
      mode === "arrival"
        ? students
        : isFullAttendanceAdmin && !selectedPeriodTeam && !selectedPeriodClassroom
        ? students
        : sessionRoster;
    const s = qrSearchPool.find(
      (x) =>
        x.registration_no?.toLowerCase() === code.toLowerCase() || x.id === code
    );
    if (!s) {
      const msg =
        mode === "session" && (selectedPeriodTeam || selectedPeriodClassroom || !isFullAttendanceAdmin)
          ? `Student "${code}" is not in ${
              selectedPeriodClassroom
                ? `${selectedPeriodClassroom.code} · ${selectedPeriodClassroom.name}`
                : selectedPeriodTeam
                ? selectedPeriodTeam.name
                : "your assigned"
            } roster.`
          : `No camp participant found for ID "${code}". (Note: Girls are data collection only and excluded from camp.)`;
      setFeedback({ type: "err", text: msg });
      setCamScanFeedback({ type: "err", text: msg });
      announceScanResult({ kind: "err", speech: "Student not found", audioEnabled: scanAudioVoice, voiceEnabled: scanAudioVoice });
      return false;
    }
    if (mode === "arrival") {
      const alreadyArrived = Boolean(s.arrived);
      if (!alreadyArrived) {
        await toggleArrival(s.id, true, s.full_name);
      }
      setCamScanFeedback({
        type: alreadyArrived ? "dup" : "ok",
        studentName: s.full_name,
        text: alreadyArrived
          ? `${s.full_name} (${s.registration_no || code}) is already Arrived.`
          : `${s.full_name} (${s.registration_no || code}) marked Arrived.`,
      });
      announceScanResult({
        kind: alreadyArrived ? "dup" : "ok",
        speech: alreadyArrived ? `${s.full_name}. Already arrived` : `${s.full_name}. Arrived`,
        audioEnabled: scanAudioVoice,
        voiceEnabled: scanAudioVoice,
      });
      return true;
    }
    if (!s.arrived) {
      const msg = `${s.full_name} (${s.registration_no || code}) has not been marked Arrived at camp yet.`;
      setFeedback({ type: "err", text: msg });
      setCamScanFeedback({ type: "err", studentName: s.full_name, text: msg });
      announceScanResult({ kind: "err", speech: `${s.full_name}. Not arrived`, audioEnabled: scanAudioVoice, voiceEnabled: scanAudioVoice });
      return false;
    }
    if (s.is_sick) {
      const msg = `${s.full_name} (${s.registration_no || code}) is marked SICK (${s.sick_reason || "Medical rest"}) — cannot mark attendance.`;
      setFeedback({ type: "err", text: msg });
      setCamScanFeedback({ type: "err", studentName: s.full_name, text: msg });
      announceScanResult({ kind: "err", speech: `${s.full_name}. Marked sick`, audioEnabled: scanAudioVoice, voiceEnabled: scanAudioVoice });
      return false;
    }
    if (!sessionRoster.some((r) => r.id === s.id)) {
      const msg = `${s.full_name} (${s.registration_no || code}) is NOT in your assigned student roster (${
        selectedPeriodTeam ? selectedPeriodTeam.name : "your assigned team/period"
      }).`;
      setFeedback({ type: "err", text: msg });
      setCamScanFeedback({ type: "err", studentName: s.full_name, text: msg });
      announceScanResult({ kind: "err", speech: `${s.full_name}. Wrong roster`, audioEnabled: scanAudioVoice, voiceEnabled: scanAudioVoice });
      return false;
    }
    const alreadyPresent = status[s.id] === "present";
    if (!alreadyPresent) {
      await mark(s.id, "present", s.full_name);
    }
    setCamScanFeedback({
      type: alreadyPresent ? "dup" : "ok",
      studentName: s.full_name,
      text: alreadyPresent
        ? `${s.full_name} (${s.registration_no || code}) already marked Present.`
        : `${s.full_name} (${s.registration_no || code}) → Present`,
    });
    announceScanResult({
      kind: alreadyPresent ? "dup" : "ok",
      speech: alreadyPresent ? `${s.full_name}. Already marked` : `${s.full_name}. Present`,
      audioEnabled: scanAudioVoice,
      voiceEnabled: scanAudioVoice,
    });
    return true;
  };

  const scan = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockScanAudio();
    const ok = await processQrCode(qr);
    if (ok) {
      setQr("");
    }
    qrInputRef.current?.focus();
  };

  const markUnmarkedPresent = async () => {
    if (!canMarkSelectedPeriod || mode !== "session") return;
    const targets = filtered.filter((s) => !status[s.id] && !s.is_sick);
    if (!targets.length) {
      setFeedback({ type: "ok", text: "No eligible unmarked students in the current view." });
      return;
    }
    setBulkMarking(true);
    try {
      const { data: user } = await supabase.auth.getUser();
      const userId = user.user?.id || null;
      if (selectedPeriod) {
        for (const st of targets) {
          await supabase.from("attendance_records").insert({
            student_id: st.id,
            period_id: selectedPeriod.id,
            session_label: effectiveSessionLabel,
            attendance_date: effectiveDate,
            status: "present",
            marked_by: userId,
          });
        }
      } else {
        const rows = targets.map((st) => ({
          student_id: st.id,
          session_label: effectiveSessionLabel,
          attendance_date: effectiveDate,
          status: "present",
          marked_by: userId,
        }));
        await supabase
          .from("attendance_records")
          .upsert(rows, { onConflict: "student_id,session_label,attendance_date" });
      }
      setStatus((prev) => {
        const next = { ...prev };
        targets.forEach((st) => {
          next[st.id] = "present";
        });
        return next;
      });
      setFeedback({
        type: "ok",
        text: `Marked ${targets.length} unmarked student${targets.length > 1 ? "s" : ""} as Present.`,
      });
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to mark remaining students." });
      loadSessionStatus();
    } finally {
      setBulkMarking(false);
    }
  };

  // Period CRUD (Admin / Academic)
  const openCreatePeriod = () => {
    setEditingPeriodId(null);
    setPSessionId(null);
    setPIsJoint(false);
    setPTeamId(teams[0]?.id || "");
    setPName("");
    setPSubject("");
    setPDate(getNowIst().dateStr);
    setPStart("09:00");
    setPEnd("10:00");
    setPTeacherId("");
    setPTeacherIds([]);
    setPTeacherSearch("");
    setPTeacherName("");
    setPVenue("");
    setPAllowMentor(true);
    setPEnforceWindow(true);
    setPAttendanceRequired(true);
    setPeriodModalOpen(true);
  };

  const openEditPeriod = (p: PeriodRow) => {
    const existingIds = getPeriodTeacherIds(p);
    setEditingPeriodId(p.id);
    setPSessionId(p.session_id || null);
    setPIsJoint(Boolean(p.is_joint));
    setPTeamId(p.team_id || "");
    setPName(p.period_name);
    setPSubject(p.subject || p.period_name);
    setPDate(p.period_date);
    setPStart(fmtTimeHm(p.start_time));
    setPEnd(fmtTimeHm(p.end_time));
    setPTeacherId(existingIds[0] || "");
    setPTeacherIds(existingIds);
    setPTeacherSearch("");
    setPTeacherName(p.teacher_name || "");
    setPVenue(p.venue || "");
    setPAllowMentor(p.allow_team_mentor);
    setPEnforceWindow(p.enforce_time_window);
    setPAttendanceRequired(p.attendance_required !== false);
    setPeriodModalOpen(true);
  };

  const togglePeriodTeacher = (uid: string) => {
    setPTeacherIds((prev) => {
      const next = prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid];
      setPTeacherId(next[0] || "");
      const joinedNames = next
        .map((id) => teacherMap.get(id)?.full_name)
        .filter(Boolean)
        .join(", ");
      setPTeacherName(joinedNames);
      return next;
    });
  };

  const savePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim() || !pDate || !pStart || !pEnd) return;
    if (pEnd === pStart) {
      setFeedback({ type: "err", text: "Start time and end time cannot be the same." });
      return;
    }
    setSavingPeriod(true);
    const cleanedIds = Array.from(
      new Set([...pTeacherIds, ...(pTeacherId ? [pTeacherId] : [])].filter(Boolean))
    );
    const joinedNames = cleanedIds
      .map((id) => teacherMap.get(id)?.full_name)
      .filter(Boolean)
      .join(", ");

    const payload = {
      team_id: pTeamId || null,
      period_date: pDate,
      period_name: pName.trim(),
      subject: pSubject.trim() || pName.trim(),
      start_time: pStart,
      end_time: pEnd,
      teacher_id: cleanedIds[0] || null,
      teacher_ids: cleanedIds,
      teacher_name: pTeacherName.trim() || joinedNames || null,
      allow_team_mentor: pAllowMentor,
      enforce_time_window: pEnforceWindow,
      attendance_required: pAttendanceRequired,
      venue: pVenue.trim() || null,
      ...(activeCampId ? { camp_id: activeCampId } : {}),
    };

    let res: { error: any } = editingPeriodId
      ? await supabase.from("camp_periods").update(payload).eq("id", editingPeriodId)
      : await supabase.from("camp_periods").insert(payload);

    if (res.error) {
      const fb = await campOpsWrite({
        table: "camp_periods",
        action: editingPeriodId ? "update" : "insert",
        id: editingPeriodId || undefined,
        payload,
        wing: activeWing,
        token: authSession?.access_token,
      });
      res = { error: fb.error };
    }

    setSavingPeriod(false);
    if (res.error) {
      setFeedback({ type: "err", text: res.error.message });
    } else {
      setPeriodModalOpen(false);
      setFeedback({
        type: "ok",
        text: editingPeriodId
          ? `Updated period "${pName.trim()}".`
          : `Created period "${pName.trim()}".`,
      });
      await loadAllBaseData();
    }
  };

  const deletePeriod = async (p: PeriodRow) => {
    let { error } = await supabase.from("camp_periods").delete().eq("id", p.id);
    if (error) {
      const fb = await campOpsWrite({
        table: "camp_periods",
        action: "delete",
        id: p.id,
        wing: activeWing,
        token: authSession?.access_token,
      });
      error = fb.error as any;
    }
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      if (selectedPeriodId === p.id) setSelectedPeriodId("custom");
      setFeedback({ type: "ok", text: `Deleted period "${p.period_name}".` });
      await loadAllBaseData();
    }
  };

  const arrivedStudents = useMemo(
    () => students.filter((s) => Boolean(s.arrived)),
    [students]
  );

  // Scope session attendance strictly to the assigned teacher / mentor students (and arrived status!)
  const sessionRoster = useMemo(() => {
    if (!selectedPeriod) {
      if (isFullAttendanceAdmin) return arrivedStudents;
      if (mentoredTeamIds.size > 0) {
        return arrivedStudents.filter(
          (s) => Boolean(s.team_id) && mentoredTeamIds.has(s.team_id)
        );
      }
      return [];
    }

    if (!isFullAttendanceAdmin && !isAssignedToSelectedPeriod) {
      return [];
    }

    // If this period uses a Mixed Classroom (or custom period roster), restrict strictly to those students
    if (selectedPeriodRosterInfo.studentIds !== null) {
      const allowedSet = new Set(selectedPeriodRosterInfo.studentIds);
      return arrivedStudents.filter((s) => allowedSet.has(s.id));
    }

    return arrivedStudents.filter((s) => {
      if (selectedPeriod.team_id) {
        return s.team_id === selectedPeriod.team_id;
      }
      // All-teams period: full admins and the assigned teacher(s) see all arrived students;
      // team mentors see ONLY their mentored team(s).
      if (
        isFullAttendanceAdmin ||
        (profile?.id && getPeriodTeacherIds(selectedPeriod).includes(profile.id))
      ) {
        return true;
      }
      if (selectedPeriod.allow_team_mentor && mentoredTeamIds.size > 0) {
        return Boolean(s.team_id) && mentoredTeamIds.has(s.team_id);
      }
      return false;
    });
  }, [
    arrivedStudents,
    selectedPeriod,
    selectedPeriodRosterInfo,
    isFullAttendanceAdmin,
    isAssignedToSelectedPeriod,
    profile?.id,
    mentoredTeamIds,
  ]);

  const counts = sessionRoster.reduce(
    (acc, s) => {
      if (s.is_sick) {
        acc.sick += 1;
        return acc;
      }
      const v = status[s.id];
      if (v && v in acc) acc[v as keyof typeof acc] += 1;
      return acc;
    },
    { present: 0, absent: 0, late: 0, excused: 0, sick: 0 }
  );

  const baseStudents = mode === "arrival" ? students : sessionRoster;

  const divisionOptions = useMemo(() => {
    const set = new Set<string>();
    baseStudents.forEach((s) => {
      if (s.division) set.add(s.division);
    });
    return Array.from(set).sort();
  }, [baseStudents]);

  const filtered = baseStudents.filter((s) => {
    if (divisionFilter !== "all" && (s.division || "") !== divisionFilter) return false;
    if (teamFilter !== "all") {
      if (teamFilter === "__missing__") {
        if (s.team_id) return false;
      } else if (s.team_id !== teamFilter) {
        return false;
      }
    }
    if (genderFilter !== "all" && (s.gender || "").toUpperCase() !== genderFilter) return false;
    if (mode === "arrival") {
      if (attStatusFilter === "arrived" && !s.arrived) return false;
      if (attStatusFilter === "not_arrived" && s.arrived) return false;
    } else {
      if (attStatusFilter === "sick") {
        if (!s.is_sick) return false;
      } else if (attStatusFilter === "unmarked") {
        if (s.is_sick || status[s.id]) return false;
      } else if (attStatusFilter !== "all") {
        if (s.is_sick || (status[s.id] || "") !== attStatusFilter) return false;
      }
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.full_name?.toLowerCase().includes(q) ||
      s.registration_no?.toLowerCase().includes(q) ||
      s.division?.toLowerCase().includes(q) ||
      s.zone?.toLowerCase().includes(q)
    );
  });

  const {
    page: attPage,
    setPage: setAttPage,
    pageSize: attPageSize,
    setPageSize: setAttPageSize,
    pagedItems: pagedFiltered,
  } = usePagination(filtered, 10);

  const periodDates = useMemo(() => {
    const s = new Set<string>();
    periods.forEach((p) => s.add(p.period_date));
    return Array.from(s).sort();
  }, [periods]);

  const periodSessions = useMemo(() => {
    const map = new Map<string, string>();
    periods.forEach((p) => {
      if (p.period_name) map.set(p.session_id || p.period_name, p.period_name);
    });
    return Array.from(map.entries()).map(([key, label]) => ({ key, label }));
  }, [periods]);

  const filteredPeriods = useMemo(() => {
    return periods.filter((p) => {
      const clsId = teachingConfig.periodClassroomMap?.[p.id];
      if (periodTeamFilter !== "all") {
        if (periodTeamFilter.startsWith("cls:")) {
          if (clsId !== periodTeamFilter.slice(4)) return false;
        } else if (periodTeamFilter === "__all__") {
          if (p.team_id || clsId) return false;
        } else if ((p.team_id || "") !== periodTeamFilter) {
          return false;
        }
      }
      if (periodDateFilter !== "all" && p.period_date !== periodDateFilter) {
        return false;
      }
      if (
        periodSessionFilter !== "all" &&
        (p.session_id || p.period_name) !== periodSessionFilter
      ) {
        return false;
      }
      return true;
    });
  }, [periods, periodTeamFilter, periodDateFilter, periodSessionFilter, teachingConfig.periodClassroomMap]);

  const exportRows = filtered.map((s) => {
    const tm = s.team_id ? teamMap.get(s.team_id) : null;
    return {
      registration_no: s.registration_no || "—",
      full_name: s.full_name,
      team: tm ? `${tm.code} · ${tm.name}` : "Unassigned",
      attendance_date: formatDateDmy(effectiveDate),
      session_label: mode === "arrival" ? "Camp Arrival Check-In" : effectiveSessionLabel,
      status: mode === "arrival" ? (s.arrived ? "arrived" : "not_arrived") : status[s.id] || "unmarked",
      marked_time:
        mode === "arrival"
          ? formatIstDateTime12h(s.arrived_at)
          : formatIstDateTime12h(markTimes[s.id]),
    };
  });

  const exportCols = [
    { key: "registration_no", label: "Registration ID" },
    { key: "full_name", label: "Student Name" },
    { key: "team", label: "Team" },
    { key: "attendance_date", label: "Date" },
    { key: "session_label", label: "Period / Session" },
    { key: "status", label: "Status" },
    { key: "marked_time", label: mode === "arrival" ? "Check-In Time (IST)" : "Marked Time (IST)" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Camp Operations
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            Attendance & Periods Desk
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Check students in on arrival, manage team periods & teachers, and mark time-windowed attendance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && mode !== "periods" && (
            <>
              <button
                onClick={() =>
                  exportRowsToCsv(
                    exportRows,
                    exportCols,
                    `induccion-attendance-${effectiveDate}.csv`
                  )
                }
                disabled={!exportRows.length}
                className="btn-secondary"
              >
                <Download size={15} /> CSV
              </button>
              <button
                onClick={() =>
                  exportRowsToPdf(exportRows, exportCols, {
                    title: "Attendance Register",
                    subtitle: `Period/Session: ${effectiveSessionLabel} · Date: ${formatDateDmy(effectiveDate)}`,
                    filename: `induccion-attendance-${effectiveDate}.pdf`,
                  })
                }
                disabled={!exportRows.length}
                className="btn-secondary"
              >
                <FileText size={15} /> PDF
              </button>
            </>
          )}
          {mode !== "periods" && !selectedPeriod && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#dce6e0] bg-white px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm">
              <Calendar size={14} className="text-gold" />
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-transparent font-mono text-slate-900 outline-none"
              />
            </div>
          )}
          {canManagePeriods && mode === "periods" && (
            <button type="button" onClick={openCreatePeriod} className="btn">
              <Plus size={16} /> Add Period
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4ebe7] pb-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setMode("session");
              setAttStatusFilter("all");
            }}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              mode === "session"
                ? "bg-forest text-white shadow-sm"
                : "bg-white text-slate-600 hover:bg-mint-soft"
            }`}
          >
            Period & Session Attendance ({sessionRoster.length})
          </button>
          {canManageArrival && (
            <button
              type="button"
              onClick={() => {
                setMode("arrival");
                setAttStatusFilter("all");
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                mode === "arrival"
                  ? "bg-forest text-white shadow-sm"
                  : "bg-white text-slate-600 hover:bg-mint-soft"
              }`}
            >
              <UserCheck size={15} />
              Camp Arrival Check-In ({arrivedStudents.length}/{students.length})
            </button>
          )}
          {canManagePeriods && (
            <button
              type="button"
              onClick={() => setMode("periods")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                mode === "periods"
                  ? "bg-forest text-white shadow-sm"
                  : "bg-white text-slate-600 hover:bg-mint-soft"
              }`}
            >
              <BookOpen size={15} />
              Periods & Teachers ({periods.length})
            </button>
          )}
        </div>
        {mode === "session" && (
          <span className="text-xs text-slate-500">
            Showing only <strong>Arrived</strong> students · IST Now:{" "}
            <span className="font-mono font-semibold">{formatTime12h(nowIst.timeStr)}</span>
          </span>
        )}
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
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

      {/* ADMIN PERIODS & TEACHERS MANAGER TAB */}
      {mode === "periods" ? (
        <div className="space-y-4">
          <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={periodTeamFilter}
                onChange={(e) => setPeriodTeamFilter(e.target.value)}
                className="input w-auto text-xs font-semibold"
              >
                <option value="all">All Teams &amp; Classrooms</option>
                <option value="__all__">Joint / Shared Period</option>
                {teachingConfig.classrooms.length > 0 && (
                  <optgroup label="Teaching Classrooms (Mixed)">
                    {teachingConfig.classrooms.map((c) => (
                      <option key={c.id} value={`cls:${c.id}`}>
                        {c.code} · {c.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Camp Teams">
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} · {t.name}
                    </option>
                  ))}
                </optgroup>
              </select>

              <select
                value={periodDateFilter}
                onChange={(e) => setPeriodDateFilter(e.target.value)}
                className="input w-auto text-xs font-semibold"
              >
                <option value="all">All Dates</option>
                {periodDates.map((d) => (
                  <option key={d} value={d}>
                    {formatDateDmy(d)}
                  </option>
                ))}
              </select>

              {periodSessions.length > 0 && (
                <select
                  value={periodSessionFilter}
                  onChange={(e) => setPeriodSessionFilter(e.target.value)}
                  className="input w-auto text-xs font-semibold"
                >
                  <option value="all">All Sessions</option>
                  {periodSessions.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setClassroomsOpen(true)}
                className="btn-secondary text-xs border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
              >
                <UserCheck size={14} /> Teaching Classrooms ({teachingConfig.classrooms.length})
              </button>
              <button type="button" onClick={openCreatePeriod} className="btn text-xs">
                <Plus size={14} /> Add Period & Teacher
              </button>
            </div>
          </div>

          <div className="card overflow-hidden">
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {filteredPeriods.map((p) => {
                const tm = p.team_id ? teamMap.get(p.team_id) : null;
                const clsId = teachingConfig.periodClassroomMap?.[p.id];
                const cls = clsId ? classroomMap.get(clsId) || null : null;
                const mentor = tm?.mentor_id ? teacherMap.get(tm.mentor_id) : null;
                const teacherLabel = formatPeriodTeachers(p);
                const openNow = isWithinPeriodWindow(p, nowIst);
                return (
                  <div key={p.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-slate-900 uppercase">
                          {p.subject && p.subject !== p.period_name
                            ? `${p.period_name} · ${p.subject}`
                            : p.period_name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                              p.is_joint
                                ? "bg-amber-50 text-amber-800 border border-amber-200"
                                : cls
                                ? "bg-indigo-50 text-indigo-800 border border-indigo-200"
                                : "bg-mint-soft text-forest border border-emerald-200"
                            }`}
                          >
                            {p.is_joint
                              ? "Joint · All Teams"
                              : cls
                              ? `${cls.code} · ${cls.name} (${(cls.student_ids || []).length})`
                              : tm
                              ? `${tm.code} · ${tm.name}`
                              : "All Teams"}
                          </span>
                          <span
                            className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              p.attendance_required === false
                                ? "bg-slate-100 text-slate-500"
                                : openNow
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {p.attendance_required === false
                              ? "No Attendance"
                              : openNow
                              ? "Live Now"
                              : "Scheduled"}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditPeriod(p)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deletePeriod(p)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f8faf9] p-3 text-xs">
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block">
                          Date & Time
                        </span>
                        <span className="font-mono font-semibold text-slate-800">
                          {formatDateDmy(p.period_date)} · {fmtTimeShort(p.start_time)}–{fmtTimeShort(p.end_time)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block">
                          Teacher(s)
                        </span>
                        <span className="font-semibold text-slate-800 uppercase">
                          {teacherLabel}
                        </span>
                      </div>
                      <div className="col-span-2 flex items-center justify-between pt-1">
                        <span className="text-[11px] text-slate-500 uppercase">
                          Venue: <strong>{p.venue || "Not set"}</strong> · Mentor:{" "}
                          {p.allow_team_mentor ? mentor?.full_name || "Allowed" : "Disabled"}
                        </span>
                        {p.attendance_required !== false ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPeriodId(p.id);
                              setMode("session");
                            }}
                            className="font-semibold text-forest hover:underline text-xs"
                          >
                            Open Attendance →
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Schedule Only</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              {!filteredPeriods.length && (
                <div className="py-10 text-center text-sm text-slate-400">
                  No periods configured yet. Click &ldquo;Add Period & Teacher&rdquo; to set up team schedules.
                </div>
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Team</th>
                    <th>Session / Subject</th>
                    <th>Date &amp; Time</th>
                    <th>Venue</th>
                    <th>Assigned Teacher(s)</th>
                    <th>Window Status</th>
                    <th className="sticky right-0 z-10 bg-[#f6f9f7] text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPeriods.map((p) => {
                    const tm = p.team_id ? teamMap.get(p.team_id) : null;
                    const clsId = teachingConfig.periodClassroomMap?.[p.id];
                    const cls = clsId ? classroomMap.get(clsId) || null : null;
                    const teacherLabel = formatPeriodTeachers(p);
                    const mentor = tm?.mentor_id ? teacherMap.get(tm.mentor_id) : null;
                    const openNow = isWithinPeriodWindow(p, nowIst);
                    return (
                      <tr key={p.id}>
                        <td className="whitespace-nowrap">
                          <span
                            className={`inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide ${
                              p.is_joint
                                ? "bg-amber-50 text-amber-800 border border-amber-200"
                                : cls
                                ? "bg-indigo-50 text-indigo-800 border border-indigo-200"
                                : "bg-mint-soft text-forest border border-emerald-200"
                            }`}
                          >
                            {p.is_joint
                              ? "Joint · All Teams"
                              : cls
                              ? `${cls.code} · ${cls.name} (${(cls.student_ids || []).length})`
                              : tm
                              ? `${tm.code} · ${tm.name}`
                              : "All Teams"}
                          </span>
                        </td>
                        <td>
                          <div className="font-bold text-slate-900 uppercase">
                            {p.period_name}
                          </div>
                          {p.subject && p.subject !== p.period_name && (
                            <div className="text-xs font-semibold text-forest uppercase">
                              Subject: {p.subject}
                            </div>
                          )}
                        </td>
                        <td className="font-mono text-xs text-slate-700 whitespace-nowrap">
                          {formatDateDmy(p.period_date)} · {fmtTimeShort(p.start_time)}–{fmtTimeShort(p.end_time)}
                        </td>
                        <td className="text-xs text-slate-700 font-semibold uppercase">
                          {p.venue || <span className="text-slate-400">Not set</span>}
                        </td>
                        <td className="font-semibold text-slate-800 text-xs uppercase">
                          <div>{teacherLabel}</div>
                          {p.is_joint && p.allow_team_mentor && p.attendance_required !== false && (
                            <div className="text-[11px] font-bold text-lime-800">
                              Attendance: Own Team Mentors
                            </div>
                          )}
                          {!p.is_joint && p.allow_team_mentor && mentor && (
                            <div className="text-[11px] text-slate-400">
                              Mentor: {mentor.full_name}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          {p.attendance_required === false ? (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-slate-500">
                              No Attendance
                            </span>
                          ) : openNow ? (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold uppercase text-emerald-700">
                              Open Now
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold uppercase text-amber-800">
                              {p.enforce_time_window ? "Time Window" : "Always Open"}
                            </span>
                          )}
                        </td>
                        <td className="sticky right-0 z-10 bg-white whitespace-nowrap shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]">
                          <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                            {p.attendance_required !== false && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedPeriodId(p.id);
                                  setMode("session");
                                }}
                                className="whitespace-nowrap rounded-lg bg-mint-soft px-2.5 py-1 text-[11px] font-bold uppercase text-forest hover:bg-forest hover:text-white transition"
                              >
                                Take Attendance
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditPeriod(p)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => deletePeriod(p)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!filteredPeriods.length && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                        No periods configured yet. Click &ldquo;Add Period & Teacher&rdquo; to set up team schedules.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Live Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
            {[
              {
                label: mode === "arrival" ? "Registered Students" : "Arrived in Roster",
                val: mode === "arrival" ? students.length : sessionRoster.length,
                cls: "text-slate-900",
              },
              { label: "Present", val: counts.present, cls: "text-emerald-700" },
              { label: "Absent", val: counts.absent, cls: "text-red-700" },
              { label: "Late", val: counts.late, cls: "text-amber-700" },
              { label: "Excused", val: counts.excused, cls: "text-sky-700" },
              { label: "Sick Bay", val: counts.sick, cls: "text-rose-700" },
            ].map((item) => (
              <div key={item.label} className="card px-4 py-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {item.label}
                </div>
                <div className={`mt-1 text-2xl font-extrabold ${item.cls}`}>
                  {item.val}
                </div>
              </div>
            ))}
          </div>

          {/* Scanner & Period / Session Cards */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="card min-w-0 p-4 sm:p-6">
              <div className="flex items-start gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-forest">
                  <QrCode size={18} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900">
                    {mode === "arrival"
                      ? "QR Camp Arrival Check-In"
                      : "QR / Registration Scanner"}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {mode === "arrival"
                      ? "Scan student ID card QR or enter ID to mark as Arrived at camp"
                      : "Scan student ID card QR or enter registration ID (e.g. IND26-B0001 / IND26-G0001)"}
                  </p>
                </div>
              </div>
              <form onSubmit={scan} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  ref={qrInputRef}
                  className="input w-full font-mono sm:min-w-0 sm:flex-1"
                  value={qr}
                  onChange={(e) => setQr(e.target.value)}
                  placeholder="IND26-B0001 / IND26-G0001"
                  disabled={
                    mode === "arrival" ? !canManageArrival : !canMarkSelectedPeriod
                  }
                />
                <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap shrink-0">
                  <button
                    type="submit"
                    disabled={
                      mode === "arrival" ? !canManageArrival : !canMarkSelectedPeriod
                    }
                    className="btn flex-1 sm:flex-initial text-xs sm:text-sm whitespace-nowrap"
                  >
                    {mode === "arrival" ? "Mark Arrived" : "Mark Present"}
                  </button>
                  <button
                    type="button"
                    disabled={
                      mode === "arrival" ? !canManageArrival : !canMarkSelectedPeriod
                    }
                    onClick={() => {
                      unlockScanAudio();
                      setCamScanFeedback(null);
                      setCameraOpen(true);
                    }}
                    className="btn-secondary flex-1 sm:flex-initial text-xs sm:text-sm whitespace-nowrap"
                    title="Scan student ID QR code using device camera"
                  >
                    <Camera size={15} /> Scan Phone QR
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      unlockScanAudio();
                      setScanAudioVoice((v) => !v);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition whitespace-nowrap ${
                      scanAudioVoice
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-slate-200 bg-slate-50 text-slate-500"
                    }`}
                    title="Toggle beep & read student name aloud on QR scan"
                  >
                    {scanAudioVoice ? <Volume2 size={15} /> : <VolumeX size={15} />}
                    <span>{scanAudioVoice ? "Voice ON" : "Muted"}</span>
                  </button>
                </div>
              </form>
            </div>

            <div className="card min-w-0 p-4 sm:p-6 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
                    <ClipboardCheck size={18} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-slate-900">
                      Team Period & Teacher Assignment
                    </h2>
                    <p className="text-xs text-slate-500">
                      Choose a team period (teacher + mentor time window) or general session
                    </p>
                  </div>
                </div>
              </div>

              <select
                className="input w-full min-w-0 max-w-full text-xs font-semibold"
                value={visiblePeriods.length || canUseCustomSession ? selectedPeriodId : ""}
                onChange={(e) => setSelectedPeriodId(e.target.value)}
              >
                {visiblePeriods.length === 0 && !canUseCustomSession && (
                  <option value="" disabled>
                    No attendance-required periods assigned to you yet
                  </option>
                )}
                {visiblePeriods.map((p) => {
                  const tm = p.team_id ? teamMap.get(p.team_id) : null;
                  const clsId = teachingConfig.periodClassroomMap?.[p.id];
                  const cls = clsId ? classroomMap.get(clsId) || null : null;
                  const teacherLabel = formatPeriodTeachers(p);
                  return (
                    <option key={p.id} value={p.id}>
                      {formatDateDmy(p.period_date)} · {fmtTimeShort(p.start_time)}–{fmtTimeShort(p.end_time)} ·{" "}
                      {p.subject && p.subject !== p.period_name
                        ? `${p.period_name} (${p.subject})`
                        : p.period_name}
                      {p.is_joint
                        ? " [Joint Session]"
                        : cls
                        ? ` (${cls.code} · ${cls.name})`
                        : tm
                        ? ` (${tm.code} ${tm.name})`
                        : " (All Teams)"}
                      {teacherLabel !== "Unassigned" ? ` — ${teacherLabel}` : ""}
                    </option>
                  );
                })}
                {canUseCustomSession && (
                  <option value="custom">
                    {isFullAttendanceAdmin
                      ? "Custom / General Session"
                      : "My Team General Session"}
                  </option>
                )}
              </select>

              {selectedPeriod ? (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
                    canMarkSelectedPeriod
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-amber-200 bg-amber-50 text-amber-900"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      {canMarkSelectedPeriod ? (
                        <Clock size={13} className="text-emerald-600" />
                      ) : (
                        <Lock size={13} className="text-amber-700" />
                      )}
                      {formatDateDmy(selectedPeriod.period_date)} · {fmtTimeShort(selectedPeriod.start_time)}–{fmtTimeShort(selectedPeriod.end_time)} IST
                    </span>
                    <span>
                      {isCentralAdmin
                        ? "Admin Access (Always Open)"
                        : canMarkSelectedPeriod
                        ? "Window Open — Marking Enabled"
                        : !isAssignedToSelectedPeriod
                        ? "Read-Only (Not Assigned)"
                        : "Locked Outside Set Time Window"}
                    </span>
                  </div>
                  <div className="text-[11px] opacity-90">
                    {selectedPeriodClassroom ? "Classroom:" : "Team:"}{" "}
                    <strong className="uppercase">
                      {selectedPeriod.is_joint
                        ? "Joint Session (All Teams)"
                        : selectedPeriodClassroom
                        ? `${selectedPeriodClassroom.code} · ${selectedPeriodClassroom.name} (Mixed Teams)`
                        : selectedPeriodTeam
                        ? `${selectedPeriodTeam.code} · ${selectedPeriodTeam.name}`
                        : "All Teams"}
                    </strong>{" "}
                    {selectedPeriod.subject && (
                      <>
                        · Subject: <strong>{selectedPeriod.subject}</strong>{" "}
                      </>
                    )}
                    {selectedPeriod.venue && (
                      <>
                        · Venue: <strong>{selectedPeriod.venue}</strong>{" "}
                      </>
                    )}
                    {getPeriodTeacherIds(selectedPeriod).length === 0 &&
                    selectedPeriod.is_joint &&
                    selectedPeriod.allow_team_mentor ? (
                      <>
                        · Attendance By:{" "}
                        <strong>Team Mentors (Each Mentor Marks Own Team Only)</strong>
                      </>
                    ) : (
                      <>
                        · Teacher(s):{" "}
                        <strong>{formatPeriodTeachers(selectedPeriod)}</strong>
                        {selectedPeriod.allow_team_mentor && (
                          <>
                            {" "}
                            · Mentor:{" "}
                            <strong>
                              {selectedPeriodTeam?.mentor_id
                                ? teacherMap.get(selectedPeriodTeam.mentor_id)?.full_name || "Assigned"
                                : "Allowed"}
                            </strong>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ) : canUseCustomSession ? (
                <>
                  <input
                    className="input"
                    value={session}
                    onChange={(e) => setSession(e.target.value)}
                    placeholder="e.g. Day 1 – Orientation"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {presets.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setSession(p)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          session === p
                            ? "bg-forest text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-mint-soft hover:text-forest"
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-3 text-xs text-amber-900">
                  No attendance-required periods are assigned to you yet. Assigned periods will appear automatically once configured.
                </div>
              )}
            </div>
          </div>

          {/* Register Table */}
          <div className="card overflow-hidden min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <div className="font-bold text-sm text-slate-900">
                  {mode === "arrival"
                    ? "Camp arrival check-in list"
                    : selectedPeriod
                    ? `${selectedPeriod.period_name} (${selectedPeriodTeam ? selectedPeriodTeam.code : isFullAttendanceAdmin || (profile?.id && getPeriodTeacherIds(selectedPeriod).includes(profile.id)) ? "All Teams" : "My Team"}) register`
                    : !isFullAttendanceAdmin && mentoredTeamIds.size > 0
                    ? "My Mentored Team register"
                    : "Student attendance register"}{" "}
                  <span className="ml-1 font-normal text-slate-400">
                    ({filtered.length} students)
                  </span>
                </div>
                {mode === "session" &&
                  canMarkSelectedPeriod &&
                  filtered.some((s) => !status[s.id] && !s.is_sick) && (
                    <button
                      type="button"
                      disabled={bulkMarking}
                      onClick={markUnmarkedPresent}
                      className="rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition disabled:opacity-50"
                    >
                      {bulkMarking
                        ? "Marking..."
                        : `Mark ${filtered.filter((s) => !status[s.id] && !s.is_sick).length} Unmarked Present`}
                    </button>
                  )}
              </div>
              <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:flex-wrap sm:items-center">
                <div className="col-span-2 flex items-center gap-2 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5 min-w-0 sm:w-52">
                  <Search size={14} className="text-slate-400 shrink-0" />
                  <input
                    className="w-full min-w-0 bg-transparent text-xs outline-none placeholder:text-slate-400"
                    placeholder="Filter student or ID..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>

                <select
                  value={attStatusFilter}
                  onChange={(e) => setAttStatusFilter(e.target.value)}
                  className="w-full sm:w-auto min-w-0 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
                >
                  <option value="all">
                    {mode === "arrival" ? "All Arrival Statuses" : "All Statuses"}
                  </option>
                  {mode === "arrival" ? (
                    <>
                      <option value="arrived">Arrived</option>
                      <option value="not_arrived">Not Arrived</option>
                    </>
                  ) : (
                    <>
                      <option value="unmarked">Unmarked</option>
                      <option value="present">Present</option>
                      <option value="absent">Absent</option>
                      <option value="late">Late</option>
                      <option value="excused">Excused</option>
                      <option value="sick">Sick</option>
                    </>
                  )}
                </select>

                {teams.length > 0 &&
                  !selectedPeriod?.team_id &&
                  (isFullAttendanceAdmin || mentoredTeamIds.size > 1) && (
                    <select
                      value={teamFilter}
                      onChange={(e) => setTeamFilter(e.target.value)}
                      className="w-full sm:w-auto min-w-0 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
                    >
                      <option value="all">
                        {isFullAttendanceAdmin ? "All Teams" : "All My Teams"}
                      </option>
                      {(isFullAttendanceAdmin
                        ? teams
                        : teams.filter((t) => mentoredTeamIds.has(t.id))
                      ).map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.code} · {t.name}
                        </option>
                      ))}
                      {isFullAttendanceAdmin && (
                        <option value="__missing__">Unassigned Team</option>
                      )}
                    </select>
                  )}

                {divisionOptions.length > 1 && (
                  <select
                    value={divisionFilter}
                    onChange={(e) => setDivisionFilter(e.target.value)}
                    className="w-full sm:w-auto min-w-0 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
                  >
                    <option value="all">All Divisions</option>
                    {divisionOptions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={genderFilter}
                  onChange={(e) => setGenderFilter(e.target.value)}
                  className="w-full sm:w-auto min-w-0 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
                >
                  <option value="all">All Genders</option>
                  <option value="MALE">MALE</option>
                  <option value="FEMALE">FEMALE</option>
                </select>

                {(search ||
                  attStatusFilter !== "all" ||
                  teamFilter !== "all" ||
                  divisionFilter !== "all" ||
                  genderFilter !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setAttStatusFilter("all");
                      setTeamFilter("all");
                      setDivisionFilter("all");
                      setGenderFilter("all");
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    <X size={12} /> Clear
                  </button>
                )}
              </div>
            </div>

            {/* Quick Filter Pills */}
            {mode === "session" && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-[#eef2ef] bg-[#fafcfb] px-5 py-2.5">
                {[
                  { key: "all", label: `All (${sessionRoster.length})` },
                  {
                    key: "unmarked",
                    label: `Unmarked (${
                      Math.max(
                        0,
                        sessionRoster.length -
                          counts.present -
                          counts.absent -
                          counts.late -
                          counts.excused -
                          counts.sick
                      )
                    })`,
                  },
                  { key: "present", label: `Present (${counts.present})` },
                  { key: "absent", label: `Absent (${counts.absent})` },
                  { key: "late", label: `Late (${counts.late})` },
                  { key: "excused", label: `Excused (${counts.excused})` },
                  { key: "sick", label: `Sick (${counts.sick})` },
                ].map((pill) => (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setAttStatusFilter(pill.key)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      attStatusFilter === pill.key
                        ? "bg-forest text-white shadow-sm"
                        : "bg-white text-slate-600 border border-[#dce4df] hover:bg-mint-soft hover:text-forest"
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            )}

            {/* Mobile Card View */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {pagedFiltered.map((s) => {
                const tm = s.team_id ? teamMap.get(s.team_id) : null;
                return (
                  <div key={s.id} className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 truncate">
                          {s.full_name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                            {s.registration_no || "—"}
                          </span>
                          {tm && (
                            <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[10px] font-semibold text-forest">
                              {tm.code}
                            </span>
                          )}
                          {s.division && (
                            <span className="text-[11px] text-slate-500">
                              {s.division}
                            </span>
                          )}
                          {s.is_sick && (
                            <span className="rounded-full bg-rose-100 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                              SICK · {s.sick_reason || "Medical Rest"}
                            </span>
                          )}
                        </div>
                      </div>
                      {mode === "session" && !s.is_sick && status[s.id] && canDelete && canMarkSelectedPeriod && (
                        <button
                          title="Clear mark"
                          onClick={() => clearMark(s.id, s.full_name)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                    {mode === "arrival" ? (
                      <button
                        type="button"
                        disabled={!canManageArrival}
                        onClick={() => toggleArrival(s.id, !s.arrived, s.full_name)}
                        className={`w-full rounded-xl py-2.5 text-xs font-semibold transition disabled:opacity-50 ${
                          s.arrived
                            ? "bg-emerald-700 text-white shadow-sm"
                            : "border border-[#d6e2dc] bg-mint-soft text-forest hover:bg-emerald-100"
                        }`}
                      >
                        {s.arrived ? "Arrived ✓ (Tap to Undo)" : "Mark Arrived at Camp"}
                      </button>
                    ) : s.is_sick ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800">
                        <span className="inline-flex items-center gap-1.5">
                          <Lock size={13} /> Sick ({s.sick_reason || "Medical Rest"}) — Cannot Take Attendance
                        </span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          {
                            key: "present",
                            label: "Present",
                            active: "bg-emerald-700 text-white shadow-sm",
                            idle: "bg-emerald-50 text-emerald-800",
                          },
                          {
                            key: "absent",
                            label: "Absent",
                            active: "bg-red-700 text-white shadow-sm",
                            idle: "bg-red-50 text-red-700",
                          },
                          {
                            key: "late",
                            label: "Late",
                            active: "bg-amber-600 text-white shadow-sm",
                            idle: "bg-amber-50 text-amber-800",
                          },
                          {
                            key: "excused",
                            label: "Excused",
                            active: "bg-sky-700 text-white shadow-sm",
                            idle: "bg-sky-50 text-sky-800",
                          },
                        ].map((opt) => (
                          <button
                            key={opt.key}
                            disabled={!canMarkSelectedPeriod}
                            onClick={() => mark(s.id, opt.key, s.full_name)}
                            className={`rounded-xl py-2 text-xs font-semibold transition disabled:opacity-50 ${
                              status[s.id] === opt.key ? opt.active : opt.idle
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {!filtered.length && (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm text-slate-400">
                    {mode === "session" && !selectedPeriod && !canUseCustomSession
                      ? "No attendance-required periods are assigned to you yet."
                      : mode === "session" && arrivedStudents.length === 0
                      ? "No students have arrived at camp yet."
                      : mode === "session" && selectedPeriod && sessionRoster.length === 0
                      ? `No arrived students are assigned to ${selectedPeriodTeam?.name || "this period"} yet.`
                      : baseStudents.length
                      ? "No students match your filter."
                      : "Add students first to begin check-in."}
                  </p>
                  {mode === "session" && arrivedStudents.length === 0 && canManageArrival && (
                    <button
                      type="button"
                      onClick={() => setMode("arrival")}
                      className="btn text-xs"
                    >
                      <UserCheck size={14} /> Go to Camp Arrival Check-In
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Registration ID</th>
                    <th>Team</th>
                    <th>Division</th>
                    <th>{mode === "arrival" ? "Camp Arrival" : "Status"}</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedFiltered.map((s) => {
                    const tm = s.team_id ? teamMap.get(s.team_id) : null;
                    return (
                      <tr key={s.id} className={s.is_sick ? "bg-rose-50/40" : undefined}>
                        <td className="font-semibold text-slate-900">
                          <div>{s.full_name}</div>
                          {s.is_sick && (
                            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                              SICK · {s.sick_reason || "Medical Rest"}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-700">
                            {s.registration_no || "—"}
                          </span>
                        </td>
                        <td>
                          {tm ? (
                            <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-forest">
                              {tm.code} · {tm.name}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="text-xs text-slate-600">{s.division || "—"}</td>
                        <td>
                          {mode === "arrival" ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={!canManageArrival}
                                onClick={() => toggleArrival(s.id, !s.arrived, s.full_name)}
                                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                                  s.arrived
                                    ? "bg-emerald-700 text-white shadow-sm"
                                    : "bg-mint-soft text-forest hover:bg-emerald-100"
                                }`}
                              >
                                {s.arrived ? "Arrived ✓" : "Mark Arrived"}
                              </button>
                              {s.arrived && s.arrived_at && (
                                <span className="text-[11px] text-slate-400">
                                  {formatIstTimeOnly12h(s.arrived_at)}
                                </span>
                              )}
                            </div>
                          ) : s.is_sick ? (
                            <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800">
                              <Lock size={13} />
                              Marked Sick ({s.sick_reason || "Medical Rest"}) — Attendance Locked
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {[
                                {
                                  key: "present",
                                  label: "Present",
                                  active: "bg-emerald-700 text-white shadow-sm",
                                  idle: "bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
                                },
                                {
                                  key: "absent",
                                  label: "Absent",
                                  active: "bg-red-700 text-white shadow-sm",
                                  idle: "bg-red-50 text-red-700 hover:bg-red-100",
                                },
                                {
                                  key: "late",
                                  label: "Late",
                                  active: "bg-amber-600 text-white shadow-sm",
                                  idle: "bg-amber-50 text-amber-800 hover:bg-amber-100",
                                },
                                {
                                  key: "excused",
                                  label: "Excused",
                                  active: "bg-sky-700 text-white shadow-sm",
                                  idle: "bg-sky-50 text-sky-800 hover:bg-sky-100",
                                },
                              ].map((opt) => (
                                <button
                                  key={opt.key}
                                  disabled={!canMarkSelectedPeriod}
                                  onClick={() => mark(s.id, opt.key, s.full_name)}
                                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                                    status[s.id] === opt.key ? opt.active : opt.idle
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                              {status[s.id] && markTimes[s.id] && (
                                <span className="font-mono text-[11px] text-slate-400">
                                  {formatIstTimeOnly12h(markTimes[s.id])}
                                </span>
                              )}
                              {status[s.id] && canDelete && canMarkSelectedPeriod && (
                                <button
                                  title="Clear mark"
                                  onClick={() => clearMark(s.id, s.full_name)}
                                  className="ml-1 rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!filtered.length && (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm text-slate-400">
                    {mode === "session" && !selectedPeriod && !canUseCustomSession
                      ? "No attendance-required periods are assigned to you yet."
                      : mode === "session" && arrivedStudents.length === 0
                      ? "No students have arrived at camp yet. Switch to Camp Arrival Check-In to check students in first."
                      : mode === "session" && selectedPeriod && sessionRoster.length === 0
                      ? `No arrived students are assigned to ${selectedPeriodTeam?.name || "this period"} yet.`
                      : baseStudents.length
                      ? "No students match your filter."
                      : "Add students first to begin check-in."}
                  </p>
                  {mode === "session" && arrivedStudents.length === 0 && canManageArrival && (
                    <button
                      type="button"
                      onClick={() => setMode("arrival")}
                      className="btn text-xs"
                    >
                      <UserCheck size={14} /> Open Camp Arrival Check-In
                    </button>
                  )}
                </div>
              )}
            </div>

            <TablePagination
              page={attPage}
              pageSize={attPageSize}
              totalItems={filtered.length}
              onPageChange={setAttPage}
              onPageSizeChange={setAttPageSize}
            />
          </div>
        </>
      )}

      {/* Add / Edit Period Modal */}
      {periodModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={savePeriod}
            className="card w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingPeriodId && pSessionId
                    ? `Assign Period · ${
                        pIsJoint
                          ? "Joint Session"
                          : pTeamId && teamMap.get(pTeamId)
                          ? `${teamMap.get(pTeamId)?.code} ${teamMap.get(pTeamId)?.name}`
                          : "Period"
                      }`
                    : editingPeriodId
                    ? "Edit Team Period & Teacher"
                    : "Add Team Period & Teacher"}
                </h2>
                <p className="text-xs text-slate-500">
                  {editingPeriodId && pSessionId
                    ? "Synced from Programme Schedule — set Subject, Teacher(s), and Venue for this team"
                    : "Set team periods, subject, assigned teacher(s), venue, and attendance window"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPeriodModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {editingPeriodId && pSessionId && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 space-y-0.5">
                  <div className="font-bold">
                    {pName} ·{" "}
                    {pIsJoint
                      ? "Joint Session (All Teams)"
                      : pTeamId && teamMap.get(pTeamId)
                      ? `${teamMap.get(pTeamId)?.code} · ${teamMap.get(pTeamId)?.name}`
                      : "All Teams"}
                  </div>
                  <div className="font-mono text-[11px] opacity-90">
                    {pDate} · {pStart}–{pEnd} IST (from Programme Schedule)
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Subject / Topic <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1.5"
                    value={pSubject}
                    onChange={(e) => setPSubject(e.target.value)}
                    placeholder="e.g. Quran & Tajwid / Leadership"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Venue / Classroom
                  <input
                    className="input mt-1.5"
                    value={pVenue}
                    onChange={(e) => setPVenue(e.target.value)}
                    placeholder={pIsJoint ? "Joint venue" : "e.g. Hall B / Room 2"}
                  />
                </label>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Assigned Teacher(s) ({pTeacherIds.length} selected)
                  </span>
                  <input
                    type="text"
                    value={pTeacherSearch}
                    onChange={(e) => setPTeacherSearch(e.target.value)}
                    placeholder="Search teacher..."
                    className="rounded-full border border-[#d6e0da] bg-white px-3 py-1 text-[11px] outline-none w-40"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-[#dce4df] bg-white divide-y divide-[#eef2ef]">
                  {teachers
                    .filter((t) => {
                      const q = pTeacherSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        t.full_name.toLowerCase().includes(q) ||
                        t.role.toLowerCase().includes(q)
                      );
                    })
                    .sort((a, b) => {
                      const at = a.role === "teacher" ? 0 : 1;
                      const bt = b.role === "teacher" ? 0 : 1;
                      if (at !== bt) return at - bt;
                      return a.full_name.localeCompare(b.full_name);
                    })
                    .map((t) => {
                      const checked = pTeacherIds.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => togglePeriodTeacher(t.id)}
                          className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                            checked
                              ? "bg-mint-soft text-forest font-semibold"
                              : "hover:bg-slate-50 text-slate-700"
                          }`}
                        >
                          <span>
                            {t.full_name}{" "}
                            <span className="text-[10px] opacity-70 capitalize">
                              ({t.role.replaceAll("_", " ")})
                            </span>
                          </span>
                          {checked && <Check size={14} className="text-forest shrink-0" />}
                        </button>
                      );
                    })}
                </div>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Teacher Display Name (optional)
                <input
                  className="input mt-1.5"
                  value={pTeacherName}
                  onChange={(e) => setPTeacherName(e.target.value)}
                  placeholder="Auto-filled from selected teacher(s)"
                />
              </label>

              {(!editingPeriodId || !pSessionId) && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Team
                      <select
                        className="input mt-1.5"
                        value={pTeamId}
                        onChange={(e) => setPTeamId(e.target.value)}
                      >
                        <option value="">All Teams</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.code} · {t.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block text-xs font-semibold text-slate-700">
                      Date <span className="text-red-500">*</span>
                      <input
                        type="date"
                        required
                        className="input mt-1.5"
                        value={pDate}
                        onChange={(e) => setPDate(e.target.value)}
                      />
                    </label>
                  </div>

                  <label className="block text-xs font-semibold text-slate-700">
                    Period / Session Name <span className="text-red-500">*</span>
                    <input
                      required
                      className="input mt-1.5"
                      value={pName}
                      onChange={(e) => setPName(e.target.value)}
                      placeholder="e.g. Period 1 · Morning Session"
                    />
                  </label>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Start Time (IST) <span className="text-red-500">*</span>
                      <input
                        type="time"
                        required
                        className="input mt-1.5"
                        value={pStart}
                        onChange={(e) => setPStart(e.target.value)}
                      />
                    </label>

                    <label className="block text-xs font-semibold text-slate-700">
                      End Time (IST) <span className="text-red-500">*</span>
                      <input
                        type="time"
                        required
                        className="input mt-1.5"
                        value={pEnd}
                        onChange={(e) => setPEnd(e.target.value)}
                      />
                    </label>
                  </div>
                </>
              )}

              <div className="space-y-2.5 rounded-xl border border-[#e3eae6] bg-[#f8faf9] p-4">
                <label className="flex items-start gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pAttendanceRequired}
                    onChange={(e) => setPAttendanceRequired(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-forest"
                  />
                  <span>
                    Attendance needed for this period (only assigned team students, within time window)
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pAllowMentor}
                    onChange={(e) => setPAllowMentor(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-forest"
                  />
                  <span>
                    Allow Team Mentor to also mark attendance for their team during this period
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pEnforceWindow}
                    onChange={(e) => setPEnforceWindow(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-forest"
                  />
                  <span>
                    Enforce set date & time window ({pStart}–{pEnd}) for Teacher & Team Mentor
                  </span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setPeriodModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingPeriod} className="btn">
                {savingPeriod ? "Saving..." : editingPeriodId ? "Save Period" : "Create Period"}
              </button>
            </div>
          </form>
        </div>
      )}
      {cameraOpen && (
        <QrCameraScannerModal
          title={
            mode === "arrival"
              ? "Scan Camp Arrival QR"
              : selectedPeriod
              ? `Scan QR · ${selectedPeriod.period_name}`
              : "Scan Student QR"
          }
          subtitle={
            mode === "arrival"
              ? "Point camera at student ID card QR code to mark Arrived."
              : selectedPeriodClassroom
              ? `Only arrived students in ${selectedPeriodClassroom.code} · ${selectedPeriodClassroom.name} will be marked Present.`
              : selectedPeriodTeam
              ? `Only arrived students in ${selectedPeriodTeam.code} · ${selectedPeriodTeam.name} will be marked Present.`
              : "Only arrived students assigned to you will be marked Present."
          }
          statusMessage={camScanFeedback}
          audioVoiceEnabled={scanAudioVoice}
          onToggleAudioVoice={setScanAudioVoice}
          onScan={async (code) => {
            await processQrCode(code);
          }}
          onClose={() => setCameraOpen(false)}
        />
      )}
      {classroomsOpen && (
        <TeachingClassroomsModal
          config={teachingConfig}
          students={students}
          teams={teams}
          teachers={teachers}
          teachingSessions={sessionsList.filter(
            (s) =>
              (s.session_kind === "team" || (!s.session_kind && !s.is_joint)) &&
              s.session_kind !== "non_teaching" &&
              s.session_kind !== "counter_staff" &&
              s.session_kind !== "morning_walk" &&
              s.session_kind !== "mentor_activity"
          )}
          onSave={async (nextCfg) => {
            const {
              data: { session: authSess },
            } = await supabase.auth.getSession();
            const tcRes = await fetch("/api/teaching-classrooms", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(authSess?.access_token
                  ? { Authorization: `Bearer ${authSess.access_token}` }
                  : {}),
              },
              body: JSON.stringify({ action: "save_config", config: nextCfg, wing: activeWing }),
            });
            const tcJson = await tcRes.json();
            if (!tcRes.ok) throw new Error(tcJson.error || "Failed to save classrooms.");
            const savedCfg: TeachingClassroomsConfig = tcJson.config || nextCfg;

            // Sync periods for every Teaching Session matching savedCfg.sessionModes
            const nextPeriodMap: Record<string, string> = {
              ...(savedCfg.periodClassroomMap || {}),
            };
            const teachingTargets = sessionsList.filter(
              (s) =>
                (s.session_kind === "team" || (!s.session_kind && !s.is_joint)) &&
                s.session_kind !== "non_teaching" &&
                s.session_kind !== "counter_staff" &&
                s.session_kind !== "morning_walk" &&
                s.session_kind !== "mentor_activity"
            );

            for (const s of teachingTargets) {
              const targetMode =
                savedCfg.sessionModes?.[s.id] === "classroom" ? "classroom" : "team";
              const existing = periods.filter((p) => p.session_id === s.id);
              const attReq = s.attendance_required !== false;

              if (targetMode === "classroom") {
                const toDelete = existing
                  .filter((r) => r.team_id !== null || r.is_joint)
                  .map((r) => r.id);
                if (toDelete.length > 0) {
                  await supabase.from("camp_periods").delete().in("id", toDelete);
                  toDelete.forEach((id) => delete nextPeriodMap[id]);
                }

                const existingByCls = new Map<string, PeriodRow>();
                const orphans: string[] = [];
                existing
                  .filter((r) => r.team_id === null && !r.is_joint)
                  .forEach((r) => {
                    const cid = nextPeriodMap[r.id];
                    if (
                      cid &&
                      savedCfg.classrooms.some((c) => c.id === cid) &&
                      !existingByCls.has(cid)
                    ) {
                      existingByCls.set(cid, r);
                    } else {
                      orphans.push(r.id);
                    }
                  });
                if (orphans.length > 0) {
                  await supabase.from("camp_periods").delete().in("id", orphans);
                  orphans.forEach((id) => delete nextPeriodMap[id]);
                }

                for (const cls of savedCfg.classrooms) {
                  const prev = existingByCls.get(cls.id);
                  const clsTeachers = (cls.teacher_ids || []).filter(Boolean);
                  const clsTeacherNames = clsTeachers
                    .map((id) => teacherMap.get(id)?.full_name)
                    .filter(Boolean)
                    .join(", ");

                  if (prev) {
                    await supabase
                      .from("camp_periods")
                      .update({
                        period_date: s.session_date,
                        period_name: s.title,
                        subject: prev.subject || s.title,
                        start_time: s.start_time || "09:00",
                        end_time: s.end_time || "10:00",
                        is_joint: false,
                        allow_team_mentor: false,
                        attendance_required: attReq,
                        enforce_time_window: true,
                        venue: prev.venue || cls.venue || null,
                      })
                      .eq("id", prev.id);
                    nextPeriodMap[prev.id] = cls.id;
                  } else {
                    const { data: inserted } = await supabase
                      .from("camp_periods")
                      .insert({
                        session_id: s.id,
                        team_id: null,
                        is_joint: false,
                        period_date: s.session_date,
                        period_name: s.title,
                        subject: s.title,
                        start_time: s.start_time || "09:00",
                        end_time: s.end_time || "10:00",
                        venue: cls.venue || null,
                        teacher_id: clsTeachers[0] || null,
                        teacher_ids: clsTeachers,
                        teacher_name: clsTeacherNames || null,
                        allow_team_mentor: false,
                        attendance_required: attReq,
                        enforce_time_window: true,
                        ...(activeCampId ? { camp_id: activeCampId } : {}),
                      })
                      .select("id")
                      .single();
                    if (inserted?.id) {
                      nextPeriodMap[inserted.id] = cls.id;
                    }
                  }
                }
              } else {
                // Switch back to Camp Teams if it currently has classroom-mapped periods
                const hasCls = existing.some((r) => Boolean(nextPeriodMap[r.id]));
                if (hasCls) {
                  const nonTeamIds = existing
                    .filter((r) => r.team_id === null)
                    .map((r) => r.id);
                  if (nonTeamIds.length > 0) {
                    await supabase.from("camp_periods").delete().in("id", nonTeamIds);
                    nonTeamIds.forEach((id) => delete nextPeriodMap[id]);
                  }
                  const existingTeamIds = new Set(
                    existing.filter((r) => r.team_id).map((r) => r.team_id)
                  );
                  const missingTeams = teams.filter((t) => !existingTeamIds.has(t.id));
                  if (missingTeams.length > 0) {
                    await supabase.from("camp_periods").insert(
                      missingTeams.map((tm) => ({
                        session_id: s.id,
                        team_id: tm.id,
                        is_joint: false,
                        period_date: s.session_date,
                        period_name: s.title,
                        subject: s.title,
                        start_time: s.start_time || "09:00",
                        end_time: s.end_time || "10:00",
                        allow_team_mentor: true,
                        attendance_required: attReq,
                        enforce_time_window: true,
                        ...(activeCampId ? { camp_id: activeCampId } : {}),
                      }))
                    );
                  }
                }
              }
            }

            await fetch("/api/teaching-classrooms", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(authSess?.access_token
                  ? { Authorization: `Bearer ${authSess.access_token}` }
                  : {}),
              },
              body: JSON.stringify({
                action: "save_config",
                config: { ...savedCfg, periodClassroomMap: nextPeriodMap },
                wing: activeWing,
              }),
            });

            setFeedback({
              type: "ok",
              text: `Saved ${savedCfg.classrooms.length} Teaching Classrooms & synced Teaching Session periods.`,
            });
            await loadAllBaseData();
          }}
          onClose={() => setClassroomsOpen(false)}
        />
      )}
    </div>
  );
}
