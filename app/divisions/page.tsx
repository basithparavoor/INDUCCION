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
  Plus,
  X,
  Search,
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

type DivisionZoneRow = {
  id: string;
  division: string;
  head_id: string | null;
  zone_name: string;
};

export default function DivisionsPage() {
  const { can, profile } = useAuth();
  const isDivHead = profile?.role === "divisional_head";
  const myDivision = (profile?.division || "").trim();
  const canView = can("divisions", "view");
  const canExport = can("divisions", "export");
  const canManageZones =
    profile?.role === "super_admin" ||
    profile?.role === "camp_director" ||
    profile?.role === "camp_coordinator";

  const [analytics, setAnalytics] = useState<AnalyticsRow[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [divisionZones, setDivisionZones] = useState<DivisionZoneRow[]>([]);
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [zoneSearch, setZoneSearch] = useState("");
  const [trackerRoleFilter, setTrackerRoleFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [addZoneOpen, setAddZoneOpen] = useState(false);
  const [zoneHeadId, setZoneHeadId] = useState("");
  const [zoneDivision, setZoneDivision] = useState("");
  const [zoneNameInput, setZoneNameInput] = useState("");
  const [savingZone, setSavingZone] = useState(false);
  const [zoneFeedback, setZoneFeedback] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const [{ data: agg }, { data: profs }, { data: dz }] = await Promise.all([
      supabase.rpc("get_registration_analytics"),
      supabase
        .from("profiles")
        .select("id,full_name,email,role,staff_code,division,zone,parent_user_id,active")
        .in("role", ["divisional_head", "sub_user", "joint_director", "super_admin"])
        .order("full_name"),
      supabase
        .from("division_zones")
        .select("id,division,head_id,zone_name")
        .order("zone_name", { ascending: true }),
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
    setDivisionZones((dz as DivisionZoneRow[]) || []);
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

    divisionZones.forEach((dz) => {
      if (dz.division) ensure(dz.division);
    });

    analytics.forEach((a) => {
      const entry = ensure(a.division);
      entry.total += a.total;
      if (a.status === "pending") entry.pending += a.total;
      else if (a.status === "verified") entry.verified += a.total;
      else if (a.status === "approved") entry.approved += a.total;
    });

    return Array.from(map.values()).sort((a, b) => b.total - a.total || a.division.localeCompare(b.division));
  }, [analytics, profiles, divisionZones]);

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

    divisionZones.forEach((dz) => {
      const div = (dz.division || "Unassigned").trim();
      if (
        isDivHead &&
        myDivision &&
        div.toLowerCase() !== myDivision.toLowerCase() &&
        dz.head_id !== profile?.id
      ) {
        return;
      }
      ensure(div, dz.zone_name);
    });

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

    const q = zoneSearch.trim().toLowerCase();
    return Array.from(map.values())
      .filter((z) => divisionFilter === "all" || z.division === divisionFilter)
      .filter(
        (z) =>
          !q ||
          z.division.toLowerCase().includes(q) ||
          z.zone.toLowerCase().includes(q) ||
          z.subUsers.some((su) => su.toLowerCase().includes(q))
      )
      .sort((a, b) => b.total - a.total || a.division.localeCompare(b.division));
  }, [analytics, profiles, divisionZones, divisionFilter, zoneSearch, isDivHead, myDivision, profile?.id]);

  const divisionalHeadsList = useMemo(
    () => profiles.filter((p) => p.role === "divisional_head"),
    [profiles]
  );

  const handleSaveQuickZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const divTrim = zoneDivision.trim();
    const zoneTrim = zoneNameInput.trim();
    if (!divTrim || !zoneTrim) {
      setZoneFeedback("Division and Zone name are required.");
      return;
    }
    setSavingZone(true);
    setZoneFeedback(null);
    const { error } = await supabase.from("division_zones").upsert(
      {
        division: divTrim,
        head_id: zoneHeadId || null,
        zone_name: zoneTrim,
      },
      { onConflict: "division,zone_name" }
    );
    setSavingZone(false);
    if (error) {
      setZoneFeedback(error.message);
      return;
    }
    setAddZoneOpen(false);
    setZoneHeadId("");
    setZoneDivision("");
    setZoneNameInput("");
    await load();
  };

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

    const q = zoneSearch.trim().toLowerCase();
    return profiles
      .filter((p) => p.role === "divisional_head" || p.role === "sub_user")
      .filter((p) => trackerRoleFilter === "all" || p.role === trackerRoleFilter)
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
      .filter(
        (p) =>
          !q ||
          [p.full_name, p.staff_code, p.division, p.zone]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))
      )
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
  }, [analytics, profiles, profileMap, divisionFilter, zoneSearch, trackerRoleFilter, isDivHead, myDivision, profile?.id]);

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
          <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5">
            <Search size={14} className="text-slate-400 shrink-0" />
            <input
              value={zoneSearch}
              onChange={(e) => setZoneSearch(e.target.value)}
              placeholder="Filter zone, user, division..."
              className="w-40 bg-transparent text-xs text-slate-800 placeholder:text-slate-400 outline-none"
            />
          </div>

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

          <select
            value={trackerRoleFilter}
            onChange={(e) => setTrackerRoleFilter(e.target.value)}
            className="input w-auto text-xs font-semibold"
          >
            <option value="all">All Roles</option>
            <option value="divisional_head">Divisional Heads</option>
            <option value="sub_user">Zone Sub-Users</option>
          </select>

          {(zoneSearch || divisionFilter !== "all" || trackerRoleFilter !== "all") && (
            <button
              type="button"
              onClick={() => {
                setZoneSearch("");
                setDivisionFilter("all");
                setTrackerRoleFilter("all");
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              <X size={12} /> Clear
            </button>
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
          {canManageZones && (
            <button
              onClick={() => {
                setZoneFeedback(null);
                setZoneHeadId("");
                setZoneDivision(divisionFilter !== "all" ? divisionFilter : "");
                setZoneNameInput("");
                setAddZoneOpen(true);
              }}
              className="btn-secondary"
            >
              <Plus size={15} /> Add Zone
            </button>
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
            {/* Mobile Division Cards */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {divisionSummary.map((d) => (
                <div
                  key={d.division}
                  onClick={() =>
                    setDivisionFilter(divisionFilter === d.division ? "all" : d.division)
                  }
                  className={`p-4 space-y-2 cursor-pointer ${
                    divisionFilter === d.division ? "bg-mint-soft/70" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-sm text-slate-900">{d.division}</div>
                    <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-extrabold text-forest">
                      {d.total} total
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    Head(s): {d.heads.length ? d.heads.join(", ") : "—"}
                  </div>
                  <div className="flex gap-4 text-xs text-slate-600">
                    <span>Sub-Users: {d.subUsersCount}</span>
                    <span>Approved: {d.approved}</span>
                  </div>
                </div>
              ))}
              {!divisionSummary.length && (
                <div className="py-8 text-center text-sm text-slate-400">
                  {loading ? "Loading division data..." : "No division records yet."}
                </div>
              )}
            </div>
            <div className="hidden md:block overflow-x-auto">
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
        {/* Mobile Zone Cards */}
        <div className="md:hidden divide-y divide-[#eef2ef]">
          {zoneSummary.map((z) => (
            <div key={`${z.division}-${z.zone}`} className="p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-forest">
                    {z.zone}
                  </span>
                  <div className="mt-1 text-xs font-medium text-slate-500">
                    {z.division}
                  </div>
                </div>
                <span className="font-mono text-lg font-extrabold text-slate-900">
                  {z.total}
                </span>
              </div>
              <div className="text-xs text-slate-600">
                Sub-User(s): {z.subUsers.length ? z.subUsers.join(", ") : "—"}
              </div>
              <div className="flex gap-3 text-[11px] text-slate-500">
                <span>Pending: {z.pending}</span>
                <span>Verified: {z.verified}</span>
                <span>Approved: {z.approved}</span>
              </div>
            </div>
          ))}
          {!zoneSummary.length && (
            <div className="py-8 text-center text-sm text-slate-400">
              No zone registrations yet.
            </div>
          )}
        </div>
        <div className="hidden md:block overflow-x-auto">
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
        {/* Mobile User Tracker Cards */}
        <div className="md:hidden divide-y divide-[#eef2ef]">
          {userBreakdown.map((u) => (
            <div key={u.id} className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-sm text-slate-900">{u.full_name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    {u.staff_code && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                        {u.staff_code}
                      </span>
                    )}
                    <span className="rounded-full border border-[#d6e2dc] bg-mint-soft px-2 py-0.5 text-[11px] font-semibold text-forest">
                      {u.role === "divisional_head" ? "Divisional Head" : "Zone Sub-User"}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-lg font-extrabold text-forest">
                    {u.teamTotal}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Direct: {u.directCount}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f8faf9] p-2.5 text-xs">
                <div>
                  <span className="block text-[10px] uppercase text-slate-400">
                    Division / Zone
                  </span>
                  <span className="font-medium text-slate-800">
                    {[u.division, u.zone].filter(Boolean).join(" · ") || "—"}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-slate-400">
                    Reports To
                  </span>
                  <span className="font-medium text-slate-800">{u.parentName}</span>
                </div>
              </div>
            </div>
          ))}
          {!userBreakdown.length && (
            <div className="py-8 text-center text-sm text-slate-400">
              No divisional heads or sub-users found for this filter.
            </div>
          )}
        </div>
        <div className="hidden md:block overflow-x-auto">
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

      {/* Quick Add Zone Modal */}
      {addZoneOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveQuickZone}
            className="card w-full max-w-md overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Add Zone</h2>
                <p className="text-xs text-slate-500">
                  Register a zone under a Divisional Head & Division
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddZoneOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {zoneFeedback && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {zoneFeedback}
                </div>
              )}

              <label className="block text-xs font-semibold text-slate-700">
                Divisional Head (optional)
                <select
                  className="input mt-1.5"
                  value={zoneHeadId}
                  onChange={(e) => {
                    const hid = e.target.value;
                    setZoneHeadId(hid);
                    const head = divisionalHeadsList.find((h) => h.id === hid);
                    if (head?.division) setZoneDivision(head.division);
                  }}
                >
                  <option value="">Select Divisional Head…</option>
                  {divisionalHeadsList.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.full_name}
                      {h.division ? ` — ${h.division}` : ""}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Division <span className="text-red-500">*</span>
                <input
                  required
                  className="input mt-1.5"
                  value={zoneDivision}
                  onChange={(e) => setZoneDivision(e.target.value)}
                  placeholder="e.g. Malappuram West"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Zone Name <span className="text-red-500">*</span>
                <input
                  required
                  className="input mt-1.5"
                  value={zoneNameInput}
                  onChange={(e) => setZoneNameInput(e.target.value)}
                  placeholder="e.g. Tirur Zone"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setAddZoneOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingZone} className="btn">
                {savingZone ? "Saving..." : "Save Zone"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
