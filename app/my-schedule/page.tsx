"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import {
  BriefcaseBusiness,
  CalendarDays,
  Clock,
  ClipboardCheck,
  UsersRound,
  Building2,
  Award,
  ArrowUpRight,
  RefreshCw,
} from "lucide-react";

export default function MyScheduleAndDutiesPage() {
  const { profile, can } = useAuth();
  const canViewAllSchedule = can("schedule", "view");

  const [duties, setDuties] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [periods, setPeriods] = useState<any[]>([]);
  const [halls, setHalls] = useState<any[]>([]);
  const [desks, setDesks] = useState<any[]>([]);
  const [myMarks, setMyMarks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!profile?.id) return;
    setLoading(true);

    const [
      { data: dt },
      { data: tm },
      { data: per },
      { data: hl },
      { data: dk },
      { data: att },
    ] = await Promise.all([
      supabase
        .from("staff_assignments")
        .select("*")
        .eq("profile_id", profile.id)
        .order("created_at", { ascending: false }),
      supabase.from("teams").select("id,code,name,mentor_id").order("code"),
      supabase
        .from("camp_periods")
        .select("*")
        .order("period_date", { ascending: true })
        .order("start_time", { ascending: true }),
      supabase
        .from("exam_halls")
        .select("*")
        .eq("invigilator_id", profile.id)
        .order("hall_code"),
      supabase
        .from("viva_desks")
        .select("*")
        .eq("desk_user_id", profile.id)
        .order("desk_code"),
      supabase
        .from("attendance_records")
        .select("id,attendance_date,session_label,status,created_at,students(registration_no,full_name)")
        .eq("marked_by", profile.id)
        .order("created_at", { ascending: false })
        .limit(40),
    ]);

    const allTeams = tm || [];
    const myMentoredTeams = allTeams.filter((t: any) => t.mentor_id === profile.id);
    const mentoredTeamIds = new Set(myMentoredTeams.map((t: any) => t.id));

    const assignedPeriods = (per || []).filter(
      (p: any) =>
        p.teacher_id === profile.id ||
        (Array.isArray(p.teacher_ids) && p.teacher_ids.includes(profile.id)) ||
        (p.allow_team_mentor && p.team_id && mentoredTeamIds.has(p.team_id)) ||
        (p.allow_team_mentor && !p.team_id && myMentoredTeams.length > 0)
    );

    setDuties(dt || []);
    setTeams(allTeams);
    setPeriods(assignedPeriods);
    setHalls(hl || []);
    setDesks(dk || []);
    setMyMarks(att || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [profile?.id]);

  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const myTeams = useMemo(
    () => teams.filter((t) => t.mentor_id === profile?.id),
    [teams, profile?.id]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Personal Assignment Portal
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            My Duties, Classes &amp; Periods
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            View your assigned duties, mentored teams, teaching periods, exam halls, viva desks, and attendance logs.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canViewAllSchedule && (
            <Link href="/schedule" className="btn-secondary">
              <CalendarDays size={15} /> All Camp Schedule <ArrowUpRight size={14} />
            </Link>
          )}
          <button type="button" onClick={load} disabled={loading} className="btn">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Assigned Duties
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{duties.length}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Classes / Periods
          </div>
          <div className="mt-1 text-2xl font-extrabold text-forest">{periods.length}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Mentored Teams
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{myTeams.length}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Recent Attendance Marks
          </div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-700">{myMarks.length}</div>
        </div>
      </div>

      {/* Assigned Classes / Periods */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8eeea] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Clock size={18} className="text-forest" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                My Assigned Periods &amp; Classes ({periods.length})
              </h2>
              <p className="text-xs text-slate-500">
                Sessions assigned to you as Teacher or Team Mentor
              </p>
            </div>
          </div>
          {periods.length > 0 && (
            <Link href="/attendance" className="btn py-2 text-xs">
              <ClipboardCheck size={14} /> Open Attendance Desk
            </Link>
          )}
        </div>

        <div className="divide-y divide-[#eef2ef]">
          {periods.map((p) => {
            const tm = p.team_id ? teamMap.get(p.team_id) : null;
            const isAssignedTeacher =
              p.teacher_id === profile?.id ||
              (Array.isArray(p.teacher_ids) && p.teacher_ids.includes(profile?.id));
            const roleLabel = isAssignedTeacher ? "Assigned Teacher" : "Team Mentor";
            return (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900">
                      {p.subject && p.subject !== p.period_name
                        ? `${p.period_name} · ${p.subject}`
                        : p.period_name}
                    </span>
                    <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                      {p.is_joint
                        ? "Joint Session · All Teams"
                        : tm
                        ? `${tm.code} · ${tm.name}`
                        : "All Mentored Teams"}
                    </span>
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                      {roleLabel}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 font-mono">
                    {p.period_date} · {String(p.start_time || "").slice(0, 5)}–
                    {String(p.end_time || "").slice(0, 5)} IST
                    {p.venue ? ` · Venue: ${p.venue}` : ""}
                  </div>
                </div>
                {p.attendance_required !== false ? (
                  <Link href="/attendance" className="btn-secondary py-1.5 px-3 text-xs">
                    Take Attendance →
                  </Link>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500">
                    Class Only (No Attendance)
                  </span>
                )}
              </div>
            );
          })}
          {!periods.length && (
            <div className="py-8 text-center text-sm text-slate-400">
              No periods or classes are assigned to you yet.
            </div>
          )}
        </div>
      </div>

      {/* Duties & Mentored Teams */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card overflow-hidden">
          <div className="flex items-center gap-2.5 border-b border-[#e8eeea] px-6 py-4">
            <BriefcaseBusiness size={18} className="text-gold" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                My Staff Duties ({duties.length})
              </h2>
              <p className="text-xs text-slate-500">Assigned camp departments &amp; shifts</p>
            </div>
          </div>
          <div className="divide-y divide-[#eef2ef]">
            {duties.map((d) => (
              <div key={d.id} className="px-6 py-3.5 space-y-1">
                <div className="font-bold text-sm text-slate-900">
                  {d.department} — {d.duty}
                </div>
                <div className="text-xs text-slate-500">
                  {[d.venue && `Venue: ${d.venue}`, d.shift && `Shift: ${d.shift}`]
                    .filter(Boolean)
                    .join(" · ") || "General Camp Duty"}
                </div>
              </div>
            ))}
            {!duties.length && (
              <div className="py-8 text-center text-sm text-slate-400">
                No department duties assigned yet.
              </div>
            )}
          </div>
        </div>

        <div className="card overflow-hidden">
          <div className="flex items-center gap-2.5 border-b border-[#e8eeea] px-6 py-4">
            <UsersRound size={18} className="text-forest" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                My Mentored Teams, Halls &amp; Desks
              </h2>
              <p className="text-xs text-slate-500">Teams, Exam Halls &amp; Viva Desks</p>
            </div>
          </div>
          <div className="divide-y divide-[#eef2ef]">
            {myTeams.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between px-6 py-3.5 text-sm"
              >
                <div>
                  <span className="rounded bg-mint-soft px-2 py-0.5 font-mono text-xs font-bold text-forest mr-2">
                    {t.code}
                  </span>
                  <span className="font-semibold text-slate-900">{t.name}</span>
                </div>
                <Link href="/attendance" className="text-xs font-semibold text-forest hover:underline">
                  Attendance →
                </Link>
              </div>
            ))}
            {halls.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between px-6 py-3.5 text-sm"
              >
                <div className="flex items-center gap-2">
                  <Building2 size={15} className="text-amber-700" />
                  <span className="font-semibold text-slate-900">
                    Invigilator: {h.hall_code} — {h.hall_name}
                  </span>
                </div>
                <Link href="/exams" className="text-xs font-semibold text-forest hover:underline">
                  Exam Hall →
                </Link>
              </div>
            ))}
            {desks.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between px-6 py-3.5 text-sm"
              >
                <div className="flex items-center gap-2">
                  <Award size={15} className="text-forest" />
                  <span className="font-semibold text-slate-900">
                    Viva Desk: {d.desk_code} — {d.desk_name}
                  </span>
                </div>
                <Link href="/exams" className="text-xs font-semibold text-forest hover:underline">
                  Viva Sheet →
                </Link>
              </div>
            ))}
            {!myTeams.length && !halls.length && !desks.length && (
              <div className="py-8 text-center text-sm text-slate-400">
                No teams, exam halls, or viva desks assigned yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Attendance Marked by Me */}
      <div className="card overflow-hidden">
        <div className="border-b border-[#e8eeea] px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">
            Recent Attendance Taken by Me ({myMarks.length})
          </h2>
          <p className="text-xs text-slate-500">
            Latest attendance marks you submitted across sessions &amp; periods
          </p>
        </div>

        <div className="md:hidden divide-y divide-[#eef2ef]">
          {myMarks.map((m) => (
            <div key={m.id} className="p-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-sm text-slate-900 truncate">
                  {m.students?.full_name || "Student"}
                </div>
                <div className="text-xs text-slate-500">
                  {m.attendance_date} · {m.session_label}
                </div>
              </div>
              <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold capitalize text-forest">
                {m.status}
              </span>
            </div>
          ))}
          {!myMarks.length && (
            <div className="py-8 text-center text-sm text-slate-400">
              You have not recorded any attendance yet.
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>Date</th>
                <th>Period / Session</th>
                <th>Student</th>
                <th>Reg ID</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {myMarks.map((m) => (
                <tr key={m.id}>
                  <td className="font-mono text-xs">{m.attendance_date}</td>
                  <td className="text-xs font-medium text-slate-800">{m.session_label}</td>
                  <td className="font-semibold text-slate-900">
                    {m.students?.full_name || "—"}
                  </td>
                  <td className="font-mono text-xs">{m.students?.registration_no || "—"}</td>
                  <td>
                    <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold capitalize text-forest">
                      {m.status}
                    </span>
                  </td>
                </tr>
              ))}
              {!myMarks.length && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-slate-400">
                    You have not recorded any attendance yet.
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
