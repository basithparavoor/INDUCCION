"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { recordMatchesCamp, studentMatchesWing } from "@/lib/campWing";
import { campOpsWrite } from "@/lib/campWrite";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import {
  BedDouble,
  Plus,
  Pencil,
  Trash2,
  ArrowRightLeft,
  Search,
  RefreshCw,
  Download,
  FileText,
  X,
  CheckCircle2,
  AlertCircle,
  Shield,
  Wand2,
  Users,
} from "lucide-react";

type Dormitory = {
  id: string;
  room_name: string;
  gender_scope: "ALL" | "MALE" | "FEMALE";
  max_seats: number;
  seat_prefix: string;
  seat_start_number: number;
  seat_numbers: string[];
  display_order: number;
  notes: string | null;
};

function getSeatLabel(d: Dormitory, idx: number): string {
  const custom = Array.isArray(d.seat_numbers) ? d.seat_numbers[idx - 1] : null;
  if (custom && String(custom).trim()) return String(custom).trim();
  const num = (d.seat_start_number || 1) + idx - 1;
  return `${d.seat_prefix || ""}${String(num).padStart(2, "0")}`;
}

function buildSeatSequence(maxSeats: number, prefix: string, startNum: number): string[] {
  return Array.from({ length: Math.max(1, maxSeats) }, (_, i) => {
    const n = startNum + i;
    return `${prefix}${String(n).padStart(2, "0")}`;
  });
}

