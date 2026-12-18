import {
  createEmptyStaffNoticesStore,
  createEmptyTeachingModulesStore,
  extractGoogleDriveInfo,
  normalizeStaffNoticesStore,
  normalizeTeachingModulesStore,
  type ModuleAttachment,
  type StaffNoticesStore,
  type TeachingModulesStore,
} from "@/lib/teachingModules";

export const CONFIG_BUCKET = "camp-config";
const MODULES_STORE_PATH = "teaching-modules.json";
const NOTICES_STORE_PATH = "staff-notices.json";

export async function ensureConfigBucket(admin: any) {
  const { data: buckets } = await admin.storage.listBuckets();
  if (!(buckets || []).some((b: any) => b.name === CONFIG_BUCKET)) {
    await admin.storage.createBucket(CONFIG_BUCKET, { public: false });
  }
}

export async function readModulesStore(admin: any): Promise<TeachingModulesStore> {
  await ensureConfigBucket(admin);
  const { data, error } = await admin.storage.from(CONFIG_BUCKET).download(MODULES_STORE_PATH);
  if (error || !data) return createEmptyTeachingModulesStore();
  try {
    return normalizeTeachingModulesStore(JSON.parse(await data.text()));
  } catch {
    return createEmptyTeachingModulesStore();
  }
}

export async function writeModulesStore(admin: any, store: TeachingModulesStore) {
  await ensureConfigBucket(admin);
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
    .from(CONFIG_BUCKET)
    .upload(MODULES_STORE_PATH, new Blob([payload], { type: "application/json" }), {
      upsert: true,
      contentType: "application/json",
    });
  if (error) throw new Error(error.message);
  return normalized;
}

export async function readStaffNoticesStore(admin: any): Promise<StaffNoticesStore> {
  await ensureConfigBucket(admin);
  const { data, error } = await admin.storage.from(CONFIG_BUCKET).download(NOTICES_STORE_PATH);
  if (error || !data) return createEmptyStaffNoticesStore();
  try {
    return normalizeStaffNoticesStore(JSON.parse(await data.text()));
  } catch {
    return createEmptyStaffNoticesStore();
  }
}

export async function writeStaffNoticesStore(admin: any, store: StaffNoticesStore) {
  await ensureConfigBucket(admin);
  const normalized = normalizeStaffNoticesStore({
    ...store,
    updatedAt: new Date().toISOString(),
  });
  const payload = JSON.stringify(
    { ...normalized, updatedAt: new Date().toISOString() },
    null,
    2
  );
  const { error } = await admin.storage
    .from(CONFIG_BUCKET)
    .upload(NOTICES_STORE_PATH, new Blob([payload], { type: "application/json" }), {
      upsert: true,
      contentType: "application/json",
    });
  if (error) throw new Error(error.message);
  return normalized;
}

export async function signAttachmentList(
  admin: any,
  attachments: ModuleAttachment[]
): Promise<ModuleAttachment[]> {
  return Promise.all(
    (attachments || []).map(async (att) => {
      if (att.sourceType === "upload" && att.storagePath) {
        const [{ data: prev }, { data: dl }] = await Promise.all([
          admin.storage
            .from(CONFIG_BUCKET)
            .createSignedUrl(att.storagePath, 60 * 60 * 12),
          admin.storage
            .from(CONFIG_BUCKET)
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
}
