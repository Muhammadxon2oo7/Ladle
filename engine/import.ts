import { parseCsv } from "./csv";
import { parseDay } from "./dates";
import type { MealRow } from "./types";

export const FIELDS = ["date", "kitchen", "planned", "served", "disrupted"] as const;
export type Field = (typeof FIELDS)[number];
export type Mapping = Partial<Record<Field, number>>;
export const REQUIRED: Field[] = ["date", "kitchen", "planned", "served"];

const ALIASES: Record<Field, RegExp> = {
  date: /^(date|day|jour|service.?date)$/i,
  kitchen: /^(kitchen|site|site_nom|school|canteen|location|restaurant|name)$/i,
  planned: /^(planned|plan|ordered|prepared|produced|cooked|forecast|prevision)$/i,
  served: /^(served|eaten|actual|attended|attendance|consumed|sold|reel)$/i,
  disrupted: /^(disrupted|strike|event|exception|closed)$/i,
};

export function guessMapping(header: string[]): Mapping {
  const mapping: Mapping = {};
  for (const field of FIELDS) {
    const index = header.findIndex((name) => ALIASES[field].test(name.trim()));
    if (index >= 0) mapping[field] = index;
  }
  return mapping;
}

export interface ImportResult {
  rows: MealRow[];
  /** 1-based line numbers that could not be read. */
  badLines: number[];
  /** True when dates like 03/04/2026 could be read either way; they were read as day/month. */
  unclearDates: boolean;
  /** How this file writes dates, or what an earlier file settled. Undefined when neither says. */
  monthFirst?: boolean;
}

/** Looks at the whole column: one date such as 12/25/2026 settles the order for all. */
function dateOrder(dates: string[]): "month-first" | "day-first" | "unclear" | "irrelevant" {
  let slashed = false;
  for (const date of dates) {
    const match = /^(\d{1,2})[./](\d{1,2})[./]\d{4}$/.exec(date.trim());
    if (!match) continue;
    slashed = true;
    if (Number(match[1]) > 12) return "day-first";
    if (Number(match[2]) > 12) return "month-first";
  }
  return slashed ? "unclear" : "irrelevant";
}

/** Reads 1200, 1 200, 1,200 and 1.200 as twelve hundred, and 12.5 or 12,5 as a rounded count. */
const count = (text: string) => {
  const value = text.trim().replace(/[\s'’]/g, "");
  const grouped = /^(\d{1,3}(?:([.,])\d{3})(?:\2\d{3})*)(?:(?!\2)[.,]\d+)?$/.exec(value);
  if (grouped) return Number(grouped[1].replace(/[.,]/g, ""));
  return /^\d+([.,]\d+)?$/.test(value) ? Math.round(Number(value.replace(",", "."))) : NaN;
};

/** `monthFirst` is what an earlier file settled. It decides only when this one cannot. */
export function readRows(table: string[][], mapping: Mapping, monthFirst?: boolean): ImportResult {
  const rows: MealRow[] = [];
  const badLines: number[] = [];
  const cell = (cells: string[], field: Field) =>
    mapping[field] === undefined ? "" : (cells[mapping[field]] ?? "").trim();
  const order = dateOrder(table.slice(1).map((cells) => cell(cells, "date")));
  const settled = order === "month-first" ? true : order === "day-first" ? false : monthFirst;
  table.slice(1).forEach((cells, i) => {
    const day = parseDay(cell(cells, "date"), settled ?? false);
    const kitchen = cell(cells, "kitchen");
    const planned = count(cell(cells, "planned"));
    const servedText = cell(cells, "served");
    const served = servedText === "" ? null : count(servedText);
    if (day === null || kitchen === "" || Number.isNaN(planned) || Number.isNaN(served)) {
      badLines.push(i + 2);
      return;
    }
    const disrupted = /^(1|true|yes|y|x)$/i.test(cell(cells, "disrupted"));
    rows.push({ kitchen, day, planned, served, disrupted });
  });
  return { rows, badLines, unclearDates: order === "unclear" && settled === undefined, monthFirst: settled };
}

/**
 * Adds newer rows to older ones. The same kitchen and day is replaced, never doubled, and a
 * count that was already recorded is never wiped by an empty cell.
 */
export function mergeRows(older: MealRow[], newer: MealRow[]): MealRow[] {
  const merged = new Map<string, MealRow>();
  for (const row of [...older, ...newer]) {
    const key = `${row.kitchen}\u0000${row.day}`;
    const before = merged.get(key);
    merged.set(key, row.served === null && before ? { ...row, served: before.served } : row);
  }
  return [...merged.values()];
}

export const readTable = (text: string) => parseCsv(text);

/**
 * Excel saves CSV files in several encodings, and reading the wrong one turns "École" into
 * nonsense. Returns null when the file is not text at all, such as an .xlsx workbook.
 */
export function decodeText(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
