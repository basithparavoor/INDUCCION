"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import { formatDateDmy, formatTimeRange12h } from "@/lib/dateTime";
import { HallTicketsModal } from "@/components/HallTicket";
import {
  exportHallArrangementMapPdf,
  exportHallDoorChartsPdf,
  exportVivaDeskLabelsPdf,
} from "@/components/ExamPrintables";
import {
  buildAutoHallSeatingPlan,
  formatHallSeatLabel,
  getStudentBenchSeat,
  resolveHallLayout,
  saveLocalHallLayout,
  type HallLayoutConfig,
  type HallSeatingRule,
} from "@/lib/examHallLayout";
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
  VIVA_SUBJECTS,
  VIVA_DEFAULT_MAX,
  WRITTEN_SECTIONS,
  WRITTEN_DEFAULT_MAX,
  calcCombinedExamStats,
  compareStudentsByExamSort,
  computeStudentRanks,
  describeExamSort,
  exportCallListPdf,
  exportParentsResultListPdf,
  extractClassOptions,
  formatBreakdownSummary,
  formatPercentageText,
  parseBreakdownStrings,
  sumStringBreakdown,
  toStringBreakdown,
  validateStringBreakdown,
  type SortDirection,
  type StringBreakdown,
  type StudentExamBreakdown,
  type StudentExamSortField,
} from "@/lib/examBreakdowns";
import {
  GraduationCap,
  Building2,
  Users,
  Ticket,
  ClipboardCheck,
  Search,
  Plus,
  Pencil,
  Trash2,
  Save,
  Download,
  FileText,
  Printer,
  Camera,
  Volume2,
  VolumeX,
  X,
  CheckCircle2,
  AlertCircle,
  QrCode,
  RefreshCw,
  UserCheck,
  Shield,
  Award,
  UserCog,
  LayoutGrid,
  ArrowLeftRight,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Phone,
  Sparkles,
  Wand2,
} from "lucide-react";

type ExamHall = {
  id: string;
  hall_code: string;
  hall_name: string;
  capacity: number | null;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  invigilator_id: string | null;
  invigilator_name: string | null;
  bench_count?: number | null;
  seats_per_bench?: number | null;
  benches_per_row?: number | null;
  seating_rule?: HallSeatingRule | null;
};

type VivaDesk = {
  id: string;
  desk_code: string;
  desk_name: string;
  desk_user_id: string | null;
  judge_1_name: string | null;
  judge_2_name: string | null;
  room_location: string | null;
};

type StaffProfile = {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
};

