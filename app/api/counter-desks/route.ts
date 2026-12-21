import { NextRequest, NextResponse } from "next/server";
import {
  getServiceAdminClient,
  readConfigJson,
  writeConfigJson,
} from "@/lib/serverConfigStore";
import { verifyWingCaller } from "@/lib/serverCampWing";
import { resolvePermissions } from "@/lib/permissions";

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
  "girls_sub_admin",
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

export async function GET(req: NextRequest) {
  const auth = await verifyWingCaller(req);
  if ("error" in auth) return auth.error;

  const admin = getServiceAdminClient();
  const db = admin || auth.userClient;
  const isGirls = auth.wing === "girls";

  if (admin && auth.targetCampId) {
    try {
      const { data, error } = await db
        .from("counter_desks")
        .select("*")
        .eq("camp_id", auth.targetCampId)
        .order("counter_code");
      if (!error && Array.isArray(data) && data.length > 0) {
        return NextResponse.json({ ok: true, desks: data.slice(0, 2), wing: auth.wing });
      }
    } catch {
      // Fall through to config store
    }
  }

  const cfg = await readConfigJson(
    {
      filePath: isGirls ? "counter-desks-girls.json" : "counter-desks.json",
      configKey: isGirls ? "counter-desks-girls" : "counter-desks",
      admin,
      userClient: auth.userClient,
    },
    { desks: DEFAULT_DESKS },
    normalizeDesks
  );

  return NextResponse.json({ ok: true, desks: cfg.desks, wing: auth.wing });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const auth = await verifyWingCaller(req, {
    bodyWing: body?.wing,
    requireWrite: true,
  });
  if ("error" in auth) return auth.error;

  const perms = resolvePermissions(
    auth.callerProfile.role,
    auth.roleTemplates,
    auth.callerProfile.permissions
  );
  if (
    !MANAGE_ROLES.has(auth.callerProfile.role) &&
    !perms.schedule?.edit &&
    !perms.counter?.edit
  ) {
    return NextResponse.json(
      { error: "Only Admins can update Counter Desks." },
      { status: 403 }
    );
  }

  const incoming = normalizeDesks(body).desks;
  const admin = getServiceAdminClient();
  const isGirls = auth.wing === "girls";

  if (admin && auth.targetCampId) {
    try {
      let tableExists = true;
      for (const d of incoming) {
        const payload = {
          camp_id: auth.targetCampId,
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
          .eq("camp_id", auth.targetCampId)
          .order("counter_code");
        return NextResponse.json({ ok: true, desks: fresh || incoming, wing: auth.wing });
      }
    } catch {
      // Fall through to config store
    }
  }

  const saved = await writeConfigJson(
    {
      filePath: isGirls ? "counter-desks-girls.json" : "counter-desks.json",
      configKey: isGirls ? "counter-desks-girls" : "counter-desks",
      admin,
      userClient: auth.userClient,
    },
    { desks: incoming },
    normalizeDesks
  );

  return NextResponse.json({ ok: true, desks: saved.desks, wing: auth.wing });
}
