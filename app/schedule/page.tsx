"use client";

import ModulePage from "@/components/ModulePage";

export default function Schedule() {
  return (
    <ModulePage
      title="Programme Schedule"
      description="Manage sessions, venues, facilitators, notes, and exports."
      table="sessions"
      moduleKey="schedule"
      filters={[
        { key: "session_date", label: "Dates", autoFromRows: true },
        {
          key: "venue",
          label: "Venues",
          autoFromRows: true,
          includeMissingOption: true,
          missingLabel: "No Venue",
        },
        {
          key: "lead_name",
          label: "Session Leads",
          autoFromRows: true,
          includeMissingOption: true,
          missingLabel: "Unassigned",
        },
      ]}
      columns={[
        { key: "session_date", label: "Date" },
        { key: "start_time", label: "Start" },
        { key: "end_time", label: "End" },
        { key: "title", label: "Session" },
        { key: "venue", label: "Venue" },
        { key: "lead_name", label: "Session Lead" },
        { key: "notes", label: "Notes", defaultVisible: false },
      ]}
      fields={[
        { key: "title", label: "Session title", required: true },
        { key: "session_date", label: "Date", type: "date", required: true },
        { key: "start_time", label: "Start time", type: "time" },
        { key: "end_time", label: "End time", type: "time" },
        { key: "venue", label: "Venue" },
        { key: "lead_name", label: "Responsible person" },
        { key: "notes", label: "Session notes", type: "textarea" },
      ]}
    />
  );
}
