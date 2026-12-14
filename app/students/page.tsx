"use client";

import { useEffect, useMemo, useState } from "react";
import ModulePage, { type ModuleColumn, type ModuleField } from "@/components/ModulePage";
import { supabase } from "@/lib/supabase";
import { Upload, Download, X, CheckCircle2, AlertCircle, FileSpreadsheet } from "lucide-react";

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

function downloadTemplateCsv() {
  const headers = [
    "registration_no",
    "full_name",
    "dob",
    "gender",
    "class_grade",
    "institution",
    "district",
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
  const [teams, setTeams] = useState<{ id: string; name: string; code: string }[]>([]);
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

  useEffect(() => {
    supabase
      .from("teams")
      .select("id,name,code")
      .order("code")
      .then(({ data }) => setTeams(data || []));
  }, []);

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

  const columns: ModuleColumn[] = [
    { key: "registration_no", label: "Registration ID" },
    { key: "full_name", label: "Student Name" },
    { key: "dob", label: "Date of Birth", defaultVisible: false },
    { key: "gender", label: "Gender", defaultVisible: false },
    { key: "class_grade", label: "Grade" },
    { key: "institution", label: "Institution", defaultVisible: false },
    { key: "district", label: "District" },
    { key: "address", label: "Address", defaultVisible: false },
    { key: "parent_name", label: "Guardian Name", defaultVisible: false },
    { key: "parent_phone", label: "Guardian Phone" },
    { key: "emergency_phone", label: "Emergency Contact", defaultVisible: false },
    {
      key: "team_id",
      label: "Team",
      format: (v) => (v ? teamMap.get(v) || v : ""),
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

  return (
    <>
      <ModulePage
        title="Student Management"
        description="Customize full registration records, bulk import CSV, assign teams, and export CSV or PDF."
        table="students"
        moduleKey="students"
        columns={columns}
        fields={fields}
        refreshKey={refreshKey}
        statusFilterKey="status"
        statusFilterOptions={["pending", "verified", "approved", "waitlisted", "cancelled"]}
        headerExtras={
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
        }
      />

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
              {/* Template Download Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dce6e0] bg-[#f7faf8] p-4">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Step 1: Download the CSV template
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Leave <code className="font-mono">registration_no</code> empty to
                    auto-generate <code className="font-mono">IND26-xxxxx</code> IDs. Use
                    team codes like <code className="font-mono">T01</code>–
                    <code className="font-mono">T06</code>.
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

              {/* File Picker */}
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

              {/* Preview Table */}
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
                          <th>Grade</th>
                          <th>District</th>
                          <th>Guardian Phone</th>
                          <th>Team</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parsedRows.slice(0, 20).map((r, idx) => (
                          <tr key={idx}>
                            <td className="text-xs text-slate-400">{idx + 1}</td>
                            <td className="font-semibold text-slate-900">{r.full_name}</td>
                            <td>{r.class_grade || "—"}</td>
                            <td>{r.district || "—"}</td>
                            <td>{r.parent_phone || "—"}</td>
                            <td>{r.team_id ? teamMap.get(r.team_id) || "Assigned" : "—"}</td>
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
