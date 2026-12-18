import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  createEmptyTeachingModulesStore,
  extractGoogleDriveInfo,
  normalizeTeachingModulesStore,
  type ModuleAttachment,
  type TeachingModule,
  type TeachingModulesStore,
} from "@/lib/teachingModules";
import { resolvePermissions } from "@/lib/permissions";

const BUCKET = "camp-config";
const STORE_PATH = "teaching-modules.json";
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const MANAGE_ROLES = new Set([
  "super_admin",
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
    .select("id,full_name,role,active,permissions")
    .eq("id", userData.user.id)
    .single();

  if (!callerProfile || !callerProfile.active) {
    return { error: NextResponse.json({ error: "Inactive account" }, { status: 403 }) };
  }

  if (callerProfile.role === "divisional_head" || callerProfile.role === "sub_user") {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  let canManage = MANAGE_ROLES.has(callerProfile.role);
  if (!canManage) {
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
    canManage = Boolean(perms.schedule?.create || perms.schedule?.edit);
  }

  return {
    callerId: callerProfile.id,
    callerName: callerProfile.full_name || "Admin",
    role: callerProfile.role,
    canManage,
  };
}

async function ensureBucket(admin: any) {
  const { data: buckets } = await admin.storage.listBuckets();
  const exists = (buckets || []).some((b: any) => b.name === BUCKET);
  if (!exists) {
    await admin.storage.createBucket(BUCKET, { public: false });
  }
}

export async function readModulesStore(admin: any): Promise<TeachingModulesStore> {
  await ensureBucket(admin);
  const { data, error } = await admin.storage.from(BUCKET).download(STORE_PATH);
  if (error || !data) {
    return createEmptyTeachingModulesStore();
  }
  try {
    const text = await data.text();
    return normalizeTeachingModulesStore(JSON.parse(text));
  } catch {
    return createEmptyTeachingModulesStore();
  }
}

async function writeModulesStore(admin: any, store: TeachingModulesStore) {
  await ensureBucket(admin);
  const normalized = normalizeTeachingModulesStore({
    ...store,
    updatedAt: new Date().toISOString(),
  });
  const payload = JSON.stringify(
    { ...normalized, updatedAt: new Date().toISOString() },
    null,
    2
  );
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(STORE_PATH, new Blob([payload], { type: "application/json" }), {
      upsert: true,
      contentType: "application/json",
    });
  if (error) throw new Error(error.message);
  return normalized;
}

async function signModuleUrls(
  admin: any,
  modules: TeachingModule[]
): Promise<TeachingModule[]> {
  return Promise.all(
    modules.map(async (m) => {
      const signedAtts = await Promise.all(
        (m.attachments || []).map(async (att) => {
          if (att.sourceType === "upload" && att.storagePath) {
            const [{ data: prev }, { data: dl }] = await Promise.all([
              admin.storage
                .from(BUCKET)
                .createSignedUrl(att.storagePath, 60 * 60 * 12),
              admin.storage
                .from(BUCKET)
                .createSignedUrl(att.storagePath, 60 * 60 * 12, {
                  download: att.fileName || att.title || "document",
                }),
            ]);
            return {
              ...att,
              previewUrl: prev?.signedUrl || null,
              downloadUrl: dl?.signedUrl || prev?.signedUrl || null,
            };
          }

          if (att.originalUrl) {
            const info = extractGoogleDriveInfo(att.originalUrl);
            return {
              ...att,
              driveKind: att.driveKind || info.driveKind,
              driveFileId: att.driveFileId || info.fileId,
              previewUrl: info.previewUrl,
              downloadUrl: info.directDownloadUrl,
            };
          }

          return att;
        })
      );
      return { ...m, attachments: signedAtts };
    })
  );
}

export async function GET(req: NextRequest) {
  const admin = getAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is missing." },
      { status: 500 }
    );
  }

  const auth = await verifyCaller(req);
  if ("error" in auth) return auth.error;

  const store = await readModulesStore(admin);
  const visible = auth.canManage
    ? store.modules
    : store.modules.filter((m) => m.published !== false);

  const modulesWithUrls = await signModuleUrls(admin, visible);

  return NextResponse.json({
    ok: true,
    canManage: auth.canManage,
    modules: modulesWithUrls,
  });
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

  if (!auth.canManage) {
    return NextResponse.json(
      { error: "Only Admin / Academic accounts can manage teaching modules." },
      { status: 403 }
    );
  }

  const contentType = req.headers.get("content-type") || "";

  // File upload via multipart/form-data
  if (contentType.includes("multipart/form-data")) {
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
  const body = await req.json();
  const action = String(body.action || "");
  const store = await readModulesStore(admin);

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

    const saved = await writeModulesStore(admin, { modules: nextModules });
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
    const saved = await writeModulesStore(admin, { modules: nextModules });
    const modulesWithUrls = await signModuleUrls(admin, saved.modules);
    return NextResponse.json({ ok: true, modules: modulesWithUrls });
  }

  if (action === "delete_module") {
    const moduleId = String(body.moduleId || "");
    const target = store.modules.find((m) => m.id === moduleId);
    if (target) {
      const storagePaths = target.attachments
        .filter((a) => a.sourceType === "upload" && a.storagePath)
        .map((a) => a.storagePath as string);
      if (storagePaths.length > 0) {
        await admin.storage.from(BUCKET).remove(storagePaths);
      }
    }
    const nextModules = store.modules.filter((m) => m.id !== moduleId);
    const saved = await writeModulesStore(admin, { modules: nextModules });
    const modulesWithUrls = await signModuleUrls(admin, saved.modules);
    return NextResponse.json({ ok: true, modules: modulesWithUrls });
  }

  if (action === "delete_file") {
    const storagePath = String(body.storagePath || "");
    if (storagePath && storagePath.startsWith("modules/")) {
      await admin.storage.from(BUCKET).remove([storagePath]);
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
