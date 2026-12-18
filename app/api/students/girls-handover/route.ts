import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolvePermissions } from "@/lib/permissions";

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function verifyAdminCaller(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return { error: NextResponse.json({ error: "Env missing." }, { status: 500 }) };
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

  const allowedRoles = new Set(["super_admin", "camp_director", "camp_coordinator"]);
  if (!allowedRoles.has(callerProfile.role)) {
    const { data: rps } = await userClient.from("role_permissions").select("role,permissions");
    const tplMap: Record<string, any> = {};
    (rps || []).forEach((r: any) => {
      if (r.role && r.permissions) tplMap[r.role] = r.permissions;
    });
    const perms = resolvePermissions(
      callerProfile.role,
      tplMap,
      callerProfile.permissions || {}
    );
    if (!perms.students?.delete) {
      return {
        error: NextResponse.json(
          { error: "Admin / student delete permission required." },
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

  const auth = await verifyAdminCaller(req);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const mode = body.mode === "archive" ? "archive" : "delete";

  const { data: girls, error: fetchErr } = await admin
    .from("students")
    .select("id,gender")
    .ilike("gender", "female");

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 400 });
  }

  const ids = (girls || []).map((g: any) => g.id).filter(Boolean);
  if (ids.length === 0) {
    return NextResponse.json({ ok: true, count: 0, mode });
  }

  if (mode === "archive") {
    const { error: archErr } = await admin
      .from("students")
      .update({
        archived: true,
        arrived: false,
        team_id: null,
        dormitory_id: null,
        dorm_seat_index: null,
        dorm_seat_no: null,
      })
      .in("id", ids);

    if (archErr) {
      return NextResponse.json({ error: archErr.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, count: ids.length, mode });
  }

  // Permanent removal after Girls Campus Principal handover
  const { error: delErr } = await admin.from("students").delete().in("id", ids);
  if (delErr) {
    return NextResponse.json({ error: delErr.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, count: ids.length, mode });
}
