"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "./Providers";
import {
  isDivisionOrZoneRole,
  studentBelongsToUserScope,
} from "@/lib/permissions";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import {
  VIVA_DEFAULT_MAX,
  WRITTEN_DEFAULT_MAX,
  calcCombinedExamStats,
  compareStudentsByExamSort,
  computeStudentRanks,
  describeExamSort,
  extractClassOptions,
  type SortDirection,
  type StudentExamSortField,
} from "@/lib/examBreakdowns";
import { TablePagination, usePagination } from "./TablePagination";
import {
  ArrowUpDown,
  Award,
  CheckCircle2,
  Download,
  FileText,
  RefreshCw,
  Search,
  UserCheck,
} from "lucide-react";

type PublishedStudentResult = {
  id: string;
  registration_no: string | null;
  full_name: string;
  gender: string | null;
  class_grade: string | null;
  division: string | null;
  zone: string | null;
  institution: string | null;
  parent_name: string | null;
  parent_phone: string | null;
  registered_by: string | null;
  registered_by_name: string | null;
  team_code: string | null;
  team_name: string | null;
  arrived: boolean;
  written_exam_marks: number | null;
  written_exam_max_marks: number | null;
  viva_marks: number | null;
  viva_exam_max_marks: number | null;
  result_published: boolean;
  result_published_at: string | null;
  eligibility_status: string;
  eligibility_remarks: string | null;
  final_pass_status?: string | null;
  assigned_campus_code?: string | null;
  assigned_campus_name?: string | null;
  assigned_campus_location?: string | null;
};

const ELIG_BADGES: Record<string, string> = {
  eligible: "bg-emerald-100 text-emerald-800 border-emerald-200",
  waitlisted: "bg-amber-100 text-amber-800 border-amber-200",
  not_eligible: "bg-red-100 text-red-800 border-red-200",
  pending: "bg-slate-100 text-slate-700 border-slate-200",
};

