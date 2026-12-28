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
