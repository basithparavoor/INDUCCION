import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  getServiceAdminClient,
  readConfigJson,
  writeConfigJson,
} from "@/lib/serverConfigStore";

const OVERVIEW_FILE = "division_zone_overview.json";
const OVERVIEW_KEY = "division_zone_overview";

export type OverviewDivision = {
  division: string;
  heads: string[];
  total: number;
  zonesCount: number;
};

export type OverviewZone = {
  division: string;
  zone: string;
  heads: string[];
  total: number;
};

export type OverviewPayload = {
  divisions: OverviewDivision[];
  zones: OverviewZone[];
  updatedAt: string;
};

const EMPTY_OVERVIEW: OverviewPayload = {
  divisions: [],
  zones: [],
  updatedAt: "",
};

const SNAPSHOT_WRITER_ROLES = new Set([
  "super_admin",
  "camp_director",
  "camp_coordinator",
  "administrative_officer",
]);

function normalizeOverview(raw: any): OverviewPayload {
  const divisions: OverviewDivision[] = Array.isArray(raw?.divisions)
    ? raw.divisions
        .map((d: any) => ({
          division: String(d?.division || "").trim(),
          heads: Array.isArray(d?.heads)
            ? Array.from(
                new Set(
                  d.heads
                    .map((h: any) => String(h || "").trim())
                    .filter(Boolean)
                )
              )
            : [],
          total: Number(d?.total || 0),
          zonesCount: Number(d?.zonesCount || 0),
        }))
        .filter((d: OverviewDivision) => Boolean(d.division))
    : [];

  const zones: OverviewZone[] = Array.isArray(raw?.zones)
    ? raw.zones
        .map((z: any) => ({
          division: String(z?.division || "Unassigned").trim() || "Unassigned",
          zone: String(z?.zone || "").trim(),
          heads: Array.isArray(z?.heads)
            ? Array.from(
                new Set(
                  z.heads
                    .map((h: any) => String(h || "").trim())
                    .filter(Boolean)
                )
              )
            : [],
          total: Number(z?.total || 0),
        }))
        .filter((z: OverviewZone) => Boolean(z.zone))
    : [];

  return {
    divisions,
    zones,
    updatedAt: String(raw?.updatedAt || new Date().toISOString()),
  };
}

async function verifyUser(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return {
      error: NextResponse.json(
        { error: "Supabase env missing." },
        { status: 500 }
      ),
    };
  }

  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: userData, error: userErr } = await userClient.auth.getUser(token);
  if (userErr || !userData?.user) {
    return {
      error: NextResponse.json({ error: "Invalid session" }, { status: 401 }),
    };
  }

  const { data: callerProfile } = await userClient
    .from("profiles")
    .select("id,role,active,division,zone")
    .eq("id", userData.user.id)
    .single();

  if (!callerProfile || !callerProfile.active) {
    return {
      error: NextResponse.json({ error: "Inactive account" }, { status: 403 }),
    };
  }

  return { userClient, callerProfile };
}

async function buildLiveOverview(admin: any): Promise<OverviewPayload> {
  const [
    { data: divs },
    { data: dz },
    { data: profs },
    { data: students },
  ] = await Promise.all([
    admin.from("divisions").select("id,name,head_ids").order("name"),
    admin.from("division_zones").select("id,division,zone_name,head_id,head_ids"),
    admin
      .from("profiles")
      .select("id,full_name,role,division,zone,active")
      .eq("active", true),
    admin.from("students").select("division,zone"),
  ]);

  const profMap = new Map<string, any>();
  (profs || []).forEach((p: any) => profMap.set(p.id, p));

  const divMap = new Map<
    string,
    { division: string; headNames: Set<string>; total: number; zones: Set<string> }
  >();
  const ensureDiv = (name: string) => {
    const clean = (name || "Unassigned").trim() || "Unassigned";
    const key = clean.toLowerCase();
    if (!divMap.has(key)) {
      divMap.set(key, {
        division: clean,
        headNames: new Set(),
        total: 0,
        zones: new Set(),
      });
    }
    return divMap.get(key)!;
  };

  (divs || []).forEach((d: any) => {
    if (!d?.name) return;
    const entry = ensureDiv(d.name);
    (Array.isArray(d.head_ids) ? d.head_ids : []).forEach((hid: string) => {
      const p = profMap.get(hid);
      if (p?.full_name) entry.headNames.add(p.full_name);
    });
  });

  const zoneMap = new Map<
    string,
    { division: string; zone: string; headNames: Set<string>; total: number }
  >();
  const ensureZone = (div: string, zone: string) => {
    const dClean = (div || "Unassigned").trim() || "Unassigned";
    const zClean = (zone || "").trim();
    const k = `${dClean.toLowerCase()}|||${zClean.toLowerCase()}`;
    if (!zoneMap.has(k)) {
      zoneMap.set(k, {
        division: dClean,
        zone: zClean,
        headNames: new Set(),
        total: 0,
      });
    }
    return zoneMap.get(k)!;
  };

  (dz || []).forEach((row: any) => {
    const dName = (row?.division || "Unassigned").trim();
    const zName = (row?.zone_name || "").trim();
    if (!zName) return;
    ensureDiv(dName).zones.add(zName.toLowerCase());
    const zEntry = ensureZone(dName, zName);
    const ids = [row.head_id, ...(Array.isArray(row.head_ids) ? row.head_ids : [])].filter(
      Boolean
    );
    ids.forEach((hid: string) => {
      const p = profMap.get(hid);
      if (p?.full_name) zEntry.headNames.add(p.full_name);
    });
  });

  (profs || []).forEach((p: any) => {
    if (p.role === "divisional_head" && p.division) {
      ensureDiv(p.division).headNames.add(p.full_name);
    }
    if (p.role === "sub_user" && p.division && p.zone) {
      ensureDiv(p.division).zones.add(p.zone.trim().toLowerCase());
      ensureZone(p.division, p.zone);
    }
  });

  (students || []).forEach((st: any) => {
    const dName = (st?.division || "Unassigned").trim() || "Unassigned";
    const divEntry = ensureDiv(dName);
    divEntry.total += 1;
    const zName = (st?.zone || "").trim();
    if (zName) {
      divEntry.zones.add(zName.toLowerCase());
      ensureZone(dName, zName).total += 1;
    }
  });

  const divisions: OverviewDivision[] = Array.from(divMap.values())
    .map((d) => ({
      division: d.division,
      heads: Array.from(d.headNames).sort(),
      total: d.total,
      zonesCount: d.zones.size,
    }))
    .sort((a, b) => b.total - a.total || a.division.localeCompare(b.division));

  const zones: OverviewZone[] = Array.from(zoneMap.values())
    .map((z) => ({
      division: z.division,
      zone: z.zone,
      heads: Array.from(z.headNames).sort(),
      total: z.total,
    }))
    .sort(
      (a, b) =>
        b.total - a.total ||
        a.division.localeCompare(b.division) ||
        a.zone.localeCompare(b.zone)
    );

  return {
    divisions,
    zones,
    updatedAt: new Date().toISOString(),
  };
}

