"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import ModulePage, {
  type ModuleColumn,
  type ModuleField,
  type ModuleFilter,
  type ModuleSortOption,
} from "@/components/ModulePage";
import { IdCardsModal, exportStudentFormsPdf } from "@/components/StudentIdCard";
import { CertificatesModal, exportCourseCertificatesPdf } from "@/components/CourseCertificate";
import { ExamMarksModal } from "@/components/ExamMarksModal";
import { StudentTimelinePanel } from "@/components/StudentTimelinePanel";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import { studentBelongsToUserScope } from "@/lib/permissions";
import { recordMatchesCamp, studentMatchesWing } from "@/lib/campWing";
import { campOpsWrite } from "@/lib/campWrite";
import { formatDateDmy, formatIstDateTime12h } from "@/lib/dateTime";
import {
  calcCombinedExamStats,
  compareStudentsByExamSort,
  computeStudentRanks,
} from "@/lib/examBreakdowns";
import {
  Upload,
  Download,
  FileText,
  X,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Clock,
  Lock,
  IdCard,
  UserCheck,
  Archive,
  ArchiveRestore,
  GraduationCap,
  Bell,
  Award,
  Send,
  Trash2,
  Building2,
} from "lucide-react";

function calcAge(dob: string | null | undefined): string {
  if (!dob) return "";
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return "";
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age >= 0 ? String(age) : "";
}

function parseCsvText(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((v) => v !== ""));
}

const HEADER_ALIASES: Record<string, string> = {
  full_name: "full_name",
  student_full_name: "full_name",
  student_name: "full_name",
  name: "full_name",
  dob: "dob",
  date_of_birth: "dob",
  gender: "gender",
  class_grade: "class_grade",
  to_class_grade: "class_grade",
  to_class: "class_grade",
  grade: "class_grade",
  class: "class_grade",
  institution: "institution",
  current_institution: "institution",
  school: "institution",
  parent_name: "parent_name",
  guardian_name: "parent_name",
  parent_phone: "parent_phone",
  parent_mobile: "parent_phone",
  guardian_phone: "parent_phone",
  mobile: "parent_phone",
  emergency_phone: "emergency_phone",
  emergency_contact: "emergency_phone",
};

function normalizeGender(val: string): string {
  const v = val.trim().toUpperCase();
  if (v === "M" || v === "MALE") return "MALE";
  if (v === "F" || v === "FEMALE") return "FEMALE";
  return v;
}

const ALLOWED_CLASS_GRADES = [
  "5TH",
  "6TH",
  "7TH",
  "8TH",
  "9TH",
  "OTHER CLASS",
] as const;

function normalizeGrade(val: string): string {
  const v = val.trim().toUpperCase();
  if (v === "5" || v === "5TH") return "5TH";
  if (v === "6" || v === "6TH") return "6TH";
  if (v === "7" || v === "7TH") return "7TH";
  if (v === "8" || v === "8TH") return "8TH";
  if (v === "9" || v === "9TH") return "9TH";
  if (v === "OTHER" || v === "OTHERS" || v === "OTHER CLASS") return "OTHER CLASS";
  return v;
}

