"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import {
  MapPin,
  Users,
  Building2,
  UserCheck,
  Download,
  FileText,
  RefreshCw,
  Shield,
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

type AnalyticsRow = {
  division: string;
  zone: string;
  registered_by: string | null;
  status: string;
  total: number;
};

type ProfileRow = {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
  staff_code: string | null;
  division: string | null;
  zone: string | null;
  parent_user_id: string | null;
  active: boolean;
};

export default function DivisionsPage() {
  const { can, profile } = useAuth();
  const isDivHead = profile?.role === "divisional_head";
  const myDivision = (profile?.division || "").trim();
  const canView = can("divisions", "view");
  const canExport = can("divisions", "export");

  const [analytics, setAnalytics] = useState<AnalyticsRow[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [{ data: agg }, { data: profs }] = await Promise.all([
      supabase.rpc("get_registration_analytics"),
      supabase
        .from("profiles")
        .select("id,full_name,email,role,staff_code,division,zone,parent_user_id,active")
        .in("role", ["divisional_head", "sub_user", "joint_director", "super_admin"])
        .order("full_name"),
    ]);

    setAnalytics(
      (agg || []).map((r: any) => ({
        division: r.division || "Unassigned",
        zone: r.zone || "Unassigned",
        registered_by: r.registered_by || null,
        status: (r.status || "pending").toLowerCase(),
        total: Number(r.total || 0),
      }))
    );
    setProfiles(profs || []);
    setLoading(false);
  };

  useEffect(() => {
    if (canView) load();
  }, [canView]);

  const profileMap = useMemo(
    () => new Map(profiles.map((p) => [p.id, p])),
    [profiles]
  );

  // Division-level aggregation
  const divisionSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        division: string;
        total: number;
        pending: number;
        verified: number;
        approved: number;
        heads: string[];
        subUsersCount: number;
      }
    >();

    const ensure = (div: string) => {
      const key = div.trim() || "Unassigned";
      if (!map.has(key)) {
        map.set(key, {
          division: key,
          total: 0,
          pending: 0,
          verified: 0,
          approved: 0,
          heads: [],
          subUsersCount: 0,
        });
      }
      return map.get(key)!;
    };

    profiles.forEach((p) => {
      if (!p.division) return;
      const entry = ensure(p.division);
      if (p.role === "divisional_head") {
        entry.heads.push(p.full_name);
      } else if (p.role === "sub_user") {
        entry.subUsersCount += 1;
      }
    });

    analytics.forEach((a) => {
      const entry = ensure(a.division);
      entry.total += a.total;
      if (a.status === "pending") entry.pending += a.total;
      else if (a.status === "verified") entry.verified += a.total;
      else if (a.status === "approved") entry.approved += a.total;
    });

    return Array.from(map.values()).sort((a, b) => b.total - a.total || a.division.localeCompare(b.division));
  }, [analytics, profiles]);

  // Zone-level aggregation (handles multiple sub-users in same zone)
  const zoneSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        division: string;
        zone: string;
        total: number;
        pending: number;
        verified: number;
        approved: number;
        subUsers: string[];
      }
    >();

    const keyFor = (div: string, zone: string) =>
      `${(div || "Unassigned").trim()}|||${(zone || "Unassigned").trim()}`;

    const ensure = (div: string, zone: string) => {
      const d = (div || "Unassigned").trim();
      const z = (zone || "Unassigned").trim();
      const k = keyFor(d, z);
      if (!map.has(k)) {
        map.set(k, {
          division: d,
          zone: z,
          total: 0,
          pending: 0,
          verified: 0,
          approved: 0,
          subUsers: [],
        });
      }
      return map.get(k)!;
    };

    profiles.forEach((p) => {
      if (p.role === "sub_user" && (p.division || p.zone)) {
        const div = (p.division || "Unassigned").trim();
        if (isDivHead && myDivision && div.toLowerCase() !== myDivision.toLowerCase()) {
          return;
        }
        const entry = ensure(div, p.zone || "Unassigned");
        entry.subUsers.push(p.full_name);
      }
    });

    analytics.forEach((a) => {
      if (
        isDivHead &&
        myDivision &&
        a.division.toLowerCase() !== myDivision.toLowerCase() &&
        a.division !== "Unassigned"
      ) {
        return;
      }
      const entry = ensure(
        isDivHead && myDivision ? myDivision : a.division,
        a.zone === "Unassigned" && isDivHead ? "Division Direct" : a.zone
      );
      entry.total += a.total;
      if (a.status === "pending") entry.pending += a.total;
      else if (a.status === "verified") entry.verified += a.total;
      else if (a.status === "approved") entry.approved += a.total;
    });

    return Array.from(map.values())
      .filter((z) => divisionFilter === "all" || z.division === divisionFilter)
      .sort((a, b) => b.total - a.total || a.division.localeCompare(b.division));
  }, [analytics, profiles, divisionFilter, isDivHead, myDivision]);

  // Per-user counts (Divisional Heads & Sub-Users)
  const userBreakdown = useMemo(() => {
    const directMap = new Map<string, number>();
    analytics.forEach((a) => {
      if (!a.registered_by) return;
      directMap.set(a.registered_by, (directMap.get(a.registered_by) || 0) + a.total);
    });

    const subUsersByHead = new Map<string, string[]>();
    profiles.forEach((p) => {
      if (p.parent_user_id) {
        const arr = subUsersByHead.get(p.parent_user_id) || [];
        arr.push(p.id);
        subUsersByHead.set(p.parent_user_id, arr);
      }
    });

    return profiles
      .filter((p) => p.role === "divisional_head" || p.role === "sub_user")
      .filter((p) => {
        if (!isDivHead) return true;
        return (
          p.id === profile?.id ||
          p.parent_user_id === profile?.id ||
          (myDivision &&
            p.role === "sub_user" &&
            (p.division || "").trim().toLowerCase() === myDivision.toLowerCase())
        );
      })
      .filter((p) => divisionFilter === "all" || (p.division || "Unassigned") === divisionFilter)
      .map((p) => {
        const direct = directMap.get(p.id) || 0;
        const subIds = subUsersByHead.get(p.id) || [];
        const subTotal = subIds.reduce((sum, sid) => sum + (directMap.get(sid) || 0), 0);
        const parent = p.parent_user_id ? profileMap.get(p.parent_user_id) : null;
        return {
          ...p,
          parentName: parent?.full_name || "—",
          subUsersCount: subIds.length,
          directCount: direct,
          teamTotal: p.role === "divisional_head" ? direct + subTotal : direct,
        };
      })
      .sort((a, b) => b.teamTotal - a.teamTotal || a.full_name.localeCompare(b.full_name));
  }, [analytics, profiles, profileMap, divisionFilter]);

  if (!canView) {
    return (
      <div className="card p-10 text-center">
        <Shield size={28} className="mx-auto text-slate-400" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Restricted access</h2>
        <p className="mt-1 text-sm text-slate-500">
          Your role does not have access to Division & Zone Analytics.
        </p>
      </div>
    );
  }

  const totalStudents = analytics.reduce((s, r) => s + r.total, 0);
  const headCount = isDivHead
    ? 1
    : profiles.filter((p) => p.role === "divisional_head").length;
  const subCount = userBreakdown.filter((p) => p.role === "sub_user").length;

  const divCols: ExportColumn[] = [
    { key: "division", label: "Division" },
    { key: "headsLabel", label: "Divisional Head(s)" },
    { key: "subUsersCount", label: "Sub-Users" },
    { key: "total", label: "Total Registered" },
    { key: "pending", label: "Pending" },
    { key: "verified", label: "Verified" },
    { key: "approved", label: "Approved" },
  ];

  const userCols: ExportColumn[] = [
    { key: "staff_code", label: "Staff ID" },
    { key: "full_name", label: "Name" },
    { key: "roleLabel", label: "Role" },
    { key: "division", label: "Division" },
    { key: "zone", label: "Zone" },
    { key: "parentName", label: "Reports To" },
    { key: "directCount", label: "Direct Reg." },
    { key: "teamTotal", label: "Total (with Sub-Users)" },
  ];

  const divExportRows = divisionSummary.map((d) => ({
    ...d,
    headsLabel: d.heads.join(", ") || "—",
  }));

  const userExportRows = userBreakdown.map((u) => ({
    ...u,
    staff_code: u.staff_code || "—",
    division: u.division || "—",
    zone: u.zone || "—",
    roleLabel: u.role === "divisional_head" ? "Divisional Head" : "Zone Sub-User",
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            {profile?.role === "divisional_head"
              ? `${profile.division || "Division"} Overview`
              : "Joint Director & Command Analytics"}
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            {isDivHead
              ? `${myDivision || "My Division"} & Zones`
              : "Divisions, Zones & Sub-User Counts"}
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            {isDivHead
              ? "Monitor zones and sub-user registration counts under your division."
              : "Track total student registrations across every division, zone, divisional head, and zone sub-user."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isDivHead && (
            <select
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value)}
              className="input w-auto text-xs font-semibold"
            >
              <option value="all">All Divisions</option>
              {divisionSummary.map((d) => (
                <option key={d.division} value={d.division}>
                  {d.division}
                </option>
              ))}
            </select>
          )}

          {canExport && (
            <>
              {!isDivHead && (
                <button
                  onClick={() =>
                    exportRowsToCsv(
                      divExportRows,
                      divCols,
                      "induccion-divisions-summary.csv"
                    )
                  }
                  disabled={!divExportRows.length}
                  className="btn-secondary"
                >
                  <Download size={15} /> Divisions CSV
                </button>
              )}
              <button
                onClick={() =>
                  exportRowsToCsv(
                    userExportRows,
                    userCols,
                    "induccion-zone-users-counts.csv"
                  )
                }
                disabled={!userExportRows.length}
                className="btn-secondary"
              >
                <Download size={15} /> Counts CSV
              </button>
              <button
                onClick={() =>
                  exportRowsToPdf(userExportRows, userCols, {
                    title: isDivHead
                      ? `${myDivision || "Division"} Registration Counts`
                      : "Division, Zone & User Registration Counts",
                    filename: "induccion-division-user-counts.pdf",
                  })
                }
                disabled={!userExportRows.length}
                className="btn-secondary"
              >
                <FileText size={15} /> PDF
              </button>
            </>
          )}
          <button onClick={load} disabled={loading} className="btn">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Total Registrations",
            val: totalStudents,
            icon: Users,
            accent: "bg-emerald-50 text-forest border-emerald-100",
          },
          {
            label: "Divisions",
            val: divisionSummary.length,
            icon: Building2,
            accent: "bg-amber-50 text-amber-800 border-amber-100",
          },
          {
            label: "Active Zones",
            val: zoneSummary.length,
            icon: MapPin,
            accent: "bg-sky-50 text-sky-800 border-sky-100",
          },
          {
            label: "Heads / Sub-Users",
            val: `${headCount} / ${subCount}`,
            icon: UserCheck,
            accent: "bg-mint-soft text-forest border-emerald-100",
          },
        ].map(({ label, val, icon: Icon, accent }) => (
          <div key={label} className="card p-5 flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {label}
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900">
                {loading ? "—" : val}
              </div>
            </div>
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl border ${accent}`}
            >
              <Icon size={20} />
            </div>
          </div>
        ))}
      </div>

      {/* Chart + Division Table (Divisional Heads see only their zones chart; Joint Director/Admin sees all divisions) */}
      {!isDivHead ? (
        <div className="grid gap-6 xl:grid-cols-5">
          <div className="card p-6 xl:col-span-2">
            <h2 className="text-base font-bold text-slate-900">
              Registrations by Division
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Live student intake across divisions
            </p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={divisionSummary.slice(0, 10)}
                  layout="vertical"
                  margin={{ left: 10, right: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#edf2ef" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="division"
                    width={120}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip />
                  <Bar dataKey="total" fill="#123D35" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card overflow-hidden xl:col-span-3">
            <div className="flex items-center justify-between border-b border-[#e8eeea] px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Division Breakdown</h2>
                <p className="text-xs text-slate-500">
                  Click a division row to filter zones and sub-users below
                </p>
              </div>
              {divisionFilter !== "all" && (
                <button
                  onClick={() => setDivisionFilter("all")}
                  className="text-xs font-semibold text-forest hover:underline"
                >
                  Show all divisions
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Division</th>
                    <th>Divisional Head(s)</th>
                    <th>Sub-Users</th>
                    <th>Total</th>
                    <th>Approved</th>
                  </tr>
                </thead>
                <tbody>
                  {divisionSummary.map((d) => (
                    <tr
                      key={d.division}
                      onClick={() =>
                        setDivisionFilter(
                          divisionFilter === d.division ? "all" : d.division
                        )
                      }
                      className={`cursor-pointer ${
                        divisionFilter === d.division ? "bg-mint-soft/70" : ""
                      }`}
                    >
                      <td className="font-bold text-slate-900">{d.division}</td>
                      <td className="text-xs text-slate-600">
                        {d.heads.length ? d.heads.join(", ") : "—"}
                      </td>
                      <td>{d.subUsersCount}</td>
                      <td className="font-extrabold text-forest">{d.total}</td>
                      <td>{d.approved}</td>
                    </tr>
                  ))}
                  {!divisionSummary.length && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-sm text-slate-400">
                        {loading ? "Loading division data..." : "No division records yet."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="card p-6">
          <h2 className="text-base font-bold text-slate-900">
            Registrations by Zone ({myDivision || "My Division"})
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Live student intake across zones under your division
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={zoneSummary} barSize={38}>
                <CartesianGrid strokeDasharray="3 3" stroke="#edf2ef" vertical={false} />
                <XAxis dataKey="zone" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="total" fill="#123D35" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Zone Breakdown */}
      <div className="card overflow-hidden">
        <div className="border-b border-[#e8eeea] px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">
            Zone-wise Registrations
          </h2>
          <p className="text-xs text-slate-500">
            Shows every zone, assigned sub-users (including multiple sub-users in the same
            zone), and registration counts
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>Division</th>
                <th>Zone</th>
                <th>Assigned Sub-User(s)</th>
                <th>Total</th>
                <th>Pending</th>
                <th>Verified</th>
                <th>Approved</th>
              </tr>
            </thead>
            <tbody>
              {zoneSummary.map((z) => (
                <tr key={`${z.division}-${z.zone}`}>
                  <td className="font-semibold text-slate-800">{z.division}</td>
                  <td>
                    <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-forest">
                      {z.zone}
                    </span>
                  </td>
                  <td className="text-xs text-slate-600">
                    {z.subUsers.length ? z.subUsers.join(", ") : "—"}
                  </td>
                  <td className="font-extrabold text-slate-900">{z.total}</td>
                  <td>{z.pending}</td>
                  <td>{z.verified}</td>
                  <td>{z.approved}</td>
                </tr>
              ))}
              {!zoneSummary.length && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-slate-400">
                    No zone registrations yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Divisional Heads & Sub-Users Count Table */}
      <div className="card overflow-hidden">
        <div className="border-b border-[#e8eeea] px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">
            Divisional Heads & Sub-Users Registration Tracker
          </h2>
          <p className="text-xs text-slate-500">
            Individual and team registration totals per Divisional Head and Zone Sub-User
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Role</th>
                <th>Division</th>
                <th>Zone</th>
                <th>Reports To</th>
                <th>Direct</th>
                <th>Team Total</th>
              </tr>
            </thead>
            <tbody>
              {userBreakdown.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                      {u.staff_code || "—"}
                    </span>
                  </td>
                  <td className="font-semibold text-slate-900">{u.full_name}</td>
                  <td>
                    <span className="rounded-full border border-[#d6e2dc] bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-forest">
                      {u.role === "divisional_head" ? "Divisional Head" : "Zone Sub-User"}
                    </span>
                  </td>
                  <td>{u.division || "—"}</td>
                  <td>{u.zone || "—"}</td>
                  <td className="text-xs text-slate-500">{u.parentName}</td>
                  <td className="font-semibold">{u.directCount}</td>
                  <td className="font-extrabold text-forest">{u.teamTotal}</td>
                </tr>
              ))}
              {!userBreakdown.length && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sm text-slate-400">
                    No divisional heads or sub-users found for this filter.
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