export async function GET(req: NextRequest) {
  const auth = await verifyUser(req);
  if ("error" in auth && auth.error) return auth.error;

  const admin = getServiceAdminClient();

  if (admin) {
    try {
      const live = await buildLiveOverview(admin);
      return NextResponse.json({ ...live, source: "live" });
    } catch {
      // Fall through to RPC / snapshot fallback
    }
  }

  // Try SECURITY DEFINER RPC if deployed on Postgres
  try {
    const { data: rpcData, error: rpcErr } = await auth.userClient.rpc(
      "get_division_zone_overview"
    );
    if (!rpcErr && rpcData && Array.isArray((rpcData as any).divisions)) {
      const norm = normalizeOverview(rpcData);
      return NextResponse.json({ ...norm, source: "rpc" });
    }
  } catch {
    // Fall back to announcement aggregate snapshot
  }

  const cached = await readConfigJson<OverviewPayload>(
    {
      filePath: OVERVIEW_FILE,
      configKey: OVERVIEW_KEY,
      admin: null,
      userClient: auth.userClient,
    },
    EMPTY_OVERVIEW,
    normalizeOverview
  );

  // Merge any divisions directly readable by the authenticated user
  const { data: visibleDivs } = await auth.userClient
    .from("divisions")
    .select("name");

  const mergedMap = new Map<string, OverviewDivision>();
  cached.divisions.forEach((d) =>
    mergedMap.set(d.division.trim().toLowerCase(), d)
  );
  (visibleDivs || []).forEach((d: any) => {
    const name = String(d?.name || "").trim();
    if (!name) return;
    if (!mergedMap.has(name.toLowerCase())) {
      mergedMap.set(name.toLowerCase(), {
        division: name,
        heads: [],
        total: 0,
        zonesCount: cached.zones.filter(
          (z) => z.division.trim().toLowerCase() === name.toLowerCase()
        ).length,
      });
    }
  });

  return NextResponse.json({
    divisions: Array.from(mergedMap.values()).sort(
      (a, b) => b.total - a.total || a.division.localeCompare(b.division)
    ),
    zones: cached.zones,
    updatedAt: cached.updatedAt,
    source: "snapshot",
  });
}

export async function POST(req: NextRequest) {
  const auth = await verifyUser(req);
  if ("error" in auth && auth.error) return auth.error;

  if (!SNAPSHOT_WRITER_ROLES.has(auth.callerProfile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body || (!Array.isArray(body.divisions) && !Array.isArray(body.zones))) {
    return NextResponse.json({ error: "Invalid overview payload." }, { status: 400 });
  }

  const admin = getServiceAdminClient();
  const saved = await writeConfigJson<OverviewPayload>(
    {
      filePath: OVERVIEW_FILE,
      configKey: OVERVIEW_KEY,
      admin,
      userClient: auth.userClient,
    },
    normalizeOverview(body),
    normalizeOverview
  );

  return NextResponse.json({ ok: true, updatedAt: saved.updatedAt });
}
