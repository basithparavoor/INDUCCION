"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import {
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  getDefaultRolePermissions,
  resolvePermissions,
  slugifyRoleName,
  type ActionKey,
  type ModuleKey,
  type PartialPermissionMatrix,
  type PermissionMatrix,
} from "@/lib/permissions";
import { exportRowsToCsv, exportRowsToPdf } from "@/lib/export";
import { TablePagination, usePagination } from "@/components/TablePagination";
import {
  extractCampMeta,
  resolveProfileCampAccess,
  roleBelongsToWing,
  userBelongsToWing,
  withCampMeta,
  type CampAccessMeta,
} from "@/lib/campWing";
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
  Tag,
  Copy,
  Check,
  MessageSquareShare,
  MapPin,
  Search,
  Eye,
  EyeOff,
} from "lucide-react";

type UserRow = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  staff_code?: string | null;
  division?: string | null;
  zone?: string | null;
  parent_user_id?: string | null;
  active: boolean;
  permissions: PartialPermissionMatrix;
  visible_password?: string | null;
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

type DivisionZoneRow = {
  id: string;
  division: string;
  head_id: string | null;
  zone_name: string;
};

export default function UsersPage() {
  const {
    session,
    profile,
    roleTemplates,
    rolesList,
    can,
    refresh,
    activeWing,
    campAccess,
  } = useAuth();
  const isSuperAdmin = profile?.role === "super_admin";
  const isGirlsSubAdmin =
    !isSuperAdmin &&
    campAccess.primaryWing === "girls" &&
    campAccess.girlsAccess === "full" &&
    (campAccess.isSubAdmin || campAccess.isCampusPrincipal || can("users", "edit"));
  const canManageUsers = isSuperAdmin || isGirlsSubAdmin;
  const canView = can("users", "view");

  const [tab, setTab] = useState<"users" | "roles">("users");
  const [users, setUsers] = useState<UserRow[]>([]);
  const [duties, setDuties] = useState<StaffAssignment[]>([]);
  const [divisionZones, setDivisionZones] = useState<DivisionZoneRow[]>([]);
  const [regCounts, setRegCounts] = useState<Map<string, number>>(new Map());
  const [manageHead, setManageHead] = useState<UserRow | null>(null);
  const [newZoneInput, setNewZoneInput] = useState("");
  const [savingZone, setSavingZone] = useState(false);
  const [roleFilter, setRoleFilter] = useState("all");
  const [userSearch, setUserSearch] = useState("");
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [serverApiReady, setServerApiReady] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // User Modal State
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formRole, setFormRole] = useState<Role>("sub_user");
  const [formStaffCode, setFormStaffCode] = useState("");
  const [formDivision, setFormDivision] = useState("");
  const [formZone, setFormZone] = useState("");
  const [formParentId, setFormParentId] = useState("");
  const [formActive, setFormActive] = useState(true);
  const [formPerms, setFormPerms] = useState<PermissionMatrix>(() =>
    getDefaultRolePermissions("sub_user")
  );
  const [formCampMode, setFormCampMode] = useState<
    "boys" | "girls" | "girls_view_boys"
  >("boys");

  // Linked Staff Duty form inside User Modal
  const [dutyDept, setDutyDept] = useState("");
  const [dutyTitle, setDutyTitle] = useState("");
  const [dutyVenue, setDutyVenue] = useState("");
  const [dutyShift, setDutyShift] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const [sessionPasswords, setSessionPasswords] = useState<Record<string, string>>({});
  const [showAllPasswords, setShowAllPasswords] = useState(false);
  const [revealedPwdIds, setRevealedPwdIds] = useState<Set<string>>(new Set());
  const [copiedPwdId, setCopiedPwdId] = useState<string | null>(null);
  const [credModal, setCredModal] = useState<{
    id?: string;
    full_name: string;
    email: string;
    password?: string;
    role: string;
    staff_code?: string | null;
    division?: string | null;
    zone?: string | null;
  } | null>(null);
  const [credPasswordInput, setCredPasswordInput] = useState("");
  const [savingCredPwd, setSavingCredPwd] = useState(false);
  const [credPwdNotice, setCredPwdNotice] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [credMessage, setCredMessage] = useState("");
  const [copiedCred, setCopiedCred] = useState(false);

  // Role Template Editor State
  const [selectedRole, setSelectedRole] = useState<Role>("divisional_head");
  const [roleMatrix, setRoleMatrix] = useState<PermissionMatrix>(() =>
    resolvePermissions("divisional_head", roleTemplates)
  );
  const [editRoleName, setEditRoleName] = useState("");
  const [editRoleDesc, setEditRoleDesc] = useState("");

  // Add Custom Role Modal State
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleSlug, setNewRoleSlug] = useState("");
  const [newRoleSlugEdited, setNewRoleSlugEdited] = useState(false);
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [copyFromRole, setCopyFromRole] = useState<Role>("viewer");

  const roleMap = useMemo(
    () => new Map(rolesList.map((r) => [r.value, r])),
    [rolesList]
  );

  const selectedRoleDef = roleMap.get(selectedRole) || {
    value: selectedRole,
    label: selectedRole.replaceAll("_", " "),
    description: "Custom camp role",
    isSystem: false,
  };

  useEffect(() => {
    setRoleMatrix(resolvePermissions(selectedRole, roleTemplates));
    const def = roleMap.get(selectedRole);
    setEditRoleName(def?.label || selectedRole.replaceAll("_", " "));
    setEditRoleDesc(def?.description || "");
  }, [selectedRole, roleTemplates, roleMap]);

  const loadDutiesAndCounts = async () => {
    const [{ data: d }, { data: agg }, { data: z }] = await Promise.all([
      supabase
        .from("staff_assignments")
        .select("id,profile_id,staff_name,department,duty,venue,shift")
        .order("created_at", { ascending: false }),
      supabase.rpc("get_registration_analytics"),
      supabase
        .from("division_zones")
        .select("id,division,head_id,zone_name")
        .order("zone_name", { ascending: true }),
    ]);
    setDuties(d || []);
    setDivisionZones((z as DivisionZoneRow[]) || []);
    const counts = new Map<string, number>();
    (agg || []).forEach((row: any) => {
      if (!row.registered_by) return;
      counts.set(
        row.registered_by,
        (counts.get(row.registered_by) || 0) + Number(row.total || 0)
      );
    });
    setRegCounts(counts);
  };

  const loadUsers = async () => {
    setLoading(true);
    await loadDutiesAndCounts();
    const token = session?.access_token;
    if (token && canManageUsers) {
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

    const [{ data, error }, vaultRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: false }),
      canManageUsers
        ? supabase.from("user_credentials_vault").select("user_id,visible_password")
        : Promise.resolve({ data: [] as any[], error: null }),
    ]);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      const vaultMap = new Map(
        (vaultRes?.data || []).map((v: any) => [v.user_id, v.visible_password])
      );
      setUsers(
        (data || []).map((p: any) => ({
          id: p.id,
          email: p.email || "",
          full_name: p.full_name,
          role: p.role,
          staff_code: p.staff_code || "",
          division: p.division || "",
          zone: p.zone || "",
          parent_user_id: p.parent_user_id || null,
          active: p.active,
          permissions: p.permissions || {},
          visible_password: vaultMap.get(p.id) || null,
          created_at: p.created_at,
        }))
      );
    }
    setLoading(false);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem("induccion_admin_cred_pwds");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          setSessionPasswords(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const persistSessionPassword = (userId: string | undefined, pwd: string) => {
    if (!userId || !pwd) return;
    setSessionPasswords((prev) => {
      const next = { ...prev, [userId]: pwd };
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem("induccion_admin_cred_pwds", JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      return next;
    });
  };

  useEffect(() => {
    if (canView) loadUsers();
  }, [canView, canManageUsers, session?.access_token, activeWing]);

  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const divisionalHeads = useMemo(
    () =>
      users
        .filter((u) => u.role === "divisional_head")
        .sort((a, b) => a.full_name.localeCompare(b.full_name)),
    [users]
  );

  const uniqueDivisions = useMemo(() => {
    const s = new Set<string>();
    users.forEach((u) => {
      if (u.division) s.add(u.division);
    });
    divisionZones.forEach((z) => {
      if (z.division) s.add(z.division);
    });
    return Array.from(s).sort();
  }, [users, divisionZones]);

  const zonesForHead = (head: UserRow) => {
    const div = head.division?.trim();
    return divisionZones.filter(
      (z) => z.head_id === head.id || (div ? z.division === div : false)
    );
  };

  const subUsersForHead = (head: UserRow) => {
    const div = head.division?.trim();
    return users.filter(
      (u) =>
        u.role === "sub_user" &&
        (u.parent_user_id === head.id ||
          (!u.parent_user_id && div ? u.division === div : false))
    );
  };

  const matchingZonesForForm = useMemo(() => {
    const s = new Set<string>();
    const div = formDivision.trim();
    divisionZones.forEach((z) => {
      if (
        (formParentId && z.head_id === formParentId) ||
        (div && z.division === div)
      ) {
        s.add(z.zone_name);
      }
    });
    users.forEach((u) => {
      if (
        u.zone &&
        ((formParentId && u.parent_user_id === formParentId) ||
          (div && u.division === div))
      ) {
        s.add(u.zone);
      }
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [divisionZones, users, formParentId, formDivision]);

  const syncZoneToRegistry = async (
    division: string,
    zone: string,
    headId?: string | null
  ) => {
    const divTrim = division.trim();
    const zoneTrim = zone.trim();
    if (!divTrim || !zoneTrim) return;
    await supabase.from("division_zones").upsert(
      {
        division: divTrim,
        zone_name: zoneTrim,
        head_id: headId || null,
      },
      { onConflict: "division,zone_name", ignoreDuplicates: true }
    );
  };

  const addZoneForHead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manageHead) return;
    const zoneName = newZoneInput.trim();
    if (!zoneName) return;
    const divisionName = manageHead.division?.trim() || manageHead.full_name.trim();
    setSavingZone(true);
    const { error } = await supabase.from("division_zones").upsert(
      {
        division: divisionName,
        head_id: manageHead.id,
        zone_name: zoneName,
      },
      { onConflict: "division,zone_name" }
    );
    setSavingZone(false);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setNewZoneInput("");
      setFeedback({
        type: "ok",
        text: `Zone "${zoneName}" added under ${manageHead.full_name}.`,
      });
      await loadDutiesAndCounts();
    }
  };

  const deleteZone = async (zoneId: string, zoneName: string) => {
    const { error } = await supabase
      .from("division_zones")
      .delete()
      .eq("id", zoneId);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({ type: "ok", text: `Removed zone "${zoneName}".` });
      await loadDutiesAndCounts();
    }
  };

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

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users
      .filter((u) => {
        if (isGirlsSubAdmin && u.role === "super_admin") return false;
        return userBelongsToWing(u, activeWing, roleTemplates);
      })
      .filter((u) => {
        if (roleFilter !== "all" && u.role !== roleFilter) return false;
        if (divisionFilter !== "all" && (u.division || "") !== divisionFilter) return false;
        if (statusFilter === "active" && !u.active) return false;
        if (statusFilter === "disabled" && u.active) return false;
        if (!q) return true;
        return [u.full_name, u.email, u.staff_code, u.division, u.zone]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      });
  }, [
    users,
    activeWing,
    isGirlsSubAdmin,
    roleTemplates,
    roleFilter,
    divisionFilter,
    statusFilter,
    userSearch,
  ]);

  const {
    page: usersPage,
    setPage: setUsersPage,
    pageSize: usersPageSize,
    setPageSize: setUsersPageSize,
    pagedItems: pagedUsers,
  } = usePagination(filteredUsers, 10);

  const openCreate = (
    presetRole: Role = activeWing === "girls" ? "teacher" : "sub_user",
    opts?: { parentId?: string; division?: string; zone?: string }
  ) => {
    setEditingId(null);
    setFormName("");
    setFormEmail("");
    setFormPassword("");
    setFormRole(presetRole);
    setFormStaffCode("");
    setFormDivision(opts?.division || "");
    setFormZone(opts?.zone || "");
    setFormParentId(opts?.parentId || "");
    setFormActive(true);
    setFormPerms(resolvePermissions(presetRole, roleTemplates));
    setFormCampMode(activeWing === "girls" ? "girls" : "boys");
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
    setFormStaffCode(u.staff_code || "");
    setFormDivision(u.division || "");
    setFormZone(u.zone || "");
    setFormParentId(u.parent_user_id || "");
    setFormActive(u.active);
    setFormPerms(resolvePermissions(u.role, roleTemplates, u.permissions));
    const acc = resolveProfileCampAccess(u, roleTemplates);
    setFormCampMode(
      acc.primaryWing === "girls"
        ? acc.boysAccess === "view"
          ? "girls_view_boys"
          : "girls"
        : "boys"
    );
    setDutyDept("");
    setDutyTitle("");
    setDutyVenue("");
    setDutyShift("");
    setModalMode("edit");
  };

  const handleRoleChangeInForm = (newRole: Role) => {
    setFormRole(newRole);
    setFormPerms(resolvePermissions(newRole, roleTemplates));
    if (newRole === "girls_sub_admin") {
      setFormCampMode("girls_view_boys");
    }
  };

  const handleParentHeadChange = (headId: string) => {
    setFormParentId(headId);
    const head = userById.get(headId);
    if (head?.division) {
      setFormDivision(head.division);
    }
  };

  const toggleUserPerm = (mod: ModuleKey, act: ActionKey) => {
    if (formRole === "super_admin") return;
    setFormPerms((prev) => ({
      ...prev,
      [mod]: { ...prev[mod], [act]: !prev[mod][act] },
    }));
  };

  const toggleAllModulePermsForUser = (mod: ModuleKey) => {
    if (formRole === "super_admin") return;
    setFormPerms((prev) => {
      const current = prev[mod];
      const allOn = PERMISSION_ACTIONS.every((a) => Boolean(current?.[a.key]));
      const nextVal = !allOn;
      const nextRow: any = {};
      PERMISSION_ACTIONS.forEach((a) => {
        nextRow[a.key] = nextVal;
      });
      return { ...prev, [mod]: nextRow };
    });
  };

  const setAllModulesPermsForUser = (granted: boolean) => {
    if (formRole === "super_admin") return;
    setFormPerms((prev) => {
      const next = { ...prev };
      PERMISSION_MODULES.forEach((m) => {
        const row: any = {};
        PERMISSION_ACTIONS.forEach((a) => {
          row[a.key] = granted;
        });
        next[m.key] = row;
      });
      return next;
    });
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
      await loadDutiesAndCounts();
    }
  };

  const linkExistingDuty = async (dutyId: string, profileId: string, staffName: string) => {
    const { error } = await supabase
      .from("staff_assignments")
      .update({ profile_id: profileId, staff_name: staffName })
      .eq("id", dutyId);
    if (error) setFeedback({ type: "err", text: error.message });
    else await loadDutiesAndCounts();
  };

  const unlinkDuty = async (dutyId: string) => {
    const { error } = await supabase
      .from("staff_assignments")
      .update({ profile_id: null })
      .eq("id", dutyId);
    if (error) setFeedback({ type: "err", text: error.message });
    else await loadDutiesAndCounts();
  };

  const getVisiblePassword = (u: {
    id: string;
    role: string;
    staff_code?: string | null;
    visible_password?: string | null;
  }): string => {
    return (
      u.visible_password ||
      sessionPasswords[u.id] ||
      (u.role === "divisional_head" && u.staff_code ? `${u.staff_code}@2026` : "")
    );
  };

  const toggleRevealPwd = (uid: string) => {
    setRevealedPwdIds((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const copySinglePassword = async (uid: string, pwd: string) => {
    if (!pwd) return;
    try {
      await navigator.clipboard.writeText(pwd);
      setCopiedPwdId(uid);
      setTimeout(() => setCopiedPwdId((cur) => (cur === uid ? null : cur)), 1800);
    } catch {
      setFeedback({ type: "err", text: "Clipboard copy blocked by browser." });
    }
  };

  const buildCredentialMessage = (info: {
    id?: string;
    full_name: string;
    email: string;
    password?: string;
    role: string;
    staff_code?: string | null;
    division?: string | null;
    zone?: string | null;
  }) => {
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://induccion-five.vercel.app";
    const roleLabel = roleMap.get(info.role)?.label || info.role.replaceAll("_", " ");
    const defaultPwdHint =
      info.role === "divisional_head" && info.staff_code
        ? `${info.staff_code}@2026`
        : null;
    const pwd = info.password || defaultPwdHint;

    const lines = [
      "*INDUCCION 5.0 — Staff Portal Access*",
      `Hello ${info.full_name},`,
      "",
      "Your account for the INDUCCION 5.0 Camp Management Portal is ready.",
      "",
      `*Portal URL:* ${origin}/login`,
      `*Email:* ${info.email || "—"}`,
      pwd ? `*Password:* ${pwd}` : "*Password:* (Use your assigned password)",
      `*Role:* ${roleLabel}`,
    ];
    if (info.staff_code) lines.push(`*Staff ID:* ${info.staff_code}`);
    if (info.division) lines.push(`*Division:* ${info.division}`);
    if (info.zone) lines.push(`*Zone:* ${info.zone}`);
    lines.push("", "Please sign in and keep your login details confidential.");
    return lines.join("\n");
  };

  const openCredModal = (info: {
    id?: string;
    full_name: string;
    email: string;
    password?: string;
    role: string;
    staff_code?: string | null;
    division?: string | null;
    zone?: string | null;
  }) => {
    const userRow = info.id ? userById.get(info.id) : undefined;
    const resolvedPwd =
      info.password ||
      userRow?.visible_password ||
      (info.id ? sessionPasswords[info.id] : undefined) ||
      (info.role === "divisional_head" && info.staff_code
        ? `${info.staff_code}@2026`
        : "");
    const enriched = { ...info, password: resolvedPwd || undefined };
    setCredModal(enriched);
    setCredPasswordInput(resolvedPwd || "");
    setCredPwdNotice(null);
    setCredMessage(buildCredentialMessage(enriched));
    setCopiedCred(false);
  };

  const handleCredPasswordInputChange = (nextPwd: string) => {
    setCredPasswordInput(nextPwd);
    setCredPwdNotice(null);
    if (credModal) {
      const updatedInfo = { ...credModal, password: nextPwd.trim() || undefined };
      setCredModal(updatedInfo);
      setCredMessage(buildCredentialMessage(updatedInfo));
    }
  };

  const generateRandomCredPassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    let rand = "";
    for (let i = 0; i < 6; i++) {
      rand += chars[Math.floor(Math.random() * chars.length)];
    }
    const gen = `Ind@${rand}`;
    handleCredPasswordInputChange(gen);
  };

  const applyPasswordToAccount = async () => {
    if (!credModal?.id || !credPasswordInput.trim() || !session?.access_token) return;
    const newPwd = credPasswordInput.trim();
    if (newPwd.length < 6) {
      setCredPwdNotice({ type: "err", text: "Password must be at least 6 characters." });
      return;
    }
    setSavingCredPwd(true);
    setCredPwdNotice(null);
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ id: credModal.id, password: newPwd }),
    });
    const json = await res.json();
    setSavingCredPwd(false);
    if (!res.ok) {
      setCredPwdNotice({ type: "err", text: json.error || "Failed to update password." });
    } else {
      persistSessionPassword(credModal.id, newPwd);
      setUsers((prev) =>
        prev.map((u) => (u.id === credModal.id ? { ...u, visible_password: newPwd } : u))
      );
      const updated = { ...credModal, password: newPwd };
      setCredModal(updated);
      setCredMessage(buildCredentialMessage(updated));
      setCredPwdNotice({
        type: "ok",
        text: "Password updated on user's account and added to message.",
      });
    }
  };

  const copyCredentialMessage = async () => {
    try {
      await navigator.clipboard.writeText(credMessage);
      setCopiedCred(true);
      setTimeout(() => setCopiedCred(false), 2500);
    } catch {
      setFeedback({ type: "err", text: "Clipboard copy blocked by browser." });
    }
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const token = session?.access_token;
    const baseOverrides = formRole === "super_admin" ? {} : formPerms;
    const existingEditingMeta =
      modalMode === "edit" && editingId
        ? extractCampMeta(userById.get(editingId)?.permissions)
        : null;
    const effectiveCampMeta: CampAccessMeta = isGirlsSubAdmin
      ? {
          primaryWing: "girls",
          boysAccess: existingEditingMeta?.boysAccess === "view" ? "view" : "none",
          girlsAccess: "full",
          ...(existingEditingMeta?.isSubAdmin ? { isSubAdmin: true } : {}),
          ...(existingEditingMeta?.isCampusPrincipal ? { isCampusPrincipal: true } : {}),
        }
      : formCampMode === "girls_view_boys"
      ? {
          primaryWing: "girls",
          boysAccess: "view",
          girlsAccess: "full",
          isSubAdmin: formRole === "girls_sub_admin",
        }
      : formCampMode === "girls"
      ? {
          primaryWing: "girls",
          boysAccess: "none",
          girlsAccess: "full",
          isCampusPrincipal: formRole === "principal",
        }
      : {
          primaryWing: "boys",
          boysAccess: "full",
          girlsAccess: "none",
        };
    const overrides =
      formRole === "super_admin" ? {} : withCampMeta(baseOverrides, effectiveCampMeta);
    const payloadCommon = {
      full_name: formName,
      email: formEmail,
      role: formRole,
      staff_code: formStaffCode.trim() || null,
      division: formDivision.trim() || null,
      zone: formZone.trim() || null,
      parent_user_id: formParentId || null,
      active: formActive,
      permissions: overrides,
    };

    if (modalMode === "create") {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...payloadCommon,
          password: formPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Failed to create user." });
      } else {
        if (dutyDept.trim() && dutyTitle.trim() && json.id) {
          await addLinkedDuty(json.id, formName.trim());
        }
        await syncZoneToRegistry(
          formDivision,
          formZone,
          formParentId || (formRole === "divisional_head" ? json.id : null)
        );
        if (json.id && formPassword) {
          persistSessionPassword(json.id, formPassword);
        }
        setFeedback({ type: "ok", text: `User ${formEmail} created successfully.` });
        setModalMode(null);
        openCredModal({
          id: json.id,
          full_name: formName.trim(),
          email: formEmail.trim().toLowerCase(),
          password: formPassword,
          role: formRole,
          staff_code: formStaffCode.trim() || null,
          division: formDivision.trim() || null,
          zone: formZone.trim() || null,
        });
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
            ...payloadCommon,
            email: formEmail || undefined,
            password: formPassword || undefined,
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
          await syncZoneToRegistry(
            formDivision,
            formZone,
            formParentId || (formRole === "divisional_head" ? editingId : null)
          );
          if (formPassword) {
            persistSessionPassword(editingId, formPassword);
            openCredModal({
              id: editingId,
              full_name: formName.trim(),
              email: formEmail.trim().toLowerCase(),
              password: formPassword,
              role: formRole,
              staff_code: formStaffCode.trim() || null,
              division: formDivision.trim() || null,
              zone: formZone.trim() || null,
            });
          }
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
            staff_code: formStaffCode.trim() || null,
            division: formDivision.trim() || null,
            zone: formZone.trim() || null,
            parent_user_id: formParentId || null,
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
          await syncZoneToRegistry(
            formDivision,
            formZone,
            formParentId || (formRole === "divisional_head" ? editingId : null)
          );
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
    const token = session?.access_token;
    const existingMeta = extractCampMeta(roleTemplates[selectedRole]);
    const permsToSave =
      isGirlsSubAdmin || activeWing === "girls"
        ? withCampMeta(roleMatrix, {
            primaryWing: "girls",
            boysAccess: selectedRole === "girls_sub_admin" ? "view" : existingMeta?.boysAccess || "none",
            girlsAccess: "full",
            ...(selectedRole === "girls_sub_admin" ? { isSubAdmin: true } : {}),
          })
        : roleMatrix;

    const res = token
      ? await fetch("/api/admin/roles", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            role: selectedRole,
            display_name: editRoleName.trim() || selectedRoleDef.label,
            description: editRoleDesc.trim() || selectedRoleDef.description,
            is_system: selectedRoleDef.isSystem,
            permissions: permsToSave,
            wing: activeWing,
            campWing: isGirlsSubAdmin || activeWing === "girls" ? "girls" : "boys",
          }),
        })
      : null;

    if (res && !res.ok) {
      const json = await res.json().catch(() => ({}));
      setFeedback({ type: "err", text: json.error || "Failed to save role." });
    } else if (!res) {
      const { error } = await supabase.from("role_permissions").upsert({
        role: selectedRole,
        display_name: editRoleName.trim() || selectedRoleDef.label,
        description: editRoleDesc.trim() || selectedRoleDef.description,
        is_system: selectedRoleDef.isSystem,
        permissions: permsToSave,
        updated_at: new Date().toISOString(),
      });
      if (error) {
        setFeedback({ type: "err", text: error.message });
      } else {
        setFeedback({
          type: "ok",
          text: `Saved role "${editRoleName.trim() || selectedRoleDef.label}".`,
        });
        await refresh();
      }
    } else {
      setFeedback({
        type: "ok",
        text: `Saved role "${editRoleName.trim() || selectedRoleDef.label}".`,
      });
      await refresh();
    }
    setSaving(false);
  };

  const resetRoleTemplate = () => {
    setRoleMatrix(getDefaultRolePermissions(selectedRole));
  };

  const openCreateRoleModal = () => {
    setNewRoleName("");
    setNewRoleSlug("");
    setNewRoleSlugEdited(false);
    setNewRoleDesc("");
    setCopyFromRole("viewer");
    setRoleModalOpen(true);
  };

  const createCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const displayName = newRoleName.trim();
    const slug = slugifyRoleName(newRoleSlug || displayName);
    if (!displayName || !slug) {
      setFeedback({ type: "err", text: "Please enter a valid role name." });
      return;
    }
    if (roleMap.has(slug)) {
      setFeedback({
        type: "err",
        text: `A role with key "${slug}" already exists.`,
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    const starterBase = resolvePermissions(copyFromRole, roleTemplates);
    const starterPerms =
      isGirlsSubAdmin || activeWing === "girls"
        ? withCampMeta(starterBase, {
            primaryWing: "girls",
            boysAccess: "none",
            girlsAccess: "full",
          })
        : starterBase;

    const token = session?.access_token;
    const res = token
      ? await fetch("/api/admin/roles", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            role: slug,
            display_name: displayName,
            description: newRoleDesc.trim() || "Custom camp role",
            is_system: false,
            permissions: starterPerms,
            wing: activeWing,
            campWing: isGirlsSubAdmin || activeWing === "girls" ? "girls" : "boys",
          }),
        })
      : null;

    if (res && !res.ok) {
      const json = await res.json().catch(() => ({}));
      setFeedback({ type: "err", text: json.error || "Failed to create role." });
    } else {
      setRoleModalOpen(false);
      await refresh();
      setSelectedRole(slug);
      setTab("roles");
      setFeedback({
        type: "ok",
        text: `Custom role "${displayName}" (${slug}) created.`,
      });
    }
    setSaving(false);
  };

  const deleteCustomRole = async () => {
    if (selectedRoleDef.isSystem) return;
    const assignedCount = users.filter((u) => u.role === selectedRole).length;
    if (assignedCount > 0) {
      setFeedback({
        type: "err",
        text: `Cannot delete "${selectedRoleDef.label}" while ${assignedCount} user(s) are assigned to it. Reassign those users first.`,
      });
      return;
    }

    setSaving(true);
    const token = session?.access_token;
    const res = token
      ? await fetch(
          `/api/admin/roles?role=${encodeURIComponent(selectedRole)}&wing=${activeWing}`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          }
        )
      : null;

    if (res && !res.ok) {
      const json = await res.json().catch(() => ({}));
      setFeedback({ type: "err", text: json.error || "Delete failed." });
    } else {
      setFeedback({
        type: "ok",
        text: `Deleted custom role "${selectedRoleDef.label}".`,
      });
      setSelectedRole(activeWing === "girls" ? "principal" : "camp_coordinator");
      await refresh();
    }
    setSaving(false);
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

  const visibleRolesList = useMemo(() => {
    return rolesList.filter((r) => {
      if (activeWing === "girls") {
        if (
          r.value === "super_admin" ||
          r.value === "divisional_head" ||
          r.value === "sub_user"
        ) {
          return false;
        }
        if (r.isSystem) return true;
        return roleBelongsToWing(r.value, roleTemplates[r.value], "girls");
      }
      if (r.value === "girls_sub_admin") return false;
      if (r.isSystem) return true;
      return roleBelongsToWing(r.value, roleTemplates[r.value], "boys");
    });
  }, [rolesList, roleTemplates, activeWing]);

  const systemRoles = visibleRolesList.filter((r) => r.isSystem);
  const customRoles = visibleRolesList.filter((r) => !r.isSystem);

  const exportRows = filteredUsers.map((u) => ({
    ...u,
    staff_code: u.staff_code || "—",
    role_label: roleMap.get(u.role)?.label || u.role.replaceAll("_", " "),
    division: u.division || "—",
    zone: u.zone || "—",
    reports_to: u.parent_user_id ? userById.get(u.parent_user_id)?.full_name || "—" : "—",
    reg_count: regCounts.get(u.id) || 0,
    duties: (dutiesByUser.get(u.id) || [])
      .map((d) => `${d.department}: ${d.duty}`)
      .join("; "),
  }));

  const exportCols = [
    { key: "staff_code", label: "ID" },
    { key: "full_name", label: "Full Name" },
    { key: "email", label: "Email" },
    { key: "role_label", label: "Role" },
    { key: "division", label: "Division" },
    { key: "zone", label: "Zone" },
    { key: "reports_to", label: "Reports To" },
    { key: "reg_count", label: "Registered" },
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
            Users, Divisional Heads & Roles
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Manage Divisional Heads, add Zone Sub-Users under them, create Joint
            Directors, and configure custom roles.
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
            disabled={!exportRows.length}
            className="btn-secondary"
          >
            <Download size={15} /> CSV
          </button>
          <button
            onClick={() =>
              exportRowsToPdf(exportRows, exportCols, {
                title: "Users, Divisional Heads & Registration Counts",
                filename: "induccion-users.pdf",
              })
            }
            disabled={!exportRows.length}
            className="btn-secondary"
          >
            <FileText size={15} /> PDF
          </button>
          <button onClick={loadUsers} disabled={loading} className="btn-secondary">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
          {canManageUsers && (
            <>
              <button onClick={openCreateRoleModal} className="btn-secondary">
                <Tag size={15} /> Add role
              </button>
              <button onClick={() => openCreate("teacher")} className="btn-secondary">
                <UserPlus size={15} /> Teacher
              </button>
              <button onClick={() => openCreate("registration")} className="btn-secondary">
                <UserPlus size={15} /> Counter staff
              </button>
              <button
                onClick={() => openCreate(activeWing === "girls" ? "teacher" : "sub_user")}
                className="btn"
              >
                <UserPlus size={16} /> Add user
              </button>
            </>
          )}
        </div>
      </div>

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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4ebe7] pb-3">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setTab("users")}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === "users"
                ? "bg-forest text-white shadow-sm"
                : "bg-white text-slate-600 hover:bg-mint-soft"
            }`}
          >
            User Accounts ({filteredUsers.length})
          </button>
          <button
            onClick={() => setTab("roles")}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === "roles"
                ? "bg-forest text-white shadow-sm"
                : "bg-white text-slate-600 hover:bg-mint-soft"
            }`}
          >
            Roles &amp; Permission Matrix ({rolesList.length})
          </button>
        </div>

        {tab === "users" && (
          <div className="flex flex-wrap items-center gap-2">
            {canManageUsers && (
              <button
                type="button"
                onClick={() => setShowAllPasswords((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  showAllPasswords
                    ? "border-forest bg-forest text-white"
                    : "border-[#dce4df] bg-white text-slate-700 hover:bg-mint-soft"
                }`}
              >
                {showAllPasswords ? <EyeOff size={13} /> : <Eye size={13} />}
                {showAllPasswords ? "Hide Passwords" : "Show All Passwords"}
              </button>
            )}
            <span className="rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-forest">
              {filteredUsers.length !== users.length
                ? `Showing ${filteredUsers.length} of ${users.length} users`
                : `${users.length} total accounts`}
            </span>
          </div>
        )}
      </div>

      {tab === "users" ? (
        <div className="card overflow-hidden">
          {/* Integrated Search & Filters Bar */}
          <div className="border-b border-[#e8eeea] bg-[#f9fbfa] p-4 sm:px-5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12 items-center">
              <div className="flex items-center gap-2 rounded-full border border-[#d9e2dd] bg-white px-4 h-10 lg:col-span-4">
                <Search size={15} className="text-slate-400 shrink-0" />
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name, email, ID, zone..."
                  className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 outline-none"
                />
                {userSearch && (
                  <button
                    type="button"
                    onClick={() => setUserSearch("")}
                    className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <div className="lg:col-span-3">
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="input text-xs font-semibold"
                >
                  <option value="all">All Roles ({users.length})</option>
                  {rolesList.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              {uniqueDivisions.length > 0 && (
                <div className="lg:col-span-3">
                  <select
                    value={divisionFilter}
                    onChange={(e) => setDivisionFilter(e.target.value)}
                    className="input text-xs font-semibold"
                  >
                    <option value="all">All Divisions</option>
                    {uniqueDivisions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={`flex items-center gap-2 ${uniqueDivisions.length > 0 ? "lg:col-span-2" : "lg:col-span-5"}`}>
                <div className="flex-1">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="input text-xs font-semibold"
                  >
                    <option value="all">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="disabled">Disabled</option>
                  </select>
                </div>

                {(userSearch || roleFilter !== "all" || divisionFilter !== "all" || statusFilter !== "all") && (
                  <button
                    type="button"
                    title="Reset filters"
                    onClick={() => {
                      setUserSearch("");
                      setRoleFilter("all");
                      setDivisionFilter("all");
                      setStatusFilter("all");
                    }}
                    className="inline-flex h-10 shrink-0 items-center gap-1 rounded-full border border-[#d9e2dd] bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    <X size={13} /> Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Mobile Card View */}
          <div className="md:hidden divide-y divide-[#eef2ef]">
            {pagedUsers.map((u) => {
              const rDef = roleMap.get(u.role);
              const parentUser = u.parent_user_id ? userById.get(u.parent_user_id) : null;
              const count = regCounts.get(u.id) || 0;
              return (
                <div key={u.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 break-words">
                        {u.full_name}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500 break-all">
                        {u.staff_code ? `${u.staff_code} · ` : ""}
                        {u.email || "—"}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {isSuperAdmin && u.role === "divisional_head" && (
                        <button
                          title="Manage Zones & Sub-Users"
                          onClick={() => {
                            setManageHead(u);
                            setNewZoneInput("");
                          }}
                          className="rounded-lg bg-mint-soft p-1.5 text-forest hover:bg-forest hover:text-white transition"
                        >
                          <MapPin size={15} />
                        </button>
                      )}
                      <button
                        title="Copy login credentials as message"
                        onClick={() =>
                          openCredModal({
                            id: u.id,
                            full_name: u.full_name,
                            email: u.email,
                            password: sessionPasswords[u.id],
                            role: u.role,
                            staff_code: u.staff_code,
                            division: u.division,
                            zone: u.zone,
                          })
                        }
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-mint-soft hover:text-forest"
                      >
                        <Copy size={15} />
                      </button>
                      {canManageUsers && (
                        <>
                          <button
                            title="Edit user"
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
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#d6e2dc] bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-forest">
                      {rDef?.label || u.role.replaceAll("_", " ")}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        u.active
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-red-200 bg-red-50 text-red-700"
                      }`}
                    >
                      {u.active ? "Active" : "Disabled"}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-bold text-slate-700">
                      {count} reg.
                    </span>
                  </div>

                  {(canManageUsers || u.division || u.zone || parentUser || u.role === "divisional_head") && (
                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#edf2ef] bg-[#f8faf9] p-3 text-xs">
                      {canManageUsers && (() => {
                        const pwd = getVisiblePassword(u);
                        const isRevealed = showAllPasswords || revealedPwdIds.has(u.id);
                        return (
                          <div className="col-span-2 flex items-center justify-between gap-2 border-b border-[#e5ece8] pb-2 mb-0.5">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                Password
                              </span>
                              {pwd ? (
                                <span className="font-mono text-xs font-semibold text-slate-900">
                                  {isRevealed ? pwd : "••••••••"}
                                </span>
                              ) : (
                                <span className="text-[11px] italic text-slate-400">
                                  Not stored yet
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {pwd ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => toggleRevealPwd(u.id)}
                                    className="rounded-lg bg-white border border-[#dce4df] p-1.5 text-slate-600"
                                    title={isRevealed ? "Hide password" : "Show password"}
                                  >
                                    {isRevealed ? <EyeOff size={13} /> : <Eye size={13} />}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => copySinglePassword(u.id, pwd)}
                                    className="rounded-lg bg-white border border-[#dce4df] px-2 py-1 text-[11px] font-semibold text-forest"
                                  >
                                    {copiedPwdId === u.id ? "Copied" : "Copy"}
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCredModal({
                                      id: u.id,
                                      full_name: u.full_name,
                                      email: u.email,
                                      role: u.role,
                                      staff_code: u.staff_code,
                                      division: u.division,
                                      zone: u.zone,
                                    })
                                  }
                                  className="rounded-lg bg-mint-soft px-2 py-1 text-[11px] font-semibold text-forest"
                                >
                                  Set Password
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Division / Zone
                        </span>
                        <span className="font-medium text-slate-800">
                          {[u.division, u.zone].filter(Boolean).join(" · ") || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          {u.role === "divisional_head" ? "Zones & Team" : "Reports To"}
                        </span>
                        {u.role === "divisional_head" && isSuperAdmin ? (
                          <button
                            type="button"
                            onClick={() => {
                              setManageHead(u);
                              setNewZoneInput("");
                            }}
                            className="font-semibold text-forest hover:underline text-left"
                          >
                            {zonesForHead(u).length} zones · {subUsersForHead(u).length} users →
                          </button>
                        ) : (
                          <span className="font-medium text-slate-800">
                            {parentUser ? parentUser.full_name : "—"}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {!filteredUsers.length && (
              <div className="py-10 text-center text-sm text-slate-400">
                {loading ? "Loading users..." : "No users found."}
              </div>
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>ID / Name</th>
                  <th>Email</th>
                  {canManageUsers && <th>Password</th>}
                  <th>Role</th>
                  <th>Division / Zone</th>
                  <th>Reports To</th>
                  <th>Registered</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedUsers.map((u) => {
                  const rDef = roleMap.get(u.role);
                  const parentUser = u.parent_user_id ? userById.get(u.parent_user_id) : null;
                  const count = regCounts.get(u.id) || 0;
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="font-semibold text-slate-900">{u.full_name}</div>
                        {u.staff_code && (
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                            {u.staff_code}
                          </div>
                        )}
                      </td>
                      <td className="font-mono text-xs text-slate-600">
                        {u.email || "—"}
                      </td>
                      {canManageUsers && (() => {
                        const pwd = getVisiblePassword(u);
                        const isRevealed = showAllPasswords || revealedPwdIds.has(u.id);
                        return (
                          <td>
                            {pwd ? (
                              <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4df] bg-[#f8faf9] px-2 py-1">
                                <span className="font-mono text-xs font-semibold text-slate-800 select-all">
                                  {isRevealed ? pwd : "••••••••"}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleRevealPwd(u.id)}
                                  className="rounded p-0.5 text-slate-500 hover:text-forest"
                                  title={isRevealed ? "Hide password" : "Show password"}
                                >
                                  {isRevealed ? <EyeOff size={13} /> : <Eye size={13} />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copySinglePassword(u.id, pwd)}
                                  className="rounded p-0.5 text-slate-500 hover:text-forest"
                                  title="Copy password"
                                >
                                  {copiedPwdId === u.id ? (
                                    <Check size={13} className="text-emerald-600" />
                                  ) : (
                                    <Copy size={13} />
                                  )}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  openCredModal({
                                    id: u.id,
                                    full_name: u.full_name,
                                    email: u.email,
                                    role: u.role,
                                    staff_code: u.staff_code,
                                    division: u.division,
                                    zone: u.zone,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                                title="Set and save a visible password for this legacy account"
                              >
                                <KeyRound size={11} /> Set Password
                              </button>
                            )}
                          </td>
                        );
                      })()}
                      <td>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d6e2dc] bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-forest">
                          {rDef?.label || u.role.replaceAll("_", " ")}
                          {rDef && !rDef.isSystem && (
                            <span className="rounded bg-white/70 px-1 text-[9px] uppercase text-gold">
                              Custom
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="text-xs">
                        {u.division || u.zone ? (
                          <div>
                            <div className="font-semibold text-slate-800">
                              {u.division || "—"}
                            </div>
                            {u.zone && (
                              <div className="text-slate-500">Zone: {u.zone}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="text-xs text-slate-600">
                        {parentUser ? parentUser.full_name : "—"}
                      </td>
                      <td>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-bold text-slate-700">
                          {count}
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
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          {isSuperAdmin && u.role === "divisional_head" && (
                            <button
                              title="Manage Zones & Sub-Users"
                              onClick={() => {
                                setManageHead(u);
                                setNewZoneInput("");
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-mint-soft px-2 py-1 text-[11px] font-semibold text-forest hover:bg-forest hover:text-white transition"
                            >
                              <MapPin size={13} />
                              <span>
                                Zones ({zonesForHead(u).length}) & Users ({subUsersForHead(u).length})
                              </span>
                            </button>
                          )}
                          <button
                            title="Copy login credentials as message"
                            onClick={() =>
                              openCredModal({
                                id: u.id,
                                full_name: u.full_name,
                                email: u.email,
                                password: sessionPasswords[u.id],
                                role: u.role,
                                staff_code: u.staff_code,
                                division: u.division,
                                zone: u.zone,
                              })
                            }
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-mint-soft hover:text-forest"
                          >
                            <Copy size={15} />
                          </button>
                          {canManageUsers && (
                            <>
                              <button
                                title="Edit user, division/zone & permissions"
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
                {!filteredUsers.length && (
                  <tr>
                    <td
                      colSpan={canManageUsers ? 9 : 8}
                      className="py-10 text-center text-sm text-slate-400"
                    >
                      {loading ? "Loading users..." : "No users found."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <TablePagination
            page={usersPage}
            pageSize={usersPageSize}
            totalItems={filteredUsers.length}
            onPageChange={setUsersPage}
            onPageSizeChange={setUsersPageSize}
          />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="card p-4 lg:col-span-4 space-y-3 max-h-[640px] overflow-y-auto">
            <div className="flex items-center justify-between px-2 pt-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Roles ({rolesList.length})
              </span>
              {canManageUsers && (
                <button
                  type="button"
                  onClick={openCreateRoleModal}
                  className="inline-flex items-center gap-1 rounded-full bg-mint-soft px-2.5 py-1 text-[11px] font-bold text-forest hover:bg-emerald-100"
                >
                  <Plus size={12} /> Custom Role
                </button>
              )}
            </div>

            {customRoles.length > 0 && (
              <div className="space-y-1.5">
                <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-gold">
                  Custom Roles
                </div>
                {customRoles.map((r) => (
                  <button
                    key={r.value}
                    onClick={() => setSelectedRole(r.value)}
                    className={`w-full rounded-xl px-3.5 py-2.5 text-left transition ${
                      selectedRole === r.value
                        ? "bg-forest text-white shadow-sm"
                        : "hover:bg-mint-soft text-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{r.label}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                          selectedRole === r.value
                            ? "bg-white/20 text-white"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        Custom
                      </span>
                    </div>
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
            )}

            <div className="space-y-1.5">
              <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                System Roles
              </div>
              {systemRoles.map((r) => (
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
          </div>

          <div className="card p-6 lg:col-span-8 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">
                    {selectedRoleDef.label}
                  </h2>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                    {selectedRole}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {selectedRole === "super_admin"
                    ? "Super Admin always retains full access across all modules."
                    : "Customize role name, description, and module access for users assigned this role."}
                </p>
              </div>
              {canManageUsers && selectedRole !== "super_admin" && (
                <div className="flex flex-wrap gap-2">
                  {!selectedRoleDef.isSystem && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={deleteCustomRole}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      <Trash2 size={13} /> Delete role
                    </button>
                  )}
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
                    {saving ? "Saving..." : "Save role"}
                  </button>
                </div>
              )}
            </div>

            {canManageUsers && selectedRole !== "super_admin" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Role Display Name
                  <input
                    className="input mt-1.5"
                    value={editRoleName}
                    onChange={(e) => setEditRoleName(e.target.value)}
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Role Description
                  <input
                    className="input mt-1.5"
                    value={editRoleDesc}
                    onChange={(e) => setEditRoleDesc(e.target.value)}
                  />
                </label>
              </div>
            )}

            {/* Mobile Cards for Role Permissions */}
            <div className="md:hidden divide-y divide-[#eef2ef] rounded-xl border border-[#e3eae6]">
              {PERMISSION_MODULES.map((m) => (
                <div key={m.key} className="p-3.5 space-y-2.5">
                  <div className="font-bold text-xs text-slate-900">{m.label}</div>
                  <div className="grid grid-cols-3 gap-2">
                    {PERMISSION_ACTIONS.map((a) => {
                      const checked = Boolean(roleMatrix[m.key]?.[a.key]);
                      return (
                        <label
                          key={a.key}
                          className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition ${
                            !canManageUsers || selectedRole === "super_admin"
                              ? "opacity-60 cursor-not-allowed border-slate-200 bg-slate-50 text-slate-500"
                              : checked
                              ? "border-emerald-300 bg-mint-soft text-forest cursor-pointer"
                              : "border-[#dce4df] bg-white text-slate-600 cursor-pointer"
                          }`}
                        >
                          <span>{a.label}</span>
                          <input
                            type="checkbox"
                            disabled={!canManageUsers || selectedRole === "super_admin"}
                            checked={checked}
                            onChange={() => toggleRolePerm(m.key, a.key)}
                            className="h-3.5 w-3.5 rounded border-slate-300 accent-forest"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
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
                            disabled={!canManageUsers || selectedRole === "super_admin"}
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

      {/* Create Custom Role Modal */}
      {roleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={createCustomRole}
            className="card my-auto flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Create Custom Role
                </h2>
                <p className="text-xs text-slate-500">
                  Define a new named role and choose starter permissions
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <label className="block text-xs font-semibold text-slate-700">
                Role Name <span className="text-red-500">*</span>
                <input
                  className="input mt-1.5"
                  required
                  value={newRoleName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewRoleName(val);
                    if (!newRoleSlugEdited) setNewRoleSlug(slugifyRoleName(val));
                  }}
                  placeholder="e.g. Media & Publicity Lead"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Role Key (identifier)
                <input
                  className="input mt-1.5 font-mono"
                  required
                  value={newRoleSlug}
                  onChange={(e) => {
                    setNewRoleSlugEdited(true);
                    setNewRoleSlug(slugifyRoleName(e.target.value));
                  }}
                  placeholder="media_publicity_lead"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Description
                <input
                  className="input mt-1.5"
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="Short summary of responsibilities"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Copy Starter Permissions From
                <select
                  className="input mt-1.5"
                  value={copyFromRole}
                  onChange={(e) => setCopyFromRole(e.target.value as Role)}
                >
                  {rolesList.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex shrink-0 justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setRoleModalOpen(false)}
              >
                Cancel
              </button>
              <button disabled={saving} className="btn">
                {saving ? "Creating..." : "Create Role"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit User Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveUser}
            className="card w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {modalMode === "create"
                    ? "Add new user"
                    : `Edit user: ${formName}`}
                </h2>
                <p className="text-xs text-slate-500">
                  Configure login credentials, division/zone hierarchy, duties &
                  permissions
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
                    placeholder="e.g. Abdul Rahman"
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
                    {customRoles.length > 0 && (
                      <optgroup label="Custom Roles">
                        {customRoles.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="System Roles">
                      {systemRoles.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>

                {isSuperAdmin && formRole !== "super_admin" && (
                  <label className="block text-xs font-semibold text-slate-700">
                    Camp Campus Assignment
                    <select
                      className="input mt-1.5"
                      value={formCampMode}
                      onChange={(e) =>
                        setFormCampMode(
                          e.target.value as "boys" | "girls" | "girls_view_boys"
                        )
                      }
                    >
                      <option value="boys">Boys Camp Only</option>
                      <option value="girls">Girls Camp Only (No Boys Access)</option>
                      <option value="girls_view_boys">
                        Girls Camp Full + Boys Camp View-Only (Sub-Admin)
                      </option>
                    </select>
                  </label>
                )}

                <label className="block text-xs font-semibold text-slate-700">
                  Staff / ID Code (optional)
                  <input
                    className="input mt-1.5 font-mono"
                    value={formStaffCode}
                    onChange={(e) => setFormStaffCode(e.target.value)}
                    placeholder="e.g. TGI308 or SUB-01"
                  />
                </label>

                {formRole === "sub_user" && (
                  <label className="block text-xs font-semibold text-slate-700">
                    Under Divisional Head (Parent)
                    <select
                      className="input mt-1.5"
                      value={formParentId}
                      onChange={(e) => handleParentHeadChange(e.target.value)}
                    >
                      <option value="">Select Divisional Head…</option>
                      {divisionalHeads.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.full_name}
                          {h.division ? ` — ${h.division}` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="block text-xs font-semibold text-slate-700">
                  Division
                  <input
                    list="division-suggestions"
                    className="input mt-1.5"
                    value={formDivision}
                    onChange={(e) => setFormDivision(e.target.value)}
                    placeholder="e.g. Katihar Division"
                  />
                  <datalist id="division-suggestions">
                    {uniqueDivisions.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Zone (for Zone Sub-Users; multiple can share a zone)
                  <input
                    list="zone-suggestions"
                    className="input mt-1.5"
                    value={formZone}
                    onChange={(e) => setFormZone(e.target.value)}
                    placeholder="Select or type a zone name"
                  />
                  <datalist id="zone-suggestions">
                    {matchingZonesForForm.map((z) => (
                      <option key={z} value={z} />
                    ))}
                  </datalist>
                  {matchingZonesForForm.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {matchingZonesForForm.map((z) => (
                        <button
                          key={z}
                          type="button"
                          onClick={() => setFormZone(z)}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                            formZone === z
                              ? "border-forest bg-forest text-white"
                              : "border-[#d6e2dc] bg-mint-soft text-forest hover:border-forest"
                          }`}
                        >
                          {z}
                        </button>
                      ))}
                    </div>
                  )}
                </label>
              </div>

              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formActive}
                    onChange={(e) => setFormActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-forest"
                  />
                  Account active (uncheck to suspend access)
                </label>

                {formRole !== "super_admin" && (
                  <label className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(formPerms.schedule?.view)}
                      onChange={() => toggleUserPerm("schedule", "view")}
                      className="h-4 w-4 rounded border-slate-300 accent-forest"
                    />
                    Can see all Programme Schedules
                  </label>
                )}
              </div>

              {/* Linked Staff Duties Section */}
              <div className="rounded-xl border border-[#e3eae6] bg-[#f9fbfa] p-4 space-y-3">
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
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Module permissions
                    </h3>
                    <p className="text-xs text-slate-500">
                      Customize granular capabilities for this user
                    </p>
                  </div>
                  {formRole !== "super_admin" && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAllModulesPermsForUser(true)}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        Grant All
                      </button>
                      <button
                        type="button"
                        onClick={() => setAllModulesPermsForUser(false)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                      >
                        Clear All
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFormPerms(resolvePermissions(formRole, roleTemplates))
                        }
                        className="rounded-lg border border-[#d6e2dc] bg-mint-soft px-2.5 py-1 text-[11px] font-semibold text-forest hover:bg-emerald-100"
                      >
                        Role Defaults
                      </button>
                    </div>
                  )}
                </div>

                {/* Mobile Permission Cards (Zero Horizontal Scroll) */}
                <div className="md:hidden divide-y divide-[#edf2ef] rounded-2xl border border-[#e3eae6] bg-white overflow-hidden">
                  {PERMISSION_MODULES.map((m) => {
                    const allChecked = PERMISSION_ACTIONS.every((a) =>
                      Boolean(formPerms[m.key]?.[a.key])
                    );
                    return (
                      <div key={m.key} className="p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-xs text-slate-900">
                            {m.label}
                          </span>
                          {formRole !== "super_admin" && (
                            <button
                              type="button"
                              onClick={() => toggleAllModulePermsForUser(m.key)}
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                                allChecked
                                  ? "bg-forest text-white"
                                  : "bg-[#f2f6f4] text-slate-600 hover:bg-mint-soft hover:text-forest"
                              }`}
                            >
                              {allChecked ? "All ✓" : "Select All"}
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {PERMISSION_ACTIONS.map((a) => {
                            const checked = Boolean(formPerms[m.key]?.[a.key]);
                            return (
                              <label
                                key={a.key}
                                className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition ${
                                  formRole === "super_admin"
                                    ? "opacity-60 cursor-not-allowed border-slate-200 bg-slate-50 text-slate-500"
                                    : checked
                                    ? "border-emerald-300 bg-mint-soft text-forest cursor-pointer"
                                    : "border-[#dce4df] bg-[#fafcfb] text-slate-600 cursor-pointer"
                                }`}
                              >
                                <span>{a.label}</span>
                                <input
                                  type="checkbox"
                                  disabled={formRole === "super_admin"}
                                  checked={checked}
                                  onChange={() => toggleUserPerm(m.key, a.key)}
                                  className="h-3.5 w-3.5 rounded border-slate-300 accent-forest"
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table with Comfortable Toggle Pills */}
                <div className="hidden md:block overflow-x-auto rounded-xl border border-[#e3eae6]">
                  <table className="table w-full">
                    <thead>
                      <tr>
                        <th>Module</th>
                        {PERMISSION_ACTIONS.map((a) => (
                          <th key={a.key} className="text-center">
                            {a.label}
                          </th>
                        ))}
                        {formRole !== "super_admin" && (
                          <th className="text-right">Row</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {PERMISSION_MODULES.map((m) => {
                        const allChecked = PERMISSION_ACTIONS.every((a) =>
                          Boolean(formPerms[m.key]?.[a.key])
                        );
                        return (
                          <tr key={m.key}>
                            <td className="font-semibold text-slate-800">{m.label}</td>
                            {PERMISSION_ACTIONS.map((a) => {
                              const checked = Boolean(formPerms[m.key]?.[a.key]);
                              return (
                                <td key={a.key} className="text-center">
                                  <label
                                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                                      formRole === "super_admin"
                                        ? "opacity-60 cursor-not-allowed border-slate-200 bg-slate-50"
                                        : checked
                                        ? "border-emerald-300 bg-mint-soft cursor-pointer"
                                        : "border-transparent hover:border-slate-200 hover:bg-slate-50 cursor-pointer"
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      disabled={formRole === "super_admin"}
                                      checked={checked}
                                      onChange={() => toggleUserPerm(m.key, a.key)}
                                      className="h-4 w-4 rounded border-slate-300 accent-forest cursor-pointer"
                                    />
                                  </label>
                                </td>
                              );
                            })}
                            {formRole !== "super_admin" && (
                              <td className="text-right">
                                <button
                                  type="button"
                                  onClick={() => toggleAllModulePermsForUser(m.key)}
                                  className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                                    allChecked
                                      ? "bg-forest text-white"
                                      : "bg-slate-100 text-slate-600 hover:bg-mint-soft hover:text-forest"
                                  }`}
                                >
                                  {allChecked ? "All ✓" : "All"}
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <div>
                {modalMode === "edit" && editingId && formRole === "divisional_head" && (
                  <button
                    type="button"
                    className="btn-secondary text-xs"
                    onClick={() => {
                      const target = userById.get(editingId);
                      if (target) {
                        setModalMode(null);
                        setManageHead(target);
                        setNewZoneInput("");
                      }
                    }}
                  >
                    <MapPin size={14} /> Manage Zones & Sub-Users
                  </button>
                )}
              </div>
              <div className="flex gap-2.5">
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
            </div>
          </form>
        </div>
      )}

      {/* Credentials Share / Copy Message Modal */}
      {credModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <div className="card my-auto flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  Share Login Details
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  Credentials for {credModal.full_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCredModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="rounded-2xl border border-[#dce4df] bg-[#f8faf9] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <KeyRound size={14} className="text-forest" />
                    Password for Message
                  </label>
                  {canManageUsers && serverApiReady && credModal.id && (
                    <button
                      type="button"
                      onClick={generateRandomCredPassword}
                      className="text-[11px] font-semibold text-forest hover:underline"
                    >
                      Generate Random
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={credPasswordInput}
                    onChange={(e) => handleCredPasswordInputChange(e.target.value)}
                    placeholder="Type existing password or set a new one..."
                    className="input w-full sm:w-auto sm:flex-1 py-1.5 font-mono text-xs"
                  />
                  {canManageUsers && serverApiReady && credModal.id && (
                    <button
                      type="button"
                      disabled={savingCredPwd || credPasswordInput.trim().length < 6}
                      onClick={applyPasswordToAccount}
                      className="btn py-1.5 px-3 text-xs whitespace-nowrap"
                      title="Save this password directly to the user's login account"
                    >
                      {savingCredPwd ? "Updating…" : "Set & Apply"}
                    </button>
                  )}
                </div>

                {!credPasswordInput.trim() && (
                  <p className="text-[11px] text-amber-800">
                    Existing passwords are encrypted in Auth. Type the password above to include it in the message, or click <strong>Generate Random</strong> + <strong>Set &amp; Apply</strong> to reset it immediately.
                  </p>
                )}

                {credPwdNotice && (
                  <div
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                      credPwdNotice.type === "ok"
                        ? "bg-emerald-100 text-emerald-900"
                        : "bg-red-100 text-red-800"
                    }`}
                  >
                    {credPwdNotice.text}
                  </div>
                )}
              </div>

              <p className="text-xs text-slate-500">
                Copy this formatted message to send via WhatsApp, SMS, or email (you can
                edit the text before copying).
              </p>
              <textarea
                rows={11}
                value={credMessage}
                onChange={(e) => setCredMessage(e.target.value)}
                className="input font-mono text-xs leading-relaxed"
              />
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(credMessage)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary text-xs"
              >
                <MessageSquareShare size={14} /> Send via WhatsApp
              </a>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  onClick={() => setCredModal(null)}
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={copyCredentialMessage}
                  className="btn text-xs"
                >
                  {copiedCred ? <Check size={14} /> : <Copy size={14} />}
                  {copiedCred ? "Copied!" : "Copy Message"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manage Zones & Sub-Users inside Divisional Head Modal */}
      {manageHead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  Divisional Head Manager
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  {manageHead.full_name}
                </h2>
                <p className="text-xs text-slate-500">
                  Division:{" "}
                  <span className="font-semibold text-slate-700">
                    {manageHead.division || "Unassigned (edit profile to set division)"}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManageHead(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Zones Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Zones ({zonesForHead(manageHead).length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Add zones under this division so sub-users can be assigned directly.
                    </p>
                  </div>
                </div>

                <form onSubmit={addZoneForHead} className="flex flex-wrap sm:flex-nowrap gap-2">
                  <input
                    className="input w-full sm:min-w-0 sm:flex-1 text-sm"
                    placeholder="Enter zone name (e.g. North Zone)"
                    value={newZoneInput}
                    onChange={(e) => setNewZoneInput(e.target.value)}
                  />
                  <button
                    type="submit"
                    disabled={savingZone || !newZoneInput.trim()}
                    className="btn text-xs shrink-0"
                  >
                    <Plus size={14} /> {savingZone ? "Adding..." : "Add Zone"}
                  </button>
                </form>

                {zonesForHead(manageHead).length > 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {zonesForHead(manageHead).map((z) => {
                      const zoneUsers = subUsersForHead(manageHead).filter(
                        (u) => u.zone === z.zone_name
                      );
                      return (
                        <div
                          key={z.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#e3eae6] bg-[#f8faf9] px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-slate-900 truncate">
                              {z.zone_name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {zoneUsers.length} sub-user{zoneUsers.length === 1 ? "" : "s"}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              title={`Add sub-user in ${z.zone_name}`}
                              disabled={!serverApiReady}
                              onClick={() =>
                                openCreate("sub_user", {
                                  parentId: manageHead.id,
                                  division: manageHead.division || z.division,
                                  zone: z.zone_name,
                                })
                              }
                              className="rounded-lg bg-white border border-[#d6e2dc] px-2 py-1 text-[11px] font-semibold text-forest hover:bg-mint-soft disabled:opacity-50"
                            >
                              + User
                            </button>
                            <button
                              type="button"
                              title="Remove zone"
                              onClick={() => deleteZone(z.id, z.zone_name)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                    No zones added yet for this Divisional Head.
                  </div>
                )}
              </div>

              {/* Sub-Users Section */}
              <div className="space-y-3 border-t border-slate-100 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Sub-Users ({subUsersForHead(manageHead).length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Zone coordinators reporting to {manageHead.full_name}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!serverApiReady}
                    onClick={() =>
                      openCreate("sub_user", {
                        parentId: manageHead.id,
                        division: manageHead.division || "",
                      })
                    }
                    className="btn text-xs"
                  >
                    <UserPlus size={14} /> Add Sub-User
                  </button>
                </div>

                {subUsersForHead(manageHead).length > 0 ? (
                  <div className="divide-y divide-[#eef2ef] rounded-xl border border-[#e3eae6]">
                    {subUsersForHead(manageHead).map((su) => (
                      <div
                        key={su.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900">
                            {su.full_name}
                          </div>
                          <div className="text-xs text-slate-500">
                            <span className="font-mono">{su.email}</span>
                            {su.zone && (
                              <span className="ml-2 rounded-full bg-mint-soft px-2 py-0.5 text-[11px] font-semibold text-forest">
                                {su.zone}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                            {regCounts.get(su.id) || 0} reg.
                          </span>
                          <button
                            type="button"
                            title="Copy login credentials"
                            onClick={() =>
                              openCredModal({
                                id: su.id,
                                full_name: su.full_name,
                                email: su.email,
                                password: sessionPasswords[su.id],
                                role: su.role,
                                staff_code: su.staff_code,
                                division: su.division,
                                zone: su.zone,
                              })
                            }
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-mint-soft hover:text-forest"
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            type="button"
                            title="Edit sub-user"
                            onClick={() => openEdit(su)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                          >
                            <Pencil size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                    No sub-users assigned under {manageHead.full_name} yet.
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 bg-[#f9fbfa] px-6 py-3.5">
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => setManageHead(null)}
              >
                Close
              </button>
            </div>
          </div>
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
