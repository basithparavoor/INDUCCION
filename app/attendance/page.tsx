"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { exportRowsToCsv, exportRowsToPdf } from "@/lib/export";
import {
  ClipboardCheck,
  QrCode,
  Search,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Download,
  FileText,
  Trash2,
  X,
} from "lucide-react";

const presets = [
  "General attendance",
  "Morning Assembly",
  "Afternoon Session",
  "Evening Reflection",
];

export default function Attendance() {
  const { can } = useAuth();
  const canEdit = can("attendance", "edit");
  const canDelete = can("attendance", "delete");
  const canExport = can("attendance", "export");

  const [students, setStudents] = useState<any[]>([]);
  const [session, setSession] = useState("General attendance");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [qr, setQr] = useState("");
  const [search, setSearch] = useState("");
  const [attStatusFilter, setAttStatusFilter] = useState("all");
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [genderFilter, setGenderFilter] = useState("all");

  useEffect(() => {
    supabase
      .from("students")
      .select("id,full_name,registration_no,gender,division,zone")
      .order("full_name")
      .then(({ data }) => setStudents(data || []));
  }, []);

  const loadSessionStatus = () => {
    const label = session.trim() || "General attendance";
    supabase
      .from("attendance_records")
      .select("student_id,status")
      .eq("session_label", label)
      .eq("attendance_date", date)
      .then(({ data }) => {
        const map: Record<string, string> = {};
        (data || []).forEach((row) => {
          map[row.student_id] = row.status;
        });
        setStatus(map);
      });
  };

  useEffect(() => {
    loadSessionStatus();
  }, [session, date]);

  const mark = async (id: string, value: string, studentName?: string) => {
    setStatus((s) => ({ ...s, [id]: value }));
    const { data: user } = await supabase.auth.getUser();
    const { error } = await supabase.from("attendance_records").upsert(
      {
        student_id: id,
        session_label: session.trim() || "General attendance",
        attendance_date: date,
        status: value,
        marked_by: user.user?.id,
      },
      { onConflict: "student_id,session_label,attendance_date" }
    );
    if (error) {
      setFeedback({ type: "err", text: error.message });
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
    const { error } = await supabase
      .from("attendance_records")
      .delete()
      .eq("student_id", id)
      .eq("session_label", session.trim() || "General attendance")
      .eq("attendance_date", date);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setStatus((s) => {
        const next = { ...s };
        delete next[id];
        return next;
      });
      setFeedback({ type: "ok", text: `Cleared mark for ${studentName}.` });
    }
  };

  const scan = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = qr.trim();
    if (!code) return;
    const s = students.find(
      (x) =>
        x.registration_no?.toLowerCase() === code.toLowerCase() || x.id === code
    );
    if (!s) {
      setFeedback({
        type: "err",
        text: `No student found for registration ID "${code}".`,
      });
      return;
    }
    await mark(s.id, "present", s.full_name);
    setQr("");
  };

  const counts = Object.values(status).reduce(
    (acc, v) => {
      if (v in acc) acc[v as keyof typeof acc] += 1;
      return acc;
    },
    { present: 0, absent: 0, late: 0, excused: 0 }
  );

  const divisionOptions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.division) set.add(s.division);
    });
    return Array.from(set).sort();
  }, [students]);

  const filtered = students.filter((s) => {
    if (divisionFilter !== "all" && (s.division || "") !== divisionFilter) return false;
    if (genderFilter !== "all" && (s.gender || "").toUpperCase() !== genderFilter) return false;
    const curStatus = status[s.id] || "unmarked";
    if (attStatusFilter !== "all" && curStatus !== attStatusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.full_name?.toLowerCase().includes(q) ||
      s.registration_no?.toLowerCase().includes(q) ||
      s.division?.toLowerCase().includes(q) ||
      s.zone?.toLowerCase().includes(q)
    );
  });

  const exportRows = filtered.map((s) => ({
    registration_no: s.registration_no || "—",
    full_name: s.full_name,
    attendance_date: date,
    session_label: session.trim() || "General attendance",
    status: status[s.id] || "unmarked",
  }));

  const exportCols = [
    { key: "registration_no", label: "Registration ID" },
    { key: "full_name", label: "Student Name" },
    { key: "attendance_date", label: "Date" },
    { key: "session_label", label: "Session" },
    { key: "status", label: "Status" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Camp Operations
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            Attendance Desk
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Scan student QR codes, mark session attendance, and export CSV/PDF logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <button
                onClick={() =>
                  exportRowsToCsv(
                    exportRows,
                    exportCols,
                    `induccion-attendance-${date}.csv`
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
                    subtitle: `Session: ${session || "General attendance"} · Date: ${date}`,
                    filename: `induccion-attendance-${date}.pdf`,
                  })
                }
                disabled={!exportRows.length}
                className="btn-secondary"
              >
                <FileText size={15} /> PDF
              </button>
            </>
          )}
          <div className="inline-flex items-center gap-2 rounded-xl border border-[#dce6e0] bg-white px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm">
            <Calendar size={14} className="text-gold" />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="bg-transparent font-mono text-slate-900 outline-none"
            />
          </div>
        </div>
      </div>

      {/* Live Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: "Total Students", val: students.length, cls: "text-slate-900" },
          { label: "Present", val: counts.present, cls: "text-emerald-700" },
          { label: "Absent", val: counts.absent, cls: "text-red-700" },
          { label: "Late", val: counts.late, cls: "text-amber-700" },
          { label: "Excused", val: counts.excused, cls: "text-sky-700" },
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

      {/* Scanner & Session Cards */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card p-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-forest">
              <QrCode size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                QR / Registration Scanner
              </h2>
              <p className="text-xs text-slate-500">
                Scan barcode/QR or type registration ID (e.g. IND26-00001)
              </p>
            </div>
          </div>
          <form onSubmit={scan} className="mt-4 flex gap-2.5">
            <input
              className="input font-mono"
              value={qr}
              onChange={(e) => setQr(e.target.value)}
              placeholder="IND26-00001"
              disabled={!canEdit}
            />
            <button disabled={!canEdit} className="btn whitespace-nowrap">
              Mark present
            </button>
          </form>
        </div>

        <div className="card p-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
              <ClipboardCheck size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Active Session</h2>
              <p className="text-xs text-slate-500">
                Each mark is saved under this session label for {date}
              </p>
            </div>
          </div>
          <input
            className="input mt-4"
            value={session}
            onChange={(e) => setSession(e.target.value)}
            placeholder="e.g. Day 1 – Orientation"
          />
          <div className="mt-3 flex flex-wrap gap-1.5">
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
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 size={16} className="text-emerald-600" />
          ) : (
            <AlertCircle size={16} className="text-red-600" />
          )}
          {feedback.text}
        </div>
      )}

      {/* Register Table */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-5 py-3.5">
          <div className="font-bold text-sm text-slate-900">
            Student attendance register{" "}
            <span className="ml-1 font-normal text-slate-400">
              ({filtered.length} students)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5">
              <Search size={14} className="text-slate-400" />
              <input
                className="bg-transparent text-xs outline-none placeholder:text-slate-400"
                placeholder="Filter student or ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              value={attStatusFilter}
              onChange={(e) => setAttStatusFilter(e.target.value)}
              className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="unmarked">Unmarked</option>
              <option value="present">Present</option>
              <option value="absent">Absent</option>
              <option value="late">Late</option>
              <option value="excused">Excused</option>
            </select>

            {divisionOptions.length > 1 && (
              <select
                value={divisionFilter}
                onChange={(e) => setDivisionFilter(e.target.value)}
                className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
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
              className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
            >
              <option value="all">All Genders</option>
              <option value="MALE">MALE</option>
              <option value="FEMALE">FEMALE</option>
            </select>

            {(search || attStatusFilter !== "all" || divisionFilter !== "all" || genderFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setAttStatusFilter("all");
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

        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-[#eef2ef]">
          {filtered.map((s) => (
            <div key={s.id} className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-slate-900 truncate">
                    {s.full_name}
                  </div>
                  <span className="mt-1 inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                    {s.registration_no || "—"}
                  </span>
                </div>
                {status[s.id] && canDelete && (
                  <button
                    title="Clear mark"
                    onClick={() => clearMark(s.id, s.full_name)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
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
                    disabled={!canEdit}
                    onClick={() => mark(s.id, opt.key, s.full_name)}
                    className={`rounded-xl py-2 text-xs font-semibold transition disabled:opacity-50 ${
                      status[s.id] === opt.key ? opt.active : opt.idle
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {!filtered.length && (
            <p className="p-10 text-center text-sm text-slate-400">
              {students.length
                ? "No students match your filter."
                : "Add students first to begin attendance."}
            </p>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>Student</th>
                <th>Registration ID</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id}>
                  <td className="font-semibold text-slate-900">{s.full_name}</td>
                  <td>
                    <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-700">
                      {s.registration_no || "—"}
                    </span>
                  </td>
                  <td>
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
                          disabled={!canEdit}
                          onClick={() => mark(s.id, opt.key, s.full_name)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                            status[s.id] === opt.key ? opt.active : opt.idle
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                      {status[s.id] && canDelete && (
                        <button
                          title="Clear mark"
                          onClick={() => clearMark(s.id, s.full_name)}
                          className="ml-1 rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length && (
            <p className="p-10 text-center text-sm text-slate-400">
              {students.length
                ? "No students match your filter."
                : "Add students first to begin attendance."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
