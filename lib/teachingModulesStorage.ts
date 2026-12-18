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
import {
  CONFIG_BUCKET,
  ensureConfigBucket,
  readConfigJson,
  writeConfigJson,
} from "@/lib/serverConfigStore";

export { CONFIG_BUCKET, ensureConfigBucket };
const MODULES_STORE_PATH = "teaching-modules.json";
const NOTICES_STORE_PATH = "staff-notices.json";

export async function readModulesStore(
  admin: any,
  userClient?: any
): Promise<TeachingModulesStore> {
  return readConfigJson(
    {
      filePath: MODULES_STORE_PATH,
      configKey: "teaching-modules",
      admin,
      userClient,
    },
    createEmptyTeachingModulesStore(),
    normalizeTeachingModulesStore
  );
}

export async function writeModulesStore(
  admin: any,
  store: TeachingModulesStore,
  userClient?: any
) {
  return writeConfigJson(
    {
      filePath: MODULES_STORE_PATH,
      configKey: "teaching-modules",
      admin,
      userClient,
    },
    { ...store, updatedAt: new Date().toISOString() },
    normalizeTeachingModulesStore
  );
}

export async function readStaffNoticesStore(
  admin: any,
  userClient?: any
): Promise<StaffNoticesStore> {
  return readConfigJson(
    {
      filePath: NOTICES_STORE_PATH,
      configKey: "staff-notices",
      admin,
      userClient,
    },
    createEmptyStaffNoticesStore(),
    normalizeStaffNoticesStore
  );
}

export async function writeStaffNoticesStore(
  admin: any,
  store: StaffNoticesStore,
  userClient?: any
) {
  return writeConfigJson(
    {
      filePath: NOTICES_STORE_PATH,
      configKey: "staff-notices",
      admin,
      userClient,
    },
    { ...store, updatedAt: new Date().toISOString() },
    normalizeStaffNoticesStore
  );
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
