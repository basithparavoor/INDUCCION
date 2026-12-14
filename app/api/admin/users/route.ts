import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function verifySuperAdmin(req: NextRequest) {
  const admin = getAdminClient();
  if (!admin) {
    return {
      error: NextResponse.json(
        {
          error:
            "SUPABASE_SERVICE_ROLE_KEY is not configured on the server. Add it as a server-only environment variable (without NEXT_PUBLIC_) in .env.local and Vercel to create or delete Auth users.",
        },
        { status: 501 }
      ),
    };
  }

  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData?.user) {
    return { error: NextResponse.json({ error: "Invalid session" }, { status: 401 }) };
  }

  const { data: callerProfile } = await admin
    .from("profiles")
    .select("id,role,active")
    .eq("id", userData.user.id)
    .single();

  if (!callerProfile || !callerProfile.active || callerProfile.role !== "super_admin") {
    return {
      error: NextResponse.json(
        { error: "Only active super_admin accounts can manage Auth users." },
        { status: 403 }
      ),
    };
  }

  return { admin, callerId: userData.user.id };
}

export async function GET(req: NextRequest) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ configured: false, users: [] });
  }

  const check = await verifySuperAdmin(req);
  if ("error" in check) return check.error;

  const { admin } = check;
  const [{ data: usersPage, error: listErr }, { data: profiles }] = await Promise.all([
    admin.auth.admin.listUsers({ perPage: 200 }),
    admin.from("profiles").select("*").order("created_at", { ascending: false }),
  ]);

  if (listErr) {
    return NextResponse.json({ error: listErr.message }, { status: 400 });
  }

  const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]));
  const combined = (usersPage?.users || []).map((u) => {
    const prof: any = profileMap.get(u.id);
    return {
      id: u.id,
      email: u.email || prof?.email || "",
      full_name: prof?.full_name || u.user_metadata?.full_name || "Unnamed User",
      role: prof?.role || "viewer",
      active: prof?.active ?? true,
      permissions: prof?.permissions || {},
      last_sign_in_at: u.last_sign_in_at || null,
      created_at: prof?.created_at || u.created_at,
    };
  });

  return NextResponse.json({ configured: true, users: combined });
}

export async function POST(req: NextRequest) {
  const check = await verifySuperAdmin(req);
  if ("error" in check) return check.error;

  const { admin } = check;
  const body = await req.json();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const fullName = String(body.full_name || "").trim();
  const role = String(body.role || "viewer");
  const active = body.active !== false;
  const permissions = body.permissions || {};

  if (!email || !password || !fullName) {
    return NextResponse.json(
      { error: "Email, password, and full name are required." },
      { status: 400 }
    );
  }

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (createErr || !created.user) {
    return NextResponse.json(
      { error: createErr?.message || "Failed to create Auth user." },
      { status: 400 }
    );
  }

  const { error: profErr } = await admin.from("profiles").upsert({
    id: created.user.id,
    email,
    full_name: fullName,
    role,
    active,
    permissions,
  });

  if (profErr) {
    return NextResponse.json({ error: profErr.message }, { status: 400 });
  }

  return NextResponse.json({ id: created.user.id, email });
}

export async function PATCH(req: NextRequest) {
  const check = await verifySuperAdmin(req);
  if ("error" in check) return check.error;

  const { admin } = check;
  const body = await req.json();
  const id = String(body.id || "");
  if (!id) {
    return NextResponse.json({ error: "User id is required." }, { status: 400 });
  }

  const authUpdates: Record<string, any> = {};
  if (body.email) authUpdates.email = String(body.email).trim().toLowerCase();
  if (body.password) authUpdates.password = String(body.password);
  if (body.full_name) authUpdates.user_metadata = { full_name: String(body.full_name).trim() };

  if (Object.keys(authUpdates).length > 0) {
    const { error: authErr } = await admin.auth.admin.updateUserById(id, authUpdates);
    if (authErr) {
      return NextResponse.json({ error: authErr.message }, { status: 400 });
    }
  }

  const profileUpdates: Record<string, any> = {};
  if (body.email !== undefined) profileUpdates.email = String(body.email).trim().toLowerCase();
  if (body.full_name !== undefined) profileUpdates.full_name = String(body.full_name).trim();
  if (body.role !== undefined) profileUpdates.role = String(body.role);
  if (body.active !== undefined) profileUpdates.active = Boolean(body.active);
  if (body.permissions !== undefined) profileUpdates.permissions = body.permissions || {};

  if (Object.keys(profileUpdates).length > 0) {
    const { error: profErr } = await admin
      .from("profiles")
      .update(profileUpdates)
      .eq("id", id);
    if (profErr) {
      return NextResponse.json({ error: profErr.message }, { status: 400 });
    }
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const check = await verifySuperAdmin(req);
  if ("error" in check) return check.error;

  const { admin, callerId } = check;
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id") || "";
  if (!id) {
    return NextResponse.json({ error: "User id is required." }, { status: 400 });
  }
  if (id === callerId) {
    return NextResponse.json(
      { error: "You cannot delete your own active super_admin account." },
      { status: 400 }
    );
  }

  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
