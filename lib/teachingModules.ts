export type AttachmentSourceType = "upload" | "gdrive" | "url";

export type DriveResourceKind =
  | "drive_file"
  | "gdoc"
  | "gslides"
  | "gsheets"
  | "gdrive_folder"
  | "external";

export type ModuleAttachment = {
  id: string;
  title: string;
  sourceType: AttachmentSourceType;
  fileName: string;
  mimeType?: string | null;
  fileSize?: number | null;
  storagePath?: string | null;
  originalUrl?: string | null;
  driveKind?: DriveResourceKind | null;
  driveFileId?: string | null;
  previewUrl?: string | null;
  downloadUrl?: string | null;
  createdAt?: string;
};

export type TargetScope = "all" | "selected";

export type TeachingModule = {
  id: string;
  title: string;
  subject: string;
  sessionLabel: string;
  description: string;
  published: boolean;
  targetScope: TargetScope;
  targetUserIds: string[];
  targetRoles: string[];
  displayOrder: number;
  attachments: ModuleAttachment[];
  createdAt: string;
  updatedAt: string;
  createdByName?: string | null;
};

export type StaffNoticeCategory = "duty" | "class" | "module" | "general";
export type StaffNoticePriority = "normal" | "important" | "urgent";

export type StaffNotice = {
  id: string;
  title: string;
  body: string;
  category: StaffNoticeCategory;
  priority: StaffNoticePriority;
  relatedLabel: string;
  targetScope: TargetScope;
  targetUserIds: string[];
  targetRoles: string[];
  attachments: ModuleAttachment[];
  createdAt: string;
  updatedAt: string;
  createdByName?: string | null;
};

export type StaffNoticesStore = {
  notices: StaffNotice[];
  updatedAt?: string;
};

export type TeachingModulesStore = {
  modules: TeachingModule[];
  updatedAt?: string;
};

export function createEmptyTeachingModulesStore(): TeachingModulesStore {
  return { modules: [] };
}

export function createEmptyStaffNoticesStore(): StaffNoticesStore {
  return { notices: [] };
}

