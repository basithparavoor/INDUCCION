const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getIstParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return {
    day: get("day"),
    month: get("month"),
    year: get("year"),
    weekday: get("weekday"),
    hour: get("hour"),
    minute: get("minute"),
    dayPeriod: get("dayPeriod").toUpperCase(),
  };
}

/**
 * Formats a date string (YYYY-MM-DD or ISO timestamp) or Date as "DD/MM/YYYY (Day)" or "DD/MM/YYYY".
 * Safely avoids timezone off-by-one shifts on YYYY-MM-DD strings.
 */
export function formatDateDmy(
  value: string | Date | null | undefined,
  includeDay = true
): string {
  if (!value) return "—";
  if (typeof value === "string") {
    const trimmed = value.trim();
    const ymd = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (ymd) {
      const y = Number(ymd[1]);
      const m = Number(ymd[2]);
      const d = Number(ymd[3]);
      if (y && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        const base = `${pad2(d)}/${pad2(m)}/${y}`;
        if (!includeDay) return base;
        const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
        const dayName = WEEKDAYS_SHORT[dt.getUTCDay()] || "";
        return dayName ? `${base} (${dayName})` : base;
      }
    }
  }

  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return typeof value === "string" ? value : "—";
  const p = getIstParts(d);
  const base = `${p.day}/${p.month}/${p.year}`;
  if (!includeDay) return base;
  return p.weekday ? `${base} (${p.weekday})` : base;
}

/**
 * Formats a 24h time string ("14:30:00" or "14:30") into 12-hour "02:30 PM" format.
 */
export function formatTime12h(timeStr: string | null | undefined): string {
  if (!timeStr) return "";
  const m = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return String(timeStr);
  const h24 = Number(m[1]);
  const min = Number(m[2]);
  if (Number.isNaN(h24) || Number.isNaN(min)) return String(timeStr);
  const period = h24 >= 12 && h24 < 24 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${pad2(h12)}:${pad2(min)} ${period}`;
}

export function formatTimeRange12h(
  start: string | null | undefined,
  end?: string | null | undefined
): string {
  const s = formatTime12h(start);
  const e = formatTime12h(end);
  if (s && e) return `${s} – ${e}`;
  return s || e || "—";
}

/**
 * Formats an ISO timestamp / Date in IST as "DD/MM/YYYY (Day), hh:mm AM/PM".
 */
export function formatIstDateTime12h(
  value: string | Date | null | undefined,
  includeDay = true
): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const p = getIstParts(d);
  const datePart = includeDay && p.weekday ? `${p.day}/${p.month}/${p.year} (${p.weekday})` : `${p.day}/${p.month}/${p.year}`;
  return `${datePart}, ${p.hour}:${p.minute} ${p.dayPeriod}`;
}

/**
 * Formats an ISO timestamp / Date's time in IST as "hh:mm AM/PM".
 */
export function formatIstTimeOnly12h(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const p = getIstParts(d);
  return `${p.hour}:${p.minute} ${p.dayPeriod}`;
}
