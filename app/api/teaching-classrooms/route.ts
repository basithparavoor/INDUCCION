import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  createEmptyTeachingClassroomsConfig,
  normalizeTeachingClassroomsConfig,
  type TeachingClassroomsConfig,
} from "@/lib/teachingClassrooms";

const BUCKET = "camp-config";
const FILE_PATH = "teaching-classrooms.json";

const MANAGE_ROLES = new Set([
  "super_admin",
  "camp_director",
  "camp_coordinator",
  "academic",
]);

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function verifyCaller(req: NextRequest) {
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

  const { data: callerProfile } = await userClient
    .from("profiles")
    .select("id,role,active")
    .eq("id", userData.user.id)
    .single();

  if (!callerProfile || !callerProfile.active) {
    return { error: NextResponse.json({ error: "Inactive account" }, { status: 403 }) };
  }

  return { callerId: callerProfile.id, role: callerProfile.role };
}

async function ensureBucket(admin: any) {
  const { data: buckets } = await admin.storage.listBuckets();
  const exists = (buckets || []).some((b: any) => b.name === BUCKET);
  if (!exists) {
    await admin.storage.createBucket(BUCKET, { public: false });
  }
}

async function readConfig(admin: any): Promise<TeachingClassroomsConfig> {
  await ensureBucket(admin);
  const { data, error } = await admin.storage.from(BUCKET).download(FILE_PATH);
  if (error || !data) {
    return createEmptyTeachingClassroomsConfig();
  }
  try {
    const text = await data.text();
    return normalizeTeachingClassroomsConfig(JSON.parse(text));
  } catch {
    return createEmptyTeachingClassroomsConfig();
  }
}

async function writeConfig(admin: any, cfg: TeachingClassroomsConfig) {
  await ensureBucket(admin);
  const next: TeachingClassroomsConfig = {
    ...normalizeTeachingClassroomsConfig(cfg),
    updated_at: new Date().toISOString(),
  };
  const body = JSON.stringify(next, null, 2);
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(FILE_PATH, new Blob([body], { type: "application/json" }), {
      upsert: true,
      contentType: "application/json",
    });
  if (error) throw new Error(error.message);
  return next;
}

export async function GET(req: NextRequest) {
  const admin = getAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Server missing SUPABASE_SERVICE_ROLE_KEY." },
      { status: 500 }
    );
  }
  const auth = await verifyCaller(req);
  if (auth.error) return auth.error;

  const config = await readConfig(admin);
  return NextResponse.json({ ok: true, config });
}

export async function POST(req: NextRequest) {
  const admin = getAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Server missing SUPABASE_SERVICE_ROLE_KEY." },
      { status: 500 }
    );
  }
  const auth = await verifyCaller(req);
  if (auth.error) return auth.error;

  if (!MANAGE_ROLES.has(auth.role)) {
    return NextResponse.json(
      { error: "Only Camp Admins / Academic staff can manage teaching classrooms." },
      { status: 403 }
    );
  }

  const body = await req.json();
  const action = String(body.action || "");
  const current = await readConfig(admin);

  if (action === "save_config") {
    const next = await writeConfig(admin, body.config);
    return NextResponse.json({ ok: true, config: next });
  }

  if (action === "set_session_mapping") {
    const sessionId = String(body.sessionId || "");
    const mode = body.mode === "classroom" ? "classroom" : "team";
    const removePeriodIds: string[] = Array.isArray(body.removePeriodIds)
      ? body.removePeriodIds
      : [];
    const periodMapPatch: Record<string, string> =
      body.periodClassroomMap && typeof body.periodClassroomMap === "object"
        ? body.periodClassroomMap
        : {};

    const nextSessionModes = { ...current.sessionModes };
    if (sessionId) nextSessionModes[sessionId] = mode;

    const nextPeriodMap = { ...current.periodClassroomMap };
    const nextCustom = { ...(current.customPeriodStudentIds || {}) };
    removePeriodIds.forEach((pid) => {
      delete nextPeriodMap[pid];
      delete nextCustom[pid];
    });
    Object.entries(periodMapPatch).forEach(([pid, cid]) => {
      if (cid) nextPeriodMap[pid] = cid;
    });

    const next = await writeConfig(admin, {
      ...current,
      sessionModes: nextSessionModes,
      periodClassroomMap: nextPeriodMap,
      customPeriodStudentIds: nextCustom,
    });
    return NextResponse.json({ ok: true, config: next });
  }

  if (action === "set_period_classroom") {
    const periodId = String(body.periodId || "");
    const classroomId = body.classroomId ? String(body.classroomId) : "";
    const nextPeriodMap = { ...current.periodClassroomMap };
    if (periodId) {
      if (classroomId) nextPeriodMap[periodId] = classroomId;
      else delete nextPeriodMap[periodId];
    }
    const next = await writeConfig(admin, {
      ...current,
      periodClassroomMap: nextPeriodMap,
    });
    return NextResponse.json({ ok: true, config: next });
  }

  if (action === "set_period_custom_students") {
    const periodId = String(body.periodId || "");
    const studentIds: string[] | null = Array.isArray(body.studentIds)
      ? Array.from(new Set(body.studentIds.filter(Boolean)))
      : null;
    const nextCustom = { ...(current.customPeriodStudentIds || {}) };
    if (periodId) {
      if (studentIds === null) delete nextCustom[periodId];
      else nextCustom[periodId] = studentIds;
    }
    const next = await writeConfig(admin, {
      ...current,
      customPeriodStudentIds: nextCustom,
    });
    return NextResponse.json({ ok: true, config: next });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
