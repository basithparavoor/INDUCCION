"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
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

import {
  BOYS_CAMP_CODE,
  GIRLS_CAMP_CODE,
  getWingAccessLevel,
  resolveProfileCampAccess,
  type CampWing,
  type ResolvedCampAccess,
} from "@/lib/campWing";

const PREVIEW_STORAGE_KEY = "induccion_preview_user_id";
const WING_STORAGE_PREFIX = "induccion_active_wing_";

function isAdminRole(role?: string | null): boolean {
  return (
    role === "super_admin" ||
    role === "camp_director" ||
    role === "camp_coordinator" ||
    role === "girls_sub_admin"
  );
}

type CampRow = CampWindow & {
  id: string;
  name: string;
  code: string;
  institution?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  written_exam_title?: string | null;
  viva_exam_title?: string | null;
};

type Ctx = {
  session: Session | null;
  profile: any;
  actualProfile: any;
  isViewingAsUser: boolean;
  startViewingAsUser: (userOrId: string | any) => Promise<any | null>;
  exitViewingAsUser: () => void;
  permissions: PermissionMatrix;
  roleTemplates: Record<string, PartialPermissionMatrix>;
  rolesList: RoleDefinition[];
  campWindow: CampWindow | null;
  boysCamp: CampRow | null;
  girlsCamp: CampRow | null;
  boysCampId: string | null;
  girlsCampId: string | null;
  activeCamp: CampRow | null;
  activeCampId: string | null;
  activeWing: CampWing;
  setActiveWing: (wing: CampWing) => void;
  campAccess: ResolvedCampAccess;
  isWingReadOnly: boolean;
  isStudentWindowOpen: boolean;
  loading: boolean;
  can: (mod: ModuleKey, action?: ActionKey) => boolean;
  refresh: () => Promise<void>;
  logoutAndTrack: () => Promise<void>;
};

const defaultPerms = resolvePermissions("viewer");
const defaultCampAccess: ResolvedCampAccess = {
  primaryWing: "boys",
  boysAccess: "full",
  girlsAccess: "none",
  canSwitchWings: false,
  isDualGenderScope: false,
};

