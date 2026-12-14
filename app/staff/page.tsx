import ModulePage from "@/components/ModulePage";

export default function Staff() {
  return (
    <ModulePage
      title="Staff & Duties"
      description="Record staff members, departments, venues, shifts, and duty assignments."
      table="staff_assignments"
      moduleKey="staff"
      columns={[
        { key: "staff_name", label: "Staff Member" },
        { key: "department", label: "Department" },
        { key: "duty", label: "Responsibility" },
        { key: "venue", label: "Venue" },
        { key: "shift", label: "Shift" },
      ]}
      fields={[
        { key: "staff_name", label: "Staff name", required: true },
        { key: "department", label: "Department", required: true },
        { key: "duty", label: "Duty / responsibility", required: true },
        { key: "venue", label: "Venue" },
        { key: "shift", label: "Shift / time" },
      ]}
    />
  );
}
