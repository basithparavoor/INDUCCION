import { NextRequest, NextResponse } from "next/server";
import { verifyWingCaller } from "@/lib/serverCampWing";
import { extractCampMeta, withCampMeta } from "@/lib/campWing";
import { resolvePermissions } from "@/lib/permissions";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const auth = await verifyWingCaller(req, {
    bodyWing: body?.wing,
    requireWrite: true,
  });
  if ("error" in auth) return auth.error;

  const { callerProfile, roleTemplates, campAccess, wing, admin, userClient } = auth;
  const callerPerms = resolvePermissions(
    callerProfile.role,
    roleTemplates,
    callerProfile.permissions
  );
  const isSuper = callerProfile.role === "super_admin";
  const isGirlsMgr =
    wing === "girls" &&
    campAccess.primaryWing === "girls" &&
    campAccess.girlsAccess === "full" &&
    (campAccess.isSubAdmin || campAccess.isCampusPrincipal || callerPerms.users?.edit);

  if (!isSuper && !isGirlsMgr) {
    return NextResponse.json(
      { error: "Only Super Admin or Girls Camp Sub-Admin/Principal can manage roles." },
      { status: 403 }
    );
  }

  const roleKey = String(body?.role || "").trim();
  const displayName = String(body?.display_name || "").trim();
  const description = String(body?.description || "").trim();
  const rawPerms = body?.permissions || {};

  if (!roleKey || !displayName) {
    return NextResponse.json(
      { error: "Role key and display name are required." },
      { status: 400 }
    );
  }

  if (roleKey === "super_admin" && !isSuper) {
    return NextResponse.json({ error: "Cannot modify Super Admin role." }, { status: 403 });
  }

  if (!isSuper) {
    const existingMeta = extractCampMeta(roleTemplates[roleKey]);
    if (existingMeta?.primaryWing === "boys") {
      return NextResponse.json(
        { error: "Cannot modify Boys Camp roles from Girls Camp." },
        { status: 403 }
      );
    }
  }

  const finalPerms = !isSuper
    ? withCampMeta(rawPerms, {
        primaryWing: "girls",
        boysAccess: "none",
        girlsAccess: "full",
      })
    : body?.campWing === "girls"
    ? withCampMeta(rawPerms, {
        primaryWing: "girls",
        boysAccess: roleKey === "girls_sub_admin" ? "view" : "none",
        girlsAccess: "full",
        ...(roleKey === "girls_sub_admin" ? { isSubAdmin: true } : {}),
      })
    : rawPerms;

  const db = admin || userClient;
  const { error } = await db.from("role_permissions").upsert(
    {
      role: roleKey,
      display_name: displayName,
      description,
      is_system: Boolean(body?.is_system && isSuper),
      permissions: finalPerms,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "role" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, role: roleKey });
}

export async function DELETE(req: NextRequest) {
  const auth = await verifyWingCaller(req, { requireWrite: true });
  if ("error" in auth) return auth.error;

  const { callerProfile, roleTemplates, campAccess, wing, admin, userClient } = auth;
  const callerPerms = resolvePermissions(
    callerProfile.role,
    roleTemplates,
    callerProfile.permissions
  );
  const isSuper = callerProfile.role === "super_admin";
  const isGirlsMgr =
    wing === "girls" &&
    campAccess.primaryWing === "girls" &&
    campAccess.girlsAccess === "full" &&
    (campAccess.isSubAdmin || campAccess.isCampusPrincipal || callerPerms.users?.delete);

  if (!isSuper && !isGirlsMgr) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const roleKey = String(req.nextUrl.searchParams.get("role") || "").trim();
  if (!roleKey || roleKey === "super_admin" || roleKey === "girls_sub_admin") {
    return NextResponse.json({ error: "Protected system role cannot be deleted." }, { status: 400 });
  }

  if (!isSuper) {
    const existingMeta = extractCampMeta(roleTemplates[roleKey]);
    if (existingMeta?.primaryWing !== "girls") {
      return NextResponse.json(
        { error: "Only custom Girls Camp roles can be deleted here." },
        { status: 403 }
      );
    }
  }

  const db = admin || userClient;
  const { error } = await db.from("role_permissions").delete().eq("role", roleKey);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
