"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { StudentIdCardPreview } from "@/components/StudentIdCard";
import { exportCourseCertificatesPdf } from "@/components/CourseCertificate";
import { formatIstDateTime12h } from "@/lib/dateTime";
import {
  VIVA_DEFAULT_MAX,
  WRITTEN_DEFAULT_MAX,
  calcCombinedExamStats,
} from "@/lib/examBreakdowns";
import {
  Award,
  Bell,
  BedDouble,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  HeartPulse,
  LogOut,
  MapPin,
  Receipt,
  RefreshCw,
  UsersRound,
  Building2,
} from "lucide-react";

function fmtIst(iso: string | null | undefined): string {
  return formatIstDateTime12h(iso, true);
}

export default function ParentPortalPage() {
  const router = useRouter();
  const [authCreds, setAuthCreds] = useState<{ regNo: string; dob: string } | null>(null);
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState("");

  const fetchFresh = async (regNo: string, dob: string) => {
    setLoading(true);
    setErrMsg("");
    const { data: res, error } = await supabase.rpc("parent_portal_login", {
      p_reg_no: regNo,
      p_dob: dob,
    });
    if (error || !res?.ok) {
      setErrMsg(error?.message || res?.error || "Unable to refresh student details.");
    } else {
      setData(res);
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(
          "induccion_parent_portal",
          JSON.stringify({ regNo, dob, payload: res })
        );
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = window.sessionStorage.getItem("induccion_parent_portal");
    if (!raw) {
      router.replace("/login?tab=parent");
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      if (!parsed?.regNo || !parsed?.dob) {
        router.replace("/login?tab=parent");
        return;
      }
      setAuthCreds({ regNo: parsed.regNo, dob: parsed.dob });
      if (parsed.payload) {
        setData(parsed.payload);
      }
      fetchFresh(parsed.regNo, parsed.dob);
    } catch {
      router.replace("/login?tab=parent");
    }
  }, [router]);

  const signOutParent = () => {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem("induccion_parent_portal");
    }
    router.push("/login?tab=parent");
  };

  const st = data?.student;
  const notices: any[] = data?.notices || [];
  const attendance: any[] = data?.attendance || [];
  const attSummary = data?.attendance_summary || {
    present: 0,
    absent: 0,
    late: 0,
    excused: 0,
    total: 0,
  };

  const examStats = st?.result_published
    ? calcCombinedExamStats(
        st?.written_exam_marks,
        st?.viva_marks,
        Number(st?.written_exam_max_marks || WRITTEN_DEFAULT_MAX),
        Number(st?.viva_exam_max_marks || VIVA_DEFAULT_MAX)
      )
    : null;
  const totalScore = examStats?.totalObtained ?? null;
  const totalMax =
    Number(st?.written_exam_max_marks || WRITTEN_DEFAULT_MAX) +
    Number(st?.viva_exam_max_marks || VIVA_DEFAULT_MAX);

  return (
    <div className="min-h-screen bg-[#f4f7f5]">
      {/* Parent Top Header */}
      <header className="sticky top-0 z-20 border-b border-[#e3eae6] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logo.jpg"
              alt="INDUCCION 5.0"
              className="h-10 w-10 rounded-xl bg-white p-0.5 border border-[#dce4df] object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-sm font-extrabold tracking-tight text-forest truncate">
                INDUCCION 5.0 · Parent &amp; Student Portal
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {st ? `${st.full_name} (${st.registration_no})` : "Loading student profile..."}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {authCreds && (
              <button
                type="button"
                disabled={loading}
                onClick={() => fetchFresh(authCreds.regNo, authCreds.dob)}
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
              </button>
            )}
            <button
              type="button"
              onClick={signOutParent}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <LogOut size={13} /> Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        {errMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {errMsg}
          </div>
        )}

        {!st && loading ? (
          <div className="card p-12 text-center text-sm text-slate-500">
            Loading student portal...
          </div>
        ) : st ? (
          <>
            {/* Result & Eligibility Hero Card */}
            <div
              className={`card overflow-hidden border-2 ${
                !st.result_published
                  ? "border-[#dce4df]"
                  : st.eligibility_status === "eligible"
                  ? "border-emerald-300 bg-gradient-to-br from-emerald-50/70 via-white to-white"
                  : st.eligibility_status === "waitlisted"
                  ? "border-amber-300 bg-gradient-to-br from-amber-50/70 via-white to-white"
                  : "border-slate-300"
              }`}
            >
              <div className="p-6 sm:p-8 flex flex-wrap items-center justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3 py-1 text-xs font-bold text-forest">
                    <Award size={14} /> Camp Final Result &amp; Admission Eligibility
                  </div>

                  {st.result_published ? (
                    <>
                      <h1 className="font-serif text-2xl sm:text-3xl text-slate-900">
                        {st.eligibility_status === "eligible"
                          ? "Congratulations! Eligible / Selected"
                          : st.eligibility_status === "waitlisted"
                          ? "Result Status: Waitlisted"
                          : st.eligibility_status === "not_eligible"
                          ? "Result Status: Not Eligible"
                          : "Camp Result Published"}
                      </h1>
                      <p className="text-sm text-slate-600">
                        {st.eligibility_remarks ||
                          (st.eligibility_status === "eligible"
                            ? "This student has been marked Eligible based on camp performance and final assessments."
                            : "Final assessment status published by the Camp Administration.")}
                      </p>
                      <div className="text-[11px] font-mono text-slate-400">
                        Published on {fmtIst(st.result_published_at)} IST
                      </div>
                      {st.assigned_campus_name && (
                        <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-xs font-semibold text-forest">
                          <Building2 size={14} />
                          Allotted TGCIS Campus:{" "}
                          <strong className="text-slate-900">
                            {st.assigned_campus_code ? `${st.assigned_campus_code} — ` : ""}
                            {st.assigned_campus_name}
                          </strong>
                          {st.assigned_campus_location && (
                            <span className="text-slate-500">({st.assigned_campus_location})</span>
                          )}
                        </div>
                      )}
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            exportCourseCertificatesPdf([
                              {
                                ...st,
                                team_id: data?.team?.id || st.team_id,
                              },
                            ], {
                              teamMap: data?.team
                                ? new Map([[data.team.id, `${data.team.code} — ${data.team.name}`]])
                                : new Map(),
                            })
                          }
                          className="btn text-xs"
                        >
                          <Download size={14} /> Download Certificate (A4 Landscape)
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <h1 className="font-serif text-2xl sm:text-3xl text-slate-900">
                        Results Not Published Yet
                      </h1>
                      <p className="text-sm text-slate-600">
                        Final written exam, viva scores, and admission eligibility will
                        appear here once the Camp Administrator publishes the results
                        after the camp concludes.
                      </p>
                    </>
                  )}
                </div>

                {st.result_published && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0 w-full sm:w-auto">
                    <div className="rounded-2xl border border-[#dce4df] bg-white p-3.5 text-center">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Written Exam
                      </div>
                      <div className="mt-1 font-mono text-lg font-extrabold text-slate-900">
                        {st.written_exam_marks ?? "—"}
                        <span className="text-xs font-normal text-slate-400">
                          /{st.written_exam_max_marks || WRITTEN_DEFAULT_MAX}
                        </span>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-[#dce4df] bg-white p-3.5 text-center">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Viva Voce
                      </div>
                      <div className="mt-1 font-mono text-lg font-extrabold text-slate-900">
                        {st.viva_marks ?? "—"}
                        <span className="text-xs font-normal text-slate-400">
                          /{st.viva_exam_max_marks || VIVA_DEFAULT_MAX}
                        </span>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-emerald-200 bg-mint-soft p-3.5 text-center">
                      <div className="text-[10px] font-bold uppercase text-forest">
                        Total Score
                      </div>
                      <div className="mt-1 font-mono text-lg font-extrabold text-forest">
                        {totalScore ?? "—"}
                        <span className="text-xs font-normal text-slate-500">
                          /{totalMax || "—"}
                        </span>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-center">
                      <div className="text-[10px] font-bold uppercase text-emerald-800">
                        Total %
                      </div>
                      <div className="mt-1 font-mono text-lg font-extrabold text-emerald-900">
                        {examStats?.percentageText || "—"}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {st.is_sick && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 flex items-center gap-3 text-sm text-rose-900">
                <HeartPulse size={20} className="text-rose-700 shrink-0" />
                <div>
                  <div className="font-bold">
                    Medical / Sick Bay Update: Resting ({st.sick_reason || "Medical rest"})
                  </div>
                  <div className="text-xs text-rose-700">
                    Recorded since {fmtIst(st.sick_since)} IST under mentor/medical monitoring.
                  </div>
                </div>
              </div>
            )}

            {/* Official Notices Board + Camp Allocation Grid */}
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 space-y-6">
                {/* Official Notices */}
                <div className="card overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[#e8eeea] px-6 py-4">
                    <div className="flex items-center gap-2.5">
                      <Bell size={18} className="text-gold" />
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Official Camp Notices ({notices.length})
                        </h2>
                        <p className="text-xs text-slate-500">
                          Announcements sent by camp administration
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="divide-y divide-[#eef2ef]">
                    {notices.map((n) => (
                      <div key={n.id} className="p-5 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-sm text-slate-900">{n.title}</div>
                          <div className="flex items-center gap-1.5">
                            {n.target_scope === "selected" && (
                              <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[10px] font-bold text-forest">
                                Personal Notice
                              </span>
                            )}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                n.priority === "urgent"
                                  ? "bg-red-100 text-red-700"
                                  : n.priority === "important"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {n.priority}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                          {n.body}
                        </p>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {fmtIst(n.created_at)} IST
                          {n.created_by_name ? ` · ${n.created_by_name}` : ""}
                        </div>
                      </div>
                    ))}
                    {!notices.length && (
                      <div className="py-10 text-center text-sm text-slate-400">
                        No notices have been posted yet.
                      </div>
                    )}
                  </div>
                </div>

                {/* Attendance Summary & History */}
                <div className="card overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8eeea] px-6 py-4">
                    <div className="flex items-center gap-2.5">
                      <ClipboardCheck size={18} className="text-forest" />
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Camp Attendance Summary ({attSummary.total || 0})
                        </h2>
                        <p className="text-xs text-slate-500">
                          Session &amp; period attendance recorded during camp
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700">
                        Present: {attSummary.present || 0}
                      </span>
                      <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-red-700">
                        Absent: {attSummary.absent || 0}
                      </span>
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-800">
                        Late: {attSummary.late || 0}
                      </span>
                    </div>
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y divide-[#eef2ef]">
                    {attendance.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between px-6 py-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-slate-800">{a.session_label}</div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {a.attendance_date} · Marked {fmtIst(a.marked_at)}
                          </div>
                        </div>
                        <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-bold capitalize text-forest">
                          {a.status}
                        </span>
                      </div>
                    ))}
                    {!attendance.length && (
                      <div className="py-8 text-center text-sm text-slate-400">
                        No session attendance marks recorded yet.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: Allocation & Portrait Delegate Pass */}
              <div className="lg:col-span-5 space-y-6">
                <div className="card p-6 space-y-3">
                  <h2 className="text-base font-bold text-slate-900">
                    Camp Check-In &amp; Allotment
                  </h2>
                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between rounded-xl bg-[#f8faf9] p-3">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
                        <CheckCircle2 size={14} className="text-forest" /> Arrival Status
                      </span>
                      <span className="font-bold text-emerald-700">
                        {st.arrived ? `Arrived ✓ (${fmtIst(st.arrived_at)})` : "Awaiting Arrival"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-[#f8faf9] p-3">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
                        <UsersRound size={14} className="text-forest" /> Team
                      </span>
                      <span className="font-bold text-slate-900">
                        {st.team_name ? `${st.team_code} · ${st.team_name}` : "Assigned at Camp"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-[#f8faf9] p-3">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
                        <BedDouble size={14} className="text-forest" /> Dormitory &amp; Seat
                      </span>
                      <span className="font-bold font-mono text-slate-900">
                        {st.dorm_seat_no
                          ? `${st.dorm_room_name || "Room"} · ${st.dorm_seat_no}`
                          : "Assigned on Arrival"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-[#f8faf9] p-3">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
                        <Building2 size={14} className="text-forest" /> Exam Hall &amp; Seat
                      </span>
                      <span className="font-bold font-mono text-slate-900">
                        {st.hall_name
                          ? `${st.hall_code} · Seat ${st.hall_seat_no || "—"}`
                          : "TBA"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-[#f8faf9] p-3">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
                        <Receipt size={14} className="text-forest" /> Camp Fee
                      </span>
                      <span className="font-bold text-slate-900">
                        {st.fee_paid
                          ? `Paid ✓ (${st.fee_receipt_no || "Receipt Issued"})`
                          : "Pending"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-[#f8faf9] p-3">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
                        <MapPin size={14} className="text-forest" /> Division / Zone
                      </span>
                      <span className="font-semibold text-slate-800">
                        {[st.division, st.zone].filter(Boolean).join(" · ") || "—"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="card p-6 flex flex-col items-center space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
                    <Clock size={12} /> Portrait Delegate QR Pass
                  </div>
                  <StudentIdCardPreview
                    student={st}
                    teamLabel={
                      st.team_name ? `${st.team_code} · ${st.team_name}` : "Assigned at Camp"
                    }
                  />
                </div>
              </div>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
