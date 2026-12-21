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

  const assignDormOnly = Boolean(body?.assignDormOnly);
  const assignTeamOnly = Boolean(body?.assignTeamOnly);

  // Load ordered teams, dorms & current assignments once
  const [{ data: teamsRaw, error: teamsErr }, { data: dormsRaw }] = await Promise.all([
    admin.from("teams").select("*").order("code", { ascending: true }),
    admin.from("dormitories").select("*").order("display_order", { ascending: true }),
  ]);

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

  const dorms = (dormsRaw || []).sort(
    (a: any, b: any) => Number(a.display_order ?? 999) - Number(b.display_order ?? 999)
  );

  const { data: activeAssigned } = await admin
    .from("students")
    .select("id,team_id,dormitory_id,dorm_seat_index,camp_id")
    .or("archived.is.null,archived.eq.false");

  const teamCounts = new Map<string, number>();
  const dormOccupied = new Map<string, Set<number>>();
  (activeAssigned || []).forEach((s: any) => {
    if (s.team_id) {
      teamCounts.set(s.team_id, (teamCounts.get(s.team_id) || 0) + 1);
    }
    if (s.dormitory_id && s.dorm_seat_index) {
      if (!dormOccupied.has(s.dormitory_id)) dormOccupied.set(s.dormitory_id, new Set());
      dormOccupied.get(s.dormitory_id)!.add(Number(s.dorm_seat_index));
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

    // 1. Auto-assign Dorm Seat if missing (camp-scoped RPC + TS fallback)
    if (!assignTeamOnly && (!current.dormitory_id || !current.dorm_seat_no)) {
      try {
        await admin.rpc("auto_assign_dorm_seat", { p_student_id: sid });
        const { data: afterDormRpc } = await admin
          .from("students")
          .select("*")
          .eq("id", sid)
          .maybeSingle();
        if (afterDormRpc) current = afterDormRpc;
      } catch {
        // Ignore if dormitories or RPC not configured
      }

      if ((!current.dormitory_id || !current.dorm_seat_no) && dorms.length > 0) {
        const candidateDorms = dorms.filter((d: any) => {
          if (expectedCampId && d.camp_id && d.camp_id !== expectedCampId) return false;
          const scope = String(d.gender_scope || "ALL").toUpperCase();
          if (scope !== "ALL") {
            if (isFemale && scope !== "FEMALE") return false;
            if (!isFemale && scope !== "MALE") return false;
          }
          return true;
        });

        for (const d of candidateDorms) {
          const maxSeats = Number(d.max_seats || 0);
          const occ = dormOccupied.get(d.id) || new Set<number>();
          let freeIdx: number | null = null;
          for (let idx = 1; idx <= maxSeats; idx++) {
            if (!occ.has(idx)) {
              freeIdx = idx;
              break;
            }
          }
          if (freeIdx !== null) {
            const customLabel = Array.isArray(d.seat_numbers)
              ? d.seat_numbers[freeIdx - 1]
              : null;
            const seatNo =
              customLabel && String(customLabel).trim()
                ? String(customLabel).trim()
                : `${d.seat_prefix || ""}${String(
                    Number(d.seat_start_number || 1) + freeIdx - 1
                  ).padStart(2, "0")}`;
            const { data: patchedDorm } = await admin
              .from("students")
              .update({
                dormitory_id: d.id,
                dorm_seat_index: freeIdx,
                dorm_seat_no: seatNo,
              })
              .eq("id", sid)
              .is("dormitory_id", null)
              .select("*")
              .maybeSingle();
            if (patchedDorm) {
              current = patchedDorm;
              if (!dormOccupied.has(d.id)) dormOccupied.set(d.id, new Set());
              dormOccupied.get(d.id)!.add(freeIdx);
            }
            break;
          }
        }
      }
    }

    // 2. Auto-assign Team strictly within the student's camp (Boys -> Boys teams, Girls -> Girls teams)
    if (!assignDormOnly && !current.team_id && teams.length > 0) {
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
