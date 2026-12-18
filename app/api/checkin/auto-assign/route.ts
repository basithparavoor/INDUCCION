import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolvePermissions } from "@/lib/permissions";

const ALLOWED_ROLES = new Set([
  "super_admin",
  "camp_director",
  "camp_coordinator",
  "registration",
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
    .select("id,role,active,permissions")
    .eq("id", userData.user.id)
    .single();

  if (!callerProfile || !callerProfile.active) {
    return { error: NextResponse.json({ error: "Inactive account" }, { status: 403 }) };
  }

  if (callerProfile.role === "divisional_head" || callerProfile.role === "sub_user") {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  if (!ALLOWED_ROLES.has(callerProfile.role)) {
    const { data: rps } = await userClient
      .from("role_permissions")
      .select("role,permissions");
    const tplMap: Record<string, any> = {};
    (rps || []).forEach((r: any) => {
      if (r.role && r.permissions) tplMap[r.role] = r.permissions;
    });
    const perms = resolvePermissions(
      callerProfile.role,
      tplMap,
      callerProfile.permissions || {}
    );
    const allowed =
      perms.counter?.edit ||
      perms.attendance?.edit ||
      perms.students?.edit ||
      perms.teams?.edit;
    if (!allowed) {
      return {
        error: NextResponse.json(
          { error: "Permission denied for arrival check-in assignment." },
          { status: 403 }
        ),
      };
    }
  }

  return { callerId: callerProfile.id };
}

export async function POST(req: NextRequest) {
  const admin = getAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is missing." },
      { status: 500 }
    );
  }

  const auth = await verifyCaller(req);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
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
  let skippedGirls = 0;

  for (const sid of rawIds) {
    const { data: initialSt } = await admin
      .from("students")
      .select("*")
      .eq("id", sid)
      .maybeSingle();

    if (!initialSt || initialSt.archived || !initialSt.arrived) continue;
    // Camp is for Boys only; Girls are data collection only
    if (String(initialSt.gender || "").trim().toUpperCase() === "FEMALE") {
      skippedGirls += 1;
      continue;
    }
    let current = initialSt;

    // 1. Auto-assign Dorm Seat if missing (uses DB RPC if present)
    if (!current.dormitory_id || !current.dorm_seat_no) {
      try {
        await admin.rpc("auto_assign_dorm_seat", { p_student_id: sid });
      } catch {
        // Ignore if dormitories or RPC not configured
      }
    }

    // 2. Auto-assign Team if missing (tries DB RPC first, falls back to sequential capacity fill)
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
        const candidateTeams = teams.filter(
          (t: any) => !current.camp_id || !t.camp_id || t.camp_id === current.camp_id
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
