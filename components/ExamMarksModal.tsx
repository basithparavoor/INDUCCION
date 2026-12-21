"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "./Providers";
import { studentMatchesWing } from "@/lib/campWing";
import {
  CheckCircle2,
  GraduationCap,
  Search,
  X,
  Save,
  AlertCircle,
} from "lucide-react";

type ExamStudent = {
  id: string;
  registration_no: string | null;
  full_name: string;
  division: string | null;
  zone: string | null;
  class_grade: string | null;
  registered_on_spot: boolean;
  exam_required: boolean;
  exam_marks: number | null;
  exam_max_marks: number | null;
  exam_status: string | null;
  exam_remarks: string | null;
};

type DraftMark = {
  marks: string;
  maxMarks: string;
  status: string;
  remarks: string;
};

export function ExamMarksModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { activeWing, activeCampId } = useAuth();
  const [students, setStudents] = useState<ExamStudent[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftMark>>({});
  const [filter, setFilter] = useState<"pending" | "passed" | "failed" | "all">("pending");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("students")
      .select(
        "id,registration_no,full_name,gender,camp_id,division,zone,class_grade,registered_on_spot,exam_required,exam_marks,exam_max_marks,exam_status,exam_remarks"
      )
      .eq("archived", false)
      .order("created_at", { ascending: false });

    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      const list = ((data as any[]) || []).filter((s) =>
        studentMatchesWing(s, activeWing, activeCampId)
      ) as ExamStudent[];
      setStudents(list);
      const nextDrafts: Record<string, DraftMark> = {};
      list.forEach((s) => {
        nextDrafts[s.id] = {
          marks: s.exam_marks !== null && s.exam_marks !== undefined ? String(s.exam_marks) : "",
          maxMarks:
            s.exam_max_marks !== null && s.exam_max_marks !== undefined
              ? String(s.exam_max_marks)
              : "50",
          status:
            s.exam_status && s.exam_status !== "not_required" ? s.exam_status : "pending",
          remarks: s.exam_remarks || "",
        };
      });
      setDrafts(nextDrafts);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWing, activeCampId]);

  const examStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      // When searching explicitly, allow grading any active student; otherwise focus on exam_required/on-spot students
      if (!q && !s.exam_required && !s.registered_on_spot) return false;
      if (filter !== "all" && !q) {
        if ((s.exam_status || "pending") !== filter) return false;
      } else if (filter !== "all" && q && (s.exam_required || s.registered_on_spot)) {
        if ((s.exam_status || "pending") !== filter) return false;
      }
      if (!q) return true;
      return (
        s.full_name.toLowerCase().includes(q) ||
        (s.registration_no || "").toLowerCase().includes(q) ||
        (s.division || "").toLowerCase().includes(q)
      );
    });
  }, [students, filter, search]);

  const pendingCount = students.filter(
    (s) => (s.exam_required || s.registered_on_spot) && (s.exam_status || "pending") === "pending"
  ).length;

  const updateDraft = (id: string, patch: Partial<DraftMark>) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || { marks: "", maxMarks: "50", status: "pending", remarks: "" }),
        ...patch,
      },
    }));
  };

  const saveMark = async (st: ExamStudent) => {
    const d = drafts[st.id];
    if (!d) return;
    const marksNum = d.marks.trim() === "" ? 0 : Number(d.marks);
    const maxNum = d.maxMarks.trim() === "" ? 50 : Number(d.maxMarks);
    if (Number.isNaN(marksNum) || Number.isNaN(maxNum) || maxNum <= 0) {
      setFeedback({ type: "err", text: "Enter valid numeric marks and max marks." });
      return;
    }

    setSavingId(st.id);
    setFeedback(null);
    const { error } = await supabase.rpc("save_student_exam_marks", {
      p_student_id: st.id,
      p_marks: marksNum,
      p_max_marks: maxNum,
      p_status: d.status === "pending" && d.marks.trim() !== "" ? "passed" : d.status,
      p_remarks: d.remarks.trim() || null,
    });
    setSavingId(null);

    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Saved entrance exam mark (${marksNum}/${maxNum}) for ${st.full_name}.`,
      });
      await load();
      onSaved?.();
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="card w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
              <GraduationCap size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Pre-Camp Entrance Exam Marks ({pendingCount} Pending)
              </h2>
              <p className="text-xs text-slate-500">
                Enter exam scores &amp; pass/fail status for spot-registered students (or search any student)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-[#f9fbfa] px-6 py-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "pending", label: "Pending" },
                { key: "passed", label: "Passed" },
                { key: "failed", label: "Failed" },
                { key: "all", label: "All Exam Students" },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setFilter(t.key)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  filter === t.key
                    ? "bg-forest text-white"
                    : "bg-white text-slate-600 border border-[#dce4df] hover:bg-mint-soft"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5">
            <Search size={14} className="text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student or ID..."
              className="w-44 bg-transparent text-xs text-slate-800 placeholder:text-slate-400 outline-none"
            />
          </div>
        </div>

        {feedback && (
          <div
            className={`mx-6 mt-4 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
              feedback.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            {feedback.type === "ok" ? (
              <CheckCircle2 size={15} className="text-emerald-600" />
            ) : (
              <AlertCircle size={15} className="text-red-600" />
            )}
            {feedback.text}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {loading ? (
            <div className="py-10 text-center text-sm text-slate-400">
              Loading entrance exam roster...
            </div>
          ) : examStudents.length ? (
            examStudents.map((st) => {
              const d = drafts[st.id] || {
                marks: "",
                maxMarks: "50",
                status: "pending",
                remarks: "",
              };
              return (
                <div
                  key={st.id}
                  className="rounded-2xl border border-[#e3eae6] bg-white p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900">
                        {st.full_name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          {st.registration_no || "—"}
                        </span>
                        {st.division && <span>{st.division}</span>}
                        {st.class_grade && <span>· {st.class_grade}</span>}
                      </div>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                        st.exam_status === "passed"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : st.exam_status === "failed"
                          ? "border-red-200 bg-red-50 text-red-700"
                          : "border-amber-200 bg-amber-50 text-amber-800"
                      }`}
                    >
                      {st.exam_status === "not_required"
                        ? "Add Exam"
                        : st.exam_status || "Pending"}
                    </span>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-5 items-end">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Marks Obtained
                      <input
                        type="number"
                        step="0.5"
                        className="input mt-1 py-1.5 text-xs font-mono"
                        placeholder="e.g. 42"
                        value={d.marks}
                        onChange={(e) => updateDraft(st.id, { marks: e.target.value })}
                      />
                    </label>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Max Marks
                      <input
                        type="number"
                        className="input mt-1 py-1.5 text-xs font-mono"
                        value={d.maxMarks}
                        onChange={(e) => updateDraft(st.id, { maxMarks: e.target.value })}
                      />
                    </label>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Exam Result
                      <select
                        className="input mt-1 py-1.5 text-xs"
                        value={d.status}
                        onChange={(e) => updateDraft(st.id, { status: e.target.value })}
                      >
                        <option value="pending">Pending</option>
                        <option value="passed">Passed</option>
                        <option value="failed">Failed</option>
                      </select>
                    </label>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Remarks
                      <input
                        className="input mt-1 py-1.5 text-xs"
                        placeholder="Optional note"
                        value={d.remarks}
                        onChange={(e) => updateDraft(st.id, { remarks: e.target.value })}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={savingId === st.id}
                      onClick={() => saveMark(st)}
                      className="btn py-2 text-xs"
                    >
                      <Save size={13} />
                      {savingId === st.id ? "Saving..." : "Save Mark"}
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="py-10 text-center text-sm text-slate-400">
              No entrance exam students match this filter. Search by name or ID to grade any student.
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-100 bg-[#f9fbfa] px-6 py-3.5">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
