import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  extractGoogleDriveInfo,
  type ModuleAttachment,
  type StaffNotice,
} from "@/lib/teachingModules";
import {
  CONFIG_BUCKET as BUCKET,
  ensureConfigBucket as ensureBucket,
  readStaffNoticesStore,
  writeStaffNoticesStore,
  signAttachmentList,
} from "@/lib/teachingModulesStorage";
import { resolvePermissions } from "@/lib/permissions";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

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
    canManage = Boolean(
      perms.staff?.edit || perms.staff?.create || perms.schedule?.edit || perms.schedule?.create
    );
  }

  return {
    callerId: callerProfile.id,
    callerName: callerProfile.full_name || "Admin",
    role: callerProfile.role,
    canManage,
    userClient,
  };
}

async function signNotices(admin: any, notices: StaffNotice[]): Promise<StaffNotice[]> {
  return Promise.all(
    notices.map(async (n) => ({
      ...n,
      attachments: await signAttachmentList(admin, n.attachments || []),
    }))
  );
}

function isNoticeVisibleToUser(n: StaffNotice, callerId: string, callerRole: string): boolean {
  if ((n.targetScope || "all") !== "selected") return true;
  if (Array.isArray(n.targetUserIds) && n.targetUserIds.includes(callerId)) return true;
  if (Array.isArray(n.targetRoles) && n.targetRoles.includes(callerRole)) return true;
  return false;
}

export async function GET(req: NextRequest) {
  const auth = await verifyCaller(req);
  if ("error" in auth) return auth.error;

  const admin = getAdminClient();
  const db = admin || auth.userClient;

  const { searchParams } = new URL(req.url);
  const forUserId = String(searchParams.get("forUserId") || "").trim();
  const forUserRole = String(searchParams.get("forUserRole") || "").trim();

  const store = await readStaffNoticesStore(admin, auth.userClient);
  const visible =
    auth.canManage && !forUserId
      ? store.notices
      : store.notices.filter((n) =>
          isNoticeVisibleToUser(n, forUserId || auth.callerId, forUserRole || auth.role)
        );

  const [signed, staffRows] = await Promise.all([
    signNotices(admin, visible),
    auth.canManage
      ? db
          .from("profiles")
          .select("id,full_name,email,role")
          .eq("active", true)
          .not("role", "in", "(divisional_head,sub_user)")
          .order("full_name")
          .then((r: any) => r.data || [])
      : Promise.resolve([]),
  ]);

  return NextResponse.json({
    ok: true,
    canManage: auth.canManage,
    notices: signed,
    staffOptions: staffRows,
  });
}

export async function POST(req: NextRequest) {
  const auth = await verifyCaller(req);
  if ("error" in auth) return auth.error;

  if (!auth.canManage) {
    return NextResponse.json(
      { error: "Only Admin / Academic / Staff managers can send staff notices." },
      { status: 403 }
    );
  }

  const admin = getAdminClient();
  const contentType = req.headers.get("content-type") || "";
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
    const folderId = String(form.get("noticeId") || "general")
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
    const storagePath = `notices/${folderId || "general"}/${attId}-${safeName || "file"}`;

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

    const [signedAtt] = await signAttachmentList(admin, [
      {
        id: attId,
        title: customTitle || file.name || "Document",
        sourceType: "upload",
        fileName: file.name || safeName,
        mimeType: file.type || "application/octet-stream",
        fileSize: file.size,
        storagePath,
        createdAt: new Date().toISOString(),
      },
    ]);

    return NextResponse.json({ ok: true, attachment: signedAtt });
  }

  const body = await req.json();
  const action = String(body.action || "");
  const store = await readStaffNoticesStore(admin, auth.userClient);

  if (action === "save_notice") {
    const incoming = body.notice || {};
    const title = String(incoming.title || "").trim();
    const messageBody = String(incoming.body || "").trim();
    if (!title || !messageBody) {
      return NextResponse.json(
        { error: "Notice title and message are required." },
        { status: 400 }
      );
    }

    const noticeId = String(incoming.id || `sn_${Date.now()}`).trim();
    const existingIdx = store.notices.findIndex((n) => n.id === noticeId);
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
            fileName: String(
              a.fileName || `${customTitle || "document"}${info.suggestedExtension}`
            ).trim(),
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

    const nextNotice: StaffNotice = {
      id: noticeId,
      title,
      body: messageBody,
      category:
        incoming.category === "duty" ||
        incoming.category === "class" ||
        incoming.category === "module"
          ? incoming.category
          : "general",
      priority:
        incoming.priority === "urgent" || incoming.priority === "important"
          ? incoming.priority
          : "normal",
      relatedLabel: String(incoming.relatedLabel || "").trim(),
      targetScope: incoming.targetScope === "selected" ? "selected" : "all",
      targetUserIds: Array.isArray(incoming.targetUserIds)
        ? incoming.targetUserIds.map((x: any) => String(x)).filter(Boolean)
        : [],
      targetRoles: Array.isArray(incoming.targetRoles)
        ? incoming.targetRoles.map((x: any) => String(x)).filter(Boolean)
        : [],
      attachments: cleanAtts,
      createdAt:
        existingIdx >= 0 ? store.notices[existingIdx].createdAt : incoming.createdAt || now,
      updatedAt: now,
      createdByName:
        existingIdx >= 0
          ? store.notices[existingIdx].createdByName || auth.callerName
          : auth.callerName,
    };

    const nextList = [...store.notices];
    if (existingIdx >= 0) nextList[existingIdx] = nextNotice;
    else nextList.unshift(nextNotice);

    const saved = await writeStaffNoticesStore(admin, { notices: nextList }, auth.userClient);
    const signed = await signNotices(admin, saved.notices);
    return NextResponse.json({ ok: true, notices: signed });
  }

  if (action === "delete_notice") {
    const noticeId = String(body.noticeId || "");
    const target = store.notices.find((n) => n.id === noticeId);
    if (target && admin) {
      const storagePaths = target.attachments
        .filter((a) => a.sourceType === "upload" && a.storagePath)
        .map((a) => a.storagePath as string);
      if (storagePaths.length > 0) {
        await admin.storage.from(BUCKET).remove(storagePaths);
      }
    }
    const nextList = store.notices.filter((n) => n.id !== noticeId);
    const saved = await writeStaffNoticesStore(admin, { notices: nextList }, auth.userClient);
    const signed = await signNotices(admin, saved.notices);
    return NextResponse.json({ ok: true, notices: signed });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
