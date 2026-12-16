"use client";

import { useEffect, useMemo, useState } from "react";
import ModulePage, {
  type ModuleColumn,
  type ModuleField,
  type ModuleFilter,
} from "@/components/ModulePage";
import { supabase } from "@/lib/supabase";

export default function Teams() {
  const [mentors, setMentors] = useState<{ id: string; full_name: string }[]>([]);

  useEffect(() => {
    supabase
      .from("profiles")
      .select("id,full_name")
      .eq("active", true)
      .not("role", "in", "(divisional_head,sub_user)")
      .order("full_name")
      .then(({ data }) => setMentors(data || []));
  }, []);

  const mentorMap = useMemo(
    () => new Map(mentors.map((m) => [m.id, m.full_name])),
    [mentors]
  );

  const columns: ModuleColumn[] = [
    { key: "code", label: "Team Code" },
    { key: "name", label: "Team Name" },
    { key: "leader_name", label: "Team Leader" },
    {
      key: "mentor_id",
      label: "Assigned Mentor",
      format: (v) => (v ? mentorMap.get(v) || v : ""),
    },
  ];

  const fields: ModuleField[] = [
    { key: "name", label: "Team name", required: true },
    { key: "code", label: "Team code", required: true, placeholder: "e.g. T07" },
    { key: "leader_name", label: "Team leader" },
    {
      key: "mentor_id",
      label: "Staff mentor",
      type: "select",
      options: mentors.map((m) => ({ value: m.id, label: m.full_name })),
    },
  ];

  const filters: ModuleFilter[] = [
    {
      key: "mentor_id",
      label: "Mentors",
      options: [
        ...mentors.map((m) => ({ value: m.id, label: m.full_name })),
        { value: "__missing__", label: "No Mentor" },
      ],
    },
  ];

  return (
    <ModulePage
      title="Teams & Volunteers"
      description="Manage student teams, codes, leaders, and assigned staff mentors."
      table="teams"
      moduleKey="teams"
      columns={columns}
      fields={fields}
      filters={filters}
    />
  );
}