export function PublishedResultsPanel({
  title = "Published Camp Results of Added Students",
  subtitle = "Official eligibility & final scores for students once published by Camp Administration",
}: {
  title?: string;
  subtitle?: string;
}) {
  const { profile, isViewingAsUser } = useAuth();
  const [rows, setRows] = useState<PublishedStudentResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [eligFilter, setEligFilter] = useState("all");
  const [zoneFilter, setZoneFilter] = useState("all");
  const [classFilter, setClassFilter] = useState("all");
  const [addedScope, setAddedScope] = useState<"all" | "mine">("all");
  const [sortField, setSortField] = useState<StudentExamSortField>("rank");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");

  const loadResults = async () => {
    setLoading(true);
    if (isViewingAsUser && isDivisionOrZoneRole(profile?.role)) {
      const [{ data: stu }, { data: subs }] = await Promise.all([
        supabase
          .from("students")
          .select(
            "id,registration_no,full_name,class_grade,gender,division,zone,institution,registered_by,result_published,result_published_at,eligibility_status,eligibility_remarks,written_exam_marks,viva_marks,final_pass_status"
          )
          .eq("result_published", true),
        supabase.from("profiles").select("id,full_name,role,division,parent_user_id"),
      ]);
      const pMap = new Map((subs || []).map((p: any) => [p.id, p.full_name]));
      const myDiv = (profile?.division || "").trim().toLowerCase();
      const subIds = new Set<string>(
        (subs || [])
          .filter(
            (p: any) =>
              p.role === "sub_user" &&
              (p.parent_user_id === profile?.id ||
                (myDiv && (p.division || "").trim().toLowerCase() === myDiv))
          )
          .map((p: any) => p.id)
      );
      const scoped = (stu || [])
        .filter((r: any) => studentBelongsToUserScope(r, profile, subIds))
        .map((r: any) => ({
          ...r,
          registered_by_name: r.registered_by ? pMap.get(r.registered_by) || null : null,
        }));
      setRows(scoped as PublishedStudentResult[]);
      setLoading(false);
      return;
    }

    const { data, error } = await supabase.rpc("get_my_published_student_results");
    if (!error && Array.isArray(data)) {
      setRows(data as PublishedStudentResult[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (profile?.id) loadResults();
  }, [profile?.id, profile?.role, isViewingAsUser]);

  const zoneOptions = useMemo(() => {
    const s = new Set<string>();
    rows.forEach((r) => {
      if (r.zone) s.add(r.zone);
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const classOptions = useMemo(() => extractClassOptions(rows), [rows]);

  const rankMap = useMemo(() => {
    const scope = rows.filter((r) => {
      if (classFilter === "all") return true;
      const cls = String(r.class_grade || "").trim();
      if (classFilter === "__missing__") return !cls;
      return cls === classFilter;
    });
    return computeStudentRanks(scope);
  }, [rows, classFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (addedScope === "mine" && r.registered_by !== profile?.id) return false;
      if (zoneFilter !== "all" && (r.zone || "") !== zoneFilter) return false;
      if (classFilter !== "all") {
        const cls = String(r.class_grade || "").trim();
        if (classFilter === "__missing__") {
          if (cls) return false;
        } else if (cls !== classFilter) {
          return false;
        }
      }
      if (eligFilter !== "all" && (r.eligibility_status || "pending") !== eligFilter)
        return false;
      if (!q) return true;
      return (
        r.full_name?.toLowerCase().includes(q) ||
        r.registration_no?.toLowerCase().includes(q) ||
        r.class_grade?.toLowerCase().includes(q) ||
        r.zone?.toLowerCase().includes(q) ||
        r.institution?.toLowerCase().includes(q) ||
        r.registered_by_name?.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) =>
      compareStudentsByExamSort(
        a,
        b,
        sortField,
        sortDir,
        rankMap,
        a.written_exam_max_marks || WRITTEN_DEFAULT_MAX,
        a.viva_exam_max_marks || VIVA_DEFAULT_MAX
      )
    );
  }, [
    rows,
    addedScope,
    zoneFilter,
    classFilter,
    eligFilter,
    search,
    profile?.id,
    sortField,
    sortDir,
    rankMap,
  ]);

  const {
    page,
    setPage,
    pageSize,
    setPageSize,
    pagedItems: pagedFiltered,
  } = usePagination(filtered, 10);

  const counts = useMemo(() => {
    return {
      total: rows.length,
      mine: rows.filter((r) => r.registered_by === profile?.id).length,
      eligible: rows.filter((r) => r.eligibility_status === "eligible").length,
      waitlisted: rows.filter((r) => r.eligibility_status === "waitlisted").length,
      notEligible: rows.filter((r) => r.eligibility_status === "not_eligible").length,
    };
  }, [rows, profile?.id]);

  const exportColumns: ExportColumn[] = [
    {
      key: "id",
      label: "Rank",
      format: (_, r) => {
        const rk = rankMap.get(String(r.id));
        return rk !== undefined ? `#${rk}` : "—";
      },
    },
    { key: "registration_no", label: "Reg ID" },
    { key: "full_name", label: "Student Name" },
    { key: "class_grade", label: "Class" },
    { key: "gender", label: "Gender" },
    { key: "division", label: "Division" },
    { key: "zone", label: "Zone" },
    { key: "registered_by_name", label: "Added By" },
    {
      key: "written_exam_marks",
      label: "Written",
      format: (v, r) =>
        v !== null && v !== undefined
          ? `${v}/${r.written_exam_max_marks || WRITTEN_DEFAULT_MAX}`
          : "—",
    },
    {
      key: "viva_marks",
      label: "Viva",
      format: (v, r) =>
        v !== null && v !== undefined
          ? `${v}/${r.viva_exam_max_marks || VIVA_DEFAULT_MAX}`
          : "—",
    },
    {
      key: "id",
      label: "Total (%)",
      format: (_, r) => {
        const st = calcCombinedExamStats(
          r.written_exam_marks,
          r.viva_marks,
          r.written_exam_max_marks || WRITTEN_DEFAULT_MAX,
          r.viva_exam_max_marks || VIVA_DEFAULT_MAX
        );
        return st.totalObtained !== null
          ? `${st.totalObtained}/${st.totalMax} (${st.percentageText})`
          : "—";
      },
    },
    {
      key: "eligibility_status",
      label: "Result / Eligibility",
      format: (v) => String(v || "pending").replaceAll("_", " ").toUpperCase(),
    },
    {
      key: "assigned_campus_name",
      label: "TGCIS Campus",
      format: (v, r) => (v ? `${r.assigned_campus_code || ""} · ${v}` : "—"),
    },
    { key: "eligibility_remarks", label: "Remarks" },
  ];

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eaf0ec] px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint-soft text-forest shrink-0">
            <Award size={19} />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">{title}</h2>
            <p className="text-xs text-slate-500">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadResults}
            className="btn-secondary py-1.5 px-3 text-xs"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          {filtered.length > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportRowsToCsv(filtered, exportColumns, "published-camp-results")
                }
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                <Download size={13} /> CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  exportRowsToPdf(filtered, exportColumns, {
                    title:
                      sortField === "rank"
                        ? "Published Student Rank List"
                        : "Published Student Results",
                    subtitle: [
                      [profile?.division, profile?.zone].filter(Boolean).join(" · ") ||
                        "Camp Results",
                      classFilter === "all"
                        ? "All Classes"
                        : classFilter === "__missing__"
                        ? "Class: Unassigned"
                        : `Class: ${classFilter}`,
                      `Order: ${describeExamSort(sortField, sortDir)}`,
                    ]
                      .filter(Boolean)
                      .join(" · "),
                    filename: "published-camp-results",
                  })
                }
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                <FileText size={13} /> PDF
              </button>
            </>
          )}
        </div>
      </div>

      {/* Summary Bar & Filters */}
      <div className="space-y-3 border-b border-[#edf2ef] bg-[#f8faf9] px-6 py-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg bg-white border border-[#dce4df] px-2.5 py-1 font-semibold text-slate-700">
            Published: <strong className="text-slate-900">{counts.total}</strong>
          </span>
          <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-semibold text-emerald-800">
            Eligible: <strong>{counts.eligible}</strong>
          </span>
          <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 font-semibold text-amber-800">
            Waitlisted: <strong>{counts.waitlisted}</strong>
          </span>
          <span className="rounded-lg bg-red-50 border border-red-200 px-2.5 py-1 font-semibold text-red-700">
            Not Eligible: <strong>{counts.notEligible}</strong>
          </span>
          <span className="rounded-lg bg-mint-soft border border-emerald-200 px-2.5 py-1 font-semibold text-forest">
            Added By Me: <strong>{counts.mine}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-1 min-w-[200px] items-center gap-2 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5">
            <Search size={14} className="text-slate-400 shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student name, Reg ID, zone, institution..."
              className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 outline-none"
            />
          </div>

          <div className="flex rounded-xl border border-[#dce4df] bg-white p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setAddedScope("all")}
              className={`rounded-lg px-2.5 py-1 transition ${
                addedScope === "all" ? "bg-forest text-white" : "text-slate-600"
              }`}
            >
              All ({counts.total})
            </button>
            <button
              type="button"
              onClick={() => setAddedScope("mine")}
              className={`rounded-lg px-2.5 py-1 transition ${
                addedScope === "mine" ? "bg-forest text-white" : "text-slate-600"
              }`}
            >
              My Added ({counts.mine})
            </button>
          </div>

          {zoneOptions.length > 1 && (
            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
            >
              <option value="all">All Zones</option>
              {zoneOptions.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          )}

          {classOptions.length > 0 && (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
            >
              <option value="all">All Classes</option>
              {classOptions.map((c) => (
                <option key={c} value={c}>
                  Class: {c}
                </option>
              ))}
              <option value="__missing__">No Class Set</option>
            </select>
          )}

          <select
            value={eligFilter}
            onChange={(e) => setEligFilter(e.target.value)}
            className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
          >
            <option value="all">All Results</option>
            <option value="eligible">Eligible / Selected</option>
            <option value="waitlisted">Waitlisted</option>
            <option value="not_eligible">Not Eligible</option>
            <option value="pending">Pending</option>
          </select>

          <div className="inline-flex items-center gap-1 rounded-xl border border-[#dce4df] bg-white p-0.5">
            <select
              aria-label="Sort published results by"
              value={sortField}
              onChange={(e) => {
                const next = e.target.value as StudentExamSortField;
                setSortField(next);
                setSortDir(
                  next === "total" || next === "written" || next === "viva"
                    ? "desc"
                    : "asc"
                );
              }}
              className="bg-transparent px-2 py-1 text-xs font-semibold text-slate-700 outline-none"
            >
              <option value="rank">Sort: Rank</option>
              <option value="total">Sort: Total Score</option>
              <option value="written">Sort: Written</option>
              <option value="viva">Sort: Viva</option>
              <option value="class">Sort: Class</option>
              <option value="name">Sort: Name</option>
              <option value="reg">Sort: Reg ID</option>
            </select>
            <button
              type="button"
              onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
              className="inline-flex items-center gap-1 rounded-lg bg-[#f8faf9] border border-[#dce4df] px-2 py-1 text-xs font-bold text-forest hover:bg-mint-soft"
              title="Toggle Ascending / Descending"
            >
              <ArrowUpDown size={12} />
              {sortDir === "asc" ? "Asc ↑" : "Desc ↓"}
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-400">
          Loading published results…
        </div>
      ) : !rows.length ? (
        <div className="py-10 px-6 text-center space-y-1.5">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
            <UserCheck size={18} />
          </div>
          <div className="text-sm font-semibold text-slate-700">
            No Camp Results Published Yet
          </div>
          <p className="text-xs text-slate-500">
            Once the Camp Administrator publishes results for your added students, their eligibility and scores will appear here automatically — even after the registration window closes.
          </p>
        </div>
      ) : !filtered.length ? (
        <div className="py-10 text-center text-sm text-slate-400">
          No published results match the current filter.
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-[#eef2ef]">
            {pagedFiltered.map((r) => {
              const rank = rankMap.get(String(r.id));
              return (
              <div key={r.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      {rank !== undefined && (
                        <span className="rounded-full bg-mint-soft px-2 py-0.5 font-mono text-[11px] font-extrabold text-forest">
                          #{rank}
                        </span>
                      )}
                      <div className="font-bold text-sm text-slate-900">{r.full_name}</div>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-forest">
                        {r.registration_no || "—"}
                      </span>{" "}
                      · {[r.class_grade, r.gender, r.zone].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      ELIG_BADGES[r.eligibility_status] || ELIG_BADGES.pending
                    }`}
                  >
                    {String(r.eligibility_status || "pending").replaceAll("_", " ")}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl bg-[#f8faf9] p-2.5 text-xs">
                  <div>
                    <span className="block text-[10px] uppercase text-slate-400">Written</span>
                    <span className="font-mono font-bold text-slate-900">
                      {r.written_exam_marks !== null && r.written_exam_marks !== undefined
                        ? `${r.written_exam_marks}/${r.written_exam_max_marks || WRITTEN_DEFAULT_MAX}`
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-slate-400">Viva</span>
                    <span className="font-mono font-bold text-slate-900">
                      {r.viva_marks !== null && r.viva_marks !== undefined
                        ? `${r.viva_marks}/${r.viva_exam_max_marks || VIVA_DEFAULT_MAX}`
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-slate-400">Total &amp; %</span>
                    <span className="font-mono font-extrabold text-forest">
                      {(() => {
                        const st = calcCombinedExamStats(
                          r.written_exam_marks,
                          r.viva_marks,
                          r.written_exam_max_marks || WRITTEN_DEFAULT_MAX,
                          r.viva_exam_max_marks || VIVA_DEFAULT_MAX
                        );
                        return st.totalObtained !== null
                          ? `${st.totalObtained}/${st.totalMax} (${st.percentageText})`
                          : "—";
                      })()}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-slate-400">Added By</span>
                    <span className="truncate block font-medium text-slate-700">
                      {r.registered_by === profile?.id
                        ? "Me"
                        : r.registered_by_name || "—"}
                    </span>
                  </div>
                </div>
                {r.eligibility_remarks && (
                  <div className="text-xs text-slate-600">{r.eligibility_remarks}</div>
                )}
              </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Reg ID</th>
                  <th>Student Name</th>
                  <th>Class / Gender</th>
                  <th>Zone</th>
                  <th>Added By</th>
                  <th>Written</th>
                  <th>Viva</th>
                  <th>Total (%)</th>
                  <th>Eligibility</th>
                  <th>TGCIS Campus</th>
                  <th>Remarks</th>
                </tr>
              </thead>
              <tbody>
                {pagedFiltered.map((r) => {
                  const rank = rankMap.get(String(r.id));
                  return (
                  <tr key={r.id}>
                    <td>
                      {rank !== undefined ? (
                        <span className="inline-flex rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-extrabold text-forest">
                          #{rank}
                        </span>
                      ) : (
                        <span className="font-mono text-xs text-slate-300">—</span>
                      )}
                    </td>
                    <td className="font-mono text-xs font-semibold text-forest">
                      {r.registration_no || "—"}
                    </td>
                    <td>
                      <div className="font-semibold text-slate-900">{r.full_name}</div>
                      {r.institution && (
                        <div className="text-[11px] text-slate-400">{r.institution}</div>
                      )}
                    </td>
                    <td className="text-xs text-slate-600">
                      {[r.class_grade, r.gender].filter(Boolean).join(" · ") || "—"}
                    </td>
                    <td className="text-xs text-slate-700">{r.zone || "Division Direct"}</td>
                    <td className="text-xs text-slate-600">
                      {r.registered_by === profile?.id ? (
                        <span className="inline-flex items-center gap-1 rounded bg-mint-soft px-2 py-0.5 font-semibold text-forest">
                          <CheckCircle2 size={11} /> Me
                        </span>
                      ) : (
                        r.registered_by_name || "—"
                      )}
                    </td>
                    <td className="font-mono text-xs font-bold text-slate-800">
                      {r.written_exam_marks !== null && r.written_exam_marks !== undefined
                        ? `${r.written_exam_marks}/${r.written_exam_max_marks || WRITTEN_DEFAULT_MAX}`
                        : "—"}
                    </td>
                    <td className="font-mono text-xs font-bold text-slate-800">
                      {r.viva_marks !== null && r.viva_marks !== undefined
                        ? `${r.viva_marks}/${r.viva_exam_max_marks || VIVA_DEFAULT_MAX}`
                        : "—"}
                    </td>
                    <td className="font-mono text-xs font-extrabold text-forest">
                      {(() => {
                        const st = calcCombinedExamStats(
                          r.written_exam_marks,
                          r.viva_marks,
                          r.written_exam_max_marks || WRITTEN_DEFAULT_MAX,
                          r.viva_exam_max_marks || VIVA_DEFAULT_MAX
                        );
                        return st.totalObtained !== null
                          ? `${st.totalObtained}/${st.totalMax} (${st.percentageText})`
                          : "—";
                      })()}
                    </td>
                    <td>
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          ELIG_BADGES[r.eligibility_status] || ELIG_BADGES.pending
                        }`}
                      >
                        {String(r.eligibility_status || "pending").replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="text-xs font-semibold text-forest">
                      {r.assigned_campus_name
                        ? `${r.assigned_campus_code ? `${r.assigned_campus_code} · ` : ""}${r.assigned_campus_name}`
                        : "—"}
                    </td>
                    <td className="text-xs text-slate-600 max-w-xs truncate">
                      {r.eligibility_remarks || "—"}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <TablePagination
            page={page}
            pageSize={pageSize}
            totalItems={filtered.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </>
      )}
    </div>
  );
}
