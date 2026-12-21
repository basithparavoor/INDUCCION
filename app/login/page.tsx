"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import {
  ArrowRight,
  Eye,
  EyeOff,
  CalendarDays,
  QrCode,
  Users,
  Lock,
  GraduationCap,
  Bell,
  Award,
  BedDouble,
} from "lucide-react";

export default function Login() {
  const [loginMode, setLoginMode] = useState<"staff" | "parent">("staff");

  // Staff sign in state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Parent & Student portal state
  const [regNo, setRegNo] = useState("");
  const [dob, setDob] = useState("");

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { session, loading } = useAuth();

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("tab") === "parent") {
        setLoginMode("parent");
      }
    }
  }, []);

  useEffect(() => {
    if (!loading && session && loginMode === "staff") {
      router.replace("/dashboard");
    }
  }, [loading, session, loginMode, router]);

  const submitStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(error.message);
      setBusy(false);
    } else {
      router.push("/dashboard");
    }
  };

  const submitParent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regNo.trim() || !dob.trim()) {
      setError("Please enter your Registration ID and Date of Birth.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { data, error: rpcErr } = await supabase.rpc("parent_portal_login", {
        p_reg_no: regNo.trim(),
        p_dob: dob.trim(),
      });
      if (rpcErr) {
        setError(rpcErr.message);
        setBusy(false);
        return;
      }
      if (!data?.ok) {
        setError(data?.error || "Invalid Registration ID or Date of Birth.");
        setBusy(false);
        return;
      }
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(
          "induccion_parent_portal",
          JSON.stringify({
            regNo: regNo.trim().toUpperCase(),
            dob: dob.trim(),
            payload: data,
          })
        );
      }
      router.push("/parent");
    } catch (err: any) {
      setError(err?.message || "Failed to connect to portal.");
      setBusy(false);
    }
  };

  const isParent = loginMode === "parent";

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#f4f7f5]">
      {/* Left Institutional Brand Showcase — Adapts cleanly for Staff vs Parents & Students */}
      <div
        className={`relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between overflow-hidden p-12 text-white transition-all ${
          isParent
            ? "bg-gradient-to-br from-[#0f342c] via-[#174f43] to-[#1f5e50]"
            : "bg-gradient-to-br from-[#0b2822] via-forest to-[#13463c]"
        }`}
      >
        <div className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-gold/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 right-0 h-[420px] w-[420px] rounded-full bg-emerald-400/10 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl bg-white p-1.5 shadow-md ring-1 ring-gold/40">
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
            <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/60">
              Thaiba Garden College of Integrated Studies
            </div>
          </div>
        </div>

        {isParent ? (
          <div className="relative z-10 max-w-xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-white/10 px-3.5 py-1.5 text-xs font-medium text-gold-light backdrop-blur-sm">
              <GraduationCap size={14} />
              Official Student &amp; Parent Portal · 21–24 Dec 2026
            </div>
            <h1 className="mt-6 font-serif text-5xl leading-[1.08] tracking-tight text-white">
              Track camp check-in, notices, and final eligibility.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-white/75">
              Welcome parents and delegates! Sign in using your assigned{" "}
              <strong className="text-white">Registration ID</strong> and student{" "}
              <strong className="text-white">Date of Birth</strong> to view live arrival
              status, dormitory &amp; team allotment, camp announcements, and published
              final camp results.
            </p>

            <div className="mt-10 grid grid-cols-3 gap-4">
              {[
                {
                  icon: Award,
                  title: "Results & Eligibility",
                  desc: "Check published admission eligibility",
                },
                {
                  icon: Bell,
                  title: "Camp Notices",
                  desc: "Important alerts & announcements",
                },
                {
                  icon: BedDouble,
                  title: "Dorm & Attendance",
                  desc: "Room seat, team & class status",
                },
              ].map(({ icon: Icon, title, desc }) => (
                <div
                  key={title}
                  className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm"
                >
                  <Icon size={18} className="text-gold-light" />
                  <div className="mt-3 text-sm font-semibold text-white">{title}</div>
                  <div className="mt-1 text-xs text-white/60">{desc}</div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="relative z-10 max-w-xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-white/10 px-3.5 py-1.5 text-xs font-medium text-gold-light backdrop-blur-sm">
              <CalendarDays size={13} />
              21–24 December 2026 · Annual Residential Camp
            </div>
            <h1 className="mt-6 font-serif text-5xl leading-[1.08] tracking-tight text-white">
              Precision camp operations, built for every team.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-white/75">
              Coordinate student registrations, QR-powered attendance, house teams,
              programme schedules, staff duties, and examination scoring from one
              secure command centre.
            </p>

            <div className="mt-10 grid grid-cols-3 gap-4">
              {[
                { icon: Users, title: "Student Registry", desc: "IND26 IDs & guardian logs" },
                { icon: QrCode, title: "QR Attendance", desc: "Instant scanner check-in" },
                { icon: Lock, title: "Role Security", desc: "RLS-protected staff access" },
              ].map(({ icon: Icon, title, desc }) => (
                <div
                  key={title}
                  className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm"
                >
                  <Icon size={18} className="text-gold-light" />
                  <div className="mt-3 text-sm font-semibold text-white">{title}</div>
                  <div className="mt-1 text-xs text-white/60">{desc}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-6 text-xs text-white/55">
          <span>INDUCCION-2026 Portal</span>
          <span>
            {isParent ? "Student & Parent Access Portal" : "Authorised Staff Access Only"}
          </span>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="flex lg:col-span-6 xl:col-span-5 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl bg-white p-1.5 shadow-soft ring-1 ring-forest/10">
              <img
                src="/logo.jpg"
                alt="INDUCCION 5.0 Logo"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <div className="text-xl font-extrabold tracking-tight text-forest">
                INDUCCION <span className="text-gold">5.0</span>
              </div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
                {isParent ? "Parent & Student Portal" : "Camp Management Portal"}
              </div>
            </div>
          </div>

          <div className="card p-7 sm:p-9 shadow-elevated">
            {/* Portal Mode Switcher */}
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#f1f5f3] p-1.5 mb-6">
              <button
                type="button"
                onClick={() => {
                  setLoginMode("staff");
                  setError("");
                }}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  loginMode === "staff"
                    ? "bg-white text-forest shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Staff &amp; Admin
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginMode("parent");
                  setError("");
                }}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  loginMode === "parent"
                    ? "bg-forest text-white shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Parent &amp; Student
              </button>
            </div>

            {loginMode === "staff" ? (
              <>
                <div className="text-xs font-bold uppercase tracking-[0.18em] text-gold">
                  Staff Sign In
                </div>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                  Welcome back
                </h2>
                <p className="mt-1.5 text-sm text-slate-500">
                  Sign in with your authorised camp staff credentials to continue.
                </p>

                <form onSubmit={submitStaff} className="mt-6 space-y-5">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Email address
                    </label>
                    <input
                      className="input mt-2"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@institution.org"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Password
                    </label>
                    <div className="relative mt-2">
                      <input
                        className="input pr-11"
                        type={showPassword ? "text" : "password"}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                      {error}
                    </div>
                  )}

                  <button disabled={busy} className="btn w-full py-3 text-sm">
                    {busy ? "Signing in..." : "Sign in to workspace"}
                    <ArrowRight size={16} />
                  </button>
                </form>

                <div className="mt-6 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-400">
                  Staff accounts are provisioned by the Camp Administrator. Parents &amp;
                  students can switch to the <strong>Parent &amp; Student</strong> tab above.
                </div>
              </>
            ) : (
              <>
                <div className="text-xs font-bold uppercase tracking-[0.18em] text-gold">
                  Parent &amp; Student Access
                </div>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                  Student Result &amp; Notice Portal
                </h2>
                <p className="mt-1.5 text-sm text-slate-500">
                  Log in with your <strong>Registration ID</strong> as username and{" "}
                  <strong>Date of Birth</strong> as password.
                </p>

                <form onSubmit={submitParent} className="mt-6 space-y-5">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Registration ID (Username)
                    </label>
                    <input
                      className="input mt-2 font-mono uppercase"
                      type="text"
                      required
                      value={regNo}
                      onChange={(e) => setRegNo(e.target.value)}
                      placeholder="IND26-B0001 or IND26-G0001"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Date of Birth (Password)
                    </label>
                    <input
                      className="input mt-2 font-mono"
                      type="date"
                      min="2006-01-01"
                      max={new Date().toISOString().slice(0, 10)}
                      required
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                    />
                  </div>

                  {error && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                      {error}
                    </div>
                  )}

                  <button disabled={busy} className="btn w-full py-3 text-sm">
                    {busy ? "Checking record..." : "Open Student Portal"}
                    <ArrowRight size={16} />
                  </button>
                </form>

                <div className="mt-6 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
                  View camp arrival check-in, dormitory seat, official notices, and
                  published admission eligibility after the camp concludes.
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
