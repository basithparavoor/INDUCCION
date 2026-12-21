"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ModulePage, {
  type ModuleColumn,
  type ModuleField,
  type ModuleFilter,
} from "@/components/ModulePage";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import { userBelongsToWing } from "@/lib/campWing";
import { UserCog } from "lucide-react";

export default function Staff() {
  const { rolesList, roleTemplates, activeWing } = useAuth();
  const [profiles, setProfiles] = useState<
    { id: string; full_name: string; email: string | null; role: string; permissions?: any }[]
  >([]);

  useEffect(() => {
    supabase
      .from("profiles")
      .select("id,full_name,email,role,permissions")
      .eq("active", true)
      .not("role", "in", "(divisional_head,sub_user)")
      .order("full_name")
      .then(({ data }) =>
        setProfiles(
          ((data as any[]) || []).filter((p) =>
            userBelongsToWing(p, activeWing, roleTemplates)
          )
        )
      );
  }, [activeWing, roleTemplates]);

  const roleLabelMap = useMemo(
    () => new Map(rolesList.map((r) => [r.value, r.label])),
    [rolesList]
  );

  const profileMap = useMemo(
    () =>
      new Map(
        profiles.map((p) => [
          p.id,
          `${p.full_name} (${roleLabelMap.get(p.role) || (p.role || "").replaceAll("_", " ")})`,
        ])
      ),
    [profiles, roleLabelMap]
  );

  const profileById = useMemo(
    () => new Map(profiles.map((p) => [p.id, p])),
    [profiles]
  );

  const columns: ModuleColumn[] = [
    { key: "staff_name", label: "Staff Member" },
    {
      key: "profile_id",
      label: "Linked User Account",
      format: (v) => (v ? profileMap.get(v) || v : "Unlinked"),
    },
    { key: "department", label: "Department" },
    { key: "duty", label: "Responsibility" },
    { key: "venue", label: "Venue" },
    { key: "shift", label: "Shift" },
  ];

  const fields: ModuleField[] = [
    {
      key: "profile_id",
      label: "Link user account (auto-fills staff name)",
      type: "select",
      options: profiles.map((p) => ({
        value: p.id,
        label: `${p.full_name}${p.email ? ` · ${p.email}` : ""} (${
          roleLabelMap.get(p.role) || p.role.replaceAll("_", " ")
        })`,
      })),
    },
    { key: "staff_name", label: "Staff name", required: true },
    { key: "department", label: "Department", required: true },
    { key: "duty", label: "Duty / responsibility", required: true },
    { key: "venue", label: "Venue" },
    { key: "shift", label: "Shift / time" },
  ];

  const handleFieldChange = (
    key: string,
    value: any,
    nextForm: Record<string, any>
  ) => {
    if (key === "profile_id" && value) {
      const user = profileById.get(value);
      if (user) {
        return { ...nextForm, staff_name: user.full_name };
      }
    }
    return nextForm;
  };

  const filters: ModuleFilter[] = [
    { key: "department", label: "Departments", autoFromRows: true },
    {
      key: "venue",
      label: "Venues",
      autoFromRows: true,
      includeMissingOption: true,
      missingLabel: "No Venue",
    },
    {
      key: "shift",
      label: "Shifts",
      autoFromRows: true,
      includeMissingOption: true,
      missingLabel: "No Shift",
    },
    {
      key: "profile_id",
      label: "User Link",
      options: [
        { value: "linked", label: "Linked to User" },
        { value: "__missing__", label: "Unlinked" },
      ],
      match: (r, val) =>
        val === "linked" ? Boolean(r.profile_id) : !r.profile_id,
    },
  ];

  return (
    <div className="space-y-6">
      <ModulePage
        title="Staff & Duties"
        description="Assign staff duties and link records directly to portal user accounts."
        table="staff_assignments"
        moduleKey="staff"
        campScoped
        columns={columns}
        fields={fields}
        filters={filters}
        onFieldChange={handleFieldChange}
        headerExtras={
          <Link href="/users" className="btn-secondary">
            <UserCog size={15} />
            Manage Users
          </Link>
        }
      />
    </div>
  );
}
