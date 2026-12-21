import { NextRequest, NextResponse } from "next/server";
import {
  createEmptyTeachingClassroomsConfig,
  normalizeTeachingClassroomsConfig,
  type TeachingClassroomsConfig,
} from "@/lib/teachingClassrooms";
import {
  getServiceAdminClient,
  readConfigJson,
  writeConfigJson,
} from "@/lib/serverConfigStore";
import { verifyWingCaller } from "@/lib/serverCampWing";
import { resolvePermissions } from "@/lib/permissions";

const MANAGE_ROLES = new Set([
  "super_admin",
  "girls_sub_admin",
  "camp_director",
  "camp_coordinator",
  "academic",
  "administrative_officer",
]);

async function readConfig(
  admin: any,
  userClient: any,
  wing: "boys" | "girls"
): Promise<TeachingClassroomsConfig> {
  const isGirls = wing === "girls";
  return readConfigJson(
    {
      filePath: isGirls ? "teaching-classrooms-girls.json" : "teaching-classrooms.json",
      configKey: isGirls ? "teaching-classrooms-girls" : "teaching-classrooms",
      admin,
      userClient,
    },
    createEmptyTeachingClassroomsConfig(),
    normalizeTeachingClassroomsConfig
  );
}

async function writeConfig(
  admin: any,
  userClient: any,
  cfg: TeachingClassroomsConfig,
  wing: "boys" | "girls"
) {
  const isGirls = wing === "girls";
  return writeConfigJson(
    {
      filePath: isGirls ? "teaching-classrooms-girls.json" : "teaching-classrooms.json",
      configKey: isGirls ? "teaching-classrooms-girls" : "teaching-classrooms",
      admin,
      userClient,
    },
    {
      ...normalizeTeachingClassroomsConfig(cfg),
      updated_at: new Date().toISOString(),
    },
    normalizeTeachingClassroomsConfig
  );
}

export async function GET(req: NextRequest) {
  const auth = await verifyWingCaller(req);
  if ("error" in auth) return auth.error;

  const admin = getServiceAdminClient();
  const config = await readConfig(admin, auth.userClient, auth.wing);
  return NextResponse.json({ ok: true, config, wing: auth.wing });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const auth = await verifyWingCaller(req, {
    bodyWing: body?.wing,
    requireWrite: true,
  });
  if ("error" in auth) return auth.error;

  const perms = resolvePermissions(
    auth.callerProfile.role,
    auth.roleTemplates,
    auth.callerProfile.permissions
  );
  if (!MANAGE_ROLES.has(auth.callerProfile.role) && !perms.schedule?.edit) {
    return NextResponse.json(
      { error: "Only Camp Admins / Academic staff can manage teaching classrooms." },
      { status: 403 }
    );
  }

  const admin = getServiceAdminClient();
  const action = String(body.action || "");
  const current = await readConfig(admin, auth.userClient, auth.wing);

  if (action === "save_config") {
    const next = await writeConfig(admin, auth.userClient, body.config, auth.wing);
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

    const next = await writeConfig(
      admin,
      auth.userClient,
      {
        ...current,
        sessionModes: nextSessionModes,
        periodClassroomMap: nextPeriodMap,
        customPeriodStudentIds: nextCustom,
      },
      auth.wing
    );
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
    const next = await writeConfig(
      admin,
      auth.userClient,
      {
        ...current,
        periodClassroomMap: nextPeriodMap,
      },
      auth.wing
    );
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
    const next = await writeConfig(
      admin,
      auth.userClient,
      {
        ...current,
        customPeriodStudentIds: nextCustom,
      },
      auth.wing
    );
    return NextResponse.json({ ok: true, config: next });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