function toLocalDatePart(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toLocalTimePart(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function downloadTemplateCsv() {
  const headers = [
    "full_name",
    "dob",
    "gender",
    "class_grade",
    "institution",
    "parent_name",
    "parent_phone",
    "emergency_phone",
  ];
  const sample = [
    "Muhammad Ali",
    "2013-05-14",
    "MALE",
    "7TH",
    "Thaiba Garden School",
    "Abdul Rahman",
    "9876543210",
    "9876543211",
  ];
  const csv = [headers.join(","), sample.join(",")].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "induccion-students-template.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function Students() {
  const {
    profile,
    session,
    loading: authLoading,
    campWindow,
    isStudentWindowOpen,
    refresh,
    activeWing,
    activeCampId,
    boysCampId,
    girlsCampId,
    campAccess,
  } = useAuth();
  const isSuperAdmin = profile?.role === "super_admin";
  const isCentralAdmin =
    [
      "super_admin",
      "girls_sub_admin",
      "camp_director",
      "camp_coordinator",
    ].includes(profile?.role) ||
    Boolean(campAccess.isSubAdmin) ||
    Boolean(campAccess.isCampusPrincipal);
  const isDivHead = profile?.role === "divisional_head";
  const isSubUser = profile?.role === "sub_user";

  const [teams, setTeams] = useState<{ id: string; name: string; code: string }[]>([]);
  const [dorms, setDorms] = useState<{ id: string; room_name: string }[]>([]);
  const [campuses, setCampuses] = useState<{ id: string; campus_code: string; campus_name: string }[]>([]);
  const [registrarNames, setRegistrarNames] = useState<Map<string, string>>(new Map());
  const [divSubUserIds, setDivSubUserIds] = useState<Set<string>>(new Set());
  const [divisionsTable, setDivisionsTable] = useState<string[]>([]);
  const [divisionZonesList, setDivisionZonesList] = useState<
    { division: string; zone_name: string }[]
  >([]);
  const [profileZones, setProfileZones] = useState<{ division: string; zone: string }[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);

  // Bulk CSV Import Modal State
  const [importOpen, setImportOpen] = useState(false);
  const [parsedRows, setParsedRows] = useState<Record<string, any>[]>([]);
  const [skippedCount, setSkippedCount] = useState(0);
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Admin Registration Time Window Modal State
  const [winOpen, setWinOpen] = useState(false);
  const [idCardStudents, setIdCardStudents] = useState<any[] | null>(null);
  const [idCardTitle, setIdCardTitle] = useState("Student ID Cards & QR Passes");
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);

  // Result Publishing Modal
  const [publishOpen, setPublishOpen] = useState(false);
  const [certModalData, setCertModalData] = useState<{
    filtered: any[];
    selected: any[];
  } | null>(null);
  const certTeamMap = useMemo(
    () => new Map(teams.map((t) => [t.id, `${t.code} — ${t.name}`])),
    [teams]
  );
  const campusMap = useMemo(
    () => new Map(campuses.map((c) => [c.id, `${c.campus_code} — ${c.campus_name}`])),
    [campuses]
  );
  const [publishTargetIds, setPublishTargetIds] = useState<string[]>([]);
  const [publishTargetLabel, setPublishTargetLabel] = useState("");
  const [pubAction, setPubAction] = useState<"publish" | "unpublish">("publish");
  const [pubEligibility, setPubEligibility] = useState("eligible");
  const [pubRemarks, setPubRemarks] = useState("");
  const [savingPublish, setSavingPublish] = useState(false);

  // Student / Parent Notices Modal
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [noticeTargetIds, setNoticeTargetIds] = useState<string[]>([]);
  const [noticeScope, setNoticeScope] = useState<"all" | "selected">("all");
  const [noticeTitle, setNoticeTitle] = useState("");
  const [noticeBody, setNoticeBody] = useState("");
  const [noticePriority, setNoticePriority] = useState<"normal" | "important" | "urgent">("normal");
  const [savingNotice, setSavingNotice] = useState(false);
  const [noticesHistory, setNoticesHistory] = useState<any[]>([]);
  const [opMsg, setOpMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [winEnabled, setWinEnabled] = useState(false);
  const [winStartDate, setWinStartDate] = useState("");
  const [winStartTime, setWinStartTime] = useState("09:00");
  const [winEndDate, setWinEndDate] = useState("");
  const [winEndTime, setWinEndTime] = useState("18:00");
  const [winScope, setWinScope] = useState("all_non_admin");
  const [winNote, setWinNote] = useState("");
  const [savingWin, setSavingWin] = useState(false);
  const [winMsg, setWinMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Girls Data Collection Handover (Export for Girls Campus Principal + Remove after send)
  const [girlsModalOpen, setGirlsModalOpen] = useState(false);
  const [girlsList, setGirlsList] = useState<any[]>([]);
  const [loadingGirls, setLoadingGirls] = useState(false);
  const [girlsExportConfirmed, setGirlsExportConfirmed] = useState(false);
  const [removingGirls, setRemovingGirls] = useState(false);

  useEffect(() => {
    if (authLoading || !profile?.id) return;
    Promise.all([
      supabase.from("teams").select("id,name,code,camp_id").order("code"),
      supabase.from("dormitories").select("id,room_name,camp_id").order("display_order"),
      supabase.from("tgcis_campuses").select("id,campus_code,campus_name,camp_id").order("display_order"),
      supabase.from("divisions").select("name").order("name"),
      supabase.from("division_zones").select("division,zone_name").order("zone_name"),
      supabase.from("profiles").select("id,full_name,role,division,zone,parent_user_id"),
    ]).then(([tmRes, dmRes, cmpRes, divRes, dzRes, profRes]) => {
      const wingFilter = !isDivHead && !isSubUser;
      setTeams(
        wingFilter
          ? (tmRes.data || []).filter((t: any) => recordMatchesCamp(t, activeCampId, boysCampId))
          : tmRes.data || []
      );
      setDorms(
        wingFilter
          ? (dmRes.data || []).filter((d: any) => recordMatchesCamp(d, activeCampId, boysCampId))
          : dmRes.data || []
      );
      setCampuses(
        wingFilter
          ? (cmpRes.data || []).filter((c: any) => recordMatchesCamp(c, activeCampId, boysCampId))
          : cmpRes.data || []
      );
      setDivisionsTable(
        (divRes.data || []).map((d: any) => String(d.name || "").trim()).filter(Boolean)
      );
      setDivisionZonesList(
        ((dzRes.data || []) as any[]).map((r) => ({
          division: String(r.division || "").trim(),
          zone_name: String(r.zone_name || "").trim(),
        }))
      );
      const rows = profRes.data || [];
      setRegistrarNames(new Map(rows.map((p: any) => [p.id, p.full_name])));
      setProfileZones(
        rows
          .filter((p: any) => p.division || p.zone)
          .map((p: any) => ({
            division: String(p.division || "").trim(),
            zone: String(p.zone || "").trim(),
          }))
      );
      if (profile?.role === "divisional_head") {
        const pDiv = (profile.division || "").trim().toLowerCase();
        setDivSubUserIds(
          new Set(
            rows
              .filter(
                (p: any) =>
                  p.role === "sub_user" &&
                  (p.parent_user_id === profile.id ||
                    (pDiv && (p.division || "").trim().toLowerCase() === pDiv))
              )
              .map((p: any) => p.id)
          )
        );
      } else {
        setDivSubUserIds(new Set());
      }
    });
  }, [authLoading, profile?.id, profile?.role, profile?.division, activeWing, activeCampId]);

  const loadNoticesHistory = async () => {
    const { data } = await supabase
      .from("student_notices")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(40);
    setNoticesHistory(
      ((data as any[]) || []).filter((n) =>
        recordMatchesCamp(n, activeCampId, boysCampId)
      )
    );
  };

  useEffect(() => {
    if (noticeOpen) loadNoticesHistory();
  }, [noticeOpen, activeCampId]);

  const openPublishModal = (rowsToPublish: any[], label: string) => {
    setPublishTargetIds(rowsToPublish.map((r) => r.id).filter(Boolean));
    setPublishTargetLabel(label);
    setPubAction("publish");
    setPubEligibility("eligible");
    setPubRemarks("");
    setOpMsg(null);
    setPublishOpen(true);
  };

  const submitPublishResults = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publishTargetIds.length) return;
    setSavingPublish(true);
    let { data: cnt, error } = await supabase.rpc("admin_publish_student_results", {
      p_student_ids: publishTargetIds,
      p_publish: pubAction === "publish",
      p_eligibility_status: pubAction === "publish" ? pubEligibility : null,
      p_remarks: pubRemarks.trim() || null,
    });
    if (error) {
      const fb = await campOpsWrite({
        table: "students",
        action: "update",
        ids: publishTargetIds,
        payload: {
          result_published: pubAction === "publish",
          result_published_at: pubAction === "publish" ? new Date().toISOString() : null,
          ...(pubAction === "publish"
            ? {
                eligibility_status: pubEligibility,
                eligibility_remarks: pubRemarks.trim() || null,
              }
            : {}),
        },
        wing: activeWing,
        token: session?.access_token,
      });
      if (!fb.error) {
        cnt = publishTargetIds.length;
        error = null;
      } else {
        error = fb.error as any;
      }
    }
    setSavingPublish(false);
    if (error) {
      setOpMsg({ type: "err", text: error.message });
    } else {
      setPublishOpen(false);
      setOpMsg({
        type: "ok",
        text:
          pubAction === "publish"
            ? `Published results & eligibility (${pubEligibility.replaceAll("_", " ")}) for ${cnt ?? publishTargetIds.length} students on the Parent Portal.`
            : `Unpublished results for ${cnt ?? publishTargetIds.length} students.`,
      });
      setRefreshKey((k) => k + 1);
    }
  };

  const openNoticeModal = (selectedRowsList: any[]) => {
    const ids = selectedRowsList.map((r) => r.id).filter(Boolean);
    setNoticeTargetIds(ids);
    setNoticeScope(ids.length > 0 ? "selected" : "all");
    setNoticeTitle("");
    setNoticeBody("");
    setNoticePriority("normal");
    setOpMsg(null);
    setNoticeOpen(true);
  };

  const submitStudentNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTitle.trim() || !noticeBody.trim()) return;
    if (noticeScope === "selected" && !noticeTargetIds.length) {
      setOpMsg({ type: "err", text: "Select at least one student or switch target to All Students." });
      return;
    }
    setSavingNotice(true);
    const noticePayload = {
      ...(activeCampId ? { camp_id: activeCampId } : {}),
      title: noticeTitle.trim(),
      body: noticeBody.trim(),
      priority: noticePriority,
      target_scope: noticeScope,
      target_student_ids: noticeScope === "selected" ? noticeTargetIds : [],
      created_by: profile?.id || null,
      created_by_name: profile?.full_name || "Camp Admin",
    };
    let { error } = await supabase.from("student_notices").insert(noticePayload);
    if (error) {
      const fb = await campOpsWrite({
        table: "student_notices",
        action: "insert",
        payload: noticePayload,
        wing: activeWing,
        token: session?.access_token,
      });
      error = fb.error as any;
    }
    setSavingNotice(false);
    if (error) {
      setOpMsg({ type: "err", text: error.message });
    } else {
      setNoticeTitle("");
      setNoticeBody("");
      setOpMsg({
        type: "ok",
        text:
          noticeScope === "all"
            ? "Notice sent to ALL students in the Parent & Student Portal."
            : `Notice sent to ${noticeTargetIds.length} selected student(s).`,
      });
      await loadNoticesHistory();
    }
  };

  const deleteStudentNotice = async (nid: string) => {
    const { error } = await supabase.from("student_notices").delete().eq("id", nid);
    if (error) {
      await campOpsWrite({
        table: "student_notices",
        action: "delete",
        id: nid,
        wing: activeWing,
        token: session?.access_token,
      });
    }
    await loadNoticesHistory();
  };

  const openWindowModal = () => {
    setWinEnabled(Boolean(campWindow?.registration_window_enabled));
    setWinStartDate(toLocalDatePart(campWindow?.registration_start_at));
    setWinStartTime(toLocalTimePart(campWindow?.registration_start_at) || "09:00");
    setWinEndDate(toLocalDatePart(campWindow?.registration_end_at));
    setWinEndTime(toLocalTimePart(campWindow?.registration_end_at) || "18:00");
    setWinScope(campWindow?.registration_window_scope || "all_non_admin");
    setWinNote(campWindow?.registration_window_note || "");
    setWinMsg(null);
    setWinOpen(true);
  };

  const saveWindowSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWin(true);
    setWinMsg(null);

    const startIso = winStartDate
      ? new Date(`${winStartDate}T${winStartTime || "00:00"}`).toISOString()
      : null;
    const endIso = winEndDate
      ? new Date(`${winEndDate}T${winEndTime || "23:59"}`).toISOString()
      : null;

    if (startIso && endIso && new Date(endIso) < new Date(startIso)) {
      setWinMsg({ type: "err", text: "End date/time must be after start date/time." });
      setSavingWin(false);
      return;
    }

    const targetCampId = activeCampId || boysCampId;
    const winPayload = {
      registration_window_enabled: winEnabled,
      registration_start_at: startIso,
      registration_end_at: endIso,
      registration_window_scope: winScope,
      registration_window_note: winNote.trim() || null,
    };
    let { error } = targetCampId
      ? await supabase.from("camps").update(winPayload).eq("id", targetCampId)
      : await supabase
          .from("camps")
          .update(winPayload)
          .eq("code", activeWing === "girls" ? "INDUCCION-2026-GIRLS" : "INDUCCION-2026");

    if (error && targetCampId) {
      const fb = await campOpsWrite({
        table: "camps",
        action: "update",
        id: targetCampId,
        payload: winPayload,
        wing: activeWing,
        token: session?.access_token,
      });
      error = fb.error as any;
    }

    if (error) {
      setWinMsg({ type: "err", text: error.message });
    } else {
      await refresh();
      setWinMsg({ type: "ok", text: "Student registration time period saved." });
      setWinOpen(false);
    }
    setSavingWin(false);
  };

  const teamMap = useMemo(
    () => new Map(teams.map((t) => [t.id, `${t.code} · ${t.name}`])),
    [teams]
  );

  const dormMap = useMemo(
    () => new Map(dorms.map((d) => [d.id, d.room_name])),
    [dorms]
  );

  const exportStudentForms = async (rowsToExport: any[]) => {
    await exportStudentFormsPdf(rowsToExport, {
      teamMap,
      dormMap,
      registrarMap: registrarNames,
    });
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setFileName(file.name);
    setImportMsg(null);

    const text = await file.text();
    const matrix = parseCsvText(text);
    if (matrix.length < 2) {
      setParsedRows([]);
      setSkippedCount(0);
      setImportMsg({
        type: "err",
        text: "CSV must include a header row and at least one student row.",
      });
      return;
    }

    const rawHeaders = matrix[0].map((h) =>
      h.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
    );
    const mappedHeaders = rawHeaders.map((h) => HEADER_ALIASES[h] || h);

    const requiredKeys = [
      "full_name",
      "dob",
      "gender",
      "class_grade",
      "institution",
      "parent_name",
      "parent_phone",
      "emergency_phone",
    ];
    const missingCols = requiredKeys.filter((k) => !mappedHeaders.includes(k));
    if (missingCols.length > 0) {
      setParsedRows([]);
      setImportMsg({
        type: "err",
        text: `Missing required CSV columns: ${missingCols.join(", ")}. Download the template CSV for the exact format.`,
      });
      return;
    }

    const ready: Record<string, any>[] = [];
    let skipped = 0;

    for (let i = 1; i < matrix.length; i++) {
      const cells = matrix[i];
      const obj: Record<string, any> = {};
      mappedHeaders.forEach((key, idx) => {
        if (!requiredKeys.includes(key)) return;
        const val = (cells[idx] ?? "").trim();
        if (val !== "") obj[key] = val;
      });

      if (obj.full_name) obj.full_name = String(obj.full_name).trim().toUpperCase();
      if (obj.institution) obj.institution = String(obj.institution).trim().toUpperCase();
      if (obj.parent_name) obj.parent_name = String(obj.parent_name).trim().toUpperCase();
      if (obj.gender) obj.gender = normalizeGender(obj.gender);
      if (obj.class_grade) obj.class_grade = normalizeGrade(obj.class_grade);

      const hasAllRequired = requiredKeys.every((k) => Boolean(obj[k]));
      const validGender = obj.gender === "MALE" || obj.gender === "FEMALE";
      const validGrade = (ALLOWED_CLASS_GRADES as readonly string[]).includes(
        obj.class_grade
      );

      if (!hasAllRequired || !validGender || !validGrade) {
        skipped++;
        continue;
      }

      if (profile?.division) obj.division = profile.division;
      if (profile?.zone) obj.zone = profile.zone;
      if (profile?.id) obj.registered_by = profile.id;
      if (!isDivHead && !isSubUser) {
        obj.gender = activeWing === "girls" ? "FEMALE" : "MALE";
        if (activeCampId) obj.camp_id = activeCampId;
      } else {
        obj.camp_id =
          obj.gender === "FEMALE"
            ? girlsCampId || activeCampId
            : boysCampId || activeCampId;
      }

      ready.push(obj);
    }

    setParsedRows(ready);
    setSkippedCount(skipped);
  };

  const runBulkImport = async () => {
    if (!parsedRows.length) return;
    setImporting(true);
    setImportMsg(null);

    const chunkSize = 100;
    let inserted = 0;

    for (let i = 0; i < parsedRows.length; i += chunkSize) {
      const chunk = parsedRows.slice(i, i + chunkSize);
      let { error } = await supabase.from("students").insert(chunk);
      if (error) {
        const fb = await campOpsWrite({
          table: "students",
          action: "insert",
          payload: chunk,
          wing: activeWing,
          token: session?.access_token,
        });
        error = fb.error as any;
      }
      if (error) {
        setImportMsg({
          type: "err",
          text: `Import failed after ${inserted} rows: ${error.message}`,
        });
        setImporting(false);
        return;
      }
      inserted += chunk.length;
    }

    setImportMsg({
      type: "ok",
      text: `Successfully imported ${inserted} student ${
        inserted === 1 ? "record" : "records"
      }.`,
    });
    setParsedRows([]);
    setFileName("");
    setRefreshKey((k) => k + 1);
    setImporting(false);
  };

  if (!isStudentWindowOpen) {
    const enrichStudentRowsWithRank = (
    filteredRows: any[],
    allScopedRows: any[],
    fVals: Record<string, string>
  ) => {
    const classSel = fVals?.class_grade;
    const rankPool = allScopedRows.filter((s) => {
      if (s.archived) return false;
      if (!isCentralAdmin && !s.result_published) return false;
      if (classSel && classSel !== "all") {
        const c = String(s.class_grade || "").trim();
        if (classSel === "__missing__") return !c;
        return c.toLowerCase() === classSel.trim().toLowerCase();
      }
      return true;
    });
    const rankMap = computeStudentRanks(rankPool);
    return filteredRows.map((r) => {
      const canShowScores = isCentralAdmin || Boolean(r.result_published);
      const stats = canShowScores
        ? calcCombinedExamStats(r.written_exam_marks, r.viva_marks)
        : null;
      return {
        ...r,
        _exam_rank: canShowScores ? rankMap.get(String(r.id)) ?? null : null,
        _exam_total: stats?.totalObtained ?? null,
        _exam_pct: stats?.percentageText ?? "—",
        _rankMap: rankMap,
      };
    });
  };

  const studentSortOptions: ModuleSortOption[] = [
    {
      key: "default",
      label: "Newest Added",
      defaultDir: "desc",
      compare: (a, b, dir) => {
        const da = new Date(a.created_at || 0).getTime();
        const db = new Date(b.created_at || 0).getTime();
        return dir === "asc" ? da - db : db - da;
      },
    },
    {
      key: "rank",
      label: "Rank",
      defaultDir: "asc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "rank",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
    {
      key: "total",
      label: "Total Marks",
      defaultDir: "desc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "total",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
    {
      key: "class",
      label: "Class",
      defaultDir: "asc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "class",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
    {
      key: "name",
      label: "Student Name",
      defaultDir: "asc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "name",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
    {
      key: "reg",
      label: "Reg ID",
      defaultDir: "asc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "reg",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
  ];

  return (
      <div className="mx-auto max-w-2xl py-8">
        <div className="card p-8 sm:p-10 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 border border-amber-200">
            <Lock size={24} />
          </div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Registration Window Closed
          </div>
          <h1 className="font-serif text-3xl text-slate-900">
            Student access is currently closed
          </h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {campWindow?.registration_window_note ||
              "Adding, editing, deleting, and viewing student records is restricted to the active time period configured by the system administrator."}
          </p>

          {(campWindow?.registration_start_at || campWindow?.registration_end_at) && (
            <div className="mx-auto mt-4 inline-flex flex-col gap-1 rounded-2xl border border-[#e3eae6] bg-[#f8faf9] px-5 py-3 text-xs text-slate-700">
              {campWindow.registration_start_at && (
                <div>
                  <span className="font-bold">Opens:</span>{" "}
                  {formatIstDateTime12h(campWindow.registration_start_at)}
                </div>
              )}
              {campWindow.registration_end_at && (
                <div>
                  <span className="font-bold">Closes:</span>{" "}
                  {formatIstDateTime12h(campWindow.registration_end_at)}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const up = (v: any) => (v !== null && v !== undefined && v !== "" ? String(v).toUpperCase() : "");

  const columns: ModuleColumn[] = [
    ...(isCentralAdmin || isDivHead || isSubUser
      ? [
          {
            key: "_exam_rank",
            label: "Rank",
            defaultVisible: true,
            format: (v: any) => (v ? `#${v}` : "—"),
          },
        ]
      : []),
    { key: "registration_no", label: "Registration ID", format: up },
    { key: "full_name", label: "Student Full Name", format: up },
    {
      key: "dob",
      label: "Date of Birth",
      defaultVisible: false,
      format: (v: any) => (v ? formatDateDmy(v).toUpperCase() : ""),
    },
    {
      key: "age_calc",
      label: "Age",
      defaultVisible: false,
      format: (_v, row) => calcAge(row?.dob).toUpperCase(),
    },
    { key: "gender", label: "Gender", format: up },
    { key: "class_grade", label: "Class / Grade", format: up },
    { key: "institution", label: "Current Institution", defaultVisible: false, format: up },
    { key: "parent_name", label: "Parent Name", defaultVisible: false, format: up },
    { key: "parent_phone", label: "Parent Mobile", format: up },
    { key: "emergency_phone", label: "Emergency Contact", defaultVisible: false, format: up },
    ...(isCentralAdmin
      ? [
          { key: "arrived", label: "Camp Arrival" },
          { key: "dorm_seat_no", label: "Dorm Seat", defaultVisible: true, format: up },
          {
            key: "dormitory_id",
            label: "Dormitory Room",
            defaultVisible: false,
            format: (v: any) =>
              up(dorms.find((d) => d.id === v)?.room_name || (v ? String(v) : "")),
          },
          { key: "exam_status", label: "Entrance Exam", defaultVisible: true },
          {
            key: "is_sick",
            label: "Health Status",
            defaultVisible: false,
            format: (v: any, r: any) =>
              v ? `SICK (${up(r.sick_reason || "REST")})` : "FIT / ACTIVE",
          },
          { key: "sick_reason", label: "Sick Reason", defaultVisible: false, format: up },
          { key: "archived", label: "Archive State", defaultVisible: false },
          { key: "division", label: "Division", defaultVisible: false, format: up },
          { key: "zone", label: "Zone", defaultVisible: false, format: up },
          {
            key: "team_id",
            label: "Assigned Team",
            defaultVisible: false,
            format: (v: any) => (v ? up(teamMap.get(v) || v) : ""),
          },
          {
            key: "registered_by",
            label: "Registered By",
            defaultVisible: false,
            format: (v: any) => (v ? up(registrarNames.get(v) || v) : ""),
          },
          {
            key: "created_at",
            label: "Registered At",
            defaultVisible: false,
            format: (v: any) => (v ? formatIstDateTime12h(v).toUpperCase() : ""),
          },
          {
            key: "updated_at",
            label: "Last Edited At",
            defaultVisible: false,
            format: (v: any) => (v ? formatIstDateTime12h(v).toUpperCase() : ""),
          },
          {
            key: "updated_by",
            label: "Last Edited By",
            defaultVisible: false,
            format: (v: any) => (v ? up(registrarNames.get(v) || v) : ""),
          },
          {
            key: "arrived_at",
            label: "Check-In Time",
            defaultVisible: false,
            format: (v: any) => (v ? formatIstDateTime12h(v).toUpperCase() : ""),
          },
          {
            key: "result_published",
            label: "Result Status",
            defaultVisible: false,
            format: (v: any) => (v ? "PUBLISHED" : "UNPUBLISHED"),
          },
          {
            key: "eligibility_status",
            label: "Eligibility",
            defaultVisible: false,
            format: (v: any) => (v ? String(v).replaceAll("_", " ").toUpperCase() : "PENDING"),
          },
          {
            key: "final_pass_status",
            label: "Final Pass",
            defaultVisible: false,
            format: (v: any) => (v ? String(v).toUpperCase() : "PENDING"),
          },
          {
            key: "written_exam_marks",
            label: "Written Mark",
            defaultVisible: false,
            format: (v: any) => (v !== null && v !== undefined ? String(v) : "—"),
          },
          {
            key: "viva_marks",
            label: "Viva Mark",
            defaultVisible: false,
            format: (v: any) => (v !== null && v !== undefined ? String(v) : "—"),
          },
          {
            key: "_exam_total",
            label: "Total Score",
            defaultVisible: false,
            format: (v: any) => (v !== null && v !== undefined ? String(v) : "—"),
          },
          {
            key: "_exam_pct",
            label: "Total %",
            defaultVisible: false,
            format: (v: any) => v || "—",
          },
          {
            key: "assigned_campus_id",
            label: "TGCIS Campus",
            defaultVisible: false,
            format: (v: any) => (v ? up(campusMap.get(v) || "ASSIGNED") : "—"),
          },
        ]
      : isDivHead || isSubUser
      ? [
          ...(isDivHead
            ? [
                { key: "zone", label: "Zone", format: up },
              ]
            : []),
          {
            key: "registered_by",
            label: "Registered By",
            defaultVisible: isDivHead,
            format: (v: any) => (v ? up(registrarNames.get(v) || v) : ""),
          },
          {
            key: "result_published",
            label: "Result",
            defaultVisible: true,
            format: (v: any) => (v ? "PUBLISHED" : "PENDING"),
          },
          {
            key: "eligibility_status",
            label: "Eligibility",
            defaultVisible: true,
            format: (v: any, r: any) =>
              r?.result_published ? String(v || "pending").replaceAll("_", " ").toUpperCase() : "—",
          },
          {
            key: "written_exam_marks",
            label: "Written Marks",
            defaultVisible: false,
            format: (v: any, r: any) =>
              r?.result_published && v !== null && v !== undefined ? String(v) : "—",
          },
          {
            key: "viva_marks",
            label: "Viva Marks",
            defaultVisible: false,
            format: (v: any, r: any) =>
              r?.result_published && v !== null && v !== undefined ? String(v) : "—",
          },
        ]
      : []),
  ];

  const allDivisionNames = useMemo(() => {
    const s = new Set<string>(divisionsTable);
    divisionZonesList.forEach((z) => {
      if (z.division) s.add(z.division);
    });
    profileZones.forEach((p) => {
      if (p.division) s.add(p.division);
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [divisionsTable, divisionZonesList, profileZones]);

  const zonesForDivision = useMemo(() => {
    const map = new Map<string, Set<string>>();
    const add = (div: string, zone: string) => {
      const dKey = div.trim().toLowerCase();
      const zVal = zone.trim();
      if (!zVal) return;
      if (!map.has(dKey)) map.set(dKey, new Set());
      map.get(dKey)!.add(zVal);
    };
    divisionZonesList.forEach((dz) => add(dz.division, dz.zone_name));
    profileZones.forEach((pz) => add(pz.division, pz.zone));
    return map;
  }, [divisionZonesList, profileZones]);

  const getZoneOptionsForDivision = (
    divisionVal: string | null | undefined,
    currentZone?: string | null
  ) => {
    const dKey = (divisionVal || "").trim().toLowerCase();
    const set = new Set<string>();
    if (dKey) {
      (zonesForDivision.get(dKey) || new Set<string>()).forEach((z) => set.add(z));
    } else {
      zonesForDivision.forEach((zs) => zs.forEach((z) => set.add(z)));
    }
    if (currentZone && currentZone.trim()) {
      set.add(currentZone.trim());
    }
    return Array.from(set)
      .sort((a, b) => a.localeCompare(b))
      .map((z) => ({ value: z, label: z }));
  };

  const fields: ModuleField[] = [
    {
      key: "registration_no",
      label: "Registration ID (auto-generated)",
      readOnly: true,
      omitFromPayload: true,
      placeholder: "Auto-generated (IND26-Bxxxx / IND26-Gxxxx)",
    },
    { key: "full_name", label: "Student full name", required: true, uppercase: true },
    {
      key: "dob",
      label: "Date of birth",
      type: "date",
      required: true,
      min: "2006-01-01",
      max: new Date().toISOString().slice(0, 10),
    },
    {
      key: "age_calc",
      label: "Age (auto-calculated)",
      readOnly: true,
      omitFromPayload: true,
      placeholder: "Calculated from Date of birth",
    },
    {
      key: "gender",
      label: "Gender",
      type: "select",
      required: true,
      options:
        isDivHead || isSubUser
          ? [
              { value: "MALE", label: "MALE" },
              { value: "FEMALE", label: "FEMALE" },
            ]
          : activeWing === "girls"
          ? [{ value: "FEMALE", label: "FEMALE" }]
          : [{ value: "MALE", label: "MALE" }],
    },
    {
      key: "class_grade",
      label: "To Class / Grade",
      type: "select",
      required: true,
      options: ALLOWED_CLASS_GRADES.map((g) => ({ value: g, label: g })),
    },
    { key: "institution", label: "Current institution", required: true, uppercase: true },
    { key: "parent_name", label: "Parent name", required: true, uppercase: true },
    { key: "parent_phone", label: "Parent mobile", required: true },
    { key: "emergency_phone", label: "Emergency contact", required: true },
    ...(isDivHead
      ? [
          {
            key: "zone",
            label: "Zone (optional)",
            type: "select" as const,
            getOptions: (form: Record<string, any>) =>
              getZoneOptionsForDivision(profile?.division, form?.zone),
          },
        ]
      : isSubUser
      ? [
          {
            key: "zone",
            label: "Zone (Auto-filled)",
            readOnly: true,
            disabled: true,
            omitFromPayload: true,
            placeholder: profile?.zone || "Assigned Zone",
          },
        ]
      : [
          {
            key: "division",
            label: "Division (optional)",
            type: "select" as const,
            getOptions: (form: Record<string, any>) => {
              const s = new Set(allDivisionNames);
              if (form?.division && String(form.division).trim()) {
                s.add(String(form.division).trim());
              }
              return Array.from(s)
                .sort((a, b) => a.localeCompare(b))
                .map((d) => ({ value: d, label: d }));
            },
          },
          {
            key: "zone",
            label: "Zone (optional)",
            type: "select" as const,
            getOptions: (form: Record<string, any>) =>
              getZoneOptionsForDivision(form?.division, form?.zone),
          },
        ]),
    ...(isCentralAdmin
      ? [
          {
            key: "team_id",
            label: "Assigned team (camp allocation)",
            type: "select" as const,
            editOnly: true,
            options: teams.map((t) => ({
              value: t.id,
              label: `${t.code} — ${t.name}`,
            })),
          },
        ]
      : []),
  ];

  const handleFieldChange = (
    key: string,
    value: any,
    nextForm: Record<string, any>
  ) => {
    if (key === "dob" || key === "__init__") {
      return { ...nextForm, age_calc: calcAge(nextForm.dob) };
    }
    if (key === "division") {
      const validZones = new Set(
        getZoneOptionsForDivision(String(value || "")).map((o) => o.value)
      );
      if (nextForm.zone && !validZones.has(nextForm.zone)) {
        return { ...nextForm, zone: "" };
      }
    }
    return nextForm;
  };

  const hiddenCreatePayload = {
    division: profile?.division || null,
    zone: profile?.zone || null,
    registered_by: profile?.id || null,
  };

  const bannerExtra = campWindow?.registration_window_enabled ? (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
      <span className="flex items-center gap-2">
        <Clock size={14} className="text-emerald-600" />
        <span>
          <strong>Active Registration Window:</strong>{" "}
          {campWindow.registration_start_at
            ? formatIstDateTime12h(campWindow.registration_start_at)
            : "Now"}{" "}
          →{" "}
          {campWindow.registration_end_at
            ? formatIstDateTime12h(campWindow.registration_end_at)
            : "No end limit"}
        </span>
      </span>
      {isSuperAdmin && (
        <button
          type="button"
          onClick={openWindowModal}
          className="font-bold underline hover:opacity-80"
        >
          Configure window
        </button>
      )}
    </div>
  ) : null;

  const studentFilters: ModuleFilter[] = [
    ...(!isDivHead && !isSubUser
      ? [
          {
            key: "division",
            label: "Divisions",
            autoFromRows: true,
            includeMissingOption: true,
            missingLabel: "No Division",
          },
        ]
      : []),
    {
      key: "zone",
      label: "Zones",
      autoFromRows: true,
      includeMissingOption: true,
      missingLabel: "No Zone",
    },
    {
      key: "gender",
      label: "Genders",
      options:
        isDivHead || isSubUser
          ? [
              { value: "MALE", label: "MALE" },
              { value: "FEMALE", label: "FEMALE" },
              { value: "__missing__", label: "Gender Blank" },
            ]
          : activeWing === "girls"
          ? [
              { value: "FEMALE", label: "FEMALE" },
              { value: "__missing__", label: "Gender Blank" },
            ]
          : [
              { value: "MALE", label: "MALE" },
              { value: "__missing__", label: "Gender Blank" },
            ],
    },
    {
      key: "class_grade",
      label: "Classes",
      autoFromRows: true,
      includeMissingOption: true,
      missingLabel: "Class Blank",
    },
    {
      key: "profile_complete",
      label: "Details",
      options: [
        { value: "complete", label: "Complete Profile" },
        { value: "incomplete", label: "Incomplete / Needs Edit" },
      ],
      match: (r, val) => {
        const complete = Boolean(
          r.dob &&
            r.gender &&
            r.class_grade &&
            r.institution &&
            r.parent_name &&
            r.parent_phone &&
            r.emergency_phone
        );
        return val === "complete" ? complete : !complete;
      },
    },
    ...(isCentralAdmin
      ? [
          {
            key: "is_sick",
            label: "Health",
            options: [
              { value: "sick", label: "Currently Sick" },
              { value: "fit", label: "Fit / Active" },
            ],
            match: (r: any, val: string) =>
              val === "sick" ? Boolean(r.is_sick) : !r.is_sick,
          },
          {
            key: "archived",
            label: "Archive State",
            options: [
              { value: "active", label: "Active Students Only" },
              { value: "archived", label: "Archived Students Only" },
            ],
            match: (r: any, val: string) =>
              val === "archived" ? Boolean(r.archived) : !r.archived,
          },
          {
            key: "arrived",
            label: "Camp Arrival",
            options: [
              { value: "true", label: "Arrived at Camp" },
              { value: "false", label: "Not Arrived" },
            ],
            match: (r: any, val: string) =>
              val === "true" ? Boolean(r.arrived) : !r.arrived,
          },
          {
            key: "exam_status",
            label: "Entrance Exams",
            options: [
              { value: "pending", label: "Exam Pending" },
              { value: "passed", label: "Exam Passed" },
              { value: "failed", label: "Exam Failed" },
              { value: "on_spot", label: "Spot Registered" },
            ],
            match: (r: any, val: string) =>
              val === "on_spot"
                ? Boolean(r.registered_on_spot)
                : (r.exam_status || "not_required") === val,
          },
          {
            key: "result_published",
            label: "Results",
            options: [
              { value: "published", label: "Result Published" },
              { value: "unpublished", label: "Result Unpublished" },
            ],
            match: (r: any, val: string) =>
              val === "published" ? Boolean(r.result_published) : !r.result_published,
          },
          {
            key: "eligibility_status",
            label: "Eligibility",
            options: [
              { value: "eligible", label: "Eligible / Selected" },
              { value: "waitlisted", label: "Waitlisted" },
              { value: "not_eligible", label: "Not Eligible" },
              { value: "pending", label: "Pending" },
            ],
            match: (r: any, val: string) =>
              (r.eligibility_status || "pending") === val,
          },
          {
            key: "final_pass_status",
            label: "Pass Status",
            options: [
              { value: "passed", label: "Passed" },
              { value: "failed", label: "Failed" },
              { value: "pending", label: "Pending" },
            ],
            match: (r: any, val: string) =>
              (r.final_pass_status || "pending") === val,
          },
          ...(campuses.length
            ? [
                {
                  key: "assigned_campus_id",
                  label: "TGCIS Campus",
                  options: [
                    ...campuses.map((c) => ({
                      value: c.id,
                      label: `${c.campus_code} · ${c.campus_name}`,
                    })),
                    { value: "__missing__", label: "Not Allotted" },
                  ],
                },
              ]
            : []),
        ]
      : []),
    ...(isDivHead || isSubUser
      ? [
          {
            key: "registered_scope",
            label: "Added By",
            options: [
              { value: "mine", label: "Added By Me" },
              { value: "team", label: "Others in Division/Zone" },
            ],
            match: (r: any, val: string) =>
              val === "mine"
                ? r.registered_by === profile?.id
                : r.registered_by !== profile?.id,
          },
          {
            key: "result_published",
            label: "Camp Results",
            options: [
              { value: "published", label: "Result Published" },
              { value: "pending", label: "Not Published Yet" },
            ],
            match: (r: any, val: string) =>
              val === "published" ? Boolean(r.result_published) : !r.result_published,
          },
          {
            key: "eligibility_status",
            label: "Eligibility",
            options: [
              { value: "eligible", label: "Eligible / Selected" },
              { value: "waitlisted", label: "Waitlisted" },
              { value: "not_eligible", label: "Not Eligible" },
              { value: "pending", label: "Pending" },
            ],
            match: (r: any, val: string) =>
              r.result_published
                ? (r.eligibility_status || "pending") === val
                : val === "pending",
          },
        ]
      : []),
    ...(isCentralAdmin && teams.length
      ? [
          {
            key: "team_id",
            label: "Teams",
            options: [
              ...teams.map((t) => ({
                value: t.id,
                label: `${t.code} · ${t.name}`,
              })),
              { value: "__missing__", label: "Unassigned Team" },
            ],
          },
        ]
      : []),
  ];

  const markArrival = async (
    ids: string[],
    isArrived: boolean,
    reload: () => Promise<void>,
    rowsContext?: any[]
  ) => {
    if (!ids.length) return;
    let targetIds = ids;
    if (isArrived && rowsContext) {
      const allowedIds = rowsContext
        .filter((r) => ids.includes(r.id) && studentMatchesWing(r, activeWing, activeCampId))
        .map((r) => r.id);
      const skippedCount = ids.length - allowedIds.length;
      if (skippedCount > 0) {
        setOpMsg({
          type: "err",
          text:
            allowedIds.length > 0
              ? `Skipped ${skippedCount} student(s) belonging to the other camp wing.`
              : `Selected student(s) do not belong to ${activeWing === "girls" ? "Girls Camp" : "Boys Camp"}.`,
        });
      }
      targetIds = allowedIds;
      if (!targetIds.length) return;
    }

    let { error } = await supabase.rpc("mark_student_arrival", {
      target_ids: targetIds,
      is_arrived: isArrived,
    });
    if (error) {
      const fb = await campOpsWrite({
        table: "students",
        action: "update",
        ids: targetIds,
        payload: {
          arrived: isArrived,
          arrived_at: isArrived ? new Date().toISOString() : null,
          arrived_by: isArrived ? profile?.id || null : null,
        },
        wing: activeWing,
        token: session?.access_token,
      });
      error = fb.error as any;
    }
    if (!error) {
      if (isArrived) {
        try {
          const {
            data: { session: sess },
          } = await supabase.auth.getSession();
          if (sess?.access_token) {
            await fetch("/api/checkin/auto-assign", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${sess.access_token}`,
              },
              body: JSON.stringify({ studentIds: targetIds, wing: activeWing }),
            });
          }
        } catch {
          // Ignore auto-assign network errors; arrival mark succeeded
        }
      }
      await reload();
    } else {
      setOpMsg({ type: "err", text: error.message });
    }
  };

  const openGirlsHandoverModal = async () => {
    setGirlsModalOpen(true);
    setGirlsExportConfirmed(false);
    setLoadingGirls(true);
    const { data } = await supabase
      .from("students")
      .select("*")
      .ilike("gender", "female")
      .or("archived.is.null,archived.eq.false")
      .order("division", { ascending: true })
      .order("full_name", { ascending: true });
    setGirlsList(data || []);
    setLoadingGirls(false);
  };

  const girlsExportCols: ExportColumn[] = [
    { key: "registration_no", label: "Reg ID", format: (v) => (v ? String(v).toUpperCase() : "—") },
    { key: "full_name", label: "Student Name", format: (v) => (v ? String(v).toUpperCase() : "—") },
    { key: "dob", label: "DOB", format: (v) => (v ? formatDateDmy(v).toUpperCase() : "") },
    { key: "class_grade", label: "Grade", format: (v) => (v ? String(v).toUpperCase() : "") },
    { key: "institution", label: "School / Institution", format: (v) => (v ? String(v).toUpperCase() : "") },
    { key: "division", label: "Division", format: (v) => (v ? String(v).toUpperCase() : "") },
    { key: "zone", label: "Zone", format: (v) => (v ? String(v).toUpperCase() : "") },
    { key: "parent_name", label: "Parent Name", format: (v) => (v ? String(v).toUpperCase() : "") },
    { key: "parent_phone", label: "Parent Mobile" },
    { key: "emergency_phone", label: "Emergency Mobile" },
    { key: "address", label: "Address", format: (v) => (v ? String(v).toUpperCase() : "") },
  ];

  const handleGirlsHandoverRemoval = async (mode: "archive" | "delete") => {
    setRemovingGirls(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await fetch("/api/students/girls-handover", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify({ mode }),
      });
      const json = await res.json();
      if (!res.ok) {
        setOpMsg({ type: "err", text: json.error || "Operation failed." });
      } else {
        setOpMsg({
          type: "ok",
          text:
            mode === "archive"
              ? `Archived ${json.count} Girls data record(s) after export.`
              : `Removed all ${json.count} Girls data record(s) from camp database.`,
        });
        setGirlsModalOpen(false);
        setRefreshKey((k) => k + 1);
      }
    } finally {
      setRemovingGirls(false);
    }
  };

  const toggleArchiveIds = async (
    ids: string[],
    isArchived: boolean,
    reload: () => Promise<void>
  ) => {
    if (!ids.length) return;
    let { error } = await supabase.rpc("archive_students", {
      target_ids: ids,
      archive_not_arrived: false,
      is_archived: isArchived,
    });
    if (error) {
      const fb = await campOpsWrite({
        table: "students",
        action: "update",
        ids,
        payload: {
          archived: isArchived,
          archived_at: isArchived ? new Date().toISOString() : null,
          archived_by: isArchived ? profile?.id || null : null,
        },
        wing: activeWing,
        token: session?.access_token,
      });
      error = fb.error as any;
    }
    if (!error) {
      await reload();
    } else {
      setOpMsg({ type: "err", text: error.message });
    }
  };

  const archiveAllNotArrived = async () => {
    setArchiving(true);
    const { data: unarrived } = await supabase
      .from("students")
      .select("id,gender,camp_id,arrived,archived")
      .eq("archived", false)
      .eq("arrived", false);
    const scopedIds = (unarrived || [])
      .filter((s: any) => studentMatchesWing(s, activeWing, activeCampId))
      .map((s: any) => s.id);
    if (scopedIds.length > 0) {
      let { error } = await supabase.rpc("archive_students", {
        target_ids: scopedIds,
        archive_not_arrived: false,
        is_archived: true,
      });
      if (error) {
        await campOpsWrite({
          table: "students",
          action: "update",
          ids: scopedIds,
          payload: {
            archived: true,
            archived_at: new Date().toISOString(),
            archived_by: profile?.id || null,
          },
          wing: activeWing,
          token: session?.access_token,
        });
      }
    }
    setArchiving(false);
    setArchiveConfirmOpen(false);
    setRefreshKey((k) => k + 1);
  };

  const enrichStudentRowsWithRank = (
    filteredRows: any[],
    allScopedRows: any[],
    fVals: Record<string, string>
  ) => {
    const classSel = fVals?.class_grade;
    const rankPool = allScopedRows.filter((s) => {
      if (s.archived) return false;
      if (!isCentralAdmin && !s.result_published) return false;
      if (classSel && classSel !== "all") {
        const c = String(s.class_grade || "").trim();
        if (classSel === "__missing__") return !c;
        return c.toLowerCase() === classSel.trim().toLowerCase();
      }
      return true;
    });
    const rankMap = computeStudentRanks(rankPool);
    return filteredRows.map((r) => {
      const canShowScores = isCentralAdmin || Boolean(r.result_published);
      const stats = canShowScores
        ? calcCombinedExamStats(r.written_exam_marks, r.viva_marks)
        : null;
      return {
        ...r,
        _exam_rank: canShowScores ? rankMap.get(String(r.id)) ?? null : null,
        _exam_total: stats?.totalObtained ?? null,
        _exam_pct: stats?.percentageText ?? "—",
        _rankMap: rankMap,
      };
    });
  };

  const studentSortOptions: ModuleSortOption[] = [
    {
      key: "default",
      label: "Newest Added",
      defaultDir: "desc",
      compare: (a, b, dir) => {
        const da = new Date(a.created_at || 0).getTime();
        const db = new Date(b.created_at || 0).getTime();
        return dir === "asc" ? da - db : db - da;
      },
    },
    {
      key: "rank",
      label: "Rank",
      defaultDir: "asc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "rank",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
    {
      key: "total",
      label: "Total Marks",
      defaultDir: "desc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "total",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
    {
      key: "class",
      label: "Class",
      defaultDir: "asc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "class",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
    {
      key: "name",
      label: "Student Name",
      defaultDir: "asc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "name",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
    {
      key: "reg",
      label: "Reg ID",
      defaultDir: "asc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "reg",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
  ];

  return (
    <>
      <ModulePage
        title={
          isDivHead || isSubUser
            ? "Student Management"
            : activeWing === "girls"
            ? "Girls Camp · Student Management"
            : "Boys Camp · Student Management"
        }
        description={
          isDivHead
            ? `Register Boys & Girls in ${profile?.division || "your division"}. Teams are assigned at each campus.`
            : isSubUser
            ? `Register Boys & Girls in ${profile?.zone || "your zone"} (${
                profile?.division || "assigned division"
              }). Teams are assigned at each campus.`
            : activeWing === "girls"
            ? "Girls Campus student records, ID cards, teams, and exam results."
            : "Boys Campus student records, ID cards, teams, and exam results."
        }
        table="students"
        moduleKey="students"
        columns={columns}
        fields={fields}
        filters={studentFilters}
        defaultFilterValues={isCentralAdmin ? { archived: "active" } : undefined}
        refreshKey={refreshKey}
        campScoped={!isDivHead && !isSubUser}
        sortOptions={studentSortOptions}
        defaultSortKey="default"
        defaultSortDir="desc"
        enrichRows={enrichStudentRowsWithRank}
        defaultFormValues={
          isSubUser
            ? { division: profile?.division || "", zone: profile?.zone || "" }
            : isDivHead
            ? { division: profile?.division || "" }
            : { gender: activeWing === "girls" ? "FEMALE" : "MALE" }
        }
        rowFilter={
          isDivHead || isSubUser
            ? (row) => studentBelongsToUserScope(row, profile, divSubUserIds)
            : (row) => studentMatchesWing(row, activeWing, activeCampId)
        }
        hiddenCreatePayload={hiddenCreatePayload}
        transformPayload={(payload) => {
          const g = String(payload.gender || "").trim().toUpperCase();
          if (isDivHead || isSubUser) {
            return {
              ...payload,
              camp_id:
                g === "FEMALE"
                  ? girlsCampId || activeCampId
                  : boysCampId || activeCampId,
            };
          }
          const enforcedGender =
            activeWing === "girls" ? "FEMALE" : g === "FEMALE" ? "MALE" : g || "MALE";
          return {
            ...payload,
            gender: enforcedGender,
            camp_id: activeCampId || payload.camp_id,
          };
        }}
        onFieldChange={handleFieldChange}
        onExportSinglePdf={(row) => exportStudentForms([row])}
        renderViewExtra={(row) => (
          <div className="space-y-4">
            {row.result_published && (
              <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/80 via-white to-white p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-forest">
                    <Award size={15} /> Published Camp Result
                  </div>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-800">
                    {String(row.eligibility_status || "published").replaceAll("_", " ")}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl border border-[#e3eae6] bg-white px-3 py-2">
                    <span className="block text-[10px] uppercase text-slate-400">Written Exam</span>
                    <span className="font-mono font-bold text-slate-900">
                      {row.written_exam_marks ?? "—"}
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#e3eae6] bg-white px-3 py-2">
                    <span className="block text-[10px] uppercase text-slate-400">Viva Score</span>
                    <span className="font-mono font-bold text-slate-900">
                      {row.viva_marks ?? "—"}
                    </span>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-mint-soft px-3 py-2">
                    <span className="block text-[10px] uppercase text-forest">Total &amp; %</span>
                    <span className="font-mono font-extrabold text-forest">
                      {(() => {
                        const st = calcCombinedExamStats(row.written_exam_marks, row.viva_marks);
                        return st.totalObtained !== null
                          ? `${st.totalObtained}/${st.totalMax} (${st.percentageText})`
                          : "—";
                      })()}
                    </span>
                  </div>
                </div>
                {row.eligibility_remarks && (
                  <p className="text-xs text-slate-600">{row.eligibility_remarks}</p>
                )}
              </div>
            )}
            {isCentralAdmin && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#d6e2dc] bg-[#f8faf9] px-4 py-3">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Course Completion Certificate
                  </div>
                  <div className="text-[11px] text-slate-500">
                    A4 Landscape PDF with INDUCCION 5.0 logo &amp; QR verification link
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    exportCourseCertificatesPdf([row], { teamMap: certTeamMap })
                  }
                  className="btn py-1.5 text-xs"
                >
                  <Award size={14} /> Download Certificate
                </button>
              </div>
            )}
            <StudentTimelinePanel student={row} userNames={registrarNames} />
          </div>
        )}
        renderRowsSummary={(allRows, filteredRows, selectedRows) => {
          const excludedCount = Math.max(0, allRows.length - filteredRows.length);
          const boysCount = filteredRows.filter(
            (r) => String(r.gender || "").toUpperCase() === "MALE"
          ).length;
          const girlsCount = filteredRows.filter(
            (r) => String(r.gender || "").toUpperCase() === "FEMALE"
          ).length;
          const arrivedCnt = filteredRows.filter((r) => Boolean(r.arrived)).length;
          const publishedCnt = filteredRows.filter((r) => Boolean(r.result_published)).length;
          const enrichStudentRowsWithRank = (
    filteredRows: any[],
    allScopedRows: any[],
    fVals: Record<string, string>
  ) => {
    const classSel = fVals?.class_grade;
    const rankPool = allScopedRows.filter((s) => {
      if (s.archived) return false;
      if (!isCentralAdmin && !s.result_published) return false;
      if (classSel && classSel !== "all") {
        const c = String(s.class_grade || "").trim();
        if (classSel === "__missing__") return !c;
        return c.toLowerCase() === classSel.trim().toLowerCase();
      }
      return true;
    });
    const rankMap = computeStudentRanks(rankPool);
    return filteredRows.map((r) => {
      const canShowScores = isCentralAdmin || Boolean(r.result_published);
      const stats = canShowScores
        ? calcCombinedExamStats(r.written_exam_marks, r.viva_marks)
        : null;
      return {
        ...r,
        _exam_rank: canShowScores ? rankMap.get(String(r.id)) ?? null : null,
        _exam_total: stats?.totalObtained ?? null,
        _exam_pct: stats?.percentageText ?? "—",
        _rankMap: rankMap,
      };
    });
  };

  const studentSortOptions: ModuleSortOption[] = [
    {
      key: "default",
      label: "Newest Added",
      defaultDir: "desc",
      compare: (a, b, dir) => {
        const da = new Date(a.created_at || 0).getTime();
        const db = new Date(b.created_at || 0).getTime();
        return dir === "asc" ? da - db : db - da;
      },
    },
    {
      key: "rank",
      label: "Rank",
      defaultDir: "asc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "rank",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
    {
      key: "total",
      label: "Total Marks",
      defaultDir: "desc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "total",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
    {
      key: "class",
      label: "Class",
      defaultDir: "asc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "class",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
    {
      key: "name",
      label: "Student Name",
      defaultDir: "asc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "name",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
    {
      key: "reg",
      label: "Reg ID",
      defaultDir: "asc",
      compare: (a, b, dir) =>
        compareStudentsByExamSort(
          a,
          b,
          "reg",
          dir,
          a._rankMap || new Map<string, number>()
        ),
    },
  ];

  return (
            <div className="space-y-2 border-b border-[#e8eeea] bg-[#fafcfb] px-5 py-3">
              {opMsg && (
                <div
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                    opMsg.type === "ok"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-red-200 bg-red-50 text-red-800"
                  }`}
                >
                  <span>{opMsg.text}</span>
                  <button type="button" onClick={() => setOpMsg(null)}>
                    <X size={13} />
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-white border border-[#dce4df] px-2.5 py-1 font-semibold text-slate-700">
                    {isDivHead
                      ? "Division Students"
                      : isSubUser
                      ? "Zone Students"
                      : "Total Students"}
                    : <strong className="text-slate-900">{allRows.length}</strong>
                  </span>
                  <span className="rounded-lg bg-mint-soft border border-emerald-200 px-2.5 py-1 font-semibold text-forest">
                    Filtered: <strong>{filteredRows.length}</strong>
                  </span>
                  <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 font-semibold text-amber-800">
                    Except Filtered: <strong>{excludedCount}</strong>
                  </span>
                  {selectedRows.length > 0 && (
                    <span className="rounded-lg bg-forest px-2.5 py-1 font-semibold text-white">
                      Selected: <strong>{selectedRows.length}</strong>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
                  {(isDivHead || isSubUser) ? (
                    <>
                      <span>Boys: <strong className="text-slate-900">{boysCount}</strong></span>
                      <span>· Girls: <strong className="text-rose-700">{girlsCount}</strong></span>
                    </>
                  ) : (
                    <span>
                      {activeWing === "girls" ? "Girls Camp" : "Boys Camp"}:{" "}
                      <strong className="text-slate-900">{filteredRows.length}</strong>
                    </span>
                  )}
                  {isCentralAdmin ? (
                    <>
                      <span>· Arrived: <strong className="text-emerald-700">{arrivedCnt}</strong></span>
                      <span>· Not Arrived: <strong className="text-slate-700">{Math.max(0, filteredRows.length - arrivedCnt)}</strong></span>
                      <span>· Results Published: <strong className="text-forest">{publishedCnt}</strong></span>
                    </>
                  ) : (
                    <>
                      <span>· Results Published: <strong className="text-forest">{publishedCnt}</strong></span>
                      <span>
                        · Eligible:{" "}
                        <strong className="text-emerald-700">
                          {
                            filteredRows.filter(
                              (r) => r.result_published && r.eligibility_status === "eligible"
                            ).length
                          }
                        </strong>
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        }}
        bannerExtra={bannerExtra}
        renderHeaderWithRows={(filteredRows, selectedRows) => (
          <>
            {isCentralAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => openNoticeModal(selectedRows)}
                  className="btn-secondary"
                >
                  <Bell size={15} /> Notices
                </button>
                <button
                  type="button"
                  disabled={!filteredRows.length}
                  onClick={() =>
                    openPublishModal(
                      selectedRows.length ? selectedRows : filteredRows,
                      selectedRows.length
                        ? `${selectedRows.length} Selected Students`
                        : `${filteredRows.length} Filtered Students`
                    )
                  }
                  className="btn-secondary"
                >
                  <Award size={15} /> Publish Results
                </button>
                <button
                  type="button"
                  onClick={() => setExamModalOpen(true)}
                  className="btn-secondary"
                >
                  <GraduationCap size={15} /> Entrance Exams
                </button>
                <button
                  type="button"
                  onClick={() => setArchiveConfirmOpen(true)}
                  className="btn-secondary"
                >
                  <Archive size={15} /> Archive Not Arrived
                </button>
                <Link href="/campuses" className="btn-secondary">
                  <Building2 size={15} /> TGCIS Campuses
                </Link>
              </>
            )}
            <button
              type="button"
              disabled={!filteredRows.length}
              onClick={() => {
                const list = selectedRows.length ? selectedRows : filteredRows;
                setIdCardTitle(
                  selectedRows.length
                    ? `Selected ID Cards (${selectedRows.length})`
                    : `Student ID Cards (${filteredRows.length})`
                );
                setIdCardStudents(list);
              }}
              className="btn-secondary"
            >
              <IdCard size={15} />
              ID Cards ({selectedRows.length || filteredRows.length})
            </button>
            {isCentralAdmin && (
              <button
                type="button"
                disabled={!filteredRows.length}
                onClick={() =>
                  setCertModalData({
                    filtered: filteredRows,
                    selected: selectedRows,
                  })
                }
                className="btn-secondary"
              >
                <Award size={15} />
                Certificates ({selectedRows.length || filteredRows.length})
              </button>
            )}
          </>
        )}
        renderBulkActions={(selectedRows, reload, clearSelection) => (
          <>
            {isCentralAdmin && (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    await markArrival(
                      selectedRows.map((r) => r.id),
                      true,
                      reload,
                      selectedRows
                    );
                    clearSelection();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <UserCheck size={13} /> Mark Arrived
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await markArrival(
                      selectedRows.map((r) => r.id),
                      false,
                      reload
                    );
                    clearSelection();
                  }}
                  className="btn-secondary py-1.5 text-xs"
                >
                  Undo Arrived
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await toggleArchiveIds(
                      selectedRows.map((r) => r.id),
                      true,
                      reload
                    );
                    clearSelection();
                  }}
                  className="btn-secondary py-1.5 text-xs"
                >
                  <Archive size={13} /> Archive
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await toggleArchiveIds(
                      selectedRows.map((r) => r.id),
                      false,
                      reload
                    );
                    clearSelection();
                  }}
                  className="btn-secondary py-1.5 text-xs"
                >
                  <ArchiveRestore size={13} /> Restore
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openPublishModal(selectedRows, `${selectedRows.length} Selected Students`)
                  }
                  className="btn-secondary py-1.5 text-xs"
                >
                  <Award size={13} /> Publish Result ({selectedRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => openNoticeModal(selectedRows)}
                  className="btn-secondary py-1.5 text-xs"
                >
                  <Bell size={13} /> Send Notice ({selectedRows.length})
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => exportStudentForms(selectedRows)}
              className="btn-secondary py-1.5 text-xs"
            >
              <FileText size={13} /> Forms PDF ({selectedRows.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setIdCardTitle(`Selected ID Cards (${selectedRows.length})`);
                setIdCardStudents(selectedRows);
              }}
              className="btn-secondary py-1.5 text-xs"
            >
              <IdCard size={13} /> ID Cards ({selectedRows.length})
            </button>
            {isCentralAdmin && (
              <button
                type="button"
                onClick={() =>
                  exportCourseCertificatesPdf(selectedRows, { teamMap: certTeamMap })
                }
                className="btn-secondary py-1.5 text-xs"
              >
                <Award size={13} /> Certificates PDF ({selectedRows.length})
              </button>
            )}
          </>
        )}
        renderRowActions={(row, reload) => (
          <>
            <button
              type="button"
              title="Export Prefilled Form PDF (with QR)"
              onClick={() => exportStudentForms([row])}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-mint-soft hover:text-forest"
            >
              <FileText size={15} />
            </button>
            <button
              type="button"
              title="View Portrait QR & ID Card"
              onClick={() => {
                setIdCardTitle(`ID Card · ${row.full_name}`);
                setIdCardStudents([row]);
              }}
              className="rounded-lg p-1.5 text-forest hover:bg-mint-soft"
            >
              <IdCard size={15} />
            </button>
            {isCentralAdmin && (
              <button
                type="button"
                title="Download Course Completion Certificate (A4 Landscape with QR)"
                onClick={() =>
                  exportCourseCertificatesPdf([row], { teamMap: certTeamMap })
                }
                className="rounded-lg p-1.5 text-amber-700 hover:bg-amber-50"
              >
                <Award size={15} />
              </button>
            )}
            {isCentralAdmin && row.id && (
              <>
                {String(row.gender || "").toUpperCase() === "FEMALE" ? (
                  <span
                    title="Girls Data Collection Only — excluded from Boys Camp"
                    className="rounded-lg bg-purple-50 px-2 py-1 text-[10px] font-bold uppercase text-purple-700"
                  >
                    Data Only
                  </span>
                ) : (
                  <button
                    type="button"
                    title={
                      row.arrived
                        ? "Arrived at camp (click to undo)"
                        : "Mark Arrived at Camp"
                    }
                    onClick={() => markArrival([row.id], !row.arrived, reload, [row])}
                    className={`rounded-lg p-1.5 transition ${
                      row.arrived
                        ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "text-slate-400 hover:bg-mint-soft hover:text-forest"
                    }`}
                  >
                    <UserCheck size={15} />
                  </button>
                )}
                <button
                  type="button"
                  title={row.archived ? "Restore student" : "Archive student"}
                  onClick={() => toggleArchiveIds([row.id], !row.archived, reload)}
                  className={`rounded-lg p-1.5 transition ${
                    row.archived
                      ? "bg-amber-50 text-amber-700 hover:bg-amber-100"
                      : "text-slate-400 hover:bg-amber-50 hover:text-amber-700"
                  }`}
                >
                  {row.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                </button>
              </>
            )}
          </>
        )}
        bulkAssignField={
          isCentralAdmin && teams.length
            ? {
                key: "team_id",
                label: "Assign team",
                options: teams.map((t) => ({
                  value: t.id,
                  label: `${t.code} · ${t.name}`,
                })),
              }
            : undefined
        }
        headerExtras={
          <>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={openWindowModal}
                className="btn-secondary"
              >
                <Clock size={15} />
                Time Window
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setImportMsg(null);
                setParsedRows([]);
                setFileName("");
                setImportOpen(true);
              }}
              className="btn-secondary"
            >
              <Upload size={15} />
              Import CSV
            </button>
          </>
        }
      />

      {/* Admin Student Access Time Window Modal */}
      {winOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveWindowSettings}
            className="card my-auto flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint-soft text-forest">
                  <Clock size={18} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Student Access Time Period
                  </h2>
                  <p className="text-xs text-slate-500">
                    Restrict adding, editing, deleting & viewing students to this window
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWinOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <label className="flex items-center justify-between rounded-xl border border-[#e3eae6] bg-[#f8faf9] px-4 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Enforce Time Window
                  </div>
                  <div className="text-xs text-slate-500">
                    When enabled, students are locked outside the selected period
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={winEnabled}
                  onChange={(e) => setWinEnabled(e.target.checked)}
                  className="h-4 w-4 accent-forest"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Start Date
                  <input
                    type="date"
                    className="input mt-1.5"
                    value={winStartDate}
                    onChange={(e) => setWinStartDate(e.target.value)}
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Start Time
                  <input
                    type="time"
                    className="input mt-1.5"
                    value={winStartTime}
                    onChange={(e) => setWinStartTime(e.target.value)}
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  End Date
                  <input
                    type="date"
                    className="input mt-1.5"
                    value={winEndDate}
                    onChange={(e) => setWinEndDate(e.target.value)}
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  End Time
                  <input
                    type="time"
                    className="input mt-1.5"
                    value={winEndTime}
                    onChange={(e) => setWinEndTime(e.target.value)}
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Restrict Access For
                <select
                  className="input mt-1.5"
                  value={winScope}
                  onChange={(e) => setWinScope(e.target.value)}
                >
                  <option value="all_non_admin">All non-admin users</option>
                  <option value="division_subusers">
                    Divisional Heads & Zone Sub-Users only
                  </option>
                </select>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Message shown when closed (optional)
                <input
                  className="input mt-1.5"
                  value={winNote}
                  onChange={(e) => setWinNote(e.target.value)}
                  placeholder="e.g. Registration is open from Dec 17 to Dec 20."
                />
              </label>

              {winMsg && (
                <div
                  className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
                    winMsg.type === "ok"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-red-200 bg-red-50 text-red-800"
                  }`}
                >
                  {winMsg.text}
                </div>
              )}
            </div>

            <div className="flex shrink-0 justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setWinOpen(false)}
              >
                Cancel
              </button>
              <button disabled={savingWin} className="btn">
                {savingWin ? "Saving..." : "Save Time Window"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk CSV Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint-soft text-forest">
                  <FileSpreadsheet size={18} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Bulk Import Students (CSV)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Upload a CSV file with all required student fields (IDs & Age
                    auto-generated)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setImportOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dce6e0] bg-[#f7faf8] p-4">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Step 1: Download the CSV template
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Required columns: <code className="font-mono">full_name</code>,{" "}
                    <code className="font-mono">dob</code> (YYYY-MM-DD),{" "}
                    <code className="font-mono">gender</code> (MALE/FEMALE),{" "}
                    <code className="font-mono">class_grade</code> (5TH/6TH/7TH/8TH/9TH/OTHER CLASS),{" "}
                    <code className="font-mono">institution</code>,{" "}
                    <code className="font-mono">parent_name</code>,{" "}
                    <code className="font-mono">parent_phone</code>,{" "}
                    <code className="font-mono">emergency_phone</code>.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={downloadTemplateCsv}
                  className="btn-secondary text-xs"
                >
                  <Download size={14} /> Download Template CSV
                </button>
              </div>

              <div>
                <div className="text-sm font-bold text-slate-900 mb-2">
                  Step 2: Select your completed CSV file
                </div>
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#c9d7d0] bg-[#fbfcfb] px-6 py-8 text-center transition hover:border-forest hover:bg-mint-soft/40">
                  <Upload size={24} className="text-forest" />
                  <span className="mt-2 text-sm font-semibold text-slate-800">
                    {fileName || "Click to choose a .csv file"}
                  </span>
                  <span className="mt-1 text-xs text-slate-400">
                    Supports UTF-8 CSV exported from Excel or Google Sheets
                  </span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              {importMsg && (
                <div
                  className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
                    importMsg.type === "ok"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-red-200 bg-red-50 text-red-800"
                  }`}
                >
                  {importMsg.type === "ok" ? (
                    <CheckCircle2 size={16} className="text-emerald-600" />
                  ) : (
                    <AlertCircle size={16} className="text-red-600" />
                  )}
                  {importMsg.text}
                </div>
              )}

              {parsedRows.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Preview ({parsedRows.length} valid rows
                      {skippedCount > 0 ? `, ${skippedCount} skipped` : ""})
                    </div>
                  </div>
                  <div className="max-h-60 overflow-auto rounded-xl border border-[#e3eae6]">
                    <table className="table w-full">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Full Name</th>
                          <th>DOB (Age)</th>
                          <th>Gender</th>
                          <th>Grade</th>
                          <th>Institution</th>
                          <th>Parent</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parsedRows.slice(0, 20).map((r, idx) => (
                          <tr key={idx}>
                            <td className="text-xs text-slate-400">{idx + 1}</td>
                            <td className="font-semibold text-slate-900">{r.full_name}</td>
                            <td>
                              {r.dob} ({calcAge(r.dob)})
                            </td>
                            <td>{r.gender}</td>
                            <td>{r.class_grade}</td>
                            <td>{r.institution}</td>
                            <td>
                              {r.parent_name} · {r.parent_phone}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {parsedRows.length > 20 && (
                      <div className="border-t border-slate-100 bg-slate-50 px-4 py-2 text-center text-xs text-slate-500">
                        Showing first 20 of {parsedRows.length} rows ready to import.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setImportOpen(false)}
              >
                Close
              </button>
              <button
                type="button"
                disabled={!parsedRows.length || importing}
                onClick={runBulkImport}
                className="btn"
              >
                <Upload size={15} />
                {importing
                  ? "Importing..."
                  : `Import ${parsedRows.length || ""} Students`}
              </button>
            </div>
          </div>
        </div>
      )}

      {idCardStudents && (
        <IdCardsModal
          students={idCardStudents}
          teamMap={teamMap}
          title={idCardTitle}
          onClose={() => setIdCardStudents(null)}
        />
      )}

      {examModalOpen && (
        <ExamMarksModal
          onClose={() => setExamModalOpen(false)}
          onSaved={() => setRefreshKey((k) => k + 1)}
        />
      )}

      {girlsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <div className="card my-auto flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Girls Data Collection &amp; Principal Handover
                </h2>
                <p className="text-xs text-slate-500">
                  Girls are collected for data only (not attending this camp) — download and remove after sending
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGirlsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-xs text-purple-950 space-y-1">
                <div className="font-bold">
                  {loadingGirls
                    ? "Loading Girls records..."
                    : `${girlsList.length} Active Girls Data Collection Record${girlsList.length === 1 ? "" : "s"}`}
                </div>
                <p>
                  Girls records are automatically excluded from Arrival Check-In, Dormitories, Teams, Attendance, Exam Halls, Viva Desks, and Campuses.
                </p>
              </div>

              <div className="rounded-xl border border-[#dce4df] bg-[#f8faf9] p-4 space-y-2.5">
                <div className="text-xs font-bold text-slate-900">
                  Step 1 — Download Data for Girls Campus Principal
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={loadingGirls || !girlsList.length}
                    onClick={() =>
                      exportRowsToCsv(
                        girlsList,
                        girlsExportCols,
                        `induccion-girls-data-${new Date().toISOString().slice(0, 10)}.csv`
                      )
                    }
                    className="btn-secondary flex-1 text-xs justify-center"
                  >
                    <Download size={14} /> Download Girls CSV ({girlsList.length})
                  </button>
                  <button
                    type="button"
                    disabled={loadingGirls || !girlsList.length}
                    onClick={() =>
                      exportRowsToPdf(girlsList, girlsExportCols, {
                        title: "GIRLS DATA COLLECTION — FOR GIRLS CAMPUS PRINCIPAL",
                        subtitle: `INDUCCION 5.0 · ${girlsList.length} Registered Girls Records`,
                        filename: `induccion-girls-data-${new Date().toISOString().slice(0, 10)}.pdf`,
                      })
                    }
                    className="btn flex-1 text-xs justify-center"
                  >
                    <FileText size={14} /> Download Girls PDF ({girlsList.length})
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-red-200 bg-red-50/70 p-4 space-y-3">
                <div className="text-xs font-bold text-red-900">
                  Step 2 — Remove Girls Data After Sending to Girls Campus Principal
                </div>
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-red-900">
                  <input
                    type="checkbox"
                    checked={girlsExportConfirmed}
                    onChange={(e) => setGirlsExportConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-red-300 accent-red-600"
                  />
                  <span>
                    I confirm I have downloaded and forwarded the Girls data to the Girls Campus Principal.
                  </span>
                </label>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!girlsExportConfirmed || removingGirls || !girlsList.length}
                    onClick={() => handleGirlsHandoverRemoval("archive")}
                    className="btn-secondary flex-1 text-xs justify-center border-amber-300 text-amber-900 hover:bg-amber-50 disabled:opacity-50"
                  >
                    <Archive size={14} />
                    {removingGirls ? "Working..." : `Archive All Girls (${girlsList.length})`}
                  </button>
                  <button
                    type="button"
                    disabled={!girlsExportConfirmed || removingGirls || !girlsList.length}
                    onClick={() => handleGirlsHandoverRemoval("delete")}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    <Trash2 size={14} />
                    {removingGirls ? "Removing..." : `Delete All Girls (${girlsList.length})`}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 justify-end border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setGirlsModalOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {archiveConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <Archive size={20} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Archive Not-Arrived Students
                </h3>
                <p className="text-xs text-slate-500">
                  Move all active students not marked Arrived to Archive
                </p>
              </div>
            </div>
            <p className="text-sm text-slate-600">
              Archived students are hidden from active Attendance &amp; Counter lists
              but can be viewed or restored anytime using the{" "}
              <strong>Archive State</strong> filter.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setArchiveConfirmOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={archiving}
                onClick={archiveAllNotArrived}
                className="btn"
              >
                <Archive size={15} />
                {archiving ? "Archiving..." : "Archive Not Arrived"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Publish Results & Eligibility Modal */}
      {publishOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={submitPublishResults}
            className="card my-auto flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Publish Results &amp; Eligibility
                </h2>
                <p className="text-xs text-slate-500">
                  Target: <strong>{publishTargetLabel}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {[
                  { key: "publish" as const, label: "Publish to Parent Portal" },
                  { key: "unpublish" as const, label: "Unpublish / Hide Result" },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setPubAction(opt.key)}
                    className={`rounded-xl border py-2.5 text-xs font-bold transition ${
                      pubAction === opt.key
                        ? "border-forest bg-mint-soft text-forest"
                        : "border-[#dce4df] bg-white text-slate-600"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {pubAction === "publish" && (
                <>
                  <label className="block text-xs font-semibold text-slate-700">
                    Admission / Eligibility Status
                    <select
                      className="input mt-1.5"
                      value={pubEligibility}
                      onChange={(e) => setPubEligibility(e.target.value)}
                    >
                      <option value="eligible">Eligible / Selected</option>
                      <option value="waitlisted">Waitlisted</option>
                      <option value="not_eligible">Not Eligible</option>
                      <option value="pending">Pending Review</option>
                    </select>
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Official Remarks / Next Steps (optional)
                    <textarea
                      rows={2}
                      className="input mt-1.5"
                      value={pubRemarks}
                      onChange={(e) => setPubRemarks(e.target.value)}
                      placeholder="e.g. Report to Admissions Office on Dec 28 with certificates."
                    />
                  </label>
                </>
              )}
            </div>

            <div className="flex shrink-0 justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setPublishOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingPublish} className="btn">
                {savingPublish
                  ? "Saving..."
                  : pubAction === "publish"
                  ? `Publish (${publishTargetIds.length})`
                  : `Unpublish (${publishTargetIds.length})`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Student & Parent Notices Modal */}
      {noticeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Student &amp; Parent Notices
                </h2>
                <p className="text-xs text-slate-500">
                  Send notices to selected students or broadcast to all students in the Parent Portal
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNoticeOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <form onSubmit={submitStudentNotice} className="space-y-3 rounded-2xl border border-[#dce4df] bg-[#f8faf9] p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Audience Target
                    <select
                      className="input mt-1"
                      value={noticeScope}
                      onChange={(e) => setNoticeScope(e.target.value as any)}
                    >
                      <option value="all">All Students &amp; Parents</option>
                      <option value="selected" disabled={!noticeTargetIds.length}>
                        Selected Students Only ({noticeTargetIds.length})
                      </option>
                    </select>
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Priority
                    <select
                      className="input mt-1"
                      value={noticePriority}
                      onChange={(e) => setNoticePriority(e.target.value as any)}
                    >
                      <option value="normal">Normal</option>
                      <option value="important">Important</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </label>
                </div>

                <label className="block text-xs font-semibold text-slate-700">
                  Notice Title <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1"
                    value={noticeTitle}
                    onChange={(e) => setNoticeTitle(e.target.value)}
                    placeholder="e.g. Camp Dispersal & Reporting Instructions"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Message <span className="text-red-500">*</span>
                  <textarea
                    required
                    rows={3}
                    className="input mt-1"
                    value={noticeBody}
                    onChange={(e) => setNoticeBody(e.target.value)}
                    placeholder="Write details visible inside the Parent & Student Portal..."
                  />
                </label>

                <div className="flex justify-end">
                  <button type="submit" disabled={savingNotice} className="btn text-xs">
                    <Send size={13} />
                    {savingNotice
                      ? "Sending..."
                      : noticeScope === "all"
                      ? "Broadcast to All Students"
                      : `Send to ${noticeTargetIds.length} Selected`}
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Sent Notices History ({noticesHistory.length})
                </div>
                {noticesHistory.map((n) => (
                  <div
                    key={n.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-[#e8eeea] bg-white p-3.5 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900">{n.title}</span>
                        <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[10px] font-bold text-forest">
                          {n.target_scope === "all"
                            ? "All Students"
                            : `${(n.target_student_ids || []).length} Selected`}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                          {n.priority}
                        </span>
                      </div>
                      <p className="text-slate-600">{n.body}</p>
                      <div className="text-[10px] font-mono text-slate-400">
                        {formatIstDateTime12h(n.created_at)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteStudentNotice(n.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 shrink-0"
                      title="Delete notice"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                {!noticesHistory.length && (
                  <div className="py-6 text-center text-xs text-slate-400">
                    No notices sent yet.
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 bg-[#f9fbfa] px-6 py-3.5">
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => setNoticeOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {certModalData && (
        <CertificatesModal
          initialStudents={
            certModalData.selected.length ? certModalData.selected : certModalData.filtered
          }
          allFilteredStudents={certModalData.filtered}
          selectedStudents={certModalData.selected}
          teamMap={certTeamMap}
          onClose={() => setCertModalData(null)}
        />
      )}
    </>
  );
}
