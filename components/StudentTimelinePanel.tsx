"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Clock, ClipboardCheck, History, UserCheck } from "lucide-react";

function fmtIst(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function StudentTimelinePanel({
  student,
  userNames,
}: {
  student: any;
  userNames?: Map<string, string>;
}) {
  const [attRows, setAttRows] = useState<any[]>([]);
  const [auditRows, setAuditRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!student?.id) return;
    let alive = true;
    setLoading(true);

    Promise.all([
      supabase
        .from("attendance_records")
        .select("id,session_label,attendance_date,status,created_at,updated_at,marked_by")
        .eq("student_id", student.id)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("audit_logs")
        .select("id,action,details,created_at,actor_id")
        .eq("table_name", "students")
        .eq("record_id", String(student.id))
        .order("created_at", { ascending: false })
        .limit(25),
    ]).then(([{ data: att }, { data: aud }]) => {
      if (!alive) return;
      setAttRows(att || []);
      setAuditRows(aud || []);
      setLoading(false);
    });

    return () => {
      alive = false;
    };
  }, [student?.id]);

  if (!student?.id) return null;

  const regBy =
    student.registered_by && userNames?.get(student.registered_by)
      ? ` · ${userNames.get(student.registered_by)}`
      : "";
  const updBy =
    student.updated_by && userNames?.get(student.updated_by)
      ? ` · ${userNames.get(student.updated_by)}`
      : "";

  return (
    <div className="space-y-4 pt-2 border-t border-[#e8eeea]">
      <div>
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-forest mb-2">
          <Clock size={13} /> Lifecycle Timestamps (IST)
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl border border-[#edf2ef] bg-[#f9fbfa] p-3">
            <div className="text-[10px] uppercase text-slate-400 font-bold">
              Registered At
            </div>
            <div className="mt-0.5 font-mono font-semibold text-slate-800">
              {fmtIst(student.created_at)}
            </div>
            {regBy && <div className="text-[10px] text-slate-500">{regBy}</div>}
          </div>

          <div className="rounded-xl border border-[#edf2ef] bg-[#f9fbfa] p-3">
            <div className="text-[10px] uppercase text-slate-400 font-bold">
              Last Edited At
            </div>
            <div className="mt-0.5 font-mono font-semibold text-slate-800">
              {fmtIst(student.updated_at)}
            </div>
            {updBy && <div className="text-[10px] text-slate-500">{updBy}</div>}
          </div>

          <div className="rounded-xl border border-[#edf2ef] bg-[#f9fbfa] p-3">
            <div className="text-[10px] uppercase text-slate-400 font-bold inline-flex items-center gap-1">
              <UserCheck size={10} /> Camp Check-In
            </div>
            <div className="mt-0.5 font-mono font-semibold text-emerald-700">
              {student.arrived ? fmtIst(student.arrived_at) : "Not Arrived"}
            </div>
          </div>

          <div className="rounded-xl border border-[#edf2ef] bg-[#f9fbfa] p-3">
            <div className="text-[10px] uppercase text-slate-400 font-bold">
              Fee Check-In
            </div>
            <div className="mt-0.5 font-mono font-semibold text-slate-800">
              {student.fee_paid ? fmtIst(student.fee_paid_at) : "Pending"}
            </div>
          </div>
        </div>
      </div>

      {/* Attendance History */}
      <div>
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-forest mb-2">
          <ClipboardCheck size={13} /> Attendance Marks ({attRows.length})
        </div>
        {loading ? (
          <div className="text-xs text-slate-400">Loading attendance times...</div>
        ) : attRows.length ? (
          <div className="space-y-1.5">
            {attRows.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded-xl border border-[#edf2ef] bg-white px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-800">{a.session_label}</div>
                  <div className="font-mono text-[10px] text-slate-400">
                    {fmtIst(a.updated_at || a.created_at)}
                    {a.marked_by && userNames?.get(a.marked_by)
                      ? ` · by ${userNames.get(a.marked_by)}`
                      : ""}
                  </div>
                </div>
                <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-[11px] font-bold capitalize text-forest">
                  {a.status}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-slate-400">No session attendance recorded yet.</div>
        )}
      </div>

      {/* Audit History */}
      <div>
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-forest mb-2">
          <History size={13} /> Edit &amp; Activity Logs ({auditRows.length})
        </div>
        {loading ? (
          <div className="text-xs text-slate-400">Loading audit logs...</div>
        ) : auditRows.length ? (
          <div className="space-y-1.5">
            {auditRows.map((log) => {
              const actor = log.details?.actor_name || "System";
              const changes = log.details?.changes
                ? Object.entries(log.details.changes)
                    .map(([k, v]: [string, any]) => `${k}: ${v?.old ?? "—"} → ${v?.new ?? "—"}`)
                    .slice(0, 4)
                    .join(" · ")
                : log.action === "INSERT"
                ? "Student registered"
                : log.action;
              return (
                <div
                  key={log.id}
                  className="rounded-xl border border-[#edf2ef] bg-white px-3 py-2 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">
                      {log.action} · {actor}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {fmtIst(log.created_at)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 break-words">{changes}</div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-xs text-slate-400">No edit history recorded yet.</div>
        )}
      </div>
    </div>
  );
}
