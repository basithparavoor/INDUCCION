import { NextRequest, NextResponse } from "next/server";
import {
  createEmptyExamBreakdownsStore,
  normalizeExamBreakdownsStore,
  sanitizeBreakdownMap,
  VIVA_SUBJECTS,
  WRITTEN_SECTIONS,
  type ExamBreakdownsStore,
} from "@/lib/examBreakdowns";
import {
  getServiceAdminClient,
  readConfigJson,
  writeConfigJson,
} from "@/lib/serverConfigStore";
import { verifyWingCaller } from "@/lib/serverCampWing";
import { resolvePermissions } from "@/lib/permissions";

const ADMIN_ROLES = new Set([
  "super_admin",
  "girls_sub_admin",
  "camp_director",
  "camp_coordinator",
  "academic",
  "administrative_officer",
]);

async function readStore(
  admin: any,
  userClient: any,
  wing: "boys" | "girls"
): Promise<ExamBreakdownsStore> {
  const isGirls = wing === "girls";
  return readConfigJson(
    {
      filePath: isGirls ? "exam-mark-breakdowns-girls.json" : "exam-mark-breakdowns.json",
      configKey: isGirls ? "exam-mark-breakdowns-girls" : "exam-mark-breakdowns",
      admin,
      userClient,
    },
    createEmptyExamBreakdownsStore(),
    normalizeExamBreakdownsStore
  );
}

async function writeStore(
  admin: any,
  userClient: any,
  store: ExamBreakdownsStore,
  wing: "boys" | "girls"
) {
  const isGirls = wing === "girls";
  return writeConfigJson(
    {
      filePath: isGirls ? "exam-mark-breakdowns-girls.json" : "exam-mark-breakdowns.json",
      configKey: isGirls ? "exam-mark-breakdowns-girls" : "exam-mark-breakdowns",
      admin,
      userClient,
    },
    {
      ...normalizeExamBreakdownsStore(store),
      updated_at: new Date().toISOString(),
    },
    normalizeExamBreakdownsStore
  );
}

export async function GET(req: NextRequest) {
  const auth = await verifyWingCaller(req);
  if ("error" in auth) return auth.error;

  const admin = getServiceAdminClient();
  const store = await readStore(admin, auth.userClient, auth.wing);
  return NextResponse.json({ ok: true, store, wing: auth.wing });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const auth = await verifyWingCaller(req, {
    bodyWing: body?.wing,
    requireWrite: true,
  });
  if ("error" in auth) return auth.error;

  const studentId = String(body?.studentId || "").trim();
  const mode = String(body?.mode || "").trim();
  if (!studentId || (mode !== "written" && mode !== "viva" && mode !== "both")) {
    return NextResponse.json(
      { error: "Valid studentId and mode ('written' | 'viva' | 'both') are required." },
      { status: 400 }
    );
  }

  const perms = resolvePermissions(
    auth.callerProfile.role,
    auth.roleTemplates,
    auth.callerProfile.permissions
  );
  const isAdmin =
    ADMIN_ROLES.has(auth.callerProfile.role) || Boolean(perms.exams?.edit);

  const admin = getServiceAdminClient();
  const db = admin || auth.userClient;

  if (!isAdmin) {
    if (mode !== "viva") {
      return NextResponse.json(
        { error: "Only exam administrators can save written exam section marks." },
        { status: 403 }
      );
    }
    // Allow assigned Viva Desk accounts to save Viva breakdowns for their students
    const { data: stu } = await db
      .from("students")
      .select("id,viva_desk_id")
      .eq("id", studentId)
      .maybeSingle();
    if (!stu?.viva_desk_id) {
      return NextResponse.json(
        { error: "Permission denied: student is not assigned to a Viva Desk." },
        { status: 403 }
      );
    }
    const { data: desk } = await db
      .from("viva_desks")
      .select("id,desk_user_id")
      .eq("id", stu.viva_desk_id)
      .maybeSingle();
    if (!desk || desk.desk_user_id !== auth.callerProfile.id) {
      return NextResponse.json(
        { error: "Permission denied: only the assigned Viva Desk account can save marks." },
        { status: 403 }
      );
    }
  }

  const current = await readStore(admin, auth.userClient, auth.wing);
  const prevEntry = current.students[studentId] || {};
  const nextEntry = { ...prevEntry, updated_at: new Date().toISOString() };

  if (mode === "written" || mode === "both") {
    const cleaned = sanitizeBreakdownMap(body?.written, WRITTEN_SECTIONS);
    if (cleaned) nextEntry.written = cleaned;
    else delete nextEntry.written;
  }
  if (mode === "viva" || mode === "both") {
    const vivaUnified = sanitizeBreakdownMap(body?.viva ?? body?.viva_j1, VIVA_SUBJECTS);
    if (vivaUnified) nextEntry.viva = vivaUnified;
    else delete nextEntry.viva;
    delete nextEntry.viva_j1;
    delete nextEntry.viva_j2;
  }

  const nextStudents = { ...current.students };
  if (nextEntry.written || nextEntry.viva || nextEntry.viva_j1 || nextEntry.viva_j2) {
    nextStudents[studentId] = nextEntry;
  } else {
    delete nextStudents[studentId];
  }

  const saved = await writeStore(
    admin,
    auth.userClient,
    {
      students: nextStudents,
      updated_at: new Date().toISOString(),
    },
    auth.wing
  );

  return NextResponse.json({
    ok: true,
    entry: saved.students[studentId] || null,
    store: saved,
  });
}
