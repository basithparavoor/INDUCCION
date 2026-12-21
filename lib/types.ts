export type SystemRole =
  | "super_admin"
  | "girls_sub_admin"
  | "camp_director"
  | "joint_director"
  | "hr_assistant"
  | "camp_coordinator"
  | "divisional_head"
  | "sub_user"
  | "registration"
  | "finance"
  | "academic"
  | "invigilator"
  | "viva_desk"
  | "teacher"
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
  division: string | null;
  zone: string | null;
  registered_by: string | null;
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
  staff_code: string | null;
  division: string | null;
  zone: string | null;
  parent_user_id: string | null;
  active: boolean;
  permissions: Record<string, any> | null;
  created_at: string;
};

export type CampWindow = {
  registration_window_enabled: boolean;
  registration_start_at: string | null;
  registration_end_at: string | null;
  registration_window_scope: string;
  registration_window_note: string | null;
};
