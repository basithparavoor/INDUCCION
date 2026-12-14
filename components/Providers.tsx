"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Session } from "@supabase/supabase-js";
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
  loading: true,
  can: () => false,
  refresh: async () => {},
});

export function Providers({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [roleTemplates, setRoleTemplates] = useState<
    Record<string, PartialPermissionMatrix>
  >({});
  const [rolesList, setRolesList] = useState<RoleDefinition[]>(ALL_ROLES);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    if (data.session) {
      const [{ data: p }, { data: rps }] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .eq("id", data.session.user.id)
          .single(),
        supabase
          .from("role_permissions")
          .select("role,display_name,description,is_system,permissions")
          .order("created_at", { ascending: true }),
      ]);
      setProfile(p || null);
      const tplMap: Record<string, PartialPermissionMatrix> = {};
      (rps || []).forEach((row: any) => {
        tplMap[row.role] = row.permissions || {};
      });
      setRoleTemplates(tplMap);
      setRolesList(mergeRolesList(rps || []));
    } else {
      setProfile(null);
      setRoleTemplates({});
      setRolesList(ALL_ROLES);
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

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        permissions,
        roleTemplates,
        rolesList,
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
