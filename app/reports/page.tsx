"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import {
  Download,
  FileSpreadsheet,
  FileText,
  Package,
  Users,
  MapPin,
  CalendarDays,
  BriefcaseBusiness,
  ClipboardCheck,
} from "lucide-react";

export default function Reports() {
  const [students, setStudents] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      supabase
        .from("students")
        .select(
          "registration_no,full_name,gender,class_grade,institution,district,parent_name,parent_phone,emergency_phone,status"
        )
        .order("full_name"),
      supabase
        .from("inventory_items")
        .select("category,item_name,quantity_required,quantity_available,status,notes")
        .order("category"),
      supabase
        .from("sessions")
        .select("session_date,start_time,end_time,title,venue,lead_name")
        .order("session_date"),
      supabase
        .from("staff_assignments")
        .select("staff_name,department,duty,venue,shift")
        .order("staff_name"),
      supabase
        .from("attendance_records")
        .select("attendance_date,session_label,status,students(registration_no,full_name)")
        .order("attendance_date", { ascending: false })
        .limit(500),
    ]).then(([s, i, sess, st, att]) => {
      setStudents(s.data || []);
      setInventory(i.data || []);
      setSessions(sess.data || []);
      setStaff(st.data || []);
      setAttendance(
        (att.data || []).map((a: any) => ({
          attendance_date: a.attendance_date,
          session_label: a.session_label,
          registration_no: a.students?.registration_no || "—",
          full_name: a.students?.full_name || "—",
          status: a.status,
        }))
      );
      setLoading(false);
    });
  }, []);

  const approvedCount = students.filter((s) =>
    ["approved", "verified"].includes((s.status || "").toLowerCase())
  ).length;
  const districts = new Set(students.map((s) => s.district).filter(Boolean)).size;

  const studentCols: ExportColumn[] = [
    { key: "registration_no", label: "Registration ID" },
    { key: "full_name", label: "Full Name" },
    { key: "class_grade", label: "Grade" },
    { key: "institution", label: "Institution" },
    { key: "district", label: "District" },
    { key: "parent_name", label: "Guardian" },
    { key: "parent_phone", label: "Guardian Phone" },
    { key: "status", label: "Status" },
  ];

  const inventoryCols: ExportColumn[] = [
    { key: "category", label: "Category" },
    { key: "item_name", label: "Item" },
    { key: "quantity_required", label: "Required" },
    { key: "quantity_available", label: "Available" },
    { key: "status", label: "Status" },
    { key: "notes", label: "Notes" },
  ];

  const sessionCols: ExportColumn[] = [
    { key: "session_date", label: "Date" },
    { key: "start_time", label: "Start" },
    { key: "end_time", label: "End" },
    { key: "title", label: "Session" },
    { key: "venue", label: "Venue" },
    { key: "lead_name", label: "Lead" },
  ];

  const staffCols: ExportColumn[] = [
    { key: "staff_name", label: "Staff Member" },
    { key: "department", label: "Department" },
    { key: "duty", label: "Duty" },
    { key: "venue", label: "Venue" },
    { key: "shift", label: "Shift" },
  ];

  const attendanceCols: ExportColumn[] = [
    { key: "attendance_date", label: "Date" },
    { key: "session_label", label: "Session" },
    { key: "registration_no", label: "Registration ID" },
    { key: "full_name", label: "Student" },
    { key: "status", label: "Status" },
  ];

  const exports = [
    {
      title: "Student Registration Report",
      desc: `Full student roster, guardian contacts, districts, and approval status (${students.length} records).`,
      icon: FileSpreadsheet,
      accent: "bg-mint-soft text-forest",
      rows: students,
      cols: studentCols,
      base: "induccion-students-report",
    },
    {
      title: "Attendance Log Report",
      desc: `Session-by-session student attendance history (${attendance.length} records).`,
      icon: ClipboardCheck,
      accent: "bg-emerald-50 text-emerald-700",
      rows: attendance,
      cols: attendanceCols,
      base: "induccion-attendance-report",
    },
    {
      title: "Inventory & Procurement Report",
      desc: `Stock required vs available and purchasing status (${inventory.length} items).`,
      icon: Package,
      accent: "bg-amber-50 text-amber-800",
      rows: inventory,
      cols: inventoryCols,
      base: "induccion-inventory-report",
    },
    {
      title: "Programme Schedule Report",
      desc: `Camp sessions, timings, venues, and leads (${sessions.length} sessions).`,
      icon: CalendarDays,
      accent: "bg-sky-50 text-sky-800",
      rows: sessions,
      cols: sessionCols,
      base: "induccion-schedule-report",
    },
    {
      title: "Staff & Duty Roster Report",
      desc: `Department duty assignments, venues, and shifts (${staff.length} assignments).`,
      icon: BriefcaseBusiness,
      accent: "bg-purple-50 text-purple-800",
      rows: staff,
      cols: staffCols,
      base: "induccion-staff-report",
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
          Camp Operations
        </div>
        <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
          Reports & Exports
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Export clean CSV spreadsheets and formatted institutional PDF reports.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-5 flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-mint-soft text-forest">
            <Users size={20} />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Total Students
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {loading ? "—" : students.length}
            </div>
          </div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <FileSpreadsheet size={20} />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Verified / Approved
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {loading ? "—" : approvedCount}
            </div>
          </div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
            <MapPin size={20} />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Districts Represented
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {loading ? "—" : districts}
            </div>
          </div>
        </div>
      </div>

      {/* Export Grid */}
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {exports.map((ex) => {
          const Icon = ex.icon;
          return (
            <div key={ex.base} className="card card-hover p-6 flex flex-col justify-between">
              <div>
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl ${ex.accent}`}
                >
                  <Icon size={20} />
                </div>
                <h2 className="mt-4 text-base font-bold text-slate-900">{ex.title}</h2>
                <p className="mt-1 text-sm text-slate-500">{ex.desc}</p>
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  onClick={() => exportRowsToCsv(ex.rows, ex.cols, `${ex.base}.csv`)}
                  disabled={!ex.rows.length}
                  className="btn flex-1 text-xs"
                >
                  <Download size={14} /> CSV
                </button>
                <button
                  onClick={() =>
                    exportRowsToPdf(ex.rows, ex.cols, {
                      title: ex.title,
                      filename: `${ex.base}.pdf`,
                    })
                  }
                  disabled={!ex.rows.length}
                  className="btn-secondary flex-1 text-xs"
                >
                  <FileText size={14} /> PDF
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Preview Table */}
      <div className="card overflow-hidden">
        <div className="border-b border-[#e8eeea] px-6 py-4">
          <h3 className="text-sm font-bold text-slate-900">Student export preview</h3>
          <p className="text-xs text-slate-500">
            Showing up to the first 10 records from the student export dataset
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>ID</th>
                <th>Full Name</th>
                <th>Grade</th>
                <th>District</th>
                <th>Guardian</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {students.slice(0, 10).map((s, idx) => (
                <tr key={s.registration_no || idx}>
                  <td>
                    <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-700">
                      {s.registration_no || "—"}
                    </span>
                  </td>
                  <td className="font-semibold text-slate-900">{s.full_name}</td>
                  <td>{s.class_grade || "—"}</td>
                  <td>{s.district || "—"}</td>
                  <td>{s.parent_name || s.parent_phone || "—"}</td>
                  <td className="capitalize">{s.status}</td>
                </tr>
              ))}
              {!students.length && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-400">
                    {loading ? "Loading report data..." : "No student records yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
