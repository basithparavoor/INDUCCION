"use client";

import { useEffect, useState } from "react";
import ModulePage from "@/components/ModulePage";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { resolvePermissions } from "@/lib/permissions";
import { Eye, Search, ShieldCheck, X } from "lucide-react";

type StaffUser = {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
  permissions: Record<string, any> | null;
};

export default function Schedule() {
  const { profile, roleTemplates } = useAuth();
  const isAdmin =
    profile?.role === "super_admin" ||
    profile?.role === "camp_director" ||
    profile?.role === "camp_coordinator";

  const [accessOpen, setAccessOpen] = useState(false);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [search, setSearch] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadStaffAccess = async () => {
    const { data } = await supabase
      .from("profiles")
      .select("id,full_name,email,role,permissions")
      .eq("active", true)
      .not("role", "in", "(divisional_head,sub_user,super_admin)")
      .order("full_name");
    setUsers((data as StaffUser[]) || []);
  };

  useEffect(() => {
    if (accessOpen && isAdmin) loadStaffAccess();
  }, [accessOpen, isAdmin]);

  const toggleUserScheduleAccess = async (u: StaffUser, currentAllowed: boolean) => {
    setSavingId(u.id);
    const nextPerms = {
      ...(u.permissions || {}),
      schedule: {
        ...((u.permissions || {}).schedule || {}),
        view: !currentAllowed,
      },
    };
    const { error } = await supabase
      .from("profiles")
      .update({ permissions: nextPerms })
      .eq("id", u.id);
    setSavingId(null);
    if (!error) {
      setUsers((prev) =>
        prev.map((row) => (row.id === u.id ? { ...row, permissions: nextPerms } : row))
      );
    }
  };

  const hasScheduleOverrideOrDefault = (u: StaffUser): boolean => {
    return Boolean(resolvePermissions(u.role, roleTemplates, u.permissions).schedule?.view);
  };

  const filteredUsers = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.full_name?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.role?.toLowerCase().includes(q)
    );
  });

  return (
    <>
      <ModulePage
        title="Programme Schedule"
        description="Manage sessions, venues, facilitators, notes, and exports."
        table="sessions"
        moduleKey="schedule"
        headerExtras={
          isAdmin ? (
            <button
              type="button"
              onClick={() => setAccessOpen(true)}
              className="btn-secondary"
            >
              <ShieldCheck size={15} /> Schedule Access
            </button>
          ) : undefined
        }
        filters={[
          { key: "session_date", label: "Dates", autoFromRows: true },
          {
            key: "venue",
            label: "Venues",
            autoFromRows: true,
            includeMissingOption: true,
            missingLabel: "No Venue",
          },
          {
            key: "lead_name",
            label: "Session Leads",
            autoFromRows: true,
            includeMissingOption: true,
            missingLabel: "Unassigned",
          },
        ]}
        columns={[
          { key: "session_date", label: "Date" },
          { key: "start_time", label: "Start" },
          { key: "end_time", label: "End" },
          { key: "title", label: "Session" },
          { key: "venue", label: "Venue" },
          { key: "lead_name", label: "Session Lead" },
          { key: "notes", label: "Notes", defaultVisible: false },
        ]}
        fields={[
          { key: "title", label: "Session title", required: true },
          { key: "session_date", label: "Date", type: "date", required: true },
          { key: "start_time", label: "Start time", type: "time" },
          { key: "end_time", label: "End time", type: "time" },
          { key: "venue", label: "Venue" },
          { key: "lead_name", label: "Responsible person" },
          { key: "notes", label: "Session notes", type: "textarea" },
        ]}
      />

      {accessOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Who Can See All Programme Schedules
                </h2>
                <p className="text-xs text-slate-500">
                  Toggle ON or OFF for any staff, mentor, teacher, or user to access the full camp schedule
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAccessOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="border-b border-slate-100 bg-[#f9fbfa] px-6 py-3">
              <div className="flex items-center gap-2 rounded-full border border-[#d9e2dd] bg-white px-4 h-9">
                <Search size={14} className="text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search staff, teacher, mentor, email..."
                  className="w-full bg-transparent text-xs outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#eef2ef] px-6">
              {filteredUsers.map((u) => {
                const allowed = hasScheduleOverrideOrDefault(u);
                return (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900">
                        {u.full_name}
                      </div>
                      <div className="text-xs text-slate-500">
                        <span className="font-mono">{u.email}</span> ·{" "}
                        <span className="capitalize">
                          {u.role.replaceAll("_", " ")}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingId === u.id}
                      onClick={() => toggleUserScheduleAccess(u, allowed)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        allowed
                          ? "bg-forest text-white shadow-sm"
                          : "border border-slate-200 bg-slate-100 text-slate-600 hover:bg-mint-soft hover:text-forest"
                      }`}
                    >
                      <Eye size={13} />
                      {allowed ? "All Schedule: ON" : "All Schedule: OFF"}
                    </button>
                  </div>
                );
              })}
              {!filteredUsers.length && (
                <div className="py-10 text-center text-sm text-slate-400">
                  No staff or teacher accounts found.
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-slate-100 bg-[#f9fbfa] px-6 py-3.5">
              <button
                type="button"
                onClick={() => setAccessOpen(false)}
                className="btn-secondary text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
