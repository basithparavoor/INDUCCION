"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import {
  Award,
  Building2,
  Calendar,
  CheckCircle2,
  GraduationCap,
  MapPin,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UsersRound,
} from "lucide-react";

type VerifyResult = {
  valid: boolean;
  reason?: string;
  certificate_code?: string;
  student_name?: string;
  registration_no?: string;
  class_grade?: string;
  gender?: string;
  division?: string;
  zone?: string;
  institution?: string;
  team_code?: string;
  team_name?: string;
  arrived?: boolean;
  result_published?: boolean;
  result_published_at?: string;
  eligibility_status?: string;
  eligibility_remarks?: string;
  camp_name?: string;
  camp_dates?: string;
  host_institution?: string;
};

export default function VerifyCertificatePage() {
  const [lookup, setLookup] = useState("");
  const [loading, setLoading] = useState(false);
  const [searchedCode, setSearchedCode] = useState<string>("");
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const runVerify = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;
    setLoading(true);
    setErr(null);
    setSearchedCode(clean);
    const { data, error } = await supabase.rpc("verify_student_certificate", {
      p_lookup: clean,
    });
    setLoading(false);
    if (error) {
      setErr(error.message);
      setResult(null);
      return;
    }
    setResult((data as VerifyResult) || { valid: false, reason: "Unable to verify." });
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const initial = params.get("reg") || params.get("id") || params.get("cert");
    if (initial) {
      setLookup(initial);
      runVerify(initial);
    }
  }, []);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runVerify(lookup);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#f3f7f4] via-white to-[#f6f1e6] px-4 py-8 md:py-12">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Top Brand Card */}
        <div className="card overflow-hidden border-[#dce6e0] shadow-elevated">
          <div className="bg-gradient-to-r from-[#0c2b24] via-forest to-[#14473d] px-6 py-5 text-white">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1.5 shadow">
                  <img
                    src="/logo.jpg"
                    alt="INDUCCION 5.0 Logo"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div>
                  <div className="text-lg font-extrabold tracking-tight">
                    INDUCCION <span className="text-gold-light">5.0</span>
                  </div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-100/80">
                    Official Certificate Authenticity Portal
                  </div>
                </div>
              </div>
              <Link
                href="/login?tab=parent"
                className="rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition"
              >
                Parent &amp; Student Portal →
              </Link>
            </div>
          </div>

          <form onSubmit={onSubmit} className="p-5 sm:p-6 space-y-3">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
              Verify by Registration ID or Certificate Code
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex flex-1 items-center gap-2.5 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3.5 py-2.5">
                <QrCode size={17} className="text-forest shrink-0" />
                <input
                  value={lookup}
                  onChange={(e) => setLookup(e.target.value)}
                  placeholder="e.g. IND26-B0001 or CERT-IND26-B0001"
                  className="w-full bg-transparent font-mono text-sm text-slate-900 placeholder:text-slate-400 outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !lookup.trim()}
                className="btn justify-center whitespace-nowrap"
              >
                <Search size={15} />
                {loading ? "Verifying…" : "Verify Certificate"}
              </button>
            </div>
          </form>
        </div>

        {/* Result Card */}
        {err && (
          <div className="card border-red-200 bg-red-50 p-5 text-sm font-semibold text-red-800">
            {err}
          </div>
        )}

        {result && result.valid && (
          <div className="card overflow-hidden border-2 border-emerald-300 shadow-elevated">
            <div className="border-b border-emerald-100 bg-gradient-to-r from-emerald-50 via-white to-[#faf6eb] px-6 py-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                  <ShieldCheck size={24} />
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">
                    Authenticity Confirmed
                  </div>
                  <h1 className="font-serif text-xl sm:text-2xl font-bold text-slate-900">
                    Official Course Completion Record
                  </h1>
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-right">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Certificate ID
                </div>
                <div className="font-mono text-sm font-extrabold text-forest">
                  {result.certificate_code}
                </div>
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div className="rounded-2xl border border-[#e3eae6] bg-[#f8faf9] p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Awarded To
                  </div>
                  <div className="mt-1 font-serif text-2xl sm:text-3xl font-bold text-slate-900">
                    {result.student_name}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
                    {result.registration_no && (
                      <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-0.5 font-mono text-forest">
                        {result.registration_no}
                      </span>
                    )}
                    {result.class_grade && <span>Class {result.class_grade}</span>}
                    {result.gender && <span>· {result.gender}</span>}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800">
                    <CheckCircle2 size={14} /> Course Verified
                  </span>
                  {result.result_published && result.eligibility_status === "eligible" && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900">
                      <Award size={14} /> Qualified / Eligible
                    </span>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[#e8eeea] bg-white p-4">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <GraduationCap size={14} className="text-forest" /> Programme
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900">
                    {result.camp_name || "INDUCCION 5.0"} — Academic &amp; Leadership Camp
                  </div>
                  <div className="text-xs text-slate-500">
                    {result.host_institution || "Thaiba Garden College of Integrated Studies"}
                  </div>
                </div>

                <div className="rounded-xl border border-[#e8eeea] bg-white p-4">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <Calendar size={14} className="text-gold" /> Camp Schedule
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900">
                    {result.camp_dates || "21–24 December 2026"}
                  </div>
                  <div className="text-xs text-slate-500">
                    Attendance Confirmed:{" "}
                    <strong>{result.arrived ? "Arrived & Participated" : "Registered"}</strong>
                  </div>
                </div>

                <div className="rounded-xl border border-[#e8eeea] bg-white p-4">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <MapPin size={14} className="text-forest" /> Division &amp; Zone
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900">
                    {[result.division, result.zone].filter(Boolean).join(" · ") || "—"}
                  </div>
                </div>

                <div className="rounded-xl border border-[#e8eeea] bg-white p-4">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <Building2 size={14} className="text-forest" /> Institution &amp; House
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900">
                    {result.institution || "—"}
                  </div>
                  {result.team_name && (
                    <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                      <UsersRound size={12} /> {result.team_code} · {result.team_name}
                    </div>
                  )}
                </div>
              </div>

              {result.result_published && (
                <div className="rounded-xl border border-[#dce4df] bg-[#f8faf9] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-slate-700">
                    <UserCheck size={14} className="text-forest" />
                    Published Eligibility:{" "}
                    <span className="uppercase font-bold text-forest">
                      {String(result.eligibility_status || "published").replaceAll("_", " ")}
                    </span>
                  </div>
                  {result.eligibility_remarks && (
                    <span className="text-slate-500">{result.eligibility_remarks}</span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {result && !result.valid && (
          <div className="card border-2 border-red-200 bg-white p-6">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                <ShieldAlert size={22} />
              </div>
              <div>
                <h2 className="text-base font-bold text-red-900">
                  Certificate Could Not Be Verified
                </h2>
                <p className="mt-1 text-sm text-red-700">
                  {result.reason || `No active certificate record found for "${searchedCode}".`}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Please check the Registration ID (e.g. IND26-B0001) or Certificate Code printed next to the QR on the certificate.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
