const DAY_MS = 86_400_000;

/**
 * Parses YYYY-MM-DD, DD/MM/YYYY and DD.MM.YYYY, or MM/DD/YYYY when asked. Excel stores a date as
 * days since 1900, so a number between 2000 and 2100 on that scale is read too. Null for anything else.
 */
export function parseDay(text: string, monthFirst = false): number | null {
  const value = text.trim();
  if (/^\d{5}(\.\d+)?$/.test(value)) {
    const serial = Math.floor(Number(value));
    return serial >= 36_526 && serial < 73_051 ? serial - 25_569 : null;
  }
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(value);
  let parts = match && [match[1], match[2], match[3]];
  if (!parts) {
    match = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(value);
    parts = match && (monthFirst ? [match[3], match[1], match[2]] : [match[3], match[2], match[1]]);
  }
  if (!parts) return null;
  const [year, month, date] = parts.map(Number);
  const time = Date.UTC(year, month - 1, date);
  const check = new Date(time);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== date) return null;
  return time / DAY_MS;
}

export const toDate = (day: number) => new Date(day * DAY_MS);
export const toIso = (day: number) => toDate(day).toISOString().slice(0, 10);

/** Monday is 0, Sunday is 6. */
export const weekday = (day: number) => (((day + 3) % 7) + 7) % 7;

/** School year starting in August: 2015 means 2015-16. */
export function schoolYear(day: number): number {
  const date = toDate(day);
  return date.getUTCMonth() >= 7 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
export function formatDay(day: number, style: "long" | "short" = "long"): string {
  let formatter = formatters.get(style);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC",
      day: "numeric",
      month: style === "long" ? "long" : "short",
      ...(style === "long" ? { weekday: "long", year: "numeric" } : { weekday: "short" }),
    });
    formatters.set(style, formatter);
  }
  return formatter.format(toDate(day));
}
