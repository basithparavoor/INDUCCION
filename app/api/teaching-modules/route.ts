import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  extractGoogleDriveInfo,
  type ModuleAttachment,
  type TeachingModule,
} from "@/lib/teachingModules";
import {
  CONFIG_BUCKET as BUCKET,
  ensureConfigBucket as ensureBucket,
  readModulesStore,
  writeModulesStore,
  signAttachmentList,
} from "@/lib/teachingModulesStorage";
import { resolvePermissions } from "@/lib/permissions";
import { userBelongsToWing } from "@/lib/campWing";
import { verifyWingCaller } from "@/lib/serverCampWing";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const MANAGE_ROLES = new Set([
  "super_admin",
  "girls_sub_admin",
  "camp_director",
  "camp_coordinator",
  "academic",
  "administrative_officer",
]);

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function verifyCaller(
  req: NextRequest,
  opts: { bodyWing?: any; requireWrite?: boolean } = {}
) {
  const auth = await verifyWingCaller(req, opts);
  if ("error" in auth) return auth;

  const { callerProfile, roleTemplates, wing, campAccess } = auth;
  if (callerProfile.role === "divisional_head" || callerProfile.role === "sub_user") {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  const perms = resolvePermissions(
    callerProfile.role,
    roleTemplates,
    callerProfile.permissions || {}
  );
  const canManageBase =
    MANAGE_ROLES.has(callerProfile.role) ||
    Boolean(perms.schedule?.create || perms.schedule?.edit);
  const isReadOnlyWing =
    (wing === "boys" && campAccess.boysAccess === "view") ||
    (wing === "girls" && campAccess.girlsAccess === "view");
  const canManage = !isReadOnlyWing && canManageBase;

  return {
    callerId: callerProfile.id,
    callerName: callerProfile.full_name || "Admin",
    role: callerProfile.role,
    canManage,
    userClient: auth.userClient,
    wing,
    roleTemplates,
  };
}

async function signModuleUrls(
  admin: any,
  modules: TeachingModule[]
): Promise<TeachingModule[]> {
  return Promise.all(
    modules.map(async (m) => ({
      ...m,
      attachments: await signAttachmentList(admin, m.attachments || []),
    }))
  );
}

function isModuleVisibleToUser(
  m: TeachingModule,
  callerId: string,
  callerRole: string
): boolean {
  if (m.published === false) return false;
  if ((m.targetScope || "all") !== "selected") return true;
  const userIds = Array.isArray(m.targetUserIds) ? m.targetUserIds.filter(Boolean) : [];
  const roles = Array.isArray(m.targetRoles) ? m.targetRoles.filter(Boolean) : [];
  // When specific users are selected, restrict visibility strictly to those selected users
  if (userIds.length > 0) {
    return userIds.includes(callerId);
  }
  if (roles.length > 0) {
    return roles.includes(callerRole);
  }
  return false;
}

export async function GET(req: NextRequest) {
  const auth = await verifyCaller(req);
  if ("error" in auth) return auth.error;

  const admin = getAdminClient();
  const db = admin || auth.userClient;

  const { searchParams } = new URL(req.url);
  const rawForUserId = String(searchParams.get("forUserId") || "").trim();
  const rawForUserRole = String(searchParams.get("forUserRole") || "").trim();
  const forUserId = auth.canManage ? rawForUserId : "";
  const forUserRole = auth.canManage ? rawForUserRole : "";
  const effectiveManage = auth.canManage && !forUserId;

  const store = await readModulesStore(admin, auth.userClient, auth.wing);
  const visible = effectiveManage
    ? store.modules
    : store.modules.filter((m) =>
        isModuleVisibleToUser(m, forUserId || auth.callerId, forUserRole || auth.role)
      );

  const [modulesWithUrls, staffRows] = await Promise.all([
    signModuleUrls(admin, visible),
    effectiveManage
      ? db
          .from("profiles")
          .select("id,full_name,email,role,permissions")
          .eq("active", true)
          .not("role", "in", "(divisional_head,sub_user)")
          .order("full_name")
          .then((r: any) =>
            (r.data || [])
              .filter((u: any) => userBelongsToWing(u, auth.wing, auth.roleTemplates))
              .map(({ id, full_name, email, role }: any) => ({ id, full_name, email, role }))
          )
      : Promise.resolve([]),
  ]);

  return NextResponse.json({
    ok: true,
    canManage: effectiveManage,
    modules: modulesWithUrls,
    staffOptions: staffRows,
    wing: auth.wing,
  });
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get("content-type") || "";
  const preBody = contentType.includes("multipart/form-data")
    ? null
    : await req.json().catch(() => ({}));
  const auth = await verifyCaller(req, {
    bodyWing: preBody?.wing,
    requireWrite: true,
  });
  if ("error" in auth) return auth.error;

  if (!auth.canManage) {
    return NextResponse.json(
      { error: "Only Admin / Academic accounts can manage teaching modules." },
      { status: 403 }
    );
  }

  const admin = getAdminClient();

  // File upload via multipart/form-data
  if (contentType.includes("multipart/form-data")) {
    if (!admin) {
      return NextResponse.json(
        {
          error:
            "File uploads require SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables. You can paste a Google Drive link in the meantime.",
        },
        { status: 400 }
      );
    }
    const form = await req.formData();
    const file = form.get("file");
    const customTitle = String(form.get("title") || "").trim();
    const folderId = String(form.get("moduleId") || "general")
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, "");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }
    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "File size must be between 1 byte and 25 MB." },
        { status: 400 }
      );
    }

    await ensureBucket(admin);
    const safeName = (file.name || "document")
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const attId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const storagePath = `modules/${folderId || "general"}/${attId}-${safeName || "file"}`;

    const buf = await file.arrayBuffer();
    const { error: upErr } = await admin.storage
      .from(BUCKET)
      .upload(storagePath, buf, {
        upsert: true,
        contentType: file.type || "application/octet-stream",
      });

    if (upErr) {
      return NextResponse.json({ error: upErr.message }, { status: 400 });
    }

    const [{ data: prev }, { data: dl }] = await Promise.all([
      admin.storage.from(BUCKET).createSignedUrl(storagePath, 60 * 60 * 12),
      admin.storage
        .from(BUCKET)
        .createSignedUrl(storagePath, 60 * 60 * 12, { download: file.name || safeName }),
    ]);

    const attachment: ModuleAttachment = {
      id: attId,
      title: customTitle || file.name || "Teaching Material",
      sourceType: "upload",
      fileName: file.name || safeName,
      mimeType: file.type || "application/octet-stream",
      fileSize: file.size,
      storagePath,
      originalUrl: null,
      driveKind: null,
      driveFileId: null,
      previewUrl: prev?.signedUrl || null,
      downloadUrl: dl?.signedUrl || prev?.signedUrl || null,
      createdAt: new Date().toISOString(),
    };

    return NextResponse.json({ ok: true, attachment });
  }

  // JSON operations
  const body = preBody || {};
  const action = String(body.action || "");
  const store = await readModulesStore(admin, auth.userClient, auth.wing);

  if (action === "save_module") {
    const incoming = body.module || {};
    const title = String(incoming.title || "").trim();
    if (!title) {
      return NextResponse.json({ error: "Module title is required." }, { status: 400 });
    }

    const modId = String(incoming.id || `mod_${Date.now()}`).trim();
    const existingIdx = store.modules.findIndex((m) => m.id === modId);
    const now = new Date().toISOString();

    const cleanAtts: ModuleAttachment[] = Array.isArray(incoming.attachments)
      ? incoming.attachments.map((a: any, idx: number) => {
          if (a.sourceType === "upload") {
            return {
              id: String(a.id || `att_${Date.now()}_${idx}`),
              title: String(a.title || a.fileName || "Document").trim(),
              sourceType: "upload",
              fileName: String(a.fileName || a.title || "document").trim(),
              mimeType: a.mimeType || null,
              fileSize: Number(a.fileSize || 0) || null,
              storagePath: a.storagePath || null,
              originalUrl: null,
              driveKind: null,
              driveFileId: null,
              createdAt: a.createdAt || now,
            };
          }
          const orig = String(a.originalUrl || "").trim();
          const info = extractGoogleDriveInfo(orig);
          const customTitle = String(a.title || "").trim();
          return {
            id: String(a.id || `att_${Date.now()}_${idx}`),
            title: customTitle || info.kindLabel,
            sourceType: info.isGoogleDrive ? "gdrive" : "url",
            fileName: String(a.fileName || `${customTitle || "document"}${info.suggestedExtension}`).trim(),
            mimeType: a.mimeType || null,
            fileSize: null,
            storagePath: null,
            originalUrl: orig,
            driveKind: info.driveKind,
            driveFileId: info.fileId,
            createdAt: a.createdAt || now,
          };
        })
      : [];

    const nextMod: TeachingModule = {
      id: modId,
      title,
      subject: String(incoming.subject || "").trim(),
      sessionLabel: String(incoming.sessionLabel || "").trim(),
      description: String(incoming.description || "").trim(),
      published: incoming.published !== false,
      targetScope: incoming.targetScope === "selected" ? "selected" : "all",
      targetUserIds: Array.isArray(incoming.targetUserIds)
        ? incoming.targetUserIds.map((x: any) => String(x)).filter(Boolean)
        : [],
      targetRoles: Array.isArray(incoming.targetRoles)
        ? incoming.targetRoles.map((x: any) => String(x)).filter(Boolean)
        : [],
      displayOrder:
        Number.isFinite(Number(incoming.displayOrder)) && Number(incoming.displayOrder) > 0
          ? Number(incoming.displayOrder)
          : existingIdx >= 0
          ? store.modules[existingIdx].displayOrder
          : store.modules.length + 1,
      attachments: cleanAtts,
      createdAt:
        existingIdx >= 0 ? store.modules[existingIdx].createdAt : incoming.createdAt || now,
      updatedAt: now,
      createdByName:
        existingIdx >= 0
          ? store.modules[existingIdx].createdByName || auth.callerName
          : auth.callerName,
    };

    const nextModules = [...store.modules];
    if (existingIdx >= 0) {
      nextModules[existingIdx] = nextMod;
    } else {
      nextModules.push(nextMod);
    }

    const saved = await writeModulesStore(admin, { modules: nextModules }, auth.userClient, auth.wing);
    const modulesWithUrls = await signModuleUrls(admin, saved.modules);
    return NextResponse.json({ ok: true, modules: modulesWithUrls });
  }

  if (action === "toggle_publish") {
    const moduleId = String(body.moduleId || "");
    const nextModules = store.modules.map((m) =>
      m.id === moduleId
        ? { ...m, published: !m.published, updatedAt: new Date().toISOString() }
        : m
    );
    const saved = await writeModulesStore(admin, { modules: nextModules }, auth.userClient, auth.wing);
    const modulesWithUrls = await signModuleUrls(admin, saved.modules);
    return NextResponse.json({ ok: true, modules: modulesWithUrls });
  }

  if (action === "delete_module") {
    const moduleId = String(body.moduleId || "");
    const target = store.modules.find((m) => m.id === moduleId);
    if (target && admin) {
      const storagePaths = target.attachments
        .filter((a) => a.sourceType === "upload" && a.storagePath)
        .map((a) => a.storagePath as string);
      if (storagePaths.length > 0) {
        await admin.storage.from(BUCKET).remove(storagePaths);
      }
    }
    const nextModules = store.modules.filter((m) => m.id !== moduleId);
    const saved = await writeModulesStore(admin, { modules: nextModules }, auth.userClient, auth.wing);
    const modulesWithUrls = await signModuleUrls(admin, saved.modules);
    return NextResponse.json({ ok: true, modules: modulesWithUrls });
  }

  if (action === "delete_file") {
    const storagePath = String(body.storagePath || "");
    if (admin && storagePath && storagePath.startsWith("modules/")) {
      await admin.storage.from(BUCKET).remove([storagePath]);
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
