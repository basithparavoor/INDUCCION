"use client";

import { useEffect, useState } from "react";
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

export default function UsersPage() {
  const { session, profile, roleTemplates, can, refresh } = useAuth();
  const isSuperAdmin = profile?.role === "super_admin";
  const canView = can("users", "view");

  const [tab, setTab] = useState<"users" | "roles">("users");
  const [users, setUsers] = useState<UserRow[]>([]);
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
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);

  // Role Template Editor State
  const [selectedRole, setSelectedRole] = useState<Role>("camp_coordinator");
  const [roleMatrix, setRoleMatrix] = useState<PermissionMatrix>(() =>
    resolvePermissions("camp_coordinator", roleTemplates)
  );

  useEffect(() => {
    setRoleMatrix(resolvePermissions(selectedRole, roleTemplates));
  }, [selectedRole, roleTemplates]);

  const loadUsers = async () => {
    setLoading(true);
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

  const openCreate = () => {
    setEditingId(null);
    setFormName("");
    setFormEmail("");
    setFormPassword("");
    setFormRole("registration");
    setFormActive(true);
    setFormPerms(resolvePermissions("registration", roleTemplates));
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

  const exportCols = [
    { key: "full_name", label: "Full Name" },
    { key: "email", label: "Email" },
    { key: "role", label: "Role", format: (v: string) => (v || "").replaceAll("_", " ") },
    { key: "active", label: "Status", format: (v: boolean) => (v ? "Active" : "Disabled") },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Administration
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            Users, Roles & Permissions
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Provision staff accounts, assign roles, and customize module-level
            permissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() =>
              exportRowsToCsv(users, exportCols, "induccion-users.csv")
            }
            disabled={!users.length}
            className="btn-secondary"
          >
            <Download size={15} /> CSV
          </button>
          <button
            onClick={() =>
              exportRowsToPdf(users, exportCols, {
                title: "Staff Users & Roles",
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
          to create or delete Supabase Auth accounts from this screen. Role and
          permission edits on existing profiles work immediately.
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
                  <th>Status</th>
                  <th>Custom Overrides</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const hasOverrides =
                    u.permissions && Object.keys(u.permissions).length > 0;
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
                      <td className="text-xs text-slate-500">
                        {u.role === "super_admin"
                          ? "Full access"
                          : hasOverrides
                          ? "Custom permissions"
                          : "Role default"}
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          {isSuperAdmin && (
                            <>
                              <button
                                title="Edit user & permissions"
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
          {/* Role selector */}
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

          {/* Permission Matrix */}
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
                  Configure login credentials, role assignment, and module permissions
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
