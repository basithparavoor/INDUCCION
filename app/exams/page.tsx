"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import { HallTicketsModal } from "@/components/HallTicket";
import { exportHallDoorChartsPdf, exportVivaDeskLabelsPdf } from "@/components/ExamPrintables";
import { QrCameraScannerModal, type QrScanStatusMessage } from "@/components/QrCameraScanner";
import { TablePagination, usePagination } from "@/components/TablePagination";
import { announceScanResult, unlockScanAudio } from "@/lib/scan-audio";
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
  const { profile, can } = useAuth();
  const canView = can("exams", "view");
  const canExport = can("exams", "export");
  const isExamAdmin =
    profile?.role === "super_admin" ||
    profile?.role === "camp_director" ||
    profile?.role === "camp_coordinator" ||
    profile?.role === "academic";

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
  const [writtenMaxMarks, setWrittenMaxMarks] = useState<number>(100);
  const [vivaMaxMarks, setVivaMaxMarks] = useState<number>(50);
  const [writtenTitle, setWrittenTitle] = useState("Final Written Examination");
  const [vivaTitle, setVivaTitle] = useState("Final Viva Voce");
  const [maxMarksOpen, setMaxMarksOpen] = useState(false);
  const [cfgWrittenMax, setCfgWrittenMax] = useState("100");
  const [cfgVivaMax, setCfgVivaMax] = useState("50");
  const [cfgWrittenTitle, setCfgWrittenTitle] = useState("Final Written Examination");
  const [cfgVivaTitle, setCfgVivaTitle] = useState("Final Viva Voce");
  const [savingConfig, setSavingConfig] = useState(false);

  // Filters & Drafts for Written Marks
  const [search, setSearch] = useState("");
  const [hallFilter, setHallFilter] = useState("all");
  const [deskFilter, setDeskFilter] = useState("all");
  const [passFilter, setPassFilter] = useState("all");
  const [arrivedOnly, setArrivedOnly] = useState(true);
  const [writtenDrafts, setWrittenDrafts] = useState<
    Record<string, { marks: string; remarks: string; passStatus: string }>
  >({});
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);

  // Viva Desk Drafts
  const [selectedDeskId, setSelectedDeskId] = useState<string>("all");
  const [vivaDrafts, setVivaDrafts] = useState<
    Record<string, { j1: string; j2: string; remarks: string; passStatus: string }>
  >({});

  // Hall Attendance / Invigilator View
  const [selectedHallId, setSelectedHallId] = useState<string>("");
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
  const [hCapacity, setHCapacity] = useState("");
  const [hDate, setHDate] = useState("2026-12-24");
  const [hStart, setHStart] = useState("09:00");
  const [hEnd, setHEnd] = useState("11:00");
  const [hInvigId, setHInvigId] = useState("");
  const [hInvigName, setHInvigName] = useState("");
  const [savingHall, setSavingHall] = useState(false);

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

  const load = async () => {
    setLoading(true);
    const [{ data: st }, { data: hl }, { data: dk }, { data: tm }, { data: profs }, { data: camp }] =
      await Promise.all([
        supabase
          .from("students")
          .select("*")
          .eq("archived", false)
          .order("full_name"),
        supabase.from("exam_halls").select("*").order("hall_code"),
        supabase.from("viva_desks").select("*").order("desk_code"),
        supabase.from("teams").select("id,code,name").order("code"),
        supabase
          .from("profiles")
          .select("id,full_name,email,role")
          .eq("active", true)
          .not("role", "in", "(divisional_head,sub_user)")
          .order("full_name"),
        supabase
          .from("camps")
          .select(
            "written_exam_max_marks,viva_exam_max_marks,written_exam_title,viva_exam_title"
          )
          .eq("code", "INDUCCION-2026")
          .maybeSingle(),
      ]);

    const stList = st || [];
    setStudents(stList);
    setHalls((hl as ExamHall[]) || []);
    setDesks((dk as VivaDesk[]) || []);
    setTeams(tm || []);
    setStaffProfiles((profs as StaffProfile[]) || []);

    if (camp) {
      setWrittenMaxMarks(Number(camp.written_exam_max_marks || 100));
      setVivaMaxMarks(Number(camp.viva_exam_max_marks || 50));
      setWrittenTitle(camp.written_exam_title || "Final Written Examination");
      setVivaTitle(camp.viva_exam_title || "Final Viva Voce");
    }

    const wDrafts: Record<string, { marks: string; remarks: string; passStatus: string }> = {};
    const vDrafts: Record<string, { j1: string; j2: string; remarks: string; passStatus: string }> = {};
    stList.forEach((s: any) => {
      wDrafts[s.id] = {
        marks:
          s.written_exam_marks !== null && s.written_exam_marks !== undefined
            ? String(s.written_exam_marks)
            : "",
        remarks: s.written_exam_remarks || "",
        passStatus: s.final_pass_status || "pending",
      };
      vDrafts[s.id] = {
        j1:
          s.viva_judge1_marks !== null && s.viva_judge1_marks !== undefined
            ? String(s.viva_judge1_marks)
            : "",
        j2:
          s.viva_judge2_marks !== null && s.viva_judge2_marks !== undefined
            ? String(s.viva_judge2_marks)
            : "",
        remarks: s.viva_remarks || "",
        passStatus: s.final_pass_status || "pending",
      };
    });
    setWrittenDrafts(wDrafts);
    setVivaDrafts(vDrafts);
    setLoading(false);
  };

  useEffect(() => {
    if (canView) load();
  }, [canView]);

  const hallMap = useMemo(() => new Map(halls.map((h) => [h.id, h])), [halls]);
  const deskMap = useMemo(() => new Map(desks.map((d) => [d.id, d])), [desks]);
  const teamMap = useMemo(
    () => new Map(teams.map((t) => [t.id, `${t.code} — ${t.name}`])),
    [teams]
  );
  const profileMap = useMemo(
    () => new Map(staffProfiles.map((p) => [p.id, p])),
    [staffProfiles]
  );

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

  // Filtered Students for Written Marks & Results
  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (arrivedOnly && !s.arrived) return false;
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
        s.division?.toLowerCase().includes(q)
      );
    });
  }, [students, arrivedOnly, hallFilter, deskFilter, passFilter, search]);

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

  // Students in Selected Exam Hall (Invigilator Attendance)
  const activeHall = selectedHallId ? hallMap.get(selectedHallId) || null : null;
  const hallStudents = useMemo(() => {
    if (!selectedHallId) return [];
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => s.exam_hall_id === selectedHallId)
      .filter(
        (s) =>
          !q ||
          s.full_name?.toLowerCase().includes(q) ||
          s.registration_no?.toLowerCase().includes(q) ||
          s.hall_seat_no?.toLowerCase().includes(q)
      )
      .sort((a, b) => (a.hall_seat_no || "").localeCompare(b.hall_seat_no || ""));
  }, [students, selectedHallId, search]);

  // Save Max Marks Config
  const saveMaxMarks = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    const { error } = await supabase
      .from("camps")
      .update({
        written_exam_max_marks: Number(cfgWrittenMax || 100),
        viva_exam_max_marks: Number(cfgVivaMax || 50),
        written_exam_title: cfgWrittenTitle.trim() || "Final Written Examination",
        viva_exam_title: cfgVivaTitle.trim() || "Final Viva Voce",
      })
      .eq("code", "INDUCCION-2026");
    setSavingConfig(false);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setMaxMarksOpen(false);
      setFeedback({ type: "ok", text: "Updated Written & Viva exam total marks." });
      await load();
    }
  };

  // Save Written Exam Mark
  const saveWrittenMark = async (st: any) => {
    const d = writtenDrafts[st.id];
    if (!d) return;
    const val = d.marks.trim() === "" ? null : Number(d.marks);
    if (val !== null && (Number.isNaN(val) || val < 0 || val > writtenMaxMarks)) {
      setFeedback({
        type: "err",
        text: `Written mark must be between 0 and ${writtenMaxMarks}.`,
      });
      return;
    }
    setSavingStudentId(st.id);
    const { error } = await supabase.rpc("save_written_exam_marks", {
      p_student_id: st.id,
      p_marks: val,
      p_remarks: d.remarks.trim() || null,
      p_pass_status: d.passStatus || "pending",
    });
    setSavingStudentId(null);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Saved written mark & status (${d.passStatus || "pending"}) for ${st.full_name}.`,
      });
      await load();
    }
  };

  // Save Viva Marks (Judge 1 + Judge 2 -> Avg)
  const saveVivaMark = async (st: any) => {
    const d = vivaDrafts[st.id];
    if (!d) return;
    const j1 = d.j1.trim() === "" ? null : Number(d.j1);
    const j2 = d.j2.trim() === "" ? null : Number(d.j2);
    if (
      (j1 !== null && (Number.isNaN(j1) || j1 < 0 || j1 > vivaMaxMarks)) ||
      (j2 !== null && (Number.isNaN(j2) || j2 < 0 || j2 > vivaMaxMarks))
    ) {
      setFeedback({
        type: "err",
        text: `Each Judge's viva mark must be between 0 and ${vivaMaxMarks}.`,
      });
      return;
    }
    setSavingStudentId(st.id);
    const { data, error } = await supabase.rpc("save_viva_marks", {
      p_student_id: st.id,
      p_judge1_marks: j1,
      p_judge2_marks: j2,
      p_remarks: d.remarks.trim() || null,
      p_pass_status: d.passStatus || "pending",
    });
    setSavingStudentId(null);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Saved Viva marks (${d.passStatus || "pending"}) for ${st.full_name} (Final Avg: ${data ?? "—"} / ${vivaMaxMarks}).`,
      });
      await load();
    }
  };

  const quickSetPassStatus = async (ids: string[], nextStatus: "passed" | "failed" | "pending", label?: string) => {
    if (!ids.length) return;
    const { error } = await supabase.rpc("admin_set_final_pass_status", {
      p_student_ids: ids,
      p_pass_status: nextStatus,
    });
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
    setEditingHallId(null);
    setHCode(`H0${halls.length + 1}`);
    setHName("");
    setHCapacity("30");
    setHDate("2026-12-24");
    setHStart("09:00");
    setHEnd("11:00");
    setHInvigId("");
    setHInvigName("");
    setHallModalOpen(true);
  };

  const openEditHall = (h: ExamHall) => {
    setEditingHallId(h.id);
    setHCode(h.hall_code);
    setHName(h.hall_name);
    setHCapacity(h.capacity ? String(h.capacity) : "");
    setHDate(h.exam_date || "");
    setHStart((h.start_time || "09:00").slice(0, 5));
    setHEnd((h.end_time || "11:00").slice(0, 5));
    setHInvigId(h.invigilator_id || "");
    setHInvigName(h.invigilator_name || "");
    setHallModalOpen(true);
  };

  const saveHall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hCode.trim() || !hName.trim()) return;
    setSavingHall(true);
    const invig = hInvigId ? profileMap.get(hInvigId) : null;
    const payload = {
      hall_code: hCode.trim().toUpperCase(),
      hall_name: hName.trim(),
      capacity: hCapacity ? Number(hCapacity) : null,
      exam_date: hDate || null,
      start_time: hStart || null,
      end_time: hEnd || null,
      invigilator_id: hInvigId || null,
      invigilator_name: invig?.full_name || hInvigName.trim() || null,
    };
    const res = editingHallId
      ? await supabase.from("exam_halls").update(payload).eq("id", editingHallId)
      : await supabase.from("exam_halls").insert(payload);
    setSavingHall(false);
    if (res.error) {
      setFeedback({ type: "err", text: res.error.message });
    } else {
      setHallModalOpen(false);
      setFeedback({
        type: "ok",
        text: editingHallId ? `Updated hall ${payload.hall_code}.` : `Added hall ${payload.hall_code}.`,
      });
      await load();
    }
  };

  const deleteHall = async (h: ExamHall) => {
    const { error } = await supabase.from("exam_halls").delete().eq("id", h.id);
    if (error) setFeedback({ type: "err", text: error.message });
    else {
      if (selectedHallId === h.id) setSelectedHallId("");
      setFeedback({ type: "ok", text: `Deleted hall ${h.hall_name}.` });
      await load();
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
    };
    const res = editingDeskId
      ? await supabase.from("viva_desks").update(payload).eq("id", editingDeskId)
      : await supabase.from("viva_desks").insert(payload);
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
    const { error } = await supabase.from("viva_desks").delete().eq("id", d.id);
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
      if (removed.length) {
        const { error } = await supabase.rpc("assign_students_to_hall", {
          p_hall_id: null,
          p_student_ids: removed,
          p_seat_prefix: h.hall_code,
        });
        if (error) errMsg = error.message;
      }
      if (!errMsg && chosen.length) {
        const { error } = await supabase.rpc("assign_students_to_hall", {
          p_hall_id: h.id,
          p_student_ids: chosen,
          p_seat_prefix: h.hall_code,
        });
        if (error) errMsg = error.message;
      }
    } else {
      const d = assignModal.target as VivaDesk;
      if (removed.length) {
        const { error } = await supabase.rpc("assign_students_to_desk", {
          p_desk_id: null,
          p_student_ids: removed,
        });
        if (error) errMsg = error.message;
      }
      if (!errMsg && chosen.length) {
        const { error } = await supabase.rpc("assign_students_to_desk", {
          p_desk_id: d.id,
          p_student_ids: chosen,
        });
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

  // Combined Export Data
  const exportCols: ExportColumn[] = [
    { key: "registration_no", label: "Reg ID" },
    { key: "full_name", label: "Student Name" },
    { key: "division", label: "Division" },
    { key: "hall_label", label: "Exam Hall (Seat)" },
    { key: "written_exam_attendance", label: "Hall Attendance" },
    { key: "written_score", label: `Written (/${writtenMaxMarks})` },
    { key: "desk_label", label: "Viva Desk" },
    { key: "viva_j1", label: `Judge 1 (/${vivaMaxMarks})` },
    { key: "viva_j2", label: `Judge 2 (/${vivaMaxMarks})` },
    { key: "viva_avg", label: `Viva Avg (/${vivaMaxMarks})` },
    { key: "grand_total", label: `Total (/${writtenMaxMarks + vivaMaxMarks})` },
    { key: "final_pass_status", label: "Pass Status" },
  ];

  const exportRows = filteredStudents.map((s) => {
    const h = s.exam_hall_id ? hallMap.get(s.exam_hall_id) : null;
    const d = s.viva_desk_id ? deskMap.get(s.viva_desk_id) : null;
    const w = s.written_exam_marks !== null && s.written_exam_marks !== undefined ? Number(s.written_exam_marks) : null;
    const v = s.viva_marks !== null && s.viva_marks !== undefined ? Number(s.viva_marks) : null;
    const tot = w !== null || v !== null ? Number(((w || 0) + (v || 0)).toFixed(2)) : "";
    return {
      registration_no: s.registration_no || "—",
      full_name: s.full_name,
      division: s.division || "—",
      hall_label: h ? `${h.hall_code} (${s.hall_seat_no || "—"})` : "—",
      written_exam_attendance: s.written_exam_attendance || "unmarked",
      written_score: w !== null ? String(w) : "",
      desk_label: d ? `${d.desk_code} · ${d.desk_name}` : "—",
      viva_j1: s.viva_judge1_marks ?? "",
      viva_j2: s.viva_judge2_marks ?? "",
      viva_avg: v !== null ? String(v) : "",
      grand_total: String(tot),
      final_pass_status: String(s.final_pass_status || "pending").toUpperCase(),
    };
  });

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
            {writtenTitle} (Max {writtenMaxMarks}) &amp; {vivaTitle} (Max {vivaMaxMarks} · 2 Judges per Desk)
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
                    title: "Final Written & Viva Marklist",
                    subtitle: `${writtenTitle} (/${writtenMaxMarks}) + ${vivaTitle} (/${vivaMaxMarks})`,
                    filename: `induccion-final-results-${new Date().toISOString().slice(0, 10)}.pdf`,
                  })
                }
                className="btn-secondary"
              >
                <FileText size={15} /> Results PDF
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
          <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5">
                <Search size={14} className="text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, ID, seat..."
                  className="w-44 bg-transparent text-xs outline-none placeholder:text-slate-400"
                />
              </div>

              <select
                value={hallFilter}
                onChange={(e) => setHallFilter(e.target.value)}
                className="input w-auto text-xs font-semibold"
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
                className="input w-auto text-xs font-semibold"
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
                value={passFilter}
                onChange={(e) => setPassFilter(e.target.value)}
                className="input w-auto text-xs font-semibold"
              >
                <option value="all">All Pass Status</option>
                <option value="passed">Passed Only</option>
                <option value="failed">Failed</option>
                <option value="pending">Pending</option>
              </select>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer px-2">
                <input
                  type="checkbox"
                  checked={arrivedOnly}
                  onChange={(e) => setArrivedOnly(e.target.checked)}
                  className="h-4 w-4 rounded accent-forest"
                />
                Arrived Only
              </label>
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
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <CheckCircle2 size={14} /> Mark Filtered Passed ({filteredStudents.length})
                </button>
              )}
              <button
                type="button"
                disabled={!filteredStudents.length}
                onClick={() => setTicketStudents(filteredStudents)}
                className="btn-secondary text-xs"
              >
                <Ticket size={14} /> Hall Tickets ({filteredStudents.length})
              </button>
            </div>
          </div>

          <div className="card overflow-hidden">
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {pagedWrittenStudents.map((s) => {
                const draft = writtenDrafts[s.id] || {
                  marks: "",
                  remarks: "",
                  passStatus: s.final_pass_status || "pending",
                };
                const h = s.exam_hall_id ? hallMap.get(s.exam_hall_id) : null;
                const d = s.viva_desk_id ? deskMap.get(s.viva_desk_id) : null;
                const wVal = s.written_exam_marks !== null && s.written_exam_marks !== undefined ? Number(s.written_exam_marks) : 0;
                const vVal = s.viva_marks !== null && s.viva_marks !== undefined ? Number(s.viva_marks) : 0;
                return (
                  <div key={s.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-slate-900">{s.full_name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-700">
                            {s.registration_no || "—"}
                          </span>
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
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTicketStudents([s])}
                        className="rounded-lg p-1.5 text-forest hover:bg-mint-soft"
                        title="Hall Ticket"
                      >
                        <Ticket size={15} />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#f8faf9] p-2.5 text-center text-xs">
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block">Written</span>
                        <span className="font-mono font-bold text-slate-900">
                          {s.written_exam_marks ?? "—"} / {writtenMaxMarks}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block">Viva Avg</span>
                        <span className="font-mono font-bold text-slate-900">
                          {s.viva_marks ?? "—"} / {vivaMaxMarks}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-400 block">Total</span>
                        <span className="font-mono font-extrabold text-forest">
                          {(wVal + vVal).toFixed(1)}
                        </span>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="number"
                        step="0.5"
                        placeholder={`Marks /${writtenMaxMarks}`}
                        className="input py-1.5 text-xs font-mono w-28"
                        value={draft.marks}
                        onChange={(e) =>
                          setWrittenDrafts((prev) => ({
                            ...prev,
                            [s.id]: { ...draft, marks: e.target.value },
                          }))
                        }
                      />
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
                        onClick={() => saveWrittenMark(s)}
                        className="btn py-1.5 px-3 text-xs shrink-0"
                      >
                        <Save size={13} />
                      </button>
                    </div>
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
                    <th>Student</th>
                    <th>Hall &amp; Seat</th>
                    <th>Viva Desk</th>
                    <th>Written Mark (/{writtenMaxMarks})</th>
                    <th>Viva Avg (/{vivaMaxMarks})</th>
                    <th>Total (/{writtenMaxMarks + vivaMaxMarks})</th>
                    <th>Pass Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedWrittenStudents.map((s) => {
                    const draft = writtenDrafts[s.id] || {
                      marks: "",
                      remarks: "",
                      passStatus: s.final_pass_status || "pending",
                    };
                    const h = s.exam_hall_id ? hallMap.get(s.exam_hall_id) : null;
                    const d = s.viva_desk_id ? deskMap.get(s.viva_desk_id) : null;
                    const wVal = s.written_exam_marks !== null && s.written_exam_marks !== undefined ? Number(s.written_exam_marks) : null;
                    const vVal = s.viva_marks !== null && s.viva_marks !== undefined ? Number(s.viva_marks) : null;
                    const total = wVal !== null || vVal !== null ? ((wVal || 0) + (vVal || 0)).toFixed(1) : "—";

                    return (
                      <tr key={s.id}>
                        <td>
                          <div className="font-semibold text-slate-900">{s.full_name}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {s.registration_no || "—"} {s.division ? `· ${s.division}` : ""}
                          </div>
                        </td>
                        <td className="text-xs">
                          {h ? (
                            <div>
                              <span className="font-semibold text-forest">{h.hall_code}</span>{" "}
                              <span className="font-mono text-slate-500">({s.hall_seat_no || "—"})</span>
                              <div className="text-[10px] capitalize text-slate-400">
                                Att: {s.written_exam_attendance || "unmarked"}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="text-xs">
                          {d ? (
                            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
                              {d.desk_code} · {d.desk_name}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.5"
                              className="input w-20 py-1.5 text-xs font-mono"
                              placeholder="0"
                              value={draft.marks}
                              onChange={(e) =>
                                setWrittenDrafts((prev) => ({
                                  ...prev,
                                  [s.id]: { ...draft, marks: e.target.value },
                                }))
                              }
                            />
                            <input
                              className="input w-28 py-1.5 text-xs"
                              placeholder="Remarks"
                              value={draft.remarks}
                              onChange={(e) =>
                                setWrittenDrafts((prev) => ({
                                  ...prev,
                                  [s.id]: { ...draft, remarks: e.target.value },
                                }))
                              }
                            />
                          </div>
                        </td>
                        <td className="font-mono text-xs font-semibold text-slate-700">
                          {vVal !== null ? (
                            <div>
                              <span>{vVal}</span>
                              <div className="text-[10px] text-slate-400">
                                J1:{s.viva_judge1_marks ?? "—"} · J2:{s.viva_judge2_marks ?? "—"}
                              </div>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="font-mono font-extrabold text-forest">{total}</td>
                        <td>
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
                        </td>
                        <td>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={savingStudentId === s.id}
                              onClick={() => saveWrittenMark(s)}
                              className="btn py-1.5 px-3 text-xs"
                            >
                              <Save size={13} /> Save
                            </button>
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
                    );
                  })}
                  {!filteredStudents.length && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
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

      {/* TAB 2: EXAM HALLS, HALL TICKETS & INVIGILATOR ATTENDANCE */}
      {tab === "halls" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isExamAdmin ? "Exam Halls & Invigilators" : "Assigned Exam Halls"}
              </h2>
              <p className="text-xs text-slate-500">
                Assign students &amp; invigilators to halls, generate Hall Tickets, and mark Hall Attendance
              </p>
            </div>
            {isExamAdmin && (
              <div className="flex flex-wrap gap-2">
                {myHalls.length > 0 && canExport && (
                  <button
                    type="button"
                    onClick={() =>
                      exportHallDoorChartsPdf(myHalls, students, teamMap, writtenTitle)
                    }
                    className="btn-secondary text-xs"
                  >
                    <Printer size={14} /> Print All Door Charts
                  </button>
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
                      <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-bold text-forest">
                        {h.hall_code}
                      </span>
                      <h3 className="mt-1.5 font-bold text-base text-slate-900">
                        {h.hall_name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {h.exam_date || "Date TBD"}{" "}
                        {h.start_time ? `· ${h.start_time.slice(0, 5)}–${(h.end_time || "").slice(0, 5)}` : ""}
                      </p>
                    </div>
                    {isExamAdmin && (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => openEditHall(h)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteHall(h)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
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
                    <div>
                      <span className="text-slate-400">Seated Students:</span>{" "}
                      <strong className="text-forest">
                        {seated.length}
                        {h.capacity ? ` / ${h.capacity}` : ""}
                      </strong>{" "}
                      <span className="text-slate-400">· Present: {presentCount}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedHallId(h.id)}
                      className={`flex-1 text-xs py-2 rounded-xl font-semibold transition ${
                        isSelected
                          ? "bg-forest text-white"
                          : "border border-[#d6e2dc] bg-white text-forest hover:bg-mint-soft"
                      }`}
                    >
                      <ClipboardCheck size={13} className="inline mr-1" />
                      Attendance
                    </button>
                    {isExamAdmin && (
                      <button
                        type="button"
                        onClick={() => openAssignModal("hall", h)}
                        className="btn-secondary py-2 text-xs"
                      >
                        <Users size={13} /> Assign
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!seated.length}
                      onClick={() => setTicketStudents(seated)}
                      className="btn-secondary py-2 text-xs"
                    >
                      <Ticket size={13} /> Tickets
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportHallDoorChartsPdf([h], students, teamMap, writtenTitle)
                      }
                      className="btn-secondary py-2 text-xs"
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
                  ? "No exam halls created yet. Click Add Exam Hall to create rooms and assign invigilators."
                  : "No exam halls are assigned to your invigilator account yet."}
              </div>
            )}
          </div>

          {/* Hall Attendance Desk (Invigilator / Admin) */}
          {activeHall && (
            <div className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-6 py-4">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                    Invigilator Attendance Register
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    {activeHall.hall_code} — {activeHall.hall_name} ({hallStudents.length} seated)
                  </h3>
                </div>

                <form onSubmit={scanHallQr} className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5">
                    <QrCode size={14} className="text-forest" />
                    <input
                      ref={hallQrRef}
                      value={hallQr}
                      onChange={(e) => setHallQr(e.target.value)}
                      placeholder="Scan Hall Ticket QR (IND26-xxxxx)"
                      className="bg-transparent font-mono text-xs outline-none w-48"
                    />
                  </div>
                  <button type="submit" className="btn py-2 text-xs">
                    Mark Present
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      unlockScanAudio();
                      setHallCamFeedback(null);
                      setHallCameraOpen(true);
                    }}
                    className="btn-secondary py-2 text-xs"
                  >
                    <Camera size={14} /> Scan Phone QR
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      unlockScanAudio();
                      setHallAudioVoice((v) => !v);
                    }}
                    className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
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
                    No students assigned to this hall yet.
                  </div>
                )}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="table w-full">
                  <thead>
                    <tr>
                      <th>Seat No</th>
                      <th>Reg ID</th>
                      <th>Student Name</th>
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
                        <td colSpan={5} className="py-8 text-center text-sm text-slate-400">
                          No students assigned to this hall yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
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
              Max Viva Marks: {vivaMaxMarks} per Judge (Avg)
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
                <span>
                  Judge 1: <strong>{deskMap.get(selectedDeskId)!.judge_1_name || "Judge 1"}</strong>
                </span>
                <span>
                  Judge 2: <strong>{deskMap.get(selectedDeskId)!.judge_2_name || "Judge 2"}</strong>
                </span>
              </div>
            </div>
          )}

          <div className="card overflow-hidden">
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {pagedVivaStudents.map((s) => {
                const desk = s.viva_desk_id ? deskMap.get(s.viva_desk_id) : null;
                const d = vivaDrafts[s.id] || {
                  j1: "",
                  j2: "",
                  remarks: "",
                  passStatus: s.final_pass_status || "pending",
                };
                const avgLive =
                  d.j1.trim() !== "" && d.j2.trim() !== ""
                    ? ((Number(d.j1) + Number(d.j2)) / 2).toFixed(2)
                    : d.j1.trim() || d.j2.trim() || "—";
                return (
                  <div key={s.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-slate-900">{s.full_name}</div>
                        <div className="text-xs font-mono text-slate-500">
                          {s.registration_no || "—"} {desk ? `· ${desk.desk_code}` : ""}
                        </div>
                      </div>
                      <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-bold text-forest">
                        Avg: {avgLive}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[11px] font-semibold text-slate-600">
                        {desk?.judge_1_name || "Judge 1"} (/{vivaMaxMarks})
                        <input
                          type="number"
                          step="0.5"
                          className="input mt-1 py-1.5 text-xs font-mono"
                          value={d.j1}
                          onChange={(e) =>
                            setVivaDrafts((prev) => ({
                              ...prev,
                              [s.id]: { ...d, j1: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="text-[11px] font-semibold text-slate-600">
                        {desk?.judge_2_name || "Judge 2"} (/{vivaMaxMarks})
                        <input
                          type="number"
                          step="0.5"
                          className="input mt-1 py-1.5 text-xs font-mono"
                          value={d.j2}
                          onChange={(e) =>
                            setVivaDrafts((prev) => ({
                              ...prev,
                              [s.id]: { ...d, j2: e.target.value },
                            }))
                          }
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <input
                        className="input py-1.5 text-xs w-full min-w-0 sm:flex-1"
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
                        className="input w-24 py-1.5 text-xs font-semibold"
                      >
                        <option value="pending">Pending</option>
                        <option value="passed">Passed</option>
                        <option value="failed">Failed</option>
                      </select>
                      <button
                        type="button"
                        disabled={savingStudentId === s.id}
                        onClick={() => saveVivaMark(s)}
                        className="btn py-1.5 px-3 text-xs shrink-0"
                      >
                        <Save size={13} /> Save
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

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Desk &amp; Judges</th>
                    <th>Judge 1 (/{vivaMaxMarks})</th>
                    <th>Judge 2 (/{vivaMaxMarks})</th>
                    <th>Viva Avg</th>
                    <th>Pass Status</th>
                    <th>Remarks</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedVivaStudents.map((s) => {
                    const desk = s.viva_desk_id ? deskMap.get(s.viva_desk_id) : null;
                    const d = vivaDrafts[s.id] || {
                      j1: "",
                      j2: "",
                      remarks: "",
                      passStatus: s.final_pass_status || "pending",
                    };
                    const avgLive =
                      d.j1.trim() !== "" && d.j2.trim() !== ""
                        ? ((Number(d.j1) + Number(d.j2)) / 2).toFixed(2)
                        : d.j1.trim() || d.j2.trim() || "—";
                    return (
                      <tr key={s.id}>
                        <td>
                          <div className="font-semibold text-slate-900">{s.full_name}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {s.registration_no || "—"} {s.division ? `· ${s.division}` : ""}
                          </div>
                        </td>
                        <td className="text-xs">
                          {desk ? (
                            <div>
                              <span className="font-semibold text-forest">{desk.desk_code}</span>
                              <div className="text-[11px] text-slate-500">
                                J1: {desk.judge_1_name || "Judge 1"} · J2: {desk.judge_2_name || "Judge 2"}
                              </div>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>
                          <input
                            type="number"
                            step="0.5"
                            className="input w-24 py-1.5 text-xs font-mono"
                            placeholder="0"
                            value={d.j1}
                            onChange={(e) =>
                              setVivaDrafts((prev) => ({
                                ...prev,
                                [s.id]: { ...d, j1: e.target.value },
                              }))
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            step="0.5"
                            className="input w-24 py-1.5 text-xs font-mono"
                            placeholder="0"
                            value={d.j2}
                            onChange={(e) =>
                              setVivaDrafts((prev) => ({
                                ...prev,
                                [s.id]: { ...d, j2: e.target.value },
                              }))
                            }
                          />
                        </td>
                        <td className="font-mono font-extrabold text-forest">{avgLive}</td>
                        <td>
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
                        </td>
                        <td>
                          <input
                            className="input w-36 py-1.5 text-xs"
                            placeholder="Notes"
                            value={d.remarks}
                            onChange={(e) =>
                              setVivaDrafts((prev) => ({
                                ...prev,
                                [s.id]: { ...d, remarks: e.target.value },
                              }))
                            }
                          />
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            disabled={savingStudentId === s.id}
                            onClick={() => saveVivaMark(s)}
                            className="btn py-1.5 px-3 text-xs"
                          >
                            <Save size={13} /> Save
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {!vivaStudents.length && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                        No students assigned to your Viva Desk yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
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
                Viva Max Marks (per Judge / Avg Total)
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

      {/* Add / Edit Exam Hall Modal */}
      {hallModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form onSubmit={saveHall} className="card my-auto flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <h2 className="text-lg font-bold text-slate-900">
                {editingHallId ? "Edit Exam Hall" : "Add Exam Hall"}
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
                  Hall Code <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1 font-mono"
                    value={hCode}
                    onChange={(e) => setHCode(e.target.value)}
                    placeholder="H01"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Capacity (optional)
                  <input
                    type="number"
                    className="input mt-1 font-mono"
                    value={hCapacity}
                    onChange={(e) => setHCapacity(e.target.value)}
                    placeholder="30"
                  />
                </label>
              </div>
              <label className="block text-xs font-semibold text-slate-700">
                Hall Name / Room <span className="text-red-500">*</span>
                <input
                  required
                  className="input mt-1"
                  value={hName}
                  onChange={(e) => setHName(e.target.value)}
                  placeholder="e.g. Main Auditorium"
                />
              </label>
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
                          {s.registration_no || "—"} {s.division ? `· ${s.division}` : ""}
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
