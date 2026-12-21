export type CampWing = "boys" | "girls";
export type WingAccessLevel = "full" | "view" | "none";

export const BOYS_CAMP_CODE = "INDUCCION-2026";
export const GIRLS_CAMP_CODE = "INDUCCION-2026-GIRLS";

export type CampAccessMeta = {
  primaryWing: CampWing;
  boysAccess: WingAccessLevel;
  girlsAccess: WingAccessLevel;
  isSubAdmin?: boolean;
  isCampusPrincipal?: boolean;
  allowBothStudents?: boolean;
};

export type ResolvedCampAccess = CampAccessMeta & {
  canSwitchWings: boolean;
  isDualGenderScope: boolean;
};

function normAccess(val: any, fallback: WingAccessLevel): WingAccessLevel {
  if (val === "full" || val === "view" || val === "none") return val;
  return fallback;
}

export function extractCampMeta(rawPerms: any): Partial<CampAccessMeta> | null {
  if (!rawPerms || typeof rawPerms !== "object") return null;
  const c = rawPerms.__camp;
  if (!c || typeof c !== "object") return null;
  return c as Partial<CampAccessMeta>;
}

export function withCampMeta(
  perms: Record<string, any> | null | undefined,
  meta: CampAccessMeta
): Record<string, any> {
  const clean: Record<string, any> = {};
  if (perms && typeof perms === "object") {
    for (const [k, v] of Object.entries(perms)) {
      if (k !== "__camp") clean[k] = v;
    }
  }
  return {
    ...clean,
    __camp: {
      primaryWing: meta.primaryWing === "girls" ? "girls" : "boys",
      boysAccess: normAccess(meta.boysAccess, meta.primaryWing === "girls" ? "none" : "full"),
      girlsAccess: normAccess(meta.girlsAccess, meta.primaryWing === "girls" ? "full" : "none"),
      ...(meta.isSubAdmin ? { isSubAdmin: true } : {}),
      ...(meta.isCampusPrincipal ? { isCampusPrincipal: true } : {}),
      ...(meta.allowBothStudents ? { allowBothStudents: true } : {}),
    },
  };
}

export function resolveProfileCampAccess(
  profile: { role?: string | null; permissions?: any } | null | undefined,
  roleTemplates: Record<string, any> = {}
): ResolvedCampAccess {
  const role = String(profile?.role || "viewer").trim();
  const userMeta = extractCampMeta(profile?.permissions);
  const roleMeta = extractCampMeta(roleTemplates?.[role]);

  // System Admin has full control over BOTH Boys and Girls camps + switcher
  if (role === "super_admin") {
    return {
      primaryWing: "boys",
      boysAccess: "full",
      girlsAccess: "full",
      canSwitchWings: true,
      isSubAdmin: false,
      isDualGenderScope: false,
    };
  }

  // Divisional Heads and Zone Sub-Users manage BOTH Boys & Girls students in their geo scope
  if (role === "divisional_head" || role === "sub_user") {
    return {
      primaryWing: "boys",
      boysAccess: "full",
      girlsAccess: "none",
      canSwitchWings: false,
      isDualGenderScope: true,
      allowBothStudents: true,
    };
  }

  // Default role-level behavior for Girls Sub-Admin
  if (role === "girls_sub_admin" && !userMeta && !roleMeta) {
    return {
      primaryWing: "girls",
      boysAccess: "view",
      girlsAccess: "full",
      canSwitchWings: true,
      isSubAdmin: true,
      isDualGenderScope: false,
    };
  }

  const primaryWing: CampWing =
    userMeta?.primaryWing === "girls" ||
    (!userMeta?.primaryWing && roleMeta?.primaryWing === "girls") ||
    role === "girls_sub_admin"
      ? "girls"
      : "boys";

  const boysAccess = normAccess(
    userMeta?.boysAccess ?? roleMeta?.boysAccess,
    primaryWing === "girls" ? "none" : "full"
  );
  const girlsAccess = normAccess(
    userMeta?.girlsAccess ?? roleMeta?.girlsAccess,
    primaryWing === "girls" ? "full" : "none"
  );

  const canSwitchWings = boysAccess !== "none" && girlsAccess !== "none";

  return {
    primaryWing,
    boysAccess,
    girlsAccess,
    isSubAdmin: Boolean(userMeta?.isSubAdmin ?? roleMeta?.isSubAdmin ?? role === "girls_sub_admin"),
    isCampusPrincipal: Boolean(userMeta?.isCampusPrincipal ?? roleMeta?.isCampusPrincipal),
    canSwitchWings,
    isDualGenderScope: false,
  };
}

export function getWingAccessLevel(
  access: ResolvedCampAccess,
  wing: CampWing
): WingAccessLevel {
  return wing === "girls" ? access.girlsAccess : access.boysAccess;
}

export function studentMatchesWing(
  student: { gender?: string | null; camp_id?: string | null },
  wing: CampWing,
  activeCampId?: string | null
): boolean {
  const isFemale = String(student?.gender || "").trim().toUpperCase() === "FEMALE";
  if (wing === "girls") {
    if (activeCampId && student?.camp_id && student.camp_id !== activeCampId) {
      return isFemale;
    }
    return isFemale;
  }
  return !isFemale;
}

export function recordMatchesCamp<T extends { camp_id?: string | null }>(
  row: T,
  activeCampId?: string | null,
  boysCampId?: string | null
): boolean {
  if (!activeCampId) return true;
  if (!row?.camp_id) {
    // Legacy rows without camp_id belong to Boys camp only
    return !boysCampId || activeCampId === boysCampId;
  }
  return row.camp_id === activeCampId;
}

export function userBelongsToWing(
  user: { role?: string | null; permissions?: any },
  wing: CampWing,
  roleTemplates: Record<string, any> = {}
): boolean {
  const acc = resolveProfileCampAccess(user, roleTemplates);
  if (user.role === "super_admin") return wing === "boys";
  if (acc.isDualGenderScope) return wing === "boys";
  if (wing === "girls") {
    return acc.primaryWing === "girls" || acc.girlsAccess !== "none";
  }
  return acc.primaryWing === "boys";
}

export function roleBelongsToWing(
  roleKey: string,
  rolePerms: any,
  wing: CampWing
): boolean {
  const meta = extractCampMeta(rolePerms);
  if (meta?.primaryWing === "girls") return wing === "girls";
  if (meta?.primaryWing === "boys") return wing === "boys";
  if (roleKey === "girls_sub_admin") return wing === "girls";
  // System roles except super_admin / divisional_head / sub_user can be used in Girls too as base templates,
  // while custom Boys roles stay in Boys and custom Girls roles stay in Girls.
  return wing === "boys";
}
