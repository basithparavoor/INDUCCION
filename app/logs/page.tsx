"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import { formatIstDateTime12h } from "@/lib/dateTime";
import { TablePagination, usePagination } from "@/components/TablePagination";
import {
  recordMatchesCamp,
  studentMatchesWing,
  userBelongsToWing,
} from "@/lib/campWing";
import {
  Activity,
  Users,
  History,
  FileClock,
  ClipboardCheck,
  RefreshCw,
  Download,
  FileText,
  Search,
  Shield,
  LogIn,
  LogOut,
  Wifi,
} from "lucide-react";

type ProfileActivity = {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
  active: boolean;
  last_login_at: string | null;
  last_logout_at: string | null;
  last_seen_at: string | null;
};

type SessionLogRow = {
  id: string;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  user_role: string | null;
  event_type: "login" | "logout";
  user_agent: string | null;
  created_at: string;
};

type AuditLogRow = {
  id: number;
  actor_id: string | null;
  action: string;
  table_name: string;
  record_id: string | null;
  details: any;
  created_at: string;
};

type AttendanceTimeRow = {
  id: string;
  status: string;
  session_label: string;
  attendance_date: string;
  created_at: string;
  updated_at: string | null;
  marked_by: string | null;
  students: {
    registration_no: string | null;
    full_name: string;
    arrived_at: string | null;
  } | null;
};

function fmtTs(iso: string | null | undefined): string {
  return formatIstDateTime12h(iso, true);
}

function isOnlineNow(lastSeen: string | null | undefined): boolean {
  if (!lastSeen) return false;
  const diff = Date.now() - new Date(lastSeen).getTime();
  return diff >= -30000 && diff <= 150000; // active within 2.5 minutes
}

function summarizeAuditDetails(row: AuditLogRow): string {
  const d = row.details || {};
  if (row.action === "UPDATE" && d.changes && typeof d.changes === "object") {
    const parts = Object.entries(d.changes).map(([k, v]: [string, any]) => {
      const oldV = v?.old === null || v?.old === undefined ? "—" : String(v.old);
      const newV = v?.new === null || v?.new === undefined ? "—" : String(v.new);
      return `${k}: "${oldV}" → "${newV}"`;
    });
    return parts.slice(0, 6).join(" | ") + (parts.length > 6 ? ` (+${parts.length - 6} more)` : "");
  }
  if (row.action === "INSERT" && d.new) {
    if (row.table_name === "students") {
      return `Registered ${d.new.full_name || ""} (${d.new.registration_no || ""}) · ${d.new.gender || ""} · ${d.new.division || "No Div"}`;
    }
    if (row.table_name === "attendance_records") {
      return `${d.new.session_label || ""} (${d.new.attendance_date || ""}) → ${d.new.status || ""}`;
    }
    return d.label ? `Created: ${d.label}` : "Record created";
  }
  if (row.action === "DELETE") {
    return d.label ? `Deleted: ${d.label}` : "Record deleted";
  }
  return "—";
}

