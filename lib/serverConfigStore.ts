import { createClient } from "@supabase/supabase-js";

export const CONFIG_BUCKET = "camp-config";
let configBucketEnsured = false;

export function getServiceAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function ensureConfigBucket(admin: any) {
  if (configBucketEnsured) return;
  const { data: buckets } = await admin.storage.listBuckets();
  if (!(buckets || []).some((b: any) => b.name === CONFIG_BUCKET)) {
    await admin.storage.createBucket(CONFIG_BUCKET, { public: false });
  }
  configBucketEnsured = true;
}

export async function readConfigJson<T>(
  opts: {
    filePath: string;
    configKey: string;
    admin: any;
    userClient: any;
  },
  fallback: T,
  normalize: (raw: any) => T
): Promise<T> {
  const { filePath, configKey, admin, userClient } = opts;

  if (admin) {
    try {
      const { data, error } = await admin.storage.from(CONFIG_BUCKET).download(filePath);
      if (!error && data) {
        configBucketEnsured = true;
        return normalize(JSON.parse(await data.text()));
      }
    } catch {
      // Fallback to announcements table if storage read fails
    }
  }

  try {
    const db = admin || userClient;
    const { data: row } = await db
      .from("announcements")
      .select("body")
      .eq("title", `__SYS_CFG__:${configKey}`)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (row?.body) {
      return normalize(JSON.parse(row.body));
    }
  } catch {
    // Ignore parse/query errors and return default
  }

  return fallback;
}

export async function writeConfigJson<T>(
  opts: {
    filePath: string;
    configKey: string;
    admin: any;
    userClient: any;
  },
  dataObj: T,
  normalize: (raw: any) => T
): Promise<T> {
  const { filePath, configKey, admin, userClient } = opts;
  const normalized = normalize(dataObj);
  const jsonText = JSON.stringify(normalized, null, 2);

  if (admin) {
    await ensureConfigBucket(admin);
    const { error } = await admin.storage
      .from(CONFIG_BUCKET)
      .upload(filePath, new Blob([jsonText], { type: "application/json" }), {
        upsert: true,
        contentType: "application/json",
      });
    if (error) throw new Error(error.message);
    return normalized;
  }

  // Fallback when SUPABASE_SERVICE_ROLE_KEY is omitted in host env: store in announcements table via userClient
  const cfgTitle = `__SYS_CFG__:${configKey}`;
  const { data: existing } = await userClient
    .from("announcements")
    .select("id")
    .eq("title", cfgTitle)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    const { error } = await userClient
      .from("announcements")
      .update({ body: jsonText, priority: "system_config" })
      .eq("id", existing.id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await userClient.from("announcements").insert({
      title: cfgTitle,
      body: jsonText,
      priority: "system_config",
    });
    if (error) throw new Error(error.message);
  }

  return normalized;
}
