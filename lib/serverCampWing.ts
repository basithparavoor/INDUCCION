import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  BOYS_CAMP_CODE,
  GIRLS_CAMP_CODE,
  getWingAccessLevel,
  resolveProfileCampAccess,
  type CampWing,
  type ResolvedCampAccess,
} from "@/lib/campWing";
import { getServiceAdminClient } from "@/lib/serverConfigStore";

let cachedCampIds: { boysCampId: string | null; girlsCampId: string | null; ts: number } = {
  boysCampId: null,
  girlsCampId: null,
  ts: 0,
};

export async function getWingCampIds(db: any): Promise<{
  boysCampId: string | null;
  girlsCampId: string | null;
}> {
  if (
    cachedCampIds.boysCampId &&
    cachedCampIds.girlsCampId &&
    Date.now() - cachedCampIds.ts < 60_000
  ) {
    return {
      boysCampId: cachedCampIds.boysCampId,
      girlsCampId: cachedCampIds.girlsCampId,
    };
  }
  const { data } = await db
    .from("camps")
    .select("id,code")
    .in("code", [BOYS_CAMP_CODE, GIRLS_CAMP_CODE]);

  const boys = (data || []).find((c: any) => c.code === BOYS_CAMP_CODE)?.id || (data || [])[0]?.id || null;
  const girls = (data || []).find((c: any) => c.code === GIRLS_CAMP_CODE)?.id || null;
  cachedCampIds = { boysCampId: boys, girlsCampId: girls, ts: Date.now() };
  return { boysCampId: boys, girlsCampId: girls };
}

export function parseRequestedWing(req: NextRequest, bodyWing?: any): CampWing | null {
  const fromBody = String(bodyWing || "").trim().toLowerCase();
  const fromQuery = String(req.nextUrl.searchParams.get("wing") || "").trim().toLowerCase();
  const fromHeader = String(req.headers.get("x-camp-wing") || "").trim().toLowerCase();
  const raw = fromBody || fromQuery || fromHeader;
  if (raw === "girls") return "girls";
  if (raw === "boys") return "boys";
  return null;
}

export async function verifyWingCaller(
  req: NextRequest,
  opts: { bodyWing?: any; requireWrite?: boolean } = {}
): Promise<
  | { error: NextResponse }
  | {
      url: string;
      anonKey: string;
      userClient: any;
      admin: any;
      callerId: string;
      callerProfile: any;
      roleTemplates: Record<string, any>;
      campAccess: ResolvedCampAccess;
      wing: CampWing;
      targetCampId: string | null;
      boysCampId: string | null;
      girlsCampId: string | null;
    }
> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return {
      error: NextResponse.json(
        { error: "Supabase environment variables are missing." },
        { status: 500 }
      ),
    };
  }

  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: userData, error: userErr } = await userClient.auth.getUser(token);
  if (userErr || !userData?.user) {
    return { error: NextResponse.json({ error: "Invalid session" }, { status: 401 }) };
  }

  const admin = getServiceAdminClient();
  const db = admin || userClient;

  const [{ data: callerProfile }, { data: rps }, campIds] = await Promise.all([
    userClient
      .from("profiles")
      .select("id,full_name,email,role,active,permissions,division,zone")
      .eq("id", userData.user.id)
      .single(),
    userClient.from("role_permissions").select("role,permissions"),
    getWingCampIds(db),
  ]);

  if (!callerProfile || !callerProfile.active) {
    return { error: NextResponse.json({ error: "Inactive account" }, { status: 403 }) };
  }

  const roleTemplates: Record<string, any> = {};
  (rps || []).forEach((r: any) => {
    if (r.role && r.permissions) roleTemplates[r.role] = r.permissions;
  });

  const campAccess = resolveProfileCampAccess(callerProfile, roleTemplates);
  const requested = parseRequestedWing(req, opts.bodyWing);
  const wing: CampWing = requested || campAccess.primaryWing;

  const level = getWingAccessLevel(campAccess, wing);
  if (level === "none" && !campAccess.isDualGenderScope) {
    return {
      error: NextResponse.json(
        { error: `Access denied for ${wing === "girls" ? "Girls" : "Boys"} Camp.` },
        { status: 403 }
      ),
    };
  }
  if (opts.requireWrite && level !== "full" && !campAccess.isDualGenderScope) {
    return {
      error: NextResponse.json(
        {
          error: `${
            wing === "girls" ? "Girls" : "Boys"
          } Camp is read-only for your account.`,
        },
        { status: 403 }
      ),
    };
  }

  const targetCampId =
    wing === "girls"
      ? campIds.girlsCampId || campIds.boysCampId
      : campIds.boysCampId;

  return {
    url,
    anonKey,
    userClient,
    admin,
    callerId: userData.user.id,
    callerProfile,
    roleTemplates,
    campAccess,
    wing,
    targetCampId,
    boysCampId: campIds.boysCampId,
    girlsCampId: campIds.girlsCampId,
  };
}
