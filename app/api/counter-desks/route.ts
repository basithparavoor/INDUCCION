import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  getServiceAdminClient,
  readConfigJson,
  writeConfigJson,
} from "@/lib/serverConfigStore";

export type CounterDeskRow = {
  id?: string;
  counter_code: string;
  counter_name: string;
  account_user_id: string | null;
  staff_1_name: string | null;
  staff_2_name: string | null;
  venue: string | null;
};

const DEFAULT_DESKS: CounterDeskRow[] = [
  {
    counter_code: "C01",
    counter_name: "Counter 1",
    account_user_id: null,
    staff_1_name: "",
    staff_2_name: "",
    venue: "MAIN GATE",
  },
  {
    counter_code: "C02",
    counter_name: "Counter 2",
    account_user_id: null,
    staff_1_name: "",
    staff_2_name: "",
    venue: "MAIN GATE",
  },
];

const MANAGE_ROLES = new Set([
  "super_admin",
  "camp_director",
  "camp_coordinator",
  "academic",
  "administrative_officer",
]);

function normalizeDesks(raw: any): { desks: CounterDeskRow[] } {
  const arr = Array.isArray(raw?.desks) ? raw.desks : Array.isArray(raw) ? raw : [];
  if (!arr.length) return { desks: DEFAULT_DESKS };
  return {
    desks: arr.slice(0, 2).map((d: any, idx: number) => ({
      id: d.id || undefined,
      counter_code: String(d.counter_code || `C0${idx + 1}`),
      counter_name: String(d.counter_name || `Counter ${idx + 1}`),
      account_user_id: d.account_user_id || null,
      staff_1_name: d.staff_1_name ? String(d.staff_1_name) : "",
      staff_2_name: d.staff_2_name ? String(d.staff_2_name) : "",
      venue: d.venue ? String(d.venue) : "MAIN GATE",
    })),
  };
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
    .select("id,role,active")
    .eq("id", userData.user.id)
    .single();

  if (!callerProfile || !callerProfile.active) {
    return { error: NextResponse.json({ error: "Inactive account" }, { status: 403 }) };
  }

  return { callerId: callerProfile.id, role: callerProfile.role, userClient };
}

export async function GET(req: NextRequest) {
  const auth = await verifyCaller(req);
  if ("error" in auth) return auth.error;

  const admin = getServiceAdminClient();
  const db = admin || auth.userClient;

  // Try counter_desks table first only if admin client exists (so browser never logs 404), else config store
  if (admin) {
    try {
      const { data, error } = await db
        .from("counter_desks")
        .select("*")
        .order("counter_code");
      if (!error && Array.isArray(data) && data.length > 0) {
        return NextResponse.json({ ok: true, desks: data.slice(0, 2) });
      }
    } catch {
      // Fall through to config store
    }
  }

  const cfg = await readConfigJson(
    {
      filePath: "counter-desks.json",
      configKey: "counter-desks",
      admin,
      userClient: auth.userClient,
    },
    { desks: DEFAULT_DESKS },
    normalizeDesks
  );

  return NextResponse.json({ ok: true, desks: cfg.desks });
}

export async function POST(req: NextRequest) {
  const auth = await verifyCaller(req);
  if ("error" in auth) return auth.error;

  if (!MANAGE_ROLES.has(auth.role)) {
    return NextResponse.json(
      { error: "Only Admins can update Counter Desks." },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const incoming = normalizeDesks(body).desks;
  const admin = getServiceAdminClient();

  if (admin) {
    try {
      let tableExists = true;
      for (const d of incoming) {
        const payload = {
          counter_code: d.counter_code,
          counter_name: d.counter_name.trim() || d.counter_code,
          account_user_id: d.account_user_id || null,
          staff_1_name: (d.staff_1_name || "").trim() || null,
          staff_2_name: (d.staff_2_name || "").trim() || null,
          venue: (d.venue || "").trim() || "MAIN GATE",
          notes: "2 staffs sharing 1 counter account · Open walk-in queue for all students",
        };
        const res = d.id
          ? await admin.from("counter_desks").update(payload).eq("id", d.id)
          : await admin
              .from("counter_desks")
              .upsert(payload, { onConflict: "camp_id,counter_code" });
        if (res.error) {
          tableExists = false;
          break;
        }
      }
      if (tableExists) {
        const { data: fresh } = await admin
          .from("counter_desks")
          .select("*")
          .order("counter_code");
        return NextResponse.json({ ok: true, desks: fresh || incoming });
      }
    } catch {
      // Fall through to config store
    }
  }

  const saved = await writeConfigJson(
    {
      filePath: "counter-desks.json",
      configKey: "counter-desks",
      admin,
      userClient: auth.userClient,
    },
    { desks: incoming },
    normalizeDesks
  );

  return NextResponse.json({ ok: true, desks: saved.desks });
}
