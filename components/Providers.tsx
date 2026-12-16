"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Session } from "@supabase/supabase-js";
import type { CampWindow } from "@/lib/types";
import {
  ALL_ROLES,
  mergeRolesList,
  resolvePermissions,
  type ActionKey,
  type ModuleKey,
  type PartialPermissionMatrix,
  type PermissionMatrix,
  type RoleDefinition,
} from "@/lib/permissions";

type Ctx = {
  session: Session | null;
  profile: any;
  permissions: PermissionMatrix;
  roleTemplates: Record<string, PartialPermissionMatrix>;
  rolesList: RoleDefinition[];
  campWindow: CampWindow | null;
  isStudentWindowOpen: boolean;
  loading: boolean;
  can: (mod: ModuleKey, action?: ActionKey) => boolean;
  refresh: () => Promise<void>;
};

const defaultPerms = resolvePermissions("viewer");

const AuthContext = createContext<Ctx>({
  session: null,
  profile: null,
  permissions: defaultPerms,
  roleTemplates: {},
  rolesList: ALL_ROLES,
  campWindow: null,
  isStudentWindowOpen: true,
  loading: true,
  can: () => false,
  refresh: async () => {},
});

export function checkWindowOpen(
  win: CampWindow | null,
  role?: string | null
): boolean {
  if (!win || !win.registration_window_enabled) return true;
  if (
    role === "super_admin" ||
    role === "camp_director" ||
    role === "camp_coordinator" ||
    role === "registration"
  ) {
    return true;
  }
  if (
    win.registration_window_scope === "division_subusers" &&
    role !== "divisional_head" &&
    role !== "sub_user"
  ) {
    return true;
  }
  const now = Date.now();
  if (win.registration_start_at && now < new Date(win.registration_start_at).getTime()) {
    return false;
  }
  if (win.registration_end_at && now > new Date(win.registration_end_at).getTime()) {
    return false;
  }
  return true;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [roleTemplates, setRoleTemplates] = useState<
    Record<string, PartialPermissionMatrix>
  >({});
  const [rolesList, setRolesList] = useState<RoleDefinition[]>(ALL_ROLES);
  const [campWindow, setCampWindow] = useState<CampWindow | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    if (data.session) {
      const [{ data: p }, { data: rps }, { data: camp }] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .eq("id", data.session.user.id)
          .single(),
        supabase
          .from("role_permissions")
          .select("role,display_name,description,is_system,permissions")
          .order("created_at", { ascending: true }),
        supabase
          .from("camps")
          .select(
            "registration_window_enabled,registration_start_at,registration_end_at,registration_window_scope,registration_window_note"
          )
          .eq("code", "INDUCCION-2026")
          .maybeSingle(),
      ]);
      setProfile(p || null);
      const tplMap: Record<string, PartialPermissionMatrix> = {};
      (rps || []).forEach((row: any) => {
        tplMap[row.role] = row.permissions || {};
      });
      setRoleTemplates(tplMap);
      setRolesList(mergeRolesList(rps || []));
      setCampWindow(camp || null);
    } else {
      setProfile(null);
      setRoleTemplates({});
      setRolesList(ALL_ROLES);
      setCampWindow(null);
    }
    setLoading(false);
  };

  useEffect(() => {
    refresh();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      refresh();
    });
    return () => subscription.unsubscribe();
  }, []);

  const permissions = resolvePermissions(
    profile?.role,
    roleTemplates,
    profile?.permissions
  );

  const can = (mod: ModuleKey, action: ActionKey = "view") => {
    if (!profile?.active) return false;
    return Boolean(permissions[mod]?.[action]);
  };

  const isStudentWindowOpen = checkWindowOpen(campWindow, profile?.role);

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        permissions,
        roleTemplates,
        rolesList,
        campWindow,
        isStudentWindowOpen,
        loading,
        can,
        refresh,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
