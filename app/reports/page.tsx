"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Download, FileSpreadsheet, Package, Users, MapPin } from "lucide-react";

function downloadCsv(rows: any[], filename: string) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v: any) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const content = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join(
    "\n"
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8;" }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function Reports() {
  const [students, setStudents] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      supabase
        .from("students")
        .select(
          "registration_no,full_name,class_grade,institution,district,parent_name,parent_phone,status"
        )
        .order("full_name"),
      supabase
        .from("inventory_items")
        .select("category,item_name,quantity_required,quantity_available,status")
        .order("category"),
    ]).then(([s, i]) => {
      setStudents(s.data || []);
      setInventory(i.data || []);
      setLoading(false);
    });
  }, []);

  const approvedCount = students.filter((s) =>
    ["approved", "verified"].includes((s.status || "").toLowerCase())
  ).length;
  const districts = new Set(students.map((s) => s.district).filter(Boolean)).size;

  return (
    <div className="space-y-6">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
          Camp Operations
        </div>
        <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
          Reports & Exports
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Export verified camp datasets for authorised operational use.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-5 flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-mint-soft text-forest">
            <Users size={20} />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Total Students
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {loading ? "—" : students.length}
            </div>
          </div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <FileSpreadsheet size={20} />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Verified / Approved
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {loading ? "—" : approvedCount}
            </div>
          </div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
            <MapPin size={20} />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Districts Represented
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {loading ? "—" : districts}
            </div>
          </div>
        </div>
      </div>

      {/* Export Cards */}
      <div className="grid gap-5 md:grid-cols-2">
        <div className="card card-hover p-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-mint-soft text-forest">
            <FileSpreadsheet size={20} />
          </div>
          <h2 className="mt-4 text-base font-bold text-slate-900">
            Student Registration Export
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Includes registration ID, name, grade, institution, district, guardian
            contact, and status ({students.length} records).
          </p>
          <button
            onClick={() => downloadCsv(students, "induccion-student-report.csv")}
            disabled={!students.length}
            className="btn mt-5"
          >
            <Download size={16} />
            Download Students CSV
          </button>
        </div>

        <div className="card card-hover p-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
            <Package size={20} />
          </div>
          <h2 className="mt-4 text-base font-bold text-slate-900">
            Inventory & Procurement Export
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Includes category, item name, required quantity, available stock, and
            procurement status ({inventory.length} items).
          </p>
          <button
            onClick={() => downloadCsv(inventory, "induccion-inventory-report.csv")}
            disabled={!inventory.length}
            className="btn-secondary mt-5"
          >
            <Download size={16} />
            Download Inventory CSV
          </button>
        </div>
      </div>

      {/* Preview Table */}
      <div className="card overflow-hidden">
        <div className="border-b border-[#e8eeea] px-6 py-4">
          <h3 className="text-sm font-bold text-slate-900">
            Student export preview
          </h3>
          <p className="text-xs text-slate-500">
            Showing up to the first 10 records from the export dataset
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>ID</th>
                <th>Full Name</th>
                <th>Grade</th>
                <th>District</th>
                <th>Guardian</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {students.slice(0, 10).map((s, idx) => (
                <tr key={s.registration_no || idx}>
                  <td>
                    <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-700">
                      {s.registration_no || "—"}
                    </span>
                  </td>
                  <td className="font-semibold text-slate-900">{s.full_name}</td>
                  <td>{s.class_grade || "—"}</td>
                  <td>{s.district || "—"}</td>
                  <td>{s.parent_name || s.parent_phone || "—"}</td>
                  <td className="capitalize">{s.status}</td>
                </tr>
              ))}
              {!students.length && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-400">
                    {loading ? "Loading report data..." : "No student records yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
