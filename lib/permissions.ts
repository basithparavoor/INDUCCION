import type { Role } from "./types";

export type ModuleKey =
  | "dashboard"
  | "my_schedule"
  | "students"
  | "counter"
  | "attendance"
  | "teams"
  | "schedule"
  | "staff"
  | "divisions"
  | "exams"
  | "campuses"
  | "dormitories"
  | "medical"
  | "reports"
  | "users"
  | "logs";

export type ActionKey = "view" | "create" | "edit" | "delete" | "export";

export type ModulePermission = Record<ActionKey, boolean>;
export type PermissionMatrix = Record<ModuleKey, ModulePermission>;
export type PartialPermissionMatrix = Partial<Record<ModuleKey, Partial<ModulePermission>>>;

export type RoleDefinition = {
  value: Role;
  label: string;
  description: string;
  isSystem: boolean;
};

export const ALL_ROLES: RoleDefinition[] = [
  { value: "super_admin", label: "Super Admin", description: "Full system, user, role & data control", isSystem: true },
  { value: "girls_sub_admin", label: "Girls Sub-Admin", description: "Full control of Girls Camp & read-only view of Boys Camp", isSystem: true },
  { value: "camp_director", label: "Camp Director", description: "Full camp operations & audit visibility", isSystem: true },
  { value: "joint_director", label: "Joint Director", description: "View all division, zone, head & sub-user registration counts", isSystem: true },
  { value: "hr_assistant", label: "HR Assistant", description: "View & export students, divisions, staff duties, teams & attendance", isSystem: true },
  { value: "camp_coordinator", label: "Camp Coordinator", description: "Manage students, teams, schedule & staff", isSystem: true },
  { value: "divisional_head", label: "Divisional Head", description: "Register students in their division/zones & track sub-users", isSystem: true },
  { value: "sub_user", label: "Zone Sub-User", description: "Register and manage students in assigned zone", isSystem: true },
  { value: "registration", label: "Registration Counter", description: "Camp arrival counter: mark arrived, edit details & collect fee", isSystem: true },
  { value: "academic", label: "Academic", description: "Programme schedule, sessions & exam administration", isSystem: true },
  { value: "invigilator", label: "Exam Invigilator", description: "Exam hall attendance & hall verification for assigned halls", isSystem: true },
  { value: "viva_desk", label: "Viva Desk", description: "Viva desk account for two judges to enter student viva marks", isSystem: true },
  { value: "teacher", label: "Teacher", description: "Teach assigned team/joint classes & take attendance on attendance-required sessions", isSystem: true },
  { value: "volunteer_coordinator", label: "Volunteer Coordinator", description: "Teams & volunteer allocation", isSystem: true },
  { value: "team_mentor", label: "Team Mentor", description: "Student roster & attendance marking", isSystem: true },
  { value: "department_supervisor", label: "Department Supervisor", description: "Department tasks & attendance marking", isSystem: true },
  { value: "finance", label: "Finance", description: "Operational & financial reporting", isSystem: true },
  { value: "medical", label: "Medical", description: "Read camp & student emergency contacts", isSystem: true },
  { value: "accommodation", label: "Accommodation", description: "Read student & team allocation", isSystem: true },
  { value: "dining", label: "Dining", description: "Read student & headcount records", isSystem: true },
  { value: "viewer", label: "Viewer", description: "Read-only operational visibility", isSystem: true },
];

export const PERMISSION_MODULES: { key: ModuleKey; label: string }[] = [
  { key: "dashboard", label: "Dashboard" },
  { key: "my_schedule", label: "My Duties & Classes" },
  { key: "students", label: "Students" },
  { key: "counter", label: "Arrival & Fee Counter" },
  { key: "divisions", label: "Divisions & Zones" },
  { key: "attendance", label: "Attendance" },
  { key: "teams", label: "Teams & Volunteers" },
  { key: "schedule", label: "Programme" },
  { key: "exams", label: "Final Exams & Viva" },
  { key: "campuses", label: "TGCIS Campuses" },
  { key: "dormitories", label: "Dormitories & Seats" },
  { key: "medical", label: "Sick Bay & Health" },
  { key: "staff", label: "Staff & Duties" },
  { key: "reports", label: "Reports" },
  { key: "users", label: "Users & Roles" },
  { key: "logs", label: "Activity & Audit Logs" },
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
    my_schedule: full(),
    students: full(),
    counter: full(),
    divisions: full(),
    attendance: full(),
    teams: full(),
    schedule: full(),
    exams: full(),
    campuses: full(),
    dormitories: full(),
    medical: full(),
    staff: full(),
    reports: full(),
    users: full(),
    logs: full(),
  };
}

