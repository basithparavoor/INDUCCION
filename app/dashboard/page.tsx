"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  ClipboardCheck,
  UserRoundCheck,
  CalendarDays,
  ArrowUpRight,
  Clock3,
  ShieldAlert,
  Plus,
  QrCode,
  CheckCircle2,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";

const statusStyle: Record<string, string> = {
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  verified: "bg-teal-50 text-teal-700 border-teal-200",
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  waitlisted: "bg-slate-100 text-slate-700 border-slate-200",
  cancelled: "bg-red-50 text-red-700 border-red-200",
};

export default function Dashboard() {
  const { profile, can, isStudentWindowOpen } = useAuth();
  const [stats, setStats] = useState({
    students: 0,
    teams: 0,
    staff: 0,
    present: 0,
    sessions: 0,
    approvedStudents: 0,
  });
  const [recent, setRecent] = useState<any[]>([]);
  const [statusChart, setStatusChart] = useState<{ name: string; count: number }[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [s, t, f, a, r, sess, allStudents] = await Promise.all([
        supabase.from("students").select("*", { count: "exact", head: true }),
        supabase.from("teams").select("*", { count: "exact", head: true }),
        supabase.from("profiles").select("*", { count: "exact", head: true }),
        supabase
          .from("attendance_records")
          .select("*", { count: "exact", head: true })
          .eq("status", "present"),
        supabase
          .from("students")
          .select("id,full_name,registration_no,status,district,created_at")
          .order("created_at", { ascending: false })
          .limit(6),
        supabase.from("sessions").select("*", { count: "exact", head: true }),
        supabase.from("students").select("status"),
      ]);

      const approvedCount = (allStudents.data || []).filter((st) =>
        ["verified", "approved"].includes((st.status || "").toLowerCase())
      ).length;

      setStats({
        students: s.count || 0,
        teams: t.count || 0,
        staff: f.count || 0,
        present: a.count || 0,
        sessions: sess.count || 0,
        approvedStudents: approvedCount,
      });

      setRecent(r.data || []);

      const counts: Record<string, number> = {
        Pending: 0,
        Verified: 0,
        Approved: 0,
        Waitlisted: 0,
      };
      (allStudents.data || []).forEach((st) => {
        const key = (st.status || "pending").toLowerCase();
        if (key === "verified") counts.Verified += 1;
        else if (key === "approved") counts.Approved += 1;
        else if (key === "waitlisted") counts.Waitlisted += 1;
        else if (key === "pending") counts.Pending += 1;
      });
      setStatusChart(Object.entries(counts).map(([name, count]) => ({ name, count })));

      if (s.error) setErr(s.error.message);
      setLoading(false);
    })();
  }, []);

  const cards = [
    {
      label: "Registered students",
      value: stats.students,
      icon: Users,
      note: "All camp registrations",
      accent: "bg-emerald-50 text-forest border-emerald-100",
    },
    {
      label: "Active teams",
      value: stats.teams,
      icon: UserRoundCheck,
      note: "House & mentor groups",
      accent: "bg-amber-50 text-amber-800 border-amber-100",
    },
    {
      label: "Staff accounts",
      value: stats.staff,
      icon: ShieldAlert,
      note: "Authorised portal users",
      accent: "bg-sky-50 text-sky-800 border-sky-100",
    },
    {
      label: "Attendance present",
      value: stats.present,
      icon: ClipboardCheck,
      note: "Recorded check-ins",
      accent: "bg-mint-soft text-forest border-emerald-100",
    },
  ];

  const readyPct = stats.students
    ? Math.round((stats.approvedStudents / stats.students) * 100)
    : 0;

  return (
    <div className="space-y-7">
      {/* Top Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-[#194d43]/20 bg-gradient-to-r from-[#0e3029] via-forest to-[#185247] p-6 sm:p-8 text-white shadow-elevated">
        <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-gold/20 blur-3xl" />
        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-light">
              <CalendarDays size={13} />
              21–24 December 2026 · INDUCCION 5.0
            </div>
            <h1 className="mt-3 font-serif text-3xl sm:text-4xl tracking-tight text-white">
              Camp Operations Command
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-white/75">
              Monitor live student intake, session attendance, team allocation, and
              programme schedules across Thaiba Garden College.
              {(profile?.division || profile?.zone) && (
                <span className="ml-2 inline-flex items-center rounded-full border border-gold/40 bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-gold-light">
                  {[profile.division, profile.zone].filter(Boolean).join(" · ")}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/students"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-forest shadow-sm transition hover:bg-mint-soft"
            >
              <Plus size={16} />
              {isStudentWindowOpen ? "Register student" : "Student window closed"}
            </Link>
            {can("divisions", "view") ? (
              <Link
                href="/divisions"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                Divisions & Zones
              </Link>
            ) : (
              <Link
                href="/attendance"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <QrCode size={16} />
                Scan attendance
              </Link>
            )}
          </div>
        </div>
      </div>

      {err && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          Database notice: {err}. Follow SETUP.md if tables are not initialized.
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, note, accent }) => (
          <div key={label} className="card card-hover p-5">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {label}
                </div>
                <div className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">
                  {loading ? "—" : value}
                </div>
              </div>
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl border ${accent}`}
              >
                <Icon size={20} />
              </div>
            </div>
            <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500/70" />
              {note}
            </div>
          </div>
        ))}
      </div>

      {/* Main Content Grid */}
      <div className="grid gap-6 xl:grid-cols-3">
        {/* Left 2 cols: Recent registrations + Registration chart */}
        <div className="space-y-6 xl:col-span-2">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#eaf0ec] px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Recent registrations
                </h2>
                <p className="text-xs text-slate-500">
                  Latest student profiles added to the camp registry
                </p>
              </div>
              <Link
                href="/students"
                className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-forest hover:bg-mint-soft"
              >
                View all <ArrowUpRight size={14} />
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Registration ID</th>
                    <th>District</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.length ? (
                    recent.map((x) => {
                      const badge =
                        statusStyle[(x.status || "pending").toLowerCase()] ||
                        statusStyle.pending;
                      const initial = (x.full_name || "?").trim()[0]?.toUpperCase();
                      return (
                        <tr key={x.id}>
                          <td>
                            <div className="flex items-center gap-3">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint-soft text-xs font-bold text-forest">
                                {initial}
                              </div>
                              <span className="font-semibold text-slate-900">
                                {x.full_name}
                              </span>
                            </div>
                          </td>
                          <td>
                            <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-700">
                              {x.registration_no || "—"}
                            </span>
                          </td>
                          <td className="text-slate-500">{x.district || "—"}</td>
                          <td>
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${badge}`}
                            >
                              {x.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-sm text-slate-400">
                        {loading ? "Loading registrations..." : "No registrations yet."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Student Pipeline Chart */}
          <div className="card p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Registration pipeline
                </h2>
                <p className="text-xs text-slate-500">
                  Student count by verification status
                </p>
              </div>
              <span className="rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-forest">
                {stats.students} total
              </span>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusChart} barSize={40}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#edf2ef" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 12, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "#f2f7f4" }}
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #dce6e0",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" fill="#123D35" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Right Column: Shortcuts & Readiness */}
        <div className="space-y-6">
          <div className="card p-6">
            <h2 className="text-base font-bold text-slate-900">Quick actions</h2>
            <p className="mt-1 mb-4 text-xs text-slate-500">
              Jump directly to common operational desks
            </p>
            <div className="space-y-2">
              {[
                { label: "Register a student", href: "/students", desc: "Add intake record" },
                ...(can("divisions", "view")
                  ? [
                      {
                        label: "Divisions & Zones",
                        href: "/divisions",
                        desc: "Counts by head & sub-user",
                      },
                    ]
                  : []),
                { label: "Mark attendance", href: "/attendance", desc: "QR or manual check-in" },
                { label: "Manage teams", href: "/teams", desc: "Assign house leaders" },
                { label: "Programme schedule", href: "/schedule", desc: "Sessions & venues" },
                { label: "Reports & exports", href: "/reports", desc: "Download CSV & PDF" },
              ].map((item) => (
                <Link
                  href={item.href}
                  key={item.href}
                  className="group flex items-center justify-between rounded-xl border border-transparent bg-[#f7faf8] px-4 py-3 transition hover:border-[#d5e3dc] hover:bg-mint-soft"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-800 group-hover:text-forest">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-500">{item.desc}</div>
                  </div>
                  <ArrowUpRight
                    size={16}
                    className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-forest"
                  />
                </Link>
              ))}
            </div>
          </div>

          <div className="card p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <CheckCircle2 size={16} className="text-gold" />
                Registration readiness
              </div>
              <span className="font-mono text-xs font-semibold text-forest">
                {readyPct}%
              </span>
            </div>
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-forest to-emerald-500 transition-all duration-500"
                style={{ width: `${readyPct}%` }}
              />
            </div>
            <p className="mt-2.5 text-xs text-slate-500">
              {stats.approvedStudents} of {stats.students} students verified or approved.
            </p>

            <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <CheckCircle2 size={14} className="text-emerald-600" />
                <span>{stats.teams} house teams configured</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <CheckCircle2 size={14} className="text-emerald-600" />
                <span>{stats.sessions} programme sessions scheduled</span>
              </div>
              <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 text-xs text-amber-900">
                <Clock3 size={14} className="mt-0.5 shrink-0" />
                <span>
                  Verify student approvals, team assignments, and staff duty rosters
                  before camp opening.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
