"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Plus, RefreshCw, Search, X, CheckCircle2, AlertCircle } from "lucide-react";

type Column = { key: string; label: string };
type Field = { key: string; label: string; type?: string; required?: boolean };

const statusColors: Record<string, string> = {
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  verified: "bg-teal-50 text-teal-700 border-teal-200",
  procured: "bg-emerald-50 text-emerald-700 border-emerald-200",
  ready: "bg-emerald-50 text-emerald-700 border-emerald-200",
  assigned: "bg-emerald-50 text-emerald-700 border-emerald-200",
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  quantity_to_confirm: "bg-orange-50 text-orange-800 border-orange-200",
  waitlisted: "bg-slate-100 text-slate-700 border-slate-200",
  cancelled: "bg-red-50 text-red-700 border-red-200",
};

export default function ModulePage({
  title,
  description,
  table,
  columns,
  fields = [],
}: {
  title: string;
  description: string;
  table: string;
  columns: Column[];
  fields?: Field[];
}) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({});
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300);

    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setRows(data || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [table]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const payload: Record<string, any> = {};
    for (const f of fields) {
      const raw = form[f.key];
      if (raw === undefined || raw === "") continue;
      payload[f.key] = f.type === "number" ? Number(raw) : raw;
    }

    const { error } = await supabase.from(table).insert(payload);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setFeedback({ type: "ok", text: "Record saved successfully." });
      setForm({});
      setShow(false);
      await load();
    }
    setSaving(false);
  };

  const filtered = rows.filter((r) =>
    columns.some((c) =>
      String(r[c.key] ?? "")
        .toLowerCase()
        .includes(search.toLowerCase())
    )
  );

  const renderCell = (col: Column, row: any) => {
    const val = row[col.key];
    if (val === null || val === undefined || val === "") {
      return <span className="text-slate-300">—</span>;
    }
    if (col.key === "status") {
      const normalized = String(val).toLowerCase();
      const cls =
        statusColors[normalized] || "bg-slate-100 text-slate-700 border-slate-200";
      return (
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${cls}`}
        >
          {String(val).replaceAll("_", " ")}
        </span>
      );
    }
    if (col.key === "registration_no" || col.key === "code") {
      return (
        <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-700">
          {String(val)}
        </span>
      );
    }
    return <span className="text-slate-700">{String(val)}</span>;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Camp Operations
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            {title}
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">{description}</p>
        </div>

        <div className="flex items-center gap-2.5">
          <button onClick={load} disabled={loading} className="btn-secondary">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
          {fields.length > 0 && (
            <button onClick={() => setShow((v) => !v)} className="btn">
              {show ? <X size={16} /> : <Plus size={16} />}
              {show ? "Close form" : "Add record"}
            </button>
          )}
        </div>
      </div>

      {/* Feedback Toast */}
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
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 opacity-60 hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Slide-down Form */}
      {show && (
        <form onSubmit={save} className="card p-6 shadow-elevated">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                New {title.toLowerCase()} record
              </h2>
              <p className="text-xs text-slate-500">
                Fields marked with * are required
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {fields.map((f) => (
              <label key={f.key} className="block text-xs font-semibold text-slate-700">
                {f.label}
                {f.required && <span className="ml-1 text-red-500">*</span>}
                <input
                  className="input mt-1.5"
                  type={f.type || "text"}
                  required={f.required}
                  value={form[f.key] ?? ""}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
              </label>
            ))}
          </div>

          <div className="mt-6 flex items-center gap-2.5 border-t border-slate-100 pt-4">
            <button disabled={saving} className="btn">
              {saving ? "Saving..." : "Save record"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShow(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Search & Table Card */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-5 py-3.5">
          <div className="flex flex-1 items-center gap-2.5 min-w-[220px]">
            <Search size={16} className="text-slate-400 shrink-0" />
            <input
              className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none"
              placeholder={`Search ${title.toLowerCase()}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <span className="rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-forest">
            {filtered.length} {filtered.length === 1 ? "record" : "records"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.key}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    {columns.map((c) => (
                      <td key={c.key}>
                        <div className="h-4 w-24 animate-pulse rounded bg-slate-100" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : filtered.length ? (
                filtered.map((r, i) => (
                  <tr key={r.id || i}>
                    {columns.map((c) => (
                      <td key={c.key}>{renderCell(c, r)}</td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="py-12 text-center text-sm text-slate-400"
                  >
                    No matching records found.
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
