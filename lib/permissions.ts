import type { Role } from "./types";

export type ModuleKey =
  | "dashboard"
  | "students"
  | "attendance"
  | "teams"
  | "schedule"
  | "staff"
  | "inventory"
  | "reports"
  | "users";

export type ActionKey = "view" | "create" | "edit" | "delete" | "export";

export type ModulePermission = Record<ActionKey, boolean>;
export type PermissionMatrix = Record<ModuleKey, ModulePermission>;
export type PartialPermissionMatrix = Partial<Record<ModuleKey, Partial<ModulePermission>>>;

export const ALL_ROLES: { value: Role; label: string; description: string }[] = [
  { value: "super_admin", label: "Super Admin", description: "Full system, user, role & data control" },
  { value: "camp_director", label: "Camp Director", description: "Full camp operations & audit visibility" },
  { value: "camp_coordinator", label: "Camp Coordinator", description: "Manage students, teams, schedule, staff & inventory" },
  { value: "registration", label: "Registration", description: "Student intake & attendance desk" },
  { value: "academic", label: "Academic", description: "Programme schedule & sessions" },
  { value: "volunteer_coordinator", label: "Volunteer Coordinator", description: "Teams & volunteer allocation" },
  { value: "team_mentor", label: "Team Mentor", description: "Student roster & attendance marking" },
  { value: "department_supervisor", label: "Department Supervisor", description: "Inventory & attendance marking" },
  { value: "finance", label: "Finance", description: "Operational & procurement reporting" },
  { value: "medical", label: "Medical", description: "Read camp & student emergency contacts" },
  { value: "accommodation", label: "Accommodation", description: "Read student & inventory allocation" },
  { value: "dining", label: "Dining", description: "Read student & headcount records" },
  { value: "viewer", label: "Viewer", description: "Read-only operational visibility" },
];

export const PERMISSION_MODULES: { key: ModuleKey; label: string }[] = [
  { key: "dashboard", label: "Dashboard" },
  { key: "students", label: "Students" },
  { key: "attendance", label: "Attendance" },
  { key: "teams", label: "Teams & Volunteers" },
  { key: "schedule", label: "Programme" },
  { key: "staff", label: "Staff & Duties" },
  { key: "inventory", label: "Inventory" },
  { key: "reports", label: "Reports" },
  { key: "users", label: "Users & Roles" },
];

export const PERMISSION_ACTIONS: { key: ActionKey; label: string }[] = [
  { key: "view", label: "View" },
  { key: "create", label: "Add" },
  { key: "edit", label: "Edit" },
  { key: "delete", label: "Delete" },
  { key: "export", label: "Export" },
];

const full = (): ModulePermission => ({
  view: true,
  create: true,
  edit: true,
  delete: true,
  export: true,
});

const readOnly = (canExport = true): ModulePermission => ({
  view: true,
  create: false,
  edit: false,
  delete: false,
  export: canExport,
});

const none = (): ModulePermission => ({
  view: false,
  create: false,
  edit: false,
  delete: false,
  export: false,
});

export function buildAllPermissions(): PermissionMatrix {
  return {
    dashboard: full(),
    students: full(),
    attendance: full(),
    teams: full(),
    schedule: full(),
    staff: full(),
    inventory: full(),
    reports: full(),
    users: full(),
  };
}

export function getDefaultRolePermissions(role: Role): PermissionMatrix {
  if (role === "super_admin") return buildAllPermissions();

  const base: PermissionMatrix = {
    dashboard: readOnly(false),
    students: readOnly(true),
    attendance: readOnly(true),
    teams: readOnly(true),
    schedule: readOnly(true),
    staff: readOnly(true),
    inventory: readOnly(true),
    reports: readOnly(true),
    users: none(),
  };

  switch (role) {
    case "camp_director":
      return {
        ...base,
        students: full(),
        attendance: full(),
        teams: full(),
        schedule: full(),
        staff: full(),
        inventory: full(),
        users: readOnly(false),
      };
    case "camp_coordinator":
      return {
        ...base,
        students: full(),
        attendance: full(),
        teams: full(),
        schedule: full(),
        staff: full(),
        inventory: full(),
      };
    case "registration":
      return {
        ...base,
        students: full(),
        attendance: { view: true, create: true, edit: true, delete: false, export: true },
      };
    case "academic":
      return {
        ...base,
        schedule: full(),
      };
    case "volunteer_coordinator":
      return {
        ...base,
        teams: full(),
      };
    case "team_mentor":
      return {
        ...base,
        attendance: { view: true, create: true, edit: true, delete: false, export: true },
      };
    case "department_supervisor":
      return {
        ...base,
        attendance: { view: true, create: true, edit: true, delete: false, export: true },
        inventory: full(),
      };
    default:
      return base;
  }
}

export function resolvePermissions(
  role: Role | string | undefined,
  roleTemplates: Record<string, PartialPermissionMatrix> = {},
  userOverrides: PartialPermissionMatrix | null | undefined = null
): PermissionMatrix {
  const safeRole = (ALL_ROLES.some((r) => r.value === role) ? role : "viewer") as Role;
  if (safeRole === "super_admin") return buildAllPermissions();

  const defaults = getDefaultRolePermissions(safeRole);
  const roleTpl = roleTemplates[safeRole] || {};
  const overrides = userOverrides || {};

  const result = {} as PermissionMatrix;
  for (const mod of PERMISSION_MODULES) {
    result[mod.key] = {
      ...defaults[mod.key],
      ...(roleTpl[mod.key] || {}),
      ...(overrides[mod.key] || {}),
    };
  }
  return result;
}
