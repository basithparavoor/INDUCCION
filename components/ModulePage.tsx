"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { campOpsWrite } from "@/lib/campWrite";
import type { ModuleKey } from "@/lib/permissions";
import { exportRowsToCsv, exportRowsToPdf } from "@/lib/export";
import { TablePagination, usePagination } from "./TablePagination";
import {
  Plus,
  RefreshCw,
  Search,
  X,
  CheckCircle2,
  AlertCircle,
  Eye,
  Pencil,
  Trash2,
  Download,
  FileText,
  SlidersHorizontal,
  Check,
  Filter,
  ArrowUpDown,
} from "lucide-react";

export type ModuleSortOption = {
  key: string;
  label: string;
  defaultDir?: "asc" | "desc";
  compare: (a: any, b: any, dir: "asc" | "desc", contextRows: any[]) => number;
};

export type ModuleFilter = {
  key: string;
  label: string;
  options?: { value: string; label: string }[];
  autoFromRows?: boolean;
  includeMissingOption?: boolean;
  missingLabel?: string;
  match?: (row: any, selectedValue: string) => boolean;
};

export type ModuleColumn = {
  key: string;
  label: string;
  defaultVisible?: boolean;
  format?: (val: any, row: any) => string;
};

export type ModuleField = {
  key: string;
  label: string;
  type?: "text" | "number" | "date" | "time" | "select" | "textarea";
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  editOnly?: boolean;
  omitFromPayload?: boolean;
  uppercase?: boolean;
  placeholder?: string;
  min?: string;
  max?: string;
  options?: { value: string; label: string }[];
  getOptions?: (form: Record<string, any>) => { value: string; label: string }[];
};

const statusColors: Record<string, string> = {
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  verified: "bg-teal-50 text-teal-700 border-teal-200",
  procured: "bg-emerald-50 text-emerald-700 border-emerald-200",
  ready: "bg-emerald-50 text-emerald-700 border-emerald-200",
  assigned: "bg-emerald-50 text-emerald-700 border-emerald-200",
  present: "bg-emerald-50 text-emerald-700 border-emerald-200",
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  quantity_to_confirm: "bg-orange-50 text-orange-800 border-orange-200",
  waitlisted: "bg-slate-100 text-slate-700 border-slate-200",
  cancelled: "bg-red-50 text-red-700 border-red-200",
};

