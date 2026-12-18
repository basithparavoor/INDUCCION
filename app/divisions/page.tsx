"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import {
  buildAnalyticsFromStudents,
  studentBelongsToUserScope,
} from "@/lib/permissions";
import { exportRowsToCsv, exportRowsToPdf, type ExportColumn } from "@/lib/export";
import { PublishedResultsPanel } from "@/components/PublishedResultsPanel";
import { TablePagination, usePagination } from "@/components/TablePagination";
import {
  MapPin,
  Users,
  Building2,
  UserCheck,
  Download,
  FileText,
  RefreshCw,
  Shield,
  Plus,
  Pencil,
  Trash2,
  Check,
  CheckCircle2,
  AlertCircle,
  X,
  Search,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

type AnalyticsRow = {
  division: string;
  zone: string;
  registered_by: string | null;
  status: string;
  total: number;
};

type ProfileRow = {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
  staff_code: string | null;
  division: string | null;
  zone: string | null;
  parent_user_id: string | null;
  active: boolean;
};

type DivisionRow = {
  id: string;
  name: string;
  head_ids: string[] | null;
};

type DivisionZoneRow = {
  id: string;
  division: string;
  head_id: string | null;
  head_ids: string[] | null;
  zone_name: string;
};

type OverviewDivisionRow = {
  division: string;
  heads: string[];
  total: number;
  zonesCount: number;
};

type OverviewZoneRow = {
  division: string;
  zone: string;
  heads: string[];
  total: number;
};

function uniqueIds(ids: (string | null | undefined)[]): string[] {
  return Array.from(new Set(ids.filter((x): x is string => Boolean(x))));
}

export default function DivisionsPage() {
  const { can, profile, session } = useAuth();
  const isDivHead = profile?.role === "divisional_head";
  const isSubUser = profile?.role === "sub_user";
  const isScopedDivOrZone = isDivHead || isSubUser;
  const myDivision = (profile?.division || "").trim();
  const myZone = (profile?.zone || "").trim();
  const canView = can("divisions", "view");
  const canExport = can("divisions", "export");
  const canManageZones =
    profile?.role === "super_admin" ||
    profile?.role === "camp_director" ||
    profile?.role === "camp_coordinator" ||
    can("divisions", "edit");

  const [analytics, setAnalytics] = useState<AnalyticsRow[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [divisionsTable, setDivisionsTable] = useState<DivisionRow[]>([]);
  const [divisionZones, setDivisionZones] = useState<DivisionZoneRow[]>([]);
  const [overviewDivisions, setOverviewDivisions] = useState<OverviewDivisionRow[]>([]);
  const [overviewZones, setOverviewZones] = useState<OverviewZoneRow[]>([]);
  const [showOtherZones, setShowOtherZones] = useState(false);
  const [inspectedDivision, setInspectedDivision] = useState<string>("my");
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [zoneSearch, setZoneSearch] = useState("");
  const [trackerRoleFilter, setTrackerRoleFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Division Add/Edit Modal
  const [divModalOpen, setDivModalOpen] = useState(false);
  const [editingDivision, setEditingDivision] = useState<{
    id: string | null;
    originalName: string;
  } | null>(null);
  const [divNameInput, setDivNameInput] = useState("");
  const [divHeadIds, setDivHeadIds] = useState<string[]>([]);
  const [divHeadSearch, setDivHeadSearch] = useState("");
  const [savingDiv, setSavingDiv] = useState(false);

  // Zone Add/Edit Modal
  const [zoneModalOpen, setZoneModalOpen] = useState(false);
  const [editingZone, setEditingZone] = useState<DivisionZoneRow | null>(null);
  const [zoneDivision, setZoneDivision] = useState("");
  const [zoneNameInput, setZoneNameInput] = useState("");
  const [zoneHeadIds, setZoneHeadIds] = useState<string[]>([]);
  const [zoneHeadSearch, setZoneHeadSearch] = useState("");
  const [savingZone, setSavingZone] = useState(false);

  // Delete Confirm Modal
  const [deleteConfirm, setDeleteConfirm] = useState<{
    kind: "division" | "zone";
    id: string | null;
    label: string;
    divisionName?: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    const token = isScopedDivOrZone
      ? session?.access_token ||
        (await supabase.auth.getSession()).data.session?.access_token ||
        null
      : null;

    const [{ data: agg }, { data: profs }, { data: divs }, { data: dz }, { data: rawStudents }, ovRes] =
      await Promise.all([
        isScopedDivOrZone
          ? Promise.resolve({ data: [] as any[] })
          : supabase.rpc("get_registration_analytics"),
        supabase
          .from("profiles")
          .select("id,full_name,email,role,staff_code,division,zone,parent_user_id,active")
          .eq("active", true)
          .order("full_name"),
        supabase
          .from("divisions")
          .select("id,name,head_ids")
          .order("name", { ascending: true }),
        supabase
          .from("division_zones")
          .select("id,division,head_id,head_ids,zone_name")
          .order("zone_name", { ascending: true }),
        isScopedDivOrZone
          ? supabase
              .from("students")
              .select("id,division,zone,status,registered_by")
          : Promise.resolve({ data: [] as any[] }),
        isScopedDivOrZone && token
          ? fetch("/api/divisions-overview", {
              headers: { Authorization: `Bearer ${token}` },
            })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          : Promise.resolve(null),
      ]);

    const profRows = (profs as ProfileRow[]) || [];
    const mappedAgg: AnalyticsRow[] = isScopedDivOrZone
      ? buildAnalyticsFromStudents(
          (rawStudents || []).filter((st: any) =>
            studentBelongsToUserScope(
              st,
              profile,
              new Set<string>(
                profRows
                  .filter(
                    (p) =>
                      p.role === "sub_user" &&
                      (p.parent_user_id === profile?.id ||
                        (myDivision &&
                          (p.division || "").trim().toLowerCase() ===
                            myDivision.toLowerCase()))
                  )
                  .map((p) => p.id)
              )
            )
          )
        )
      : (agg || []).map((r: any) => ({
          division: r.division || "Unassigned",
          zone: r.zone || "Unassigned",
          registered_by: r.registered_by || null,
          status: (r.status || "pending").toLowerCase(),
          total: Number(r.total || 0),
        }));

    setAnalytics(mappedAgg);
    setProfiles(profRows);
    setDivisionsTable((divs as DivisionRow[]) || []);
    setDivisionZones((dz as DivisionZoneRow[]) || []);
    if (ovRes && Array.isArray(ovRes.divisions)) {
      setOverviewDivisions(ovRes.divisions);
      setOverviewZones(Array.isArray(ovRes.zones) ? ovRes.zones : []);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (canView) load();
  }, [canView, profile?.id, profile?.role]);

  const profileMap = useMemo(
    () => new Map(profiles.map((p) => [p.id, p])),
    [profiles]
  );

  // Sort eligible head accounts: Divisional Heads & Sub-Users first, then other staff
  const assignableUsers = useMemo(() => {
    const rank = (role: string) =>
      role === "divisional_head" ? 0 : role === "sub_user" ? 1 : 2;
    return [...profiles].sort(
      (a, b) => rank(a.role) - rank(b.role) || a.full_name.localeCompare(b.full_name)
    );
  }, [profiles]);

  const divisionRowByName = useMemo(() => {
    const m = new Map<string, DivisionRow>();
    divisionsTable.forEach((d) => m.set(d.name.trim().toLowerCase(), d));
    return m;
  }, [divisionsTable]);

  // Division-level aggregation
  const divisionSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string | null;
        division: string;
        total: number;
        pending: number;
        verified: number;
        approved: number;
        headIds: Set<string>;
        heads: string[];
        subUsersCount: number;
        zonesCount: number;
      }
    >();

    const ensure = (div: string) => {
      const key = div.trim() || "Unassigned";
      if (!map.has(key)) {
        const dbRow = divisionRowByName.get(key.toLowerCase()) || null;
        const seedIds = new Set<string>(uniqueIds(dbRow?.head_ids || []));
        map.set(key, {
          id: dbRow?.id || null,
          division: key,
          total: 0,
          pending: 0,
          verified: 0,
          approved: 0,
          headIds: seedIds,
          heads: [],
          subUsersCount: 0,
          zonesCount: 0,
        });
      }
      return map.get(key)!;
    };

    divisionsTable.forEach((d) => {
      if (d.name) ensure(d.name);
    });

    profiles.forEach((p) => {
      if (!p.division) return;
      const entry = ensure(p.division);
      if (p.role === "divisional_head") {
        entry.headIds.add(p.id);
      } else if (p.role === "sub_user") {
        entry.subUsersCount += 1;
      }
    });

    divisionZones.forEach((dz) => {
      if (dz.division) {
        const entry = ensure(dz.division);
        entry.zonesCount += 1;
      }
    });

    analytics.forEach((a) => {
      const entry = ensure(a.division);
      entry.total += a.total;
      if (a.status === "pending") entry.pending += a.total;
      else if (a.status === "verified") entry.verified += a.total;
      else if (a.status === "approved") entry.approved += a.total;
    });

    return Array.from(map.values())
      .filter((item) => {
        if (!isDivHead || !myDivision) return true;
        return item.division.toLowerCase() === myDivision.toLowerCase();
      })
      .map((item) => ({
        ...item,
        headIdsArr: Array.from(item.headIds),
        heads: Array.from(item.headIds)
          .map((id) => profileMap.get(id)?.full_name)
          .filter((n): n is string => Boolean(n)),
      }))
      .sort((a, b) => b.total - a.total || a.division.localeCompare(b.division));
  }, [analytics, profiles, divisionZones, divisionsTable, divisionRowByName, profileMap, isDivHead, myDivision]);

  // Zone-level aggregation (handles multiple heads and multiple sub-users in same zone)
  const zoneSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        zoneRow: DivisionZoneRow | null;
        division: string;
        zone: string;
        total: number;
        pending: number;
        verified: number;
        approved: number;
        headIds: Set<string>;
        subUsers: string[];
      }
    >();

    const keyFor = (div: string, zone: string) =>
      `${(div || "Unassigned").trim().toLowerCase()}|||${(zone || "Unassigned")
        .trim()
        .toLowerCase()}`;

    const ensure = (div: string, zone: string) => {
      const d = (div || "Unassigned").trim();
      const z = (zone || "Unassigned").trim();
      const k = keyFor(d, z);
      if (!map.has(k)) {
        map.set(k, {
          zoneRow: null,
          division: d,
          zone: z,
          total: 0,
          pending: 0,
          verified: 0,
          approved: 0,
          headIds: new Set<string>(),
          subUsers: [],
        });
      }
      return map.get(k)!;
    };

    divisionZones.forEach((dz) => {
      const div = (dz.division || "Unassigned").trim();
      const zoneHeadList = uniqueIds([dz.head_id, ...(dz.head_ids || [])]);
      if (
        isDivHead &&
        myDivision &&
        div.toLowerCase() !== myDivision.toLowerCase() &&
        !zoneHeadList.includes(profile?.id || "")
      ) {
        return;
      }
      const entry = ensure(div, dz.zone_name);
      entry.zoneRow = dz;
      zoneHeadList.forEach((hid) => entry.headIds.add(hid));
    });

    profiles.forEach((p) => {
      if (p.role === "sub_user" && (p.division || p.zone)) {
        const div = (p.division || "Unassigned").trim();
        if (isDivHead && myDivision && div.toLowerCase() !== myDivision.toLowerCase()) {
          return;
        }
        const entry = ensure(div, p.zone || "Unassigned");
        entry.subUsers.push(p.full_name);
      }
    });

    analytics.forEach((a) => {
      if (
        isDivHead &&
        myDivision &&
        a.division.toLowerCase() !== myDivision.toLowerCase() &&
        a.division !== "Unassigned"
      ) {
        return;
      }
      const entry = ensure(
        isDivHead && myDivision ? myDivision : a.division,
        a.zone === "Unassigned" && isDivHead ? "Division Direct" : a.zone
      );
      entry.total += a.total;
      if (a.status === "pending") entry.pending += a.total;
      else if (a.status === "verified") entry.verified += a.total;
      else if (a.status === "approved") entry.approved += a.total;
    });

    const q = zoneSearch.trim().toLowerCase();
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        headIdsArr: Array.from(item.headIds),
        heads: Array.from(item.headIds)
          .map((id) => profileMap.get(id)?.full_name)
          .filter((n): n is string => Boolean(n)),
      }))
      .filter((z) => divisionFilter === "all" || z.division === divisionFilter)
      .filter(
        (z) =>
          !q ||
          z.division.toLowerCase().includes(q) ||
          z.zone.toLowerCase().includes(q) ||
          z.heads.some((h) => h.toLowerCase().includes(q)) ||
          z.subUsers.some((su) => su.toLowerCase().includes(q))
      )
      .sort((a, b) => b.total - a.total || a.division.localeCompare(b.division));
  }, [
    analytics,
    profiles,
    divisionZones,
    divisionFilter,
    zoneSearch,
    isDivHead,
    myDivision,
    profile?.id,
    profileMap,
  ]);

  // Division CRUD handlers
  const openCreateDivision = () => {
    setEditingDivision(null);
    setDivNameInput("");
    setDivHeadIds([]);
    setDivHeadSearch("");
    setFeedback(null);
    setDivModalOpen(true);
  };

  const openEditDivision = (d: {
    id: string | null;
    division: string;
    headIdsArr: string[];
  }) => {
    setEditingDivision({ id: d.id, originalName: d.division });
    setDivNameInput(d.division === "Unassigned" ? "" : d.division);
    setDivHeadIds(d.headIdsArr);
    setDivHeadSearch("");
    setFeedback(null);
    setDivModalOpen(true);
  };

  const toggleDivHead = (uid: string) => {
    setDivHeadIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const handleSaveDivision = async (e: React.FormEvent) => {
    e.preventDefault();
    const newName = divNameInput.trim();
    if (!newName) return;

    setSavingDiv(true);
    try {
      const cleanedHeadIds = uniqueIds(divHeadIds);
      if (editingDivision?.id) {
        const { error } = await supabase
          .from("divisions")
          .update({ name: newName, head_ids: cleanedHeadIds })
          .eq("id", editingDivision.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("divisions")
          .upsert({ name: newName, head_ids: cleanedHeadIds }, { onConflict: "name" });
        if (error) throw error;
      }

      // If renamed, keep zones, students & profiles aligned
      const oldName = editingDivision?.originalName;
      if (oldName && oldName !== "Unassigned" && oldName !== newName) {
        await Promise.all([
          supabase
            .from("division_zones")
            .update({ division: newName })
            .eq("division", oldName),
          supabase
            .from("profiles")
            .update({ division: newName })
            .eq("division", oldName),
          supabase
            .from("students")
            .update({ division: newName })
            .eq("division", oldName),
        ]);
      }

      // Also set profile.division for assigned divisional_head users whose division was unset or old
      for (const hid of cleanedHeadIds) {
        const prof = profileMap.get(hid);
        if (
          prof &&
          prof.role === "divisional_head" &&
          (!prof.division || prof.division === oldName)
        ) {
          await supabase.from("profiles").update({ division: newName }).eq("id", hid);
        }
      }

      setDivModalOpen(false);
      setFeedback({
        type: "ok",
        text: `${editingDivision ? "Updated" : "Created"} division "${newName}" (${cleanedHeadIds.length} head${cleanedHeadIds.length === 1 ? "" : "s"} assigned).`,
      });
      await load();
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to save division." });
    } finally {
      setSavingDiv(false);
    }
  };

  // Zone CRUD handlers
  const openCreateZone = () => {
    setEditingZone(null);
    setZoneDivision(
      divisionFilter !== "all" && divisionFilter !== "Unassigned"
        ? divisionFilter
        : divisionSummary.find((d) => d.division !== "Unassigned")?.division || ""
    );
    setZoneNameInput("");
    setZoneHeadIds([]);
    setZoneHeadSearch("");
    setFeedback(null);
    setZoneModalOpen(true);
  };

  const openEditZone = (z: {
    zoneRow: DivisionZoneRow | null;
    division: string;
    zone: string;
    headIdsArr: string[];
  }) => {
    setEditingZone(
      z.zoneRow || {
        id: "",
        division: z.division,
        zone_name: z.zone,
        head_id: z.headIdsArr[0] || null,
        head_ids: z.headIdsArr,
      }
    );
    setZoneDivision(z.division === "Unassigned" ? "" : z.division);
    setZoneNameInput(z.zone === "Unassigned" ? "" : z.zone);
    setZoneHeadIds(z.headIdsArr);
    setZoneHeadSearch("");
    setFeedback(null);
    setZoneModalOpen(true);
  };

  const toggleZoneHead = (uid: string) => {
    setZoneHeadIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const divTrim = zoneDivision.trim();
    const zoneTrim = zoneNameInput.trim();
    if (!divTrim || !zoneTrim) {
      setFeedback({ type: "err", text: "Division and Zone name are required." });
      return;
    }

    setSavingZone(true);
    try {
      // Ensure parent division exists in divisions table
      if (!divisionRowByName.has(divTrim.toLowerCase())) {
        await supabase
          .from("divisions")
          .upsert({ name: divTrim, head_ids: [] }, { onConflict: "name" });
      }

      const cleanedHeadIds = uniqueIds(zoneHeadIds);
      const payload = {
        division: divTrim,
        zone_name: zoneTrim,
        head_id: cleanedHeadIds[0] || null,
        head_ids: cleanedHeadIds,
      };

      if (editingZone?.id) {
        const { error } = await supabase
          .from("division_zones")
          .update(payload)
          .eq("id", editingZone.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("division_zones")
          .upsert(payload, { onConflict: "division,zone_name" });
        if (error) throw error;
      }

      // If renamed or moved across divisions, update profiles & students matching old zone
      if (
        editingZone &&
        (editingZone.division !== divTrim || editingZone.zone_name !== zoneTrim)
      ) {
        await Promise.all([
          supabase
            .from("profiles")
            .update({ division: divTrim, zone: zoneTrim })
            .eq("division", editingZone.division)
            .eq("zone", editingZone.zone_name),
          supabase
            .from("students")
            .update({ division: divTrim, zone: zoneTrim })
            .eq("division", editingZone.division)
            .eq("zone", editingZone.zone_name),
        ]);
      }

      setZoneModalOpen(false);
      setFeedback({
        type: "ok",
        text: `${editingZone?.id ? "Updated" : "Saved"} zone "${zoneTrim}" under ${divTrim} (${cleanedHeadIds.length} head${cleanedHeadIds.length === 1 ? "" : "s"}).`,
      });
      await load();
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to save zone." });
    } finally {
      setSavingZone(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    setDeleting(true);
    try {
      if (deleteConfirm.kind === "division") {
        if (deleteConfirm.id) {
          const { error } = await supabase
            .from("divisions")
            .delete()
            .eq("id", deleteConfirm.id);
          if (error) throw error;
        }
        if (deleteConfirm.divisionName) {
          await supabase
            .from("division_zones")
            .delete()
            .eq("division", deleteConfirm.divisionName);
        }
        if (divisionFilter === deleteConfirm.label) setDivisionFilter("all");
        setFeedback({
          type: "ok",
          text: `Deleted division "${deleteConfirm.label}" and its zone records.`,
        });
      } else if (deleteConfirm.id) {
        const { error } = await supabase
          .from("division_zones")
          .delete()
          .eq("id", deleteConfirm.id);
        if (error) throw error;
        setFeedback({
          type: "ok",
          text: `Deleted zone "${deleteConfirm.label}".`,
        });
      }
      setDeleteConfirm(null);
      await load();
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Delete failed." });
    } finally {
      setDeleting(false);
    }
  };

  // Per-user counts (Divisional Heads & Sub-Users)
  const userBreakdown = useMemo(() => {
    const directMap = new Map<string, number>();
    analytics.forEach((a) => {
      if (!a.registered_by) return;
      directMap.set(a.registered_by, (directMap.get(a.registered_by) || 0) + a.total);
    });

    const subUsersByHead = new Map<string, string[]>();
    profiles.forEach((p) => {
      if (p.parent_user_id) {
        const arr = subUsersByHead.get(p.parent_user_id) || [];
        arr.push(p.id);
        subUsersByHead.set(p.parent_user_id, arr);
      }
    });

    const q = zoneSearch.trim().toLowerCase();
    return profiles
      .filter((p) => p.role === "divisional_head" || p.role === "sub_user")
      .filter((p) => trackerRoleFilter === "all" || p.role === trackerRoleFilter)
      .filter((p) => {
        if (!isDivHead) return true;
        return (
          p.id === profile?.id ||
          p.parent_user_id === profile?.id ||
          (myDivision &&
            p.role === "sub_user" &&
            (p.division || "").trim().toLowerCase() === myDivision.toLowerCase())
        );
      })
      .filter((p) => divisionFilter === "all" || (p.division || "Unassigned") === divisionFilter)
      .filter(
        (p) =>
          !q ||
          [p.full_name, p.staff_code, p.division, p.zone]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))
      )
      .map((p) => {
        const direct = directMap.get(p.id) || 0;
        const subIds = subUsersByHead.get(p.id) || [];
        const subTotal = subIds.reduce((sum, sid) => sum + (directMap.get(sid) || 0), 0);
        const parent = p.parent_user_id ? profileMap.get(p.parent_user_id) : null;
        return {
          ...p,
          parentName: parent?.full_name || "—",
          subUsersCount: subIds.length,
          directCount: direct,
          teamTotal: p.role === "divisional_head" ? direct + subTotal : direct,
        };
      })
      .sort((a, b) => b.teamTotal - a.teamTotal || a.full_name.localeCompare(b.full_name));
  }, [
    analytics,
    profiles,
    profileMap,
    divisionFilter,
    zoneSearch,
    trackerRoleFilter,
    isDivHead,
    myDivision,
    profile?.id,
  ]);

  const isViewingOwnScope =
    !isScopedDivOrZone ||
    inspectedDivision === "my" ||
    (myDivision && inspectedDivision.toLowerCase() === myDivision.toLowerCase());

  const allDivisionsStatus = useMemo(() => {
    const map = new Map<
      string,
      { division: string; heads: string[]; total: number; zonesCount: number }
    >();

    const ensure = (name: string) => {
      const clean = (name || "Unassigned").trim() || "Unassigned";
      const k = clean.toLowerCase();
      if (!map.has(k)) {
        map.set(k, { division: clean, heads: [], total: 0, zonesCount: 0 });
      }
      return map.get(k)!;
    };

    divisionsTable.forEach((d) => {
      if (!d.name) return;
      const entry = ensure(d.name);
      const localHeads = uniqueIds(d.head_ids || [])
        .map((id) => profileMap.get(id)?.full_name)
        .filter((n): n is string => Boolean(n));
      if (localHeads.length) {
        entry.heads = Array.from(new Set([...entry.heads, ...localHeads]));
      }
    });

    overviewDivisions.forEach((d) => {
      if (!d.division) return;
      const entry = ensure(d.division);
      entry.total = Number(d.total || 0);
      entry.zonesCount = Number(d.zonesCount || 0);
      if (Array.isArray(d.heads) && d.heads.length) {
        entry.heads = Array.from(new Set([...entry.heads, ...d.heads]));
      }
    });

    if (isDivHead && myDivision) {
      const own = ensure(myDivision);
      const liveOwn = analytics.reduce((s, r) => s + r.total, 0);
      if (liveOwn > 0 || own.total === 0) own.total = liveOwn;
    }

    return Array.from(map.values())
      .filter((d) => d.division !== "Unassigned" || d.total > 0)
      .sort((a, b) => b.total - a.total || a.division.localeCompare(b.division));
  }, [divisionsTable, overviewDivisions, profileMap, isDivHead, myDivision, analytics]);

  const activeInspectedDivision = useMemo(() => {
    if (!isScopedDivOrZone) return "all";
    if (inspectedDivision !== "my") return inspectedDivision;
    return myDivision || allDivisionsStatus[0]?.division || "";
  }, [isScopedDivOrZone, inspectedDivision, myDivision, allDivisionsStatus]);

  const scopedZonesDisplay = useMemo(() => {
    if (!isScopedDivOrZone) return [];
    const targetDiv = (activeInspectedDivision || "").trim();
    const q = zoneSearch.trim().toLowerCase();

    const map = new Map<
      string,
      {
        zoneRow: DivisionZoneRow | null;
        division: string;
        zone: string;
        total: number;
        pending: number;
        verified: number;
        approved: number;
        headIds: Set<string>;
        headIdsArr: string[];
        heads: string[];
        subUsers: string[];
      }
    >();

    const keyFor = (d: string, z: string) =>
      `${d.trim().toLowerCase()}|||${z.trim().toLowerCase()}`;

    const ownDivMatch =
      !targetDiv ||
      (myDivision && targetDiv.toLowerCase() === myDivision.toLowerCase());

    if (ownDivMatch && isDivHead) {
      zoneSummary.forEach((z) => {
        map.set(keyFor(z.division, z.zone), { ...z });
      });
    } else if (ownDivMatch && isSubUser && !showOtherZones) {
      zoneSummary.forEach((z) => {
        map.set(keyFor(z.division, z.zone), { ...z });
      });
    }

    const shouldIncludeOverviewZones =
      !ownDivMatch || isDivHead || (isSubUser && showOtherZones);

    if (shouldIncludeOverviewZones) {
      overviewZones
        .filter(
          (z) =>
            !targetDiv ||
            z.division.trim().toLowerCase() === targetDiv.toLowerCase()
        )
        .forEach((z) => {
          const k = keyFor(z.division, z.zone);
          const existing = map.get(k);
          if (existing) {
            if (existing.total === 0 && z.total > 0) existing.total = z.total;
            existing.heads = Array.from(new Set([...existing.heads, ...(z.heads || [])]));
          } else {
            map.set(k, {
              zoneRow: null,
              division: z.division,
              zone: z.zone,
              total: z.total,
              pending: 0,
              verified: 0,
              approved: 0,
              headIds: new Set(),
              headIdsArr: [],
              heads: z.heads || [],
              subUsers: [],
            });
          }
        });

      if (ownDivMatch && isSubUser) {
        zoneSummary.forEach((z) => {
          const k = keyFor(z.division, z.zone);
          const existing = map.get(k);
          if (existing) {
            existing.total = Math.max(existing.total, z.total);
            existing.heads = Array.from(new Set([...existing.heads, ...z.heads]));
          } else {
            map.set(k, { ...z });
          }
        });
      }
    }

    return Array.from(map.values())
      .filter((z) => {
        if (isSubUser && !showOtherZones && ownDivMatch && myZone) {
          return z.zone.trim().toLowerCase() === myZone.toLowerCase();
        }
        return true;
      })
      .filter(
        (z) =>
          !q ||
          z.division.toLowerCase().includes(q) ||
          z.zone.toLowerCase().includes(q) ||
          z.heads.some((h) => h.toLowerCase().includes(q))
      )
      .sort((a, b) => b.total - a.total || a.zone.localeCompare(b.zone));
  }, [
    isScopedDivOrZone,
    activeInspectedDivision,
    myDivision,
    myZone,
    isDivHead,
    isSubUser,
    showOtherZones,
    zoneSummary,
    overviewZones,
    zoneSearch,
  ]);

  const displayedZones = isScopedDivOrZone ? scopedZonesDisplay : zoneSummary;
  const showReducedZoneCols =
    isScopedDivOrZone && (isSubUser || !isViewingOwnScope);

  // Sync sanitized division/zone overview snapshot for Divisional & Zone users when Admin loads page
  useEffect(() => {
    if (loading || isScopedDivOrZone || !profile?.id) return;
    if (!divisionSummary.length && !zoneSummary.length) return;
    if (
      ![
        "super_admin",
        "camp_director",
        "camp_coordinator",
        "administrative_officer",
      ].includes(profile.role)
    ) {
      return;
    }

    const divisionsPayload = divisionSummary
      .filter((d) => d.division !== "Unassigned" || d.total > 0)
      .map((d) => ({
        division: d.division,
        heads: d.heads,
        total: d.total,
        zonesCount: d.zonesCount,
      }));
    const zonesPayload = zoneSummary
      .filter((z) => z.zone !== "Unassigned" && z.zone !== "Division Direct")
      .map((z) => ({
        division: z.division,
        zone: z.zone,
        heads: z.heads,
        total: z.total,
      }));

    let cancelled = false;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled || !session?.access_token) return;
      fetch("/api/divisions-overview", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          divisions: divisionsPayload,
          zones: zonesPayload,
        }),
      }).catch(() => {});
    });

    return () => {
      cancelled = true;
    };
  }, [loading, isScopedDivOrZone, profile?.id, profile?.role, divisionSummary, zoneSummary]);

  const {
    page: zonePage,
    setPage: setZonePage,
    pageSize: zonePageSize,
    setPageSize: setZonePageSize,
    pagedItems: pagedZones,
  } = usePagination(displayedZones, 10);

  const {
    page: trackerPage,
    setPage: setTrackerPage,
    pageSize: trackerPageSize,
    setPageSize: setTrackerPageSize,
    pagedItems: pagedTrackerUsers,
  } = usePagination(userBreakdown, 10);

  if (!canView) {
    return (
      <div className="card p-10 text-center">
        <Shield size={28} className="mx-auto text-slate-400" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Restricted access</h2>
        <p className="mt-1 text-sm text-slate-500">
          Your role does not have access to Division &amp; Zone Analytics.
        </p>
      </div>
    );
  }

  const totalStudents = analytics.reduce((s, r) => s + r.total, 0);
  const headCount = isDivHead
    ? 1
    : profiles.filter((p) => p.role === "divisional_head").length;
  const subCount = userBreakdown.filter((p) => p.role === "sub_user").length;

  const divCols: ExportColumn[] = [
    { key: "division", label: "Division" },
    { key: "headsLabel", label: "Divisional Head(s)" },
    { key: "subUsersCount", label: "Sub-Users" },
    { key: "total", label: "Total Registered" },
    { key: "pending", label: "Pending" },
    { key: "verified", label: "Verified" },
    { key: "approved", label: "Approved" },
  ];

  const userCols: ExportColumn[] = [
    { key: "staff_code", label: "Staff ID" },
    { key: "full_name", label: "Name" },
    { key: "roleLabel", label: "Role" },
    { key: "division", label: "Division" },
    { key: "zone", label: "Zone" },
    { key: "parentName", label: "Reports To" },
    { key: "directCount", label: "Direct Reg." },
    { key: "teamTotal", label: "Total (with Sub-Users)" },
  ];

  const divExportRows = divisionSummary.map((d) => ({
    ...d,
    headsLabel: d.heads.join(", ") || "—",
  }));

  const userExportRows = userBreakdown.map((u) => ({
    ...u,
    staff_code: u.staff_code || "—",
    division: u.division || "—",
    zone: u.zone || "—",
    roleLabel: u.role === "divisional_head" ? "Divisional Head" : "Zone Sub-User",
  }));

  const selectableDivHeads = assignableUsers.filter((u) => {
    const q = divHeadSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.full_name.toLowerCase().includes(q) ||
      (u.division || "").toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  const selectableZoneHeads = assignableUsers.filter((u) => {
    const q = zoneHeadSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.full_name.toLowerCase().includes(q) ||
      (u.division || "").toLowerCase().includes(q) ||
      (u.zone || "").toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            {profile?.role === "divisional_head"
              ? `${profile.division || "Division"} Overview`
              : "Joint Director & Command Analytics"}
          </div>
          <div className="flex items-center justify-between gap-4">
            <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
              {isDivHead
                ? `${myDivision || "My Division"} & Other Divisions`
                : isSubUser
                ? `${myZone || "My Zone"} · Division & Zones`
                : "Divisions, Zones & Sub-User Counts"}
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-500">
            {isDivHead
              ? "Compare status across all divisions and monitor zones under your division."
              : isSubUser
              ? "View other divisions' status and switch between your zone or all zones in your division."
              : "Manage divisions, zones, multi-head assignments, and track registration counts across heads and zone sub-users."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-[#dce4df] bg-white px-3 py-1.5">
            <Search size={14} className="text-slate-400 shrink-0" />
            <input
              value={zoneSearch}
              onChange={(e) => setZoneSearch(e.target.value)}
              placeholder="Filter zone, user, division..."
              className="w-40 bg-transparent text-xs text-slate-800 placeholder:text-slate-400 outline-none"
            />
          </div>

          {!isDivHead && (
            <select
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value)}
              className="input w-auto text-xs font-semibold"
            >
              <option value="all">All Divisions</option>
              {divisionSummary.map((d) => (
                <option key={d.division} value={d.division}>
                  {d.division}
                </option>
              ))}
            </select>
          )}

          {!isSubUser && (
            <select
              value={trackerRoleFilter}
              onChange={(e) => setTrackerRoleFilter(e.target.value)}
              className="input w-auto text-xs font-semibold"
            >
              <option value="all">All Roles</option>
              <option value="divisional_head">Divisional Heads</option>
              <option value="sub_user">Zone Sub-Users</option>
            </select>
          )}

          {(zoneSearch || divisionFilter !== "all" || trackerRoleFilter !== "all") && (
            <button
              type="button"
              onClick={() => {
                setZoneSearch("");
                setDivisionFilter("all");
                setTrackerRoleFilter("all");
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              <X size={12} /> Clear
            </button>
          )}

          {canExport && (
            <>
              {!isDivHead && (
                <button
                  onClick={() =>
                    exportRowsToCsv(
                      divExportRows,
                      divCols,
                      "induccion-divisions-summary.csv"
                    )
                  }
                  disabled={!divExportRows.length}
                  className="btn-secondary"
                >
                  <Download size={15} /> Divisions CSV
                </button>
              )}
              <button
                onClick={() =>
                  exportRowsToCsv(
                    userExportRows,
                    userCols,
                    "induccion-zone-users-counts.csv"
                  )
                }
                disabled={!userExportRows.length}
                className="btn-secondary"
              >
                <Download size={15} /> Counts CSV
              </button>
              <button
                onClick={() =>
                  exportRowsToPdf(userExportRows, userCols, {
                    title: isDivHead
                      ? `${myDivision || "Division"} Registration Counts`
                      : "Division, Zone & User Registration Counts",
                    filename: "induccion-division-user-counts.pdf",
                  })
                }
                disabled={!userExportRows.length}
                className="btn-secondary"
              >
                <FileText size={15} /> PDF
              </button>
            </>
          )}
          {canManageZones && !isDivHead && (
            <button onClick={openCreateDivision} className="btn-secondary">
              <Plus size={15} /> Add Division
            </button>
          )}
          {canManageZones && (
            <button onClick={openCreateZone} className="btn-secondary">
              <Plus size={15} /> Add Zone
            </button>
          )}
          <button onClick={load} disabled={loading} className="btn">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 size={16} className="text-emerald-600" />
            ) : (
              <AlertCircle size={16} className="text-red-600" />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 opacity-60 hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* KPI Strip */}
        <div
          className={`grid gap-4 sm:grid-cols-2 ${
            isScopedDivOrZone ? "xl:grid-cols-3" : "xl:grid-cols-4"
          }`}
        >
          {(isDivHead
            ? [
                {
                  label: "Division Registrations",
                  val: totalStudents,
                  icon: Users,
                  accent: "bg-emerald-50 text-forest border-emerald-100",
                },
                {
                  label: "My Total Zones",
                  val:
                    overviewZones.filter(
                      (z) =>
                        myDivision &&
                        z.division.trim().toLowerCase() === myDivision.toLowerCase()
                    ).length ||
                    zoneSummary.filter(
                      (z) => z.zone !== "Division Direct" && z.zone !== "Unassigned"
                    ).length,
                  icon: MapPin,
                  accent: "bg-sky-50 text-sky-800 border-sky-100",
                },
                {
                  label: "Zone Sub-Users",
                  val: subCount,
                  icon: UserCheck,
                  accent: "bg-mint-soft text-forest border-emerald-100",
                },
              ]
            : isSubUser
            ? [
                {
                  label: "Zone Registrations",
                  val: totalStudents,
                  icon: Users,
                  accent: "bg-emerald-50 text-forest border-emerald-100",
                },
                {
                  label: "Assigned Zone",
                  val: myZone || "My Zone",
                  icon: MapPin,
                  accent: "bg-sky-50 text-sky-800 border-sky-100",
                },
                {
                  label: "Zones in Division",
                  val: Math.max(
                    overviewZones.filter(
                      (z) =>
                        myDivision &&
                        z.division.trim().toLowerCase() === myDivision.toLowerCase()
                    ).length,
                    1
                  ),
                  icon: Building2,
                  accent: "bg-amber-50 text-amber-800 border-amber-100",
                },
              ]
          : [
              {
                label: "Total Registrations",
                val: totalStudents,
                icon: Users,
                accent: "bg-emerald-50 text-forest border-emerald-100",
              },
              {
                label: "Divisions",
                val: divisionSummary.length,
                icon: Building2,
                accent: "bg-amber-50 text-amber-800 border-amber-100",
              },
              {
                label: "Active Zones",
                val: zoneSummary.length,
                icon: MapPin,
                accent: "bg-sky-50 text-sky-800 border-sky-100",
              },
              {
                label: "Heads / Sub-Users",
                val: `${headCount} / ${subCount}`,
                icon: UserCheck,
                accent: "bg-mint-soft text-forest border-emerald-100",
              },
            ]
        ).map(({ label, val, icon: Icon, accent }) => (
          <div key={label} className="card p-5 flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {label}
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900">
                {loading ? "—" : val}
              </div>
            </div>
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl border ${accent}`}
            >
              <Icon size={20} />
            </div>
          </div>
        ))}
      </div>

      {/* Chart + Division Table */}
      {!isScopedDivOrZone ? (
        <div className="grid gap-6 xl:grid-cols-5">
          <div className="card min-w-0 p-4 sm:p-6 xl:col-span-2">
            <h2 className="text-base font-bold text-slate-900">
              Registrations by Division
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Live student intake across divisions
            </p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={divisionSummary.slice(0, 10)}
                  layout="vertical"
                  margin={{ left: 10, right: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#edf2ef" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="division"
                    width={120}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip />
                  <Bar dataKey="total" fill="#123D35" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card overflow-hidden min-w-0 xl:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8eeea] px-4 py-4 sm:px-6">
              <div>
                <h2 className="text-base font-bold text-slate-900">Division Breakdown</h2>
                <p className="text-xs text-slate-500">
                  Click a division to filter zones below, or edit / assign multiple heads
                </p>
              </div>
              <div className="flex items-center gap-2">
                {divisionFilter !== "all" && (
                  <button
                    onClick={() => setDivisionFilter("all")}
                    className="text-xs font-semibold text-forest hover:underline"
                  >
                    Show all divisions
                  </button>
                )}
                {canManageZones && (
                  <button
                    type="button"
                    onClick={openCreateDivision}
                    className="btn-secondary py-1.5 px-3 text-xs"
                  >
                    <Plus size={13} /> Add Division
                  </button>
                )}
              </div>
            </div>

            {/* Mobile Division Cards */}
            <div className="md:hidden divide-y divide-[#eef2ef]">
              {divisionSummary.map((d) => (
                <div
                  key={d.division}
                  onClick={() =>
                    setDivisionFilter(divisionFilter === d.division ? "all" : d.division)
                  }
                  className={`p-4 space-y-2 cursor-pointer ${
                    divisionFilter === d.division ? "bg-mint-soft/70" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-sm text-slate-900">{d.division}</div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-extrabold text-forest">
                        {d.total} total
                      </span>
                      {canManageZones && d.division !== "Unassigned" && (
                        <>
                          <button
                            type="button"
                            title="Edit division & heads"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditDivision(d);
                            }}
                            className="rounded-lg p-1 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            title="Delete division"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteConfirm({
                                kind: "division",
                                id: d.id,
                                label: d.division,
                                divisionName: d.division,
                              });
                            }}
                            className="rounded-lg p-1 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="text-xs text-slate-500">
                    Head(s): {d.heads.length ? d.heads.join(", ") : "—"}
                  </div>
                  <div className="flex gap-4 text-xs text-slate-600">
                    <span>Zones: {d.zonesCount}</span>
                    <span>Sub-Users: {d.subUsersCount}</span>
                    <span>Approved: {d.approved}</span>
                  </div>
                </div>
              ))}
              {!divisionSummary.length && (
                <div className="py-8 text-center text-sm text-slate-400">
                  {loading ? "Loading division data..." : "No division records yet."}
                </div>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Division</th>
                    <th>Divisional Head(s)</th>
                    <th>Sub-Users</th>
                    <th>Total</th>
                    <th>Approved</th>
                    {canManageZones && (
                      <th className="sticky right-0 z-10 bg-[#f6f9f7] text-right">
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {divisionSummary.map((d) => (
                    <tr
                      key={d.division}
                      onClick={() =>
                        setDivisionFilter(
                          divisionFilter === d.division ? "all" : d.division
                        )
                      }
                      className={`cursor-pointer ${
                        divisionFilter === d.division ? "bg-mint-soft/70" : ""
                      }`}
                    >
                      <td className="font-bold text-slate-900">{d.division}</td>
                      <td className="text-xs text-slate-600">
                        {d.heads.length ? (
                          <div className="flex flex-wrap gap-1">
                            {d.heads.map((h) => (
                              <span
                                key={h}
                                className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700"
                              >
                                {h}
                              </span>
                            ))}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{d.subUsersCount}</td>
                      <td className="font-extrabold text-forest">{d.total}</td>
                      <td>{d.approved}</td>
                      {canManageZones && (
                        <td
                          className="sticky right-0 z-10 bg-white whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {d.division !== "Unassigned" && (
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                title="Edit division & assign heads"
                                onClick={() => openEditDivision(d)}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                type="button"
                                title="Delete division"
                                onClick={() =>
                                  setDeleteConfirm({
                                    kind: "division",
                                    id: d.id,
                                    label: d.division,
                                    divisionName: d.division,
                                  })
                                }
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                  {!divisionSummary.length && (
                    <tr>
                      <td
                        colSpan={canManageZones ? 6 : 5}
                        className="py-8 text-center text-sm text-slate-400"
                      >
                        {loading ? "Loading division data..." : "No division records yet."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Status of All / Other Divisions (Chart + Breakdown without Sub-Users, Approved, Actions) */}
          <div className="grid gap-6 xl:grid-cols-5">
            <div className="card min-w-0 p-4 sm:p-6 xl:col-span-2">
              <h2 className="text-base font-bold text-slate-900">
                Registrations by Division
              </h2>
              <p className="text-xs text-slate-500 mb-4">
                Live student intake across divisions
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={allDivisionsStatus.slice(0, 10)}
                    layout="vertical"
                    margin={{ left: 10, right: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#edf2ef" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis
                      type="category"
                      dataKey="division"
                      width={120}
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip />
                    <Bar dataKey="total" fill="#123D35" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card overflow-hidden min-w-0 xl:col-span-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8eeea] px-4 py-4 sm:px-6">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Division Breakdown</h2>
                  <p className="text-xs text-slate-500">
                    Click a division to view its zones below · Status of all divisions
                  </p>
                </div>
                {!isViewingOwnScope && (
                  <button
                    type="button"
                    onClick={() => setInspectedDivision("my")}
                    className="text-xs font-semibold text-forest hover:underline"
                  >
                    Back to My Division
                  </button>
                )}
              </div>

              {/* Mobile Division Status Cards */}
              <div className="md:hidden divide-y divide-[#eef2ef]">
                {allDivisionsStatus.map((d) => {
                  const isOwn =
                    Boolean(myDivision) &&
                    d.division.toLowerCase() === myDivision.toLowerCase();
                  const isSelected =
                    activeInspectedDivision.toLowerCase() === d.division.toLowerCase();
                  return (
                    <div
                      key={d.division}
                      onClick={() => {
                        setInspectedDivision(isOwn ? "my" : d.division);
                        if (isSubUser) setShowOtherZones(true);
                      }}
                      className={`p-4 space-y-1.5 cursor-pointer ${
                        isSelected ? "bg-mint-soft/70" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">
                            {d.division}
                          </span>
                          {isOwn && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-forest">
                              My Division
                            </span>
                          )}
                        </div>
                        <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-extrabold text-forest">
                          {d.total} total
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">
                        Head(s): {d.heads.length ? d.heads.join(", ") : "—"}
                      </div>
                    </div>
                  );
                })}
                {!allDivisionsStatus.length && (
                  <div className="py-8 text-center text-sm text-slate-400">
                    {loading ? "Loading division status..." : "No division records yet."}
                  </div>
                )}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="table w-full">
                  <thead>
                    <tr>
                      <th>Division</th>
                      <th>Divisional Head(s)</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allDivisionsStatus.map((d) => {
                      const isOwn =
                        Boolean(myDivision) &&
                        d.division.toLowerCase() === myDivision.toLowerCase();
                      const isSelected =
                        activeInspectedDivision.toLowerCase() === d.division.toLowerCase();
                      return (
                        <tr
                          key={d.division}
                          onClick={() => {
                            setInspectedDivision(isOwn ? "my" : d.division);
                            if (isSubUser) setShowOtherZones(true);
                          }}
                          className={`cursor-pointer ${
                            isSelected ? "bg-mint-soft/70" : ""
                          }`}
                        >
                          <td className="font-bold text-slate-900">
                            <span className="inline-flex items-center gap-2">
                              {d.division}
                              {isOwn && (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-forest">
                                  My Division
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="text-xs text-slate-600">
                            {d.heads.length ? (
                              <div className="flex flex-wrap gap-1">
                                {d.heads.map((h) => (
                                  <span
                                    key={h}
                                    className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700"
                                  >
                                    {h}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="font-extrabold text-forest">{d.total}</td>
                        </tr>
                      );
                    })}
                    {!allDivisionsStatus.length && (
                      <tr>
                        <td colSpan={3} className="py-8 text-center text-sm text-slate-400">
                          {loading ? "Loading division status..." : "No division records yet."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Registrations by Zone ({activeInspectedDivision || "My Division"})
                </h2>
                <p className="text-xs text-slate-500">
                  {isSubUser && !showOtherZones && isViewingOwnScope
                    ? "Showing your assigned zone. Switch to All Zones in Division to see other zones."
                    : `Live student intake across zones in ${activeInspectedDivision || "this division"}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isSubUser && isViewingOwnScope && (
                  <div className="inline-flex rounded-xl border border-[#d6e2dc] bg-[#f6f9f7] p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setShowOtherZones(false)}
                      className={`rounded-lg px-3 py-1 transition ${
                        !showOtherZones
                          ? "bg-forest text-white shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      My Zone Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowOtherZones(true)}
                      className={`rounded-lg px-3 py-1 transition ${
                        showOtherZones
                          ? "bg-forest text-white shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      See Other Zones
                    </button>
                  </div>
                )}
                {allDivisionsStatus.length > 1 && (
                  <select
                    value={inspectedDivision}
                    onChange={(e) => {
                      const val = e.target.value;
                      setInspectedDivision(val);
                      if (isSubUser && val !== "my") setShowOtherZones(true);
                    }}
                    className="input w-auto text-xs font-semibold"
                  >
                    <option value="my">My Division ({myDivision || "Assigned"})</option>
                    {allDivisionsStatus
                      .filter(
                        (d) =>
                          !myDivision ||
                          d.division.toLowerCase() !== myDivision.toLowerCase()
                      )
                      .map((d) => (
                        <option key={d.division} value={d.division}>
                          Other: {d.division}
                        </option>
                      ))}
                  </select>
                )}
              </div>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={displayedZones} barSize={38}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#edf2ef" vertical={false} />
                  <XAxis dataKey="zone" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="total" fill="#123D35" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Zone Breakdown */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Zone-wise Registrations
              {isScopedDivOrZone && activeInspectedDivision
                ? ` · ${activeInspectedDivision}`
                : ""}
            </h2>
            <p className="text-xs text-slate-500">
              {showReducedZoneCols
                ? "Compare zones within the selected division and their current registration totals"
                : "Shows every zone, assigned zone head(s), zone sub-users, and registration counts"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isSubUser && isViewingOwnScope && (
              <button
                type="button"
                onClick={() => setShowOtherZones((v) => !v)}
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                {showOtherZones ? "Show My Zone Only" : "See Other Zones in Division"}
              </button>
            )}
            {isScopedDivOrZone && !isViewingOwnScope && (
              <button
                type="button"
                onClick={() => setInspectedDivision("my")}
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                Back to My Division
              </button>
            )}
            {canManageZones && !isScopedDivOrZone && (
              <button
                type="button"
                onClick={openCreateZone}
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                <Plus size={13} /> Add Zone
              </button>
            )}
          </div>
        </div>

        {/* Mobile Zone Cards */}
        <div className="md:hidden divide-y divide-[#eef2ef]">
          {pagedZones.map((z) => {
            const isOwnZone =
              Boolean(myZone) && z.zone.trim().toLowerCase() === myZone.toLowerCase();
            return (
              <div key={`${z.division}-${z.zone}`} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-forest">
                        {z.zone}
                      </span>
                      {isSubUser && isOwnZone && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-forest">
                          My Zone
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-500">{z.division}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-lg font-extrabold text-slate-900">
                      {z.total}
                    </span>
                    {canManageZones && !isScopedDivOrZone && z.zone !== "Unassigned" && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditZone(z)}
                          className="rounded-lg p-1 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                        >
                          <Pencil size={14} />
                        </button>
                        {z.zoneRow?.id && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteConfirm({
                                kind: "zone",
                                id: z.zoneRow!.id,
                                label: `${z.zone} (${z.division})`,
                              })
                            }
                            className="rounded-lg p-1 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
                <div className="text-xs text-slate-600">
                  Zone Head(s): {z.heads.length ? z.heads.join(", ") : "—"}
                </div>
                {!showReducedZoneCols && (
                  <>
                    <div className="text-xs text-slate-600">
                      Sub-User(s): {z.subUsers.length ? z.subUsers.join(", ") : "—"}
                    </div>
                    <div className="flex gap-3 text-[11px] text-slate-500">
                      <span>Pending: {z.pending}</span>
                      <span>Verified: {z.verified}</span>
                      <span>Approved: {z.approved}</span>
                    </div>
                  </>
                )}
              </div>
            );
          })}
          {!displayedZones.length && (
            <div className="py-8 text-center text-sm text-slate-400">
              No zone registrations yet.
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>Division</th>
                <th>Zone</th>
                <th>Assigned Zone Head(s)</th>
                {!showReducedZoneCols && <th>Assigned Sub-User(s)</th>}
                <th>Total</th>
                {!showReducedZoneCols && (
                  <>
                    <th>Pending</th>
                    <th>Verified</th>
                    <th>Approved</th>
                  </>
                )}
                {canManageZones && !isScopedDivOrZone && (
                  <th className="sticky right-0 z-10 bg-[#f6f9f7] text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody>
              {pagedZones.map((z) => {
                const isOwnZone =
                  Boolean(myZone) && z.zone.trim().toLowerCase() === myZone.toLowerCase();
                return (
                  <tr
                    key={`${z.division}-${z.zone}`}
                    className={isSubUser && isOwnZone ? "bg-mint-soft/50" : ""}
                  >
                    <td className="font-semibold text-slate-800">{z.division}</td>
                    <td>
                      <div className="inline-flex items-center gap-1.5">
                        <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-forest">
                          {z.zone}
                        </span>
                        {isSubUser && isOwnZone && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-forest">
                            My Zone
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="text-xs text-slate-600">
                      {z.heads.length ? (
                        <div className="flex flex-wrap gap-1">
                          {z.heads.map((h) => (
                            <span
                              key={h}
                              className="rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-900"
                            >
                              {h}
                            </span>
                          ))}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    {!showReducedZoneCols && (
                      <td className="text-xs text-slate-600">
                        {z.subUsers.length ? z.subUsers.join(", ") : "—"}
                      </td>
                    )}
                    <td className="font-extrabold text-slate-900">{z.total}</td>
                    {!showReducedZoneCols && (
                      <>
                        <td>{z.pending}</td>
                        <td>{z.verified}</td>
                        <td>{z.approved}</td>
                      </>
                    )}
                    {canManageZones && !isScopedDivOrZone && (
                      <td className="sticky right-0 z-10 bg-white whitespace-nowrap">
                        {z.zone !== "Unassigned" && (
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              title="Edit zone & assign heads"
                              onClick={() => openEditZone(z)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                            >
                              <Pencil size={15} />
                            </button>
                            {z.zoneRow?.id && (
                              <button
                                type="button"
                                title="Delete zone"
                                onClick={() =>
                                  setDeleteConfirm({
                                    kind: "zone",
                                    id: z.zoneRow!.id,
                                    label: `${z.zone} (${z.division})`,
                                  })
                                }
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {!displayedZones.length && (
                <tr>
                  <td
                    colSpan={
                      showReducedZoneCols
                        ? 4
                        : canManageZones && !isScopedDivOrZone
                        ? 9
                        : 8
                    }
                    className="py-8 text-center text-sm text-slate-400"
                  >
                    No zone registrations yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          page={zonePage}
          pageSize={zonePageSize}
          totalItems={displayedZones.length}
          onPageChange={setZonePage}
          onPageSizeChange={setZonePageSize}
        />
      </div>

      {/* Divisional Heads & Sub-Users Count Table */}
      {!isSubUser && (
      <div className="card overflow-hidden">
        <div className="border-b border-[#e8eeea] px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">
            Divisional Heads &amp; Sub-Users Registration Tracker
          </h2>
          <p className="text-xs text-slate-500">
            Individual and team registration totals per Divisional Head and Zone Sub-User
          </p>
        </div>
        {/* Mobile User Tracker Cards */}
        <div className="md:hidden divide-y divide-[#eef2ef]">
          {pagedTrackerUsers.map((u) => (
            <div key={u.id} className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-sm text-slate-900">{u.full_name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    {u.staff_code && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                        {u.staff_code}
                      </span>
                    )}
                    <span className="rounded-full border border-[#d6e2dc] bg-mint-soft px-2 py-0.5 text-[11px] font-semibold text-forest">
                      {u.role === "divisional_head" ? "Divisional Head" : "Zone Sub-User"}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-lg font-extrabold text-forest">
                    {u.teamTotal}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Direct: {u.directCount}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f8faf9] p-2.5 text-xs">
                <div>
                  <span className="block text-[10px] uppercase text-slate-400">
                    Division / Zone
                  </span>
                  <span className="font-medium text-slate-800">
                    {[u.division, u.zone].filter(Boolean).join(" · ") || "—"}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-slate-400">
                    Reports To
                  </span>
                  <span className="font-medium text-slate-800">{u.parentName}</span>
                </div>
              </div>
            </div>
          ))}
          {!userBreakdown.length && (
            <div className="py-8 text-center text-sm text-slate-400">
              No divisional heads or sub-users found for this filter.
            </div>
          )}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Role</th>
                <th>Division</th>
                <th>Zone</th>
                <th>Reports To</th>
                <th>Direct</th>
                <th>Team Total</th>
              </tr>
            </thead>
            <tbody>
              {pagedTrackerUsers.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                      {u.staff_code || "—"}
                    </span>
                  </td>
                  <td className="font-semibold text-slate-900">{u.full_name}</td>
                  <td>
                    <span className="rounded-full border border-[#d6e2dc] bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-forest">
                      {u.role === "divisional_head" ? "Divisional Head" : "Zone Sub-User"}
                    </span>
                  </td>
                  <td>{u.division || "—"}</td>
                  <td>{u.zone || "—"}</td>
                  <td className="text-xs text-slate-500">{u.parentName}</td>
                  <td className="font-semibold">{u.directCount}</td>
                  <td className="font-extrabold text-forest">{u.teamTotal}</td>
                </tr>
              ))}
              {!userBreakdown.length && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sm text-slate-400">
                    No divisional heads or sub-users found for this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          page={trackerPage}
          pageSize={trackerPageSize}
          totalItems={userBreakdown.length}
          onPageChange={setTrackerPage}
          onPageSizeChange={setTrackerPageSize}
        />
      </div>
      )}

      {isDivHead && (
        <PublishedResultsPanel
          title={`Published Camp Results · ${myDivision || "My Division"}`}
          subtitle="Results and eligibility of students added by you and your zone sub-users once published by Admin"
        />
      )}

      {/* Add / Edit Division Modal (Multi-Head Assignment) */}
      {divModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveDivision}
            className="card w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingDivision ? "Edit Division & Assign Heads" : "Add New Division"}
                </h2>
                <p className="text-xs text-slate-500">
                  Name the division and assign one or multiple heads
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDivModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <label className="block text-xs font-semibold text-slate-700">
                Division Name <span className="text-red-500">*</span>
                <input
                  required
                  className="input mt-1.5"
                  value={divNameInput}
                  onChange={(e) => setDivNameInput(e.target.value)}
                  placeholder="e.g. Malappuram West Division"
                />
              </label>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Assign Division Head(s) ({divHeadIds.length} selected)
                  </span>
                  <input
                    type="text"
                    value={divHeadSearch}
                    onChange={(e) => setDivHeadSearch(e.target.value)}
                    placeholder="Filter heads/users..."
                    className="rounded-full border border-[#d6e0da] bg-white px-3 py-1 text-[11px] outline-none w-40"
                  />
                </div>
                <div className="max-h-52 overflow-y-auto rounded-xl border border-[#dce4df] bg-white divide-y divide-[#eef2ef]">
                  {selectableDivHeads.map((u) => {
                    const checked = divHeadIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleDivHead(u.id)}
                        className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                          checked
                            ? "bg-mint-soft text-forest font-semibold"
                            : "hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <div>
                          <div>{u.full_name}</div>
                          <div className="text-[10px] text-slate-400 capitalize">
                            {u.role.replaceAll("_", " ")}
                            {u.division ? ` · ${u.division}` : ""}
                          </div>
                        </div>
                        {checked && <Check size={14} className="text-forest shrink-0" />}
                      </button>
                    );
                  })}
                  {!selectableDivHeads.length && (
                    <div className="p-4 text-center text-xs text-slate-400">
                      No matching users found.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDivModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingDiv} className="btn">
                {savingDiv
                  ? "Saving..."
                  : editingDivision
                  ? "Save Division"
                  : "Create Division"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Zone Modal (Multi-Head Assignment) */}
      {zoneModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveZone}
            className="card w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingZone?.id ? "Edit Zone & Assign Heads" : "Add Zone"}
                </h2>
                <p className="text-xs text-slate-500">
                  Assign this zone under a division and pick one or multiple zone heads
                </p>
              </div>
              <button
                type="button"
                onClick={() => setZoneModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <label className="block text-xs font-semibold text-slate-700">
                Division <span className="text-red-500">*</span>
                <input
                  required
                  list="division-options-list"
                  className="input mt-1.5"
                  value={zoneDivision}
                  onChange={(e) => setZoneDivision(e.target.value)}
                  placeholder="Select or type division name"
                />
                <datalist id="division-options-list">
                  {divisionSummary
                    .filter((d) => d.division !== "Unassigned")
                    .map((d) => (
                      <option key={d.division} value={d.division} />
                    ))}
                </datalist>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Zone Name <span className="text-red-500">*</span>
                <input
                  required
                  className="input mt-1.5"
                  value={zoneNameInput}
                  onChange={(e) => setZoneNameInput(e.target.value)}
                  placeholder="e.g. Tirur Zone"
                />
              </label>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Assign Zone Head(s) ({zoneHeadIds.length} selected)
                  </span>
                  <input
                    type="text"
                    value={zoneHeadSearch}
                    onChange={(e) => setZoneHeadSearch(e.target.value)}
                    placeholder="Filter heads/users..."
                    className="rounded-full border border-[#d6e0da] bg-white px-3 py-1 text-[11px] outline-none w-40"
                  />
                </div>
                <div className="max-h-52 overflow-y-auto rounded-xl border border-[#dce4df] bg-white divide-y divide-[#eef2ef]">
                  {selectableZoneHeads.map((u) => {
                    const checked = zoneHeadIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleZoneHead(u.id)}
                        className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                          checked
                            ? "bg-mint-soft text-forest font-semibold"
                            : "hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <div>
                          <div>{u.full_name}</div>
                          <div className="text-[10px] text-slate-400 capitalize">
                            {u.role.replaceAll("_", " ")}
                            {u.division ? ` · ${u.division}` : ""}
                            {u.zone ? ` · ${u.zone}` : ""}
                          </div>
                        </div>
                        {checked && <Check size={14} className="text-forest shrink-0" />}
                      </button>
                    );
                  })}
                  {!selectableZoneHeads.length && (
                    <div className="p-4 text-center text-xs text-slate-400">
                      No matching users found.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setZoneModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingZone} className="btn">
                {savingZone ? "Saving..." : editingZone?.id ? "Save Zone" : "Create Zone"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-md p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">
              Delete {deleteConfirm.kind === "division" ? "Division" : "Zone"}?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Remove <strong>{deleteConfirm.label}</strong>
              {deleteConfirm.kind === "division"
                ? " and its zone configuration entries"
                : ""}
              ? Existing student registration records remain untouched unless reassigned.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDeleteConfirm(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
