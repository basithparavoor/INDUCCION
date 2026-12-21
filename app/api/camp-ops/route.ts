import { NextRequest, NextResponse } from "next/server";
import { verifyWingCaller } from "@/lib/serverCampWing";
import { resolvePermissions } from "@/lib/permissions";

const TABLE_MODULE_MAP: Record<string, string> = {
  camp_periods: "schedule",
  sessions: "schedule",
  dormitories: "dormitories",
  exam_halls: "exams",
  viva_desks: "exams",
  tgcis_campuses: "campuses",
  teams: "teams",
  students: "students",
  staff_assignments: "staff",
};

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const auth = await verifyWingCaller(req, {
    bodyWing: body?.wing,
    requireWrite: true,
  });
  if ("error" in auth) return auth.error;

  const table = String(body?.table || "").trim();
  const action = String(body?.action || "").trim();
  const mod = TABLE_MODULE_MAP[table];
  if (!mod) {
    return NextResponse.json({ error: "Unsupported table." }, { status: 400 });
  }

  const {
    callerProfile,
    roleTemplates,
    targetCampId,
    wing,
    admin,
    userClient,
  } = auth;

  const perms = resolvePermissions(
    callerProfile.role,
    roleTemplates,
    callerProfile.permissions
  );
  const isSuper = callerProfile.role === "super_admin";
  const permAction =
    action === "insert"
      ? "create"
      : action === "delete"
      ? "delete"
      : "edit";

  if (!isSuper && !perms[mod as keyof typeof perms]?.[permAction]) {
    return NextResponse.json({ error: "Permission denied." }, { status: 403 });
  }

  const db = admin || userClient;
  const payload = body?.payload;
  const id = body?.id ? String(body.id) : null;
  const ids: string[] = Array.isArray(body?.ids)
    ? body.ids.map((x: any) => String(x))
    : [];

  if (action === "insert" || action === "upsert") {
    const normalizeRow = (row: any) => {
      const next = { ...(row || {}) };
      if (!next.camp_id && targetCampId) {
        next.camp_id = targetCampId;
      }
      if (table === "students" && wing === "girls" && !next.gender) {
        next.gender = "FEMALE";
      }
      if (table === "students" && wing === "boys" && !next.gender) {
        next.gender = "MALE";
      }
      return next;
    };
    const rows = Array.isArray(payload) ? payload.map(normalizeRow) : normalizeRow(payload);
    const q =
      action === "upsert" && body?.onConflict
        ? db.from(table).upsert(rows, { onConflict: String(body.onConflict) }).select("*")
        : db.from(table).insert(rows).select("*");
    const { data, error } = await q;
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, data });
  }

  if (action === "update") {
    const matchIds = id ? [id] : ids;
    if (!matchIds.length) {
      return NextResponse.json({ error: "Record id is required." }, { status: 400 });
    }
    const cleanPayload = { ...(payload || {}) };
    let q = db.from(table).update(cleanPayload).in("id", matchIds);
    if (!isSuper && targetCampId) {
      q = q.eq("camp_id", targetCampId);
    }
    const { data, error } = await q.select("*");
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, data });
  }

  if (action === "delete") {
    const matchIds = id ? [id] : ids;
    if (!matchIds.length) {
      return NextResponse.json({ error: "Record id is required." }, { status: 400 });
    }
    let q = db.from(table).delete().in("id", matchIds);
    if (!isSuper && targetCampId) {
      q = q.eq("camp_id", targetCampId);
    }
    const { error } = await q;
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid action." }, { status: 400 });
}