const AuthContext = createContext<Ctx>({
  session: null,
  profile: null,
  actualProfile: null,
  isViewingAsUser: false,
  startViewingAsUser: async () => null,
  exitViewingAsUser: () => {},
  permissions: defaultPerms,
  roleTemplates: {},
  rolesList: ALL_ROLES,
  campWindow: null,
  boysCamp: null,
  girlsCamp: null,
  boysCampId: null,
  girlsCampId: null,
  activeCamp: null,
  activeCampId: null,
  activeWing: "boys",
  setActiveWing: () => {},
  campAccess: defaultCampAccess,
  isWingReadOnly: false,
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
    role === "girls_sub_admin" ||
    role === "principal" ||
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
  const [actualProfile, setActualProfile] = useState<any>(null);
  const [previewProfile, setPreviewProfile] = useState<any>(null);
  const [roleTemplates, setRoleTemplates] = useState<
    Record<string, PartialPermissionMatrix>
  >({});
  const [rolesList, setRolesList] = useState<RoleDefinition[]>(ALL_ROLES);
  const [boysCamp, setBoysCamp] = useState<CampRow | null>(null);
  const [girlsCamp, setGirlsCamp] = useState<CampRow | null>(null);
  const [selectedWing, setSelectedWing] = useState<CampWing>("boys");
  const [loading, setLoading] = useState(true);
  const inFlightRefreshRef = useRef<Promise<void> | null>(null);
  const loadedUidRef = useRef<string | null>(null);

  const loadPreviewProfileById = async (targetId: string) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", targetId)
      .maybeSingle();
    if (error || !data) return null;
    return data;
  };

  const refresh = async (knownSession?: Session | null) => {
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }

    const run = (async () => {
      const currentSession =
        knownSession !== undefined
          ? knownSession
          : (await supabase.auth.getSession()).data.session;
      setSession(currentSession);
      if (currentSession) {
        const [{ data: p }, { data: rps }, { data: campRows }] = await Promise.all([
          supabase
            .from("profiles")
            .select("*")
            .eq("id", currentSession.user.id)
            .single(),
          supabase
            .from("role_permissions")
            .select("role,display_name,description,is_system,permissions")
            .order("created_at", { ascending: true }),
          supabase
            .from("camps")
            .select(
              "id,name,code,institution,start_date,end_date,written_exam_title,viva_exam_title,registration_window_enabled,registration_start_at,registration_end_at,registration_window_scope,registration_window_note"
            )
            .in("code", [BOYS_CAMP_CODE, GIRLS_CAMP_CODE]),
        ]);
        loadedUidRef.current = currentSession.user.id;
        setActualProfile(p || null);

        const savedPreviewId =
          typeof window !== "undefined"
            ? window.sessionStorage.getItem(PREVIEW_STORAGE_KEY)
            : null;
        if (savedPreviewId && p?.active && isAdminRole(p?.role) && savedPreviewId !== p.id) {
          const target = await loadPreviewProfileById(savedPreviewId);
          if (target) {
            setPreviewProfile(target);
          } else {
            if (typeof window !== "undefined") {
              window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
            }
            setPreviewProfile(null);
          }
        } else {
          if (savedPreviewId && typeof window !== "undefined" && (!p || !isAdminRole(p.role))) {
            window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
          }
          setPreviewProfile(null);
        }

        const tplMap: Record<string, PartialPermissionMatrix> = {};
        (rps || []).forEach((row: any) => {
          tplMap[row.role] = row.permissions || {};
        });
        setRoleTemplates(tplMap);
        setRolesList(mergeRolesList(rps || []));

        const bCamp =
          ((campRows as CampRow[]) || []).find((c) => c.code === BOYS_CAMP_CODE) ||
          ((campRows as CampRow[]) || [])[0] ||
          null;
        const gCamp =
          ((campRows as CampRow[]) || []).find((c) => c.code === GIRLS_CAMP_CODE) ||
          null;
        setBoysCamp(bCamp);
        setGirlsCamp(gCamp);

        const access = resolveProfileCampAccess(p, tplMap);
        let initWing: CampWing = access.primaryWing;
        if (access.canSwitchWings && typeof window !== "undefined" && p?.id) {
          const savedWing = window.sessionStorage.getItem(`${WING_STORAGE_PREFIX}${p.id}`);
          if (savedWing === "boys" || savedWing === "girls") {
            initWing = savedWing;
          }
        }
        setSelectedWing(initWing);
        warmCampPdfBranding(initWing === "girls" ? gCamp || bCamp : bCamp);
      } else {
        loadedUidRef.current = null;
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
        }
        setActualProfile(null);
        setPreviewProfile(null);
        setRoleTemplates({});
        setRolesList(ALL_ROLES);
        setBoysCamp(null);
        setGirlsCamp(null);
        setSelectedWing("boys");
      }
      setLoading(false);
    })();

    inFlightRefreshRef.current = run.finally(() => {
      inFlightRefreshRef.current = null;
    });
    return inFlightRefreshRef.current;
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
      const nextUid = nextSession?.user?.id || null;
      if (event === "TOKEN_REFRESHED" && nextUid && nextUid === loadedUidRef.current) {
        setSession(nextSession);
        return;
      }
      if (
        (event === "INITIAL_SESSION" || event === "SIGNED_IN") &&
        nextUid &&
        (nextUid === loadedUidRef.current || inFlightRefreshRef.current)
      ) {
        setSession(nextSession);
      } else {
        refresh(nextSession);
      }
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

  // Periodic online presence heartbeat (deferred slightly on mount so initial data loads uncontended)
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return;
    const initTimer = window.setTimeout(() => {
      if (document.visibilityState !== "hidden") {
        recordPresence("heartbeat");
      }
    }, 4000);
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "hidden") {
        recordPresence("heartbeat");
      }
    }, 60000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
    };
  }, [session?.user?.id]);

  const logoutAndTrack = async () => {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
      if (session?.user?.id) {
        window.sessionStorage.removeItem(`induccion_login_logged_${session.user.id}`);
      }
    }
    setPreviewProfile(null);
    await recordPresence("logout");
    await supabase.auth.signOut();
  };

  const startViewingAsUser = async (userOrId: string | any) => {
    if (!actualProfile?.active || !isAdminRole(actualProfile?.role)) return null;
    const targetId = typeof userOrId === "string" ? userOrId : userOrId?.id;
    if (!targetId || targetId === actualProfile.id) {
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
      }
      setPreviewProfile(null);
      return null;
    }
    const target = await loadPreviewProfileById(targetId);
    if (!target) return null;
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(PREVIEW_STORAGE_KEY, target.id);
    }
    setPreviewProfile(target);
    return target;
  };

  const exitViewingAsUser = () => {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
    }
    setPreviewProfile(null);
  };

  const isViewingAsUser = Boolean(
    actualProfile?.active &&
      isAdminRole(actualProfile?.role) &&
      previewProfile &&
      previewProfile.id !== actualProfile.id
  );
  const effectiveProfile = isViewingAsUser ? previewProfile : actualProfile;
  const campAccess = resolveProfileCampAccess(effectiveProfile, roleTemplates);
  const activeWing: CampWing = campAccess.canSwitchWings
    ? selectedWing
    : campAccess.primaryWing;
  const activeAccessLevel = getWingAccessLevel(campAccess, activeWing);
  const isWingReadOnly = activeAccessLevel === "view";
  const activeCamp = activeWing === "girls" ? girlsCamp || boysCamp : boysCamp;
  const activeCampId = activeCamp?.id || boysCamp?.id || null;
  const boysCampId = boysCamp?.id || null;
  const girlsCampId = girlsCamp?.id || null;
  const campWindow: CampWindow | null = activeCamp;

  const setActiveWing = (wing: CampWing) => {
    if (!campAccess.canSwitchWings) return;
    if (getWingAccessLevel(campAccess, wing) === "none") return;
    setSelectedWing(wing);
    if (typeof window !== "undefined" && effectiveProfile?.id) {
      window.sessionStorage.setItem(`${WING_STORAGE_PREFIX}${effectiveProfile.id}`, wing);
    }
    warmCampPdfBranding(wing === "girls" ? girlsCamp || boysCamp : boysCamp);
  };

  const permissions = resolvePermissions(
    effectiveProfile?.role,
    roleTemplates,
    effectiveProfile?.permissions
  );

  const can = (mod: ModuleKey, action: ActionKey = "view") => {
    if (!effectiveProfile?.active) return false;
    if (activeAccessLevel === "none" && !campAccess.isDualGenderScope) return false;
    if (isWingReadOnly) {
      if (mod === "users" || mod === "logs") return false;
      if (action !== "view" && action !== "export") return false;
    }
    return Boolean(permissions[mod]?.[action]);
  };

  const isStudentWindowOpen = checkWindowOpen(campWindow, effectiveProfile?.role);

  return (
    <AuthContext.Provider
      value={{
        session,
        profile: effectiveProfile,
        actualProfile,
        isViewingAsUser,
        startViewingAsUser,
        exitViewingAsUser,
        permissions,
        roleTemplates,
        rolesList,
        campWindow,
        boysCamp,
        girlsCamp,
        boysCampId,
        girlsCampId,
        activeCamp,
        activeCampId,
        activeWing,
        setActiveWing,
        campAccess,
        isWingReadOnly,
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
