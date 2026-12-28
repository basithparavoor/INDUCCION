"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { recordMatchesCamp, studentMatchesWing } from "@/lib/campWing";
import { campOpsWrite } from "@/lib/campWrite";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import { calcCombinedExamStats } from "@/lib/examBreakdowns";
import { TablePagination, usePagination } from "@/components/TablePagination";
import {
  Award,
  Building2,
  CheckCircle2,
  AlertCircle,
  Download,
  FileText,
  GraduationCap,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";

type TgcisCampus = {
  id: string;
  campus_code: string;
  campus_name: string;
  location: string | null;
  max_capacity: number;
  gender_policy: "all" | "MALE" | "FEMALE";
  in_charge_name: string | null;
  in_charge_phone: string | null;
  notes: string | null;
  active: boolean;
  display_order: number;
};

export default function TgcisCampusesPage() {
  const {
    profile,
    session,
    can,
    activeWing,
    activeCampId,
    boysCampId,
    campAccess,
    isWingReadOnly,
  } = useAuth();
  const isAdmin =
    !isWingReadOnly &&
    (profile?.role === "super_admin" ||
      profile?.role === "girls_sub_admin" ||
      profile?.role === "camp_director" ||
      profile?.role === "camp_coordinator" ||
      profile?.role === "academic" ||
      Boolean(campAccess.isSubAdmin) ||
      Boolean(campAccess.isCampusPrincipal));
  const canView = can("campuses", "view") || isAdmin;
  const canEdit = !isWingReadOnly && (can("campuses", "edit") || isAdmin);
  const canDelete = !isWingReadOnly && (can("campuses", "delete") || isAdmin);
  const canExport = can("campuses", "export") || isAdmin;

  const [tab, setTab] = useState<"campuses" | "allotment">("campuses");
  const [campuses, setCampuses] = useState<TgcisCampus[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [teams, setTeams] = useState<{ id: string; code: string; name: string }[]>([]);
  const [selectedCampusId, setSelectedCampusId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Add / Edit Campus Modal
  const [campusModalOpen, setCampusModalOpen] = useState(false);
  const [editingCampus, setEditingCampus] = useState<TgcisCampus | null>(null);
  const [cCode, setCCode] = useState("");
  const [cName, setCName] = useState("");
  const [cLocation, setCLocation] = useState("");
  const [cMaxCap, setCMaxCap] = useState("60");
  const [cGenderPolicy, setCGenderPolicy] = useState<"all" | "MALE" | "FEMALE">("all");
  const [cInCharge, setCInCharge] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cNotes, setCNotes] = useState("");
  const [savingCampus, setSavingCampus] = useState(false);

  // Delete Campus Confirmation
  const [deleteTarget, setDeleteTarget] = useState<TgcisCampus | null>(null);
  const [deletingCampus, setDeletingCampus] = useState(false);

  // Assign Modal (from a specific Campus card)
  const [assignCampusTarget, setAssignCampusTarget] = useState<TgcisCampus | null>(null);
  const [assignSearch, setAssignSearch] = useState("");
  const [assignOnlyUnassigned, setAssignOnlyUnassigned] = useState(true);
  const [assignOnlyPublished, setAssignOnlyPublished] = useState(true);
  const [assignSelectedIds, setAssignSelectedIds] = useState<Set<string>>(new Set());
  const [savingAssign, setSavingAssign] = useState(false);

  // Allotment Tab Filters & Selection
  const [search, setSearch] = useState("");
  const [allocFilter, setAllocFilter] = useState<"all" | "unassigned" | "assigned">(
    "unassigned"
  );
  const [scopeFilter, setScopeFilter] = useState<"passed_published" | "all_passed" | "eligible">(
    "passed_published"
  );
  const [genderFilter, setGenderFilter] = useState("all");
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [bulkSelectedIds, setBulkSelectedIds] = useState<Set<string>>(new Set());
  const [bulkCampusId, setBulkCampusId] = useState("");
  const [assigningBulk, setAssigningBulk] = useState(false);

  const load = async () => {
    setLoading(true);
    const [{ data: cmp }, { data: st }, { data: tm }] = await Promise.all([
      supabase
        .from("tgcis_campuses")
        .select("*")
        .order("display_order")
        .order("campus_code"),
      supabase
        .from("students")
        .select("*")
        .eq("archived", false)
        .order("full_name"),
      supabase.from("teams").select("id,code,name,camp_id").order("code"),
    ]);

    const cmpList = ((cmp as TgcisCampus[]) || []).filter((c: any) =>
      recordMatchesCamp(c, activeCampId, boysCampId)
    );
    setCampuses(cmpList);
    setStudents(
      ((st as any[]) || []).filter((s) =>
        studentMatchesWing(s, activeWing, activeCampId)
      )
    );
    setTeams(
      ((tm as any[]) || []).filter((t) => recordMatchesCamp(t, activeCampId, boysCampId))
    );
    if (cmpList.length && (!selectedCampusId || !cmpList.some((c) => c.id === selectedCampusId))) {
      setSelectedCampusId(cmpList[0].id);
    } else if (!cmpList.length) {
      setSelectedCampusId("");
    }
    setLoading(false);
  };

  useEffect(() => {
    if (canView) load();
  }, [canView, activeWing, activeCampId]);

  const campusMap = useMemo(
    () => new Map(campuses.map((c) => [c.id, c])),
    [campuses]
  );
  const teamMap = useMemo(
    () => new Map(teams.map((t) => [t.id, `${t.code} — ${t.name}`])),
    [teams]
  );

  const divisionOptions = useMemo(() => {
    const s = new Set<string>();
    students.forEach((st) => {
      if (st.division) s.add(st.division);
    });
    return Array.from(s).sort();
  }, [students]);

  const studentsByCampus = useMemo(() => {
    const map = new Map<string, any[]>();
    students.forEach((s) => {
      if (s.assigned_campus_id) {
        const list = map.get(s.assigned_campus_id) || [];
        list.push(s);
        map.set(s.assigned_campus_id, list);
      }
    });
    return map;
  }, [students]);

  // Passed / Eligible students summary
  const passedStudents = useMemo(
    () => students.filter((s) => s.final_pass_status === "passed"),
    [students]
  );
  const passedAndPublished = useMemo(
    () => passedStudents.filter((s) => Boolean(s.result_published)),
    [passedStudents]
  );
  const totalCapacity = useMemo(
    () => campuses.reduce((sum, c) => sum + Number(c.max_capacity || 0), 0),
    [campuses]
  );
  const totalAssignedCount = useMemo(
    () => students.filter((s) => Boolean(s.assigned_campus_id)).length,
    [students]
  );

  // Allotment Tab Filtered Students
  const allotmentRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (scopeFilter === "passed_published") {
        if (s.final_pass_status !== "passed" || !s.result_published) return false;
      } else if (scopeFilter === "all_passed") {
        if (s.final_pass_status !== "passed") return false;
      } else if (scopeFilter === "eligible") {
        if (!s.result_published || s.eligibility_status !== "eligible") return false;
      }

      if (allocFilter === "unassigned" && s.assigned_campus_id) return false;
      if (allocFilter === "assigned" && !s.assigned_campus_id) return false;
      if (genderFilter !== "all" && String(s.gender || "").toUpperCase() !== genderFilter)
        return false;
      if (divisionFilter !== "all" && (s.division || "") !== divisionFilter)
        return false;

      if (!q) return true;
      return (
        s.full_name?.toLowerCase().includes(q) ||
        s.registration_no?.toLowerCase().includes(q) ||
        s.division?.toLowerCase().includes(q) ||
        s.zone?.toLowerCase().includes(q) ||
        s.institution?.toLowerCase().includes(q) ||
        s.parent_phone?.toLowerCase().includes(q)
      );
    });
  }, [students, scopeFilter, allocFilter, genderFilter, divisionFilter, search]);

  // Campus CRUD Handlers
  const openCreateCampus = () => {
    setEditingCampus(null);
    setCCode(`TGCIS-${String(campuses.length + 1).padStart(2, "0")}`);
    setCName("");
    setCLocation("");
    setCMaxCap("60");
    setCGenderPolicy("all");
    setCInCharge("");
    setCPhone("");
    setCNotes("");
    setCampusModalOpen(true);
  };

  const openEditCampus = (c: TgcisCampus) => {
    setEditingCampus(c);
    setCCode(c.campus_code);
    setCName(c.campus_name);
    setCLocation(c.location || "");
    setCMaxCap(String(c.max_capacity));
    setCGenderPolicy(c.gender_policy || "all");
    setCInCharge(c.in_charge_name || "");
    setCPhone(c.in_charge_phone || "");
    setCNotes(c.notes || "");
    setCampusModalOpen(true);
  };

  const saveCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    const maxCapNum = Math.max(0, Number(cMaxCap || 0));
    if (editingCampus) {
      const currentAllocated = (studentsByCampus.get(editingCampus.id) || []).length;
      if (maxCapNum < currentAllocated) {
        setFeedback({
          type: "err",
          text: `Max capacity cannot be less than currently allotted students (${currentAllocated}).`,
        });
        return;
      }
    }

    setSavingCampus(true);
    const payload = {
      ...(activeCampId && !editingCampus ? { camp_id: activeCampId } : {}),
      campus_code: cCode.trim().toUpperCase(),
      campus_name: cName.trim(),
      location: cLocation.trim() || null,
      max_capacity: maxCapNum,
      gender_policy: cGenderPolicy,
      in_charge_name: cInCharge.trim() || null,
      in_charge_phone: cPhone.trim() || null,
      notes: cNotes.trim() || null,
      display_order: editingCampus ? editingCampus.display_order : campuses.length + 1,
    };

    let { error }: { error: any } = editingCampus
      ? await supabase
          .from("tgcis_campuses")
          .update(payload)
          .eq("id", editingCampus.id)
      : await supabase.from("tgcis_campuses").insert(payload);

    if (
      error &&
      (error.code === "42501" ||
        /row-level security|permission denied|policy/i.test(error.message || ""))
    ) {
      const fb = await campOpsWrite({
        table: "tgcis_campuses",
        action: editingCampus ? "update" : "insert",
        payload,
        id: editingCampus?.id || null,
        wing: activeWing,
        token: session?.access_token,
      });
      error = fb.error;
    }

    setSavingCampus(false);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setCampusModalOpen(false);
      setFeedback({
        type: "ok",
        text: `${editingCampus ? "Updated" : "Created"} campus "${payload.campus_name}" (Max ${payload.max_capacity} students).`,
      });
      await load();
    }
  };

  const confirmDeleteCampus = async () => {
    if (!deleteTarget) return;
    setDeletingCampus(true);
    const { error } = await supabase
      .from("tgcis_campuses")
      .delete()
      .eq("id", deleteTarget.id);
    setDeletingCampus(false);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      if (selectedCampusId === deleteTarget.id) setSelectedCampusId("");
      setDeleteTarget(null);
      setFeedback({
        type: "ok",
        text: `Deleted campus "${deleteTarget.campus_name}". Assigned students were unlinked cleanly.`,
      });
      await load();
    }
  };

  // Campus Assignment Helpers
  const assignStudentsToCampus = async (
    campusId: string | null,
    studentIds: string[],
    okMessage?: string
  ) => {
    if (!studentIds.length) return false;
    let { data: cnt, error } = await supabase.rpc("admin_assign_students_to_campus", {
      p_campus_id: campusId,
      p_student_ids: studentIds,
    });
    if (error) {
      const fb = await campOpsWrite({
        table: "students",
        action: "update",
        ids: studentIds,
        payload: {
          assigned_campus_id: campusId,
          campus_assigned_at: campusId ? new Date().toISOString() : null,
          campus_assigned_by: campusId ? profile?.id || null : null,
        },
        wing: activeWing,
        token: session?.access_token,
      });
      if (!fb.error) {
        cnt = studentIds.length;
        error = null;
      } else {
        error = fb.error as any;
      }
    }
    if (error) {
      setFeedback({ type: "err", text: error.message });
      return false;
    }
    const cmp = campusId ? campusMap.get(campusId) : null;
    setFeedback({
      type: "ok",
      text:
        okMessage ||
        (cmp
          ? `Assigned ${cnt ?? studentIds.length} student(s) to ${cmp.campus_name}.`
          : `Removed ${cnt ?? studentIds.length} student(s) from campus allotment.`),
    });
    await load();
    return true;
  };

  const openCampusAssignModal = (c: TgcisCampus) => {
    setAssignCampusTarget(c);
    setAssignSearch("");
    setAssignOnlyUnassigned(true);
    setAssignOnlyPublished(true);
    setAssignSelectedIds(new Set());
  };

  const modalCandidates = useMemo(() => {
    if (!assignCampusTarget) return [];
    const q = assignSearch.trim().toLowerCase();
    return students.filter((s) => {
      if (s.final_pass_status !== "passed") return false;
      if (assignOnlyPublished && !s.result_published) return false;
      if (assignOnlyUnassigned && s.assigned_campus_id) return false;
      if (s.assigned_campus_id === assignCampusTarget.id) return false;
      if (
        assignCampusTarget.gender_policy !== "all" &&
        String(s.gender || "").toUpperCase() !== assignCampusTarget.gender_policy
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.full_name?.toLowerCase().includes(q) ||
        s.registration_no?.toLowerCase().includes(q) ||
        s.division?.toLowerCase().includes(q) ||
        s.zone?.toLowerCase().includes(q)
      );
    });
  }, [
    students,
    assignCampusTarget,
    assignSearch,
    assignOnlyUnassigned,
    assignOnlyPublished,
  ]);

  const submitModalAssign = async () => {
    if (!assignCampusTarget || !assignSelectedIds.size) return;
    setSavingAssign(true);
    const ok = await assignStudentsToCampus(
      assignCampusTarget.id,
      Array.from(assignSelectedIds)
    );
    setSavingAssign(false);
    if (ok) {
      setAssignCampusTarget(null);
      setAssignSelectedIds(new Set());
    }
  };

  // Export Student List Per Campus / Master List
  const exportCampusRowsColumns: ExportColumn[] = [
    { key: "registration_no", label: "Reg ID" },
    { key: "full_name", label: "Student Name" },
    { key: "class_grade", label: "Class" },
    { key: "gender", label: "Gender" },
    { key: "division", label: "Division" },
    { key: "zone", label: "Zone" },
    { key: "institution", label: "Previous Institution" },
    { key: "parent_name", label: "Parent Name" },
    { key: "parent_phone", label: "Parent Mobile" },
    {
      key: "written_exam_marks",
      label: "Written",
      format: (v) => (v !== null && v !== undefined ? String(v) : "—"),
    },
    {
      key: "viva_marks",
      label: "Viva",
      format: (v) => (v !== null && v !== undefined ? String(v) : "—"),
    },
    {
      key: "id",
      label: "Total (%)",
      format: (_, r) => {
        const st = calcCombinedExamStats(r.written_exam_marks, r.viva_marks);
        return st.totalObtained !== null
          ? `${st.totalObtained}/${st.totalMax} (${st.percentageText})`
          : "—";
      },
    },
    {
      key: "assigned_campus_id",
      label: "TGCIS Campus",
      format: (v) => {
        const cmp = v ? campusMap.get(v) : null;
        return cmp ? `${cmp.campus_code} · ${cmp.campus_name}` : "Unassigned";
      },
    },
  ];

  const downloadCampusList = (campus: TgcisCampus, format: "csv" | "pdf") => {
    const list = (studentsByCampus.get(campus.id) || []).sort((a, b) =>
      String(a.full_name || "").localeCompare(String(b.full_name || ""))
    );
    if (!list.length) {
      setFeedback({
        type: "err",
        text: `No students assigned to ${campus.campus_name} yet.`,
      });
      return;
    }
    const baseName = `${campus.campus_code.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-students`;
    if (format === "csv") {
      exportRowsToCsv(list, exportCampusRowsColumns, baseName);
    } else {
      exportRowsToPdf(list, exportCampusRowsColumns, {
        title: `${campus.campus_code} — ${campus.campus_name}`,
        subtitle: `TGCIS Campus Student List · Capacity ${list.length}/${campus.max_capacity}${
          campus.location ? ` · ${campus.location}` : ""
        }${campus.in_charge_name ? ` · In-Charge: ${campus.in_charge_name}` : ""}`,
        filename: baseName,
      });
    }
  };

  const downloadMasterCampusList = (format: "csv" | "pdf") => {
    const assignedAll = students
      .filter((s) => Boolean(s.assigned_campus_id))
      .sort((a, b) => {
        const ca = campusMap.get(a.assigned_campus_id)?.campus_code || "";
        const cb = campusMap.get(b.assigned_campus_id)?.campus_code || "";
        return ca.localeCompare(cb) || String(a.full_name || "").localeCompare(String(b.full_name || ""));
      });
    if (!assignedAll.length) {
      setFeedback({ type: "err", text: "No students allotted to any campus yet." });
      return;
    }
    const baseName = `tgcis-all-campuses-allotment-${new Date().toISOString().slice(0, 10)}`;
    if (format === "csv") {
      exportRowsToCsv(assignedAll, exportCampusRowsColumns, baseName);
    } else {
      exportRowsToPdf(assignedAll, exportCampusRowsColumns, {
        title: "TGCIS Campuses Master Allotment List",
        subtitle: `Allotted Students Across ${campuses.length} Campus(es) · Total Assigned: ${assignedAll.length}`,
        filename: baseName,
      });
    }
  };

  if (!canView) {
    return (
      <div className="card p-10 text-center">
        <Shield size={28} className="mx-auto text-slate-400" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Restricted access</h2>
        <p className="mt-1 text-sm text-slate-500">
          Your role does not have permission to access TGCIS Campuses &amp; Allotment.
        </p>
      </div>
    );
  }

  const activeCampus = selectedCampusId ? campusMap.get(selectedCampusId) || null : null;
  const activeCampusStudents = activeCampus
    ? (studentsByCampus.get(activeCampus.id) || []).sort((a, b) =>
        String(a.full_name || "").localeCompare(String(b.full_name || ""))
      )
    : [];

  const {
    page: campusPage,
    setPage: setCampusPage,
    pageSize: campusPageSize,
    setPageSize: setCampusPageSize,
    pagedItems: pagedCampusStudents,
  } = usePagination(activeCampusStudents, 10);

  const {
    page: allotPage,
    setPage: setAllotPage,
    pageSize: allotPageSize,
    setPageSize: setAllotPageSize,
    pagedItems: pagedAllotmentRows,
  } = usePagination(allotmentRows, 10);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Post-Result Placement
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            TGCIS Campuses &amp; Allotment
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Configure TGCIS campuses with student accommodation capacity, assign passed students after results are published, and export per-campus lists.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <button
                type="button"
                disabled={!totalAssignedCount}
                onClick={() => downloadMasterCampusList("csv")}
                className="btn-secondary"
              >
                <Download size={15} /> Master CSV
              </button>
              <button
                type="button"
                disabled={!totalAssignedCount}
                onClick={() => downloadMasterCampusList("pdf")}
                className="btn-secondary"
              >
                <FileText size={15} /> Master PDF
              </button>
            </>
          )}
          <button type="button" onClick={load} className="btn-secondary">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          {canEdit && (
            <button type="button" onClick={openCreateCampus} className="btn">
              <Plus size={15} /> Add Campus
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "ok" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            TGCIS Campuses
          </div>
          <div className="mt-2 text-3xl font-extrabold text-slate-900">{campuses.length}</div>
          <div className="mt-1 text-xs text-slate-400">
            Total Max Seats: <strong className="text-forest">{totalCapacity}</strong>
          </div>
        </div>

        <div className="card p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Passed (Published)
          </div>
          <div className="mt-2 text-3xl font-extrabold text-emerald-700">
            {passedAndPublished.length}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Total Marked Passed: <strong>{passedStudents.length}</strong>
          </div>
        </div>

        <div className="card p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Campus Allotted
          </div>
          <div className="mt-2 text-3xl font-extrabold text-forest">
            {totalAssignedCount}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Remaining Capacity: <strong>{Math.max(0, totalCapacity - totalAssignedCount)}</strong>
          </div>
        </div>

        <div className="card p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Awaiting Campus
          </div>
          <div className="mt-2 text-3xl font-extrabold text-amber-700">
            {passedAndPublished.filter((s) => !s.assigned_campus_id).length}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Passed &amp; published without campus
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("campuses")}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
            tab === "campuses"
              ? "bg-forest text-white shadow-sm"
              : "border border-[#dce4df] bg-white text-slate-600 hover:bg-mint-soft"
          }`}
        >
          <Building2 size={14} /> Campuses &amp; Per-Campus Lists ({campuses.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("allotment")}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
            tab === "allotment"
              ? "bg-forest text-white shadow-sm"
              : "border border-[#dce4df] bg-white text-slate-600 hover:bg-mint-soft"
          }`}
        >
          <GraduationCap size={14} /> Passed Students Allocation ({passedStudents.length})
        </button>
      </div>

      {/* TAB 1: CAMPUSES & PER-CAMPUS LISTS */}
      {tab === "campuses" && (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {campuses.map((c) => {
              const assigned = studentsByCampus.get(c.id) || [];
              const pct = c.max_capacity
                ? Math.min(100, Math.round((assigned.length / c.max_capacity) * 100))
                : 0;
              const isSelected = selectedCampusId === c.id;
              return (
                <div
                  key={c.id}
                  className={`card p-5 space-y-3.5 transition ${
                    isSelected ? "ring-2 ring-forest/30 border-forest" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-bold text-forest">
                          {c.campus_code}
                        </span>
                        {c.gender_policy !== "all" && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                            {c.gender_policy === "MALE" ? "Boys Only" : "Girls Only"}
                          </span>
                        )}
                      </div>
                      <h2 className="mt-1.5 font-bold text-base text-slate-900">
                        {c.campus_name}
                      </h2>
                      {c.location && (
                        <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <MapPin size={12} /> {c.location}
                        </p>
                      )}
                    </div>

                    {(canEdit || canDelete) && (
                      <div className="flex gap-1">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditCampus(c)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                            title="Edit Campus"
                          >
                            <Pencil size={14} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                            title="Delete Campus"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Capacity Progress Bar */}
                  <div className="rounded-xl bg-[#f8faf9] p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span className="text-slate-600">Accommodation Seats</span>
                      <span className="font-mono text-forest">
                        {assigned.length} / {c.max_capacity} ({Math.max(0, c.max_capacity - assigned.length)} free)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full transition-all ${
                          pct >= 100
                            ? "bg-amber-600"
                            : "bg-gradient-to-r from-forest to-emerald-500"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {(c.in_charge_name || c.in_charge_phone) && (
                      <div className="pt-0.5 text-[11px] text-slate-500 flex items-center justify-between gap-2">
                        <span>In-Charge: <strong className="text-slate-700">{c.in_charge_name || "—"}</strong></span>
                        {c.in_charge_phone && (
                          <span className="font-mono flex items-center gap-1">
                            <Phone size={10} /> {c.in_charge_phone}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedCampusId(c.id)}
                      className={`flex-1 py-2 rounded-xl text-xs font-semibold transition ${
                        isSelected
                          ? "bg-forest text-white"
                          : "border border-[#d6e2dc] bg-white text-forest hover:bg-mint-soft"
                      }`}
                    >
                      <Users size={13} className="inline mr-1" />
                      Students ({assigned.length})
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openCampusAssignModal(c)}
                        className="btn-secondary py-2 text-xs"
                      >
                        <UserCheck size={13} /> Assign
                      </button>
                    )}
                    {canExport && (
                      <>
                        <button
                          type="button"
                          disabled={!assigned.length}
                          onClick={() => downloadCampusList(c, "csv")}
                          className="btn-secondary py-2 px-2.5 text-xs"
                          title="Download Campus CSV"
                        >
                          <Download size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={!assigned.length}
                          onClick={() => downloadCampusList(c, "pdf")}
                          className="btn-secondary py-2 px-2.5 text-xs"
                          title="Download Campus PDF"
                        >
                          <FileText size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}

            {!campuses.length && (
              <div className="card p-10 text-center text-sm text-slate-400 md:col-span-2 xl:col-span-3">
                No TGCIS campuses configured yet. Click &ldquo;Add Campus&rdquo; to create campuses and set their maximum student accommodation capacity.
              </div>
            )}
          </div>

          {/* Selected Campus Student Roster */}
          {activeCampus && (
            <div className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-6 py-4">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                    Campus Student List
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    {activeCampus.campus_code} — {activeCampus.campus_name} ({activeCampusStudents.length} / {activeCampus.max_capacity} students)
                  </h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canExport && (
                    <>
                      <button
                        type="button"
                        disabled={!activeCampusStudents.length}
                        onClick={() => downloadCampusList(activeCampus, "csv")}
                        className="btn-secondary py-1.5 text-xs"
                      >
                        <Download size={13} /> Export CSV
                      </button>
                      <button
                        type="button"
                        disabled={!activeCampusStudents.length}
                        onClick={() => downloadCampusList(activeCampus, "pdf")}
                        className="btn-secondary py-1.5 text-xs"
                      >
                        <FileText size={13} /> Export PDF
                      </button>
                    </>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openCampusAssignModal(activeCampus)}
                      className="btn py-1.5 text-xs"
                    >
                      <Plus size={13} /> Assign Passed Students
                    </button>
                  )}
                </div>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-[#eef2ef]">
                {pagedCampusStudents.map((s) => (
                  <div key={s.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-slate-900">{s.full_name}</div>
                        <div className="text-xs text-slate-500">
                          <span className="font-mono font-semibold text-forest">
                            {s.registration_no || "—"}
                          </span>{" "}
                          · {[s.class_grade, s.gender, s.division].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() =>
                            assignStudentsToCampus(
                              null,
                              [s.id],
                              `Removed ${s.full_name} from ${activeCampus.campus_name}.`
                            )
                          }
                          className="rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {!activeCampusStudents.length && (
                  <div className="py-8 text-center text-sm text-slate-400">
                    No students assigned to {activeCampus.campus_name} yet.
                  </div>
                )}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="table w-full">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Reg ID</th>
                      <th>Student Name</th>
                      <th>Class / Gender</th>
                      <th>Division / Zone</th>
                      <th>Team</th>
                      <th>Written / Viva</th>
                      <th>Parent Mobile</th>
                      {canEdit && <th className="text-right">Manage</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {pagedCampusStudents.map((s, idx) => (
                      <tr key={s.id}>
                        <td className="font-mono text-xs text-slate-400">
                          {(campusPage - 1) * campusPageSize + idx + 1}
                        </td>
                        <td className="font-mono text-xs font-semibold text-forest">
                          {s.registration_no || "—"}
                        </td>
                        <td>
                          <div className="font-semibold text-slate-900">{s.full_name}</div>
                          {s.institution && (
                            <div className="text-[11px] text-slate-400">{s.institution}</div>
                          )}
                        </td>
                        <td className="text-xs text-slate-600">
                          {[s.class_grade, s.gender].filter(Boolean).join(" · ") || "—"}
                        </td>
                        <td className="text-xs text-slate-600">
                          {[s.division, s.zone].filter(Boolean).join(" · ") || "—"}
                        </td>
                        <td className="text-xs text-slate-600">
                          {s.team_id ? teamMap.get(s.team_id) || "—" : "—"}
                        </td>
                        <td className="font-mono text-xs">
                          {(() => {
                            const st = calcCombinedExamStats(s.written_exam_marks, s.viva_marks);
                            return (
                              <>
                                W:{s.written_exam_marks ?? "—"} · V:{s.viva_marks ?? "—"}
                                {st.percentageText !== "—" && (
                                  <span className="ml-1.5 font-bold text-forest">
                                    ({st.percentageText})
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </td>
                        <td className="font-mono text-xs text-slate-600">
                          {s.parent_phone || "—"}
                        </td>
                        {canEdit && (
                          <td className="text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <select
                                value={s.assigned_campus_id || ""}
                                onChange={(e) =>
                                  assignStudentsToCampus(e.target.value || null, [s.id])
                                }
                                className="rounded-lg border border-[#dce4df] bg-white px-2 py-1 text-xs font-semibold text-slate-700 outline-none"
                              >
                                <option value="">Unassign</option>
                                {campuses.map((cmp) => (
                                  <option key={cmp.id} value={cmp.id}>
                                    {cmp.campus_code}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                    {!activeCampusStudents.length && (
                      <tr>
                        <td colSpan={canEdit ? 9 : 8} className="py-10 text-center text-sm text-slate-400">
                          No students assigned to {activeCampus.campus_name} yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <TablePagination
                page={campusPage}
                pageSize={campusPageSize}
                totalItems={activeCampusStudents.length}
                onPageChange={setCampusPage}
                onPageSizeChange={setCampusPageSize}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PASSED STUDENTS ALLOCATION */}
      {tab === "allotment" && (
        <div className="space-y-4">
          <div className="card p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex flex-1 min-w-[210px] items-center gap-2 rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5">
                <Search size={14} className="text-slate-400 shrink-0" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search passed student name, Reg ID, division, zone..."
                  className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400"
                />
              </div>

              <select
                value={scopeFilter}
                onChange={(e) => {
                  setScopeFilter(e.target.value as any);
                  setBulkSelectedIds(new Set());
                }}
                className="input w-auto text-xs font-semibold"
              >
                <option value="passed_published">Passed &amp; Result Published</option>
                <option value="all_passed">All Marked Passed (incl. Unpublished)</option>
                <option value="eligible">Published Eligibility: Eligible</option>
              </select>

              <select
                value={allocFilter}
                onChange={(e) => setAllocFilter(e.target.value as any)}
                className="input w-auto text-xs font-semibold"
              >
                <option value="unassigned">Unassigned Only</option>
                <option value="assigned">Already Assigned</option>
                <option value="all">All Allocation States</option>
              </select>

              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value)}
                className="input w-auto text-xs font-semibold"
              >
                <option value="all">All Genders</option>
                <option value="MALE">MALE</option>
                <option value="FEMALE">FEMALE</option>
              </select>

              <select
                value={divisionFilter}
                onChange={(e) => setDivisionFilter(e.target.value)}
                className="input w-auto text-xs font-semibold"
              >
                <option value="all">All Divisions</option>
                {divisionOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            {canEdit && bulkSelectedIds.size > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-mint-soft/70 px-4 py-2.5">
                <span className="text-xs font-bold text-forest">
                  {bulkSelectedIds.size} passed student(s) selected
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={bulkCampusId}
                    onChange={(e) => setBulkCampusId(e.target.value)}
                    className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none"
                  >
                    <option value="">Choose TGCIS Campus…</option>
                    {campuses.map((c) => {
                      const used = (studentsByCampus.get(c.id) || []).length;
                      return (
                        <option key={c.id} value={c.id}>
                          {c.campus_code} · {c.campus_name} ({used}/{c.max_capacity})
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="button"
                    disabled={!bulkCampusId || assigningBulk}
                    onClick={async () => {
                      setAssigningBulk(true);
                      const ok = await assignStudentsToCampus(
                        bulkCampusId,
                        Array.from(bulkSelectedIds)
                      );
                      setAssigningBulk(false);
                      if (ok) setBulkSelectedIds(new Set());
                    }}
                    className="btn py-1.5 text-xs"
                  >
                    <Award size={13} />
                    {assigningBulk ? "Assigning..." : "Assign to Campus"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkSelectedIds(new Set())}
                    className="btn-secondary py-1.5 text-xs"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {pagedAllotmentRows.map((s) => {
                const curCmp = s.assigned_campus_id
                  ? campusMap.get(s.assigned_campus_id)
                  : null;
                return (
                  <div key={s.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        {canEdit && (
                          <input
                            type="checkbox"
                            checked={bulkSelectedIds.has(s.id)}
                            onChange={(e) => {
                              setBulkSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(s.id);
                                else next.delete(s.id);
                                return next;
                              });
                            }}
                            className="mt-1 h-4 w-4 rounded accent-forest"
                          />
                        )}
                        <div>
                          <div className="font-bold text-sm text-slate-900">{s.full_name}</div>
                          <div className="text-xs text-slate-500">
                            <span className="font-mono font-semibold text-forest">
                              {s.registration_no || "—"}
                            </span>{" "}
                            · {[s.class_grade, s.gender, s.division].filter(Boolean).join(" · ")}
                          </div>
                        </div>
                      </label>
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-800">
                        {s.final_pass_status}
                      </span>
                    </div>

                    {canEdit && (
                      <select
                        value={s.assigned_campus_id || ""}
                        onChange={(e) =>
                          assignStudentsToCampus(e.target.value || null, [s.id])
                        }
                        className="input py-1.5 text-xs font-semibold"
                      >
                        <option value="">
                          {curCmp ? `Assigned: ${curCmp.campus_name}` : "Select TGCIS Campus…"}
                        </option>
                        {campuses.map((c) => {
                          const used = (studentsByCampus.get(c.id) || []).length;
                          return (
                            <option key={c.id} value={c.id}>
                              {c.campus_code} · {c.campus_name} ({used}/{c.max_capacity})
                            </option>
                          );
                        })}
                      </select>
                    )}
                  </div>
                );
              })}
              {!allotmentRows.length && (
                <div className="py-10 text-center text-sm text-slate-400">
                  No students match the current Passed &amp; Published filter.
                </div>
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    {canEdit && (
                      <th className="w-10">
                        <input
                          type="checkbox"
                          checked={
                            allotmentRows.length > 0 &&
                            allotmentRows.every((r) => bulkSelectedIds.has(r.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setBulkSelectedIds(new Set(allotmentRows.map((r) => r.id)));
                            } else {
                              setBulkSelectedIds(new Set());
                            }
                          }}
                          className="h-4 w-4 rounded accent-forest"
                        />
                      </th>
                    )}
                    <th>Reg ID</th>
                    <th>Student Name</th>
                    <th>Class / Gender</th>
                    <th>Division / Zone</th>
                    <th>Written / Viva</th>
                    <th>Pass / Result</th>
                    <th>Assigned TGCIS Campus</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedAllotmentRows.map((s) => (
                    <tr key={s.id}>
                      {canEdit && (
                        <td>
                          <input
                            type="checkbox"
                            checked={bulkSelectedIds.has(s.id)}
                            onChange={(e) => {
                              setBulkSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(s.id);
                                else next.delete(s.id);
                                return next;
                              });
                            }}
                            className="h-4 w-4 rounded accent-forest"
                          />
                        </td>
                      )}
                      <td className="font-mono text-xs font-semibold text-forest">
                        {s.registration_no || "—"}
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">{s.full_name}</div>
                        {s.institution && (
                          <div className="text-[11px] text-slate-400">{s.institution}</div>
                        )}
                      </td>
                      <td className="text-xs text-slate-600">
                        {[s.class_grade, s.gender].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="text-xs text-slate-600">
                        {[s.division, s.zone].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="font-mono text-xs">
                        {(() => {
                          const st = calcCombinedExamStats(s.written_exam_marks, s.viva_marks);
                          return (
                            <>
                              W:{s.written_exam_marks ?? "—"} · V:{s.viva_marks ?? "—"}
                              {st.percentageText !== "—" && (
                                <span className="ml-1.5 font-bold text-forest">
                                  ({st.percentageText})
                                </span>
                              )}
                            </>
                          );
                        })()}
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-800">
                            {s.final_pass_status}
                          </span>
                          {s.result_published && (
                            <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[10px] font-bold text-forest">
                              Published
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        {canEdit ? (
                          <select
                            value={s.assigned_campus_id || ""}
                            onChange={(e) =>
                              assignStudentsToCampus(e.target.value || null, [s.id])
                            }
                            className="rounded-xl border border-[#dce4df] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none"
                          >
                            <option value="">Unassigned</option>
                            {campuses.map((c) => {
                              const used = (studentsByCampus.get(c.id) || []).length;
                              return (
                                <option key={c.id} value={c.id}>
                                  {c.campus_code} · {c.campus_name} ({used}/{c.max_capacity})
                                </option>
                              );
                            })}
                          </select>
                        ) : (
                          <span className="text-xs font-semibold text-slate-700">
                            {s.assigned_campus_id
                              ? campusMap.get(s.assigned_campus_id)?.campus_name || "Assigned"
                              : "Unassigned"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!allotmentRows.length && (
                    <tr>
                      <td colSpan={canEdit ? 8 : 7} className="py-10 text-center text-sm text-slate-400">
                        No students match the selected Passed / Published filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <TablePagination
              page={allotPage}
              pageSize={allotPageSize}
              totalItems={allotmentRows.length}
              onPageChange={setAllotPage}
              onPageSizeChange={setAllotPageSize}
            />
          </div>
        </div>
      )}

      {/* Add / Edit Campus Modal */}
      {campusModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveCampus}
            className="card my-auto flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-forest">
                  <Building2 size={18} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {editingCampus ? "Edit TGCIS Campus" : "Add TGCIS Campus"}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Configure campus details &amp; maximum student accommodation capacity
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCampusModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs font-semibold text-slate-700">
                  Campus Code <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1 font-mono uppercase"
                    value={cCode}
                    onChange={(e) => setCCode(e.target.value)}
                    placeholder="TGCIS-01"
                  />
                </label>
                <label className="sm:col-span-2 text-xs font-semibold text-slate-700">
                  Campus Name <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1"
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    placeholder="e.g. TGCIS Main Campus — Kozhikode"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="sm:col-span-2 text-xs font-semibold text-slate-700">
                  Location / Address
                  <input
                    className="input mt-1"
                    value={cLocation}
                    onChange={(e) => setCLocation(e.target.value)}
                    placeholder="City / District / Campus Address"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Max Students <span className="text-red-500">*</span>
                  <input
                    type="number"
                    min={1}
                    required
                    className="input mt-1 font-mono"
                    value={cMaxCap}
                    onChange={(e) => setCMaxCap(e.target.value)}
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs font-semibold text-slate-700">
                  Student Policy
                  <select
                    className="input mt-1"
                    value={cGenderPolicy}
                    onChange={(e) => setCGenderPolicy(e.target.value as any)}
                  >
                    <option value="all">All (Boys &amp; Girls)</option>
                    <option value="MALE">Boys Only (MALE)</option>
                    <option value="FEMALE">Girls Only (FEMALE)</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Campus In-Charge
                  <input
                    className="input mt-1"
                    value={cInCharge}
                    onChange={(e) => setCInCharge(e.target.value)}
                    placeholder="Coordinator name"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Contact Phone
                  <input
                    className="input mt-1"
                    value={cPhone}
                    onChange={(e) => setCPhone(e.target.value)}
                    placeholder="Phone number"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Notes / Facilities
                <textarea
                  rows={2}
                  className="input mt-1"
                  value={cNotes}
                  onChange={(e) => setCNotes(e.target.value)}
                  placeholder="Optional campus notes..."
                />
              </label>
            </div>

            <div className="flex shrink-0 justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setCampusModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingCampus} className="btn">
                {savingCampus
                  ? "Saving..."
                  : editingCampus
                  ? "Save Campus"
                  : "Create Campus"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign Passed Students to Specific Campus Modal */}
      {assignCampusTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Assign Passed Students → {assignCampusTarget.campus_code} ({assignCampusTarget.campus_name})
                </h2>
                <p className="text-xs text-slate-500">
                  Currently assigned:{" "}
                  <strong>{(studentsByCampus.get(assignCampusTarget.id) || []).length}</strong> /{" "}
                  <strong>{assignCampusTarget.max_capacity}</strong> max capacity ·{" "}
                  Remaining:{" "}
                  <strong className="text-forest">
                    {Math.max(
                      0,
                      assignCampusTarget.max_capacity -
                        (studentsByCampus.get(assignCampusTarget.id) || []).length
                    )}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignCampusTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="border-b border-[#edf2ef] bg-[#f8faf9] px-6 py-3 flex flex-wrap items-center gap-2.5">
              <div className="flex flex-1 min-w-[180px] items-center gap-2 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5">
                <Search size={14} className="text-slate-400" />
                <input
                  value={assignSearch}
                  onChange={(e) => setAssignSearch(e.target.value)}
                  placeholder="Search passed students..."
                  className="w-full bg-transparent text-xs outline-none"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assignOnlyPublished}
                  onChange={(e) => setAssignOnlyPublished(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-forest"
                />
                Published Only
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assignOnlyUnassigned}
                  onChange={(e) => setAssignOnlyUnassigned(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-forest"
                />
                Unassigned Only
              </label>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#eef2ef] px-6 py-2">
              {modalCandidates.map((s) => {
                const checked = assignSelectedIds.has(s.id);
                const otherCmp = s.assigned_campus_id
                  ? campusMap.get(s.assigned_campus_id)
                  : null;
                return (
                  <label
                    key={s.id}
                    className={`flex items-center justify-between gap-3 py-2.5 px-2 rounded-xl cursor-pointer transition ${
                      checked ? "bg-mint-soft/70" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setAssignSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(s.id);
                            else next.delete(s.id);
                            return next;
                          });
                        }}
                        className="h-4 w-4 rounded accent-forest shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-900">
                          {s.full_name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-mono font-semibold text-forest">
                            {s.registration_no || "—"}
                          </span>{" "}
                          · {[s.class_grade, s.gender, s.division].filter(Boolean).join(" · ")}
                          {otherCmp ? ` · Currently: ${otherCmp.campus_code}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono text-[11px] text-slate-600 shrink-0">
                      {(() => {
                        const st = calcCombinedExamStats(s.written_exam_marks, s.viva_marks);
                        return (
                          <>
                            W:{s.written_exam_marks ?? "—"} · V:{s.viva_marks ?? "—"}
                            {st.percentageText !== "—" && (
                              <span className="ml-1 font-bold text-forest">
                                ({st.percentageText})
                              </span>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </label>
                );
              })}
              {!modalCandidates.length && (
                <div className="py-10 text-center text-xs text-slate-400">
                  No eligible passed students match these filters. Mark students as Passed during mark entry and publish results first.
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <span className="text-xs font-semibold text-slate-600">
                Selected: <strong className="text-forest">{assignSelectedIds.size}</strong>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setAssignCampusTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!assignSelectedIds.size || savingAssign}
                  onClick={submitModalAssign}
                  className="btn"
                >
                  <UserCheck size={14} />
                  {savingAssign ? "Assigning..." : `Assign (${assignSelectedIds.size})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-md p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Delete TGCIS Campus?</h3>
            <p className="mt-2 text-sm text-slate-600">
              Delete <strong>{deleteTarget.campus_name}</strong> ({deleteTarget.campus_code})?
              Any students currently assigned to this campus will become unassigned without losing their exam or result records.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingCampus}
                onClick={confirmDeleteCampus}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingCampus ? "Deleting..." : "Delete Campus"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
