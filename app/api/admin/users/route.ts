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

async function verifyCaller(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return {
      error: NextResponse.json(
        { error: "Supabase public environment variables are missing." },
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

  if (!callerProfile || !callerProfile.active || callerProfile.role !== "super_admin") {
    return {
      error: NextResponse.json(
        { error: "Only active super_admin accounts can manage users." },
        { status: 403 }
      ),
    };
  }

  return { url, anonKey, userClient, callerId: userData.user.id };
}

export async function GET(req: NextRequest) {
  const admin = getAdminClient();
  if (!admin) {
    return NextResponse.json({ configured: false, users: [] });
  }

  const check = await verifyCaller(req);
  if ("error" in check) return check.error;

  const [{ data: usersPage, error: listErr }, { data: profiles }, { data: vaultRows }] =
    await Promise.all([
      admin.auth.admin.listUsers({ perPage: 200 }),
      admin.from("profiles").select("*").order("created_at", { ascending: false }),
      admin.from("user_credentials_vault").select("user_id,visible_password"),
    ]);

  if (listErr) {
    return NextResponse.json({ error: listErr.message }, { status: 400 });
  }

  const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]));
  const vaultMap = new Map(
    (vaultRows || []).map((v: any) => [v.user_id, v.visible_password])
  );
  const combined = (usersPage?.users || []).map((u) => {
    const prof: any = profileMap.get(u.id);
    return {
      id: u.id,
      email: u.email || prof?.email || "",
      full_name: prof?.full_name || u.user_metadata?.full_name || "Unnamed User",
      role: prof?.role || "viewer",
      staff_code: prof?.staff_code || "",
      division: prof?.division || "",
      zone: prof?.zone || "",
      parent_user_id: prof?.parent_user_id || null,
      active: prof?.active ?? true,
      permissions: prof?.permissions || {},
      visible_password: vaultMap.get(u.id) || null,
      last_sign_in_at: u.last_sign_in_at || null,
      created_at: prof?.created_at || u.created_at,
    };
  });

  return NextResponse.json({ configured: true, users: combined });
}

export async function POST(req: NextRequest) {
  const check = await verifyCaller(req);
  if ("error" in check) return check.error;

  const body = await req.json();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const fullName = String(body.full_name || "").trim();
  const role = String(body.role || "viewer");
  const staffCode = body.staff_code ? String(body.staff_code).trim() : null;
  const division = body.division ? String(body.division).trim() : null;
  const zone = body.zone ? String(body.zone).trim() : null;
  const parentUserId = body.parent_user_id ? String(body.parent_user_id) : null;
  const active = body.active !== false;
  const permissions = body.permissions || {};

  if (!email || !password || !fullName) {
    return NextResponse.json(
      { error: "Email, password, and full name are required." },
      { status: 400 }
    );
  }

  const admin = getAdminClient();
  if (admin) {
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
      staff_code: staffCode,
      division,
      zone,
      parent_user_id: parentUserId,
      active,
      permissions,
    });

    if (profErr) {
      return NextResponse.json({ error: profErr.message }, { status: 400 });
    }

    return NextResponse.json({ id: created.user.id, email });
  }

  const { url, anonKey, userClient } = check;
  const signupClient = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: signedUp, error: signUpErr } = await signupClient.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  });

  if (signUpErr || !signedUp.user) {
    return NextResponse.json(
      { error: signUpErr?.message || "Failed to create user." },
      { status: 400 }
    );
  }

  if (Array.isArray(signedUp.user.identities) && signedUp.user.identities.length === 0) {
    return NextResponse.json(
      { error: "A user with this email address already exists." },
      { status: 400 }
    );
  }

  await userClient.rpc("admin_confirm_user", { target_user_id: signedUp.user.id });

  const { error: profErr } = await userClient.from("profiles").upsert({
    id: signedUp.user.id,
    email,
    full_name: fullName,
    role,
    staff_code: staffCode,
    division,
    zone,
    parent_user_id: parentUserId,
    active,
    permissions,
  });

  if (profErr) {
    return NextResponse.json({ error: profErr.message }, { status: 400 });
  }

  const vaultDb = getAdminClient() || userClient;
  await vaultDb.from("user_credentials_vault").upsert({
    user_id: signedUp.user.id,
    visible_password: password,
    updated_at: new Date().toISOString(),
  });

  return NextResponse.json({ id: signedUp.user.id, email });
}

export async function PATCH(req: NextRequest) {
  const check = await verifyCaller(req);
  if ("error" in check) return check.error;

  const body = await req.json();
  const id = String(body.id || "");
  if (!id) {
    return NextResponse.json({ error: "User id is required." }, { status: 400 });
  }

  const admin = getAdminClient();
  if (admin) {
    const authUpdates: Record<string, any> = {};
    if (body.email) authUpdates.email = String(body.email).trim().toLowerCase();
    if (body.password) authUpdates.password = String(body.password);
    if (body.full_name) {
      authUpdates.user_metadata = { full_name: String(body.full_name).trim() };
    }

    if (Object.keys(authUpdates).length > 0) {
      const { error: authErr } = await admin.auth.admin.updateUserById(id, authUpdates);
      if (authErr) {
        return NextResponse.json({ error: authErr.message }, { status: 400 });
      }
    }
  }

  const db = admin || check.userClient;
  const profileUpdates: Record<string, any> = {};
  if (body.email !== undefined) profileUpdates.email = String(body.email).trim().toLowerCase();
  if (body.full_name !== undefined) profileUpdates.full_name = String(body.full_name).trim();
  if (body.role !== undefined) profileUpdates.role = String(body.role);
  if (body.staff_code !== undefined) {
    profileUpdates.staff_code = body.staff_code ? String(body.staff_code).trim() : null;
  }
  if (body.division !== undefined) {
    profileUpdates.division = body.division ? String(body.division).trim() : null;
  }
  if (body.zone !== undefined) {
    profileUpdates.zone = body.zone ? String(body.zone).trim() : null;
  }
  if (body.parent_user_id !== undefined) {
    profileUpdates.parent_user_id = body.parent_user_id ? String(body.parent_user_id) : null;
  }
  if (body.active !== undefined) profileUpdates.active = Boolean(body.active);
  if (body.permissions !== undefined) profileUpdates.permissions = body.permissions || {};

  if (Object.keys(profileUpdates).length > 0) {
    const { error: profErr } = await db
      .from("profiles")
      .update(profileUpdates)
      .eq("id", id);
    if (profErr) {
      return NextResponse.json({ error: profErr.message }, { status: 400 });
    }
  }

  if (body.password) {
    await db.from("user_credentials_vault").upsert({
      user_id: id,
      visible_password: String(body.password),
      updated_at: new Date().toISOString(),
    });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const admin = getAdminClient();
  if (!admin) {
    return NextResponse.json(
      {
        error:
          "Deleting an Auth account requires SUPABASE_SERVICE_ROLE_KEY on the server. You can disable the user's access anytime by unchecking 'Account active' in Edit User.",
      },
      { status: 400 }
    );
  }

  const check = await verifyCaller(req);
  if ("error" in check) return check.error;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id") || "";
  if (!id) {
    return NextResponse.json({ error: "User id is required." }, { status: 400 });
  }
  if (id === check.callerId) {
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
