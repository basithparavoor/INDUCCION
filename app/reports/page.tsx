"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import {
  buildAnalyticsFromStudents,
  studentBelongsToUserScope,
} from "@/lib/permissions";
import { recordMatchesCamp, studentMatchesWing } from "@/lib/campWing";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import { formatDateDmy, formatTime12h } from "@/lib/dateTime";
import {
  Download,
  FileSpreadsheet,
  FileText,
  Users,
  MapPin,
  CalendarDays,
  BriefcaseBusiness,
  ClipboardCheck,
  GraduationCap,
  Search,
  X,
} from "lucide-react";

function calcAge(dob: string | null | undefined): string {
  if (!dob) return "";
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return "";
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age >= 0 ? String(age) : "";
}

export default function Reports() {
  const { profile, can, activeWing, activeCampId, boysCampId } = useAuth();
  const isScoped =
    profile?.role === "divisional_head" || profile?.role === "sub_user";
  const isDivHead = profile?.role === "divisional_head";
  const isSubUser = profile?.role === "sub_user";

  const [students, setStudents] = useState<any[]>([]);
  const [zoneSummary, setZoneSummary] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [zoneFilter, setZoneFilter] = useState("all");
  const [genderFilter, setGenderFilter] = useState("all");
  const [gradeFilter, setGradeFilter] = useState("all");

  useEffect(() => {
    if (!profile) return;

    (async () => {
      setLoading(true);
      const [{ data: s }, { data: subProfs }] = await Promise.all([
        supabase
          .from("students")
          .select(
            "registration_no,full_name,dob,gender,class_grade,institution,division,zone,registered_by,parent_name,parent_phone,emergency_phone,camp_id,archived"
          )
          .order("full_name"),
        isDivHead
          ? supabase
              .from("profiles")
              .select("id,division,parent_user_id")
              .eq("role", "sub_user")
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const myDiv = (profile?.division || "").trim().toLowerCase();
      const subIds = new Set<string>(
        (subProfs || [])
          .filter(
            (su: any) =>
              su.parent_user_id === profile?.id ||
              (myDiv && (su.division || "").trim().toLowerCase() === myDiv)
          )
          .map((su: any) => su.id)
      );

      const scopedRows = (s || []).filter((row: any) => {
        if (!studentBelongsToUserScope(row, profile, subIds)) return false;
        if (!isScoped && !studentMatchesWing(row, activeWing, activeCampId)) {
          return false;
        }
        return true;
      });

      setStudents(
        scopedRows.map((row: any) => ({
          ...row,
          age_calc: calcAge(row.dob),
        }))
      );

      if (isDivHead) {
        const agg = buildAnalyticsFromStudents(scopedRows);
        const zMap = new Map<string, { zone: string; total: number }>();
        agg.forEach((r) => {
          const z = r.zone && r.zone !== "Unassigned" ? r.zone : "Division Direct";
          const cur = zMap.get(z) || { zone: z, total: 0 };
          cur.total += Number(r.total || 0);
          zMap.set(z, cur);
        });
        setZoneSummary(Array.from(zMap.values()));
      } else {
        setZoneSummary([]);
      }

      if (!isScoped) {
        const [sess, st, att] = await Promise.all([
          can("schedule", "view")
            ? supabase
                .from("sessions")
                .select("session_date,start_time,end_time,title,venue,lead_name,camp_id")
                .order("session_date")
            : Promise.resolve({ data: [] }),
          can("staff", "view")
            ? supabase
                .from("staff_assignments")
                .select("staff_name,department,duty,venue,shift,camp_id")
                .order("staff_name")
            : Promise.resolve({ data: [] }),
          can("attendance", "view")
            ? supabase
                .from("attendance_records")
                .select(
                  "attendance_date,session_label,status,students(registration_no,full_name,gender,camp_id)"
                )
                .order("attendance_date", { ascending: false })
                .limit(500)
            : Promise.resolve({ data: [] }),
        ]);

        setSessions(
          ((sess.data as any[]) || []).filter((r) =>
            recordMatchesCamp(r, activeCampId, boysCampId)
          )
        );
        setStaff(
          ((st.data as any[]) || []).filter((r) =>
            recordMatchesCamp(r, activeCampId, boysCampId)
          )
        );
        setAttendance(
          ((att.data as any[]) || [])
            .filter((a) =>
              a.students
                ? studentMatchesWing(a.students, activeWing, activeCampId)
                : activeWing === "boys"
            )
            .map((a: any) => ({
              attendance_date: a.attendance_date,
              session_label: a.session_label,
              registration_no: a.students?.registration_no || "—",
              full_name: a.students?.full_name || "—",
              status: a.status,
            }))
        );
      }

      setLoading(false);
    })();
  }, [profile, isScoped, isDivHead, can, activeWing, activeCampId, boysCampId]);

  const divisionOptions = useMemo(() => {
    const s = new Set<string>();
    students.forEach((st) => {
      if (st.division) s.add(st.division);
    });
    return Array.from(s).sort();
  }, [students]);

  const zoneOptions = useMemo(() => {
    const s = new Set<string>();
    students.forEach((st) => {
      if (divisionFilter !== "all" && st.division !== divisionFilter) return;
      if (st.zone) s.add(st.zone);
    });
    return Array.from(s).sort();
  }, [students, divisionFilter]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((st) => {
      if (divisionFilter !== "all" && (st.division || "") !== divisionFilter) return false;
      if (zoneFilter !== "all") {
        if (zoneFilter === "__missing__") {
          if (st.zone) return false;
        } else if ((st.zone || "") !== zoneFilter) {
          return false;
        }
      }
      if (genderFilter !== "all" && (st.gender || "").toUpperCase() !== genderFilter) {
        return false;
      }
      if (gradeFilter !== "all") {
        if (gradeFilter === "__missing__") {
          if (st.class_grade) return false;
        } else if ((st.class_grade || "") !== gradeFilter) {
          return false;
        }
      }
      if (!q) return true;
      return [
        st.registration_no,
        st.full_name,
        st.institution,
        st.parent_name,
        st.parent_phone,
        st.division,
        st.zone,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [students, search, divisionFilter, zoneFilter, genderFilter, gradeFilter]);

  const g7Count = filteredStudents.filter((s) => s.class_grade === "7TH").length;
  const g8Count = filteredStudents.filter((s) => s.class_grade === "8TH").length;
  const girlsDataRows = useMemo(
    () => filteredStudents.filter((s) => String(s.gender || "").toUpperCase() === "FEMALE"),
    [filteredStudents]
  );

  const studentCols: ExportColumn[] = [
    { key: "registration_no", label: "Registration ID", format: (v) => (v ? String(v).toUpperCase() : "—") },
    { key: "full_name", label: "Full Name", format: (v) => (v ? String(v).toUpperCase() : "—") },
    { key: "dob", label: "Date of Birth", format: (v) => (v ? formatDateDmy(v).toUpperCase() : "") },
    { key: "age_calc", label: "Age", format: (v) => (v ? String(v).toUpperCase() : "") },
    { key: "gender", label: "Gender", format: (v) => (v ? String(v).toUpperCase() : "") },
    { key: "class_grade", label: "To Class / Grade", format: (v) => (v ? String(v).toUpperCase() : "") },
    { key: "institution", label: "Current Institution", format: (v) => (v ? String(v).toUpperCase() : "") },
    { key: "parent_name", label: "Parent Name", format: (v) => (v ? String(v).toUpperCase() : "") },
    { key: "parent_phone", label: "Parent Mobile" },
    { key: "emergency_phone", label: "Emergency Contact" },
    ...(isScoped ? [{ key: "zone", label: "Zone", format: (v: any) => (v ? String(v).toUpperCase() : "") }] : [
      { key: "division", label: "Division", format: (v: any) => (v ? String(v).toUpperCase() : "") },
      { key: "zone", label: "Zone", format: (v: any) => (v ? String(v).toUpperCase() : "") },
    ]),
  ];

  const zoneCols: ExportColumn[] = [
    { key: "zone", label: "Zone" },
    { key: "total", label: "Registered Students" },
  ];

  const sessionCols: ExportColumn[] = [
    { key: "session_date", label: "Date", format: (v) => formatDateDmy(v) },
    { key: "start_time", label: "Start", format: (v) => formatTime12h(v) },
    { key: "end_time", label: "End", format: (v) => formatTime12h(v) },
    { key: "title", label: "Session", format: (v) => (v ? String(v).toUpperCase() : "—") },
    { key: "venue", label: "Venue", format: (v) => (v ? String(v).toUpperCase() : "—") },
    { key: "lead_name", label: "Lead", format: (v) => (v ? String(v).toUpperCase() : "—") },
  ];

  const staffCols: ExportColumn[] = [
    { key: "staff_name", label: "Staff Member" },
    { key: "department", label: "Department" },
    { key: "duty", label: "Duty" },
    { key: "venue", label: "Venue" },
    { key: "shift", label: "Shift" },
  ];

  const attendanceCols: ExportColumn[] = [
    { key: "attendance_date", label: "Date", format: (v) => formatDateDmy(v) },
    { key: "session_label", label: "Session" },
    { key: "registration_no", label: "Registration ID" },
    { key: "full_name", label: "Student" },
    { key: "status", label: "Status" },
  ];

  const exports = [
    {
      title: isScoped ? "My Student Registrations Report" : "Student Registration Report",
      desc: `Student roster, DOB, age, parent contacts & grade (${filteredStudents.length} filtered records).`,
      icon: FileSpreadsheet,
      accent: "bg-mint-soft text-forest",
      rows: filteredStudents,
      cols: studentCols,
      base: "induccion-students-report",
    },
    ...(girlsDataRows.length > 0
      ? [
          {
            title: "Girls Data Collection (Girls Campus Principal)",
            desc: `Girls-only collected registration list (${girlsDataRows.length} records) ready to hand over to Girls Campus Principal.`,
            icon: FileSpreadsheet,
            accent: "bg-purple-50 text-purple-800",
            rows: girlsDataRows,
            cols: studentCols,
            base: "induccion-girls-campus-handover",
          },
        ]
      : []),
    ...(isDivHead
      ? [
          {
            title: `${profile?.division || "Division"} Zone Summary`,
            desc: `Zone-wise registration counts under your division (${zoneSummary.length} zones).`,
            icon: MapPin,
            accent: "bg-amber-50 text-amber-800",
            rows: zoneSummary,
            cols: zoneCols,
            base: "induccion-my-division-zones",
          },
        ]
      : []),
    ...(!isScoped
      ? [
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
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
          {isScoped
            ? [profile?.division, profile?.zone].filter(Boolean).join(" · ") ||
              "Scoped Exports"
            : "Camp Operations"}
        </div>
        <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
          {isScoped ? "My Reports & Exports" : "Reports & Exports"}
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">
          {isScoped
            ? "Export your scoped registration lists as CSV spreadsheets or formatted PDF reports."
            : "Export clean CSV spreadsheets and formatted institutional PDF reports."}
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
              {isDivHead
                ? "Division Students"
                : isSubUser
                ? "Zone Students"
                : "Filtered Students"}
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {loading ? "—" : filteredStudents.length}
            </div>
          </div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <GraduationCap size={20} />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              7TH Grade
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {loading ? "—" : g7Count}
            </div>
          </div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
            <GraduationCap size={20} />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              8TH Grade
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {loading ? "—" : g8Count}
            </div>
          </div>
        </div>
      </div>

      {/* Student Report Filters */}
      <div className="card p-4 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
        <div className="col-span-2 flex sm:flex-1 min-w-0 items-center gap-2 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-2">
          <Search size={14} className="text-slate-400 shrink-0" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter students by name, ID, mobile, institution..."
            className="w-full min-w-0 bg-transparent text-xs text-slate-800 placeholder:text-slate-400 outline-none"
          />
        </div>

        {!isScoped && divisionOptions.length > 0 && (
          <select
            value={divisionFilter}
            onChange={(e) => {
              setDivisionFilter(e.target.value);
              setZoneFilter("all");
            }}
            className="input w-full sm:w-auto text-xs font-semibold"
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
          value={zoneFilter}
          onChange={(e) => setZoneFilter(e.target.value)}
          className="input w-full sm:w-auto text-xs font-semibold"
        >
          <option value="all">All Zones</option>
          {zoneOptions.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
          <option value="__missing__">No Zone</option>
        </select>

        <select
          value={genderFilter}
          onChange={(e) => setGenderFilter(e.target.value)}
          className="input w-full sm:w-auto text-xs font-semibold"
        >
          <option value="all">All Genders</option>
          <option value="MALE">MALE</option>
          <option value="FEMALE">FEMALE</option>
        </select>

        <select
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value)}
          className="input w-full sm:w-auto text-xs font-semibold"
        >
          <option value="all">All Classes</option>
          <option value="5TH">5TH</option>
          <option value="6TH">6TH</option>
          <option value="7TH">7TH</option>
          <option value="8TH">8TH</option>
          <option value="9TH">9TH</option>
          <option value="OTHER CLASS">OTHER CLASS</option>
          <option value="__missing__">Class Blank</option>
        </select>

        {(search || divisionFilter !== "all" || zoneFilter !== "all" || genderFilter !== "all" || gradeFilter !== "all") && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setDivisionFilter("all");
              setZoneFilter("all");
              setGenderFilter("all");
              setGradeFilter("all");
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            <X size={12} /> Clear
          </button>
        )}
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
            Showing up to the first 10 matching records from your export dataset ({filteredStudents.length} total)
          </p>
        </div>
        {/* Mobile Card Preview */}
        <div className="md:hidden divide-y divide-[#eef2ef]">
          {filteredStudents.slice(0, 10).map((s, idx) => (
            <div key={s.registration_no || idx} className="p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-sm text-slate-900">{s.full_name}</div>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                  {s.registration_no || "—"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f8faf9] p-2.5 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase">Age / Gender</span>
                  <span className="font-medium text-slate-800">
                    {s.age_calc || "—"} · {s.gender || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase">To Class</span>
                  <span className="font-medium text-slate-800">{s.class_grade || "—"}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-400 block text-[10px] uppercase">Parent Mobile</span>
                  <span className="font-medium text-slate-800">{s.parent_phone || "—"}</span>
                </div>
              </div>
            </div>
          ))}
          {!filteredStudents.length && (
            <div className="py-10 text-center text-sm text-slate-400">
              {loading ? "Loading report data..." : "No matching student records."}
            </div>
          )}
        </div>

        {/* Desktop Preview */}
        <div className="hidden md:block overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>ID</th>
                <th>Full Name</th>
                <th>Age</th>
                <th>Gender</th>
                <th>To Class</th>
                <th>Parent Mobile</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.slice(0, 10).map((s, idx) => (
                <tr key={s.registration_no || idx}>
                  <td>
                    <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-700">
                      {s.registration_no || "—"}
                    </span>
                  </td>
                  <td className="font-semibold text-slate-900">{s.full_name}</td>
                  <td>{s.age_calc || "—"}</td>
                  <td>{s.gender || "—"}</td>
                  <td>{s.class_grade || "—"}</td>
                  <td>{s.parent_phone || "—"}</td>
                </tr>
              ))}
              {!filteredStudents.length && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-400">
                    {loading ? "Loading report data..." : "No matching student records."}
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