export function getDefaultRolePermissions(role: Role): PermissionMatrix {
  if (role === "super_admin") return buildAllPermissions();

  const base: PermissionMatrix = {
    dashboard: readOnly(false),
    my_schedule: readOnly(true),
    students: readOnly(true),
    counter: none(),
    divisions: none(),
    attendance: readOnly(true),
    teams: readOnly(true),
    schedule: readOnly(true),
    exams: none(),
    campuses: none(),
    dormitories: none(),
    medical: readOnly(true),
    staff: readOnly(true),
    reports: readOnly(true),
    users: none(),
    logs: none(),
  };

  switch (role) {
    case "girls_sub_admin":
      return buildAllPermissions();
    case "camp_director":
      return {
        ...base,
        my_schedule: full(),
        students: full(),
        counter: full(),
        divisions: full(),
        attendance: full(),
        teams: full(),
        schedule: full(),
        exams: full(),
        campuses: full(),
        dormitories: full(),
        medical: full(),
        staff: full(),
        users: readOnly(false),
        logs: readOnly(true),
      };
    case "joint_director":
      return {
        ...base,
        dashboard: readOnly(true),
        divisions: readOnly(true),
        campuses: readOnly(true),
        logs: readOnly(true),
      };
    case "hr_assistant":
      return {
        ...base,
        dashboard: readOnly(true),
        divisions: readOnly(true),
        campuses: readOnly(true),
        logs: readOnly(true),
      };
    case "camp_coordinator":
      return {
        ...base,
        my_schedule: full(),
        students: full(),
        counter: full(),
        divisions: full(),
        attendance: full(),
        teams: full(),
        schedule: full(),
        exams: full(),
        campuses: full(),
        dormitories: full(),
        medical: full(),
        staff: full(),
        logs: readOnly(true),
      };
    case "divisional_head":
      return {
        dashboard: readOnly(false),
        my_schedule: none(),
        students: full(),
        counter: none(),
        divisions: readOnly(true),
        attendance: none(),
        teams: none(),
        schedule: none(),
        exams: none(),
        campuses: none(),
        dormitories: none(),
        medical: none(),
        staff: none(),
        reports: readOnly(true),
        users: none(),
        logs: none(),
      };
    case "sub_user":
      return {
        dashboard: readOnly(false),
        my_schedule: none(),
        students: full(),
        counter: none(),
        divisions: readOnly(true),
        attendance: none(),
        teams: none(),
        schedule: none(),
        exams: none(),
        campuses: none(),
        dormitories: none(),
        medical: none(),
        staff: none(),
        reports: readOnly(true),
        users: none(),
        logs: none(),
      };
    case "registration":
      return {
        ...base,
        students: { view: true, create: true, edit: true, delete: false, export: true },
        counter: { view: true, create: true, edit: true, delete: false, export: true },
        attendance: { view: true, create: true, edit: true, delete: false, export: true },
        teams: readOnly(false),
      };
    case "academic":
      return {
        ...base,
        schedule: full(),
        exams: full(),
        campuses: full(),
        attendance: { view: true, create: true, edit: true, delete: false, export: true },
      };
    case "invigilator":
      return {
        ...base,
        dashboard: readOnly(false),
        my_schedule: readOnly(true),
        students: none(),
        attendance: none(),
        teams: none(),
        schedule: none(),
        medical: none(),
        staff: none(),
        reports: none(),
        exams: { view: true, create: false, edit: true, delete: false, export: true },
      };
    case "viva_desk":
      return {
        ...base,
        students: readOnly(false),
        exams: { view: true, create: false, edit: true, delete: false, export: true },
      };
    case "teacher":
      return {
        ...base,
        dashboard: readOnly(false),
        my_schedule: readOnly(true),
        students: none(),
        attendance: { view: true, create: true, edit: true, delete: false, export: true },
        teams: none(),
        schedule: none(),
        medical: none(),
        staff: none(),
        reports: none(),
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
        medical: { view: true, create: true, edit: true, delete: false, export: true },
      };
    case "medical":
      return {
        ...base,
        students: readOnly(true),
        medical: { view: true, create: true, edit: true, delete: false, export: true },
      };
    case "department_supervisor":
      return {
        ...base,
        attendance: { view: true, create: true, edit: true, delete: false, export: true },
      };
    case "accommodation":
      return {
        ...base,
        students: readOnly(true),
        dormitories: { view: true, create: true, edit: true, delete: false, export: true },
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
  const safeRole = (role || "viewer") as Role;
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

export function slugifyRoleName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function mergeRolesList(
  dbRows: { role: string; display_name?: string | null; description?: string | null; is_system?: boolean }[]
): RoleDefinition[] {
  const map = new Map<string, RoleDefinition>();
  ALL_ROLES.forEach((r) => map.set(r.value, { ...r }));
  dbRows.forEach((row) => {
    const existing = map.get(row.role);
    if (existing) {
      map.set(row.role, {
        ...existing,
        label: row.display_name || existing.label,
        description: row.description || existing.description,
      });
    } else {
      map.set(row.role, {
        value: row.role,
        label: row.display_name || row.role.replaceAll("_", " "),
        description: row.description || "Custom camp role",
        isSystem: Boolean(row.is_system),
      });
    }
  });
  return Array.from(map.values());
}

function normText(v: string | null | undefined): string {
  return (v || "").trim().toLowerCase();
}

export function isDivisionOrZoneRole(role?: string | null): boolean {
  return role === "divisional_head" || role === "sub_user";
}

export function studentBelongsToUserScope(
  student: {
    division?: string | null;
    zone?: string | null;
    registered_by?: string | null;
  },
  user:
    | {
        id?: string | null;
        role?: string | null;
        division?: string | null;
        zone?: string | null;
      }
    | null
    | undefined,
  subUserIds?: Set<string>
): boolean {
  if (!user || !isDivisionOrZoneRole(user.role)) return true;

  if (user.role === "divisional_head") {
    if (user.id && student.registered_by === user.id) return true;
    if (subUserIds && student.registered_by && subUserIds.has(student.registered_by)) {
      return true;
    }
    const uDiv = normText(user.division);
    const sDiv = normText(student.division);
    return Boolean(uDiv && sDiv && uDiv === sDiv);
  }

  if (user.role === "sub_user") {
    if (user.id && student.registered_by === user.id) return true;
    const uZone = normText(user.zone);
    const sZone = normText(student.zone);
    if (!uZone || !sZone || uZone !== sZone) return false;
    const uDiv = normText(user.division);
    const sDiv = normText(student.division);
    return !uDiv || !sDiv || uDiv === sDiv;
  }

  return true;
}

export function buildAnalyticsFromStudents(
  rows: {
    division?: string | null;
    zone?: string | null;
    registered_by?: string | null;
    status?: string | null;
  }[]
) {
  const map = new Map<
    string,
    {
      division: string;
      zone: string;
      registered_by: string | null;
      status: string;
      total: number;
    }
  >();

  for (const r of rows) {
    const div = (r.division || "").trim() || "Unassigned";
    const zone = (r.zone || "").trim() || "Unassigned";
    const reg = r.registered_by || null;
    const status = (r.status || "pending").toLowerCase();
    const key = `${div}|||${zone}|||${reg || ""}|||${status}`;
    const prev = map.get(key);
    if (prev) {
      prev.total += 1;
    } else {
      map.set(key, {
        division: div,
        zone,
        registered_by: reg,
        status,
        total: 1,
      });
    }
  }

  return Array.from(map.values());
}
