import { NextRequest, NextResponse } from "next/server";
import { resolvePermissions } from "@/lib/permissions";
import { verifyWingCaller } from "@/lib/serverCampWing";

const ALLOWED_ROLES = new Set([
  "super_admin",
  "girls_sub_admin",
  "camp_director",
  "camp_coordinator",
  "registration",
  "academic",
]);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const auth = await verifyWingCaller(req, {
    bodyWing: body?.wing,
    requireWrite: true,
  });
  if ("error" in auth) return auth.error;

  const { callerProfile, roleTemplates, targetCampId, boysCampId, girlsCampId, wing } = auth;
  if (callerProfile.role === "divisional_head" || callerProfile.role === "sub_user") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!ALLOWED_ROLES.has(callerProfile.role)) {
    const perms = resolvePermissions(
      callerProfile.role,
      roleTemplates,
      callerProfile.permissions || {}
    );
    const allowed =
      perms.counter?.edit ||
      perms.attendance?.edit ||
      perms.students?.edit ||
      perms.teams?.edit;
    if (!allowed) {
      return NextResponse.json(
        { error: "Permission denied for arrival check-in assignment." },
        { status: 403 }
      );
    }
  }

  const admin = auth.admin || auth.userClient;

  const rawIds: string[] = Array.isArray(body.studentIds)
    ? body.studentIds.map((x: any) => String(x || "").trim()).filter(Boolean)
    : body.studentId
    ? [String(body.studentId).trim()]
    : [];

  if (rawIds.length === 0) {
    return NextResponse.json({ ok: true, students: [] });
  }

  // Load ordered teams & current member counts once
  const { data: teamsRaw, error: teamsErr } = await admin
    .from("teams")
    .select("*")
    .order("code", { ascending: true });

  if (teamsErr) {
    return NextResponse.json({ error: teamsErr.message }, { status: 400 });
  }

  const teams = (teamsRaw || []).sort((a: any, b: any) => {
    const oa = Number(a.display_order ?? 999);
    const ob = Number(b.display_order ?? 999);
    if (oa !== ob) return oa - ob;
    return String(a.code || "").localeCompare(String(b.code || ""), undefined, {
      numeric: true,
    });
  });

  const { data: activeWithTeams } = await admin
    .from("students")
    .select("id,team_id,camp_id")
    .or("archived.is.null,archived.eq.false")
    .not("team_id", "is", null);

  const teamCounts = new Map<string, number>();
  (activeWithTeams || []).forEach((s: any) => {
    if (s.team_id) {
      teamCounts.set(s.team_id, (teamCounts.get(s.team_id) || 0) + 1);
    }
  });

  const updatedStudents: any[] = [];
  let teamFull = false;

  for (const sid of rawIds) {
    const { data: initialSt } = await admin
      .from("students")
      .select("*")
      .eq("id", sid)
      .maybeSingle();

    if (!initialSt || initialSt.archived || !initialSt.arrived) continue;

    const isFemale = String(initialSt.gender || "").trim().toUpperCase() === "FEMALE";
    const expectedCampId = isFemale
      ? girlsCampId || targetCampId
      : boysCampId || targetCampId;
    if (
      (wing === "girls" && !isFemale) ||
      (wing === "boys" && isFemale)
    ) {
      continue;
    }

    let current = initialSt;
    if (expectedCampId && current.camp_id !== expectedCampId) {
      await admin
        .from("students")
        .update({ camp_id: expectedCampId })
        .eq("id", sid);
      current = { ...current, camp_id: expectedCampId };
    }

    // 1. Auto-assign Dorm Seat if missing (uses DB RPC if present)
    if (!current.dormitory_id || !current.dorm_seat_no) {
      try {
        await admin.rpc("auto_assign_dorm_seat", { p_student_id: sid });
      } catch {
        // Ignore if dormitories or RPC not configured
      }
    }

    // 2. Auto-assign Team strictly within the student's camp (Boys -> Boys teams, Girls -> Girls teams)
    if (!current.team_id && teams.length > 0) {
      let rpcWorked = false;
      try {
        const { error: rpcErr } = await admin.rpc("auto_assign_student_team", {
          p_student_id: sid,
        });
        if (!rpcErr) rpcWorked = true;
      } catch {
        rpcWorked = false;
      }

      if (rpcWorked) {
        const { data: afterRpc } = await admin
          .from("students")
          .select("*")
          .eq("id", sid)
          .single();
        if (afterRpc) {
          current = afterRpc;
          if (current.team_id) {
            teamCounts.set(current.team_id, (teamCounts.get(current.team_id) || 0) + 1);
          }
        }
      }

      if (!current.team_id) {
        const candidateTeams = teams.filter((t: any) =>
          expectedCampId ? t.camp_id === expectedCampId : true
        );
        const target = candidateTeams.find((t: any) => {
          const cap = Number.isFinite(Number(t.max_capacity))
            ? Number(t.max_capacity)
            : 20;
          if (cap <= 0) return false;
          return (teamCounts.get(t.id) || 0) < cap;
        });

        if (target) {
          const { data: patched } = await admin
            .from("students")
            .update({ team_id: target.id })
            .eq("id", sid)
            .is("team_id", null)
            .select("*")
            .maybeSingle();
          if (patched) {
            current = patched;
            if (patched.team_id === target.id) {
              teamCounts.set(target.id, (teamCounts.get(target.id) || 0) + 1);
            }
          }
        } else {
          teamFull = true;
        }
      }
    }

    const { data: fresh } = await admin
      .from("students")
      .select("*")
      .eq("id", sid)
      .maybeSingle();
    updatedStudents.push(fresh || current);
  }

  return NextResponse.json({
    ok: true,
    students: updatedStudents,
    teamFull,
  });
}
