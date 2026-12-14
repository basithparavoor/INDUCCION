export type SystemRole =
  | "super_admin"
  | "camp_director"
  | "camp_coordinator"
  | "registration"
  | "finance"
  | "academic"
  | "team_mentor"
  | "volunteer_coordinator"
  | "department_supervisor"
  | "medical"
  | "accommodation"
  | "dining"
  | "viewer";

export type Role = SystemRole | (string & {});

export type Student = {
  id: string;
  registration_no: string | null;
  full_name: string;
  dob: string | null;
  gender: string | null;
  class_grade: string | null;
  institution: string | null;
  district: string | null;
  address: string | null;
  parent_name: string | null;
  parent_phone: string | null;
  emergency_phone: string | null;
  status: string;
  team_id: string | null;
  created_at: string;
};

export type Team = {
  id: string;
  name: string;
  code: string;
  leader_name: string | null;
  mentor_id: string | null;
};

export type Profile = {
  id: string;
  email: string | null;
  full_name: string;
  role: Role;
  active: boolean;
  permissions: Record<string, any> | null;
  created_at: string;
};
