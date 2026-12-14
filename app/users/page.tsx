"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import {
  ALL_ROLES,
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  getDefaultRolePermissions,
  resolvePermissions,
  type ActionKey,
  type ModuleKey,
  type PartialPermissionMatrix,
  type PermissionMatrix,
} from "@/lib/permissions";
import { exportRowsToCsv, exportRowsToPdf } from "@/lib/export";
import type { Role } from "@/lib/types";
import {
  UserPlus,
  Shield,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertCircle,
  X,
  Download,
  FileText,
  RefreshCw,
  KeyRound,
  RotateCcw,
  BriefcaseBusiness,
  Plus,
} from "lucide-react";

type UserRow = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  active: boolean;
  permissions: PartialPermissionMatrix;
  last_sign_in_at?: string | null;
  created_at?: string;
};

type StaffAssignment = {
  id: string;
  profile_id: string | null;
  staff_name: string;
  department: string;
  duty: string;
  venue: string | null;
  shift: string | null;
};

export default function UsersPage() {
  const { session, profile, roleTemplates, can, refresh } = useAuth();
  const isSuperAdmin = profile?.role === "super_admin";
  const canView = can("users", "view");

  const [tab, setTab] = useState<"users" | "roles">("users");
  const [users, setUsers] = useState<UserRow[]>([]);
  const [duties, setDuties] = useState<StaffAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [serverApiReady, setServerApiReady] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // User Modal State
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formRole, setFormRole] = useState<Role>("registration");
  const [formActive, setFormActive] = useState(true);
  const [formPerms, setFormPerms] = useState<PermissionMatrix>(() =>
    getDefaultRolePermissions("registration")
  );

  // Linked Staff Duty form inside User Modal
  const [dutyDept, setDutyDept] = useState("");
  const [dutyTitle, setDutyTitle] = useState("");
  const [dutyVenue, setDutyVenue] = useState("");
  const [dutyShift, setDutyShift] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);

  // Role Template Editor State
  const [selectedRole, setSelectedRole] = useState<Role>("camp_coordinator");
  const [roleMatrix, setRoleMatrix] = useState<PermissionMatrix>(() =>
    resolvePermissions("camp_coordinator", roleTemplates)
  );

  useEffect(() => {
    setRoleMatrix(resolvePermissions(selectedRole, roleTemplates));
  }, [selectedRole, roleTemplates]);

  const loadDuties = async () => {
    const { data } = await supabase
      .from("staff_assignments")
      .select("id,profile_id,staff_name,department,duty,venue,shift")
      .order("created_at", { ascending: false });
    setDuties(data || []);
  };

  const loadUsers = async () => {
    setLoading(true);
    await loadDuties();
    const token = session?.access_token;
    if (token && isSuperAdmin) {
      const res = await fetch("/api/admin/users", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        if (json.configured !== false) {
          setUsers(json.users || []);
          setServerApiReady(true);
          setLoading(false);
          return;
        }
        setServerApiReady(false);
      } else if (res.status === 501) {
        setServerApiReady(false);
      }
    }

    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setUsers(
        (data || []).map((p: any) => ({
          id: p.id,
          email: p.email || "",
          full_name: p.full_name,
          role: p.role,
          active: p.active,
          permissions: p.permissions || {},
          created_at: p.created_at,
        }))
      );
    }
    setLoading(false);
  };

  useEffect(() => {
    if (canView) loadUsers();
  }, [canView, isSuperAdmin, session?.access_token]);

  const dutiesByUser = useMemo(() => {
    const map = new Map<string, StaffAssignment[]>();
    duties.forEach((d) => {
      if (!d.profile_id) return;
      const arr = map.get(d.profile_id) || [];
      arr.push(d);
      map.set(d.profile_id, arr);
    });
    return map;
  }, [duties]);

  const unlinkedDuties = useMemo(
    () => duties.filter((d) => !d.profile_id),
    [duties]
  );

  const openCreate = () => {
    setEditingId(null);
    setFormName("");
    setFormEmail("");
    setFormPassword("");
    setFormRole("registration");
    setFormActive(true);
    setFormPerms(resolvePermissions("registration", roleTemplates));
    setDutyDept("");
    setDutyTitle("");
    setDutyVenue("");
    setDutyShift("");
    setModalMode("create");
  };

  const openEdit = (u: UserRow) => {
    setEditingId(u.id);
    setFormName(u.full_name);
    setFormEmail(u.email || "");
    setFormPassword("");
    setFormRole(u.role);
    setFormActive(u.active);
    setFormPerms(resolvePermissions(u.role, roleTemplates, u.permissions));
    setDutyDept("");
    setDutyTitle("");
    setDutyVenue("");
    setDutyShift("");
    setModalMode("edit");
  };

  const handleRoleChangeInForm = (newRole: Role) => {
    setFormRole(newRole);
    setFormPerms(resolvePermissions(newRole, roleTemplates));
  };

  const toggleUserPerm = (mod: ModuleKey, act: ActionKey) => {
    if (formRole === "super_admin") return;
    setFormPerms((prev) => ({
      ...prev,
      [mod]: { ...prev[mod], [act]: !prev[mod][act] },
    }));
  };

  const addLinkedDuty = async (profileId: string, staffName: string) => {
    if (!dutyDept.trim() || !dutyTitle.trim()) return;
    const { error } = await supabase.from("staff_assignments").insert({
      profile_id: profileId,
      staff_name: staffName,
      department: dutyDept.trim(),
      duty: dutyTitle.trim(),
      venue: dutyVenue.trim() || null,
      shift: dutyShift.trim() || null,
    });
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setDutyDept("");
      setDutyTitle("");
      setDutyVenue("");
      setDutyShift("");
      await loadDuties();
    }
  };

  const linkExistingDuty = async (dutyId: string, profileId: string, staffName: string) => {
    const { error } = await supabase
      .from("staff_assignments")
      .update({ profile_id: profileId, staff_name: staffName })
      .eq("id", dutyId);
    if (error) setFeedback({ type: "err", text: error.message });
    else await loadDuties();
  };

  const unlinkDuty = async (dutyId: string) => {
    const { error } = await supabase
      .from("staff_assignments")
      .update({ profile_id: null })
      .eq("id", dutyId);
    if (error) setFeedback({ type: "err", text: error.message });
    else await loadDuties();
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const token = session?.access_token;
    const overrides = formRole === "super_admin" ? {} : formPerms;

    if (modalMode === "create") {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          full_name: formName,
          email: formEmail,
          password: formPassword,
          role: formRole,
          active: formActive,
          permissions: overrides,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Failed to create user." });
      } else {
        if (dutyDept.trim() && dutyTitle.trim() && json.id) {
          await addLinkedDuty(json.id, formName.trim());
        }
        setFeedback({ type: "ok", text: `User ${formEmail} created successfully.` });
        setModalMode(null);
        await loadUsers();
      }
      setSaving(false);
      return;
    }

    if (modalMode === "edit" && editingId) {
      if (serverApiReady && token) {
        const res = await fetch("/api/admin/users", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            id: editingId,
            full_name: formName,
            email: formEmail || undefined,
            password: formPassword || undefined,
            role: formRole,
            active: formActive,
            permissions: overrides,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setFeedback({ type: "err", text: json.error || "Failed to update user." });
        } else {
          await supabase
            .from("staff_assignments")
            .update({ staff_name: formName.trim() })
            .eq("profile_id", editingId);
          setFeedback({ type: "ok", text: `Updated ${formName}.` });
          setModalMode(null);
          await Promise.all([loadUsers(), refresh()]);
        }
      } else {
        const { error } = await supabase
          .from("profiles")
          .update({
            full_name: formName,
            role: formRole,
            active: formActive,
            permissions: overrides,
          })
          .eq("id", editingId);
        if (error) {
          setFeedback({ type: "err", text: error.message });
        } else {
          await supabase
            .from("staff_assignments")
            .update({ staff_name: formName.trim() })
            .eq("profile_id", editingId);
          setFeedback({ type: "ok", text: `Updated ${formName} profile.` });
          setModalMode(null);
          await Promise.all([loadUsers(), refresh()]);
        }
      }
    }
    setSaving(false);
  };

  const confirmDeleteUser = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    const res = await fetch(`/api/admin/users?id=${deleteTarget.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${session?.access_token}` },
    });
    const json = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", text: json.error || "Delete failed." });
    } else {
      setFeedback({ type: "ok", text: `Deleted user ${deleteTarget.full_name}.` });
      await loadUsers();
    }
    setDeleteTarget(null);
    setSaving(false);
  };

  const toggleRolePerm = (mod: ModuleKey, act: ActionKey) => {
    if (selectedRole === "super_admin") return;
    setRoleMatrix((prev) => ({
      ...prev,
      [mod]: { ...prev[mod], [act]: !prev[mod][act] },
    }));
  };

  const saveRoleTemplate = async () => {
    setSaving(true);
    setFeedback(null);
    const { error } = await supabase.from("role_permissions").upsert({
      role: selectedRole,
      permissions: roleMatrix,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({
        type: "ok",
        text: `Saved permission template for role "${selectedRole.replaceAll("_", " ")}".`,
      });
      await refresh();
    }
    setSaving(false);
  };

  const resetRoleTemplate = () => {
    setRoleMatrix(getDefaultRolePermissions(selectedRole));
  };

  if (!canView) {
    return (
      <div className="card p-10 text-center">
        <Shield size={28} className="mx-auto text-slate-400" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Restricted access</h2>
        <p className="mt-1 text-sm text-slate-500">
          Only Super Admin and Camp Director roles can view user & permission settings.
        </p>
      </div>
    );
  }

  const exportRows = users.map((u) => ({
    ...u,
    duties: (dutiesByUser.get(u.id) || [])
      .map((d) => `${d.department}: ${d.duty}`)
      .join("; "),
  }));

  const exportCols = [
    { key: "full_name", label: "Full Name" },
    { key: "email", label: "Email" },
    { key: "role", label: "Role", format: (v: string) => (v || "").replaceAll("_", " ") },
    { key: "duties", label: "Linked Staff Duties" },
    { key: "active", label: "Status", format: (v: boolean) => (v ? "Active" : "Disabled") },
  ];

  const editingUserDuties = editingId ? dutiesByUser.get(editingId) || [] : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Administration
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            Users, Staff & Permissions
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Provision user accounts, link staff duty assignments, and customize role
            permissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/staff" className="btn-secondary">
            <BriefcaseBusiness size={15} /> Staff Duties
          </Link>
          <button
            onClick={() =>
              exportRowsToCsv(exportRows, exportCols, "induccion-users.csv")
            }
            disabled={!users.length}
            className="btn-secondary"
          >
            <Download size={15} /> CSV
          </button>
          <button
            onClick={() =>
              exportRowsToPdf(exportRows, exportCols, {
                title: "Staff Users, Duties & Roles",
                filename: "induccion-users.pdf",
              })
            }
            disabled={!users.length}
            className="btn-secondary"
          >
            <FileText size={15} /> PDF
          </button>
          <button onClick={loadUsers} disabled={loading} className="btn-secondary">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
          {isSuperAdmin && (
            <button onClick={openCreate} className="btn">
              <UserPlus size={16} /> Add user
            </button>
          )}
        </div>
      </div>

      {!serverApiReady && isSuperAdmin && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          Server key notice: Add server-only{" "}
          <code className="font-mono font-bold">SUPABASE_SERVICE_ROLE_KEY</code> (without{" "}
          <code className="font-mono">NEXT_PUBLIC_</code>) in Vercel Environment Variables
          to create or delete Supabase Auth accounts from this screen. Role, permission, and
          staff-duty links on existing profiles work immediately.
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
              <CheckCircle2 size={16} className="text-emerald-600" />
            ) : (
              <AlertCircle size={16} className="text-red-600" />
            )}
            {feedback.text}
          </span>
          <button onClick={() => setFeedback(null)} className="p-1 opacity-60 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 border-b border-[#e4ebe7] pb-3">
        <button
          onClick={() => setTab("users")}
          className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
            tab === "users"
              ? "bg-forest text-white shadow-sm"
              : "bg-white text-slate-600 hover:bg-mint-soft"
          }`}
        >
          Staff Accounts ({users.length})
        </button>
        <button
          onClick={() => setTab("roles")}
          className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
            tab === "roles"
              ? "bg-forest text-white shadow-sm"
              : "bg-white text-slate-600 hover:bg-mint-soft"
          }`}
        >
          Role Permission Matrix ({ALL_ROLES.length} roles)
        </button>
      </div>

      {tab === "users" ? (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>Staff Member</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Linked Staff Duties</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const userDuties = dutiesByUser.get(u.id) || [];
                  return (
                    <tr key={u.id}>
                      <td className="font-semibold text-slate-900">{u.full_name}</td>
                      <td className="font-mono text-xs text-slate-600">
                        {u.email || "—"}
                      </td>
                      <td>
                        <span className="inline-flex items-center rounded-full border border-[#d6e2dc] bg-mint-soft px-2.5 py-0.5 text-xs font-semibold capitalize text-forest">
                          {u.role.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td>
                        {userDuties.length ? (
                          <div className="flex flex-wrap gap-1">
                            {userDuties.map((d) => (
                              <span
                                key={d.id}
                                className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700"
                              >
                                {d.department}: {d.duty}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No linked duty</span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            u.active
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-red-200 bg-red-50 text-red-700"
                          }`}
                        >
                          {u.active ? "Active" : "Disabled"}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          {isSuperAdmin && (
                            <>
                              <button
                                title="Edit user, duties & permissions"
                                onClick={() => openEdit(u)}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                              >
                                <Pencil size={15} />
                              </button>
                              {u.id !== profile?.id && serverApiReady && (
                                <button
                                  title="Delete user"
                                  onClick={() => setDeleteTarget(u)}
                                  className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 size={15} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!users.length && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-400">
                      {loading ? "Loading users..." : "No users found."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="card p-4 lg:col-span-4 space-y-1.5 max-h-[600px] overflow-y-auto">
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Select Role to Configure
            </div>
            {ALL_ROLES.map((r) => (
              <button
                key={r.value}
                onClick={() => setSelectedRole(r.value)}
                className={`w-full rounded-xl px-3.5 py-2.5 text-left transition ${
                  selectedRole === r.value
                    ? "bg-forest text-white shadow-sm"
                    : "hover:bg-mint-soft text-slate-700"
                }`}
              >
                <div className="text-sm font-semibold">{r.label}</div>
                <div
                  className={`text-xs mt-0.5 ${
                    selectedRole === r.value ? "text-white/75" : "text-slate-400"
                  }`}
                >
                  {r.description}
                </div>
              </button>
            ))}
          </div>

          <div className="card p-6 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold capitalize text-slate-900">
                  {selectedRole.replaceAll("_", " ")} permissions
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedRole === "super_admin"
                    ? "Super Admin always retains full access across all modules."
                    : "Customize default module access for every user assigned this role."}
                </p>
              </div>
              {isSuperAdmin && selectedRole !== "super_admin" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={resetRoleTemplate}
                    className="btn-secondary text-xs"
                  >
                    <RotateCcw size={14} /> Reset defaults
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={saveRoleTemplate}
                    className="btn text-xs"
                  >
                    {saving ? "Saving..." : "Save template"}
                  </button>
                </div>
              )}
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Module</th>
                    {PERMISSION_ACTIONS.map((a) => (
                      <th key={a.key} className="text-center">
                        {a.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PERMISSION_MODULES.map((m) => (
                    <tr key={m.key}>
                      <td className="font-semibold text-slate-900">{m.label}</td>
                      {PERMISSION_ACTIONS.map((a) => (
                        <td key={a.key} className="text-center">
                          <input
                            type="checkbox"
                            disabled={!isSuperAdmin || selectedRole === "super_admin"}
                            checked={Boolean(roleMatrix[m.key]?.[a.key])}
                            onChange={() => toggleRolePerm(m.key, a.key)}
                            className="h-4 w-4 rounded border-slate-300 accent-forest cursor-pointer disabled:cursor-not-allowed"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit User Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveUser}
            className="card w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {modalMode === "create"
                    ? "Add new staff user"
                    : `Edit user: ${formName}`}
                </h2>
                <p className="text-xs text-slate-500">
                  Configure login credentials, linked staff duties, role, and permissions
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Full name <span className="text-red-500">*</span>
                  <input
                    className="input mt-1.5"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Dr. Ahmad"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Email address <span className="text-red-500">*</span>
                  <input
                    className="input mt-1.5"
                    type="email"
                    required={modalMode === "create"}
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="staff@institution.org"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  <span className="inline-flex items-center gap-1">
                    <KeyRound size={12} />
                    {modalMode === "create"
                      ? "Password *"
                      : "Reset password (leave blank to keep)"}
                  </span>
                  <input
                    className="input mt-1.5"
                    type="password"
                    required={modalMode === "create"}
                    minLength={6}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Assigned role <span className="text-red-500">*</span>
                  <select
                    className="input mt-1.5"
                    value={formRole}
                    onChange={(e) => handleRoleChangeInForm(e.target.value as Role)}
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-forest"
                />
                Account active (uncheck to suspend access)
              </label>

              {/* Linked Staff Duties Section */}
              <div className="rounded-xl border border-[#e3eae6] bg-[#f9fbfa] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Linked Staff Duties
                    </h3>
                    <p className="text-xs text-slate-500">
                      {modalMode === "create"
                        ? "Optional: assign an initial department duty when creating this account"
                        : "Duties linked to this user in Staff & Duties"}
                    </p>
                  </div>
                </div>

                {modalMode === "edit" && editingId && (
                  <>
                    {editingUserDuties.length > 0 ? (
                      <div className="space-y-1.5">
                        {editingUserDuties.map((d) => (
                          <div
                            key={d.id}
                            className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-bold text-slate-900">
                                {d.department}
                              </span>{" "}
                              — {d.duty}
                              {(d.venue || d.shift) && (
                                <span className="ml-2 text-slate-400">
                                  ({[d.venue, d.shift].filter(Boolean).join(" · ")})
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => unlinkDuty(d.id)}
                              className="text-red-600 hover:underline font-semibold"
                            >
                              Unlink
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400">
                        No duties linked yet.
                      </div>
                    )}

                    {unlinkedDuties.length > 0 && (
                      <div className="pt-1">
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) {
                              linkExistingDuty(e.target.value, editingId, formName);
                              e.target.value = "";
                            }
                          }}
                          className="input text-xs"
                        >
                          <option value="" disabled>
                            Link an existing unassigned staff duty…
                          </option>
                          {unlinkedDuties.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.staff_name} — {d.department}: {d.duty}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </>
                )}

                <div className="grid gap-2 sm:grid-cols-4 pt-1">
                  <input
                    className="input text-xs"
                    placeholder="Department"
                    value={dutyDept}
                    onChange={(e) => setDutyDept(e.target.value)}
                  />
                  <input
                    className="input text-xs"
                    placeholder="Duty / role"
                    value={dutyTitle}
                    onChange={(e) => setDutyTitle(e.target.value)}
                  />
                  <input
                    className="input text-xs"
                    placeholder="Venue (optional)"
                    value={dutyVenue}
                    onChange={(e) => setDutyVenue(e.target.value)}
                  />
                  <div className="flex gap-1.5">
                    <input
                      className="input text-xs"
                      placeholder="Shift"
                      value={dutyShift}
                      onChange={(e) => setDutyShift(e.target.value)}
                    />
                    {modalMode === "edit" && editingId && (
                      <button
                        type="button"
                        onClick={() => addLinkedDuty(editingId, formName)}
                        disabled={!dutyDept.trim() || !dutyTitle.trim()}
                        className="btn px-2.5 py-2 text-xs shrink-0"
                        title="Add linked duty"
                      >
                        <Plus size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Per-user Permission Matrix */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Module permissions
                    </h3>
                    <p className="text-xs text-slate-500">
                      Customize granular capabilities for this user
                    </p>
                  </div>
                  {formRole !== "super_admin" && (
                    <button
                      type="button"
                      onClick={() =>
                        setFormPerms(resolvePermissions(formRole, roleTemplates))
                      }
                      className="text-xs font-semibold text-forest hover:underline"
                    >
                      Reset to role defaults
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#e3eae6]">
                  <table className="table w-full">
                    <thead>
                      <tr>
                        <th>Module</th>
                        {PERMISSION_ACTIONS.map((a) => (
                          <th key={a.key} className="text-center">
                            {a.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {PERMISSION_MODULES.map((m) => (
                        <tr key={m.key}>
                          <td className="font-medium text-slate-800">{m.label}</td>
                          {PERMISSION_ACTIONS.map((a) => (
                            <td key={a.key} className="text-center">
                              <input
                                type="checkbox"
                                disabled={formRole === "super_admin"}
                                checked={Boolean(formPerms[m.key]?.[a.key])}
                                onChange={() => toggleUserPerm(m.key, a.key)}
                                className="h-4 w-4 rounded border-slate-300 accent-forest cursor-pointer"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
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
                  : modalMode === "create"
                  ? "Create user"
                  : "Save user"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete User Confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-md p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Delete user account</h3>
            <p className="mt-2 text-sm text-slate-600">
              Permanently remove{" "}
              <span className="font-semibold text-slate-900">
                {deleteTarget.full_name}
              </span>{" "}
              ({deleteTarget.email})? They will immediately lose portal access.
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
                disabled={saving}
                onClick={confirmDeleteUser}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700"
              >
                <Trash2 size={15} />
                {saving ? "Deleting..." : "Delete user"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
