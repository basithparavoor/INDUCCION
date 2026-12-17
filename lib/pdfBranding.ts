export type CampBrandInfo = {
  name: string;
  code: string;
  institution: string;
  dateRange: string;
  fullDateRange: string;
  portalUrl: string;
  tagline: string;
  writtenTitle: string;
  vivaTitle: string;
};

const DEFAULT_CAMP_BRAND: CampBrandInfo = {
  name: "INDUCCION 5.0",
  code: "INDUCCION-2026",
  institution: "Thaiba Garden College of Integrated Studies",
  dateRange: "21–24 Dec 2026",
  fullDateRange: "21st – 24th December 2026",
  portalUrl: "induccion.clubad.space",
  tagline: "Residential Academic & Leadership Induction Camp",
  writtenTitle: "Final Written Examination",
  vivaTitle: "Final Viva Voce",
};

let cachedBrand: CampBrandInfo = { ...DEFAULT_CAMP_BRAND };
let cachedLogoUrl: string | null = null;
let logoPromise: Promise<string | null> | null = null;

function formatCampDatePair(
  startDate?: string | null,
  endDate?: string | null
): { short: string; full: string } | null {
  if (!startDate || !endDate) return null;
  const s = new Date(`${startDate}T00:00:00`);
  const e = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;

  const shortMon = new Intl.DateTimeFormat("en-IN", { month: "short" });
  const longMon = new Intl.DateTimeFormat("en-IN", { month: "long" });
  const sameMonth = s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear();

  if (sameMonth) {
    return {
      short: `${s.getDate()}–${e.getDate()} ${shortMon.format(e)} ${e.getFullYear()}`,
      full: `${s.getDate()} – ${e.getDate()} ${longMon.format(e)} ${e.getFullYear()}`,
    };
  }
  return {
    short: `${s.getDate()} ${shortMon.format(s)} – ${e.getDate()} ${shortMon.format(e)} ${e.getFullYear()}`,
    full: `${s.getDate()} ${longMon.format(s)} – ${e.getDate()} ${longMon.format(e)} ${e.getFullYear()}`,
  };
}

export function setCampBrandFromRow(camp: any) {
  if (!camp) return;
  const dates = formatCampDatePair(camp.start_date, camp.end_date);
  cachedBrand = {
    name: String(camp.name || DEFAULT_CAMP_BRAND.name).trim(),
    code: String(camp.code || DEFAULT_CAMP_BRAND.code).trim(),
    institution: String(camp.institution || DEFAULT_CAMP_BRAND.institution).trim(),
    dateRange: dates?.short || DEFAULT_CAMP_BRAND.dateRange,
    fullDateRange: dates?.full || DEFAULT_CAMP_BRAND.fullDateRange,
    portalUrl: DEFAULT_CAMP_BRAND.portalUrl,
    tagline: DEFAULT_CAMP_BRAND.tagline,
    writtenTitle: String(
      camp.written_exam_title || DEFAULT_CAMP_BRAND.writtenTitle
    ).trim(),
    vivaTitle: String(camp.viva_exam_title || DEFAULT_CAMP_BRAND.vivaTitle).trim(),
  };
}

export function getCampBrand(): CampBrandInfo {
  return cachedBrand;
}

export function getCachedLogoDataUrl(): string | null {
  return cachedLogoUrl;
}

export async function loadCampLogoDataUrl(): Promise<string | null> {
  if (cachedLogoUrl) return cachedLogoUrl;
  if (typeof window === "undefined") return null;
  if (!logoPromise) {
    logoPromise = (async () => {
      try {
        const res = await fetch("/logo.jpg");
        if (!res.ok) return null;
        const blob = await res.blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Logo load failed"));
          reader.readAsDataURL(blob);
        });
        cachedLogoUrl = dataUrl;
        return dataUrl;
      } catch {
        return null;
      }
    })();
  }
  return logoPromise;
}

export function warmCampPdfBranding(camp?: any) {
  if (camp) setCampBrandFromRow(camp);
  if (typeof window !== "undefined") {
    void loadCampLogoDataUrl();
  }
}

export function formatIstTimestamp(date: Date = new Date()): string {
  try {
    return `${date.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })} IST`;
  } catch {
    return date.toLocaleString();
  }
}