export default function LogsPage() {
  const { can, activeWing, activeCampId, boysCampId, roleTemplates } = useAuth();
  const canViewLogs = can("logs", "view");
  const canExportLogs = can("logs", "export");

  const [tab, setTab] = useState<"online" | "logins" | "audit" | "timestamps">("online");
  const [users, setUsers] = useState<ProfileActivity[]>([]);
  const [loginLogs, setLoginLogs] = useState<SessionLogRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [attLogs, setAttLogs] = useState<AttendanceTimeRow[]>([]);
  const [checkins, setCheckins] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [onlineFilter, setOnlineFilter] = useState<"all" | "online" | "offline">("all");
  const [tableFilter, setTableFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");

  const loadAll = async () => {
    setLoading(true);
    const [
      { data: profs },
      { data: sLogs },
      { data: aLogs },
      { data: att },
      { data: arrStudents },
    ] = await Promise.all([
      supabase
        .from("profiles")
        .select("id,full_name,email,role,active,permissions,last_login_at,last_logout_at,last_seen_at")
        .order("last_seen_at", { ascending: false, nullsFirst: false }),
      supabase
        .from("user_session_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300),
      supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(400),
      supabase
        .from("attendance_records")
        .select("id,status,session_label,attendance_date,created_at,updated_at,marked_by,students(registration_no,full_name,arrived_at,gender,camp_id)")
        .order("created_at", { ascending: false })
        .limit(250),
      supabase
        .from("students")
        .select("id,registration_no,full_name,gender,camp_id,archived,division,arrived,arrived_at,created_at,updated_at,registered_by,updated_by,dorm_seat_no,fee_paid,fee_paid_at")
        .eq("archived", false)
        .order("updated_at", { ascending: false })
        .limit(250),
    ]);

    const scopedUsers = ((profs as any[]) || []).filter((u) =>
      userBelongsToWing(u, activeWing, roleTemplates)
    );
    const wingUserIds = new Set<string>(scopedUsers.map((u) => u.id));

    setUsers(scopedUsers as ProfileActivity[]);
    setLoginLogs(
      ((sLogs as SessionLogRow[]) || []).filter((r) =>
        r.user_id ? wingUserIds.has(r.user_id) : activeWing === "boys"
      )
    );
    setAuditLogs(
      ((aLogs as AuditLogRow[]) || []).filter((a) => {
        const rec = a.details?.new || a.details?.old;
        if (rec && (rec.gender || rec.camp_id)) {
          if (a.table_name === "students") {
            return studentMatchesWing(rec, activeWing, activeCampId);
          }
          return recordMatchesCamp(rec, activeCampId, boysCampId);
        }
        if (a.actor_id) return wingUserIds.has(a.actor_id);
        return activeWing === "boys";
      })
    );
    setAttLogs(
      ((att as any[]) || []).filter((a) =>
        a.students
          ? studentMatchesWing(a.students, activeWing, activeCampId)
          : a.marked_by
          ? wingUserIds.has(a.marked_by)
          : activeWing === "boys"
      )
    );
    setCheckins(
      ((arrStudents as any[]) || []).filter((s) =>
        studentMatchesWing(s, activeWing, activeCampId)
      )
    );
    setLoading(false);
  };

  useEffect(() => {
    if (!canViewLogs) return;
    loadAll();
    const timer = window.setInterval(() => {
      loadAll();
    }, 30000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canViewLogs, activeWing, activeCampId, boysCampId]);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const onlineUsersCount = useMemo(
    () => users.filter((u) => isOnlineNow(u.last_seen_at)).length,
    [users]
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const online = isOnlineNow(u.last_seen_at);
      if (onlineFilter === "online" && !online) return false;
      if (onlineFilter === "offline" && online) return false;
      if (!q) return true;
      return (
        u.full_name?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.role?.toLowerCase().includes(q)
      );
    });
  }, [users, search, onlineFilter]);

  const filteredLogins = useMemo(() => {
    const q = search.trim().toLowerCase();
    return loginLogs.filter((r) => {
      if (!q) return true;
      return (
        (r.user_name || "").toLowerCase().includes(q) ||
        (r.user_email || "").toLowerCase().includes(q) ||
        (r.user_role || "").toLowerCase().includes(q) ||
        r.event_type.toLowerCase().includes(q)
      );
    });
  }, [loginLogs, search]);

  const auditTables = useMemo(
    () => Array.from(new Set(auditLogs.map((a) => a.table_name))).sort(),
    [auditLogs]
  );

  const filteredAudit = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((a) => {
      if (tableFilter !== "all" && a.table_name !== tableFilter) return false;
      if (actionFilter !== "all" && a.action !== actionFilter) return false;
      if (!q) return true;
      const actor = a.details?.actor_name || userMap.get(a.actor_id || "")?.full_name || "";
      const label = a.details?.label || a.details?.registration_no || "";
      const summary = summarizeAuditDetails(a);
      return (
        actor.toLowerCase().includes(q) ||
        label.toLowerCase().includes(q) ||
        a.table_name.toLowerCase().includes(q) ||
        summary.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, tableFilter, actionFilter, search, userMap]);

  const filteredTimestamps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return checkins.filter((s) => {
      if (!q) return true;
      return (
        (s.full_name || "").toLowerCase().includes(q) ||
        (s.registration_no || "").toLowerCase().includes(q) ||
        (s.division || "").toLowerCase().includes(q)
      );
    });
  }, [checkins, search]);

  const filteredAttLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return attLogs.filter((a) => {
      if (!q) return true;
      const mName = a.marked_by ? userMap.get(a.marked_by)?.full_name || "" : "";
      return (
        (a.students?.full_name || "").toLowerCase().includes(q) ||
        (a.students?.registration_no || "").toLowerCase().includes(q) ||
        a.session_label.toLowerCase().includes(q) ||
        mName.toLowerCase().includes(q)
      );
    });
  }, [attLogs, search, userMap]);

  const {
    page: onlinePage,
    setPage: setOnlinePage,
    pageSize: onlinePageSize,
    setPageSize: setOnlinePageSize,
    pagedItems: pagedOnlineUsers,
  } = usePagination(filteredUsers, 10);

  const {
    page: loginsPage,
    setPage: setLoginsPage,
    pageSize: loginsPageSize,
    setPageSize: setLoginsPageSize,
    pagedItems: pagedLogins,
  } = usePagination(filteredLogins, 10);

  const {
    page: auditPage,
    setPage: setAuditPage,
    pageSize: auditPageSize,
    setPageSize: setAuditPageSize,
    pagedItems: pagedAudit,
  } = usePagination(filteredAudit, 10);

  const {
    page: tsPage,
    setPage: setTsPage,
    pageSize: tsPageSize,
    setPageSize: setTsPageSize,
    pagedItems: pagedTimestamps,
  } = usePagination(filteredTimestamps, 10);

  const {
    page: attLogPage,
    setPage: setAttLogPage,
    pageSize: attLogPageSize,
    setPageSize: setAttLogPageSize,
    pagedItems: pagedAttLogs,
  } = usePagination(filteredAttLogs, 10);

  const handleExport = (kind: "csv" | "pdf") => {
    if (tab === "online") {
      const cols: ExportColumn[] = [
        { key: "full_name", label: "User Name" },
        { key: "email", label: "Email" },
        { key: "role", label: "Role" },
        { key: "status_lbl", label: "Live Status" },
        { key: "last_login_fmt", label: "Last Login" },
        { key: "last_logout_fmt", label: "Last Logout" },
        { key: "last_seen_fmt", label: "Last Active" },
      ];
      const rows = filteredUsers.map((u) => ({
        ...u,
        status_lbl: isOnlineNow(u.last_seen_at) ? "Online Now" : "Offline",
        last_login_fmt: fmtTs(u.last_login_at),
        last_logout_fmt: fmtTs(u.last_logout_at),
        last_seen_fmt: fmtTs(u.last_seen_at),
      }));
      if (kind === "csv") exportRowsToCsv(rows, cols, "induccion-user-presence.csv");
      else exportRowsToPdf(rows, cols, { title: "User Presence & Online Status", filename: "induccion-user-presence.pdf" });
    } else if (tab === "logins") {
      const cols: ExportColumn[] = [
        { key: "ts_fmt", label: "Timestamp (IST)" },
        { key: "user_name", label: "User" },
        { key: "user_email", label: "Email" },
        { key: "user_role", label: "Role" },
        { key: "event_type", label: "Event" },
      ];
      const rows = filteredLogins.map((r) => ({ ...r, ts_fmt: fmtTs(r.created_at) }));
      if (kind === "csv") exportRowsToCsv(rows, cols, "induccion-login-history.csv");
      else exportRowsToPdf(rows, cols, { title: "Login & Logout History", filename: "induccion-login-history.pdf" });
    } else if (tab === "audit") {
      const cols: ExportColumn[] = [
        { key: "ts_fmt", label: "Timestamp (IST)" },
        { key: "actor_fmt", label: "User" },
        { key: "action", label: "Action" },
        { key: "table_name", label: "Module / Table" },
        { key: "label_fmt", label: "Record" },
        { key: "summary_fmt", label: "Changes / Details" },
      ];
      const rows = filteredAudit.map((a) => ({
        ts_fmt: fmtTs(a.created_at),
        actor_fmt: a.details?.actor_name || userMap.get(a.actor_id || "")?.full_name || "System",
        action: a.action,
        table_name: a.table_name,
        label_fmt: a.details?.label || a.details?.registration_no || a.record_id || "—",
        summary_fmt: summarizeAuditDetails(a),
      }));
      if (kind === "csv") exportRowsToCsv(rows, cols, "induccion-audit-logs.csv");
      else exportRowsToPdf(rows, cols, { title: "System Audit & Edit Logs", filename: "induccion-audit-logs.pdf" });
    } else {
      const cols: ExportColumn[] = [
        { key: "reg_no", label: "Registration ID" },
        { key: "student_name", label: "Student" },
        { key: "session_label", label: "Session / Period" },
        { key: "status", label: "Status" },
        { key: "marked_by_fmt", label: "Marked By" },
        { key: "marked_at_fmt", label: "Marked Time (IST)" },
      ];
      const rows = filteredAttLogs.map((a) => ({
        reg_no: a.students?.registration_no || "—",
        student_name: a.students?.full_name || "—",
        session_label: a.session_label,
        status: a.status,
        marked_by_fmt: a.marked_by ? userMap.get(a.marked_by)?.full_name || "Staff" : "—",
        marked_at_fmt: fmtTs(a.updated_at || a.created_at),
      }));
      if (kind === "csv") exportRowsToCsv(rows, cols, "induccion-attendance-timestamps.csv");
      else exportRowsToPdf(rows, cols, { title: "Attendance & Check-In Timestamps", filename: "induccion-attendance-timestamps.pdf" });
    }
  };

  if (!canViewLogs) {
    return (
      <div className="card p-10 text-center">
        <Shield size={28} className="mx-auto text-slate-400" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Restricted Access</h2>
        <p className="mt-1 text-sm text-slate-500">
          Only Camp Administrators and Executive Reviewers can view system audit and login logs.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Governance &amp; Real-Time Monitoring
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            Activity, Online Users &amp; Audit Logs
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            See who is online right now, login/logout history, every registration &amp; edit audit trail, and check-in/attendance timestamps.
          </p>
        </div>

        {canExportLogs && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleExport("csv")}
              className="btn-secondary"
            >
              <Download size={15} /> CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport("pdf")}
              className="btn-secondary"
            >
              <FileText size={15} /> PDF
            </button>
            <button type="button" onClick={loadAll} disabled={loading} className="btn">
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
          </div>
        )}
        {!canExportLogs && (
          <button type="button" onClick={loadAll} disabled={loading} className="btn">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Online Now
            </div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-700">
              {onlineUsersCount}
            </div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Wifi size={18} />
          </div>
        </div>
        <div className="card p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Login/Logout Events
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">
              {loginLogs.length}
            </div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
            <History size={18} />
          </div>
        </div>
        <div className="card p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Recorded Audit Events
            </div>
            <div className="mt-1 text-2xl font-extrabold text-forest">
              {auditLogs.length}
            </div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint-soft text-forest">
            <FileClock size={18} />
          </div>
        </div>
        <div className="card p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Attendance Marks
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">
              {attLogs.length}
            </div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <ClipboardCheck size={18} />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#e4ebe7] pb-3">
        {[
          { key: "online" as const, label: `Online Now & User Status (${onlineUsersCount}/${users.length})`, icon: Users },
          { key: "logins" as const, label: `Login / Logout History (${loginLogs.length})`, icon: History },
          { key: "audit" as const, label: `Registrations, Edits & Audit Logs (${auditLogs.length})`, icon: Activity },
          { key: "timestamps" as const, label: "Check-In & Attendance Times", icon: FileClock },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${
              tab === key
                ? "bg-forest text-white shadow-sm"
                : "bg-white text-slate-600 hover:bg-mint-soft"
            }`}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {/* Search & Filter Bar */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-2 min-w-[220px] rounded-xl border border-[#dce4df] bg-[#f8faf9] px-3 py-2">
          <Search size={15} className="text-slate-400 shrink-0" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user, student, Reg ID, changed field, session..."
            className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 outline-none"
          />
        </div>

        {tab === "online" && (
          <select
            value={onlineFilter}
            onChange={(e) => setOnlineFilter(e.target.value as any)}
            className="input w-auto text-xs font-semibold"
          >
            <option value="all">All Accounts ({users.length})</option>
            <option value="online">Online Now ({onlineUsersCount})</option>
            <option value="offline">Offline ({users.length - onlineUsersCount})</option>
          </select>
        )}

        {tab === "audit" && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value)}
              className="input w-auto text-xs font-semibold"
            >
              <option value="all">All Modules</option>
              {auditTables.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="input w-auto text-xs font-semibold"
            >
              <option value="all">All Actions</option>
              <option value="INSERT">INSERT (Created)</option>
              <option value="UPDATE">UPDATE (Edited)</option>
              <option value="DELETE">DELETE (Deleted)</option>
            </select>
          </div>
        )}
      </div>

      {/* Tab 1: Online Now & User Last Login/Logout */}
      {tab === "online" && (
        <div className="card overflow-hidden">
          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-[#eef2ef]">
            {pagedOnlineUsers.map((u) => {
              const online = isOnlineNow(u.last_seen_at);
              return (
                <div key={u.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 break-words">
                        {u.full_name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 break-all">
                        {u.email}
                      </div>
                      <div className="mt-0.5 text-[11px] font-semibold capitalize text-forest">
                        {u.role.replaceAll("_", " ")}
                      </div>
                    </div>
                    {online ? (
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                        Online
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-500">
                        <span className="h-2 w-2 rounded-full bg-slate-400" />
                        Offline
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f8faf9] p-2.5 text-[11px]">
                    <div>
                      <span className="block text-[10px] uppercase text-slate-400">Last Login</span>
                      <span className="font-mono text-slate-700">{fmtTs(u.last_login_at)}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-slate-400">Last Logout</span>
                      <span className="font-mono text-slate-600">{fmtTs(u.last_logout_at)}</span>
                    </div>
                    <div className="col-span-2">
                      <span className="block text-[10px] uppercase text-slate-400">Last Active Ping</span>
                      <span className="font-mono text-slate-600">{fmtTs(u.last_seen_at)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
            {!filteredUsers.length && (
              <div className="py-10 text-center text-sm text-slate-400">
                No matching accounts found.
              </div>
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>User Name</th>
                  <th>Role</th>
                  <th>Last Login (IST)</th>
                  <th>Last Logout (IST)</th>
                  <th>Last Active Ping</th>
                </tr>
              </thead>
              <tbody>
                {pagedOnlineUsers.map((u) => {
                  const online = isOnlineNow(u.last_seen_at);
                  return (
                    <tr key={u.id}>
                      <td>
                        {online ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                            Online Now
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-500">
                            <span className="h-2 w-2 rounded-full bg-slate-400" />
                            Offline
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">{u.full_name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{u.email}</div>
                      </td>
                      <td className="text-xs capitalize font-semibold text-forest">
                        {u.role.replaceAll("_", " ")}
                      </td>
                      <td className="font-mono text-xs text-slate-700">{fmtTs(u.last_login_at)}</td>
                      <td className="font-mono text-xs text-slate-600">{fmtTs(u.last_logout_at)}</td>
                      <td className="font-mono text-xs text-slate-500">{fmtTs(u.last_seen_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={onlinePage}
            pageSize={onlinePageSize}
            totalItems={filteredUsers.length}
            onPageChange={setOnlinePage}
            onPageSizeChange={setOnlinePageSize}
          />
        </div>
      )}

      {/* Tab 2: Login & Logout History */}
      {tab === "logins" && (
        <div className="card overflow-hidden">
          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-[#eef2ef]">
            {pagedLogins.map((r) => (
              <div key={r.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 break-words">
                      {r.user_name || "—"}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 break-all">
                      {r.user_email}
                    </div>
                  </div>
                  {r.event_type === "login" ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      <LogIn size={12} /> Login
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      <LogOut size={12} /> Logout
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="capitalize font-semibold text-forest">
                    {(r.user_role || "").replaceAll("_", " ")}
                  </span>
                  <span className="font-mono">{fmtTs(r.created_at)}</span>
                </div>
                {r.user_agent && (
                  <div className="rounded-lg bg-[#f8faf9] px-2.5 py-1.5 text-[10px] text-slate-500 break-all">
                    {r.user_agent}
                  </div>
                )}
              </div>
            ))}
            {!filteredLogins.length && (
              <div className="py-10 text-center text-sm text-slate-400">
                No login or logout events recorded yet.
              </div>
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>Time (IST)</th>
                  <th>User</th>
                  <th>Role</th>
                  <th>Event</th>
                  <th>Device / Browser</th>
                </tr>
              </thead>
              <tbody>
                {pagedLogins.map((r) => (
                  <tr key={r.id}>
                    <td className="font-mono text-xs text-slate-700 whitespace-nowrap">
                      {fmtTs(r.created_at)}
                    </td>
                    <td>
                      <div className="font-semibold text-slate-900">{r.user_name || "—"}</div>
                      <div className="text-[11px] font-mono text-slate-400">{r.user_email}</div>
                    </td>
                    <td className="text-xs capitalize font-semibold text-slate-600">
                      {(r.user_role || "").replaceAll("_", " ")}
                    </td>
                    <td>
                      {r.event_type === "login" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          <LogIn size={12} /> Login
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                          <LogOut size={12} /> Logout
                        </span>
                      )}
                    </td>
                    <td className="text-[11px] text-slate-500 max-w-xs truncate">
                      {r.user_agent || "—"}
                    </td>
                  </tr>
                ))}
                {!filteredLogins.length && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-400">
                      No login or logout events recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={loginsPage}
            pageSize={loginsPageSize}
            totalItems={filteredLogins.length}
            onPageChange={setLoginsPage}
            onPageSizeChange={setLoginsPageSize}
          />
        </div>
      )}

      {/* Tab 3: Full Audit & Edit Logs */}
      {tab === "audit" && (
        <div className="card overflow-hidden">
          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-[#eef2ef]">
            {pagedAudit.map((a) => {
              const actor =
                a.details?.actor_name ||
                userMap.get(a.actor_id || "")?.full_name ||
                "System";
              const actorRole = a.details?.actor_role || "";
              return (
                <div key={a.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          a.action === "INSERT"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : a.action === "UPDATE"
                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                            : "bg-red-50 text-red-700 border border-red-200"
                        }`}
                      >
                        {a.action}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                        {a.table_name}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400">
                      {fmtTs(a.created_at)}
                    </span>
                  </div>

                  <div>
                    <div className="font-bold text-sm text-slate-900 break-words">
                      {a.details?.label || "Record"}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      {a.details?.registration_no && (
                        <span className="font-mono font-semibold text-forest">
                          {a.details.registration_no}
                        </span>
                      )}
                      <span>
                        By <strong className="text-slate-700">{actor}</strong>
                        {actorRole ? ` (${actorRole.replaceAll("_", " ")})` : ""}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#f8faf9] p-2.5 text-xs text-slate-600 break-words">
                    {summarizeAuditDetails(a)}
                  </div>
                </div>
              );
            })}
            {!filteredAudit.length && (
              <div className="py-10 text-center text-sm text-slate-400">
                No audit events recorded yet. Every registration, edit, delete, and attendance change from now on is logged automatically.
              </div>
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>Time (IST)</th>
                  <th>User (Actor)</th>
                  <th>Action</th>
                  <th>Module</th>
                  <th>Record / Reg ID</th>
                  <th>Changes &amp; Details</th>
                </tr>
              </thead>
              <tbody>
                {pagedAudit.map((a) => {
                  const actor =
                    a.details?.actor_name ||
                    userMap.get(a.actor_id || "")?.full_name ||
                    "System";
                  const actorRole = a.details?.actor_role || "";
                  return (
                    <tr key={a.id}>
                      <td className="font-mono text-xs text-slate-700 whitespace-nowrap">
                        {fmtTs(a.created_at)}
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">{actor}</div>
                        {actorRole && (
                          <div className="text-[10px] capitalize text-slate-400">
                            {actorRole.replaceAll("_", " ")}
                          </div>
                        )}
                      </td>
                      <td>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            a.action === "INSERT"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : a.action === "UPDATE"
                              ? "bg-amber-50 text-amber-800 border border-amber-200"
                              : "bg-red-50 text-red-700 border border-red-200"
                          }`}
                        >
                          {a.action}
                        </span>
                      </td>
                      <td className="font-mono text-xs font-semibold text-slate-700">
                        {a.table_name}
                      </td>
                      <td>
                        <div className="font-semibold text-xs text-slate-900">
                          {a.details?.label || "—"}
                        </div>
                        {a.details?.registration_no && (
                          <div className="font-mono text-[10px] text-forest">
                            {a.details.registration_no}
                          </div>
                        )}
                      </td>
                      <td className="text-xs text-slate-600 max-w-md break-words">
                        {summarizeAuditDetails(a)}
                      </td>
                    </tr>
                  );
                })}
                {!filteredAudit.length && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-400">
                      No audit events recorded yet. Every registration, edit, delete, and attendance change from now on is logged automatically.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={auditPage}
            pageSize={auditPageSize}
            totalItems={filteredAudit.length}
            onPageChange={setAuditPage}
            onPageSizeChange={setAuditPageSize}
          />
        </div>
      )}

      {/* Tab 4: Student Check-In, Registration, Edit & Attendance Timestamps */}
      {tab === "timestamps" && (
        <div className="space-y-6">
          <div className="card overflow-hidden">
            <div className="border-b border-[#e8eeea] px-6 py-4">
              <h2 className="text-base font-bold text-slate-900">
                Student Registration, Last Edit &amp; Camp Check-In Times
              </h2>
              <p className="text-xs text-slate-500">
                Exact timestamps for registration, edits, fee check-in, and camp arrival
              </p>
            </div>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {pagedTimestamps.map((s) => (
                <div key={s.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-sm text-slate-900">{s.full_name}</div>
                    <span className="rounded bg-mint-soft px-2 py-0.5 font-mono text-xs font-bold text-forest">
                      {s.registration_no || "—"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f8faf9] p-2.5 text-[11px]">
                    <div>
                      <span className="block text-[10px] uppercase text-slate-400">Registered At</span>
                      <span className="font-mono text-slate-700">{fmtTs(s.created_at)}</span>
                      <span className="block text-[10px] text-slate-400">
                        {s.registered_by ? userMap.get(s.registered_by)?.full_name || "Staff" : "—"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-slate-400">Last Edited</span>
                      <span className="font-mono text-slate-700">{fmtTs(s.updated_at)}</span>
                      <span className="block text-[10px] text-slate-400">
                        {s.updated_by ? userMap.get(s.updated_by)?.full_name || "Staff" : "—"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-slate-400">Camp Check-In</span>
                      <span className="font-mono text-slate-700">
                        {s.arrived ? fmtTs(s.arrived_at) : "Not Arrived"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-slate-400">Fee Check-In</span>
                      <span className="font-mono text-slate-700">
                        {s.fee_paid ? fmtTs(s.fee_paid_at) : "Pending"}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
              {!filteredTimestamps.length && (
                <div className="py-8 text-center text-sm text-slate-400">
                  No student records found.
                </div>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Reg ID</th>
                    <th>Student</th>
                    <th>Registered At (By)</th>
                    <th>Last Edited (By)</th>
                    <th>Camp Check-In / Arrival Time</th>
                    <th>Fee Check-In Time</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedTimestamps.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <span className="rounded bg-mint-soft px-2 py-0.5 font-mono text-xs font-bold text-forest">
                          {s.registration_no || "—"}
                        </span>
                      </td>
                      <td className="font-semibold text-slate-900">{s.full_name}</td>
                      <td className="text-xs">
                        <div className="font-mono text-slate-700">{fmtTs(s.created_at)}</div>
                        <div className="text-[11px] text-slate-400">
                          {s.registered_by ? userMap.get(s.registered_by)?.full_name || "Staff" : "—"}
                        </div>
                      </td>
                      <td className="text-xs">
                        <div className="font-mono text-slate-700">{fmtTs(s.updated_at)}</div>
                        <div className="text-[11px] text-slate-400">
                          {s.updated_by ? userMap.get(s.updated_by)?.full_name || "Staff" : "—"}
                        </div>
                      </td>
                      <td className="font-mono text-xs">
                        {s.arrived ? (
                          <span className="text-emerald-700 font-semibold">
                            {fmtTs(s.arrived_at)}
                          </span>
                        ) : (
                          <span className="text-slate-400">Not Arrived</span>
                        )}
                      </td>
                      <td className="font-mono text-xs text-slate-600">
                        {s.fee_paid ? fmtTs(s.fee_paid_at) : "Pending"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePagination
              page={tsPage}
              pageSize={tsPageSize}
              totalItems={filteredTimestamps.length}
              onPageChange={setTsPage}
              onPageSizeChange={setTsPageSize}
            />
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-[#e8eeea] px-6 py-4">
              <h2 className="text-base font-bold text-slate-900">
                Attendance Marking Timestamps ({filteredAttLogs.length})
              </h2>
              <p className="text-xs text-slate-500">
                Exact time each student&apos;s period/session attendance was marked or updated
              </p>
            </div>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {pagedAttLogs.map((a) => (
                <div key={a.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900">
                        {a.students?.full_name || "—"}
                      </div>
                      <div className="font-mono text-[11px] text-forest">
                        {a.students?.registration_no || "—"}
                      </div>
                    </div>
                    <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold capitalize text-forest shrink-0">
                      {a.status}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#f8faf9] p-2.5 text-xs space-y-1">
                    <div className="font-medium text-slate-700">
                      {a.session_label}{" "}
                      <span className="font-mono text-slate-400">({a.attendance_date})</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>
                        By {a.marked_by ? userMap.get(a.marked_by)?.full_name || "Staff" : "—"}
                      </span>
                      <span className="font-mono">{fmtTs(a.updated_at || a.created_at)}</span>
                    </div>
                  </div>
                </div>
              ))}
              {!filteredAttLogs.length && (
                <div className="py-8 text-center text-sm text-slate-400">
                  No attendance marks recorded yet.
                </div>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Marked Time (IST)</th>
                    <th>Student</th>
                    <th>Session / Period</th>
                    <th>Status</th>
                    <th>Marked By</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedAttLogs.map((a) => (
                    <tr key={a.id}>
                      <td className="font-mono text-xs text-slate-700 whitespace-nowrap">
                        {fmtTs(a.updated_at || a.created_at)}
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">
                          {a.students?.full_name || "—"}
                        </div>
                        <div className="font-mono text-[10px] text-forest">
                          {a.students?.registration_no || "—"}
                        </div>
                      </td>
                      <td className="text-xs text-slate-700">
                        {a.session_label}{" "}
                        <span className="text-slate-400 font-mono">({a.attendance_date})</span>
                      </td>
                      <td>
                        <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold capitalize text-forest">
                          {a.status}
                        </span>
                      </td>
                      <td className="text-xs font-medium text-slate-700">
                        {a.marked_by ? userMap.get(a.marked_by)?.full_name || "Staff" : "—"}
                      </td>
                    </tr>
                  ))}
                  {!filteredAttLogs.length && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-sm text-slate-400">
                        No attendance marks recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination
              page={attLogPage}
              pageSize={attLogPageSize}
              totalItems={filteredAttLogs.length}
              onPageChange={setAttLogPage}
              onPageSizeChange={setAttLogPageSize}
            />
          </div>
        </div>
      )}
    </div>
  );
}
