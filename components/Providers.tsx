"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { warmCampPdfBranding } from "@/lib/pdfBranding";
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
  logoutAndTrack: () => Promise<void>;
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
  logoutAndTrack: async () => {},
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
            "name,code,institution,start_date,end_date,written_exam_title,viva_exam_title,registration_window_enabled,registration_start_at,registration_end_at,registration_window_scope,registration_window_note"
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
      warmCampPdfBranding(camp);
    } else {
      setProfile(null);
      setRoleTemplates({});
      setRolesList(ALL_ROLES);
      setCampWindow(null);
    }
    setLoading(false);
  };

  const recordPresence = async (event: "login" | "heartbeat" | "logout") => {
    try {
      await supabase.rpc("record_user_presence", {
        p_event: event,
        p_user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
      });
    } catch {
      // Ignore transient network errors on heartbeat
    }
  };

  useEffect(() => {
    refresh();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      refresh();
      if (event === "SIGNED_IN" && nextSession?.access_token) {
        const key = `induccion_login_logged_${nextSession.user.id}`;
        const already =
          typeof window !== "undefined"
            ? window.sessionStorage.getItem(key)
            : null;
        if (already !== nextSession.access_token) {
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem(key, nextSession.access_token);
          }
          recordPresence("login");
        }
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  // Periodic online presence heartbeat (every 60s while authenticated)
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return;
    recordPresence("heartbeat");
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "hidden") {
        recordPresence("heartbeat");
      }
    }, 60000);
    return () => window.clearInterval(timer);
  }, [session?.user?.id]);

  const logoutAndTrack = async () => {
    if (session?.user?.id && typeof window !== "undefined") {
      window.sessionStorage.removeItem(`induccion_login_logged_${session.user.id}`);
    }
    await recordPresence("logout");
    await supabase.auth.signOut();
  };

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
        logoutAndTrack,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
