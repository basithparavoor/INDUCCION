"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

export type OverviewDivisionItem = {
  division: string;
  heads: string[];
  total: number;
  zonesCount?: number;
};

type Props = {
  divisions: OverviewDivisionItem[];
  myDivision?: string | null;
  selectedDivision?: string | null;
  loading?: boolean;
  onSelectDivision?: (division: string, isOwn: boolean) => void;
  onResetSelection?: () => void;
  showResetButton?: boolean;
  subtitle?: string;
  hrefForDivision?: (division: string, isOwn: boolean) => string;
};

export function DivisionsOverviewPanels({
  divisions,
  myDivision,
  selectedDivision,
  loading = false,
  onSelectDivision,
  onResetSelection,
  showResetButton = false,
  subtitle = "Click a division to view its zones · Status of all divisions",
  hrefForDivision,
}: Props) {
  const router = useRouter();
  const myDivNorm = (myDivision || "").trim().toLowerCase();
  const selNorm = (selectedDivision || "").trim().toLowerCase();

  return (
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
              data={divisions.slice(0, 10)}
              layout="vertical"
              margin={{ left: 10, right: 16 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#edf2ef"
                horizontal={false}
              />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
              <YAxis
                type="category"
                dataKey="division"
                width={120}
                tick={{ fontSize: 11 }}
              />
              <Tooltip cursor={{ fill: "rgba(18, 61, 53, 0.06)" }} />
              <Bar dataKey="total" fill="#123D35" radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card overflow-hidden min-w-0 xl:col-span-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8eeea] px-4 py-4 sm:px-6">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Division Breakdown
            </h2>
            <p className="text-xs text-slate-500">{subtitle}</p>
          </div>
          <div className="flex items-center gap-3">
            {showResetButton && onResetSelection && (
              <button
                type="button"
                onClick={onResetSelection}
                className="text-xs font-semibold text-forest hover:underline"
              >
                Back to My Division
              </button>
            )}
            {hrefForDivision && (
              <Link
                href="/divisions"
                className="text-xs font-semibold text-forest hover:underline"
              >
                Open Divisions &amp; Zones →
              </Link>
            )}
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#eef2ef]">
          {divisions.map((d) => {
            const isOwn =
              Boolean(myDivNorm) && d.division.trim().toLowerCase() === myDivNorm;
            const isSelected =
              Boolean(selNorm) && d.division.trim().toLowerCase() === selNorm;
            const content = (
              <div
                className={`p-4 space-y-1.5 ${
                  onSelectDivision || hrefForDivision ? "cursor-pointer" : ""
                } ${isSelected || (!selNorm && isOwn) ? "bg-mint-soft/60" : ""}`}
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

            if (hrefForDivision) {
              return (
                <Link
                  key={d.division}
                  href={hrefForDivision(d.division, isOwn)}
                  className="block"
                >
                  {content}
                </Link>
              );
            }
            return (
              <div
                key={d.division}
                onClick={() => onSelectDivision?.(d.division, isOwn)}
              >
                {content}
              </div>
            );
          })}
          {!divisions.length && (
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
              {divisions.map((d) => {
                const isOwn =
                  Boolean(myDivNorm) &&
                  d.division.trim().toLowerCase() === myDivNorm;
                const isSelected =
                  Boolean(selNorm) && d.division.trim().toLowerCase() === selNorm;
                const rowCls = `${
                  onSelectDivision || hrefForDivision ? "cursor-pointer" : ""
                } ${isSelected || (!selNorm && isOwn) ? "bg-mint-soft/60" : ""}`;
                return (
                  <tr
                    key={d.division}
                    onClick={() => {
                      if (onSelectDivision) {
                        onSelectDivision(d.division, isOwn);
                      } else if (hrefForDivision) {
                        router.push(hrefForDivision(d.division, isOwn));
                      }
                    }}
                    className={rowCls}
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
              {!divisions.length && (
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
  );
}
