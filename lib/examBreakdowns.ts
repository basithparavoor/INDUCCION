import { exportRowsToPdf, type ExportColumn } from "@/lib/export";

export const VIVA_SUBJECTS = [
  { key: "urdu", label: "Urdu", shortLabel: "Urdu", max: 10 },
  { key: "bangla", label: "Bangla", shortLabel: "Bangla", max: 10 },
  { key: "english", label: "English", shortLabel: "English", max: 10 },
  { key: "arabic", label: "Arabic", shortLabel: "Arabic", max: 10 },
  { key: "gk", label: "GK", shortLabel: "GK", max: 10 },
  { key: "iq", label: "IQ", shortLabel: "IQ", max: 10 },
] as const;

export type VivaSubjectKey = (typeof VIVA_SUBJECTS)[number]["key"];

export const WRITTEN_SECTIONS = [
  {
    key: "sec_a",
    code: "A",
    label: "Thareekh",
    shortLabel: "Sec A · Thareekh",
    max: 13,
  },
  {
    key: "sec_b",
    code: "B",
    label: "English",
    shortLabel: "Sec B · English",
    max: 21,
  },
  {
    key: "sec_c",
    code: "C",
    label: "Maths",
    shortLabel: "Sec C · Maths",
    max: 13,
  },
  {
    key: "sec_d",
    code: "D",
    label: "Logics & Mental",
    shortLabel: "Sec D · Logics",
    max: 5,
  },
  {
    key: "sec_e",
    code: "E",
    label: "Islamic Awareness",
    shortLabel: "Sec E · Islamic",
    max: 5,
  },
  {
    key: "sec_f",
    code: "F",
    label: "GK & Current Affairs",
    shortLabel: "Sec F · GK/CA",
    max: 5,
  },
  {
    key: "sec_g",
    code: "G",
    label: "Adabul Wudhoo",
    shortLabel: "Sec G · Wudhoo",
    max: 13,
  },
] as const;

export type WrittenSectionKey = (typeof WRITTEN_SECTIONS)[number]["key"];

export const WRITTEN_DEFAULT_MAX = 75;
export const VIVA_DEFAULT_MAX = 60;

export type BreakdownDef = {
  readonly key: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly max: number;
};

export type NumericBreakdown = Record<string, number | null>;
export type StringBreakdown = Record<string, string>;

export type StudentExamBreakdown = {
  written?: NumericBreakdown;
  viva?: NumericBreakdown;
  viva_j1?: NumericBreakdown;
  viva_j2?: NumericBreakdown;
  updated_at?: string;
};

export type ExamBreakdownsStore = {
  students: Record<string, StudentExamBreakdown>;
  updated_at: string;
};

export function createEmptyExamBreakdownsStore(): ExamBreakdownsStore {
  return {
    students: {},
    updated_at: new Date().toISOString(),
  };
}

export function sanitizeBreakdownMap(
  raw: any,
  defs: readonly BreakdownDef[]
): NumericBreakdown | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: NumericBreakdown = {};
  let hasValue = false;
  for (const def of defs) {
    const val = raw[def.key];
    if (val === null || val === undefined || String(val).trim() === "") {
      continue;
    }
    const num = Number(val);
    if (Number.isFinite(num)) {
      out[def.key] = Number(num.toFixed(2));
      hasValue = true;
    }
  }
  return hasValue ? out : undefined;
}

export function normalizeExamBreakdownsStore(raw: any): ExamBreakdownsStore {
  const studentsIn = raw?.students && typeof raw.students === "object" ? raw.students : {};
  const students: Record<string, StudentExamBreakdown> = {};

  for (const [sid, entry] of Object.entries(studentsIn)) {
    if (!sid || !entry || typeof entry !== "object") continue;
    const e = entry as any;
    const written = sanitizeBreakdownMap(e.written, WRITTEN_SECTIONS);
    const viva = sanitizeBreakdownMap(e.viva || e.viva_j1, VIVA_SUBJECTS);
    const viva_j1 = sanitizeBreakdownMap(e.viva_j1, VIVA_SUBJECTS);
    const viva_j2 = sanitizeBreakdownMap(e.viva_j2, VIVA_SUBJECTS);
    if (written || viva || viva_j1 || viva_j2) {
      students[sid] = {
        ...(written ? { written } : {}),
        ...(viva ? { viva } : {}),
        ...(viva_j1 ? { viva_j1 } : {}),
        ...(viva_j2 ? { viva_j2 } : {}),
        ...(typeof e.updated_at === "string" ? { updated_at: e.updated_at } : {}),
      };
    }
  }

  return {
    students,
    updated_at:
      typeof raw?.updated_at === "string" ? raw.updated_at : new Date().toISOString(),
  };
}

