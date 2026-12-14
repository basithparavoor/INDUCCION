"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Session } from "@supabase/supabase-js";
import {
  resolvePermissions,
  type ActionKey,
  type ModuleKey,
  type PartialPermissionMatrix,
  type PermissionMatrix,
} from "@/lib/permissions";

type Ctx = {
  session: Session | null;
  profile: any;
  permissions: PermissionMatrix;
  roleTemplates: Record<string, PartialPermissionMatrix>;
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
        supabase.from("role_permissions").select("role,permissions"),
      ]);
      setProfile(p || null);
      const tplMap: Record<string, PartialPermissionMatrix> = {};
      (rps || []).forEach((row: any) => {
        tplMap[row.role] = row.permissions || {};
      });
      setRoleTemplates(tplMap);
    } else {
      setProfile(null);
      setRoleTemplates({});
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
      value={{ session, profile, permissions, roleTemplates, loading, can, refresh }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