export function extractGoogleDriveInfo(rawUrl: string): {
  isGoogleDrive: boolean;
  driveKind: DriveResourceKind;
  fileId: string | null;
  previewUrl: string;
  directDownloadUrl: string;
  suggestedExtension: string;
  kindLabel: string;
} {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return {
      isGoogleDrive: false,
      driveKind: "external",
      fileId: null,
      previewUrl: "",
      directDownloadUrl: "",
      suggestedExtension: "",
      kindLabel: "Link",
    };
  }

  let parsed: URL | null = null;
  try {
    parsed = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    return {
      isGoogleDrive: false,
      driveKind: "external",
      fileId: null,
      previewUrl: trimmed,
      directDownloadUrl: trimmed,
      suggestedExtension: "",
      kindLabel: "Link",
    };
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  // Google Docs: docs.google.com/document/d/<ID>/...
  const docMatch = path.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
  if (host.includes("docs.google.com") && docMatch) {
    const id = docMatch[1];
    return {
      isGoogleDrive: true,
      driveKind: "gdoc",
      fileId: id,
      previewUrl: `https://docs.google.com/document/d/${id}/preview`,
      directDownloadUrl: `https://docs.google.com/document/d/${id}/export?format=pdf`,
      suggestedExtension: ".pdf",
      kindLabel: "Google Doc (PDF)",
    };
  }

  // Google Slides: docs.google.com/presentation/d/<ID>/...
  const slidesMatch = path.match(/\/presentation\/d\/([a-zA-Z0-9_-]+)/);
  if (host.includes("docs.google.com") && slidesMatch) {
    const id = slidesMatch[1];
    return {
      isGoogleDrive: true,
      driveKind: "gslides",
      fileId: id,
      previewUrl: `https://docs.google.com/presentation/d/${id}/preview`,
      directDownloadUrl: `https://docs.google.com/presentation/d/${id}/export/pdf`,
      suggestedExtension: ".pdf",
      kindLabel: "Google Slides (PDF)",
    };
  }

  // Google Sheets: docs.google.com/spreadsheets/d/<ID>/...
  const sheetsMatch = path.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (host.includes("docs.google.com") && sheetsMatch) {
    const id = sheetsMatch[1];
    return {
      isGoogleDrive: true,
      driveKind: "gsheets",
      fileId: id,
      previewUrl: `https://docs.google.com/spreadsheets/d/${id}/preview`,
      directDownloadUrl: `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`,
      suggestedExtension: ".xlsx",
      kindLabel: "Google Sheet (XLSX)",
    };
  }

  // Google Drive folder: drive.google.com/drive/folders/<ID>
  const folderMatch = path.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (host.includes("drive.google.com") && folderMatch) {
    const id = folderMatch[1];
    return {
      isGoogleDrive: true,
      driveKind: "gdrive_folder",
      fileId: id,
      previewUrl: `https://drive.google.com/embeddedfolderview?id=${id}#list`,
      directDownloadUrl: trimmed,
      suggestedExtension: "",
      kindLabel: "Google Drive Folder",
    };
  }

  // Google Drive file: /file/d/<ID>/... or ?id=<ID>
  const fileMatch = path.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  const queryId = parsed.searchParams.get("id");
  const driveId = fileMatch?.[1] || (host.includes("drive.google.com") ? queryId : null);
  if (driveId) {
    return {
      isGoogleDrive: true,
      driveKind: "drive_file",
      fileId: driveId,
      previewUrl: `https://drive.google.com/file/d/${driveId}/preview`,
      directDownloadUrl: `https://drive.google.com/uc?export=download&id=${driveId}`,
      suggestedExtension: ".pdf",
      kindLabel: "Google Drive File",
    };
  }

  // Standard external document URL
  const cleanPath = path.toLowerCase();
  const isOffice =
    cleanPath.endsWith(".doc") ||
    cleanPath.endsWith(".docx") ||
    cleanPath.endsWith(".ppt") ||
    cleanPath.endsWith(".pptx") ||
    cleanPath.endsWith(".xls") ||
    cleanPath.endsWith(".xlsx");
  return {
    isGoogleDrive: false,
    driveKind: "external",
    fileId: null,
    previewUrl: isOffice
      ? `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(parsed.toString())}`
      : parsed.toString(),
    directDownloadUrl: parsed.toString(),
    suggestedExtension: "",
    kindLabel: cleanPath.endsWith(".pdf") ? "PDF Document" : isOffice ? "Office Document" : "Document Link",
  };
}

export function getExtensionFromName(name: string | null | undefined): string {
  const n = String(name || "").trim().toLowerCase();
  const dot = n.lastIndexOf(".");
  return dot >= 0 ? n.slice(dot) : "";
}

export function isImageFile(name: string | null | undefined, mime?: string | null): boolean {
  if (mime && mime.startsWith("image/")) return true;
  const ext = getExtensionFromName(name);
  return [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"].includes(ext);
}

export function isOfficeFile(name: string | null | undefined, mime?: string | null): boolean {
  const ext = getExtensionFromName(name);
  if ([".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx"].includes(ext)) return true;
  if (!mime) return false;
  return (
    mime.includes("wordprocessingml") ||
    mime.includes("msword") ||
    mime.includes("presentationml") ||
    mime.includes("ms-powerpoint") ||
    mime.includes("spreadsheetml") ||
    mime.includes("ms-excel")
  );
}

export function formatBytes(bytes: number | null | undefined): string {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function normalizeAttachmentList(raw: any): ModuleAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a: any) => a && typeof a === "object")
    .map((a: any, aIdx: number) => ({
      id: String(a.id || `att_${Date.now()}_${aIdx}`),
      title: String(a.title || a.fileName || "Material").trim(),
      sourceType:
        a.sourceType === "upload"
          ? "upload"
          : a.sourceType === "gdrive"
          ? "gdrive"
          : "url",
      fileName: String(a.fileName || a.title || "material").trim(),
      mimeType: a.mimeType ? String(a.mimeType) : null,
      fileSize: Number.isFinite(Number(a.fileSize)) ? Number(a.fileSize) : null,
      storagePath: a.storagePath ? String(a.storagePath) : null,
      originalUrl: a.originalUrl ? String(a.originalUrl) : null,
      driveKind: a.driveKind || null,
      driveFileId: a.driveFileId || null,
      previewUrl: a.previewUrl ? String(a.previewUrl) : null,
      downloadUrl: a.downloadUrl ? String(a.downloadUrl) : null,
      createdAt: a.createdAt ? String(a.createdAt) : new Date().toISOString(),
    }));
}