export default function FinalExamsAndVivaPage() {
  const {
    profile,
    session: authSession,
    can,
    roleTemplates,
    activeWing,
    activeCampId,
    boysCampId,
    campAccess,
    isWingReadOnly,
  } = useAuth();
  const canView = can("exams", "view");
  const canExport = can("exams", "export");
  const isExamAdmin =
    !isWingReadOnly &&
    (profile?.role === "super_admin" ||
      profile?.role === "girls_sub_admin" ||
      profile?.role === "camp_director" ||
      profile?.role === "camp_coordinator" ||
      profile?.role === "academic" ||
      campAccess.isSubAdmin ||
      campAccess.isCampusPrincipal);

  const isVivaDeskRole = profile?.role === "viva_desk";
  const isInvigilatorRole = profile?.role === "invigilator";

  const [tab, setTab] = useState<"written" | "halls" | "desks" | "viva">(
    isVivaDeskRole ? "viva" : isInvigilatorRole ? "halls" : "written"
  );

  const [students, setStudents] = useState<any[]>([]);
  const [halls, setHalls] = useState<ExamHall[]>([]);
  const [desks, setDesks] = useState<VivaDesk[]>([]);
  const [teams, setTeams] = useState<{ id: string; code: string; name: string }[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<StaffProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Admin Max Marks Configuration
  const [writtenMaxMarks, setWrittenMaxMarks] = useState<number>(WRITTEN_DEFAULT_MAX);
  const [vivaMaxMarks, setVivaMaxMarks] = useState<number>(VIVA_DEFAULT_MAX);
  const [writtenTitle, setWrittenTitle] = useState("Final Written Examination");
  const [vivaTitle, setVivaTitle] = useState("Final Viva Voce");
  const [maxMarksOpen, setMaxMarksOpen] = useState(false);
  const [cfgWrittenMax, setCfgWrittenMax] = useState(String(WRITTEN_DEFAULT_MAX));
  const [cfgVivaMax, setCfgVivaMax] = useState(String(VIVA_DEFAULT_MAX));
  const [cfgWrittenTitle, setCfgWrittenTitle] = useState("Final Written Examination");
  const [cfgVivaTitle, setCfgVivaTitle] = useState("Final Viva Voce");
  const [savingConfig, setSavingConfig] = useState(false);

  // Filters & Drafts for Written Marks
  const [search, setSearch] = useState("");
  const [hallFilter, setHallFilter] = useState("all");
  const [deskFilter, setDeskFilter] = useState("all");
  const [classFilter, setClassFilter] = useState("all");
  const [passFilter, setPassFilter] = useState("all");
  const [arrivedOnly, setArrivedOnly] = useState(true);
  const [sortField, setSortField] = useState<StudentExamSortField>("rank");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");
  const [showMarkings, setShowMarkings] = useState(true);
  const [showWrittenSections, setShowWrittenSections] = useState(false);
  const [expandedStudentIds, setExpandedStudentIds] = useState<Set<string>>(
    () => new Set()
  );
  const [breakdownsMap, setBreakdownsMap] = useState<Record<string, StudentExamBreakdown>>({});
  const [writtenDrafts, setWrittenDrafts] = useState<
    Record<
      string,
      { marks: string; sections: StringBreakdown; remarks: string; passStatus: string }
    >
  >({});
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);

  // Viva Desk Drafts (unified single score per student)
  const [selectedDeskId, setSelectedDeskId] = useState<string>("all");
  const [vivaDrafts, setVivaDrafts] = useState<
    Record<
      string,
      {
        total: string;
        subjects: StringBreakdown;
        remarks: string;
        passStatus: string;
      }
    >
  >({});

  // Hall Attendance / Invigilator View & Bench Arrangement Map
  const [selectedHallId, setSelectedHallId] = useState<string>("");
  const [hallSubView, setHallSubView] = useState<"attendance" | "map">("attendance");
  const [hallAttFilter, setHallAttFilter] = useState<"all" | "unmarked" | "present" | "absent">("all");
  const [hallQr, setHallQr] = useState("");
  const hallQrRef = useRef<HTMLInputElement | null>(null);
  const [hallCameraOpen, setHallCameraOpen] = useState(false);
  const [hallCamFeedback, setHallCamFeedback] = useState<QrScanStatusMessage>(null);
  const [hallAudioVoice, setHallAudioVoice] = useState(true);

  // Hall CRUD Modal
  const [hallModalOpen, setHallModalOpen] = useState(false);
  const [editingHallId, setEditingHallId] = useState<string | null>(null);
  const [hCode, setHCode] = useState("");
  const [hName, setHName] = useState("");
  const [hBenchCount, setHBenchCount] = useState("5");
  const [hSeatsPerBench, setHSeatsPerBench] = useState("4");
  const [hBenchesPerRow, setHBenchesPerRow] = useState("2");
  const [hSeatingRule, setHSeatingRule] = useState<HallSeatingRule>("one_per_team");
  const [hCapacity, setHCapacity] = useState("");
  const [hDate, setHDate] = useState("2026-12-24");
  const [hStart, setHStart] = useState("07:30");
  const [hEnd, setHEnd] = useState("09:00");
  const [hInvigId, setHInvigId] = useState("");
  const [hInvigName, setHInvigName] = useState("");
  const [savingHall, setSavingHall] = useState(false);
  const [layoutVersion, setLayoutVersion] = useState(0);

  // Auto-Assign Halls & Benches Modal + Interactive Seat Editor
  const [autoAssignOpen, setAutoAssignOpen] = useState(false);
  const [autoRule, setAutoRule] = useState<HallSeatingRule>("one_per_team");
  const [autoPool, setAutoPool] = useState<"arrived" | "all">("arrived");
  const [autoOnlyUnassigned, setAutoOnlyUnassigned] = useState(true);
  const [autoDistribution, setAutoDistribution] = useState<"balance" | "hall_by_hall">("balance");
  const [autoAllowOverflow, setAutoAllowOverflow] = useState(true);
  const [autoHallIds, setAutoHallIds] = useState<Set<string>>(new Set());
  const [runningAutoAssign, setRunningAutoAssign] = useState(false);

  const [movingStudent, setMovingStudent] = useState<any | null>(null);
  const [seatPicker, setSeatPicker] = useState<{
    hall: ExamHall;
    benchNo: number;
    seatPos: number;
    occupant: any | null;
  } | null>(null);
  const [seatPickerSearch, setSeatPickerSearch] = useState("");
  const [savingSeatAction, setSavingSeatAction] = useState(false);

  // Desk CRUD Modal
  const [deskModalOpen, setDeskModalOpen] = useState(false);
  const [editingDeskId, setEditingDeskId] = useState<string | null>(null);
  const [dCode, setDCode] = useState("");
  const [dName, setDName] = useState("");
  const [dUserId, setDUserId] = useState("");
  const [dJudge1, setDJudge1] = useState("");
  const [dJudge2, setDJudge2] = useState("");
  const [dRoom, setDRoom] = useState("");
  const [savingDesk, setSavingDesk] = useState(false);

  // Assign Students Modal (Hall or Desk)
  const [assignModal, setAssignModal] = useState<{
    kind: "hall" | "desk";
    target: ExamHall | VivaDesk;
  } | null>(null);
  const [assignSelectedIds, setAssignSelectedIds] = useState<Set<string>>(new Set());
  const [assignSearch, setAssignSearch] = useState("");
  const [assignOnlyUnassigned, setAssignOnlyUnassigned] = useState(true);
  const [savingAssign, setSavingAssign] = useState(false);

  // Hall Tickets Modal
  const [ticketStudents, setTicketStudents] = useState<any[] | null>(null);

  const callHallApi = async (payload: any) => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const res = await fetch("/api/exams/hall-seating", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
      },
      body: JSON.stringify({ ...payload, wing: activeWing }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "Hall operation failed.");
    return json;
  };

  const getAccessToken = async () => {
    if (authSession?.access_token) return authSession.access_token;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || "";
  };

  const load = async () => {
    setLoading(true);
    const targetCampId = activeCampId || boysCampId;
    const token = await getAccessToken();
    const [{ data: hl }, { data: dk }, { data: tm }, { data: profs }, { data: camp }, bdRes] =
      await Promise.all([
        supabase.from("exam_halls").select("*").order("hall_code"),
        supabase.from("viva_desks").select("*").order("desk_code"),
        supabase.from("teams").select("id,code,name,camp_id").order("code"),
        supabase
          .from("profiles")
          .select("id,full_name,email,role,permissions")
          .eq("active", true)
          .not("role", "in", "(divisional_head,sub_user)")
          .order("full_name"),
        targetCampId
          ? supabase
              .from("camps")
              .select(
                "written_exam_max_marks,viva_exam_max_marks,written_exam_title,viva_exam_title"
              )
              .eq("id", targetCampId)
              .maybeSingle()
          : supabase
              .from("camps")
              .select(
                "written_exam_max_marks,viva_exam_max_marks,written_exam_title,viva_exam_title"
              )
              .eq("code", activeWing === "girls" ? "INDUCCION-2026-GIRLS" : "INDUCCION-2026")
              .maybeSingle(),
        token
          ? fetch(`/api/exams/mark-breakdowns?wing=${activeWing}`, {
              cache: "no-store",
              headers: { Authorization: `Bearer ${token}` },
            })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          : Promise.resolve(null),
      ]);

    const loadedBreakdowns: Record<string, StudentExamBreakdown> =
      bdRes?.store?.students && typeof bdRes.store.students === "object"
        ? bdRes.store.students
        : {};
    setBreakdownsMap(loadedBreakdowns);

    const allHalls = ((hl as any[]) || []).filter((h) =>
      recordMatchesCamp(h, activeCampId, boysCampId)
    ) as ExamHall[];
    const allDesks = ((dk as any[]) || []).filter((d) =>
      recordMatchesCamp(d, activeCampId, boysCampId)
    ) as VivaDesk[];

    let stList: any[] = [];
    if (isExamAdmin || isWingReadOnly) {
      const { data: st } = await supabase
        .from("students")
        .select("*")
        .eq("archived", false)
        .order("full_name");
      stList = st || [];
    } else if (profile?.id) {
      const assignedHallIds = allHalls
        .filter((h) => h.invigilator_id === profile.id)
        .map((h) => h.id);
      const assignedDeskIds = allDesks
        .filter((d) => d.desk_user_id === profile.id)
        .map((d) => d.id);

      if (assignedHallIds.length > 0 && assignedDeskIds.length > 0) {
        const [{ data: stH }, { data: stD }] = await Promise.all([
          supabase.from("students").select("*").eq("archived", false).in("exam_hall_id", assignedHallIds).order("full_name"),
          supabase.from("students").select("*").eq("archived", false).in("viva_desk_id", assignedDeskIds).order("full_name"),
        ]);
        const merged = new Map<string, any>();
        [...(stH || []), ...(stD || [])].forEach((s) => merged.set(s.id, s));
        stList = Array.from(merged.values());
      } else if (assignedHallIds.length > 0) {
        const { data: stH } = await supabase
          .from("students")
          .select("*")
          .eq("archived", false)
          .in("exam_hall_id", assignedHallIds)
          .order("full_name");
        stList = stH || [];
      } else if (assignedDeskIds.length > 0) {
        const { data: stD } = await supabase
          .from("students")
          .select("*")
          .eq("archived", false)
          .in("viva_desk_id", assignedDeskIds)
          .order("full_name");
        stList = stD || [];
      }
    }

    setStudents(
      stList.filter((s) => studentMatchesWing(s, activeWing, activeCampId))
    );
    setHalls(allHalls);
    setDesks(allDesks);
    setTeams(
      ((tm as any[]) || []).filter((t) =>
        recordMatchesCamp(t, activeCampId, boysCampId)
      )
    );
    setStaffProfiles(
      ((profs as any[]) || []).filter((u) =>
        userBelongsToWing(u, activeWing, roleTemplates)
      ) as StaffProfile[]
    );

    if (camp) {
      setWrittenMaxMarks(Number(camp.written_exam_max_marks || WRITTEN_DEFAULT_MAX));
      setVivaMaxMarks(Number(camp.viva_exam_max_marks || VIVA_DEFAULT_MAX));
      setWrittenTitle(camp.written_exam_title || "Final Written Examination");
      setVivaTitle(camp.viva_exam_title || "Final Viva Voce");
    }

    const wDrafts: Record<
      string,
      { marks: string; sections: StringBreakdown; remarks: string; passStatus: string }
    > = {};
    const vDrafts: Record<
      string,
      {
        total: string;
        subjects: StringBreakdown;
        remarks: string;
        passStatus: string;
      }
    > = {};
    stList.forEach((s: any) => {
      const bd = loadedBreakdowns[s.id];
      const vivaScore =
        s.viva_marks ?? s.viva_judge1_marks ?? s.viva_judge2_marks ?? null;
      wDrafts[s.id] = {
        marks:
          s.written_exam_marks !== null && s.written_exam_marks !== undefined
            ? String(s.written_exam_marks)
            : "",
        sections: toStringBreakdown(bd?.written, WRITTEN_SECTIONS),
        remarks: s.written_exam_remarks || "",
        passStatus: s.final_pass_status || "pending",
      };
      vDrafts[s.id] = {
        total:
          vivaScore !== null && vivaScore !== undefined ? String(vivaScore) : "",
        subjects: toStringBreakdown(bd?.viva || bd?.viva_j1, VIVA_SUBJECTS),
        remarks: s.viva_remarks || "",
        passStatus: s.final_pass_status || "pending",
      };
    });
    setWrittenDrafts(wDrafts);
    setVivaDrafts(vDrafts);
    setLoading(false);
  };

  useEffect(() => {
    if (canView && profile?.id) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, profile?.id, activeWing, activeCampId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "halls" && !isVivaDeskRole) setTab("halls");
    else if (t === "desks" && isExamAdmin) setTab("desks");
    else if (t === "viva" && (isExamAdmin || isVivaDeskRole)) setTab("viva");
    else if (t === "written" && isExamAdmin) setTab("written");
  }, [isExamAdmin, isVivaDeskRole]);

  const hallMap = useMemo(() => new Map(halls.map((h) => [h.id, h])), [halls]);
  const deskMap = useMemo(() => new Map(desks.map((d) => [d.id, d])), [desks]);
  const teamMap = useMemo(
    () => new Map(teams.map((t) => [t.id, `${t.code} — ${t.name}`])),
    [teams]
  );
  const teamCodeMap = useMemo(
    () => new Map(teams.map((t) => [t.id, t.code || t.name])),
    [teams]
  );
  const profileMap = useMemo(
    () => new Map(staffProfiles.map((p) => [p.id, p])),
    [staffProfiles]
  );

  const hallLayoutMap = useMemo(() => {
    const map = new Map<string, HallLayoutConfig>();
    halls.forEach((h) => {
      const hs = students.filter((s) => s.exam_hall_id === h.id);
      map.set(h.id, resolveHallLayout(h, hs, teams.length || 4));
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [halls, students, teams.length, layoutVersion]);

  // Scoped Desks & Halls for Desk User / Invigilator
  const myDesks = useMemo(() => {
    if (isExamAdmin) return desks;
    return desks.filter((d) => d.desk_user_id === profile?.id);
  }, [desks, isExamAdmin, profile?.id]);

  const myHalls = useMemo(() => {
    if (isExamAdmin) return halls;
    return halls.filter((h) => h.invigilator_id === profile?.id);
  }, [halls, isExamAdmin, profile?.id]);

  // Auto-select desk / hall for Desk & Invigilator logins
  useEffect(() => {
    if (!isExamAdmin && myDesks.length > 0 && selectedDeskId === "all") {
      setSelectedDeskId(myDesks[0].id);
      setTab("viva");
    }
  }, [isExamAdmin, myDesks, selectedDeskId]);

  useEffect(() => {
    if (myHalls.length > 0 && !selectedHallId) {
      setSelectedHallId(myHalls[0].id);
      if (!isExamAdmin && !isVivaDeskRole) setTab("halls");
    }
  }, [myHalls, selectedHallId, isExamAdmin, isVivaDeskRole]);

  useEffect(() => {
    if (isExamAdmin && halls.length > 0 && !selectedHallId) {
      setSelectedHallId(halls[0].id);
    }
  }, [isExamAdmin, halls, selectedHallId]);

  const classOptions = useMemo(() => extractClassOptions(students), [students]);

  const examRankMap = useMemo(() => {
    const scope = students.filter((s) => {
      if (arrivedOnly && !s.arrived) return false;
      if (classFilter !== "all") {
        const cls = String(s.class_grade || "").trim();
        if (classFilter === "__missing__") return !cls;
        if (cls !== classFilter) return false;
      }
      return true;
    });
    return computeStudentRanks(scope, writtenMaxMarks, vivaMaxMarks);
  }, [students, arrivedOnly, classFilter, writtenMaxMarks, vivaMaxMarks]);

  // Filtered & Sorted Students for Written Marks & Results
  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = students.filter((s) => {
      if (arrivedOnly && !s.arrived) return false;
      if (classFilter !== "all") {
        const cls = String(s.class_grade || "").trim();
        if (classFilter === "__missing__") {
          if (cls) return false;
        } else if (cls !== classFilter) {
          return false;
        }
      }
      if (hallFilter !== "all") {
        if (hallFilter === "__missing__") {
          if (s.exam_hall_id) return false;
        } else if (s.exam_hall_id !== hallFilter) {
          return false;
        }
      }
      if (deskFilter !== "all") {
        if (deskFilter === "__missing__") {
          if (s.viva_desk_id) return false;
        } else if (s.viva_desk_id !== deskFilter) {
          return false;
        }
      }
      if (passFilter !== "all" && (s.final_pass_status || "pending") !== passFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.full_name?.toLowerCase().includes(q) ||
        s.registration_no?.toLowerCase().includes(q) ||
        s.hall_seat_no?.toLowerCase().includes(q) ||
        s.class_grade?.toLowerCase().includes(q) ||
        s.division?.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) =>
      compareStudentsByExamSort(
        a,
        b,
        sortField,
        sortDir,
        examRankMap,
        writtenMaxMarks,
        vivaMaxMarks
      )
    );
  }, [
    students,
    arrivedOnly,
    classFilter,
    hallFilter,
    deskFilter,
    passFilter,
    search,
    sortField,
    sortDir,
    examRankMap,
    writtenMaxMarks,
    vivaMaxMarks,
  ]);

  // Students for Active Viva Desk Sheet
  const vivaStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const myDeskIds = new Set(myDesks.map((d) => d.id));
    return students.filter((s) => {
      if (!s.viva_desk_id) return false;
      if (!isExamAdmin && !myDeskIds.has(s.viva_desk_id)) return false;
      if (selectedDeskId !== "all" && s.viva_desk_id !== selectedDeskId) return false;
      if (!q) return true;
      return (
        s.full_name?.toLowerCase().includes(q) ||
        s.registration_no?.toLowerCase().includes(q)
      );
    });
  }, [students, myDesks, isExamAdmin, selectedDeskId, search]);

  const {
    page: writtenPage,
    setPage: setWrittenPage,
    pageSize: writtenPageSize,
    setPageSize: setWrittenPageSize,
    pagedItems: pagedWrittenStudents,
  } = usePagination(filteredStudents, 10);

  const {
    page: vivaPage,
    setPage: setVivaPage,
    pageSize: vivaPageSize,
    setPageSize: setVivaPageSize,
    pagedItems: pagedVivaStudents,
  } = usePagination(vivaStudents, 10);

  // Students in Selected Exam Hall (Invigilator Attendance & Bench Map)
  const activeHall = selectedHallId ? hallMap.get(selectedHallId) || null : null;
  const activeHallLayout = useMemo(() => {
    if (!activeHall) return null;
    return (
      hallLayoutMap.get(activeHall.id) ||
      resolveHallLayout(activeHall, [], teams.length || 4)
    );
  }, [activeHall, hallLayoutMap, teams.length]);

  const allActiveHallStudents = useMemo(() => {
    if (!selectedHallId) return [];
    const spb = activeHallLayout?.seatsPerBench || teams.length || 4;
    return students
      .filter((s) => s.exam_hall_id === selectedHallId)
      .sort((a, b) => {
        const pa = getStudentBenchSeat(a, spb);
        const pb = getStudentBenchSeat(b, spb);
        if (pa && pb) {
          if (pa.bench !== pb.bench) return pa.bench - pb.bench;
          if (pa.seat !== pb.seat) return pa.seat - pb.seat;
        } else if (pa) return -1;
        else if (pb) return 1;
        return (a.hall_seat_no || a.full_name || "").localeCompare(
          b.hall_seat_no || b.full_name || "",
          undefined,
          { numeric: true }
        );
      });
  }, [students, selectedHallId, activeHallLayout, teams.length]);

  const hallStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allActiveHallStudents.filter((s) => {
      const att = s.written_exam_attendance || "unmarked";
      if (hallAttFilter !== "all" && att !== hallAttFilter) return false;
      if (!q) return true;
      return (
        s.full_name?.toLowerCase().includes(q) ||
        s.registration_no?.toLowerCase().includes(q) ||
        s.hall_seat_no?.toLowerCase().includes(q)
      );
    });
  }, [allActiveHallStudents, hallAttFilter, search]);

  // Save Max Marks Config
  const saveMaxMarks = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    const targetCampId = activeCampId || boysCampId;
    const cfgPayload = {
      written_exam_max_marks: Number(cfgWrittenMax || WRITTEN_DEFAULT_MAX),
      viva_exam_max_marks: Number(cfgVivaMax || VIVA_DEFAULT_MAX),
      written_exam_title: cfgWrittenTitle.trim() || "Final Written Examination",
      viva_exam_title: cfgVivaTitle.trim() || "Final Viva Voce",
    };
    let { error } = targetCampId
      ? await supabase.from("camps").update(cfgPayload).eq("id", targetCampId)
      : await supabase
          .from("camps")
          .update(cfgPayload)
          .eq("code", activeWing === "girls" ? "INDUCCION-2026-GIRLS" : "INDUCCION-2026");
    if (error && targetCampId) {
      const fb = await campOpsWrite({
        table: "camps",
        action: "update",
        id: targetCampId,
        payload: cfgPayload,
        wing: activeWing,
        token: authSession?.access_token,
      });
      error = fb.error as any;
    }
    setSavingConfig(false);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setMaxMarksOpen(false);
      setFeedback({ type: "ok", text: "Updated Written & Viva exam total marks." });
      await load();
    }
  };

  const updateWrittenTotalDirect = (studentId: string, value: string) => {
    setWrittenDrafts((prev) => {
      const cur = prev[studentId] || {
        marks: "",
        sections: toStringBreakdown(undefined, WRITTEN_SECTIONS),
        remarks: "",
        passStatus: "pending",
      };
      return {
        ...prev,
        [studentId]: {
          ...cur,
          marks: value,
          sections: toStringBreakdown(undefined, WRITTEN_SECTIONS),
        },
      };
    });
  };

  const updateVivaTotalDirect = (studentId: string, value: string) => {
    setVivaDrafts((prev) => {
      const cur = prev[studentId] || {
        total: "",
        subjects: toStringBreakdown(undefined, VIVA_SUBJECTS),
        remarks: "",
        passStatus: "pending",
      };
      return {
        ...prev,
        [studentId]: {
          ...cur,
          total: value,
          subjects: toStringBreakdown(undefined, VIVA_SUBJECTS),
        },
      };
    });
  };

  const updateWrittenSection = (studentId: string, secKey: string, value: string) => {
    setWrittenDrafts((prev) => {
      const cur = prev[studentId] || {
        marks: "",
        sections: toStringBreakdown(undefined, WRITTEN_SECTIONS),
        remarks: "",
        passStatus: "pending",
      };
      const nextSections = { ...cur.sections, [secKey]: value };
      const { hasAny, total } = sumStringBreakdown(nextSections, WRITTEN_SECTIONS);
      return {
        ...prev,
        [studentId]: {
          ...cur,
          sections: nextSections,
          marks: hasAny ? String(total) : "",
        },
      };
    });
  };

  const updateVivaSubject = (
    studentId: string,
    subjKey: string,
    value: string
  ) => {
    setVivaDrafts((prev) => {
      const cur = prev[studentId] || {
        total: "",
        subjects: toStringBreakdown(undefined, VIVA_SUBJECTS),
        remarks: "",
        passStatus: "pending",
      };
      const nextSubjects = { ...cur.subjects, [subjKey]: value };
      const { hasAny, total } = sumStringBreakdown(nextSubjects, VIVA_SUBJECTS);
      return {
        ...prev,
        [studentId]: {
          ...cur,
          subjects: nextSubjects,
          total: hasAny ? String(total) : "",
        },
      };
    });
  };

  // Save both Written & Viva marks together from Admin Final Exams tab
  const saveAdminStudentMarks = async (st: any) => {
    const wDraft = writtenDrafts[st.id] || {
      marks: "",
      sections: toStringBreakdown(undefined, WRITTEN_SECTIONS),
      remarks: "",
      passStatus: st.final_pass_status || "pending",
    };
    const vDraft = vivaDrafts[st.id] || {
      total: "",
      subjects: toStringBreakdown(undefined, VIVA_SUBJECTS),
      remarks: "",
      passStatus: st.final_pass_status || "pending",
    };

    const secErr = validateStringBreakdown(wDraft.sections, WRITTEN_SECTIONS);
    if (secErr) {
      setFeedback({ type: "err", text: secErr });
      return;
    }
    const vivaErr = validateStringBreakdown(vDraft.subjects, VIVA_SUBJECTS);
    if (vivaErr) {
      setFeedback({ type: "err", text: `Viva: ${vivaErr}` });
      return;
    }

    const wSum = sumStringBreakdown(wDraft.sections, WRITTEN_SECTIONS);
    const writtenVal = wSum.hasAny
      ? wSum.total
      : wDraft.marks.trim() === ""
      ? null
      : Number(wDraft.marks);
    if (
      writtenVal !== null &&
      (Number.isNaN(writtenVal) || writtenVal < 0 || writtenVal > writtenMaxMarks)
    ) {
      setFeedback({
        type: "err",
        text: `Written mark must be between 0 and ${writtenMaxMarks}.`,
      });
      return;
    }

    const vSum = sumStringBreakdown(vDraft.subjects, VIVA_SUBJECTS);
    const vivaVal = vSum.hasAny
      ? vSum.total
      : vDraft.total.trim() === ""
      ? null
      : Number(vDraft.total);
    if (
      vivaVal !== null &&
      (Number.isNaN(vivaVal) || vivaVal < 0 || vivaVal > vivaMaxMarks)
    ) {
      setFeedback({
        type: "err",
        text: `Viva mark must be between 0 and ${vivaMaxMarks}.`,
      });
      return;
    }

    const passStatus = wDraft.passStatus || "pending";
    setSavingStudentId(st.id);
    const token = await getAccessToken();

    let { error } = await supabase.rpc("save_written_exam_marks", {
      p_student_id: st.id,
      p_marks: writtenVal,
      p_remarks: wDraft.remarks.trim() || null,
      p_pass_status: passStatus,
    });
    if (error) {
      const fb = await campOpsWrite({
        table: "students",
        action: "update",
        id: st.id,
        payload: {
          written_exam_marks: writtenVal,
          written_exam_remarks: wDraft.remarks.trim() || null,
          final_pass_status: passStatus,
          written_exam_graded_at: new Date().toISOString(),
          written_exam_graded_by: profile?.id || null,
        },
        wing: activeWing,
        token,
      });
      error = fb.error as any;
    }

    if (!error) {
      let { error: vErr } = await supabase.rpc("save_viva_marks", {
        p_student_id: st.id,
        p_judge1_marks: vivaVal,
        p_judge2_marks: null,
        p_remarks: vDraft.remarks.trim() || null,
        p_pass_status: passStatus,
      });
      if (vErr) {
        const fbV = await campOpsWrite({
          table: "students",
          action: "update",
          id: st.id,
          payload: {
            viva_judge1_marks: vivaVal,
            viva_judge2_marks: null,
            viva_marks: vivaVal,
            viva_remarks: vDraft.remarks.trim() || null,
            final_pass_status: passStatus,
            viva_graded_at: new Date().toISOString(),
            viva_graded_by: profile?.id || null,
          },
          wing: activeWing,
          token,
        });
        vErr = fbV.error as any;
      }
      if (vErr) error = vErr;
    }

    if (!error && token) {
      const bdRes = await fetch("/api/exams/mark-breakdowns", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          wing: activeWing,
          studentId: st.id,
          mode: "both",
          written: parseBreakdownStrings(wDraft.sections, WRITTEN_SECTIONS) || null,
          viva: parseBreakdownStrings(vDraft.subjects, VIVA_SUBJECTS) || null,
        }),
      })
        .then((r) => r.json())
        .catch(() => null);
      if (bdRes?.error) {
        error = { message: bdRes.error } as any;
      }
    }

    setSavingStudentId(null);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      const stats = calcCombinedExamStats(
        writtenVal,
        vivaVal,
        writtenMaxMarks,
        vivaMaxMarks
      );
      setFeedback({
        type: "ok",
        text: `Saved ${st.full_name}: Written ${writtenVal ?? "—"}/${writtenMaxMarks} · Viva ${vivaVal ?? "—"}/${vivaMaxMarks} · Total ${stats.totalObtained ?? "—"}/${stats.totalMax} (${stats.percentageText}).`,
      });
      await load();
    }
  };

  // Save Viva Marks (unified single evaluation with 6-subject breakdown /60)
  const saveVivaMark = async (st: any) => {
    const d = vivaDrafts[st.id];
    if (!d) return;
    const vivaErr = validateStringBreakdown(d.subjects, VIVA_SUBJECTS);
    if (vivaErr) {
      setFeedback({ type: "err", text: vivaErr });
      return;
    }
    const vSum = sumStringBreakdown(d.subjects, VIVA_SUBJECTS);
    const vivaVal = vSum.hasAny
      ? vSum.total
      : d.total.trim() === ""
      ? null
      : Number(d.total);
    if (
      vivaVal !== null &&
      (Number.isNaN(vivaVal) || vivaVal < 0 || vivaVal > vivaMaxMarks)
    ) {
      setFeedback({
        type: "err",
        text: `Viva mark must be between 0 and ${vivaMaxMarks}.`,
      });
      return;
    }
    setSavingStudentId(st.id);
    const token = await getAccessToken();
    let { error } = await supabase.rpc("save_viva_marks", {
      p_student_id: st.id,
      p_judge1_marks: vivaVal,
      p_judge2_marks: null,
      p_remarks: d.remarks.trim() || null,
      p_pass_status: d.passStatus || "pending",
    });
    if (error) {
      const fb = await campOpsWrite({
        table: "students",
        action: "update",
        id: st.id,
        payload: {
          viva_judge1_marks: vivaVal,
          viva_judge2_marks: null,
          viva_marks: vivaVal,
          viva_remarks: d.remarks.trim() || null,
          final_pass_status: d.passStatus || "pending",
          viva_graded_at: new Date().toISOString(),
          viva_graded_by: profile?.id || null,
        },
        wing: activeWing,
        token,
      });
      error = fb.error as any;
    }
    if (!error && token) {
      const bdRes = await fetch("/api/exams/mark-breakdowns", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          wing: activeWing,
          studentId: st.id,
          mode: "viva",
          viva: parseBreakdownStrings(d.subjects, VIVA_SUBJECTS) || null,
        }),
      })
        .then((r) => r.json())
        .catch(() => null);
      if (bdRes?.error) {
        error = { message: bdRes.error } as any;
      }
    }
    setSavingStudentId(null);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Saved Viva marks (${d.passStatus || "pending"}) for ${st.full_name} (${vivaVal ?? "—"} / ${vivaMaxMarks}).`,
      });
      await load();
    }
  };

  const quickSetPassStatus = async (ids: string[], nextStatus: "passed" | "failed" | "pending", label?: string) => {
    if (!ids.length) return;
    let { error } = await supabase.rpc("admin_set_final_pass_status", {
      p_student_ids: ids,
      p_pass_status: nextStatus,
    });
    if (error) {
      const fb = await campOpsWrite({
        table: "students",
        action: "update",
        ids,
        payload: {
          final_pass_status: nextStatus,
          final_passed_at: nextStatus === "passed" ? new Date().toISOString() : null,
          final_passed_by: nextStatus === "passed" ? profile?.id || null : null,
        },
        wing: activeWing,
        token: authSession?.access_token,
      });
      error = fb.error as any;
    }
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: label || `Marked ${ids.length} student(s) as ${nextStatus.toUpperCase()}.`,
      });
      await load();
    }
  };

  // Hall Attendance Marking
  const markHallAttendance = async (
    studentId: string,
    hallId: string,
    statusVal: "present" | "absent" | "unmarked",
    studentName?: string
  ) => {
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId ? { ...s, written_exam_attendance: statusVal } : s
      )
    );
    const { error } = await supabase.rpc("mark_written_exam_attendance", {
      p_student_id: studentId,
      p_hall_id: hallId,
      p_status: statusVal,
    });
    if (error) {
      setFeedback({ type: "err", text: error.message });
      load();
    } else {
      setFeedback({
        type: "ok",
        text: `Hall attendance: ${studentName || "Student"} marked ${statusVal}.`,
      });
    }
  };

  const processHallQrCode = async (rawCode: string): Promise<boolean> => {
    if (!selectedHallId) return false;
    const trimmed = rawCode.trim();
    const code = trimmed.toLowerCase();
    if (!code) return false;
    const st = students.find(
      (s) =>
        s.registration_no?.toLowerCase() === code ||
        s.id?.toLowerCase() === code
    );
    if (!st) {
      const msg = `No student found for "${trimmed}".`;
      setFeedback({ type: "err", text: msg });
      setHallCamFeedback({ type: "err", text: msg });
      announceScanResult({
        kind: "err",
        speech: "Student not found",
        audioEnabled: hallAudioVoice,
        voiceEnabled: hallAudioVoice,
      });
      return false;
    }
    if (st.exam_hall_id !== selectedHallId) {
      const assignedHall = st.exam_hall_id ? hallMap.get(st.exam_hall_id) : null;
      const msg = `${st.full_name} is ${
        assignedHall
          ? `assigned to ${assignedHall.hall_code} (${assignedHall.hall_name}), not this hall`
          : "not assigned to this exam hall"
      }.`;
      setFeedback({ type: "err", text: msg });
      setHallCamFeedback({ type: "err", studentName: st.full_name, text: msg });
      announceScanResult({
        kind: "err",
        speech: `${st.full_name}. ${assignedHall ? `Wrong hall, ${assignedHall.hall_code}` : "Not in hall"}`,
        audioEnabled: hallAudioVoice,
        voiceEnabled: hallAudioVoice,
      });
      return false;
    }
    const alreadyPresent = st.written_exam_attendance === "present";
    if (!alreadyPresent) {
      await markHallAttendance(st.id, selectedHallId, "present", st.full_name);
    } else {
      setFeedback({
        type: "ok",
        text: `${st.full_name} (${st.hall_seat_no || st.registration_no || ""}) already marked present.`,
      });
    }
    setHallCamFeedback({
      type: alreadyPresent ? "dup" : "ok",
      studentName: st.full_name,
      text: alreadyPresent
        ? `${st.full_name} (${st.hall_seat_no || st.registration_no}) already marked present.`
        : `${st.full_name} (${st.hall_seat_no || st.registration_no}) → Present`,
    });
    announceScanResult({
      kind: alreadyPresent ? "dup" : "ok",
      speech: alreadyPresent
        ? `${st.full_name}. Already marked`
        : `${st.full_name}${st.hall_seat_no ? `, seat ${st.hall_seat_no}` : ""}. Present`,
      audioEnabled: hallAudioVoice,
      voiceEnabled: hallAudioVoice,
    });
    return true;
  };

  const scanHallQr = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockScanAudio();
    const ok = await processHallQrCode(hallQr);
    if (ok) setHallQr("");
    hallQrRef.current?.focus();
  };

  // Hall CRUD
  const openCreateHall = () => {
    const defaultSpb = Math.max(2, teams.length || 4);
    setEditingHallId(null);
    setHCode(`H0${halls.length + 1}`);
    setHName("");
    setHBenchCount("5");
    setHSeatsPerBench(String(defaultSpb));
    setHBenchesPerRow("2");
    setHSeatingRule("one_per_team");
    setHCapacity(String(5 * defaultSpb));
    setHDate("2026-12-24");
    setHStart("07:30");
    setHEnd("09:00");
    setHInvigId("");
    setHInvigName("");
    setHallModalOpen(true);
  };

  const openEditHall = (h: ExamHall) => {
    const layout =
      hallLayoutMap.get(h.id) || resolveHallLayout(h, [], teams.length || 4);
    setEditingHallId(h.id);
    setHCode(h.hall_code);
    setHName(h.hall_name);
    setHBenchCount(String(layout.benchCount));
    setHSeatsPerBench(String(layout.seatsPerBench));
    setHBenchesPerRow(String(layout.benchesPerRow));
    setHSeatingRule(layout.seatingRule);
    setHCapacity(
      h.capacity ? String(h.capacity) : String(layout.benchCount * layout.seatsPerBench)
    );
    setHDate(h.exam_date || "2026-12-24");
    setHStart((h.start_time || "07:30").slice(0, 5));
    setHEnd((h.end_time || "09:00").slice(0, 5));
    setHInvigId(h.invigilator_id || "");
    setHInvigName(h.invigilator_name || "");
    setHallModalOpen(true);
  };

  const saveHall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hCode.trim() || !hName.trim()) return;
    setSavingHall(true);
    const invig = hInvigId ? profileMap.get(hInvigId) : null;
    const benchCount = Math.max(1, Number(hBenchCount || 5));
    const seatsPerBench = Math.max(1, Number(hSeatsPerBench || 4));
    const benchesPerRow = Math.max(1, Math.min(4, Number(hBenchesPerRow || 2)));
    const computedCapacity = hCapacity
      ? Math.max(benchCount * seatsPerBench, Number(hCapacity))
      : benchCount * seatsPerBench;

    try {
      const res = await callHallApi({
        action: "save_hall",
        hallId: editingHallId,
        hall_code: hCode.trim().toUpperCase(),
        hall_name: hName.trim(),
        capacity: computedCapacity,
        bench_count: benchCount,
        seats_per_bench: seatsPerBench,
        benches_per_row: benchesPerRow,
        seating_rule: hSeatingRule,
        exam_date: hDate || null,
        start_time: hStart || null,
        end_time: hEnd || null,
        invigilator_id: hInvigId || null,
        invigilator_name: invig?.full_name || hInvigName.trim() || null,
      });

      if (res?.hall?.id) {
        saveLocalHallLayout(res.hall.id, {
          benchCount,
          seatsPerBench,
          benchesPerRow,
          seatingRule: hSeatingRule,
        });
        setLayoutVersion((v) => v + 1);
      }
      setHallModalOpen(false);
      setFeedback({
        type: "ok",
        text: editingHallId
          ? `Updated hall ${hCode.trim().toUpperCase()} (${benchCount} benches × ${seatsPerBench} seats).`
          : `Added hall ${hCode.trim().toUpperCase()} (${benchCount} benches × ${seatsPerBench} seats).`,
      });
      await load();
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to save exam hall." });
    } finally {
      setSavingHall(false);
    }
  };

  const deleteHall = async (h: ExamHall) => {
    try {
      await callHallApi({ action: "delete_hall", hallId: h.id });
      if (selectedHallId === h.id) setSelectedHallId("");
      setFeedback({ type: "ok", text: `Deleted hall ${h.hall_name}.` });
      await load();
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to delete hall." });
    }
  };

  const clearHallSeating = async (h: ExamHall) => {
    if (!window.confirm(`Remove all seated students from ${h.hall_code} — ${h.hall_name}?`)) {
      return;
    }
    try {
      await callHallApi({ action: "clear_hall", hallId: h.id });
      setMovingStudent(null);
      setFeedback({ type: "ok", text: `Cleared all seating in ${h.hall_code}.` });
      await load();
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to clear hall seating." });
    }
  };

  const openAutoAssignModal = (presetHallIds?: string[]) => {
    const ids = presetHallIds?.length ? presetHallIds : halls.map((h) => h.id);
    setAutoHallIds(new Set(ids));
    setAutoRule("one_per_team");
    const arrivedCount = students.filter((s) => s.arrived).length;
    setAutoPool(arrivedCount > 0 ? "arrived" : "all");
    setAutoOnlyUnassigned(true);
    setAutoDistribution("balance");
    setAutoAllowOverflow(true);
    setAutoAssignOpen(true);
  };

  const runAutoAssignPlan = async () => {
    const targetHalls = halls.filter((h) => autoHallIds.has(h.id));
    if (!targetHalls.length) {
      setFeedback({ type: "err", text: "Select at least one Exam Hall." });
      return;
    }
    setRunningAutoAssign(true);
    try {
      const targetHallSet = new Set(targetHalls.map((h) => h.id));
      const poolStudents = students.filter((s) =>
        autoPool === "arrived" ? Boolean(s.arrived) : true
      );

      const candidates = poolStudents.filter((s) => {
        if (!autoOnlyUnassigned) {
          // If reassigning selected halls, include unassigned OR currently in selected halls
          return !s.exam_hall_id || targetHallSet.has(s.exam_hall_id);
        }
        return !s.exam_hall_id;
      });

      if (!candidates.length) {
        setFeedback({
          type: "err",
          text: "No eligible students matched the selected pool/filter.",
        });
        setRunningAutoAssign(false);
        return;
      }

      // If reassigning selected halls cleanly, clear those halls first
      if (!autoOnlyUnassigned) {
        for (const h of targetHalls) {
          await callHallApi({ action: "clear_hall", hallId: h.id });
        }
      }

      const plan = buildAutoHallSeatingPlan({
        candidateStudents: candidates,
        targetHalls,
        allStudents: autoOnlyUnassigned
          ? students
          : students.filter((s) => !targetHallSet.has(s.exam_hall_id)),
        teams,
        layoutByHallId: hallLayoutMap,
        rule: autoRule,
        distribution: autoDistribution,
        keepExisting: autoOnlyUnassigned,
        allowSameTeamOverflow: autoAllowOverflow,
      });

      if (!plan.assignments.length) {
        setFeedback({
          type: "err",
          text: "No free bench/seat slots available in the selected hall(s). Increase benches or seats per bench.",
        });
        setRunningAutoAssign(false);
        return;
      }

      await callHallApi({
        action: "assign_slots",
        slots: plan.assignments.map((a) => ({
          studentId: a.studentId,
          hallId: a.hallId,
          benchNo: a.benchNo,
          seatPos: a.seatPos,
          seatLabel: a.seatLabel,
        })),
      });

      setAutoAssignOpen(false);
      setHallSubView("map");
      setFeedback({
        type: "ok",
        text: `Seated ${plan.assignments.length} student(s) (${
          autoRule === "one_per_team" ? "1 member/team/bench" : "sequential"
        })${plan.sameTeamBenchConflicts > 0 ? ` · ${plan.sameTeamBenchConflicts} overflow same-team slot(s)` : ""}${
          plan.unplacedCount > 0 ? ` · ${plan.unplacedCount} remaining unplaced (need more seats)` : ""
        }.`,
      });
      await load();
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Auto-assignment failed." });
    } finally {
      setRunningAutoAssign(false);
    }
  };

  const assignStudentToSingleSlot = async (
    student: any,
    hall: ExamHall,
    benchNo: number,
    seatPos: number,
    existingOccupant: any | null
  ) => {
    setSavingSeatAction(true);
    try {
      const slots: any[] = [
        {
          studentId: student.id,
          hallId: hall.id,
          benchNo,
          seatPos,
          seatLabel: formatHallSeatLabel(benchNo, seatPos),
        },
      ];

      if (existingOccupant && existingOccupant.id !== student.id) {
        // Swap occupant into the moving student's old seat if valid, else unassign occupant
        const oldPos = student.exam_hall_id
          ? getStudentBenchSeat(
              student,
              hallLayoutMap.get(student.exam_hall_id)?.seatsPerBench || 4
            )
          : null;
        if (student.exam_hall_id && oldPos) {
          slots.push({
            studentId: existingOccupant.id,
            hallId: student.exam_hall_id,
            benchNo: oldPos.bench,
            seatPos: oldPos.seat,
            seatLabel: formatHallSeatLabel(oldPos.bench, oldPos.seat),
          });
        } else {
          slots.push({
            studentId: existingOccupant.id,
            hallId: null,
            benchNo: null,
            seatPos: null,
          });
        }
      }

      await callHallApi({ action: "assign_slots", slots });
      setMovingStudent(null);
      setSeatPicker(null);
      setFeedback({
        type: "ok",
        text: existingOccupant && existingOccupant.id !== student.id
          ? `Swapped ${student.full_name} ↔ ${existingOccupant.full_name} (${formatHallSeatLabel(benchNo, seatPos)}).`
          : `Assigned ${student.full_name} to ${hall.hall_code} · ${formatHallSeatLabel(benchNo, seatPos)}.`,
      });
      await load();
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to update seat." });
    } finally {
      setSavingSeatAction(false);
    }
  };

  const unassignSingleStudent = async (student: any) => {
    setSavingSeatAction(true);
    try {
      await callHallApi({
        action: "assign_slots",
        slots: [{ studentId: student.id, hallId: null, benchNo: null, seatPos: null }],
      });
      setSeatPicker(null);
      setMovingStudent(null);
      setFeedback({ type: "ok", text: `Removed ${student.full_name} from exam hall seat.` });
      await load();
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to unassign student." });
    } finally {
      setSavingSeatAction(false);
    }
  };

  const exportActiveHallAttendance = (kind: "csv" | "pdf") => {
    if (!activeHall) return;
    const cols: ExportColumn[] = [
      { key: "hall_seat_no", label: "Seat", format: (v) => v || "—" },
      { key: "registration_no", label: "Reg ID", format: (v) => v || "—" },
      { key: "full_name", label: "Student Name", format: (v) => v || "—" },
      {
        key: "team_id",
        label: "Team",
        format: (v) => (v ? teamCodeMap.get(v) || "—" : "—"),
      },
      { key: "division", label: "Division", format: (v) => v || "—" },
      {
        key: "written_exam_attendance",
        label: "Hall Attendance",
        format: (v) => String(v || "unmarked").toUpperCase(),
      },
    ];
    const safeCode = activeHall.hall_code.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (kind === "csv") {
      exportRowsToCsv(allActiveHallStudents, cols, `hall-${safeCode}-attendance.csv`);
    } else {
      exportRowsToPdf(allActiveHallStudents, cols, {
        title: `${activeHall.hall_code} — ${activeHall.hall_name} Attendance Register`,
        subtitle: `${writtenTitle} · Invigilator: ${activeHall.invigilator_name || "Unassigned"}`,
        filename: `hall-${safeCode}-attendance.pdf`,
      });
    }
  };

  // Desk CRUD
  const openCreateDesk = () => {
    setEditingDeskId(null);
    setDCode(`D0${desks.length + 1}`);
    setDName(`Viva Desk ${desks.length + 1}`);
    setDUserId("");
    setDJudge1("");
    setDJudge2("");
    setDRoom("");
    setDeskModalOpen(true);
  };

  const openEditDesk = (d: VivaDesk) => {
    setEditingDeskId(d.id);
    setDCode(d.desk_code);
    setDName(d.desk_name);
    setDUserId(d.desk_user_id || "");
    setDJudge1(d.judge_1_name || "");
    setDJudge2(d.judge_2_name || "");
    setDRoom(d.room_location || "");
    setDeskModalOpen(true);
  };

  const saveDesk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dCode.trim() || !dName.trim()) return;
    setSavingDesk(true);
    const payload = {
      desk_code: dCode.trim().toUpperCase(),
      desk_name: dName.trim(),
      desk_user_id: dUserId || null,
      judge_1_name: dJudge1.trim() || null,
      judge_2_name: dJudge2.trim() || null,
      room_location: dRoom.trim() || null,
      ...(activeCampId ? { camp_id: activeCampId } : {}),
    };
    let res: { error: any } = editingDeskId
      ? await supabase.from("viva_desks").update(payload).eq("id", editingDeskId)
      : await supabase.from("viva_desks").insert(payload);
    if (res.error) {
      const fb = await campOpsWrite({
        table: "viva_desks",
        action: editingDeskId ? "update" : "insert",
        id: editingDeskId || undefined,
        payload,
        wing: activeWing,
        token: authSession?.access_token,
      });
      res = { error: fb.error };
    }
    setSavingDesk(false);
    if (res.error) {
      setFeedback({ type: "err", text: res.error.message });
    } else {
      setDeskModalOpen(false);
      setFeedback({
        type: "ok",
        text: editingDeskId ? `Updated desk ${payload.desk_code}.` : `Added desk ${payload.desk_code}.`,
      });
      await load();
    }
  };

  const deleteDesk = async (d: VivaDesk) => {
    let { error } = await supabase.from("viva_desks").delete().eq("id", d.id);
    if (error) {
      const fb = await campOpsWrite({
        table: "viva_desks",
        action: "delete",
        id: d.id,
        wing: activeWing,
        token: authSession?.access_token,
      });
      error = fb.error as any;
    }
    if (error) setFeedback({ type: "err", text: error.message });
    else {
      setFeedback({ type: "ok", text: `Deleted desk ${d.desk_name}.` });
      await load();
    }
  };

  // Assign Students Modal
  const openAssignModal = (kind: "hall" | "desk", target: ExamHall | VivaDesk) => {
    const current = new Set<string>();
    students.forEach((s) => {
      if (kind === "hall" && s.exam_hall_id === target.id) current.add(s.id);
      if (kind === "desk" && s.viva_desk_id === target.id) current.add(s.id);
    });
    setAssignSelectedIds(current);
    setAssignSearch("");
    setAssignOnlyUnassigned(false);
    setAssignModal({ kind, target });
  };

  const assignCandidates = useMemo(() => {
    if (!assignModal) return [];
    const q = assignSearch.trim().toLowerCase();
    return students.filter((s) => {
      if (assignOnlyUnassigned) {
        const cur = assignModal.kind === "hall" ? s.exam_hall_id : s.viva_desk_id;
        if (cur && cur !== assignModal.target.id) return false;
      }
      if (!q) return true;
      return (
        s.full_name?.toLowerCase().includes(q) ||
        s.registration_no?.toLowerCase().includes(q) ||
        s.division?.toLowerCase().includes(q)
      );
    });
  }, [assignModal, students, assignOnlyUnassigned, assignSearch]);

  const saveAssignment = async () => {
    if (!assignModal) return;
    setSavingAssign(true);
    const chosen = Array.from(assignSelectedIds);
    // Any students previously assigned to this target that are no longer checked should be unassigned
    const previouslyAssigned = students
      .filter((s) =>
        assignModal.kind === "hall"
          ? s.exam_hall_id === assignModal.target.id
          : s.viva_desk_id === assignModal.target.id
      )
      .map((s) => s.id);
    const removed = previouslyAssigned.filter((id) => !assignSelectedIds.has(id));

    let errMsg: string | null = null;
    if (assignModal.kind === "hall") {
      const h = assignModal.target as ExamHall;
      try {
        const slots: any[] = removed.map((id) => ({
          studentId: id,
          hallId: null,
          benchNo: null,
          seatPos: null,
        }));

        const newlyAdded = students.filter(
          (s) => assignSelectedIds.has(s.id) && s.exam_hall_id !== h.id
        );

        if (newlyAdded.length > 0) {
          const layout =
            hallLayoutMap.get(h.id) || resolveHallLayout(h, [], teams.length || 4);
          const remainingExisting = students.filter(
            (s) => s.exam_hall_id === h.id && assignSelectedIds.has(s.id)
          );
          const plan = buildAutoHallSeatingPlan({
            candidateStudents: newlyAdded,
            targetHalls: [h],
            allStudents: remainingExisting,
            teams,
            layoutByHallId: new Map([[h.id, layout]]),
            rule: layout.seatingRule,
            distribution: "hall_by_hall",
            keepExisting: true,
            allowSameTeamOverflow: true,
          });
          plan.assignments.forEach((a) => slots.push(a));
          if (plan.unplacedCount > 0) {
            errMsg = `Seated ${plan.assignments.length} student(s); ${plan.unplacedCount} could not fit (hall bench capacity is full — increase benches or seats).`;
          }
        }

        if (slots.length > 0) {
          await callHallApi({ action: "assign_slots", slots });
        }
      } catch (err: any) {
        errMsg = err?.message || "Failed to save hall seating.";
      }
    } else {
      const d = assignModal.target as VivaDesk;
      if (removed.length) {
        let { error } = await supabase.rpc("assign_students_to_desk", {
          p_desk_id: null,
          p_student_ids: removed,
        });
        if (error) {
          const fb = await campOpsWrite({
            table: "students",
            action: "update",
            ids: removed,
            payload: { viva_desk_id: null },
            wing: activeWing,
            token: authSession?.access_token,
          });
          error = fb.error as any;
        }
        if (error) errMsg = error.message;
      }
      if (!errMsg && chosen.length) {
        let { error } = await supabase.rpc("assign_students_to_desk", {
          p_desk_id: d.id,
          p_student_ids: chosen,
        });
        if (error) {
          const fb = await campOpsWrite({
            table: "students",
            action: "update",
            ids: chosen,
            payload: { viva_desk_id: d.id },
            wing: activeWing,
            token: authSession?.access_token,
          });
          error = fb.error as any;
        }
        if (error) errMsg = error.message;
      }
    }

    setSavingAssign(false);
    if (errMsg) {
      setFeedback({ type: "err", text: errMsg });
    } else {
      setFeedback({
        type: "ok",
        text: `Updated student assignments (${chosen.length} assigned).`,
      });
      setAssignModal(null);
      await load();
    }
  };

  if (!canView) {
    return (
      <div className="card p-10 text-center">
        <Shield size={28} className="mx-auto text-slate-400" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Restricted access</h2>
        <p className="mt-1 text-sm text-slate-500">
          Your role does not have permission to access Final Exams &amp; Viva.
        </p>
      </div>
    );
  }

  // Combined Export Data (reflects current Rank, Class filter & Sort order)
  const exportCols: ExportColumn[] = [
    { key: "rank", label: "Rank" },
    { key: "registration_no", label: "Reg ID" },
    { key: "full_name", label: "Student Name" },
    { key: "class_grade", label: "Class" },
    { key: "division", label: "Division" },
    { key: "hall_label", label: "Exam Hall (Seat)" },
    { key: "written_exam_attendance", label: "Hall Attendance" },
    { key: "written_score", label: `Written (/${writtenMaxMarks})` },
    { key: "written_sections", label: "Written Sections (A-G)" },
    { key: "desk_label", label: "Viva Desk" },
    { key: "viva_score", label: `Viva (/${vivaMaxMarks})` },
    { key: "viva_subjects", label: "Viva Subjects" },
    { key: "grand_total", label: `Total (/${writtenMaxMarks + vivaMaxMarks})` },
    { key: "total_percentage", label: "Percentage (%)" },
    { key: "final_pass_status", label: "Pass Status" },
  ];

  const exportRows = filteredStudents.map((s) => {
    const h = s.exam_hall_id ? hallMap.get(s.exam_hall_id) : null;
    const d = s.viva_desk_id ? deskMap.get(s.viva_desk_id) : null;
    const bd = breakdownsMap[s.id];
    const rank = examRankMap.get(String(s.id));
    const stats = calcCombinedExamStats(
      s.written_exam_marks,
      s.viva_marks,
      writtenMaxMarks,
      vivaMaxMarks
    );
    return {
      rank: rank !== undefined ? `#${rank}` : "—",
      registration_no: s.registration_no || "—",
      full_name: s.full_name,
      class_grade: s.class_grade || "—",
      division: s.division || "—",
      hall_label: h ? `${h.hall_code} (${s.hall_seat_no || "—"})` : "—",
      written_exam_attendance: s.written_exam_attendance || "unmarked",
      written_score: stats.writtenVal !== null ? String(stats.writtenVal) : "",
      written_sections: formatBreakdownSummary(bd?.written, WRITTEN_SECTIONS) || "—",
      desk_label: d ? `${d.desk_code} · ${d.desk_name}` : "—",
      viva_score: stats.vivaVal !== null ? String(stats.vivaVal) : "",
      viva_subjects:
        formatBreakdownSummary(bd?.viva || bd?.viva_j1, VIVA_SUBJECTS) || "—",
      grand_total: stats.totalObtained !== null ? String(stats.totalObtained) : "",
      total_percentage: stats.percentageText,
      final_pass_status: String(s.final_pass_status || "pending").toUpperCase(),
    };
  });

  const exportPdfTitle =
    sortField === "rank"
      ? classFilter !== "all" && classFilter !== "__missing__"
        ? `Class ${classFilter} Exam Rank List`
        : "Final Exam Rank List & Marksheet"
      : classFilter !== "all" && classFilter !== "__missing__"
      ? `Class ${classFilter} Final Marklist`
      : "Final Written & Viva Marklist";

  const exportPdfSubtitle = [
    `${writtenTitle} (/${writtenMaxMarks}) + ${vivaTitle} (/${vivaMaxMarks})`,
    classFilter === "all"
      ? "All Classes"
      : classFilter === "__missing__"
      ? "Class: Unassigned"
      : `Class: ${classFilter}`,
    `Order: ${describeExamSort(sortField, sortDir)}`,
  ].join(" · ");

  const vivaDeskUsers = staffProfiles.filter((p) => p.role === "viva_desk");
  const invigilatorUsers = staffProfiles.filter((p) => p.role === "invigilator");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            {isVivaDeskRole
              ? "Viva Desk Judge Portal"
              : isInvigilatorRole
              ? "Exam Hall Invigilator Portal"
              : "Camp Finale Assessments"}
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            Final Exams &amp; Viva Voce
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            {writtenTitle} (Max {writtenMaxMarks}) &amp; {vivaTitle} (Max {vivaMaxMarks})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isExamAdmin && (
            <Link href="/campuses" className="btn-secondary">
              <Building2 size={15} /> TGCIS Campuses &amp; Allotment
            </Link>
          )}
          {isExamAdmin && canExport && (
            <>
              <button
                type="button"
                disabled={!exportRows.length}
                onClick={() =>
                  exportRowsToCsv(
                    exportRows,
                    exportCols,
                    `induccion-final-results-${new Date().toISOString().slice(0, 10)}.csv`
                  )
                }
                className="btn-secondary"
              >
                <Download size={15} /> Results CSV
              </button>
              <button
                type="button"
                disabled={!exportRows.length}
                onClick={() =>
                  exportRowsToPdf(exportRows, exportCols, {
                    title: exportPdfTitle,
                    subtitle: exportPdfSubtitle,
                    filename: `induccion-final-results-${new Date().toISOString().slice(0, 10)}.pdf`,
                  })
                }
                className="btn-secondary"
              >
                <FileText size={15} /> {sortField === "rank" ? "Rank List PDF" : "Results PDF"}
              </button>
              <button
                type="button"
                disabled={!filteredStudents.length}
                onClick={async () => {
                  const res = await exportCallListPdf(filteredStudents, {
                    writtenMax: writtenMaxMarks,
                    vivaMax: vivaMaxMarks,
                    subtitle: [
                      "Passed Only",
                      classFilter === "all"
                        ? "All Classes"
                        : classFilter === "__missing__"
                        ? "Class: Unassigned"
                        : `Class: ${classFilter}`,
                      `Order: ${describeExamSort(sortField, sortDir)}`,
                    ].join(" · "),
                  });
                  if (!res.ok) {
                    setFeedback({ type: "err", text: res.reason });
                  }
                }}
                className="btn-secondary"
              >
                <Phone size={15} /> Call List PDF
              </button>
              <button
                type="button"
                disabled={!filteredStudents.length}
                onClick={async () => {
                  const res = await exportParentsResultListPdf(filteredStudents, {
                    subtitle: [
                      "Passed & Failed · Parents Group Share List",
                      classFilter === "all"
                        ? "All Classes"
                        : classFilter === "__missing__"
                        ? "Class: Unassigned"
                        : `Class: ${classFilter}`,
                    ].join(" · "),
                  });
                  if (!res.ok) {
                    setFeedback({ type: "err", text: res.reason });
                  }
                }}
                className="btn-secondary"
              >
                <Award size={15} /> Parents Result PDF
              </button>
            </>
          )}
          {isExamAdmin && (
            <button
              type="button"
              onClick={() => {
                setCfgWrittenMax(String(writtenMaxMarks));
                setCfgVivaMax(String(vivaMaxMarks));
                setCfgWrittenTitle(writtenTitle);
                setCfgVivaTitle(vivaTitle);
                setMaxMarksOpen(true);
              }}
              className="btn-secondary"
            >
              <Award size={15} /> Set Total Marks
            </button>
          )}
          <button type="button" onClick={load} disabled={loading} className="btn">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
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

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#e4ebe7] pb-3">
        {isExamAdmin && (
          <button
            type="button"
            onClick={() => setTab("written")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === "written"
                ? "bg-forest text-white shadow-sm"
                : "bg-white text-slate-600 hover:bg-mint-soft"
            }`}
          >
            <GraduationCap size={15} /> Written Exam &amp; Results
          </button>
        )}

        {(isExamAdmin || myHalls.length > 0 || isInvigilatorRole) && (
          <button
            type="button"
            onClick={() => setTab("halls")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === "halls"
                ? "bg-forest text-white shadow-sm"
                : "bg-white text-slate-600 hover:bg-mint-soft"
            }`}
          >
            <Building2 size={15} /> Exam Halls, Tickets &amp; Attendance ({myHalls.length})
          </button>
        )}

        {isExamAdmin && (
          <button
            type="button"
            onClick={() => setTab("desks")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === "desks"
                ? "bg-forest text-white shadow-sm"
                : "bg-white text-slate-600 hover:bg-mint-soft"
            }`}
          >
            <Users size={15} /> Viva Desks &amp; Judges ({desks.length})
          </button>
        )}

        {(isExamAdmin || myDesks.length > 0 || isVivaDeskRole) && (
          <button
            type="button"
            onClick={() => setTab("viva")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === "viva"
                ? "bg-forest text-white shadow-sm"
                : "bg-white text-slate-600 hover:bg-mint-soft"
            }`}
          >
            <Award size={15} /> Viva Judging Sheet ({myDesks.length} {myDesks.length === 1 ? "Desk" : "Desks"})
          </button>
        )}
      </div>

      {/* TAB 1: WRITTEN EXAM MARKS & COMBINED RESULTS */}
      {tab === "written" && isExamAdmin && (
        <div className="space-y-4">
          <div className="card p-4 space-y-3">
            {/* Row 1: Search & Filters */}
            <div className="grid gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
              <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5 sm:col-span-2 lg:flex-1 lg:min-w-[200px]">
                <Search size={14} className="text-slate-400 shrink-0" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, ID, seat, division..."
                  className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400"
                />
              </div>

              <select
                value={hallFilter}
                onChange={(e) => setHallFilter(e.target.value)}
                className="input w-full lg:w-auto text-xs font-semibold"
              >
                <option value="all">All Halls</option>
                {halls.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.hall_code} · {h.hall_name}
                  </option>
                ))}
                <option value="__missing__">No Hall Assigned</option>
              </select>

              <select
                value={deskFilter}
                onChange={(e) => setDeskFilter(e.target.value)}
                className="input w-full lg:w-auto text-xs font-semibold"
              >
                <option value="all">All Viva Desks</option>
                {desks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.desk_code} · {d.desk_name}
                  </option>
                ))}
                <option value="__missing__">No Desk Assigned</option>
              </select>

              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="input w-full lg:w-auto text-xs font-semibold"
              >
                <option value="all">All Classes</option>
                {classOptions.map((c) => (
                  <option key={c} value={c}>
                    Class: {c}
                  </option>
                ))}
                <option value="__missing__">No Class Set</option>
              </select>

              <select
                value={passFilter}
                onChange={(e) => setPassFilter(e.target.value)}
                className="input w-full lg:w-auto text-xs font-semibold"
              >
                <option value="all">All Pass Status</option>
                <option value="passed">Passed Only</option>
                <option value="failed">Failed</option>
                <option value="pending">Pending</option>
              </select>
            </div>

            {/* Row 2: Sort, View Toggles & Bulk Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#eef2ef] pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 rounded-xl border border-[#dce4df] bg-[#f8faf9] p-1">
                  <select
                    value={sortField}
                    onChange={(e) => {
                      const next = e.target.value as StudentExamSortField;
                      setSortField(next);
                      setSortDir(
                        next === "total" || next === "written" || next === "viva"
                          ? "desc"
                          : "asc"
                      );
                    }}
                    className="bg-transparent px-2 py-1 text-xs font-semibold text-slate-700 outline-none"
                    aria-label="Sort students by"
                  >
                    <option value="rank">Sort: Rank</option>
                    <option value="total">Sort: Total Score</option>
                    <option value="written">Sort: Written Mark</option>
                    <option value="viva">Sort: Viva Mark</option>
                    <option value="class">Sort: Class</option>
                    <option value="name">Sort: Name</option>
                    <option value="reg">Sort: Reg ID</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
                    className="inline-flex items-center gap-1 rounded-lg bg-white border border-[#dce4df] px-2.5 py-1 text-xs font-bold text-forest hover:bg-mint-soft"
                    title="Toggle Ascending / Descending"
                  >
                    <ArrowUpDown size={12} />
                    {sortDir === "asc" ? "Asc ↑" : "Desc ↓"}
                  </button>
                </div>

                <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={arrivedOnly}
                    onChange={(e) => setArrivedOnly(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-forest"
                  />
                  Arrived Only
                </label>

                <button
                  type="button"
                  onClick={() => setShowMarkings((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    showMarkings
                      ? "border-forest bg-forest text-white"
                      : "border-[#dce4df] bg-white text-slate-700 hover:bg-mint-soft"
                  }`}
                  title="Show or hide mark entry inputs"
                >
                  {showMarkings ? <EyeOff size={13} /> : <Eye size={13} />}
                  {showMarkings ? "Hide Markings" : "Show Markings"}
                </button>

                {showMarkings && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowWrittenSections((v) => !v);
                      setExpandedStudentIds(new Set());
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      showWrittenSections
                        ? "border-amber-300 bg-amber-50 text-amber-900"
                        : "border-[#dce4df] bg-white text-slate-600 hover:bg-mint-soft"
                    }`}
                  >
                    {showWrittenSections ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    {showWrittenSections ? "Collapse All Sections" : "Expand All Sections"}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isExamAdmin && filteredStudents.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      quickSetPassStatus(
                        filteredStudents.map((s) => s.id),
                        "passed",
                        `Marked ${filteredStudents.length} filtered student(s) as PASSED.`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 size={14} /> Mark Filtered Passed ({filteredStudents.length})
                  </button>
                )}
                <button
                  type="button"
                  disabled={!filteredStudents.length}
                  onClick={() => setTicketStudents(filteredStudents)}
                  className="btn-secondary py-1.5 px-3 text-xs"
                >
                  <Ticket size={14} /> Hall Tickets ({filteredStudents.length})
                </button>
              </div>
            </div>
          </div>

          <div className="card overflow-hidden">
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {pagedWrittenStudents.map((s) => {
                const draft = writtenDrafts[s.id] || {
                  marks: "",
                  sections: toStringBreakdown(undefined, WRITTEN_SECTIONS),
                  remarks: "",
                  passStatus: s.final_pass_status || "pending",
                };
                const vDraft = vivaDrafts[s.id] || {
                  total: "",
                  subjects: toStringBreakdown(undefined, VIVA_SUBJECTS),
                  remarks: "",
                  passStatus: s.final_pass_status || "pending",
                };
                const h = s.exam_hall_id ? hallMap.get(s.exam_hall_id) : null;
                const d = s.viva_desk_id ? deskMap.get(s.viva_desk_id) : null;
                const liveWrittenNum =
                  draft.marks.trim() !== "" && Number.isFinite(Number(draft.marks))
                    ? Number(draft.marks)
                    : null;
                const liveVivaNum =
                  vDraft.total.trim() !== "" && Number.isFinite(Number(vDraft.total))
                    ? Number(vDraft.total)
                    : null;
                const stats = calcCombinedExamStats(
                  liveWrittenNum,
                  liveVivaNum,
                  writtenMaxMarks,
                  vivaMaxMarks
                );
                const rank = examRankMap.get(String(s.id));
                const isRowExpanded =
                  showMarkings && (showWrittenSections || expandedStudentIds.has(s.id));
                return (
                  <div key={s.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          {rank !== undefined && (
                            <span
                              className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-extrabold ${
                                rank === 1
                                  ? "bg-amber-100 text-amber-900 border border-amber-300"
                                  : rank <= 3
                                  ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                                  : "bg-mint-soft text-forest"
                              }`}
                            >
                              Rank #{rank}
                            </span>
                          )}
                          <div className="font-bold text-sm text-slate-900">{s.full_name}</div>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-700">
                            {s.registration_no || "—"}
                          </span>
                          {s.class_grade && (
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                              {s.class_grade}
                            </span>
                          )}
                          {h && (
                            <span className="rounded bg-mint-soft px-2 py-0.5 font-semibold text-forest">
                              {h.hall_code} ({s.hall_seat_no || "—"})
                            </span>
                          )}
                          {d && (
                            <span className="rounded bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                              {d.desk_code}
                            </span>
                          )}
                          {!showMarkings && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                draft.passStatus === "passed"
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                  : draft.passStatus === "failed"
                                  ? "border-red-300 bg-red-50 text-red-700"
                                  : "border-slate-200 bg-slate-100 text-slate-600"
                              }`}
                            >
                              {draft.passStatus}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {showMarkings && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedStudentIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(s.id)) next.delete(s.id);
                                else next.add(s.id);
                                return next;
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[#dce4df] bg-[#f8faf9] px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-mint-soft"
                            title="Toggle Sections & Viva Breakdown"
                          >
                            {isRowExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            Sections
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setTicketStudents([s])}
                          className="rounded-lg p-1.5 text-forest hover:bg-mint-soft"
                          title="Hall Ticket"
                        >
                          <Ticket size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 rounded-xl bg-[#f8faf9] p-2.5 text-center text-xs">
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block">Written</span>
                        <span className="font-mono font-bold text-slate-900">
                          {stats.writtenVal ?? "—"}/{writtenMaxMarks}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block">Viva</span>
                        <span className="font-mono font-bold text-slate-900">
                          {stats.vivaVal ?? "—"}/{vivaMaxMarks}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block">Total</span>
                        <span className="font-mono font-extrabold text-forest">
                          {stats.totalObtained ?? "—"}/{stats.totalMax}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block">Total %</span>
                        <span className="font-mono font-extrabold text-emerald-700">
                          {stats.percentageText}
                        </span>
                      </div>
                    </div>

                    {isRowExpanded && (
                      <div className="space-y-2">
                        <div className="rounded-xl border border-[#e3eae6] bg-[#fafcfb] p-2.5 space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                            <span>Written Sections (Auto Total /{writtenMaxMarks})</span>
                            <span className="rounded bg-mint-soft px-2 py-0.5 font-mono text-forest">
                              {draft.marks || 0} / {writtenMaxMarks}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {WRITTEN_SECTIONS.map((sec) => (
                              <label
                                key={sec.key}
                                className="flex flex-col text-[10px] font-semibold text-slate-600"
                              >
                                <span className="truncate">
                                  {sec.code}. {sec.label} (/{sec.max})
                                </span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0}
                                  max={sec.max}
                                  placeholder={`0–${sec.max}`}
                                  className="input mt-0.5 py-1 px-2 text-xs font-mono"
                                  value={draft.sections?.[sec.key] ?? ""}
                                  onChange={(e) =>
                                    updateWrittenSection(s.id, sec.key, e.target.value)
                                  }
                                />
                              </label>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-xl border border-[#e3eae6] bg-[#fafcfb] p-2.5 space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                            <span>Viva Subjects (Auto Total /{vivaMaxMarks})</span>
                            <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-amber-800">
                              {vDraft.total || 0} / {vivaMaxMarks}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {VIVA_SUBJECTS.map((subj) => (
                              <label
                                key={subj.key}
                                className="flex flex-col text-[10px] font-semibold text-slate-600"
                              >
                                <span className="truncate">
                                  {subj.label} (/{subj.max})
                                </span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0}
                                  max={subj.max}
                                  placeholder={`0–${subj.max}`}
                                  className="input mt-0.5 py-1 px-2 text-xs font-mono"
                                  value={vDraft.subjects?.[subj.key] ?? ""}
                                  onChange={(e) =>
                                    updateVivaSubject(s.id, subj.key, e.target.value)
                                  }
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {showMarkings && (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-[10px] font-semibold text-slate-600">
                            Written Total (/{writtenMaxMarks})
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={writtenMaxMarks}
                              placeholder={`/${writtenMaxMarks}`}
                              className="input mt-0.5 py-1.5 text-xs font-mono font-bold"
                              value={draft.marks}
                              onChange={(e) => updateWrittenTotalDirect(s.id, e.target.value)}
                            />
                          </label>
                          <label className="text-[10px] font-semibold text-slate-600">
                            Viva Total (/{vivaMaxMarks})
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={vivaMaxMarks}
                              placeholder={`/${vivaMaxMarks}`}
                              className="input mt-0.5 py-1.5 text-xs font-mono font-bold"
                              value={vDraft.total}
                              onChange={(e) => updateVivaTotalDirect(s.id, e.target.value)}
                            />
                          </label>
                        </div>

                        <div className="flex gap-2">
                          <input
                            placeholder="Remarks"
                            className="input py-1.5 text-xs flex-1"
                            value={draft.remarks}
                            onChange={(e) =>
                              setWrittenDrafts((prev) => ({
                                ...prev,
                                [s.id]: { ...draft, remarks: e.target.value },
                              }))
                            }
                          />
                          <select
                            value={draft.passStatus}
                            onChange={(e) =>
                              setWrittenDrafts((prev) => ({
                                ...prev,
                                [s.id]: { ...draft, passStatus: e.target.value },
                              }))
                            }
                            className="input w-24 py-1.5 text-xs font-semibold"
                          >
                            <option value="pending">Pending</option>
                            <option value="passed">Passed</option>
                            <option value="failed">Failed</option>
                          </select>
                          <button
                            type="button"
                            disabled={savingStudentId === s.id}
                            onClick={() => saveAdminStudentMarks(s)}
                            className="btn py-1.5 px-3 text-xs shrink-0"
                          >
                            <Save size={13} /> Save
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
              {!filteredStudents.length && (
                <div className="py-10 text-center text-sm text-slate-400">
                  No students found (uncheck &ldquo;Arrived Only&rdquo; to include not-arrived students).
                </div>
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th className="w-16 whitespace-nowrap">Rank</th>
                    <th className="min-w-[190px]">Student</th>
                    <th className="whitespace-nowrap">Hall &amp; Seat</th>
                    <th className="whitespace-nowrap">Viva Desk</th>
                    <th className="whitespace-nowrap text-center">Written (/{writtenMaxMarks})</th>
                    <th className="whitespace-nowrap text-center">Viva (/{vivaMaxMarks})</th>
                    <th className="whitespace-nowrap text-center">Total (/{writtenMaxMarks + vivaMaxMarks})</th>
                    <th className="whitespace-nowrap text-center">Total %</th>
                    <th className="whitespace-nowrap">Status</th>
                    <th className="text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedWrittenStudents.map((s) => {
                    const draft = writtenDrafts[s.id] || {
                      marks: "",
                      sections: toStringBreakdown(undefined, WRITTEN_SECTIONS),
                      remarks: "",
                      passStatus: s.final_pass_status || "pending",
                    };
                    const vDraft = vivaDrafts[s.id] || {
                      total: "",
                      subjects: toStringBreakdown(undefined, VIVA_SUBJECTS),
                      remarks: "",
                      passStatus: s.final_pass_status || "pending",
                    };
                    const h = s.exam_hall_id ? hallMap.get(s.exam_hall_id) : null;
                    const d = s.viva_desk_id ? deskMap.get(s.viva_desk_id) : null;
                    const liveWrittenNum =
                      draft.marks.trim() !== "" && Number.isFinite(Number(draft.marks))
                        ? Number(draft.marks)
                        : null;
                    const liveVivaNum =
                      vDraft.total.trim() !== "" && Number.isFinite(Number(vDraft.total))
                        ? Number(vDraft.total)
                        : null;
                    const stats = calcCombinedExamStats(
                      liveWrittenNum,
                      liveVivaNum,
                      writtenMaxMarks,
                      vivaMaxMarks
                    );

                    const rank = examRankMap.get(String(s.id));
                    const isRowExpanded =
                      showMarkings && (showWrittenSections || expandedStudentIds.has(s.id));
                    const hasBreakdown =
                      Boolean(breakdownsMap[s.id]?.written) ||
                      Boolean(breakdownsMap[s.id]?.viva || breakdownsMap[s.id]?.viva_j1);

                    return (
                      <Fragment key={s.id}>
                        <tr className={isRowExpanded ? "bg-[#f8faf9]/60" : undefined}>
                          <td className="whitespace-nowrap">
                            {rank !== undefined ? (
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 font-mono text-xs font-extrabold ${
                                  rank === 1
                                    ? "bg-amber-100 text-amber-900 border border-amber-300"
                                    : rank <= 3
                                    ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                                    : "bg-mint-soft text-forest"
                                }`}
                              >
                                #{rank}
                              </span>
                            ) : (
                              <span className="font-mono text-xs text-slate-300">—</span>
                            )}
                          </td>
                          <td>
                            <div className="font-semibold text-slate-900 leading-tight">
                              {s.full_name}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                              <span className="font-mono font-semibold text-slate-600">
                                {s.registration_no || "—"}
                              </span>
                              {s.class_grade && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                  {s.class_grade}
                                </span>
                              )}
                              {s.division && (
                                <span className="truncate max-w-[140px]" title={s.division}>
                                  · {s.division}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="text-xs whitespace-nowrap">
                            {h ? (
                              <div>
                                <div className="flex items-center gap-1">
                                  <span className="font-bold text-forest">{h.hall_code}</span>
                                  <span className="font-mono text-[11px] text-slate-500">
                                    {s.hall_seat_no || "—"}
                                  </span>
                                </div>
                                <div className="text-[10px] capitalize text-slate-400">
                                  Att: {s.written_exam_attendance || "unmarked"}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="text-xs whitespace-nowrap">
                            {d ? (
                              <span
                                title={`${d.desk_code} · ${d.desk_name}`}
                                className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 font-semibold text-amber-800 whitespace-nowrap"
                              >
                                {d.desk_code}
                                <span className="ml-1 hidden xl:inline text-amber-700/80">
                                  · {d.desk_name}
                                </span>
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="text-center whitespace-nowrap">
                            {showMarkings ? (
                              <input
                                type="number"
                                step="0.5"
                                min={0}
                                max={writtenMaxMarks}
                                className="input w-16 py-1.5 px-2 text-center text-xs font-mono font-bold"
                                placeholder="0"
                                value={draft.marks}
                                onChange={(e) => updateWrittenTotalDirect(s.id, e.target.value)}
                              />
                            ) : (
                              <span className="font-mono text-xs font-bold text-slate-800">
                                {stats.writtenVal ?? "—"}
                              </span>
                            )}
                          </td>
                          <td className="text-center whitespace-nowrap">
                            {showMarkings ? (
                              <input
                                type="number"
                                step="0.5"
                                min={0}
                                max={vivaMaxMarks}
                                className="input w-16 py-1.5 px-2 text-center text-xs font-mono font-bold"
                                placeholder="0"
                                value={vDraft.total}
                                onChange={(e) => updateVivaTotalDirect(s.id, e.target.value)}
                              />
                            ) : (
                              <span className="font-mono text-xs font-bold text-slate-800">
                                {stats.vivaVal ?? "—"}
                              </span>
                            )}
                          </td>
                          <td className="text-center font-mono font-extrabold text-forest whitespace-nowrap">
                            {stats.totalObtained !== null ? stats.totalObtained : "—"}
                          </td>
                          <td className="text-center whitespace-nowrap">
                            {stats.percentage !== null ? (
                              <span className="inline-flex rounded-full border border-emerald-200 bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-extrabold text-forest">
                                {stats.percentageText}
                              </span>
                            ) : (
                              <span className="font-mono text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap">
                            {showMarkings ? (
                              <select
                                value={draft.passStatus}
                                onChange={(e) =>
                                  setWrittenDrafts((prev) => ({
                                    ...prev,
                                    [s.id]: { ...draft, passStatus: e.target.value },
                                  }))
                                }
                                className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold outline-none ${
                                  draft.passStatus === "passed"
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                    : draft.passStatus === "failed"
                                    ? "border-red-300 bg-red-50 text-red-700"
                                    : "border-[#dce4df] bg-white text-slate-700"
                                }`}
                              >
                                <option value="pending">Pending</option>
                                <option value="passed">Passed</option>
                                <option value="failed">Failed</option>
                              </select>
                            ) : (
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                                  draft.passStatus === "passed"
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                    : draft.passStatus === "failed"
                                    ? "border-red-300 bg-red-50 text-red-700"
                                    : "border-slate-200 bg-slate-100 text-slate-600"
                                }`}
                              >
                                {draft.passStatus}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              {showMarkings && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedStudentIds((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(s.id)) next.delete(s.id);
                                        else next.add(s.id);
                                        return next;
                                      })
                                    }
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                                      isRowExpanded || hasBreakdown
                                        ? "border-emerald-200 bg-mint-soft text-forest"
                                        : "border-[#dce4df] bg-white text-slate-600 hover:bg-slate-50"
                                    }`}
                                    title="Expand Written Sections & Viva Subjects"
                                  >
                                    {isRowExpanded ? (
                                      <ChevronUp size={13} />
                                    ) : (
                                      <ChevronDown size={13} />
                                    )}
                                    Sections
                                  </button>
                                  <button
                                    type="button"
                                    disabled={savingStudentId === s.id}
                                    onClick={() => saveAdminStudentMarks(s)}
                                    className="btn py-1.5 px-3 text-xs"
                                  >
                                    <Save size={13} /> Save
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                title="Hall Ticket"
                                onClick={() => setTicketStudents([s])}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-mint-soft hover:text-forest"
                              >
                                <Ticket size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isRowExpanded && (
                          <tr className="bg-[#f8faf9]">
                            <td colSpan={10} className="!py-3 !px-4">
                              <div className="space-y-3">
                                <div className="grid gap-3 xl:grid-cols-2">
                                  <div className="rounded-xl border border-[#e3eae6] bg-white p-3">
                                    <div className="mb-2 flex items-center justify-between">
                                      <span className="text-[10px] font-bold uppercase tracking-wider text-forest">
                                        Written Sections (Auto Total /{writtenMaxMarks})
                                      </span>
                                      <span className="rounded bg-mint-soft px-2 py-0.5 font-mono text-[11px] font-bold text-forest">
                                        {draft.marks || 0} / {writtenMaxMarks}
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-7 gap-1.5 items-end">
                                      {WRITTEN_SECTIONS.map((sec) => (
                                        <label
                                          key={sec.key}
                                          className="flex flex-col text-[10px] font-semibold text-slate-600"
                                        >
                                          <span
                                            className="truncate"
                                            title={`${sec.shortLabel} (Max ${sec.max})`}
                                          >
                                            {sec.code}: {sec.label}
                                          </span>
                                          <input
                                            type="number"
                                            step="0.5"
                                            min={0}
                                            max={sec.max}
                                            placeholder={`/${sec.max}`}
                                            className="input mt-0.5 py-1 px-1.5 text-center text-xs font-mono"
                                            value={draft.sections?.[sec.key] ?? ""}
                                            onChange={(e) =>
                                              updateWrittenSection(s.id, sec.key, e.target.value)
                                            }
                                          />
                                        </label>
                                      ))}
                                    </div>
                                  </div>

                                  <div className="rounded-xl border border-[#e3eae6] bg-white p-3">
                                    <div className="mb-2 flex items-center justify-between">
                                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                                        Viva Subjects (Auto Total /{vivaMaxMarks})
                                      </span>
                                      <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-800">
                                        {vDraft.total || 0} / {vivaMaxMarks}
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-6 gap-1.5 items-end">
                                      {VIVA_SUBJECTS.map((subj) => (
                                        <label
                                          key={subj.key}
                                          className="flex flex-col text-[10px] font-semibold text-slate-600"
                                        >
                                          <span className="truncate">
                                            {subj.label} (/{subj.max})
                                          </span>
                                          <input
                                            type="number"
                                            step="0.5"
                                            min={0}
                                            max={subj.max}
                                            placeholder={`/${subj.max}`}
                                            className="input mt-0.5 py-1 px-1.5 text-center text-xs font-mono"
                                            value={vDraft.subjects?.[subj.key] ?? ""}
                                            onChange={(e) =>
                                              updateVivaSubject(s.id, subj.key, e.target.value)
                                            }
                                          />
                                        </label>
                                      ))}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                                    Remarks:
                                  </span>
                                  <input
                                    className="input py-1.5 text-xs flex-1"
                                    placeholder="Optional remarks for this student..."
                                    value={draft.remarks}
                                    onChange={(e) =>
                                      setWrittenDrafts((prev) => ({
                                        ...prev,
                                        [s.id]: { ...draft, remarks: e.target.value },
                                      }))
                                    }
                                  />
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                  {!filteredStudents.length && (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-sm text-slate-400">
                        No matching students found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <TablePagination
              page={writtenPage}
              pageSize={writtenPageSize}
              totalItems={filteredStudents.length}
              onPageChange={setWrittenPage}
              onPageSizeChange={setWrittenPageSize}
            />
          </div>
        </div>
      )}

      {/* TAB 2: EXAM HALLS, BENCHES, MAPS & INVIGILATOR ATTENDANCE */}
      {tab === "halls" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isExamAdmin ? "Exam Halls, Benches & Invigilators" : "Assigned Exam Halls"}
              </h2>
              <p className="text-xs text-slate-500">
                {isExamAdmin
                  ? "Configure separate classes, benches & seats (tentative 1 member per team per bench), download Hall Arrangement Maps, and manage invigilators"
                  : "View students assigned to your exam hall(s), inspect the bench arrangement map, and mark Hall Attendance"}
              </p>
            </div>
            {isExamAdmin && (
              <div className="flex flex-wrap gap-2">
                {myHalls.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openAutoAssignModal()}
                    className="btn-secondary text-xs border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  >
                    <Wand2 size={14} /> Auto-Assign Benches (1/Team)
                  </button>
                )}
                {myHalls.length > 0 && canExport && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        exportHallArrangementMapPdf(
                          myHalls,
                          students,
                          teamCodeMap,
                          hallLayoutMap,
                          writtenTitle,
                          teams.length || 4
                        )
                      }
                      className="btn-secondary text-xs"
                    >
                      <LayoutGrid size={14} /> All Hall Maps PDF
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportHallDoorChartsPdf(myHalls, students, teamMap, writtenTitle)
                      }
                      className="btn-secondary text-xs"
                    >
                      <Printer size={14} /> Print All Door Charts
                    </button>
                  </>
                )}
                <Link href="/users" className="btn-secondary text-xs">
                  <UserCog size={14} /> Manage Invigilator Users
                </Link>
                <button type="button" onClick={openCreateHall} className="btn text-xs">
                  <Plus size={14} /> Add Exam Hall
                </button>
              </div>
            )}
          </div>

          {/* Hall Cards Grid */}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {myHalls.map((h) => {
              const seated = students.filter((s) => s.exam_hall_id === h.id);
              const presentCount = seated.filter(
                (s) => s.written_exam_attendance === "present"
              ).length;
              const layout =
                hallLayoutMap.get(h.id) ||
                resolveHallLayout(h, seated, teams.length || 4);
              const totalBenchSeats = layout.benchCount * layout.seatsPerBench;
              const isSelected = selectedHallId === h.id;
              return (
                <div
                  key={h.id}
                  className={`card p-5 space-y-3 transition ${
                    isSelected ? "ring-2 ring-forest/30 border-forest" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-bold text-forest">
                          {h.hall_code}
                        </span>
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          {layout.benchCount} Benches × {layout.seatsPerBench} Seats
                        </span>
                      </div>
                      <h3 className="mt-1.5 font-bold text-base text-slate-900">
                        {h.hall_name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {h.exam_date ? formatDateDmy(h.exam_date) : "Date TBD"}{" "}
                        {h.start_time ? `· ${formatTimeRange12h(h.start_time, h.end_time)}` : ""}
                      </p>
                    </div>
                    {isExamAdmin && (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => openEditHall(h)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                          title="Edit Hall, Benches & Invigilator"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteHall(h)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          title="Delete Exam Hall"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#f8faf9] p-3 text-xs space-y-1">
                    <div>
                      <span className="text-slate-400">Invigilator:</span>{" "}
                      <strong className="text-slate-800">{h.invigilator_name || "Unassigned"}</strong>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-slate-400">Seated:</span>{" "}
                        <strong className="text-forest">
                          {seated.length} / {h.capacity || totalBenchSeats}
                        </strong>{" "}
                        <span className="text-slate-400">· Present: {presentCount}</span>
                      </div>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {layout.seatingRule === "one_per_team"
                          ? "1/Team/Bench"
                          : "Sequential"}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedHallId(h.id);
                        setHallSubView("attendance");
                      }}
                      className={`text-xs py-2 px-2.5 rounded-xl font-semibold transition ${
                        isSelected && hallSubView === "attendance"
                          ? "bg-forest text-white"
                          : "border border-[#d6e2dc] bg-white text-forest hover:bg-mint-soft"
                      }`}
                    >
                      <ClipboardCheck size={13} className="inline mr-1" />
                      Attendance
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedHallId(h.id);
                        setHallSubView("map");
                      }}
                      className={`text-xs py-2 px-2.5 rounded-xl font-semibold transition ${
                        isSelected && hallSubView === "map"
                          ? "bg-forest text-white"
                          : "border border-[#d6e2dc] bg-white text-forest hover:bg-mint-soft"
                      }`}
                    >
                      <LayoutGrid size={13} className="inline mr-1" />
                      Bench Map
                    </button>
                    {isExamAdmin && (
                      <button
                        type="button"
                        onClick={() => openAssignModal("hall", h)}
                        className="btn-secondary py-2 px-2.5 text-xs"
                      >
                        <Users size={13} /> Assign
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!seated.length}
                      onClick={() => setTicketStudents(seated)}
                      className="btn-secondary py-2 px-2.5 text-xs"
                    >
                      <Ticket size={13} /> Tickets
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportHallArrangementMapPdf(
                          [h],
                          students,
                          teamCodeMap,
                          hallLayoutMap,
                          writtenTitle,
                          teams.length || 4
                        )
                      }
                      className="btn-secondary py-2 px-2.5 text-xs"
                      title="Download Visual Classroom Bench & Seat Map PDF"
                    >
                      <LayoutGrid size={13} /> Map PDF
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportHallDoorChartsPdf([h], students, teamMap, writtenTitle)
                      }
                      className="btn-secondary py-2 px-2.5 text-xs"
                      title="Download printable Exam Hall Door Chart PDF"
                    >
                      <Printer size={13} /> Door Chart
                    </button>
                  </div>
                </div>
              );
            })}
            {!myHalls.length && (
              <div className="card p-8 text-center text-sm text-slate-400 md:col-span-2 xl:col-span-3">
                {isExamAdmin
                  ? "No exam halls created yet. Click Add Exam Hall to create classes, benches, and assign invigilators."
                  : "No exam halls are assigned to your invigilator account yet."}
              </div>
            )}
          </div>

          {/* Active Hall Panel (Attendance Register OR Visual Bench & Seat Map) */}
          {activeHall && activeHallLayout && (
            <div className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-4 sm:px-6 py-4">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                    {hallSubView === "map"
                      ? "Classroom Bench & Seat Arrangement Map"
                      : "Invigilator Hall Attendance Register"}
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    {activeHall.hall_code} — {activeHall.hall_name} ({allActiveHallStudents.length} /{" "}
                    {activeHallLayout.benchCount * activeHallLayout.seatsPerBench} seated)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Invigilator: <strong>{activeHall.invigilator_name || "Unassigned"}</strong> ·{" "}
                    {activeHallLayout.benchCount} Benches × {activeHallLayout.seatsPerBench} Seats ·{" "}
                    Present:{" "}
                    <strong className="text-emerald-700">
                      {allActiveHallStudents.filter((s) => s.written_exam_attendance === "present").length}
                    </strong>{" "}
                    / {allActiveHallStudents.length}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-[#dce4df] bg-[#f8faf9] p-1">
                    <button
                      type="button"
                      onClick={() => setHallSubView("attendance")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        hallSubView === "attendance"
                          ? "bg-forest text-white shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <ClipboardCheck size={13} /> Attendance
                    </button>
                    <button
                      type="button"
                      onClick={() => setHallSubView("map")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        hallSubView === "map"
                          ? "bg-forest text-white shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <LayoutGrid size={13} /> Bench &amp; Seat Map
                    </button>
                  </div>

                  {canExport && (
                    <button
                      type="button"
                      onClick={() =>
                        exportHallArrangementMapPdf(
                          [activeHall],
                          students,
                          teamCodeMap,
                          hallLayoutMap,
                          writtenTitle,
                          teams.length || 4
                        )
                      }
                      className="btn-secondary py-2 text-xs"
                    >
                      <Download size={13} /> Hall Map PDF
                    </button>
                  )}
                </div>
              </div>

              {hallSubView === "attendance" ? (
                <>
                  {/* Attendance Toolbar: QR Scan + Filters + Exports */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eef2ef] bg-[#f9fbfa] px-4 sm:px-6 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5">
                        <Search size={13} className="text-slate-400" />
                        <input
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="Search seat, name or ID..."
                          className="bg-transparent text-xs outline-none w-36 sm:w-44"
                        />
                      </div>
                      <select
                        value={hallAttFilter}
                        onChange={(e) => setHallAttFilter(e.target.value as any)}
                        className="input w-auto py-1.5 text-xs font-semibold"
                      >
                        <option value="all">All ({allActiveHallStudents.length})</option>
                        <option value="unmarked">
                          Unmarked ({allActiveHallStudents.filter((s) => !s.written_exam_attendance || s.written_exam_attendance === "unmarked").length})
                        </option>
                        <option value="present">
                          Present ({allActiveHallStudents.filter((s) => s.written_exam_attendance === "present").length})
                        </option>
                        <option value="absent">
                          Absent ({allActiveHallStudents.filter((s) => s.written_exam_attendance === "absent").length})
                        </option>
                      </select>
                      {canExport && allActiveHallStudents.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => exportActiveHallAttendance("csv")}
                            className="btn-secondary py-1.5 text-xs"
                          >
                            <Download size={13} /> CSV
                          </button>
                          <button
                            type="button"
                            onClick={() => exportActiveHallAttendance("pdf")}
                            className="btn-secondary py-1.5 text-xs"
                          >
                            <FileText size={13} /> PDF
                          </button>
                        </>
                      )}
                    </div>

                    <form onSubmit={scanHallQr} className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5">
                        <QrCode size={14} className="text-forest" />
                        <input
                          ref={hallQrRef}
                          value={hallQr}
                          onChange={(e) => setHallQr(e.target.value)}
                          placeholder="Scan Hall Ticket QR (IND26-xxxxx)"
                          className="bg-transparent font-mono text-xs outline-none w-44 sm:w-48"
                        />
                      </div>
                      <button type="submit" className="btn py-1.5 text-xs">
                        Mark Present
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          unlockScanAudio();
                          setHallCamFeedback(null);
                          setHallCameraOpen(true);
                        }}
                        className="btn-secondary py-1.5 text-xs"
                      >
                        <Camera size={14} /> Scan Phone QR
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          unlockScanAudio();
                          setHallAudioVoice((v) => !v);
                        }}
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                          hallAudioVoice
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-slate-50 text-slate-500"
                        }`}
                        title="Toggle beep & read student name aloud"
                      >
                        {hallAudioVoice ? <Volume2 size={14} /> : <VolumeX size={14} />}
                      </button>
                    </form>
                  </div>

                  <div className="md:hidden divide-y divide-[#eef2ef]">
                    {hallStudents.map((st) => (
                      <div key={st.id} className="p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-sm text-slate-900">{st.full_name}</div>
                            <div className="text-xs font-mono text-slate-500">
                              {st.hall_seat_no || "—"} · {st.registration_no || "—"}
                              {st.team_id ? ` · ${teamCodeMap.get(st.team_id) || ""}` : ""}
                            </div>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              markHallAttendance(st.id, activeHall.id, "present", st.full_name)
                            }
                            className={`rounded-xl py-2 text-xs font-semibold ${
                              st.written_exam_attendance === "present"
                                ? "bg-emerald-700 text-white"
                                : "bg-emerald-50 text-emerald-800"
                            }`}
                          >
                            Present
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              markHallAttendance(st.id, activeHall.id, "absent", st.full_name)
                            }
                            className={`rounded-xl py-2 text-xs font-semibold ${
                              st.written_exam_attendance === "absent"
                                ? "bg-red-700 text-white"
                                : "bg-red-50 text-red-700"
                            }`}
                          >
                            Absent
                          </button>
                        </div>
                      </div>
                    ))}
                    {!hallStudents.length && (
                      <div className="py-8 text-center text-sm text-slate-400">
                        No students assigned to this hall match your filter.
                      </div>
                    )}
                  </div>

                  <div className="hidden md:block overflow-x-auto">
                    <table className="table w-full">
                      <thead>
                        <tr>
                          <th>Bench / Seat</th>
                          <th>Reg ID</th>
                          <th>Student Name</th>
                          <th>Team</th>
                          <th>Division</th>
                          <th>Hall Attendance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hallStudents.map((st) => (
                          <tr key={st.id}>
                            <td>
                              <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-xs font-bold text-amber-800">
                                {st.hall_seat_no || "—"}
                              </span>
                            </td>
                            <td className="font-mono text-xs">{st.registration_no || "—"}</td>
                            <td className="font-semibold text-slate-900">{st.full_name}</td>
                            <td>
                              {st.team_id ? (
                                <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[11px] font-bold text-forest">
                                  {teamCodeMap.get(st.team_id) || "Team"}
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                            <td className="text-xs text-slate-600">{st.division || "—"}</td>
                            <td>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    markHallAttendance(st.id, activeHall.id, "present", st.full_name)
                                  }
                                  className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                                    st.written_exam_attendance === "present"
                                      ? "bg-emerald-700 text-white"
                                      : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                  }`}
                                >
                                  Present
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    markHallAttendance(st.id, activeHall.id, "absent", st.full_name)
                                  }
                                  className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                                    st.written_exam_attendance === "absent"
                                      ? "bg-red-700 text-white"
                                      : "bg-red-50 text-red-700 hover:bg-red-100"
                                  }`}
                                >
                                  Absent
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        {!hallStudents.length && (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-sm text-slate-400">
                              No students assigned to this hall match your filter.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                /* Visual Interactive Classroom Bench & Seat Map */
                <div className="p-4 sm:p-6 space-y-5">
                  {isExamAdmin && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-4 py-3">
                      <div className="text-xs text-slate-600">
                        <strong>Interactive Editor:</strong> Click any seat to assign, swap, move, or remove a student. Tentative rule:{" "}
                        <span className="font-semibold text-forest">
                          {activeHallLayout.seatingRule === "one_per_team"
                            ? "1 member per team per bench"
                            : "Sequential"}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openEditHall(activeHall)}
                          className="btn-secondary py-1.5 text-xs"
                        >
                          <Pencil size={13} /> Edit Benches / Seats
                        </button>
                        <button
                          type="button"
                          onClick={() => openAutoAssignModal([activeHall.id])}
                          className="btn-secondary py-1.5 text-xs border-amber-300 bg-amber-50 text-amber-900"
                        >
                          <Sparkles size={13} /> Auto-Fill This Hall
                        </button>
                        {allActiveHallStudents.length > 0 && (
                          <button
                            type="button"
                            onClick={() => clearHallSeating(activeHall)}
                            className="btn-secondary py-1.5 text-xs text-red-700 border-red-200 hover:bg-red-50"
                          >
                            <Trash2 size={13} /> Clear Seating
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {movingStudent && isExamAdmin && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
                      <div className="flex items-center gap-2 font-semibold">
                        <ArrowLeftRight size={15} className="text-amber-700" />
                        Moving / Swapping: <strong>{movingStudent.full_name}</strong> ({movingStudent.hall_seat_no || "unseated"}) — Click any seat below to place or swap!
                      </div>
                      <button
                        type="button"
                        onClick={() => setMovingStudent(null)}
                        className="rounded-lg bg-white px-2.5 py-1 font-semibold text-amber-900 border border-amber-300"
                      >
                        Cancel Move
                      </button>
                    </div>
                  )}

                  {/* Front of Class / Invigilator Desk Banner */}
                  <div className="mx-auto max-w-md rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-2 text-center text-[11px] font-bold uppercase tracking-wider text-amber-900">
                    Front of Class · Invigilator Desk ({activeHall.invigilator_name || "Unassigned"})
                  </div>

                  {/* Benches Grid */}
                  {(() => {
                    const slotMap = new Map<string, any>();
                    allActiveHallStudents.forEach((st) => {
                      const pos = getStudentBenchSeat(st, activeHallLayout.seatsPerBench);
                      if (pos) slotMap.set(`${pos.bench}-${pos.seat}`, st);
                    });
                    const cols = activeHallLayout.benchesPerRow || 2;
                    const gridColsClass =
                      cols === 1
                        ? "grid-cols-1"
                        : cols === 3
                        ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
                        : cols >= 4
                        ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-4"
                        : "grid-cols-1 md:grid-cols-2";

                    return (
                      <div className={`grid gap-4 ${gridColsClass}`}>
                        {Array.from({ length: activeHallLayout.benchCount }, (_, bIdx) => {
                          const benchNo = bIdx + 1;
                          const benchSeats = Array.from(
                            { length: activeHallLayout.seatsPerBench },
                            (_, sIdx) => {
                              const seatPos = sIdx + 1;
                              return {
                                seatPos,
                                seatCode: formatHallSeatLabel(benchNo, seatPos),
                                student: slotMap.get(`${benchNo}-${seatPos}`) || null,
                              };
                            }
                          );
                          const teamCounts = new Map<string, number>();
                          benchSeats.forEach((bs) => {
                            if (bs.student?.team_id) {
                              teamCounts.set(
                                bs.student.team_id,
                                (teamCounts.get(bs.student.team_id) || 0) + 1
                              );
                            }
                          });
                          const hasDuplicateTeam = Array.from(teamCounts.values()).some((c) => c > 1);
                          const seatedOnBench = benchSeats.filter((bs) => bs.student).length;

                          return (
                            <div
                              key={benchNo}
                              className="rounded-2xl border border-[#d6e2dc] bg-white overflow-hidden shadow-sm"
                            >
                              <div className="flex items-center justify-between gap-2 bg-forest px-4 py-2 text-white">
                                <span className="font-mono text-xs font-bold tracking-wider">
                                  BENCH {String(benchNo).padStart(2, "0")}
                                </span>
                                <div className="flex items-center gap-2">
                                  {hasDuplicateTeam && (
                                    <span className="rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                                      Same-Team Overlap
                                    </span>
                                  )}
                                  <span className="text-[11px] font-semibold text-emerald-100">
                                    {seatedOnBench}/{activeHallLayout.seatsPerBench} seated
                                  </span>
                                </div>
                              </div>

                              <div className="divide-y divide-[#eef2ef]">
                                {benchSeats.map(({ seatPos, seatCode, student: occ }) => {
                                  const att = occ?.written_exam_attendance || "unmarked";
                                  const isBeingMoved = occ && movingStudent?.id === occ.id;
                                  return (
                                    <div
                                      key={seatCode}
                                      onClick={() => {
                                        if (isExamAdmin) {
                                          if (movingStudent) {
                                            if (occ?.id === movingStudent.id) {
                                              setMovingStudent(null);
                                            } else {
                                              assignStudentToSingleSlot(
                                                movingStudent,
                                                activeHall,
                                                benchNo,
                                                seatPos,
                                                occ
                                              );
                                            }
                                          } else {
                                            setSeatPickerSearch("");
                                            setSeatPicker({
                                              hall: activeHall,
                                              benchNo,
                                              seatPos,
                                              occupant: occ,
                                            });
                                          }
                                        }
                                      }}
                                      className={`flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs transition ${
                                        isExamAdmin ? "cursor-pointer hover:bg-mint-soft/40" : ""
                                      } ${isBeingMoved ? "bg-amber-50 ring-2 ring-inset ring-amber-400" : ""}`}
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <span
                                          className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                                            occ
                                              ? "bg-emerald-50 text-forest border border-emerald-200"
                                              : "bg-slate-100 text-slate-400"
                                          }`}
                                        >
                                          {seatCode}
                                        </span>
                                        {occ ? (
                                          <div className="min-w-0">
                                            <div className="font-semibold text-slate-900 truncate">
                                              {occ.full_name}
                                            </div>
                                            <div className="text-[11px] font-mono text-slate-500 truncate">
                                              {occ.registration_no || "—"}
                                            </div>
                                          </div>
                                        ) : (
                                          <span className="text-slate-400 italic">
                                            {isExamAdmin
                                              ? movingStudent
                                                ? "Click to place here"
                                                : "+ Empty Seat (click to assign)"
                                              : "Empty Seat"}
                                          </span>
                                        )}
                                      </div>

                                      {occ && (
                                        <div className="flex items-center gap-1.5 shrink-0">
                                          {occ.team_id && (
                                            <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                              {teamCodeMap.get(occ.team_id) || "TM"}
                                            </span>
                                          )}
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              const nextStatus =
                                                att === "present" ? "absent" : "present";
                                              markHallAttendance(
                                                occ.id,
                                                activeHall.id,
                                                nextStatus,
                                                occ.full_name
                                              );
                                            }}
                                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                              att === "present"
                                                ? "bg-emerald-700 text-white"
                                                : att === "absent"
                                                ? "bg-red-700 text-white"
                                                : "bg-slate-100 text-slate-600 hover:bg-emerald-100"
                                            }`}
                                            title="Click to toggle Present / Absent"
                                          >
                                            {att === "present"
                                              ? "P"
                                              : att === "absent"
                                              ? "A"
                                              : "Mark"}
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: VIVA DESKS & TWO JUDGES SETUP (ADMIN) */}
      {tab === "desks" && isExamAdmin && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Viva Voce Desks &amp; Judge Panels
              </h2>
              <p className="text-xs text-slate-500">
                Create desks, link a Desk portal account (role: Viva Desk), add two judges per desk, and assign students
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {desks.length > 0 && canExport && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      exportVivaDeskLabelsPdf(desks, students, profileMap, teamMap, vivaTitle, false)
                    }
                    className="btn-secondary text-xs"
                  >
                    <Printer size={14} /> Print All Desk Labels
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportVivaDeskLabelsPdf(desks, students, profileMap, teamMap, vivaTitle, true)
                    }
                    className="btn-secondary text-xs"
                  >
                    <FileText size={14} /> Labels &amp; Rosters PDF
                  </button>
                </>
              )}
              <Link href="/users" className="btn-secondary text-xs">
                <UserCog size={14} /> Create Desk Accounts
              </Link>
              <button type="button" onClick={openCreateDesk} className="btn text-xs">
                <Plus size={14} /> Add Viva Desk
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {desks.map((d) => {
              const deskUser = d.desk_user_id ? profileMap.get(d.desk_user_id) : null;
              const assigned = students.filter((s) => s.viva_desk_id === d.id);
              const gradedCount = assigned.filter(
                (s) => s.viva_marks !== null && s.viva_marks !== undefined
              ).length;
              return (
                <div key={d.id} className="card p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-800">
                        {d.desk_code}
                      </span>
                      <h3 className="mt-1.5 font-bold text-base text-slate-900">
                        {d.desk_name}
                      </h3>
                      {d.room_location && (
                        <p className="text-xs text-slate-500">{d.room_location}</p>
                      )}
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => openEditDesk(d)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteDesk(d)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#f8faf9] p-3 text-xs space-y-1.5">
                    <div>
                      <span className="text-slate-400">Desk Account:</span>{" "}
                      <strong className="text-slate-800">
                        {deskUser ? `${deskUser.full_name} (${deskUser.email || ""})` : "Unassigned"}
                      </strong>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block">
                          Judge 1
                        </span>
                        <span className="font-semibold text-slate-800">
                          {d.judge_1_name || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block">
                          Judge 2
                        </span>
                        <span className="font-semibold text-slate-800">
                          {d.judge_2_name || "—"}
                        </span>
                      </div>
                    </div>
                    <div className="pt-1 text-slate-500">
                      Students: <strong className="text-forest">{assigned.length}</strong> · Scored:{" "}
                      <strong>{gradedCount}</strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openAssignModal("desk", d)}
                      className="btn-secondary flex-1 py-2 text-xs"
                    >
                      <Users size={13} /> Assign
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportVivaDeskLabelsPdf([d], students, profileMap, teamMap, vivaTitle, true)
                      }
                      className="btn-secondary py-2 text-xs"
                      title="Download Desk Signboard Label & Candidate Roster PDF"
                    >
                      <Printer size={13} /> Label &amp; Roster
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDeskId(d.id);
                        setTab("viva");
                      }}
                      className="btn py-2 text-xs"
                    >
                      Open Sheet
                    </button>
                  </div>
                </div>
              );
            })}
            {!desks.length && (
              <div className="card p-10 text-center text-sm text-slate-400 md:col-span-2 xl:col-span-3">
                No Viva Desks configured yet. Click &ldquo;Add Viva Desk&rdquo; to set up desks with two judges and assign students.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: VIVA JUDGING SHEET (FOR VIVA DESK ACCOUNTS & ADMINS) */}
      {tab === "viva" && (
        <div className="space-y-4">
          <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {myDesks.length > 0 && (
                <select
                  value={selectedDeskId}
                  onChange={(e) => setSelectedDeskId(e.target.value)}
                  className="input w-auto text-xs font-semibold"
                >
                  {isExamAdmin && <option value="all">All Viva Desks</option>}
                  {myDesks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.desk_code} · {d.desk_name} ({[d.judge_1_name, d.judge_2_name].filter(Boolean).join(" & ") || "2 Judges"})
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5">
                <Search size={14} className="text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search student or ID..."
                  className="w-40 bg-transparent text-xs outline-none placeholder:text-slate-400"
                />
              </div>
            </div>

            <span className="rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-forest">
              Max Viva Marks: {vivaMaxMarks}
            </span>
          </div>

          {selectedDeskId !== "all" && deskMap.get(selectedDeskId) && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/60 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-bold text-slate-900">
                  {deskMap.get(selectedDeskId)!.desk_code} — {deskMap.get(selectedDeskId)!.desk_name}
                </span>
                {deskMap.get(selectedDeskId)!.room_location && (
                  <span className="ml-2 text-slate-500">
                    ({deskMap.get(selectedDeskId)!.room_location})
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-3 text-slate-700">
                {[deskMap.get(selectedDeskId)!.judge_1_name, deskMap.get(selectedDeskId)!.judge_2_name]
                  .filter(Boolean)
                  .join(" & ") && (
                  <span>
                    Desk Judges:{" "}
                    <strong>
                      {[
                        deskMap.get(selectedDeskId)!.judge_1_name,
                        deskMap.get(selectedDeskId)!.judge_2_name,
                      ]
                        .filter(Boolean)
                        .join(" & ")}
                    </strong>
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="card overflow-hidden">
            {/* Unified Subject-Wise Viva Cards (Mobile + Desktop) */}
            <div className="divide-y divide-[#eef2ef]">
              {pagedVivaStudents.map((s) => {
                const desk = s.viva_desk_id ? deskMap.get(s.viva_desk_id) : null;
                const d = vivaDrafts[s.id] || {
                  total: "",
                  subjects: toStringBreakdown(undefined, VIVA_SUBJECTS),
                  remarks: "",
                  passStatus: s.final_pass_status || "pending",
                };
                const vivaNum =
                  d.total.trim() !== "" && Number.isFinite(Number(d.total))
                    ? Number(d.total)
                    : null;
                const vivaPctText = formatPercentageText(vivaNum, vivaMaxMarks);
                const combinedStats = calcCombinedExamStats(
                  s.written_exam_marks,
                  vivaNum,
                  writtenMaxMarks,
                  vivaMaxMarks
                );

                return (
                  <div key={s.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm sm:text-base text-slate-900">
                          {s.full_name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-mono text-slate-500">
                          <span>{s.registration_no || "—"}</span>
                          {s.division && <span>· {s.division}</span>}
                          {desk && (
                            <span className="rounded bg-amber-50 px-2 py-0.5 font-sans font-semibold text-amber-800">
                              {desk.desk_code} · {desk.desk_name}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
                        <span className="rounded-full bg-mint-soft px-3 py-1 font-extrabold text-forest">
                          Viva: {vivaNum ?? "—"} / {vivaMaxMarks} ({vivaPctText})
                        </span>
                        {combinedStats.totalObtained !== null && (
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-bold text-emerald-800">
                            Grand Total: {combinedStats.totalObtained}/{combinedStats.totalMax} ({combinedStats.percentageText})
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Single Unified 6-subject grid (10 each = 60) */}
                    <div className="rounded-2xl border border-[#e3eae6] bg-[#fafcfb] p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800">
                          Viva Subject Marks (10 marks each · Auto Total / {vivaMaxMarks})
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-500">
                            Total / {vivaMaxMarks}:
                          </span>
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            max={vivaMaxMarks}
                            className="input w-20 py-1 px-2 text-xs font-mono font-bold"
                            placeholder="0"
                            value={d.total}
                            onChange={(e) => updateVivaTotalDirect(s.id, e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        {VIVA_SUBJECTS.map((subj) => (
                          <label
                            key={subj.key}
                            className="flex flex-col text-[10px] font-semibold text-slate-600"
                          >
                            <span>
                              {subj.label} <span className="text-slate-400">(/{subj.max})</span>
                            </span>
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={subj.max}
                              placeholder={`0–${subj.max}`}
                              className="input mt-0.5 py-1.5 px-2 text-xs font-mono"
                              value={d.subjects?.[subj.key] ?? ""}
                              onChange={(e) =>
                                updateVivaSubject(s.id, subj.key, e.target.value)
                              }
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        className="input py-1.5 text-xs flex-1 min-w-[180px]"
                        placeholder="Viva remarks (optional)"
                        value={d.remarks}
                        onChange={(e) =>
                          setVivaDrafts((prev) => ({
                            ...prev,
                            [s.id]: { ...d, remarks: e.target.value },
                          }))
                        }
                      />
                      <select
                        value={d.passStatus}
                        onChange={(e) =>
                          setVivaDrafts((prev) => ({
                            ...prev,
                            [s.id]: { ...d, passStatus: e.target.value },
                          }))
                        }
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold outline-none ${
                          d.passStatus === "passed"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                            : d.passStatus === "failed"
                            ? "border-red-300 bg-red-50 text-red-700"
                            : "border-[#dce4df] bg-white text-slate-700"
                        }`}
                      >
                        <option value="pending">Pending</option>
                        <option value="passed">Passed</option>
                        <option value="failed">Failed</option>
                      </select>
                      <button
                        type="button"
                        disabled={savingStudentId === s.id}
                        onClick={() => saveVivaMark(s)}
                        className="btn py-1.5 px-4 text-xs shrink-0"
                      >
                        <Save size={13} /> Save Viva
                      </button>
                    </div>
                  </div>
                );
              })}
              {!vivaStudents.length && (
                <div className="py-10 text-center text-sm text-slate-400">
                  No students assigned to your Viva Desk yet.
                </div>
              )}
            </div>

            <TablePagination
              page={vivaPage}
              pageSize={vivaPageSize}
              totalItems={vivaStudents.length}
              onPageChange={setVivaPage}
              onPageSizeChange={setVivaPageSize}
            />
          </div>
        </div>
      )}

      {/* Set Total Marks Modal (Admin) */}
      {maxMarksOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form onSubmit={saveMaxMarks} className="card my-auto flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Configure Exam Total Marks</h2>
                <p className="text-xs text-slate-500">
                  Set total marks for Final Written Exam &amp; Viva Voce
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMaxMarksOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <label className="block text-xs font-semibold text-slate-700">
                Written Exam Title
                <input
                  required
                  className="input mt-1"
                  value={cfgWrittenTitle}
                  onChange={(e) => setCfgWrittenTitle(e.target.value)}
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Written Exam Max Marks
                <input
                  type="number"
                  required
                  min={1}
                  className="input mt-1 font-mono"
                  value={cfgWrittenMax}
                  onChange={(e) => setCfgWrittenMax(e.target.value)}
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Viva Voce Title
                <input
                  required
                  className="input mt-1"
                  value={cfgVivaTitle}
                  onChange={(e) => setCfgVivaTitle(e.target.value)}
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Viva Max Marks
                <input
                  type="number"
                  required
                  min={1}
                  className="input mt-1 font-mono"
                  value={cfgVivaMax}
                  onChange={(e) => setCfgVivaMax(e.target.value)}
                />
              </label>
            </div>
            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button type="button" className="btn-secondary" onClick={() => setMaxMarksOpen(false)}>
                Cancel
              </button>
              <button type="submit" disabled={savingConfig} className="btn">
                {savingConfig ? "Saving..." : "Save Marks Config"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Exam Hall Modal (with Benches, Seats & Rule Config) */}
      {hallModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form onSubmit={saveHall} className="card my-auto flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <h2 className="text-lg font-bold text-slate-900">
                {editingHallId ? "Edit Exam Hall & Benches" : "Add Exam Hall / Class"}
              </h2>
              <button
                type="button"
                onClick={() => setHallModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Hall / Class Code <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1 font-mono"
                    value={hCode}
                    onChange={(e) => setHCode(e.target.value)}
                    placeholder="H01"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Hall Name / Class Room <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1"
                    value={hName}
                    onChange={(e) => setHName(e.target.value)}
                    placeholder="e.g. Class Room 1"
                  />
                </label>
              </div>

              {/* Benches & Seats Configuration */}
              <div className="rounded-xl border border-[#dce4df] bg-[#f8faf9] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-forest uppercase tracking-wider">
                    Bench &amp; Seat Layout
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-forest">
                    Total Seats: {Math.max(1, Number(hBenchCount || 0)) * Math.max(1, Number(hSeatsPerBench || 0))}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block text-xs font-semibold text-slate-700">
                    Benches
                    <input
                      type="number"
                      min={1}
                      max={60}
                      required
                      className="input mt-1 font-mono"
                      value={hBenchCount}
                      onChange={(e) => {
                        const v = e.target.value;
                        setHBenchCount(v);
                        const total = Math.max(1, Number(v || 1)) * Math.max(1, Number(hSeatsPerBench || 1));
                        setHCapacity(String(total));
                      }}
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Seats / Bench
                    <input
                      type="number"
                      min={1}
                      max={12}
                      required
                      className="input mt-1 font-mono"
                      value={hSeatsPerBench}
                      onChange={(e) => {
                        const v = e.target.value;
                        setHSeatsPerBench(v);
                        const total = Math.max(1, Number(hBenchCount || 1)) * Math.max(1, Number(v || 1));
                        setHCapacity(String(total));
                      }}
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Map Columns
                    <select
                      className="input mt-1"
                      value={hBenchesPerRow}
                      onChange={(e) => setHBenchesPerRow(e.target.value)}
                    >
                      <option value="1">1 / row</option>
                      <option value="2">2 / row</option>
                      <option value="3">3 / row</option>
                      <option value="4">4 / row</option>
                    </select>
                  </label>
                </div>
                <label className="block text-xs font-semibold text-slate-700">
                  Seating Rule
                  <select
                    className="input mt-1"
                    value={hSeatingRule}
                    onChange={(e) => setHSeatingRule(e.target.value as HallSeatingRule)}
                  >
                    <option value="one_per_team">
                      One member from each team per bench (Tentative)
                    </option>
                    <option value="sequential">Sequential / Manual Seating</option>
                  </select>
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Exam Date
                  <input
                    type="date"
                    className="input mt-1"
                    value={hDate}
                    onChange={(e) => setHDate(e.target.value)}
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Start Time
                  <input
                    type="time"
                    className="input mt-1"
                    value={hStart}
                    onChange={(e) => setHStart(e.target.value)}
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  End Time
                  <input
                    type="time"
                    className="input mt-1"
                    value={hEnd}
                    onChange={(e) => setHEnd(e.target.value)}
                  />
                </label>
              </div>
              <label className="block text-xs font-semibold text-slate-700">
                Assign Invigilator Account
                <select
                  className="input mt-1"
                  value={hInvigId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setHInvigId(id);
                    const p = profileMap.get(id);
                    if (p) setHInvigName(p.full_name);
                  }}
                >
                  <option value="">Select Invigilator…</option>
                  {(invigilatorUsers.length ? invigilatorUsers : staffProfiles).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.role.replaceAll("_", " ")})
                    </option>
                  ))}
                  {invigilatorUsers.length > 0 && (
                    <optgroup label="All Other Staff">
                      {staffProfiles
                        .filter((p) => p.role !== "invigilator")
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.full_name} ({p.role.replaceAll("_", " ")})
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Invigilator Display Name
                <input
                  className="input mt-1"
                  value={hInvigName}
                  onChange={(e) => setHInvigName(e.target.value)}
                  placeholder="Auto-filled or custom"
                />
              </label>
            </div>
            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button type="button" className="btn-secondary" onClick={() => setHallModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" disabled={savingHall} className="btn">
                {savingHall ? "Saving..." : "Save Hall"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Auto-Assign Exam Halls & Benches Wizard Modal */}
      {autoAssignOpen && isExamAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <div className="card my-auto flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  Tentative Team-Mixed Bench Allotment
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  Auto-Assign Students to Halls &amp; Benches
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAutoAssignOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Seating Rule
                  <select
                    className="input mt-1"
                    value={autoRule}
                    onChange={(e) => setAutoRule(e.target.value as HallSeatingRule)}
                  >
                    <option value="one_per_team">1 Member / Team / Bench (Tentative)</option>
                    <option value="sequential">Sequential Fill</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Student Pool
                  <select
                    className="input mt-1"
                    value={autoPool}
                    onChange={(e) => setAutoPool(e.target.value as "arrived" | "all")}
                  >
                    <option value="arrived">
                      Arrived Students Only ({students.filter((s) => s.arrived).length})
                    </option>
                    <option value="all">All Active Students ({students.length})</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Hall Distribution
                  <select
                    className="input mt-1"
                    value={autoDistribution}
                    onChange={(e) =>
                      setAutoDistribution(e.target.value as "balance" | "hall_by_hall")
                    }
                  >
                    <option value="balance">Balance evenly across selected halls</option>
                    <option value="hall_by_hall">Fill Hall 1 first, then next</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Assignment Scope
                  <select
                    className="input mt-1"
                    value={autoOnlyUnassigned ? "unassigned" : "reassign"}
                    onChange={(e) => setAutoOnlyUnassigned(e.target.value === "unassigned")}
                  >
                    <option value="unassigned">Unassigned students only</option>
                    <option value="reassign">Clear &amp; re-seat selected halls</option>
                  </select>
                </label>
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3.5 py-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAllowOverflow}
                  onChange={(e) => setAutoAllowOverflow(e.target.checked)}
                  className="h-4 w-4 rounded accent-forest"
                />
                Allow extra students from larger teams into remaining seats if team sizes differ
              </label>

              <div>
                <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>Target Exam Halls ({autoHallIds.size} selected)</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAutoHallIds(
                        autoHallIds.size === halls.length
                          ? new Set()
                          : new Set(halls.map((h) => h.id))
                      )
                    }
                    className="text-forest hover:underline"
                  >
                    {autoHallIds.size === halls.length ? "Clear All" : "Select All"}
                  </button>
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-[#eef2ef] rounded-xl border border-[#dce4df]">
                  {halls.map((h) => {
                    const layout =
                      hallLayoutMap.get(h.id) ||
                      resolveHallLayout(h, [], teams.length || 4);
                    const cap = layout.benchCount * layout.seatsPerBench;
                    const curCount = students.filter((s) => s.exam_hall_id === h.id).length;
                    const checked = autoHallIds.has(h.id);
                    return (
                      <label
                        key={h.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs cursor-pointer hover:bg-mint-soft/30"
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const next = new Set(autoHallIds);
                              if (checked) next.delete(h.id);
                              else next.add(h.id);
                              setAutoHallIds(next);
                            }}
                            className="h-4 w-4 rounded accent-forest"
                          />
                          <span className="font-mono font-bold text-forest">{h.hall_code}</span>
                          <span className="font-semibold text-slate-800">{h.hall_name}</span>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {layout.benchCount}×{layout.seatsPerBench} ({curCount}/{cap} seated)
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setAutoAssignOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={runningAutoAssign}
                onClick={runAutoAssignPlan}
                className="btn"
              >
                <Wand2 size={14} />
                {runningAutoAssign ? "Assigning..." : "Auto-Assign Seating"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single Bench/Seat Editor Modal */}
      {seatPicker && isExamAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <div className="card my-auto flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  {seatPicker.hall.hall_code} — Bench {String(seatPicker.benchNo).padStart(2, "0")} ·{" "}
                  {formatHallSeatLabel(seatPicker.benchNo, seatPicker.seatPos)}
                </div>
                <h2 className="text-base font-bold text-slate-900">
                  {seatPicker.occupant ? `Seated: ${seatPicker.occupant.full_name}` : "Assign Student to Seat"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSeatPicker(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            {seatPicker.occupant && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef2ef] bg-[#f8faf9] px-6 py-3">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMovingStudent(seatPicker.occupant);
                      setSeatPicker(null);
                    }}
                    className="btn-secondary py-1.5 text-xs border-amber-300 bg-amber-50 text-amber-900"
                  >
                    <ArrowLeftRight size={13} /> Move / Swap Seat
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTicketStudents([seatPicker.occupant]);
                      setSeatPicker(null);
                    }}
                    className="btn-secondary py-1.5 text-xs"
                  >
                    <Ticket size={13} /> Ticket
                  </button>
                </div>
                <button
                  type="button"
                  disabled={savingSeatAction}
                  onClick={() => unassignSingleStudent(seatPicker.occupant)}
                  className="btn-secondary py-1.5 text-xs text-red-700 border-red-200 hover:bg-red-50"
                >
                  <Trash2 size={13} /> Remove from Seat
                </button>
              </div>
            )}

            <div className="border-b border-slate-100 px-6 py-3">
              <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5">
                <Search size={14} className="text-slate-400" />
                <input
                  value={seatPickerSearch}
                  onChange={(e) => setSeatPickerSearch(e.target.value)}
                  placeholder="Search student to place or swap into this seat..."
                  className="w-full bg-transparent text-xs outline-none"
                />
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#eef2ef] px-6">
              {students
                .filter((s) => {
                  if (seatPicker.occupant?.id === s.id) return false;
                  const q = seatPickerSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    s.full_name?.toLowerCase().includes(q) ||
                    s.registration_no?.toLowerCase().includes(q) ||
                    (s.team_id && (teamCodeMap.get(s.team_id) || "").toLowerCase().includes(q))
                  );
                })
                .sort((a, b) => {
                  const aUn = a.exam_hall_id ? 1 : 0;
                  const bUn = b.exam_hall_id ? 1 : 0;
                  if (aUn !== bUn) return aUn - bUn;
                  return (a.full_name || "").localeCompare(b.full_name || "");
                })
                .slice(0, 60)
                .map((st) => {
                  const curH = st.exam_hall_id ? hallMap.get(st.exam_hall_id) : null;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      disabled={savingSeatAction}
                      onClick={() =>
                        assignStudentToSingleSlot(
                          st,
                          seatPicker.hall,
                          seatPicker.benchNo,
                          seatPicker.seatPos,
                          seatPicker.occupant
                        )
                      }
                      className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-mint-soft/40 transition"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {st.full_name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {st.registration_no || "—"}
                          {st.team_id ? ` · ${teamCodeMap.get(st.team_id) || ""}` : ""}
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] font-semibold text-slate-500">
                        {curH ? `${curH.hall_code} (${st.hall_seat_no || "—"})` : "Unassigned"}
                      </span>
                    </button>
                  );
                })}
            </div>

            <div className="flex shrink-0 justify-end border-t border-slate-100 bg-[#f9fbfa] px-6 py-3">
              <button type="button" className="btn-secondary text-xs" onClick={() => setSeatPicker(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Viva Desk Modal */}
      {deskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form onSubmit={saveDesk} className="card my-auto flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingDeskId ? "Edit Viva Desk & Judges" : "Add Viva Desk & Judges"}
                </h2>
                <p className="text-xs text-slate-500">
                  Each desk uses 1 Viva Desk login account and holds 2 Judges
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeskModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Desk Code <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1 font-mono"
                    value={dCode}
                    onChange={(e) => setDCode(e.target.value)}
                    placeholder="D01"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Room / Location
                  <input
                    className="input mt-1"
                    value={dRoom}
                    onChange={(e) => setDRoom(e.target.value)}
                    placeholder="e.g. Room 202"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Desk Name <span className="text-red-500">*</span>
                <input
                  required
                  className="input mt-1"
                  value={dName}
                  onChange={(e) => setDName(e.target.value)}
                  placeholder="e.g. Desk 1 — Panel A"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Desk Portal Login Account (role: Viva Desk)
                <select
                  className="input mt-1"
                  value={dUserId}
                  onChange={(e) => setDUserId(e.target.value)}
                >
                  <option value="">Select Viva Desk User…</option>
                  {(vivaDeskUsers.length ? vivaDeskUsers : staffProfiles).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.email || p.role})
                    </option>
                  ))}
                  {vivaDeskUsers.length > 0 && (
                    <optgroup label="All Other Staff">
                      {staffProfiles
                        .filter((p) => p.role !== "viva_desk")
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.full_name} ({p.role.replaceAll("_", " ")})
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Judge 1 Name <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1"
                    value={dJudge1}
                    onChange={(e) => setDJudge1(e.target.value)}
                    placeholder="e.g. Usthad Ahmad"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Judge 2 Name <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1"
                    value={dJudge2}
                    onChange={(e) => setDJudge2(e.target.value)}
                    placeholder="e.g. Usthad Bilal"
                  />
                </label>
              </div>
            </div>
            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button type="button" className="btn-secondary" onClick={() => setDeskModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" disabled={savingDesk} className="btn">
                {savingDesk ? "Saving..." : "Save Desk"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign Students to Hall or Viva Desk Modal */}
      {assignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  {assignModal.kind === "hall" ? "Exam Hall Seating" : "Viva Desk Assignment"}
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  Assign Students to{" "}
                  {assignModal.kind === "hall"
                    ? `${(assignModal.target as ExamHall).hall_code} — ${(assignModal.target as ExamHall).hall_name}`
                    : `${(assignModal.target as VivaDesk).desk_code} — ${(assignModal.target as VivaDesk).desk_name}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAssignModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-[#f9fbfa] px-6 py-3">
              <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5">
                <Search size={14} className="text-slate-400" />
                <input
                  value={assignSearch}
                  onChange={(e) => setAssignSearch(e.target.value)}
                  placeholder="Search student or ID..."
                  className="w-44 bg-transparent text-xs outline-none"
                />
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assignOnlyUnassigned}
                    onChange={(e) => setAssignOnlyUnassigned(e.target.checked)}
                    className="h-4 w-4 rounded accent-forest"
                  />
                  Unassigned only
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const next = new Set(assignSelectedIds);
                    const allChecked =
                      assignCandidates.length > 0 &&
                      assignCandidates.every((s) => next.has(s.id));
                    if (allChecked) assignCandidates.forEach((s) => next.delete(s.id));
                    else assignCandidates.forEach((s) => next.add(s.id));
                    setAssignSelectedIds(next);
                  }}
                  className="text-xs font-semibold text-forest hover:underline"
                >
                  Toggle All ({assignCandidates.length})
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#eef2ef] px-6">
              {assignCandidates.map((s) => {
                const checked = assignSelectedIds.has(s.id);
                const curHall = s.exam_hall_id ? hallMap.get(s.exam_hall_id) : null;
                const curDesk = s.viva_desk_id ? deskMap.get(s.viva_desk_id) : null;
                return (
                  <label
                    key={s.id}
                    className="flex items-center justify-between gap-3 py-2.5 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = new Set(assignSelectedIds);
                          if (checked) next.delete(s.id);
                          else next.add(s.id);
                          setAssignSelectedIds(next);
                        }}
                        className="h-4 w-4 rounded accent-forest shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {s.full_name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {s.registration_no || "—"}
                          {s.team_id ? ` · ${teamCodeMap.get(s.team_id) || ""}` : ""}
                          {s.division ? ` · ${s.division}` : ""}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {assignModal.kind === "hall"
                        ? curHall
                          ? curHall.hall_code
                          : "Unassigned"
                        : curDesk
                        ? curDesk.desk_code
                        : "Unassigned"}
                    </span>
                  </label>
                );
              })}
              {!assignCandidates.length && (
                <div className="py-10 text-center text-sm text-slate-400">
                  No students match your filter.
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <span className="text-xs font-semibold text-forest">
                {assignSelectedIds.size} student{assignSelectedIds.size === 1 ? "" : "s"} selected
              </span>
              <div className="flex gap-2">
                <button type="button" className="btn-secondary" onClick={() => setAssignModal(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingAssign}
                  onClick={saveAssignment}
                  className="btn"
                >
                  <UserCheck size={14} />
                  {savingAssign ? "Saving..." : "Save Assignment"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {ticketStudents && (
        <HallTicketsModal
          students={ticketStudents}
          hallMap={hallMap}
          deskMap={deskMap}
          teamMap={teamMap}
          writtenTitle={writtenTitle}
          vivaTitle={vivaTitle}
          onClose={() => setTicketStudents(null)}
        />
      )}

      {hallCameraOpen && activeHall && (
        <QrCameraScannerModal
          title={`Exam Hall QR · ${activeHall.hall_code}`}
          subtitle={`Scan Hall Ticket QR for ${activeHall.hall_name}`}
          statusMessage={hallCamFeedback}
          audioVoiceEnabled={hallAudioVoice}
          onToggleAudioVoice={setHallAudioVoice}
          onScan={async (code) => {
            await processHallQrCode(code);
          }}
          onClose={() => setHallCameraOpen(false)}
        />
      )}
    </div>
  );
}