export default function ModulePage({
  title,
  description,
  table,
  moduleKey,
  columns,
  fields = [],
  selectQuery = "*",
  statusFilterKey,
  statusFilterOptions = [],
  headerExtras,
  bannerExtra,
  refreshKey = 0,
  defaultFormValues,
  hiddenCreatePayload,
  bulkAssignField,
  filters = [],
  defaultFilterValues,
  renderHeaderWithRows,
  renderBulkActions,
  renderRowActions,
  onFieldChange,
  onExportSinglePdf,
  renderViewExtra,
  renderRowsSummary,
  rowFilter,
  campScoped = false,
  transformPayload,
  sortOptions = [],
  defaultSortKey,
  defaultSortDir = "asc",
  enrichRows,
}: {
  title: string;
  description: string;
  table: string;
  moduleKey?: ModuleKey;
  columns: ModuleColumn[];
  fields?: ModuleField[];
  selectQuery?: string;
  statusFilterKey?: string;
  statusFilterOptions?: string[];
  headerExtras?: React.ReactNode;
  bannerExtra?: React.ReactNode;
  refreshKey?: number;
  defaultFormValues?: Record<string, any>;
  hiddenCreatePayload?: Record<string, any>;
  bulkAssignField?: {
    key: string;
    label: string;
    options: { value: string; label: string }[];
  };
  filters?: ModuleFilter[];
  defaultFilterValues?: Record<string, string>;
  renderHeaderWithRows?: (
    filteredRows: any[],
    selectedRows: any[],
    reload: () => Promise<void>
  ) => React.ReactNode;
  renderBulkActions?: (
    selectedRows: any[],
    reload: () => Promise<void>,
    clearSelection: () => void
  ) => React.ReactNode;
  renderRowActions?: (
    row: any,
    reload: () => Promise<void>
  ) => React.ReactNode;
  onFieldChange?: (
    key: string,
    value: any,
    nextForm: Record<string, any>
  ) => Record<string, any>;
  onExportSinglePdf?: (row: any) => Promise<void> | void;
  renderViewExtra?: (row: any) => React.ReactNode;
  renderRowsSummary?: (
    allRows: any[],
    filteredRows: any[],
    selectedRows: any[]
  ) => React.ReactNode;
  rowFilter?: (row: any) => boolean;
  campScoped?: boolean;
  transformPayload?: (payload: Record<string, any>, mode: "create" | "edit") => Record<string, any>;
  sortOptions?: ModuleSortOption[];
  defaultSortKey?: string;
  defaultSortDir?: "asc" | "desc";
  enrichRows?: (
    filteredRows: any[],
    allScopedRows: any[],
    filterValues: Record<string, string>
  ) => any[];
}) {
  const {
    can,
    profile,
    loading: authLoading,
    activeWing,
    activeCampId,
    boysCampId,
    session,
  } = useAuth();
  const canCreate = moduleKey ? can(moduleKey, "create") : true;
  const canEdit = moduleKey ? can(moduleKey, "edit") : true;
  const canDelete = moduleKey ? can(moduleKey, "delete") : true;
  const canExport = moduleKey ? can(moduleKey, "export") : true;

  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const saveLockRef = useRef(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [filterValues, setFilterValues] = useState<Record<string, string>>(
    () => defaultFilterValues || {}
  );
  const [showFilters, setShowFilters] = useState(true);
  const [sortKey, setSortKey] = useState<string>(
    () => defaultSortKey || (sortOptions[0]?.key ?? "")
  );
  const [sortDir, setSortDir] = useState<"asc" | "desc">(defaultSortDir);

  const [visibleKeys, setVisibleKeys] = useState<string[]>(() =>
    columns.filter((c) => c.defaultVisible !== false).map((c) => c.key)
  );
  const [showColMenu, setShowColMenu] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingRow, setEditingRow] = useState<any | null>(null);
  const [viewingRow, setViewingRow] = useState<any | null>(null);
  const [deleteTargets, setDeleteTargets] = useState<string[] | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const load = async () => {
    setLoading(true);
    let q = supabase.from(table).select(selectQuery);
    if (campScoped && activeCampId) {
      if (boysCampId && activeCampId === boysCampId) {
        q = q.or(`camp_id.eq.${activeCampId},camp_id.is.null`);
      } else {
        q = q.eq("camp_id", activeCampId);
      }
    }
    const { data, error } = await q
      .order("created_at", { ascending: false })
      .limit(1000);

    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setRows(data || []);
      setSelectedIds(new Set());
    }
    setLoading(false);
  };

  const appliedDeepLinkRef = useRef<string>("");

  useEffect(() => {
    if (authLoading || !profile?.id) return;
    load();
  }, [authLoading, table, refreshKey, profile?.id, profile?.role, activeWing, activeCampId]);

  const scopedRows = useMemo(
    () => (rowFilter ? rows.filter(rowFilter) : rows),
    [rows, rowFilter]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const applyFromLocation = () => {
      const qs = window.location.search;
      if (!qs || qs === appliedDeepLinkRef.current) return;
      const params = new URLSearchParams(qs);
      const q = params.get("search");
      const viewId = params.get("view");
      if (q) setSearch(q);
      if (viewId && scopedRows.length) {
        const hit = scopedRows.find((r) => r.id === viewId);
        if (hit) {
          setViewingRow(hit);
          appliedDeepLinkRef.current = qs;
        }
      } else if (q) {
        appliedDeepLinkRef.current = qs;
      }
    };
    applyFromLocation();

    const onJump = (e: Event) => {
      const detail = (e as CustomEvent<{ id?: string; search?: string }>).detail;
      if (!detail) return;
      if (detail.search !== undefined) setSearch(detail.search);
      if (detail.id) {
        const hit = scopedRows.find((r) => r.id === detail.id);
        if (hit) setViewingRow(hit);
      }
    };
    window.addEventListener("induccion:student-jump", onJump);
    return () => window.removeEventListener("induccion:student-jump", onJump);
  }, [scopedRows]);

  const visibleColumns = useMemo(
    () => columns.filter((c) => visibleKeys.includes(c.key)),
    [columns, visibleKeys]
  );

  const resolvedFilters = useMemo(() => {
    return filters.map((f) => {
      if (f.options && !f.autoFromRows) {
        return f;
      }
      const vals = new Set<string>();
      let hasMissing = false;
      scopedRows.forEach((r) => {
        const raw = r[f.key];
        const s = raw === null || raw === undefined ? "" : String(raw).trim();
        if (!s) {
          hasMissing = true;
        } else {
          vals.add(s);
        }
      });
      const baseOpts = f.options ? [...f.options] : [];
      const seen = new Set(baseOpts.map((o) => o.value));
      const extraOpts = Array.from(vals)
        .filter((v) => !seen.has(v))
        .sort((a, b) => a.localeCompare(b))
        .map((v) => ({ value: v, label: v }));
      const opts = [...baseOpts, ...extraOpts];
      if ((f.includeMissingOption || hasMissing) && opts.length > 0 && !seen.has("__missing__")) {
        opts.push({
          value: "__missing__",
          label: f.missingLabel || "Not Set / Blank",
        });
      }
      return { ...f, options: opts };
    });
  }, [filters, scopedRows]);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (statusFilterKey && statusFilter !== "all") n++;
    Object.values(filterValues).forEach((v) => {
      if (v && v !== "all") n++;
    });
    return n;
  }, [statusFilterKey, statusFilter, filterValues]);

  const clearAllFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setFilterValues(defaultFilterValues || {});
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = scopedRows.filter((r) => {
      if (statusFilterKey && statusFilter !== "all") {
        if (String(r[statusFilterKey] ?? "").toLowerCase() !== statusFilter.toLowerCase()) {
          return false;
        }
      }
      for (const f of resolvedFilters) {
        const sel = filterValues[f.key];
        if (!sel || sel === "all") continue;
        if (f.match) {
          if (!f.match(r, sel)) return false;
          continue;
        }
        const raw = r[f.key];
        const str = raw === null || raw === undefined ? "" : String(raw).trim();
        if (sel === "__missing__") {
          if (str !== "") return false;
        } else if (str.toLowerCase() !== sel.trim().toLowerCase()) {
          return false;
        }
      }
      if (!q) return true;
      return columns.some((c) => {
        const display = c.format ? c.format(r[c.key], r) : String(r[c.key] ?? "");
        return display.toLowerCase().includes(q);
      });
    });

    const enriched = enrichRows
      ? enrichRows(matched, scopedRows, filterValues)
      : matched;

    const activeSort = sortOptions.find((o) => o.key === sortKey);
    if (!activeSort) return enriched;
    return [...enriched].sort((a, b) =>
      activeSort.compare(a, b, sortDir, enriched)
    );
  }, [
    scopedRows,
    search,
    statusFilter,
    statusFilterKey,
    columns,
    resolvedFilters,
    filterValues,
    enrichRows,
    sortOptions,
    sortKey,
    sortDir,
  ]);

  const {
    page,
    setPage,
    pageSize,
    setPageSize,
    pagedItems: pagedRows,
  } = usePagination(filtered, 10);

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((r) => selectedIds.has(r.id));

  const toggleSelectAll = () => {
    const next = new Set(selectedIds);
    if (allVisibleSelected) {
      filtered.forEach((r) => next.delete(r.id));
    } else {
      filtered.forEach((r) => r.id && next.add(r.id));
    }
    setSelectedIds(next);
  };

  const toggleSelectRow = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const openCreate = () => {
    setEditingRow(null);
    setForm(defaultFormValues ? { ...defaultFormValues } : {});
    setModalMode("create");
  };

  const updateFormField = (key: string, value: any) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      return onFieldChange ? onFieldChange(key, value, next) : next;
    });
  };

  const openEdit = (row: any) => {
    setEditingRow(row);
    const initial: Record<string, any> = {};
    fields.forEach((f) => {
      initial[f.key] = row[f.key] ?? "";
    });
    const synced = onFieldChange
      ? onFieldChange("__init__", null, initial)
      : initial;
    setForm(synced);
    setViewingRow(null);
    setModalMode("edit");
  };

  const saveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveLockRef.current || saving) return;
    saveLockRef.current = true;
    setSaving(true);
    setFeedback(null);
    try {

    const payload: Record<string, any> = {};
    for (const f of fields) {
      if (f.omitFromPayload || f.readOnly) continue;
      if (modalMode === "create" && f.editOnly) continue;
      const raw = form[f.key];
      const normalized =
        f.uppercase && typeof raw === "string" ? raw.trim().toUpperCase() : raw;
      if (modalMode === "create") {
        if (normalized === undefined || normalized === "") continue;
        payload[f.key] = f.type === "number" ? Number(normalized) : normalized;
      } else {
        if (normalized === undefined || normalized === "") {
          if (f.disabled) continue;
          payload[f.key] = f.type === "number" ? 0 : null;
        } else {
          payload[f.key] = f.type === "number" ? Number(normalized) : normalized;
        }
      }
    }

    if (modalMode === "create" && hiddenCreatePayload) {
      Object.entries(hiddenCreatePayload).forEach(([k, v]) => {
        if (v !== undefined && v !== "" && payload[k] === undefined) {
          payload[k] = v;
        }
      });
    }
    if (modalMode === "create" && campScoped && activeCampId && !payload.camp_id) {
      payload.camp_id = activeCampId;
    }

    const finalPayload = transformPayload
      ? transformPayload(payload, modalMode === "edit" ? "edit" : "create")
      : payload;

    let res: { error: any } =
      modalMode === "edit" && editingRow
        ? await supabase.from(table).update(finalPayload).eq("id", editingRow.id)
        : await supabase.from(table).insert(finalPayload);

    if (
      res.error &&
      (res.error.code === "42501" ||
        /row-level security|permission denied|policy/i.test(res.error.message || ""))
    ) {
      res = await campOpsWrite({
        table,
        action: modalMode === "edit" && editingRow ? "update" : "insert",
        payload: finalPayload,
        id: editingRow?.id || null,
        wing: activeWing,
        token: session?.access_token,
      });
    }

    if (res.error) {
      setFeedback({ type: "err", text: res.error.message });
    } else {
      setFeedback({
        type: "ok",
        text:
          modalMode === "edit"
            ? "Record updated successfully."
            : "Record created successfully.",
      });
      setModalMode(null);
      setEditingRow(null);
      setForm({});
      await load();
    }
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTargets?.length) return;
    setSaving(true);
    let { error }: { error: any } = await supabase
      .from(table)
      .delete()
      .in("id", deleteTargets);
    if (
      error &&
      (error.code === "42501" ||
        /row-level security|permission denied|policy/i.test(error.message || ""))
    ) {
      const fb = await campOpsWrite({
        table,
        action: "delete",
        ids: deleteTargets,
        wing: activeWing,
        token: session?.access_token,
      });
      error = fb.error;
    }
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Deleted ${deleteTargets.length} ${
          deleteTargets.length === 1 ? "record" : "records"
        }.`,
      });
      setViewingRow(null);
      await load();
    }
    setDeleteTargets(null);
    setSaving(false);
  };

  const bulkUpdateField = async (key: string, value: string, label: string) => {
    if (!selectedIds.size || !value) return;
    setSaving(true);
    const ids = Array.from(selectedIds);
    let { error }: { error: any } = await supabase
      .from(table)
      .update({ [key]: value })
      .in("id", ids);
    if (
      error &&
      (error.code === "42501" ||
        /row-level security|permission denied|policy/i.test(error.message || ""))
    ) {
      const fb = await campOpsWrite({
        table,
        action: "update",
        payload: { [key]: value },
        ids,
        wing: activeWing,
        token: session?.access_token,
      });
      error = fb.error;
    }
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Updated ${ids.length} records (${label}).`,
      });
      await load();
    }
    setSaving(false);
  };

  const bulkUpdateStatus = async (newStatus: string) => {
    if (!statusFilterKey || !selectedIds.size || !newStatus) return;
    await bulkUpdateField(statusFilterKey, newStatus, newStatus.replaceAll("_", " "));
  };

  const getExportRows = () =>
    selectedIds.size > 0 ? filtered.filter((r) => selectedIds.has(r.id)) : filtered;

  const selectedRowsList = useMemo(
    () => rows.filter((r) => r.id && selectedIds.has(r.id)),
    [rows, selectedIds]
  );

  const handleExportCsv = () => {
    const targetRows = getExportRows();
    exportRowsToCsv(
      targetRows,
      visibleColumns,
      `induccion-${table}-${new Date().toISOString().slice(0, 10)}.csv`
    );
  };

  const handleExportPdf = async () => {
    const targetRows = getExportRows();
    if (targetRows.length === 1 && onExportSinglePdf) {
      await onExportSinglePdf(targetRows[0]);
      return;
    }
    const activeFilterSummary = resolvedFilters
      .map((f) => {
        const val = filterValues[f.key];
        if (!val || val === "all") return null;
        const opt = f.options?.find((o) => o.value === val);
        return `${f.label}: ${opt?.label || val}`;
      })
      .filter(Boolean);
    const activeSort = sortOptions.find((o) => o.key === sortKey);
    const sortSummary = activeSort
      ? `Order: ${activeSort.label} (${sortDir === "asc" ? "Asc" : "Desc"})`
      : null;
    const pdfSubtitle = [
      ...activeFilterSummary,
      sortSummary,
      !activeFilterSummary.length && !sortSummary ? description : null,
    ]
      .filter(Boolean)
      .join(" · ");

    exportRowsToPdf(targetRows, visibleColumns, {
      title:
        activeSort?.key === "rank" ? `${title} — Rank List` : title,
      subtitle: pdfSubtitle || description,
      filename: `induccion-${table}-${new Date().toISOString().slice(0, 10)}.pdf`,
    });
  };

  const toggleColumn = (key: string) => {
    setVisibleKeys((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev;
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const renderCell = (col: ModuleColumn, row: any) => {
    const val = row[col.key];
    const formatted = col.format ? col.format(val, row) : val;
    if (formatted === null || formatted === undefined || formatted === "") {
      return <span className="text-slate-300">—</span>;
    }
    if (col.key === "status") {
      const normalized = String(formatted).toLowerCase();
      const cls =
        statusColors[normalized] || "bg-slate-100 text-slate-700 border-slate-200";
      return (
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${cls}`}
        >
          {String(formatted).replaceAll("_", " ")}
        </span>
      );
    }
    if (col.key === "arrived") {
      const isArrived = Boolean(val);
      return (
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
            isArrived
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-slate-200 bg-slate-100 text-slate-500"
          }`}
        >
          {isArrived ? "Arrived" : "Not Arrived"}
        </span>
      );
    }
    if (col.key === "archived") {
      const isArch = Boolean(val);
      return (
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
            isArch
              ? "border-amber-200 bg-amber-50 text-amber-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {isArch ? "Archived" : "Active"}
        </span>
      );
    }
    if (col.key === "exam_status") {
      const st = String(val || "not_required").toLowerCase();
      if (st === "not_required") return <span className="text-slate-300">—</span>;
      const cls =
        st === "passed"
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : st === "failed"
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-amber-200 bg-amber-50 text-amber-800";
      const scoreText =
        row.exam_marks !== null && row.exam_marks !== undefined
          ? ` (${row.exam_marks}/${row.exam_max_marks ?? "?"})`
          : "";
      return (
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${cls}`}
        >
          {st}
          {scoreText}
        </span>
      );
    }
    if (col.key === "registration_no" || col.key === "code") {
      return (
        <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-700">
          {String(formatted)}
        </span>
      );
    }
    return <span className="text-slate-700">{String(formatted)}</span>;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Camp Operations
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            {title}
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">{description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <button
                onClick={handleExportCsv}
                disabled={!getExportRows().length}
                className="btn-secondary"
              >
                <Download size={15} />
                CSV
              </button>
              <button
                onClick={handleExportPdf}
                disabled={!getExportRows().length}
                className="btn-secondary"
              >
                <FileText size={15} />
                PDF
              </button>
            </>
          )}
          <button onClick={load} disabled={loading} className="btn-secondary">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
          {renderHeaderWithRows?.(filtered, selectedRowsList, load)}
          {canCreate && headerExtras}
          {fields.length > 0 && canCreate && (
            <button onClick={openCreate} className="btn">
              <Plus size={16} />
              Add record
            </button>
          )}
        </div>
      </div>

      {bannerExtra}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 size={16} className="text-emerald-600" />
            ) : (
              <AlertCircle size={16} className="text-red-600" />
            )}
            {feedback.text}
          </span>
          <button
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 opacity-60 hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Bulk Selection Bar */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-forest/20 bg-mint-soft px-4 py-3 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="rounded-lg bg-forest px-2.5 py-1 text-xs font-bold text-white">
              {selectedIds.size} selected
            </span>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="text-xs font-semibold text-forest underline-offset-2 hover:underline"
            >
              Clear selection
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {bulkAssignField && bulkAssignField.options.length > 0 && canEdit && (
              <select
                defaultValue=""
                disabled={saving}
                onChange={(e) => {
                  if (e.target.value) {
                    const opt = bulkAssignField.options.find(
                      (o) => o.value === e.target.value
                    );
                    bulkUpdateField(
                      bulkAssignField.key,
                      e.target.value,
                      opt?.label || e.target.value
                    );
                  }
                  e.target.value = "";
                }}
                className="rounded-xl border border-[#c7d7cf] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
              >
                <option value="" disabled>
                  {bulkAssignField.label}…
                </option>
                {bulkAssignField.options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
            {statusFilterKey && statusFilterOptions.length > 0 && canEdit && (
              <select
                defaultValue=""
                disabled={saving}
                onChange={(e) => {
                  if (e.target.value) bulkUpdateStatus(e.target.value);
                  e.target.value = "";
                }}
                className="rounded-xl border border-[#c7d7cf] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
              >
                <option value="" disabled>
                  Set status…
                </option>
                {statusFilterOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            )}
            {renderBulkActions?.(selectedRowsList, load, () => setSelectedIds(new Set()))}
            {canExport && (
              <>
                <button onClick={handleExportCsv} className="btn-secondary py-1.5 text-xs">
                  <Download size={13} /> Export CSV
                </button>
                <button onClick={handleExportPdf} className="btn-secondary py-1.5 text-xs">
                  <FileText size={13} /> Export PDF
                </button>
              </>
            )}
            {canDelete && (
              <button
                onClick={() => setDeleteTargets(Array.from(selectedIds))}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                <Trash2 size={13} /> Delete selected
              </button>
            )}
          </div>
        </div>
      )}

      {/* Search, Filter & Column Customizer Card */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-5 py-3.5">
          <div className="flex flex-1 items-center gap-2.5 min-w-[200px]">
            <Search size={16} className="text-slate-400 shrink-0" />
            <input
              className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none"
              placeholder={`Search ${title.toLowerCase()}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {statusFilterKey && statusFilterOptions.length > 0 && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
              >
                <option value="all">All statuses</option>
                {statusFilterOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            )}

            {resolvedFilters.length > 0 && (
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  activeFilterCount > 0 || showFilters
                    ? "border-forest/30 bg-mint-soft text-forest"
                    : "border-[#dce4df] bg-[#f8faf9] text-slate-700 hover:bg-mint-soft"
                }`}
              >
                <Filter size={13} />
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </button>
            )}

            {sortOptions.length > 0 && (
              <div className="inline-flex items-center gap-1 rounded-xl border border-[#dce4df] bg-[#f8faf9] p-1">
                <select
                  aria-label="Sort records by"
                  value={sortKey}
                  onChange={(e) => {
                    const nextKey = e.target.value;
                    setSortKey(nextKey);
                    const opt = sortOptions.find((o) => o.key === nextKey);
                    if (opt?.defaultDir) setSortDir(opt.defaultDir);
                  }}
                  className="bg-transparent px-2 py-1 text-xs font-semibold text-slate-700 outline-none"
                >
                  {sortOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      Sort: {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#dce4df] bg-white px-2.5 py-1 text-xs font-bold text-forest hover:bg-mint-soft"
                  title="Toggle Ascending / Descending"
                >
                  <ArrowUpDown size={12} />
                  {sortDir === "asc" ? "Asc ↑" : "Desc ↓"}
                </button>
              </div>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowColMenu((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-mint-soft"
              >
                <SlidersHorizontal size={13} />
                Columns ({visibleColumns.length}/{columns.length})
              </button>
              {showColMenu && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setShowColMenu(false)}
                  />
                  <div className="absolute right-0 z-30 mt-2 w-56 rounded-2xl border border-[#dce4df] bg-white p-2 shadow-elevated">
                    <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Visible & Exported Columns
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-0.5">
                      {columns.map((c) => {
                        const checked = visibleKeys.includes(c.key);
                        return (
                          <button
                            key={c.key}
                            type="button"
                            onClick={() => toggleColumn(c.key)}
                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-mint-soft"
                          >
                            <span>{c.label}</span>
                            {checked && <Check size={13} className="text-forest" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            <span className="rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-forest">
              {filtered.length !== scopedRows.length
                ? `${filtered.length} of ${scopedRows.length}`
                : `${filtered.length}`}{" "}
              {filtered.length === 1 ? "record" : "records"}
            </span>
          </div>
        </div>

        {resolvedFilters.length > 0 && showFilters && (
          <div className="flex flex-wrap items-center gap-2 border-b border-[#e8eeea] bg-[#f9fbfa] px-5 py-3">
            {resolvedFilters.map((f) => {
              const opts = f.options || [];
              if (!opts.length) return null;
              const current = filterValues[f.key] || "all";
              return (
                <select
                  key={f.key}
                  aria-label={`Filter by ${f.label}`}
                  value={current}
                  onChange={(e) =>
                    setFilterValues((prev) => ({
                      ...prev,
                      [f.key]: e.target.value,
                    }))
                  }
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold outline-none transition ${
                    current !== "all"
                      ? "border-forest bg-mint-soft text-forest"
                      : "border-[#dce4df] bg-white text-slate-700"
                  }`}
                >
                  <option value="all">All {f.label}</option>
                  {opts.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              );
            })}

            {(activeFilterCount > 0 || search.trim() !== "") && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <X size={12} /> Clear
              </button>
            )}
          </div>
        )}

        {renderRowsSummary?.(scopedRows, filtered, selectedRowsList)}

        {/* Mobile Card View (no horizontal scroll) */}
        <div className="md:hidden">
          {filtered.length > 0 && (
            <div className="flex items-center justify-between border-b border-[#edf2ef] bg-[#f8faf9] px-4 py-2.5 text-xs">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  className="h-4 w-4 rounded border-slate-300 accent-forest"
                />
                Select all ({filtered.length})
              </label>
              <span className="text-[11px] text-slate-400">Tap card to view</span>
            </div>
          )}

          {loading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-24 animate-pulse rounded-2xl border border-[#e8eeea] bg-slate-50"
                />
              ))}
            </div>
          ) : filtered.length ? (
            <div className="divide-y divide-[#eef2ef]">
              {pagedRows.map((r, i) => {
                const selected = r.id && selectedIds.has(r.id);
                const primaryCol =
                  visibleColumns.find((c) =>
                    ["full_name", "title", "staff_name", "name", "item_name"].includes(
                      c.key
                    )
                  ) || visibleColumns[0];
                const badgeCol = visibleColumns.find(
                  (c) =>
                    c.key !== primaryCol?.key &&
                    ["registration_no", "code", "status"].includes(c.key)
                );
                const detailCols = visibleColumns.filter(
                  (c) => c.key !== primaryCol?.key && c.key !== badgeCol?.key
                );

                return (
                  <div
                    key={r.id || i}
                    className={`p-4 space-y-3 ${
                      selected ? "bg-mint-soft/50" : "bg-white"
                    }`}
                  >
                    {/* Top Row: Checkbox + Full-width Title & Badge (never squeezed by action buttons) */}
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select row"
                        checked={Boolean(selected)}
                        onChange={() => r.id && toggleSelectRow(r.id)}
                        className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 accent-forest"
                      />
                      <div
                        onClick={() => setViewingRow(r)}
                        className="min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                          <div className="font-bold text-slate-900 text-[15px] leading-snug break-words">
                            {primaryCol ? renderCell(primaryCol, r) : "Record"}
                          </div>
                          {badgeCol && (
                            <div className="shrink-0 whitespace-nowrap">
                              {renderCell(badgeCol, r)}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {detailCols.length > 0 && (
                      <div
                        onClick={() => setViewingRow(r)}
                        className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-xl border border-[#edf2ef] bg-[#f8faf9] p-3 cursor-pointer"
                      >
                        {detailCols.map((c) => (
                          <div key={c.key} className="min-w-0">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                              {c.label}
                            </div>
                            <div className="text-xs font-medium text-slate-800 break-words mt-0.5">
                              {renderCell(c, r)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Clean Full-Width Wrapped Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#eef2ef] pt-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 [&>button]:border [&>button]:border-[#e3eae6] [&>button]:bg-[#f8faf9] [&>button]:p-2 [&>button]:rounded-xl">
                        {renderRowActions?.(r, load)}
                      </div>
                      <div className="flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          title="View"
                          onClick={() => setViewingRow(r)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#dce4df] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-mint-soft hover:text-forest"
                        >
                          <Eye size={14} /> View
                        </button>
                        {fields.length > 0 && canEdit && (
                          <button
                            type="button"
                            title="Edit"
                            onClick={() => openEdit(r)}
                            className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <Pencil size={13} /> Edit
                          </button>
                        )}
                        {canDelete && r.id && (
                          <button
                            type="button"
                            title="Delete"
                            onClick={() => setDeleteTargets([r.id])}
                            className="rounded-xl border border-red-200 bg-red-50/70 p-1.5 text-red-600 hover:bg-red-100"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-slate-400">
              No matching records found.
            </div>
          )}
        </div>

        {/* Desktop Data Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th className="w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all visible rows"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded border-slate-300 accent-forest cursor-pointer"
                  />
                </th>
                {visibleColumns.map((c) => (
                  <th key={c.key}>{c.label}</th>
                ))}
                <th className="sticky right-0 z-10 bg-[#f6f9f7] text-right whitespace-nowrap shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td>
                      <div className="h-4 w-4 animate-pulse rounded bg-slate-100" />
                    </td>
                    {visibleColumns.map((c) => (
                      <td key={c.key}>
                        <div className="h-4 w-24 animate-pulse rounded bg-slate-100" />
                      </td>
                    ))}
                    <td className="sticky right-0 z-10 bg-white" />
                  </tr>
                ))
              ) : filtered.length ? (
                pagedRows.map((r, i) => {
                  const selected = r.id && selectedIds.has(r.id);
                  return (
                    <tr
                      key={r.id || i}
                      className={selected ? "bg-mint-soft/60" : undefined}
                    >
                      <td>
                        <input
                          type="checkbox"
                          aria-label="Select row"
                          checked={Boolean(selected)}
                          onChange={() => r.id && toggleSelectRow(r.id)}
                          className="h-4 w-4 rounded border-slate-300 accent-forest cursor-pointer"
                        />
                      </td>
                      {visibleColumns.map((c) => (
                        <td
                          key={c.key}
                          onClick={() => setViewingRow(r)}
                          className="cursor-pointer"
                        >
                          {renderCell(c, r)}
                        </td>
                      ))}
                      <td
                        className={`sticky right-0 z-10 whitespace-nowrap shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)] ${
                          selected ? "bg-mint-soft" : "bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-end gap-1">
                          {renderRowActions?.(r, load)}
                          <button
                            type="button"
                            title="View full record"
                            onClick={() => setViewingRow(r)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-mint-soft hover:text-forest"
                          >
                            <Eye size={15} />
                          </button>
                          {fields.length > 0 && canEdit && (
                            <button
                              type="button"
                              title="Edit record"
                              onClick={() => openEdit(r)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                            >
                              <Pencil size={15} />
                            </button>
                          )}
                          {canDelete && r.id && (
                            <button
                              type="button"
                              title="Delete record"
                              onClick={() => setDeleteTargets([r.id])}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={visibleColumns.length + 2}
                    className="py-12 text-center text-sm text-slate-400"
                  >
                    No matching records found.
                  </td>
                </tr>
              )}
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
      </div>

      {/* Add / Edit Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveForm}
            className="card w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {modalMode === "edit"
                    ? `Edit ${title.toLowerCase()} record`
                    : `New ${title.toLowerCase()} record`}
                </h2>
                <p className="text-xs text-slate-500">
                  Fields marked with * are required
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                {fields
                  .filter((f) => !(modalMode === "create" && f.editOnly))
                  .map((f) => (
                  <label
                    key={f.key}
                    className={`block text-xs font-semibold text-slate-700 ${
                      f.type === "textarea" ? "sm:col-span-2" : ""
                    }`}
                  >
                    {f.label}
                    {f.required && <span className="ml-1 text-red-500">*</span>}
                    {f.type === "select" ? (
                      <select
                        className="input mt-1.5"
                        required={f.required}
                        disabled={f.disabled}
                        value={form[f.key] ?? ""}
                        onChange={(e) => updateFormField(f.key, e.target.value)}
                      >
                        <option value="">Select…</option>
                        {(f.getOptions ? f.getOptions(form) : f.options || []).map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : f.type === "textarea" ? (
                      <textarea
                        rows={3}
                        className={`input mt-1.5 ${f.uppercase ? "uppercase" : ""}`}
                        required={f.required}
                        disabled={f.disabled}
                        readOnly={f.readOnly}
                        placeholder={f.placeholder}
                        value={form[f.key] ?? ""}
                        onChange={(e) =>
                          updateFormField(
                            f.key,
                            f.uppercase ? e.target.value.toUpperCase() : e.target.value
                          )
                        }
                      />
                    ) : (
                      <input
                        className={`input mt-1.5 ${
                          f.readOnly ? "bg-slate-50 text-slate-600 cursor-not-allowed" : ""
                        } ${f.uppercase ? "uppercase" : ""}`}
                        type={f.type || "text"}
                        required={f.required}
                        disabled={f.disabled}
                        readOnly={f.readOnly}
                        placeholder={f.placeholder}
                        min={f.min}
                        max={f.max}
                        value={form[f.key] ?? ""}
                        onChange={(e) =>
                          updateFormField(
                            f.key,
                            f.uppercase ? e.target.value.toUpperCase() : e.target.value
                          )
                        }
                      />
                    )}
                  </label>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setModalMode(null)}
              >
                Cancel
              </button>
              <button disabled={saving} className="btn">
                {saving
                  ? "Saving..."
                  : modalMode === "edit"
                  ? "Save changes"
                  : "Create record"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* View Detail Slide-Over Drawer */}
      {viewingRow && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm">
          <div className="flex h-[100dvh] w-full max-w-lg flex-col bg-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  Record Inspector
                </div>
                <h2 className="mt-0.5 text-lg font-bold text-slate-900">
                  {viewingRow.full_name ||
                    viewingRow.title ||
                    viewingRow.item_name ||
                    viewingRow.staff_name ||
                    viewingRow.name ||
                    "Record details"}
                </h2>
              </div>
              <button
                onClick={() => setViewingRow(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-3">
              {columns.map((c) => {
                const raw = viewingRow[c.key];
                const display = c.format ? c.format(raw, viewingRow) : raw;
                return (
                  <div
                    key={c.key}
                    className="flex items-start justify-between gap-4 rounded-xl border border-[#edf2ef] bg-[#f9fbfa] px-4 py-3"
                  >
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      {c.label}
                    </span>
                    <span className="text-right text-sm font-medium text-slate-900">
                      {display !== null && display !== undefined && display !== ""
                        ? String(display)
                        : "—"}
                    </span>
                  </div>
                );
              })}
              {viewingRow.id && (
                <div className="rounded-xl border border-[#edf2ef] bg-slate-50 px-4 py-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Record UUID
                  </div>
                  <div className="mt-1 font-mono text-xs text-slate-600 break-all">
                    {viewingRow.id}
                  </div>
                </div>
              )}
              {renderViewExtra?.(viewingRow)}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <div className="flex flex-wrap gap-2">
                {renderRowActions?.(viewingRow, async () => {
                  await load();
                  setViewingRow(null);
                })}
                {canExport && (
                  <button
                    onClick={async () => {
                      if (onExportSinglePdf) {
                        await onExportSinglePdf(viewingRow);
                      } else {
                        exportRowsToPdf([viewingRow], columns, {
                          title: `${title} Record`,
                          filename: `induccion-${table}-record.pdf`,
                        });
                      }
                    }}
                    className="btn-secondary text-xs"
                  >
                    <FileText size={14} /> Export PDF
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                {fields.length > 0 && canEdit && (
                  <button
                    onClick={() => openEdit(viewingRow)}
                    className="btn text-xs"
                  >
                    <Pencil size={14} /> Edit
                  </button>
                )}
                {canDelete && viewingRow.id && (
                  <button
                    onClick={() => setDeleteTargets([viewingRow.id])}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTargets && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-md p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Confirm deletion</h3>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to permanently delete{" "}
              <span className="font-semibold text-slate-900">
                {deleteTargets.length}{" "}
                {deleteTargets.length === 1 ? "record" : "records"}
              </span>
              ? This action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDeleteTargets(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={confirmDelete}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 size={15} />
                {saving ? "Deleting..." : "Delete permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