export function toStringBreakdown(
  saved: NumericBreakdown | undefined,
  defs: readonly BreakdownDef[]
): StringBreakdown {
  const out: StringBreakdown = {};
  for (const def of defs) {
    const v = saved?.[def.key];
    out[def.key] = v !== null && v !== undefined && Number.isFinite(Number(v)) ? String(v) : "";
  }
  return out;
}

export function sumStringBreakdown(
  draft: StringBreakdown | undefined,
  defs: readonly BreakdownDef[]
): { hasAny: boolean; total: number } {
  if (!draft) return { hasAny: false, total: 0 };
  let hasAny = false;
  let total = 0;
  for (const def of defs) {
    const raw = (draft[def.key] ?? "").trim();
    if (!raw) continue;
    const num = Number(raw);
    if (Number.isFinite(num)) {
      hasAny = true;
      total += num;
    }
  }
  return { hasAny, total: Number(total.toFixed(2)) };
}

export function validateStringBreakdown(
  draft: StringBreakdown | undefined,
  defs: readonly BreakdownDef[]
): string | null {
  if (!draft) return null;
  for (const def of defs) {
    const raw = (draft[def.key] ?? "").trim();
    if (!raw) continue;
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0 || num > def.max) {
      return `${def.shortLabel || def.label} must be between 0 and ${def.max}.`;
    }
  }
  return null;
}

