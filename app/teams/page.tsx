"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import {
  recordMatchesCamp,
  studentMatchesWing,
  userBelongsToWing,
} from "@/lib/campWing";
import { campOpsWrite } from "@/lib/campWrite";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import { TablePagination } from "@/components/TablePagination";
import {
  UsersRound,
  Plus,
  RefreshCw,
  Download,
  FileText,
  Pencil,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  ArrowRightLeft,
  Wand2,
  Search,
  SlidersHorizontal,
  UserPlus,
  Lock,
} from "lucide-react";

type TeamRow = {
  id: string;
  code: string;
  name: string;
  leader_name: string | null;
  mentor_id: string | null;
  max_capacity?: number | null;
  display_order?: number | null;
  camp_id?: string | null;
  created_at?: string;
};

type StudentRow = {
  id: string;
  registration_no: string | null;
  full_name: string;
  gender: string | null;
  class_grade: string | null;
  division: string | null;
  zone: string | null;
  arrived: boolean;
  arrived_at: string | null;
  archived?: boolean;
  team_id: string | null;
  created_at?: string;
};

type StaffOption = {
  id: string;
  full_name: string;
  role: string;
};

function getTeamCap(t: TeamRow): number {
  const n = Number(t.max_capacity);
  return Number.isFinite(n) && n >= 0 ? n : 20;
}

