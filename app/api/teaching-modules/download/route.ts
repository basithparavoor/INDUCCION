import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  CONFIG_BUCKET as BUCKET,
  readModulesStore,
  readStaffNoticesStore,
} from "@/lib/teachingModulesStorage";
import { extractGoogleDriveInfo } from "@/lib/teachingModules";

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function sanitizeFilename(name: string): string {
  return (
    name
      .replace(/[\r\n"/\\<>:*?|]+/g, "_")
      .trim() || "document"
  );
}

function extractFilenameFromHeader(header: string | null): string | null {
  if (!header) return null;
  const utfMatch = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utfMatch) {
    try {
      return decodeURIComponent(utfMatch[1]);
    } catch {
      return utfMatch[1];
    }
  }
  const plainMatch = header.match(/filename="?([^";]+)"?/i);
  return plainMatch ? plainMatch[1] : null;
}

export async function GET(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return NextResponse.json({ error: "Server configuration missing." }, { status: 500 });
  }
  const admin = getAdminClient();

  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser(token);
  if (userErr || !userData?.user) {
    return NextResponse.json({ error: "Invalid session" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const source = String(searchParams.get("source") || "module");
  const moduleId = String(searchParams.get("moduleId") || "");
  const attId = String(searchParams.get("attId") || "");
  if (!moduleId || !attId) {
    return NextResponse.json({ error: "moduleId and attId are required." }, { status: 400 });
  }

  let att = undefined;
  if (source === "notice") {
    const noticeStore = await readStaffNoticesStore(admin, userClient);
    const notice = noticeStore.notices.find((n) => n.id === moduleId);
    att = notice?.attachments.find((a) => a.id === attId);
  } else {
    const store = await readModulesStore(admin, userClient);
    const mod = store.modules.find((m) => m.id === moduleId);
    att = mod?.attachments.find((a) => a.id === attId);
  }
  if (!att) {
    return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  }

  // Uploaded file in Supabase storage
  if (att.sourceType === "upload" && att.storagePath) {
    const storageDb = admin || userClient;
    const { data, error } = await storageDb.storage.from(BUCKET).download(att.storagePath);
    if (error || !data) {
      return NextResponse.json({ error: error?.message || "Download failed." }, { status: 400 });
    }
    const buf = await data.arrayBuffer();
    const fname = sanitizeFilename(att.fileName || att.title || "document");
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": att.mimeType || data.type || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${fname}"`,
        "Cache-Control": "private, max-age=60",
      },
    });
  }

  // Google Drive / Docs / External file direct proxy download (no Google Drive UI needed!)
  if (!att.originalUrl) {
    return NextResponse.json({ error: "No download URL configured." }, { status: 400 });
  }

  const info = extractGoogleDriveInfo(att.originalUrl);
  const targetUrl = info.directDownloadUrl || att.originalUrl;

  if (info.driveKind === "gdrive_folder") {
    return NextResponse.json(
      {
        error: "Google Drive folders cannot be downloaded as a single file; use individual file links or Preview.",
        fallbackUrl: targetUrl,
      },
      { status: 422 }
    );
  }

  try {
    let upstream = await fetch(targetUrl, { redirect: "follow" });
    let ct = upstream.headers.get("content-type") || "";

    // Handle Google Drive large-file virus scan confirmation HTML page
    if (info.fileId && ct.includes("text/html")) {
      const html = await upstream.text();
      const confirmMatch =
        html.match(/confirm=([0-9A-Za-z_-]+)/) ||
        html.match(/name="confirm"\s+value="([^"]+)"/) ||
        html.match(/uuid=([0-9A-Za-z_-]+)/);
      if (confirmMatch) {
        const retryUrl = html.includes("drive.usercontent.google.com/download")
          ? `https://drive.usercontent.google.com/download?id=${info.fileId}&export=download&confirm=${encodeURIComponent(confirmMatch[1])}`
          : `https://drive.google.com/uc?export=download&confirm=${encodeURIComponent(confirmMatch[1])}&id=${info.fileId}`;
        upstream = await fetch(retryUrl, { redirect: "follow" });
        ct = upstream.headers.get("content-type") || "";
      } else {
        return NextResponse.json(
          {
            error:
              "Google Drive returned an access/sign-in page instead of the file. Make sure the Drive link is shared as 'Anyone with the link'.",
            fallbackUrl: targetUrl,
          },
          { status: 422 }
        );
      }
    }

    if (!upstream.ok || ct.includes("text/html")) {
      return NextResponse.json(
        {
          error:
            "Unable to download directly from this URL. Verify sharing is set to 'Anyone with the link'.",
          fallbackUrl: targetUrl,
        },
        { status: 422 }
      );
    }

    const buf = await upstream.arrayBuffer();
    const headerName = extractFilenameFromHeader(upstream.headers.get("content-disposition"));
    const ext = info.suggestedExtension || "";
    const baseTitle = sanitizeFilename(headerName || att.fileName || att.title || "module");
    const finalName = baseTitle.includes(".") || !ext ? baseTitle : `${baseTitle}${ext}`;

    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": ct || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${finalName}"`,
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Download failed.", fallbackUrl: targetUrl },
      { status: 500 }
    );
  }
}
