"use client";

import { useEffect, useMemo, useState } from "react";
import ModulePage, {
  type ModuleColumn,
  type ModuleField,
  type ModuleFilter,
} from "@/components/ModulePage";
import { IdCardsModal, exportStudentFormsPdf } from "@/components/StudentIdCard";
import { ExamMarksModal } from "@/components/ExamMarksModal";
import { StudentTimelinePanel } from "@/components/StudentTimelinePanel";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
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

function normalizeGrade(val: string): string {
  const v = val.trim().toUpperCase();
  if (v === "7" || v === "7TH") return "7TH";
  if (v === "8" || v === "8TH") return "8TH";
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
  const { profile, campWindow, isStudentWindowOpen, refresh } = useAuth();
  const isSuperAdmin = profile?.role === "super_admin";
  const isCentralAdmin = [
    "super_admin",
    "camp_director",
    "camp_coordinator",
  ].includes(profile?.role);
  const isDivHead = profile?.role === "divisional_head";
  const isSubUser = profile?.role === "sub_user";

  const [teams, setTeams] = useState<{ id: string; name: string; code: string }[]>([]);
  const [dorms, setDorms] = useState<{ id: string; room_name: string }[]>([]);
  const [registrarNames, setRegistrarNames] = useState<Map<string, string>>(new Map());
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
  const [winEnabled, setWinEnabled] = useState(false);
  const [winStartDate, setWinStartDate] = useState("");
  const [winStartTime, setWinStartTime] = useState("09:00");
  const [winEndDate, setWinEndDate] = useState("");
  const [winEndTime, setWinEndTime] = useState("18:00");
  const [winScope, setWinScope] = useState("all_non_admin");
  const [winNote, setWinNote] = useState("");
  const [savingWin, setSavingWin] = useState(false);
  const [winMsg, setWinMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    supabase
      .from("teams")
      .select("id,name,code")
      .order("code")
      .then(({ data }) => setTeams(data || []));

    supabase
      .from("dormitories")
      .select("id,room_name")
      .order("display_order")
      .then(({ data }) => setDorms(data || []));

    supabase
      .from("profiles")
      .select("id,full_name")
      .then(({ data }) => {
        setRegistrarNames(new Map((data || []).map((p: any) => [p.id, p.full_name])));
      });
  }, []);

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

    const { error } = await supabase
      .from("camps")
      .update({
        registration_window_enabled: winEnabled,
        registration_start_at: startIso,
        registration_end_at: endIso,
        registration_window_scope: winScope,
        registration_window_note: winNote.trim() || null,
      })
      .eq("code", "INDUCCION-2026");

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

      if (obj.gender) obj.gender = normalizeGender(obj.gender);
      if (obj.class_grade) obj.class_grade = normalizeGrade(obj.class_grade);

      const hasAllRequired = requiredKeys.every((k) => Boolean(obj[k]));
      const validGender = obj.gender === "MALE" || obj.gender === "FEMALE";
      const validGrade = obj.class_grade === "7TH" || obj.class_grade === "8TH";

      if (!hasAllRequired || !validGender || !validGrade) {
        skipped++;
        continue;
      }

      if (profile?.division) obj.division = profile.division;
      if (profile?.zone) obj.zone = profile.zone;
      if (profile?.id) obj.registered_by = profile.id;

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
      const { error } = await supabase.from("students").insert(chunk);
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
                  {new Date(campWindow.registration_start_at).toLocaleString()}
                </div>
              )}
              {campWindow.registration_end_at && (
                <div>
                  <span className="font-bold">Closes:</span>{" "}
                  {new Date(campWindow.registration_end_at).toLocaleString()}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const columns: ModuleColumn[] = [
    { key: "registration_no", label: "Registration ID" },
    { key: "full_name", label: "Student Full Name" },
    { key: "dob", label: "Date of Birth", defaultVisible: false },
    {
      key: "age_calc",
      label: "Age",
      defaultVisible: false,
      format: (_v, row) => calcAge(row?.dob),
    },
    { key: "gender", label: "Gender" },
    { key: "class_grade", label: "Class / Grade" },
    { key: "institution", label: "Current Institution", defaultVisible: false },
    { key: "parent_name", label: "Parent Name", defaultVisible: false },
    { key: "parent_phone", label: "Parent Mobile" },
    { key: "emergency_phone", label: "Emergency Contact", defaultVisible: false },
    ...(isCentralAdmin
      ? [
          { key: "arrived", label: "Camp Arrival" },
          { key: "dorm_seat_no", label: "Dorm Seat", defaultVisible: true },
          {
            key: "dormitory_id",
            label: "Dormitory Room",
            defaultVisible: false,
            format: (v: any) =>
              dorms.find((d) => d.id === v)?.room_name || (v ? String(v) : ""),
          },
          { key: "exam_status", label: "Entrance Exam", defaultVisible: true },
          {
            key: "is_sick",
            label: "Health Status",
            defaultVisible: false,
            format: (v: any, r: any) =>
              v ? `Sick (${r.sick_reason || "Rest"})` : "Fit / Active",
          },
          { key: "sick_reason", label: "Sick Reason", defaultVisible: false },
          { key: "archived", label: "Archive State", defaultVisible: false },
          { key: "division", label: "Division", defaultVisible: false },
          { key: "zone", label: "Zone", defaultVisible: false },
          {
            key: "team_id",
            label: "Assigned Team",
            defaultVisible: false,
            format: (v: any) => (v ? teamMap.get(v) || v : ""),
          },
          {
            key: "registered_by",
            label: "Registered By",
            defaultVisible: false,
            format: (v: any) => (v ? registrarNames.get(v) || v : ""),
          },
          {
            key: "created_at",
            label: "Registered At",
            defaultVisible: false,
            format: (v: any) => (v ? new Date(v).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : ""),
          },
          {
            key: "updated_at",
            label: "Last Edited At",
            defaultVisible: false,
            format: (v: any) => (v ? new Date(v).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : ""),
          },
          {
            key: "updated_by",
            label: "Last Edited By",
            defaultVisible: false,
            format: (v: any) => (v ? registrarNames.get(v) || v : ""),
          },
          {
            key: "arrived_at",
            label: "Check-In Time",
            defaultVisible: false,
            format: (v: any) => (v ? new Date(v).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : ""),
          },
        ]
      : isDivHead
      ? [
          { key: "zone", label: "Zone" },
          {
            key: "registered_by",
            label: "Registered By",
            format: (v: any) => (v ? registrarNames.get(v) || v : ""),
          },
        ]
      : []),
  ];

  const fields: ModuleField[] = [
    {
      key: "registration_no",
      label: "Registration ID (auto-generated)",
      readOnly: true,
      omitFromPayload: true,
      placeholder: "Auto-generated (IND26-Bxxxx / IND26-Gxxxx)",
    },
    { key: "full_name", label: "Student full name", required: true },
    { key: "dob", label: "Date of birth", type: "date", required: true },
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
      options: [
        { value: "MALE", label: "MALE" },
        { value: "FEMALE", label: "FEMALE" },
      ],
    },
    {
      key: "class_grade",
      label: "To Class / Grade",
      type: "select",
      required: true,
      options: [
        { value: "7TH", label: "7TH" },
        { value: "8TH", label: "8TH" },
      ],
    },
    { key: "institution", label: "Current institution", required: true },
    { key: "parent_name", label: "Parent name", required: true },
    { key: "parent_phone", label: "Parent mobile", required: true },
    { key: "emergency_phone", label: "Emergency contact", required: true },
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
    _value: any,
    nextForm: Record<string, any>
  ) => {
    if (key === "dob" || key === "__init__") {
      return { ...nextForm, age_calc: calcAge(nextForm.dob) };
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
            ? new Date(campWindow.registration_start_at).toLocaleString()
            : "Now"}{" "}
          →{" "}
          {campWindow.registration_end_at
            ? new Date(campWindow.registration_end_at).toLocaleString()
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
      options: [
        { value: "MALE", label: "MALE" },
        { value: "FEMALE", label: "FEMALE" },
        { value: "__missing__", label: "Gender Blank" },
      ],
    },
    {
      key: "class_grade",
      label: "Classes",
      options: [
        { value: "7TH", label: "7TH" },
        { value: "8TH", label: "8TH" },
        { value: "__missing__", label: "Class Blank" },
      ],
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
    reload: () => Promise<void>
  ) => {
    if (!ids.length) return;
    const { error } = await supabase.rpc("mark_student_arrival", {
      target_ids: ids,
      is_arrived: isArrived,
    });
    if (!error) {
      await reload();
    }
  };

  const toggleArchiveIds = async (
    ids: string[],
    isArchived: boolean,
    reload: () => Promise<void>
  ) => {
    if (!ids.length) return;
    const { error } = await supabase.rpc("archive_students", {
      target_ids: ids,
      archive_not_arrived: false,
      is_archived: isArchived,
    });
    if (!error) {
      await reload();
    }
  };

  const archiveAllNotArrived = async () => {
    setArchiving(true);
    const { error } = await supabase.rpc("archive_students", {
      target_ids: null,
      archive_not_arrived: true,
      is_archived: true,
    });
    setArchiving(false);
    setArchiveConfirmOpen(false);
    if (!error) {
      setRefreshKey((k) => k + 1);
    }
  };

  return (
    <>
      <ModulePage
        title="Student Management"
        description={
          isDivHead
            ? `Register students in ${profile?.division || "your division"}. Teams are assigned by Admin at camp.`
            : isSubUser
            ? `Register students in ${profile?.zone || "your zone"} (${
                profile?.division || "assigned division"
              }). Teams are assigned by Admin at camp.`
            : "Student registration records with auto-generated IDs and auto-calculated age. Teams can be assigned at camp."
        }
        table="students"
        moduleKey="students"
        columns={columns}
        fields={fields}
        filters={studentFilters}
        defaultFilterValues={isCentralAdmin ? { archived: "active" } : undefined}
        refreshKey={refreshKey}
        hiddenCreatePayload={hiddenCreatePayload}
        onFieldChange={handleFieldChange}
        onExportSinglePdf={(row) => exportStudentForms([row])}
        renderViewExtra={(row) => (
          <StudentTimelinePanel student={row} userNames={registrarNames} />
        )}
        bannerExtra={bannerExtra}
        renderHeaderWithRows={(filteredRows, selectedRows) => (
          <>
            {isCentralAdmin && (
              <>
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
                      reload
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
            {isCentralAdmin && row.id && (
              <>
                <button
                  type="button"
                  title={
                    row.arrived
                      ? "Arrived at camp (click to undo)"
                      : "Mark Arrived at Camp"
                  }
                  onClick={() => markArrival([row.id], !row.arrived, reload)}
                  className={`rounded-lg p-1.5 transition ${
                    row.arrived
                      ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      : "text-slate-400 hover:bg-mint-soft hover:text-forest"
                  }`}
                >
                  <UserCheck size={15} />
                </button>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveWindowSettings}
            className="card w-full max-w-lg overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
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

            <div className="p-6 space-y-4">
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

            <div className="flex justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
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
                    <code className="font-mono">class_grade</code> (7TH/8TH),{" "}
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
    </>
  );
}