export default function Teams() {
  const {
    profile,
    session,
    can,
    activeWing,
    activeCampId,
    boysCampId,
    campAccess,
    roleTemplates,
  } = useAuth();
  const canView = can("teams", "view");
  const canCreate = can("teams", "create");
  const canEdit = can("teams", "edit");
  const canDelete = can("teams", "delete");
  const canExport = can("teams", "export");

  const isAdmin =
    profile?.role === "super_admin" ||
    profile?.role === "girls_sub_admin" ||
    profile?.role === "camp_director" ||
    profile?.role === "camp_coordinator" ||
    Boolean(campAccess.isSubAdmin) ||
    Boolean(campAccess.isCampusPrincipal) ||
    canEdit;

  const [tab, setTab] = useState<"teams" | "roster">("teams");
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [mentors, setMentors] = useState<StaffOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [schemaSupportsCapacity, setSchemaSupportsCapacity] = useState(true);

  // Add / Edit Team Modal
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<TeamRow | null>(null);
  const [tCode, setTCode] = useState("");
  const [tName, setTName] = useState("");
  const [tLeader, setTLeader] = useState("");
  const [tMentorId, setTMentorId] = useState("");
  const [tCapacity, setTCapacity] = useState("20");
  const [tOrder, setTOrder] = useState("1");
  const [savingTeam, setSavingTeam] = useState(false);

  // Delete Team Confirm
  const [deleteTarget, setDeleteTarget] = useState<TeamRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Bulk Set Capacity Modal
  const [bulkCapOpen, setBulkCapOpen] = useState(false);
  const [bulkCapValue, setBulkCapValue] = useState("20");
  const [savingBulkCap, setSavingBulkCap] = useState(false);

  // Auto-assign loading
  const [autoAssigning, setAutoAssigning] = useState(false);

  // Members Drawer for a Team
  const [drawerTeam, setDrawerTeam] = useState<TeamRow | null>(null);
  const [drawerAddSearch, setDrawerAddSearch] = useState("");
  const [drawerMovingId, setDrawerMovingId] = useState<string | null>(null);

  // Roster & Reassignment Tab state
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterTeamFilter, setRosterTeamFilter] = useState("all");
  const [rosterArrivalFilter, setRosterArrivalFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkTargetTeamId, setBulkTargetTeamId] = useState("");
  const [ignoreCapacity, setIgnoreCapacity] = useState(false);
  const [bulkMoving, setBulkMoving] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const loadData = async () => {
    setLoading(true);
    const [{ data: tm, error: tmErr }, { data: st }, { data: pr }] = await Promise.all([
      supabase.from("teams").select("*").order("code"),
      supabase
        .from("students")
        .select(
          "id,registration_no,full_name,gender,class_grade,division,zone,arrived,arrived_at,archived,team_id,camp_id,created_at"
        )
        .or("archived.is.null,archived.eq.false")
        .order("arrived_at", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: true }),
      supabase
        .from("profiles")
        .select("id,full_name,role,permissions")
        .eq("active", true)
        .not("role", "in", "(divisional_head,sub_user)")
        .order("full_name"),
    ]);

    if (tmErr) {
      setFeedback({ type: "err", text: tmErr.message });
    } else {
      const sortedTeams = ((tm as TeamRow[]) || [])
        .filter((t) => recordMatchesCamp(t, activeCampId, boysCampId))
        .sort((a, b) => {
          const oa = Number(a.display_order ?? 999);
          const ob = Number(b.display_order ?? 999);
          if (oa !== ob) return oa - ob;
          return String(a.code || "").localeCompare(String(b.code || ""), undefined, {
            numeric: true,
          });
        });
      setTeams(sortedTeams);
      if (
        sortedTeams.length > 0 &&
        (sortedTeams[0].max_capacity === undefined ||
          sortedTeams[0].display_order === undefined)
      ) {
        setSchemaSupportsCapacity(false);
      } else {
        setSchemaSupportsCapacity(true);
      }
    }
    setStudents(
      ((st as StudentRow[]) || []).filter((s) =>
        studentMatchesWing(s, activeWing, activeCampId)
      )
    );
    setMentors(
      ((pr as StaffOption[]) || []).filter((m) =>
        userBelongsToWing(m, activeWing, roleTemplates)
      )
    );
    setLoading(false);
  };

  useEffect(() => {
    if (canView) loadData();
    else setLoading(false);
  }, [canView, activeWing, activeCampId]);

  const mentorMap = useMemo(
    () => new Map(mentors.map((m) => [m.id, m.full_name])),
    [mentors]
  );

  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const membersByTeam = useMemo(() => {
    const map = new Map<string, StudentRow[]>();
    teams.forEach((t) => map.set(t.id, []));
    students.forEach((s) => {
      if (s.team_id && map.has(s.team_id)) {
        map.get(s.team_id)!.push(s);
      }
    });
    return map;
  }, [teams, students]);

  const stats = useMemo(() => {
    const totalCapacity = teams.reduce((sum, t) => sum + getTeamCap(t), 0);
    const assigned = students.filter((s) => Boolean(s.team_id)).length;
    const arrivedTotal = students.filter((s) => s.arrived).length;
    const arrivedUnassigned = students.filter((s) => s.arrived && !s.team_id).length;
    const openSlots = Math.max(0, totalCapacity - assigned);
    return {
      totalTeams: teams.length,
      totalCapacity,
      assigned,
      openSlots,
      arrivedTotal,
      arrivedUnassigned,
    };
  }, [teams, students]);

  const openCreateTeam = () => {
    setEditingTeam(null);
    const nextNum = teams.length + 1;
    setTCode(`T${String(nextNum).padStart(2, "0")}`);
    setTName(`Team ${nextNum}`);
    setTLeader("");
    setTMentorId("");
    setTCapacity("20");
    setTOrder(String(nextNum));
    setTeamModalOpen(true);
  };

  const openEditTeam = (t: TeamRow) => {
    setEditingTeam(t);
    setTCode(t.code || "");
    setTName(t.name || "");
    setTLeader(t.leader_name || "");
    setTMentorId(t.mentor_id || "");
    setTCapacity(String(getTeamCap(t)));
    setTOrder(String(t.display_order ?? 1));
    setTeamModalOpen(true);
  };

  const saveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tCode.trim() || !tName.trim()) return;
    const capNum = Math.max(0, parseInt(tCapacity || "20", 10) || 0);
    const ordNum = Math.max(1, parseInt(tOrder || "1", 10) || 1);

    setSavingTeam(true);
    const basePayload: Record<string, any> = {
      ...(activeCampId && !editingTeam ? { camp_id: activeCampId } : {}),
      code: tCode.trim(),
      name: tName.trim(),
      leader_name: tLeader.trim() || null,
      mentor_id: tMentorId || null,
    };
    const fullPayload = {
      ...basePayload,
      max_capacity: capNum,
      display_order: ordNum,
    };

    const payloadToSend = schemaSupportsCapacity ? fullPayload : basePayload;
    let res: { error: any } = editingTeam
      ? await supabase.from("teams").update(payloadToSend).eq("id", editingTeam.id)
      : await supabase.from("teams").insert(payloadToSend);

    // Graceful fallback if DB hasn't run max_capacity/display_order DDL yet
    if (
      res.error &&
      (res.error.code === "PGRST204" ||
        /column .* does not exist|schema cache/i.test(res.error.message || ""))
    ) {
      setSchemaSupportsCapacity(false);
      res = editingTeam
        ? await supabase.from("teams").update(basePayload).eq("id", editingTeam.id)
        : await supabase.from("teams").insert(basePayload);
    }

    if (
      res.error &&
      (res.error.code === "42501" ||
        /row-level security|permission denied|policy/i.test(res.error.message || ""))
    ) {
      res = await campOpsWrite({
        table: "teams",
        action: editingTeam ? "update" : "insert",
        payload: schemaSupportsCapacity ? fullPayload : basePayload,
        id: editingTeam?.id || null,
        wing: activeWing,
        token: session?.access_token,
      });
    }

    setSavingTeam(false);
    if (res.error) {
      setFeedback({ type: "err", text: res.error.message });
      return;
    }

    setTeamModalOpen(false);
    setFeedback({
      type: "ok",
      text: editingTeam
        ? `Updated "${tCode.trim()} · ${tName.trim()}" (Capacity: ${capNum}).`
        : `Created "${tCode.trim()} · ${tName.trim()}" (Capacity: ${capNum}).`,
    });
    await loadData();
  };

  const confirmDeleteTeam = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const { error } = await supabase.from("teams").delete().eq("id", deleteTarget.id);
    setDeleting(false);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Deleted ${deleteTarget.code} (${deleteTarget.name}). Assigned members are now unassigned.`,
      });
      if (drawerTeam?.id === deleteTarget.id) setDrawerTeam(null);
      await loadData();
    }
    setDeleteTarget(null);
  };

  const saveBulkCapacity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schemaSupportsCapacity) {
      setBulkCapOpen(false);
      setFeedback({
        type: "err",
        text: "Please run the latest supabase/schema.sql in Supabase SQL Editor first to enable custom per-team capacity.",
      });
      return;
    }
    const cap = Math.max(0, parseInt(bulkCapValue || "20", 10) || 0);
    setSavingBulkCap(true);
    const ids = teams.map((t) => t.id);
    const { error } = await supabase
      .from("teams")
      .update({ max_capacity: cap })
      .in("id", ids);
    setSavingBulkCap(false);
    if (error) {
      setFeedback({
        type: "err",
        text:
          error.code === "PGRST204" ||
          /column .* does not exist|schema cache/i.test(error.message || "")
            ? "Please run the latest supabase/schema.sql in Supabase SQL Editor first to enable custom per-team capacity."
            : error.message,
      });
      return;
    }
    setBulkCapOpen(false);
    setFeedback({
      type: "ok",
      text: `Updated capacity of all ${ids.length} teams to ${cap} members each.`,
    });
    await loadData();
  };

  const runAutoAssignPending = async () => {
    const pending = students.filter((s) => s.arrived && !s.team_id);
    if (!pending.length) {
      setFeedback({ type: "ok", text: "All arrived students in this camp are already assigned to teams." });
      return;
    }
    setAutoAssigning(true);
    setFeedback(null);

    try {
      const {
        data: { session: sess },
      } = await supabase.auth.getSession();
      if (sess?.access_token) {
        const res = await fetch("/api/checkin/auto-assign", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${sess.access_token}`,
          },
          body: JSON.stringify({
            studentIds: pending.map((s) => s.id),
            wing: activeWing,
            assignTeamOnly: true,
          }),
        });
        if (res.ok) {
          const json = await res.json();
          const assignedNow = (json.students || []).filter((s: any) => Boolean(s.team_id)).length;
          setAutoAssigning(false);
          setFeedback({
            type: "ok",
            text:
              assignedNow > 0
                ? `Auto-assigned ${assignedNow} arrived student${assignedNow === 1 ? "" : "s"} into ${activeWing === "girls" ? "Girls" : "Boys"} teams.`
                : "All teams are at full capacity or no team assignments needed.",
          });
          await loadData();
          return;
        }
      }
    } catch {
      // Fallback below
    }

    const { data, error } = await supabase.rpc("admin_auto_assign_pending_teams");
    if (!error) {
      setAutoAssigning(false);
      setFeedback({
        type: "ok",
        text:
          Number(data) > 0
            ? `Auto-assigned ${data} arrived student${Number(data) === 1 ? "" : "s"} sequentially into teams.`
            : "All arrived students are already assigned or all teams are at capacity.",
      });
      await loadData();
      return;
    }
    // Direct sequential auto-assignment fallback
    const counts = new Map<string, number>();
    teams.forEach((t) => counts.set(t.id, (membersByTeam.get(t.id) || []).length));
    let assignedCnt = 0;

    for (const st of pending) {
      const target = teams.find((t) => (counts.get(t.id) || 0) < getTeamCap(t));
      if (!target) break;
      let { error: uErr } = await supabase
        .from("students")
        .update({ team_id: target.id })
        .eq("id", st.id);
      if (uErr) {
        const fb = await campOpsWrite({
          table: "students",
          action: "update",
          id: st.id,
          payload: { team_id: target.id },
          wing: activeWing,
          token: session?.access_token,
        });
        uErr = fb.error as any;
      }
      if (!uErr) {
        counts.set(target.id, (counts.get(target.id) || 0) + 1);
        assignedCnt += 1;
      }
    }
    setAutoAssigning(false);
    setFeedback({
      type: "ok",
      text: `Auto-assigned ${assignedCnt} arrived student${assignedCnt === 1 ? "" : "s"} sequentially (up to 20 per team).`,
    });
    await loadData();
  };

  const reassignSingleStudent = async (
    studentId: string,
    nextTeamId: string | null,
    forceIgnoreCap = false
  ) => {
    setDrawerMovingId(studentId);
    const { error } = await supabase.rpc("admin_reassign_student_team", {
      p_student_id: studentId,
      p_team_id: nextTeamId,
      p_ignore_capacity: forceIgnoreCap,
    });
    if (error) {
      if (nextTeamId && !forceIgnoreCap) {
        const tm = teamMap.get(nextTeamId);
        const curCount = (membersByTeam.get(nextTeamId) || []).filter((s) => s.id !== studentId).length;
        if (tm && curCount >= getTeamCap(tm)) {
          setDrawerMovingId(null);
          setFeedback({
            type: "err",
            text: `${tm.code} (${tm.name}) is already full (${curCount}/${getTeamCap(tm)}).`,
          });
          return;
        }
      }
      const fb = await campOpsWrite({
        table: "students",
        action: "update",
        id: studentId,
        payload: { team_id: nextTeamId },
        wing: activeWing,
        token: session?.access_token,
      });
      setDrawerMovingId(null);
      if (fb.error) {
        setFeedback({ type: "err", text: fb.error.message });
        return;
      }
    }

    setDrawerMovingId(null);
    const targetTm = nextTeamId ? teamMap.get(nextTeamId) : null;
    setFeedback({
      type: "ok",
      text: targetTm
        ? `Moved student to ${targetTm.code} · ${targetTm.name}.`
        : "Removed student from team.",
    });
    await loadData();
  };

  const runBulkReassign = async () => {
    if (selectedIds.size === 0) return;
    const nextTeamId = bulkTargetTeamId === "__unassign__" ? null : bulkTargetTeamId || null;
    if (!bulkTargetTeamId) {
      setFeedback({ type: "err", text: "Choose a destination team or Unassign first." });
      return;
    }
    setBulkMoving(true);
    let moved = 0;
    let errText = "";

    for (const sid of Array.from(selectedIds)) {
      const { error } = await supabase.rpc("admin_reassign_student_team", {
        p_student_id: sid,
        p_team_id: nextTeamId,
        p_ignore_capacity: ignoreCapacity,
      });
      if (error) {
        const fb = await campOpsWrite({
          table: "students",
          action: "update",
          id: sid,
          payload: { team_id: nextTeamId },
          wing: activeWing,
          token: session?.access_token,
        });
        if (fb.error) {
          errText = fb.error.message;
          break;
        }
        moved += 1;
      } else {
        moved += 1;
      }
    }

    setBulkMoving(false);
    setSelectedIds(new Set());
    if (errText) {
      setFeedback({ type: "err", text: `Moved ${moved}, stopped: ${errText}` });
    } else {
      const tm = nextTeamId ? teamMap.get(nextTeamId) : null;
      setFeedback({
        type: "ok",
        text: tm
          ? `Reassigned ${moved} student${moved === 1 ? "" : "s"} to ${tm.code} · ${tm.name}.`
          : `Unassigned ${moved} student${moved === 1 ? "" : "s"} from teams.`,
      });
    }
    await loadData();
  };

  const filteredRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return students.filter((s) => {
      if (rosterArrivalFilter === "arrived" && !s.arrived) return false;
      if (rosterArrivalFilter === "not_arrived" && s.arrived) return false;
      if (rosterTeamFilter === "unassigned" && s.team_id) return false;
      if (rosterTeamFilter === "arrived_unassigned" && !(s.arrived && !s.team_id)) {
        return false;
      }
      if (
        rosterTeamFilter !== "all" &&
        rosterTeamFilter !== "unassigned" &&
        rosterTeamFilter !== "arrived_unassigned" &&
        s.team_id !== rosterTeamFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.full_name?.toLowerCase().includes(q) ||
        (s.registration_no || "").toLowerCase().includes(q) ||
        (s.division || "").toLowerCase().includes(q) ||
        (s.zone || "").toLowerCase().includes(q)
      );
    });
  }, [students, rosterSearch, rosterTeamFilter, rosterArrivalFilter]);

  useEffect(() => {
    setPage(1);
  }, [rosterSearch, rosterTeamFilter, rosterArrivalFilter, tab]);

  const pagedRoster = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRoster.slice(start, start + pageSize);
  }, [filteredRoster, page, pageSize]);

  const drawerCandidates = useMemo(() => {
    if (!drawerTeam) return [];
    const q = drawerAddSearch.trim().toLowerCase();
    return students
      .filter((s) => s.team_id !== drawerTeam.id)
      .filter((s) => {
        if (!q) return true;
        return (
          s.full_name?.toLowerCase().includes(q) ||
          (s.registration_no || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        // Show arrived unassigned students first
        const ua = a.arrived && !a.team_id ? 0 : !a.team_id ? 1 : 2;
        const ub = b.arrived && !b.team_id ? 0 : !b.team_id ? 1 : 2;
        if (ua !== ub) return ua - ub;
        return a.full_name.localeCompare(b.full_name);
      })
      .slice(0, 30);
  }, [students, drawerTeam, drawerAddSearch]);

  const teamExportCols: ExportColumn[] = [
    { key: "display_order", label: "Order", format: (v) => String(v ?? "—") },
    { key: "code", label: "Code" },
    { key: "name", label: "Team Name" },
    {
      key: "id",
      label: "Members / Capacity",
      format: (_v, r: TeamRow) =>
        `${(membersByTeam.get(r.id) || []).length} / ${getTeamCap(r)}`,
    },
    { key: "leader_name", label: "Team Leader", format: (v) => v || "—" },
    {
      key: "mentor_id",
      label: "Staff Mentor",
      format: (v) => (v ? mentorMap.get(v) || "—" : "—"),
    },
  ];

  const rosterExportCols: ExportColumn[] = [
    { key: "registration_no", label: "Reg ID", format: (v) => v || "—" },
    { key: "full_name", label: "Student Name" },
    { key: "gender", label: "Gender", format: (v) => v || "—" },
    { key: "class_grade", label: "Class", format: (v) => v || "—" },
    {
      key: "team_id",
      label: "Team",
      format: (v) => {
        const t = v ? teamMap.get(v) : null;
        return t ? `${t.code} · ${t.name}` : "Unassigned";
      },
    },
    { key: "arrived", label: "Arrival", format: (v) => (v ? "Arrived" : "Not Arrived") },
    {
      key: "division",
      label: "Division / Zone",
      format: (_v, r) => [r.division, r.zone].filter(Boolean).join(" · ") || "—",
    },
  ];

  if (!canView) {
    return (
      <div className="card p-10 text-center">
        <Lock size={28} className="mx-auto text-slate-400" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Access Restricted</h2>
        <p className="mt-1 text-sm text-slate-500">
          Your role does not have permission to view Teams &amp; Volunteers.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Team Formation &amp; Capacity
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            Teams &amp; Auto-Assignment
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Arriving students are auto-assigned sequentially until each team reaches its
            capacity (default 20). Rename teams, edit capacities, or reassign members anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <button
                type="button"
                onClick={() =>
                  tab === "teams"
                    ? exportRowsToCsv(teams, teamExportCols, "induccion-teams.csv")
                    : exportRowsToCsv(filteredRoster, rosterExportCols, "induccion-team-roster.csv")
                }
                disabled={tab === "teams" ? !teams.length : !filteredRoster.length}
                className="btn-secondary"
              >
                <Download size={15} /> CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  tab === "teams"
                    ? exportRowsToPdf(teams, teamExportCols, {
                        title: "Teams & Capacity Summary",
                        subtitle: "Auto-assignment fill order, capacity & mentors",
                        filename: "induccion-teams.pdf",
                      })
                    : exportRowsToPdf(filteredRoster, rosterExportCols, {
                        title: "Student Team Roster",
                        subtitle: "Team allocations and arrival status",
                        filename: "induccion-team-roster.pdf",
                      })
                }
                disabled={tab === "teams" ? !teams.length : !filteredRoster.length}
                className="btn-secondary"
              >
                <FileText size={15} /> PDF
              </button>
            </>
          )}
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="btn-secondary"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => {
                  setBulkCapValue("20");
                  setBulkCapOpen(true);
                }}
                className="btn-secondary"
              >
                <SlidersHorizontal size={15} /> Set All Capacity
              </button>
              <button
                type="button"
                onClick={runAutoAssignPending}
                disabled={autoAssigning}
                className="btn-secondary"
              >
                <Wand2 size={15} className={autoAssigning ? "animate-spin" : ""} />
                {autoAssigning ? "Assigning..." : "Auto-Assign Arrived"}
              </button>
            </>
          )}
          {canCreate && (
            <button type="button" onClick={openCreateTeam} className="btn">
              <Plus size={16} /> Add Team
            </button>
          )}
        </div>
      </div>

      {!schemaSupportsCapacity && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          Run the latest <code className="font-mono">supabase/schema.sql</code> in Supabase SQL Editor to enable custom per-team capacity &amp; atomic counter auto-assignment (currently defaulting to 20 per team).
        </div>
      )}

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
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle size={16} className="text-red-600 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 opacity-60 hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Teams
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{stats.totalTeams}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Capacity
          </div>
          <div className="mt-1 text-2xl font-extrabold text-forest">{stats.totalCapacity}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Assigned Members
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{stats.assigned}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Open Team Slots
          </div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-700">{stats.openSlots}</div>
        </div>
        <div className="card p-4 col-span-2 sm:col-span-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Arrived Unassigned
          </div>
          <div className="mt-1 text-2xl font-extrabold text-amber-800">
            {stats.arrivedUnassigned}
          </div>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("teams")}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
            tab === "teams"
              ? "bg-forest text-white shadow-sm"
              : "bg-white border border-[#dce4df] text-slate-700 hover:bg-mint-soft"
          }`}
        >
          <UsersRound size={14} /> Teams &amp; Capacity ({teams.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("roster")}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
            tab === "roster"
              ? "bg-forest text-white shadow-sm"
              : "bg-white border border-[#dce4df] text-slate-700 hover:bg-mint-soft"
          }`}
        >
          <ArrowRightLeft size={14} /> Members &amp; Reassign ({students.length})
        </button>
      </div>

      {/* TAB 1: Teams Grid */}
      {tab === "teams" && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((tm) => {
            const members = membersByTeam.get(tm.id) || [];
            const cap = getTeamCap(tm);
            const pct = cap > 0 ? Math.min(100, Math.round((members.length / cap) * 100)) : 0;
            const isFull = cap > 0 && members.length >= cap;
            const mentorName = tm.mentor_id ? mentorMap.get(tm.mentor_id) || "Assigned" : null;

            return (
              <div key={tm.id} className="card p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-mint-soft px-2 py-0.5 font-mono text-xs font-bold text-forest">
                          {tm.code}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-400">
                          Order #{tm.display_order ?? 1}
                        </span>
                      </div>
                      <h2 className="mt-1.5 text-lg font-bold text-slate-900 truncate">
                        {tm.name}
                      </h2>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => openEditTeam(tm)}
                          title="Rename, edit capacity or mentor"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(tm)}
                          title="Delete team"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Capacity Bar */}
                  <div className="rounded-xl border border-[#e3eae6] bg-[#f8faf9] p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-600">Team Occupancy</span>
                      <span
                        className={`font-bold ${
                          isFull ? "text-amber-800" : "text-forest"
                        }`}
                      >
                        {members.length} / {cap} members
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isFull
                            ? "bg-amber-500"
                            : "bg-gradient-to-r from-forest to-emerald-500"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{isFull ? "Team Full" : `${Math.max(0, cap - members.length)} slots open`}</span>
                      <span>{pct}% filled</span>
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 space-y-1">
                    <div>
                      <span className="text-slate-400">Mentor:</span>{" "}
                      <strong className="text-slate-800">{mentorName || "Unassigned"}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">Leader:</span>{" "}
                      <strong className="text-slate-800">{tm.leader_name || "—"}</strong>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-[#eef2ef]">
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTeam(tm);
                      setDrawerAddSearch("");
                    }}
                    className="btn-secondary flex-1 py-2 text-xs"
                  >
                    <UsersRound size={14} /> Members &amp; Reassign ({members.length})
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => openEditTeam(tm)}
                      className="btn py-2 px-3 text-xs"
                    >
                      Edit
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {!teams.length && (
            <div className="card p-10 text-center text-sm text-slate-400 sm:col-span-2 lg:col-span-3">
              {loading ? "Loading teams..." : "No teams configured yet. Click Add Team to create one."}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Full Member Roster & Bulk Reassignment */}
      {tab === "roster" && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-5 py-3.5">
            <div className="flex flex-1 items-center gap-2.5 min-w-[200px]">
              <Search size={16} className="text-slate-400 shrink-0" />
              <input
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Search student name, registration ID, division, zone..."
                className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={rosterTeamFilter}
                onChange={(e) => setRosterTeamFilter(e.target.value)}
                className="rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
              >
                <option value="all">All Teams ({students.length})</option>
                <option value="arrived_unassigned">
                  Arrived &amp; Unassigned ({stats.arrivedUnassigned})
                </option>
                <option value="unassigned">All Unassigned</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} · {t.name} ({(membersByTeam.get(t.id) || []).length}/{getTeamCap(t)})
                  </option>
                ))}
              </select>

              <select
                value={rosterArrivalFilter}
                onChange={(e) => setRosterArrivalFilter(e.target.value)}
                className="rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
              >
                <option value="all">All Arrival States</option>
                <option value="arrived">Arrived Only</option>
                <option value="not_arrived">Not Arrived Only</option>
              </select>
            </div>
          </div>

          {isAdmin && selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50/70 px-5 py-3 text-xs">
              <span className="font-bold text-emerald-900">
                {selectedIds.size} student{selectedIds.size === 1 ? "" : "s"} selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={bulkTargetTeamId}
                  onChange={(e) => setBulkTargetTeamId(e.target.value)}
                  className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none"
                >
                  <option value="">Move to team...</option>
                  <option value="__unassign__">Remove from Team (Unassign)</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} · {t.name} ({(membersByTeam.get(t.id) || []).length}/{getTeamCap(t)})
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ignoreCapacity}
                    onChange={(e) => setIgnoreCapacity(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-forest"
                  />
                  Override capacity
                </label>
                <button
                  type="button"
                  disabled={bulkMoving || !bulkTargetTeamId}
                  onClick={runBulkReassign}
                  className="btn py-1.5 px-3 text-xs"
                >
                  {bulkMoving ? "Moving..." : "Apply Move"}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="btn-secondary py-1.5 px-3 text-xs"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-[#eef2ef]">
            {pagedRoster.map((st) => {
              const tm = st.team_id ? teamMap.get(st.team_id) : null;
              const checked = selectedIds.has(st.id);
              return (
                <div key={st.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {isAdmin && (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(st.id)) next.delete(st.id);
                              else next.add(st.id);
                              return next;
                            })
                          }
                          className="mt-1 h-4 w-4 rounded accent-forest"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900">{st.full_name}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                            {st.registration_no || "PENDING"}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              st.arrived
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {st.arrived ? "Arrived" : "Not Arrived"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                  {isAdmin && (
                    <select
                      value={st.team_id || ""}
                      disabled={drawerMovingId === st.id}
                      onChange={(e) =>
                        reassignSingleStudent(st.id, e.target.value || null, true)
                      }
                      className="input py-1.5 text-xs"
                    >
                      <option value="">Unassigned (No Team)</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.code} · {t.name} ({(membersByTeam.get(t.id) || []).length}/{getTeamCap(t)})
                        </option>
                      ))}
                    </select>
                  )}
                  {!isAdmin && (
                    <div className="text-xs font-semibold text-forest">
                      {tm ? `${tm.code} · ${tm.name}` : "Unassigned"}
                    </div>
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
                  {isAdmin && (
                    <th className="w-10">
                      <input
                        type="checkbox"
                        checked={
                          pagedRoster.length > 0 &&
                          pagedRoster.every((s) => selectedIds.has(s.id))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds(new Set(pagedRoster.map((s) => s.id)));
                          } else {
                            setSelectedIds(new Set());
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
                  <th>Arrival</th>
                  <th>Assigned Team</th>
                </tr>
              </thead>
              <tbody>
                {pagedRoster.map((st) => {
                  const tm = st.team_id ? teamMap.get(st.team_id) : null;
                  return (
                    <tr key={st.id}>
                      {isAdmin && (
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedIds.has(st.id)}
                            onChange={() =>
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(st.id)) next.delete(st.id);
                                else next.add(st.id);
                                return next;
                              })
                            }
                            className="h-4 w-4 rounded accent-forest"
                          />
                        </td>
                      )}
                      <td className="font-mono text-xs font-semibold">
                        {st.registration_no || "—"}
                      </td>
                      <td className="font-semibold text-slate-900">{st.full_name}</td>
                      <td className="text-xs text-slate-600">
                        {[st.class_grade, st.gender].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="text-xs text-slate-600">
                        {[st.division, st.zone].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            st.arrived
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {st.arrived ? "Arrived" : "Not Arrived"}
                        </span>
                      </td>
                      <td>
                        {isAdmin ? (
                          <select
                            value={st.team_id || ""}
                            disabled={drawerMovingId === st.id}
                            onChange={(e) =>
                              reassignSingleStudent(st.id, e.target.value || null, true)
                            }
                            className="rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none"
                          >
                            <option value="">Unassigned</option>
                            {teams.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.code} · {t.name} ({(membersByTeam.get(t.id) || []).length}/{getTeamCap(t)})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs font-semibold text-forest">
                            {tm ? `${tm.code} · ${tm.name}` : "Unassigned"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!pagedRoster.length && (
                  <tr>
                    <td
                      colSpan={isAdmin ? 7 : 6}
                      className="py-12 text-center text-sm text-slate-400"
                    >
                      No matching students found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <TablePagination
            totalItems={filteredRoster.length}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(n) => {
              setPageSize(n);
              setPage(1);
            }}
          />
        </div>
      )}

      {/* Add / Edit / Rename / Capacity Team Modal */}
      {teamModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveTeam}
            className="card my-auto flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingTeam ? `Edit / Rename ${editingTeam.code}` : "Create New Team"}
                </h2>
                <p className="text-xs text-slate-500">
                  Rename team, set maximum member capacity, fill order, and mentor
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTeamModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Team Code <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1.5 font-mono"
                    value={tCode}
                    onChange={(e) => setTCode(e.target.value)}
                    placeholder="T01"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Team Name <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1.5"
                    value={tName}
                    onChange={(e) => setTName(e.target.value)}
                    placeholder="e.g. Al-Biruni House"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Max Member Capacity <span className="text-red-500">*</span>
                  <input
                    type="number"
                    min={0}
                    required
                    className="input mt-1.5 font-mono"
                    value={tCapacity}
                    onChange={(e) => setTCapacity(e.target.value)}
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Auto-Assign Fill Order
                  <input
                    type="number"
                    min={1}
                    className="input mt-1.5 font-mono"
                    value={tOrder}
                    onChange={(e) => setTOrder(e.target.value)}
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Staff Mentor (optional)
                <select
                  className="input mt-1.5"
                  value={tMentorId}
                  onChange={(e) => setTMentorId(e.target.value)}
                >
                  <option value="">No Mentor Assigned</option>
                  {mentors.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} ({m.role.replaceAll("_", " ")})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Student Team Leader (optional)
                <input
                  className="input mt-1.5"
                  value={tLeader}
                  onChange={(e) => setTLeader(e.target.value)}
                  placeholder="Leader name"
                />
              </label>
            </div>

            <div className="flex shrink-0 justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setTeamModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingTeam} className="btn">
                {savingTeam ? "Saving..." : editingTeam ? "Save Team" : "Create Team"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Set Capacity Modal */}
      {bulkCapOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveBulkCapacity}
            className="card my-auto flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Set Capacity for All Teams
                </h2>
                <p className="text-xs text-slate-500">
                  Updates member limit across all {teams.length} teams
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkCapOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <label className="block text-xs font-semibold text-slate-700">
                Max Students Per Team <span className="text-red-500">*</span>
                <input
                  type="number"
                  min={1}
                  required
                  className="input mt-1.5 font-mono text-base font-bold"
                  value={bulkCapValue}
                  onChange={(e) => setBulkCapValue(e.target.value)}
                />
              </label>
              <div className="rounded-xl border border-[#dce4df] bg-[#f8faf9] p-3 text-xs text-slate-600">
                Total camp team capacity will become{" "}
                <strong>{(parseInt(bulkCapValue || "0", 10) || 0) * teams.length}</strong>{" "}
                across {teams.length} teams.
              </div>
            </div>
            <div className="flex shrink-0 justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setBulkCapOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingBulkCap} className="btn">
                {savingBulkCap ? "Updating..." : "Update All Teams"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Team Confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <div className="card my-auto w-full max-w-md p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Delete Team?</h3>
            <p className="mt-2 text-sm text-slate-600">
              Delete <strong>{deleteTarget.code} · {deleteTarget.name}</strong>? Any
              assigned students will become unassigned (not deleted).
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
                disabled={deleting}
                onClick={confirmDeleteTeam}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                {deleting ? "Deleting..." : "Delete Team"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Team Members & Reassignment Side Drawer */}
      {drawerTeam && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm">
          <div className="flex h-[100dvh] w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  {drawerTeam.code} · Order #{drawerTeam.display_order ?? 1}
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  {drawerTeam.name} — Members ({(membersByTeam.get(drawerTeam.id) || []).length}/
                  {getTeamCap(drawerTeam)})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDrawerTeam(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5">
              {/* Current Team Members */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Current Members ({(membersByTeam.get(drawerTeam.id) || []).length})
                </div>
                <div className="divide-y divide-[#eef2ef] rounded-2xl border border-[#e3eae6] overflow-hidden">
                  {(membersByTeam.get(drawerTeam.id) || []).map((m, idx) => (
                    <div
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs bg-white"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900">
                          {idx + 1}. {m.full_name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {m.registration_no || "PENDING"} · {m.gender || "—"} ·{" "}
                          {m.class_grade || "—"}
                        </div>
                      </div>
                      {isAdmin && (
                        <div className="flex items-center gap-1.5">
                          <select
                            value={m.team_id || ""}
                            disabled={drawerMovingId === m.id}
                            onChange={(e) =>
                              reassignSingleStudent(m.id, e.target.value || null, true)
                            }
                            className="rounded-xl border border-[#dce4df] bg-[#f8faf9] px-2.5 py-1 text-[11px] font-semibold text-slate-700 outline-none"
                          >
                            <option value="">Remove from team</option>
                            {teams.map((t) => (
                              <option key={t.id} value={t.id}>
                                Move → {t.code} ({(membersByTeam.get(t.id) || []).length}/{getTeamCap(t)})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  ))}
                  {(membersByTeam.get(drawerTeam.id) || []).length === 0 && (
                    <div className="p-6 text-center text-xs text-slate-400 bg-white">
                      No members assigned to {drawerTeam.code} yet.
                    </div>
                  )}
                </div>
              </div>

              {/* Add / Transfer Student Into This Team */}
              {isAdmin && (
                <div className="space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Add or Transfer Student into {drawerTeam.code}
                  </div>
                  <div className="flex items-center gap-2 rounded-full border border-[#d9e2dd] bg-[#f8faf9] px-3.5 h-9">
                    <Search size={14} className="text-slate-400" />
                    <input
                      value={drawerAddSearch}
                      onChange={(e) => setDrawerAddSearch(e.target.value)}
                      placeholder="Search student to add or move here..."
                      className="w-full bg-transparent text-xs outline-none"
                    />
                  </div>
                  <div className="divide-y divide-[#eef2ef] rounded-2xl border border-[#e3eae6] overflow-hidden">
                    {drawerCandidates.map((cand) => {
                      const fromTm = cand.team_id ? teamMap.get(cand.team_id) : null;
                      return (
                        <div
                          key={cand.id}
                          className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs bg-white"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {cand.full_name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              <span className="font-mono">{cand.registration_no || "PENDING"}</span>
                              {" · "}
                              {cand.arrived ? "Arrived" : "Not Arrived"}
                              {fromTm ? ` · Currently ${fromTm.code}` : " · Unassigned"}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={drawerMovingId === cand.id}
                            onClick={() => reassignSingleStudent(cand.id, drawerTeam.id, true)}
                            className="btn-secondary py-1 px-2.5 text-[11px] shrink-0"
                          >
                            <UserPlus size={12} /> {fromTm ? "Move here" : "Add"}
                          </button>
                        </div>
                      );
                    })}
                    {!drawerCandidates.length && (
                      <div className="p-4 text-center text-xs text-slate-400 bg-white">
                        No other students match your search.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex shrink-0 justify-end border-t border-slate-100 bg-[#f9fbfa] px-6 py-3.5">
              <button
                type="button"
                onClick={() => setDrawerTeam(null)}
                className="btn-secondary text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
