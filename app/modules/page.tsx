"use client";

import { useAuth } from "@/components/Providers";
import { TeachingModulesPortal } from "@/components/TeachingModulesPortal";
import { StaffNoticesPanel } from "@/components/StaffNoticesPanel";
import { Shield } from "lucide-react";

export default function TeachingModulesPage() {
  const { profile, can } = useAuth();
  const isAllowed =
    profile?.role !== "divisional_head" &&
    profile?.role !== "sub_user" &&
    (can("my_schedule", "view") || can("schedule", "view") || profile?.role === "teacher");

  if (!isAllowed) {
    return (
      <div className="card p-10 text-center">
        <Shield size={28} className="mx-auto text-slate-400" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Restricted access</h2>
        <p className="mt-1 text-sm text-slate-500">
          Teaching Modules are available for Teachers and Camp Academic / Admin staff.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <TeachingModulesPortal />
      <StaffNoticesPanel compact />
    </div>
  );
}