export function parseBreakdownStrings(
  draft: StringBreakdown | undefined,
  defs: readonly BreakdownDef[]
): NumericBreakdown | undefined {
  if (!draft) return undefined;
  const out: NumericBreakdown = {};
  let hasAny = false;
  for (const def of defs) {
    const raw = (draft[def.key] ?? "").trim();
    if (!raw) continue;
    const num = Number(raw);
    if (Number.isFinite(num)) {
      out[def.key] = Number(num.toFixed(2));
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

export function formatBreakdownSummary(
  saved: NumericBreakdown | undefined,
  defs: readonly BreakdownDef[]
): string {
  if (!saved) return "";
  return defs
    .filter((d) => saved[d.key] !== null && saved[d.key] !== undefined)
    .map((d) => `${d.label}: ${saved[d.key]}/${d.max}`)
    .join(" · ");
}

export function calcPercentage(
  obtained: number | null | undefined,
  max: number | null | undefined
): number | null {
  if (
    obtained === null ||
    obtained === undefined ||
    !Number.isFinite(Number(obtained)) ||
    !max ||
    !Number.isFinite(Number(max)) ||
    Number(max) <= 0
  ) {
    return null;
  }
  return Number(((Number(obtained) / Number(max)) * 100).toFixed(2));
}

export function formatPercentageText(
  obtained: number | null | undefined,
  max: number | null | undefined
): string {
  const pct = calcPercentage(obtained, max);
  return pct !== null ? `${pct}%` : "—";
}

export function calcCombinedExamStats(
  writtenMarks: number | null | undefined,
  vivaMarks: number | null | undefined,
  writtenMax: number = WRITTEN_DEFAULT_MAX,
  vivaMax: number = VIVA_DEFAULT_MAX
) {
  const wVal =
    writtenMarks !== null &&
    writtenMarks !== undefined &&
    Number.isFinite(Number(writtenMarks))
      ? Number(writtenMarks)
      : null;
  const vVal =
    vivaMarks !== null && vivaMarks !== undefined && Number.isFinite(Number(vivaMarks))
      ? Number(vivaMarks)
      : null;
  const totalMax = Number(writtenMax || 0) + Number(vivaMax || 0);
  const totalObtained =
    wVal !== null || vVal !== null
      ? Number(((wVal || 0) + (vVal || 0)).toFixed(2))
      : null;
  const percentage = calcPercentage(totalObtained, totalMax);
  return {
    writtenVal: wVal,
    vivaVal: vVal,
    totalObtained,
    totalMax,
    percentage,
    percentageText: percentage !== null ? `${percentage}%` : "—",
  };
}

export type StudentExamSortField =
  | "rank"
  | "total"
  | "written"
  | "viva"
  | "class"
  | "name"
  | "reg";

export type SortDirection = "asc" | "desc";

export function computeStudentRanks(
  students: any[],
  writtenMax: number = WRITTEN_DEFAULT_MAX,
  vivaMax: number = VIVA_DEFAULT_MAX
): Map<string, number> {
  const scored = students
    .map((s) => {
      const stats = calcCombinedExamStats(
        s.written_exam_marks,
        s.viva_marks,
        writtenMax,
        vivaMax
      );
      return {
        id: String(s.id),
        total: stats.totalObtained,
        written: stats.writtenVal ?? -1,
        viva: stats.vivaVal ?? -1,
        name: String(s.full_name || ""),
      };
    })
    .filter((x) => x.total !== null) as {
    id: string;
    total: number;
    written: number;
    viva: number;
    name: string;
  }[];

  scored.sort(
    (a, b) =>
      b.total - a.total ||
      b.written - a.written ||
      b.viva - a.viva ||
      a.name.localeCompare(b.name)
  );

  const rankMap = new Map<string, number>();
  let currentRank = 0;
  let prevTotal: number | null = null;
  scored.forEach((item, idx) => {
    if (prevTotal === null || item.total !== prevTotal) {
      currentRank = idx + 1;
      prevTotal = item.total;
    }
    rankMap.set(item.id, currentRank);
  });

  return rankMap;
}

export const STANDARD_CLASS_GRADES = [
  "5TH",
  "6TH",
  "7TH",
  "8TH",
  "9TH",
  "OTHER CLASS",
] as const;

export function extractClassOptions(students: any[]): string[] {
  const extras = new Set<string>();
  const stdSet = new Set<string>(STANDARD_CLASS_GRADES);
  students.forEach((s) => {
    const val = String(s.class_grade || "").trim();
    if (val && !stdSet.has(val)) extras.add(val);
  });
  const sortedExtras = Array.from(extras).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
  );
  return [
    ...STANDARD_CLASS_GRADES.filter((g) => g !== "OTHER CLASS"),
    ...sortedExtras,
    "OTHER CLASS",
  ];
}

export function compareStudentsByExamSort(
  a: any,
  b: any,
  field: StudentExamSortField,
  dir: SortDirection,
  rankMap: Map<string, number>,
  writtenMax: number = WRITTEN_DEFAULT_MAX,
  vivaMax: number = VIVA_DEFAULT_MAX
): number {
  const factor = dir === "asc" ? 1 : -1;
  const sa = calcCombinedExamStats(
    a.written_exam_marks,
    a.viva_marks,
    writtenMax,
    vivaMax
  );
  const sb = calcCombinedExamStats(
    b.written_exam_marks,
    b.viva_marks,
    writtenMax,
    vivaMax
  );

  const cmpName = () =>
    String(a.full_name || "").localeCompare(String(b.full_name || ""), undefined, {
      sensitivity: "base",
    });

  if (field === "rank") {
    const ra = rankMap.get(String(a.id));
    const rb = rankMap.get(String(b.id));
    if (ra !== undefined && rb !== undefined) {
      if (ra !== rb) return (ra - rb) * factor;
      // Within ties, keep higher written/viva first
      const wDiff = (sb.writtenVal ?? -1) - (sa.writtenVal ?? -1);
      if (wDiff !== 0) return wDiff;
      return cmpName();
    }
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return cmpName();
  }

  if (field === "total" || field === "written" || field === "viva") {
    const va =
      field === "total"
        ? sa.totalObtained
        : field === "written"
        ? sa.writtenVal
        : sa.vivaVal;
    const vb =
      field === "total"
        ? sb.totalObtained
        : field === "written"
        ? sb.writtenVal
        : sb.vivaVal;
    if (va !== null && vb !== null) {
      if (va !== vb) return (va - vb) * factor;
      return cmpName();
    }
    if (va !== null) return -1;
    if (vb !== null) return 1;
    return cmpName();
  }

  if (field === "class") {
    const ca = String(a.class_grade || "").trim();
    const cb = String(b.class_grade || "").trim();
    if (ca && cb) {
      const c = ca.localeCompare(cb, undefined, { numeric: true, sensitivity: "base" });
      if (c !== 0) return c * factor;
      // Secondary sort inside same class by Rank if ranked, else Name
      const ra = rankMap.get(String(a.id));
      const rb = rankMap.get(String(b.id));
      if (ra !== undefined && rb !== undefined && ra !== rb) return ra - rb;
      if (ra !== undefined && rb === undefined) return -1;
      if (rb !== undefined && ra === undefined) return 1;
      return cmpName();
    }
    if (ca) return -1;
    if (cb) return 1;
    return cmpName();
  }

  if (field === "reg") {
    const ra = String(a.registration_no || "").trim();
    const rb = String(b.registration_no || "").trim();
    if (ra && rb) {
      const c = ra.localeCompare(rb, undefined, { numeric: true, sensitivity: "base" });
      if (c !== 0) return c * factor;
    }
    if (ra && !rb) return -1;
    if (!ra && rb) return 1;
    return cmpName();
  }

  return cmpName() * factor;
}

export function describeExamSort(field: StudentExamSortField, dir: SortDirection): string {
  const asc = dir === "asc";
  switch (field) {
    case "rank":
      return asc ? "Rank (1 -> Last)" : "Rank (Last -> 1)";
    case "total":
      return asc ? "Total Score (Low -> High)" : "Total Score (High -> Low)";
    case "written":
      return asc ? "Written Mark (Low -> High)" : "Written Mark (High -> Low)";
    case "viva":
      return asc ? "Viva Mark (Low -> High)" : "Viva Mark (High -> Low)";
    case "class":
      return asc ? "Class (Asc)" : "Class (Desc)";
    case "reg":
      return asc ? "Reg ID (Asc)" : "Reg ID (Desc)";
    case "name":
      return asc ? "Name (A -> Z)" : "Name (Z -> A)";
  }
}

export async function exportCallListPdf(
  students: any[],
  opts?: {
    writtenMax?: number;
    vivaMax?: number;
    subtitle?: string;
    filename?: string;
  }
): Promise<{ ok: true; count: number } | { ok: false; reason: string }> {
  const targets = students.filter(
    (s) => String(s.final_pass_status || "").toLowerCase() === "passed"
  );

  if (!targets.length) {
    return {
      ok: false,
      reason: "No Passed students found in the current list.",
    };
  }

  const cols: ExportColumn[] = [
    { key: "full_name", label: "Student Name" },
    { key: "mobiles", label: "Mobile Numbers" },
    { key: "status", label: "Status" },
  ];

  const rows = targets.map((s) => {
    const p1 = String(s.parent_phone || "").trim();
    const p2 = String(s.emergency_phone || "").trim();
    const mobiles = [p1, p2 && p2 !== p1 ? p2 : null]
      .filter(Boolean)
      .join(" / ");
    return {
      full_name: String(s.full_name || "—").toUpperCase(),
      mobiles: mobiles || "—",
      status: "PASSED",
    };
  });

  await exportRowsToPdf(rows, cols, {
    title: "Student Call List (Passed)",
    subtitle: opts?.subtitle || "Passed Students Only · Contact List",
    filename:
      opts?.filename ||
      `induccion-call-list-${new Date().toISOString().slice(0, 10)}.pdf`,
  });

  return { ok: true, count: rows.length };
}

export async function exportParentsResultListPdf(
  students: any[],
  opts?: {
    subtitle?: string;
    filename?: string;
  }
): Promise<{ ok: true; count: number } | { ok: false; reason: string }> {
  const directDecided = students.filter((s) => {
    const st = String(s.final_pass_status || "").toLowerCase();
    return st === "passed" || st === "failed";
  });
  const usingFallback = directDecided.length === 0;
  const targets = usingFallback
    ? students.filter((s) => {
        if (!s.result_published) return false;
        const el = String(s.eligibility_status || "").toLowerCase();
        return el === "eligible" || el === "not_eligible";
      })
    : directDecided;

  if (!targets.length) {
    return {
      ok: false,
      reason: "No Passed or Failed students found in the current list.",
    };
  }

  const cols: ExportColumn[] = [
    { key: "sl", label: "Sl." },
    { key: "registration_no", label: "Reg ID" },
    { key: "full_name", label: "Student Name" },
    { key: "class_grade", label: "Class" },
    { key: "result", label: "Result" },
  ];

  const resolveResult = (s: any): "PASSED" | "FAILED" => {
    const st = String(s.final_pass_status || "").toLowerCase();
    if (st === "passed") return "PASSED";
    if (st === "failed") return "FAILED";
    return String(s.eligibility_status || "").toLowerCase() === "eligible"
      ? "PASSED"
      : "FAILED";
  };

  const ordered = [...targets].sort((a, b) => {
    const ra = resolveResult(a) === "PASSED" ? 0 : 1;
    const rb = resolveResult(b) === "PASSED" ? 0 : 1;
    return ra - rb;
  });

  const rows = ordered.map((s, idx) => ({
    sl: String(idx + 1),
    registration_no: s.registration_no
      ? String(s.registration_no).toUpperCase()
      : "—",
    full_name: String(s.full_name || "—").toUpperCase(),
    class_grade: s.class_grade ? String(s.class_grade).toUpperCase() : "—",
    result: resolveResult(s),
  }));

  await exportRowsToPdf(rows, cols, {
    title: "Official Camp Result List",
    subtitle: opts?.subtitle || "Passed & Failed Results · Parents Group Share List",
    filename:
      opts?.filename ||
      `induccion-parents-result-list-${new Date().toISOString().slice(0, 10)}.pdf`,
  });

  return { ok: true, count: rows.length };
}
