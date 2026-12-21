import { NextRequest, NextResponse } from "next/server";
import { formatHallSeatLabel } from "@/lib/examHallLayout";
import { verifyWingCaller } from "@/lib/serverCampWing";
import { resolvePermissions } from "@/lib/permissions";

const ALLOWED_ROLES = new Set([
  "super_admin",
  "girls_sub_admin",
  "camp_director",
  "camp_coordinator",
  "academic",
]);

function isSchemaColumnError(err: { message?: string; code?: string } | null | undefined) {
  if (!err) return false;
  const msg = (err.message || "").toLowerCase();
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    msg.includes("schema cache") ||
    msg.includes("column")
  );
}



type SlotUpdate = {
  studentId: string;
  hallId: string | null;
  benchNo: number | null;
  seatPos: number | null;
  seatLabel?: string | null;
};

async function applyStudentSlots(
  admin: any,
  slots: SlotUpdate[]
) {
  let hasBenchCols = true;

  for (const s of slots) {
    const label =
      s.hallId && s.benchNo && s.seatPos
        ? s.seatLabel || formatHallSeatLabel(s.benchNo, s.seatPos)
        : null;

    if (hasBenchCols) {
      const { error } = await admin
        .from("students")
        .update({
          exam_hall_id: s.hallId,
          hall_seat_no: label,
          hall_bench_no: s.hallId ? s.benchNo : null,
          hall_seat_pos: s.hallId ? s.seatPos : null,
        })
        .eq("id", s.studentId);

      if (!error) continue;
      if (!isSchemaColumnError(error)) return { error };
      hasBenchCols = false;
    }

    const { error: fallbackErr } = await admin
      .from("students")
      .update({
        exam_hall_id: s.hallId,
        hall_seat_no: label,
      })
      .eq("id", s.studentId);

    if (fallbackErr) return { error: fallbackErr };
  }

  return { error: null };
}

export async function POST(req: NextRequest) {
  const body = await req.json();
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
  if (
    !ALLOWED_ROLES.has(auth.callerProfile.role) &&
    !perms.exams?.edit &&
    !perms.exams?.create
  ) {
    return NextResponse.json(
      { error: "Only exam administrators can manage exam hall seating." },
      { status: 403 }
    );
  }

  const admin = auth.admin || auth.userClient;
  const action = String(body.action || "");

  if (action === "save_hall") {
    const hallId = body.hallId ? String(body.hallId) : null;
    const basePayload = {
      ...(auth.targetCampId ? { camp_id: auth.targetCampId } : {}),
      hall_code: String(body.hall_code || "").trim().toUpperCase(),
      hall_name: String(body.hall_name || "").trim(),
      capacity: body.capacity ? Number(body.capacity) : null,
      exam_date: body.exam_date || null,
      start_time: body.start_time || null,
      end_time: body.end_time || null,
      invigilator_id: body.invigilator_id || null,
      invigilator_name: body.invigilator_name ? String(body.invigilator_name).trim() : null,
    };

    if (!basePayload.hall_code || !basePayload.hall_name) {
      return NextResponse.json(
        { error: "Hall code and hall name are required." },
        { status: 400 }
      );
    }

    const extendedPayload = {
      ...basePayload,
      bench_count: Math.max(1, Number(body.bench_count || 5)),
      seats_per_bench: Math.max(1, Number(body.seats_per_bench || 4)),
      benches_per_row: Math.max(1, Number(body.benches_per_row || 2)),
      seating_rule: body.seating_rule === "sequential" ? "sequential" : "one_per_team",
    };

    const res = hallId
      ? await admin.from("exam_halls").update(extendedPayload).eq("id", hallId).select("*").single()
      : await admin.from("exam_halls").insert(extendedPayload).select("*").single();

    if (!res.error) {
      return NextResponse.json({ ok: true, hall: res.data, extendedSaved: true });
    }

    if (!isSchemaColumnError(res.error)) {
      return NextResponse.json({ error: res.error.message }, { status: 400 });
    }

    const fallbackRes = hallId
      ? await admin.from("exam_halls").update(basePayload).eq("id", hallId).select("*").single()
      : await admin.from("exam_halls").insert(basePayload).select("*").single();

    if (fallbackRes.error) {
      return NextResponse.json({ error: fallbackRes.error.message }, { status: 400 });
    }

    return NextResponse.json({
      ok: true,
      hall: fallbackRes.data,
      extendedSaved: false,
    });
  }

  if (action === "delete_hall") {
    const hallId = String(body.hallId || "");
    if (!hallId) {
      return NextResponse.json({ error: "hallId is required." }, { status: 400 });
    }
    const clearTry = await admin
      .from("students")
      .update({
        exam_hall_id: null,
        hall_seat_no: null,
        hall_bench_no: null,
        hall_seat_pos: null,
      })
      .eq("exam_hall_id", hallId);

    if (clearTry.error && isSchemaColumnError(clearTry.error)) {
      await admin
        .from("students")
        .update({ exam_hall_id: null, hall_seat_no: null })
        .eq("exam_hall_id", hallId);
    }

    const { error } = await admin.from("exam_halls").delete().eq("id", hallId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (action === "clear_hall") {
    const hallId = String(body.hallId || "");
    if (!hallId) {
      return NextResponse.json({ error: "hallId is required." }, { status: 400 });
    }
    const clearTry = await admin
      .from("students")
      .update({
        exam_hall_id: null,
        hall_seat_no: null,
        hall_bench_no: null,
        hall_seat_pos: null,
      })
      .eq("exam_hall_id", hallId);

    if (clearTry.error) {
      if (!isSchemaColumnError(clearTry.error)) {
        return NextResponse.json({ error: clearTry.error.message }, { status: 400 });
      }
      const fb = await admin
        .from("students")
        .update({ exam_hall_id: null, hall_seat_no: null })
        .eq("exam_hall_id", hallId);
      if (fb.error) return NextResponse.json({ error: fb.error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "assign_slots") {
    const slots: SlotUpdate[] = Array.isArray(body.slots) ? body.slots : [];
    if (!slots.length) {
      return NextResponse.json({ ok: true, updated: 0 });
    }
    const { error } = await applyStudentSlots(admin, slots);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, updated: slots.length });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
