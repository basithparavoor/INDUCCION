import { supabase } from "@/lib/supabase";
import type { CampWing } from "@/lib/campWing";

export async function campOpsWrite(opts: {
  table: string;
  action: "insert" | "upsert" | "update" | "delete";
  payload?: any;
  id?: string | null;
  ids?: string[];
  onConflict?: string;
  wing: CampWing;
  token?: string | null;
}): Promise<{ data: any; error: { message: string } | null }> {
  const accessToken =
    opts.token || (await supabase.auth.getSession()).data.session?.access_token;
  if (!accessToken) {
    return { data: null, error: { message: "Not authenticated." } };
  }
  try {
    const res = await fetch("/api/camp-ops", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        table: opts.table,
        action: opts.action,
        payload: opts.payload,
        id: opts.id,
        ids: opts.ids,
        onConflict: opts.onConflict,
        wing: opts.wing,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { data: null, error: { message: json.error || `Request failed (${res.status})` } };
    }
    return { data: json.data, error: null };
  } catch (err: any) {
    return { data: null, error: { message: err?.message || "Network error" } };
  }
}