export default function DormitoriesPage() {
  const {
    can,
    profile,
    session,
    activeWing,
    activeCampId,
    boysCampId,
    campAccess,
    isWingReadOnly,
  } = useAuth();
  const canView = can("dormitories", "view");
  const canManage =
    !isWingReadOnly &&
    (can("dormitories", "edit") ||
      [
        "super_admin",
        "girls_sub_admin",
        "camp_director",
        "camp_coordinator",
        "accommodation",
      ].includes(profile?.role || "") ||
      Boolean(campAccess.isSubAdmin) ||
      Boolean(campAccess.isCampusPrincipal));
  const canDelete = can("dormitories", "delete");
  const canExport = can("dormitories", "export");

  const [dorms, setDorms] = useState<Dormitory[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Filters
  const [search, setSearch] = useState("");
  const [dormFilter, setDormFilter] = useState("all");
  const [seatStateFilter, setSeatStateFilter] = useState<"all" | "assigned" | "unassigned_arrived">("all");
  const [genderFilter, setGenderFilter] = useState("all");

  // Add / Edit Dormitory Modal
  const [dormModalOpen, setDormModalOpen] = useState(false);
  const [editingDormId, setEditingDormId] = useState<string | null>(null);
  const [roomName, setRoomName] = useState("");
  const [genderScope, setGenderScope] = useState<"ALL" | "MALE" | "FEMALE">("ALL");
  const [maxSeats, setMaxSeats] = useState("20");
  const [seatPrefix, setSeatPrefix] = useState("D1-");
  const [seatStart, setSeatStart] = useState("1");
  const [displayOrder, setDisplayOrder] = useState("1");
  const [notes, setNotes] = useState("");
  const [seatNumbers, setSeatNumbers] = useState<string[]>([]);
  const [showSeatCustom, setShowSeatCustom] = useState(false);
  const [savingDorm, setSavingDorm] = useState(false);

  // Transfer / Assign Seat Modal
  const [transferStudent, setTransferStudent] = useState<any | null>(null);
  const [targetDormId, setTargetDormId] = useState("");
  const [targetSeatIdx, setTargetSeatIdx] = useState<string>("auto");
  const [savingTransfer, setSavingTransfer] = useState(false);

  // Empty Seat Picker (Assign a student directly to clicked empty seat)
  const [emptySeatSlot, setEmptySeatSlot] = useState<{
    dorm: Dormitory;
    seatIdx: number;
    seatLabel: string;
  } | null>(null);
  const [slotSearch, setSlotSearch] = useState("");

  const load = async () => {
    setLoading(true);
    const [{ data: dm }, { data: st }] = await Promise.all([
      supabase
        .from("dormitories")
        .select("*")
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("students")
        .select(
          "id,registration_no,full_name,gender,division,zone,arrived,arrived_at,dormitory_id,dorm_seat_index,dorm_seat_no,camp_id"
        )
        .eq("archived", false)
        .order("full_name"),
    ]);

    setDorms(
      ((dm as Dormitory[]) || []).filter((d: any) =>
        recordMatchesCamp(d, activeCampId, boysCampId)
      )
    );
    setStudents(
      ((st as any[]) || []).filter((s) =>
        studentMatchesWing(s, activeWing, activeCampId)
      )
    );
    setLoading(false);
  };

  useEffect(() => {
    if (canView) load();
  }, [canView, activeWing, activeCampId]);

  const dormMap = useMemo(() => new Map(dorms.map((d) => [d.id, d])), [dorms]);

  // Map occupied seats per dorm
  const occupantsByDorm = useMemo(() => {
    const map = new Map<string, Map<number, any>>();
    students.forEach((s) => {
      if (!s.dormitory_id || !s.dorm_seat_index) return;
      if (!map.has(s.dormitory_id)) map.set(s.dormitory_id, new Map());
      map.get(s.dormitory_id)!.set(Number(s.dorm_seat_index), s);
    });
    return map;
  }, [students]);

  const totalCapacity = dorms.reduce((sum, d) => sum + Number(d.max_seats || 0), 0);
  const occupiedCount = students.filter((s) => Boolean(s.dormitory_id)).length;
  const unassignedArrivedCount = students.filter(
    (s) => s.arrived && !s.dormitory_id
  ).length;

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (dormFilter !== "all") {
        if (dormFilter === "__missing__") {
          if (s.dormitory_id) return false;
        } else if (s.dormitory_id !== dormFilter) {
          return false;
        }
      }
      if (seatStateFilter === "assigned" && !s.dormitory_id) return false;
      if (seatStateFilter === "unassigned_arrived" && (!s.arrived || s.dormitory_id)) {
        return false;
      }
      if (genderFilter !== "all" && (s.gender || "").toUpperCase() !== genderFilter) {
        return false;
      }
      if (!q) return true;
      const dormName = s.dormitory_id ? dormMap.get(s.dormitory_id)?.room_name || "" : "";
      return [
        s.full_name,
        s.registration_no,
        s.dorm_seat_no,
        dormName,
        s.division,
        s.zone,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [students, dormFilter, seatStateFilter, genderFilter, search, dormMap]);

  // Dormitory Modal Helpers
  const openCreateDorm = () => {
    const nextOrder = dorms.length + 1;
    const prefix = `D${nextOrder}-`;
    setEditingDormId(null);
    setRoomName("");
    setGenderScope("ALL");
    setMaxSeats("20");
    setSeatPrefix(prefix);
    setSeatStart("1");
    setDisplayOrder(String(nextOrder));
    setNotes("");
    setSeatNumbers(buildSeatSequence(20, prefix, 1));
    setShowSeatCustom(false);
    setDormModalOpen(true);
  };

  const openEditDorm = (d: Dormitory) => {
    setEditingDormId(d.id);
    setRoomName(d.room_name);
    setGenderScope(d.gender_scope || "ALL");
    setMaxSeats(String(d.max_seats));
    setSeatPrefix(d.seat_prefix || "");
    setSeatStart(String(d.seat_start_number || 1));
    setDisplayOrder(String(d.display_order || 1));
    setNotes(d.notes || "");
    const existing = Array.isArray(d.seat_numbers) && d.seat_numbers.length
      ? Array.from({ length: d.max_seats }, (_, i) => getSeatLabel(d, i + 1))
      : buildSeatSequence(d.max_seats, d.seat_prefix || "", d.seat_start_number || 1);
    setSeatNumbers(existing);
    setShowSeatCustom(false);
    setDormModalOpen(true);
  };

  const regenerateSeatNumbers = (countStr = maxSeats, pfx = seatPrefix, st = seatStart) => {
    const count = Math.max(1, Math.min(500, Number(countStr || 1)));
    const start = Number(st || 1);
    setSeatNumbers(buildSeatSequence(count, pfx, start));
  };

  const saveDorm = async (e: React.FormEvent) => {
    e.preventDefault();
    const count = Math.max(1, Number(maxSeats || 0));
    if (!roomName.trim() || !count) return;
    setSavingDorm(true);
    const normalizedLabels = Array.from({ length: count }, (_, i) => {
      const val = seatNumbers[i]?.trim();
      if (val) return val;
      return `${seatPrefix}${String(Number(seatStart || 1) + i).padStart(2, "0")}`;
    });

    const payload = {
      ...(activeCampId && !editingDormId ? { camp_id: activeCampId } : {}),
      room_name: roomName.trim(),
      gender_scope: editingDormId
        ? genderScope
        : activeWing === "girls"
        ? "FEMALE"
        : genderScope === "ALL"
        ? "MALE"
        : genderScope,
      max_seats: count,
      seat_prefix: seatPrefix,
      seat_start_number: Number(seatStart || 1),
      seat_numbers: normalizedLabels,
      display_order: Number(displayOrder || 1),
      notes: notes.trim() || null,
    };

    let res: { error: any } = editingDormId
      ? await supabase.from("dormitories").update(payload).eq("id", editingDormId)
      : await supabase.from("dormitories").insert(payload);

    if (
      res.error &&
      (res.error.code === "42501" ||
        /row-level security|permission denied|policy/i.test(res.error.message || ""))
    ) {
      res = await campOpsWrite({
        table: "dormitories",
        action: editingDormId ? "update" : "insert",
        payload,
        id: editingDormId || null,
        wing: activeWing,
        token: session?.access_token,
      });
    }

    // Also sync dorm_seat_no on already-assigned students if seat labels changed
    if (!res.error && editingDormId) {
      const assigned = students.filter(
        (s) => s.dormitory_id === editingDormId && s.dorm_seat_index
      );
      for (const st of assigned) {
        const nextLabel = normalizedLabels[Number(st.dorm_seat_index) - 1];
        if (nextLabel && nextLabel !== st.dorm_seat_no) {
          await supabase
            .from("students")
            .update({ dorm_seat_no: nextLabel })
            .eq("id", st.id);
        }
      }
    }

    setSavingDorm(false);
    if (res.error) {
      setFeedback({ type: "err", text: res.error.message });
    } else {
      setDormModalOpen(false);
      setFeedback({
        type: "ok",
        text: editingDormId
          ? `Updated dormitory "${roomName.trim()}".`
          : `Added dormitory "${roomName.trim()}" with ${count} numbered seats.`,
      });
      await load();
    }
  };

  const deleteDorm = async (d: Dormitory) => {
    let { error }: { error: any } = await supabase
      .from("dormitories")
      .delete()
      .eq("id", d.id);
    if (
      error &&
      (error.code === "42501" ||
        /row-level security|permission denied|policy/i.test(error.message || ""))
    ) {
      const fb = await campOpsWrite({
        table: "dormitories",
        action: "delete",
        id: d.id,
        wing: activeWing,
        token: session?.access_token,
      });
      error = fb.error;
    }
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({ type: "ok", text: `Deleted dormitory "${d.room_name}".` });
      await load();
    }
  };

  // Auto-assign any pending arrived students strictly within the active camp wing
  const runAutoAssignPending = async () => {
    const pending = students.filter((s) => s.arrived && !s.dormitory_id);
    if (!pending.length) {
      setFeedback({ type: "ok", text: "All arrived students in this camp already have dormitory seats." });
      return;
    }
    if (dorms.length === 0) {
      setFeedback({ type: "err", text: "Add at least one dormitory first before auto-assigning seats." });
      return;
    }
    try {
      const token =
        session?.access_token ||
        (await supabase.auth.getSession()).data.session?.access_token;
      if (token) {
        const res = await fetch("/api/checkin/auto-assign", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            studentIds: pending.map((s) => s.id),
            wing: activeWing,
            assignDormOnly: true,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok) {
          const assignedCount = (json.students || []).filter((s: any) => Boolean(s.dormitory_id)).length;
          setFeedback({
            type: "ok",
            text: `Auto-assigned dormitory seats to ${assignedCount} arrived student(s).`,
          });
          await load();
          return;
        }
      }
    } catch {
      // fallback below
    }
    const { data, error } = await supabase.rpc("admin_auto_assign_pending_dorms");
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Auto-assigned dormitory seats to ${data ?? 0} arrived student(s).`,
      });
      await load();
    }
  };

  // Transfer / Assign Modal
  const openTransferModal = (st: any) => {
    setTransferStudent(st);
    setTargetDormId(st.dormitory_id || dorms[0]?.id || "");
    setTargetSeatIdx(st.dorm_seat_index ? String(st.dorm_seat_index) : "auto");
  };

  const availableSeatsInTarget = useMemo(() => {
    if (!targetDormId) return [];
    const d = dormMap.get(targetDormId);
    if (!d) return [];
    const occ = occupantsByDorm.get(d.id) || new Map();
    const list: { idx: number; label: string; occupiedByOther: boolean }[] = [];
    for (let i = 1; i <= d.max_seats; i++) {
      const occSt = occ.get(i);
      const isOther = Boolean(occSt && occSt.id !== transferStudent?.id);
      list.push({
        idx: i,
        label: getSeatLabel(d, i),
        occupiedByOther: isOther,
      });
    }
    return list;
  }, [targetDormId, dormMap, occupantsByDorm, transferStudent?.id]);

  const applyDormSeatFallback = async (
    studentId: string,
    dormId: string | null,
    seatIndex: number | null
  ) => {
    if (!dormId) {
      return await campOpsWrite({
        table: "students",
        action: "update",
        id: studentId,
        payload: { dormitory_id: null, dorm_seat_index: null, dorm_seat_no: null },
        wing: activeWing,
        token: session?.access_token,
      });
    }
    const d = dormMap.get(dormId);
    if (!d) return { data: null, error: { message: "Dormitory not found." } };
    const occ = occupantsByDorm.get(dormId) || new Map();
    let idx = seatIndex;
    if (!idx) {
      for (let i = 1; i <= d.max_seats; i++) {
        const occSt = occ.get(i);
        if (!occSt || occSt.id === studentId) {
          idx = i;
          break;
        }
      }
    }
    if (!idx) return { data: null, error: { message: `Dormitory ${d.room_name} has no free seats.` } };
    const occByOther = occ.get(idx);
    if (occByOther && occByOther.id !== studentId) {
      return { data: null, error: { message: `Seat ${getSeatLabel(d, idx)} is already occupied by ${occByOther.full_name}.` } };
    }
    const label = getSeatLabel(d, idx);
    return await campOpsWrite({
      table: "students",
      action: "update",
      id: studentId,
      payload: { dormitory_id: dormId, dorm_seat_index: idx, dorm_seat_no: label },
      wing: activeWing,
      token: session?.access_token,
    });
  };

  const submitTransfer = async (vacate = false) => {
    if (!transferStudent) return;
    setSavingTransfer(true);
    let { error }: { error: any } = await supabase.rpc("admin_assign_dorm_seat", {
      p_student_id: transferStudent.id,
      p_dormitory_id: vacate ? null : targetDormId || null,
      p_seat_index:
        vacate || targetSeatIdx === "auto" ? null : Number(targetSeatIdx),
    });
    if (error) {
      const fb = await applyDormSeatFallback(
        transferStudent.id,
        vacate ? null : targetDormId || null,
        vacate || targetSeatIdx === "auto" ? null : Number(targetSeatIdx)
      );
      error = fb.error;
    }
    setSavingTransfer(false);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: vacate
          ? `Vacated dormitory seat for ${transferStudent.full_name}.`
          : `Updated dormitory seat for ${transferStudent.full_name}.`,
      });
      setTransferStudent(null);
      await load();
    }
  };

  const assignStudentToEmptySlot = async (studentId: string, studentName: string) => {
    if (!emptySeatSlot) return;
    let { error }: { error: any } = await supabase.rpc("admin_assign_dorm_seat", {
      p_student_id: studentId,
      p_dormitory_id: emptySeatSlot.dorm.id,
      p_seat_index: emptySeatSlot.seatIdx,
    });
    if (error) {
      const fb = await applyDormSeatFallback(
        studentId,
        emptySeatSlot.dorm.id,
        emptySeatSlot.seatIdx
      );
      error = fb.error;
    }
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Assigned ${studentName} to ${emptySeatSlot.dorm.room_name} (${emptySeatSlot.seatLabel}).`,
      });
      setEmptySeatSlot(null);
      await load();
    }
  };

  if (!canView) {
    return (
      <div className="card p-10 text-center">
        <Shield size={28} className="mx-auto text-slate-400" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Restricted access</h2>
        <p className="mt-1 text-sm text-slate-500">
          Your role does not have access to Dormitories &amp; Seat Management.
        </p>
      </div>
    );
  }

  const exportCols: ExportColumn[] = [
    { key: "registration_no", label: "Reg ID" },
    { key: "full_name", label: "Student Name" },
    { key: "gender", label: "Gender" },
    { key: "division", label: "Division" },
    { key: "room_name", label: "Dormitory / Room" },
    { key: "dorm_seat_no", label: "Seat No" },
  ];

  const exportRows = filteredStudents.map((s) => ({
    registration_no: s.registration_no || "—",
    full_name: s.full_name,
    gender: s.gender || "—",
    division: s.division || "—",
    room_name: s.dormitory_id ? dormMap.get(s.dormitory_id)?.room_name || "—" : "Unassigned",
    dorm_seat_no: s.dorm_seat_no || "—",
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Accommodation &amp; Check-In
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            Dormitories &amp; Seat Allocation
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Configure rooms, max seats, and custom seat numbers. Students are auto-assigned seats in arrival order at Counter; Admins can edit or transfer seats here.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <button
                type="button"
                disabled={!exportRows.length}
                onClick={() =>
                  exportRowsToCsv(
                    exportRows,
                    exportCols,
                    `induccion-dormitories-${new Date().toISOString().slice(0, 10)}.csv`
                  )
                }
                className="btn-secondary"
              >
                <Download size={15} /> CSV
              </button>
              <button
                type="button"
                disabled={!exportRows.length}
                onClick={() =>
                  exportRowsToPdf(exportRows, exportCols, {
                    title: "Dormitory & Seat Allocation",
                    filename: `induccion-dormitories-${new Date().toISOString().slice(0, 10)}.pdf`,
                  })
                }
                className="btn-secondary"
              >
                <FileText size={15} /> PDF
              </button>
            </>
          )}
          {canManage && unassignedArrivedCount > 0 && (
            <button
              type="button"
              onClick={runAutoAssignPending}
              className="btn-secondary"
            >
              <Wand2 size={15} /> Auto-Assign ({unassignedArrivedCount} Arrived)
            </button>
          )}
          <button type="button" onClick={load} disabled={loading} className="btn-secondary">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          {canManage && (
            <button type="button" onClick={openCreateDorm} className="btn">
              <Plus size={16} /> Add Dormitory
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Dormitories / Rooms
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{dorms.length}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Seats
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{totalCapacity}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Occupied Seats
          </div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-700">
            {occupiedCount}
          </div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Available Seats
          </div>
          <div className="mt-1 text-2xl font-extrabold text-forest">
            {Math.max(0, totalCapacity - occupiedCount)}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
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
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 opacity-60 hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Dormitories & Interactive Seat Map Grid */}
      <div className="space-y-4">
        {dorms.map((d) => {
          const occ = occupantsByDorm.get(d.id) || new Map();
          const occSize = occ.size;
          return (
            <div key={d.id} className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-5 py-4 bg-[#f9fbfa]">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint-soft text-forest shrink-0">
                    <BedDouble size={19} />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900">{d.room_name}</h2>
                      <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                        {d.gender_scope === "ALL" ? "All Genders" : `${d.gender_scope} Only`}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                        Order #{d.display_order}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Occupied: <strong className="text-forest">{occSize}</strong> / {d.max_seats} seats
                      {d.notes ? ` · ${d.notes}` : ""}
                    </p>
                  </div>
                </div>

                {canManage && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditDorm(d)}
                      className="btn-secondary py-1.5 px-3 text-xs"
                    >
                      <Pencil size={13} /> Edit / Seats
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => deleteDorm(d)}
                        className="rounded-xl p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title="Delete dormitory"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="p-4 sm:p-5">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                  {Array.from({ length: d.max_seats }, (_, idx0) => {
                    const seatIdx = idx0 + 1;
                    const label = getSeatLabel(d, seatIdx);
                    const occupant = occ.get(seatIdx);
                    return occupant ? (
                      <button
                        key={seatIdx}
                        type="button"
                        disabled={!canManage}
                        onClick={() => canManage && openTransferModal(occupant)}
                        className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-left hover:border-forest hover:bg-emerald-100/70 transition disabled:cursor-default"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[11px] font-extrabold text-forest">
                            {label}
                          </span>
                          <ArrowRightLeft size={11} className="text-forest/60 shrink-0" />
                        </div>
                        <div className="mt-1 text-xs font-semibold text-slate-900 truncate">
                          {occupant.full_name}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500 truncate">
                          {occupant.registration_no || "—"}
                        </div>
                      </button>
                    ) : (
                      <button
                        key={seatIdx}
                        type="button"
                        disabled={!canManage}
                        onClick={() => {
                          if (!canManage) return;
                          setSlotSearch("");
                          setEmptySeatSlot({ dorm: d, seatIdx, seatLabel: label });
                        }}
                        className="rounded-xl border border-dashed border-slate-200 bg-white p-2.5 text-left hover:border-forest hover:bg-mint-soft/40 transition disabled:cursor-default"
                      >
                        <div className="font-mono text-[11px] font-bold text-slate-500">
                          {label}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">Available</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
        {!dorms.length && (
          <div className="card p-10 text-center space-y-3">
            <BedDouble size={28} className="mx-auto text-slate-400" />
            <div className="text-sm font-semibold text-slate-700">
              No dormitories configured yet
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Add rooms, max capacities, and seat numbering so Counter check-ins automatically assign seats as students arrive.
            </p>
            {canManage && (
              <button type="button" onClick={openCreateDorm} className="btn text-xs">
                <Plus size={14} /> Add First Dormitory
              </button>
            )}
          </div>
        )}
      </div>

      {/* Student Seat Directory & Transfers */}
      <div className="card overflow-hidden">
        <div className="border-b border-[#e8eeea] bg-[#f9fbfa] px-5 py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Student Seat Assignments ({filteredStudents.length})
              </h2>
              <p className="text-xs text-slate-500">
                Inspect seat allocations and transfer or edit seats anytime
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12 items-center">
            <div className="flex items-center gap-2 rounded-full border border-[#d9e2dd] bg-white px-4 h-10 lg:col-span-4">
              <Search size={14} className="text-slate-400 shrink-0" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, reg ID, seat, room..."
                className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 outline-none"
              />
            </div>

            <div className="lg:col-span-3">
              <select
                value={dormFilter}
                onChange={(e) => setDormFilter(e.target.value)}
                className="input text-xs font-semibold"
              >
                <option value="all">All Dormitories</option>
                {dorms.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.room_name}
                  </option>
                ))}
                <option value="__missing__">Unassigned Seat</option>
              </select>
            </div>

            <div className="lg:col-span-3">
              <select
                value={seatStateFilter}
                onChange={(e) => setSeatStateFilter(e.target.value as any)}
                className="input text-xs font-semibold"
              >
                <option value="all">All Students</option>
                <option value="assigned">Seat Assigned</option>
                <option value="unassigned_arrived">Arrived Without Seat</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value)}
                className="input text-xs font-semibold"
              >
                <option value="all">All Genders</option>
                <option value="MALE">MALE</option>
                <option value="FEMALE">FEMALE</option>
              </select>
            </div>
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#eef2ef]">
          {filteredStudents.map((st) => {
            const dm = st.dormitory_id ? dormMap.get(st.dormitory_id) : null;
            return (
              <div key={st.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-slate-900">{st.full_name}</div>
                    <div className="text-xs font-mono text-slate-500">
                      {st.registration_no || "—"} {st.gender ? `· ${st.gender}` : ""}
                    </div>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openTransferModal(st)}
                      className="btn-secondary py-1.5 px-2.5 text-xs"
                    >
                      <ArrowRightLeft size={13} /> {dm ? "Transfer" : "Assign"}
                    </button>
                  )}
                </div>
                <div className="rounded-xl bg-[#f8faf9] p-2.5 text-xs flex items-center justify-between">
                  <span className="text-slate-600">{dm ? dm.room_name : "Unassigned"}</span>
                  <span className="font-mono font-bold text-forest">
                    {st.dorm_seat_no || "—"}
                  </span>
                </div>
              </div>
            );
          })}
          {!filteredStudents.length && (
            <div className="py-10 text-center text-sm text-slate-400">
              No students match your filter.
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>Reg ID</th>
                <th>Student Name</th>
                <th>Gender</th>
                <th>Arrival</th>
                <th>Dormitory / Room</th>
                <th>Seat No</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.map((st) => {
                const dm = st.dormitory_id ? dormMap.get(st.dormitory_id) : null;
                return (
                  <tr key={st.id}>
                    <td className="font-mono text-xs">{st.registration_no || "—"}</td>
                    <td className="font-semibold text-slate-900">{st.full_name}</td>
                    <td className="text-xs">{st.gender || "—"}</td>
                    <td>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          st.arrived
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {st.arrived ? "Arrived" : "Pending"}
                      </span>
                    </td>
                    <td className="text-sm font-medium text-slate-800">
                      {dm ? dm.room_name : <span className="text-slate-400">Unassigned</span>}
                    </td>
                    <td>
                      {st.dorm_seat_no ? (
                        <span className="rounded-md bg-mint-soft border border-emerald-200 px-2.5 py-0.5 font-mono text-xs font-bold text-forest">
                          {st.dorm_seat_no}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="text-right">
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => openTransferModal(st)}
                          className="btn-secondary py-1.5 px-3 text-xs"
                        >
                          <ArrowRightLeft size={13} />{" "}
                          {dm ? "Transfer / Edit Seat" : "Assign Seat"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!filteredStudents.length && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                    No students match your filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Dormitory Modal */}
      {dormModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveDorm}
            className="card w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingDormId ? "Edit Dormitory & Seat Numbers" : "Add Dormitory / Room"}
                </h2>
                <p className="text-xs text-slate-500">
                  Set room name, capacity, gender filter, and custom seat numbers
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDormModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Room / Dormitory Name <span className="text-red-500">*</span>
                  <input
                    required
                    className="input mt-1"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="e.g. Block A — Room 101"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Gender Allocation
                  <select
                    className="input mt-1"
                    value={genderScope}
                    onChange={(e) => setGenderScope(e.target.value as any)}
                  >
                    <option value="ALL">All Genders</option>
                    <option value="MALE">Male Only (Boys)</option>
                    <option value="FEMALE">Female Only (Girls)</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Max Seats <span className="text-red-500">*</span>
                  <input
                    type="number"
                    required
                    min={1}
                    max={500}
                    className="input mt-1 font-mono"
                    value={maxSeats}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMaxSeats(val);
                      const count = Math.max(1, Math.min(500, Number(val || 1)));
                      setSeatNumbers((prev) =>
                        Array.from(
                          { length: count },
                          (_, i) =>
                            prev[i] ||
                            `${seatPrefix}${String(Number(seatStart || 1) + i).padStart(2, "0")}`
                        )
                      );
                    }}
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Auto-Assign Priority Order
                  <input
                    type="number"
                    min={1}
                    className="input mt-1 font-mono"
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(e.target.value)}
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Seat Number Prefix
                  <input
                    className="input mt-1 font-mono"
                    value={seatPrefix}
                    onChange={(e) => setSeatPrefix(e.target.value)}
                    placeholder="e.g. A1-"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Starting Number
                  <input
                    type="number"
                    min={1}
                    className="input mt-1 font-mono"
                    value={seatStart}
                    onChange={(e) => setSeatStart(e.target.value)}
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Room Notes (optional)
                <input
                  className="input mt-1"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Ground floor near dining hall"
                />
              </label>

              <div className="rounded-xl border border-[#e3eae6] bg-[#f8faf9] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Seat Numbering ({seatNumbers.length} seats)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Preview: {seatNumbers.slice(0, 4).join(", ")}
                      {seatNumbers.length > 4 ? ` ... ${seatNumbers[seatNumbers.length - 1]}` : ""}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => regenerateSeatNumbers()}
                      className="btn-secondary py-1 px-2.5 text-[11px]"
                    >
                      Regenerate from Prefix
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSeatCustom((v) => !v)}
                      className="btn-secondary py-1 px-2.5 text-[11px]"
                    >
                      {showSeatCustom ? "Hide Individual Seats" : "Edit Individual Seats"}
                    </button>
                  </div>
                </div>

                {showSeatCustom && (
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 max-h-56 overflow-y-auto pt-2">
                    {seatNumbers.map((lbl, idx) => (
                      <div key={idx}>
                        <span className="text-[10px] text-slate-400">Seat #{idx + 1}</span>
                        <input
                          className="input py-1 px-2 text-xs font-mono"
                          value={lbl}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSeatNumbers((prev) =>
                              prev.map((item, i) => (i === idx ? val : item))
                            );
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDormModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingDorm} className="btn">
                {savingDorm ? "Saving..." : editingDormId ? "Save Dormitory" : "Add Dormitory"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Transfer / Edit Student Seat Modal */}
      {transferStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <div className="card my-auto flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  {transferStudent.registration_no || "Seat Allocation"}
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  Transfer / Edit Seat: {transferStudent.full_name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setTransferStudent(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <label className="block text-xs font-semibold text-slate-700">
                Target Dormitory / Room
                <select
                  className="input mt-1.5"
                  value={targetDormId}
                  onChange={(e) => {
                    setTargetDormId(e.target.value);
                    setTargetSeatIdx("auto");
                  }}
                >
                  <option value="">Select Dormitory…</option>
                  {dorms.map((d) => {
                    const count = (occupantsByDorm.get(d.id) || new Map()).size;
                    return (
                      <option key={d.id} value={d.id}>
                        {d.room_name} ({count}/{d.max_seats} occupied · {d.gender_scope})
                      </option>
                    );
                  })}
                </select>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Seat Number
                <select
                  className="input mt-1.5"
                  value={targetSeatIdx}
                  onChange={(e) => setTargetSeatIdx(e.target.value)}
                >
                  <option value="auto">Auto-pick Next Available Seat</option>
                  {availableSeatsInTarget.map((s) => (
                    <option key={s.idx} value={String(s.idx)} disabled={s.occupiedByOther}>
                      {s.label} {s.occupiedByOther ? "(Occupied)" : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              {transferStudent.dormitory_id ? (
                <button
                  type="button"
                  disabled={savingTransfer}
                  onClick={() => submitTransfer(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  Vacate Seat
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setTransferStudent(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingTransfer || !targetDormId}
                  onClick={() => submitTransfer(false)}
                  className="btn"
                >
                  <ArrowRightLeft size={14} />
                  {savingTransfer ? "Saving..." : "Save Seat"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Assign Student to Clicked Empty Seat Modal */}
      {emptySeatSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Assign Student to {emptySeatSlot.dorm.room_name} ({emptySeatSlot.seatLabel})
                </h2>
                <p className="text-xs text-slate-500">
                  Pick a student to place or transfer into this exact seat
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmptySeatSlot(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="border-b border-slate-100 bg-[#f9fbfa] px-6 py-3">
              <div className="flex items-center gap-2 rounded-full border border-[#d9e2dd] bg-white px-4 h-9">
                <Search size={14} className="text-slate-400" />
                <input
                  value={slotSearch}
                  onChange={(e) => setSlotSearch(e.target.value)}
                  placeholder="Search student name or ID..."
                  className="w-full bg-transparent text-xs outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#eef2ef] px-6">
              {students
                .filter((s) => {
                  const q = slotSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    s.full_name?.toLowerCase().includes(q) ||
                    s.registration_no?.toLowerCase().includes(q)
                  );
                })
                .slice(0, 50)
                .map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {s.full_name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {s.registration_no || "—"} · {s.gender || "—"}
                        {s.dorm_seat_no ? ` · Current: ${s.dorm_seat_no}` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => assignStudentToEmptySlot(s.id, s.full_name)}
                      className="btn-secondary py-1.5 px-3 text-xs shrink-0"
                    >
                      <Users size={12} /> {s.dormitory_id ? "Transfer Here" : "Assign"}
                    </button>
                  </div>
                ))}
            </div>

            <div className="flex justify-end border-t border-slate-100 bg-[#f9fbfa] px-6 py-3.5">
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => setEmptySeatSlot(null)}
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