export function normalizeTeachingModulesStore(raw: any): TeachingModulesStore {
  const arr = Array.isArray(raw?.modules) ? raw.modules : [];
  const modules: TeachingModule[] = arr
    .filter((m: any) => m && typeof m === "object")
    .map((m: any, idx: number) => ({
      id: String(m.id || `mod_${Date.now()}_${idx}`),
      title: String(m.title || "Untitled Module").trim(),
      subject: String(m.subject || "").trim(),
      sessionLabel: String(m.sessionLabel || "").trim(),
      description: String(m.description || "").trim(),
      published: m.published !== false,
      targetScope: m.targetScope === "selected" ? "selected" : "all",
      targetUserIds: Array.isArray(m.targetUserIds)
        ? m.targetUserIds.map((x: any) => String(x)).filter(Boolean)
        : [],
      targetRoles: Array.isArray(m.targetRoles)
        ? m.targetRoles.map((x: any) => String(x)).filter(Boolean)
        : [],
      displayOrder: Number.isFinite(Number(m.displayOrder)) ? Number(m.displayOrder) : idx + 1,
      attachments: normalizeAttachmentList(m.attachments),
      createdAt: String(m.createdAt || new Date().toISOString()),
      updatedAt: String(m.updatedAt || new Date().toISOString()),
      createdByName: m.createdByName ? String(m.createdByName) : null,
    }))
    .sort((a: TeachingModule, b: TeachingModule) => a.displayOrder - b.displayOrder);

  return {
    modules,
    updatedAt: raw?.updatedAt ? String(raw.updatedAt) : undefined,
  };
}

export function normalizeStaffNoticesStore(raw: any): StaffNoticesStore {
  const arr = Array.isArray(raw?.notices) ? raw.notices : [];
  const notices: StaffNotice[] = arr
    .filter((n: any) => n && typeof n === "object")
    .map((n: any, idx: number) => ({
      id: String(n.id || `sn_${Date.now()}_${idx}`),
      title: String(n.title || "Staff Notice").trim(),
      body: String(n.body || "").trim(),
      category:
        n.category === "duty" || n.category === "class" || n.category === "module"
          ? n.category
          : "general",
      priority:
        n.priority === "urgent" || n.priority === "important" ? n.priority : "normal",
      relatedLabel: String(n.relatedLabel || "").trim(),
      targetScope: n.targetScope === "selected" ? "selected" : "all",
      targetUserIds: Array.isArray(n.targetUserIds)
        ? n.targetUserIds.map((x: any) => String(x)).filter(Boolean)
        : [],
      targetRoles: Array.isArray(n.targetRoles)
        ? n.targetRoles.map((x: any) => String(x)).filter(Boolean)
        : [],
      attachments: normalizeAttachmentList(n.attachments),
      createdAt: String(n.createdAt || new Date().toISOString()),
      updatedAt: String(n.updatedAt || new Date().toISOString()),
      createdByName: n.createdByName ? String(n.createdByName) : null,
    }))
    .sort(
      (a: StaffNotice, b: StaffNotice) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

  return {
    notices,
    updatedAt: raw?.updatedAt ? String(raw.updatedAt) : undefined,
  };
}
