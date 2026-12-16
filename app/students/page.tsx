"use client";

import { useEffect, useMemo, useState } from "react";
import ModulePage, { type ModuleColumn, type ModuleField } from "@/components/ModulePage";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import {
  Upload,
  Download,
  X,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Clock,
  Lock,
} from "lucide-react";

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
  registration_no: "registration_no",
  registration_id: "registration_no",
  reg_no: "registration_no",
  full_name: "full_name",
  student_name: "full_name",
  name: "full_name",
  dob: "dob",
  date_of_birth: "dob",
  gender: "gender",
  class_grade: "class_grade",
  grade: "class_grade",
  class: "class_grade",
  institution: "institution",
  school: "institution",
  district: "district",
  division: "division",
  zone: "zone",
  address: "address",
  parent_name: "parent_name",
  guardian_name: "parent_name",
  guardian: "parent_name",
  parent_phone: "parent_phone",
  guardian_phone: "parent_phone",
  parent_mobile: "parent_phone",
  phone: "parent_phone",
  emergency_phone: "emergency_phone",
  emergency_contact: "emergency_phone",
  team_code: "team_code",
  team: "team_code",
  team_id: "team_id",
  status: "status",
};

const VALID_STATUSES = new Set([
  "pending",
  "verified",
  "approved",
  "waitlisted",
  "cancelled",
]);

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
    "registration_no",
    "full_name",
    "dob",
    "gender",
    "class_grade",
    "institution",
    "district",
    "division",
    "zone",
    "address",
    "parent_name",
    "parent_phone",
    "emergency_phone",
    "team_code",
    "status",
  ];
  const sample = [
    "",
    "Muhammad Ali",
    "2012-05-14",
    "Male",
    "9",
    "Thaiba Garden School",
    "Malappuram",
    "Katihar Division",
    "Zone A",
    '"Main Street, Malappuram"',
    "Abdul Rahman",
    "9876543210",
    "9876543211",
    "T01",
    "pending",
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
  const isDivHead = profile?.role === "divisional_head";
  const isSubUser = profile?.role === "sub_user";

  const [teams, setTeams] = useState<{ id: string; name: string; code: string }[]>([]);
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

  const teamLookup = useMemo(() => {
    const map = new Map<string, string>();
    teams.forEach((t) => {
      map.set(t.code.toLowerCase(), t.id);
      map.set(t.name.toLowerCase(), t.id);
      map.set(t.id.toLowerCase(), t.id);
    });
    return map;
  }, [teams]);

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

    if (!mappedHeaders.includes("full_name")) {
      setParsedRows([]);
      setImportMsg({
        type: "err",
        text: 'CSV header must include a "full_name" (or "Student Name") column. Download the template CSV for reference.',
      });
      return;
    }

    const ready: Record<string, any>[] = [];
    let skipped = 0;

    for (let i = 1; i < matrix.length; i++) {
      const cells = matrix[i];
      const obj: Record<string, any> = {};
      mappedHeaders.forEach((key, idx) => {
        const val = (cells[idx] ?? "").trim();
        if (val !== "") obj[key] = val;
      });

      if (!obj.full_name) {
        skipped++;
        continue;
      }

      if (obj.team_code) {
        const resolved = teamLookup.get(String(obj.team_code).toLowerCase());
        if (resolved) obj.team_id = resolved;
        delete obj.team_code;
      } else if (obj.team_id) {
        const resolved = teamLookup.get(String(obj.team_id).toLowerCase());
        if (resolved) obj.team_id = resolved;
        else delete obj.team_id;
      }

      if ((isDivHead || isSubUser) && profile?.division) {
        obj.division = profile.division;
      }
      if (isSubUser && profile?.zone) {
        obj.zone = profile.zone;
      }
      if (profile?.id) {
        obj.registered_by = profile.id;
      }

      if (obj.status) {
        const st = String(obj.status).toLowerCase();
        obj.status = VALID_STATUSES.has(st) ? st : "pending";
      } else {
        obj.status = "pending";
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

  // If outside the Admin-configured Student Access Time Window, block all student views & actions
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
    { key: "full_name", label: "Student Name" },
    { key: "division", label: "Division" },
    { key: "zone", label: "Zone" },
    { key: "dob", label: "Date of Birth", defaultVisible: false },
    { key: "gender", label: "Gender", defaultVisible: false },
    { key: "class_grade", label: "Grade" },
    { key: "institution", label: "Institution", defaultVisible: false },
    { key: "district", label: "District", defaultVisible: false },
    { key: "address", label: "Address", defaultVisible: false },
    { key: "parent_name", label: "Guardian Name", defaultVisible: false },
    { key: "parent_phone", label: "Guardian Phone" },
    { key: "emergency_phone", label: "Emergency Contact", defaultVisible: false },
    {
      key: "team_id",
      label: "Team",
      defaultVisible: false,
      format: (v) => (v ? teamMap.get(v) || v : ""),
    },
    {
      key: "registered_by",
      label: "Registered By",
      defaultVisible: false,
      format: (v) => (v ? registrarNames.get(v) || v : ""),
    },
    { key: "status", label: "Status" },
  ];

  const fields: ModuleField[] = [
    {
      key: "registration_no",
      label: "Registration ID (leave blank to auto-generate)",
      placeholder: "e.g. IND26-00001",
    },
    { key: "full_name", label: "Student full name", required: true },
    {
      key: "division",
      label: "Division",
      disabled: (isDivHead || isSubUser) && Boolean(profile?.division),
      placeholder: "e.g. Katihar Division",
    },
    {
      key: "zone",
      label: "Zone",
      disabled: isSubUser && Boolean(profile?.zone),
      placeholder: "e.g. Zone A",
    },
    { key: "dob", label: "Date of birth", type: "date" },
    {
      key: "gender",
      label: "Gender",
      type: "select",
      options: [
        { value: "Male", label: "Male" },
        { value: "Female", label: "Female" },
        { value: "Other", label: "Other" },
      ],
    },
    { key: "class_grade", label: "Class / grade" },
    { key: "institution", label: "Current institution" },
    { key: "district", label: "District" },
    { key: "parent_name", label: "Parent / guardian name" },
    { key: "parent_phone", label: "Parent mobile", required: true },
    { key: "emergency_phone", label: "Emergency contact" },
    {
      key: "team_id",
      label: "Assigned team",
      type: "select",
      options: teams.map((t) => ({ value: t.id, label: `${t.code} — ${t.name}` })),
    },
    {
      key: "status",
      label: "Registration status",
      type: "select",
      options: [
        { value: "pending", label: "Pending" },
        { value: "verified", label: "Verified" },
        { value: "approved", label: "Approved" },
        { value: "waitlisted", label: "Waitlisted" },
        { value: "cancelled", label: "Cancelled" },
      ],
    },
    { key: "address", label: "Full address", type: "textarea" },
  ];

  const defaultFormValues = {
    division: profile?.division || "",
    zone: profile?.zone || "",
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

  return (
    <>
      <ModulePage
        title="Student Management"
        description={
          isDivHead
            ? `Register and manage students in ${profile?.division || "your division"}.`
            : isSubUser
            ? `Register and manage students in ${profile?.zone || "your zone"} (${
                profile?.division || "assigned division"
              }).`
            : "Customize full registration records, bulk import CSV, manage division/zone intake, and export CSV or PDF."
        }
        table="students"
        moduleKey="students"
        columns={columns}
        fields={fields}
        refreshKey={refreshKey}
        defaultFormValues={defaultFormValues}
        bannerExtra={bannerExtra}
        statusFilterKey="status"
        statusFilterOptions={["pending", "verified", "approved", "waitlisted", "cancelled"]}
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
                    Upload a CSV file to create multiple student records at once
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
                    Leave <code className="font-mono">registration_no</code> empty to
                    auto-generate <code className="font-mono">IND26-xxxxx</code> IDs.
                    Includes <code className="font-mono">division</code> and{" "}
                    <code className="font-mono">zone</code> columns.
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
                          <th>Division</th>
                          <th>Zone</th>
                          <th>Guardian Phone</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parsedRows.slice(0, 20).map((r, idx) => (
                          <tr key={idx}>
                            <td className="text-xs text-slate-400">{idx + 1}</td>
                            <td className="font-semibold text-slate-900">{r.full_name}</td>
                            <td>{r.division || "—"}</td>
                            <td>{r.zone || "—"}</td>
                            <td>{r.parent_phone || "—"}</td>
                            <td className="capitalize">{r.status}</td>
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
    </>
  );
}
