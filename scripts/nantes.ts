/** Loads the open data of Nantes school canteens the way every script here needs it. */
import { readFileSync } from "node:fs";
import { cleanRows } from "../engine/clean";
import { parseCsv } from "../engine/csv";
import { parseDay, schoolYear, weekday } from "../engine/dates";
import type { Break, MealRow } from "../engine/types";

const read = (name: string): Record<string, string>[] => {
  const [header, ...rows] = parseCsv(readFileSync(`data/raw/${name}.csv`, "utf8"));
  return rows.map((row) => Object.fromEntries(header.map((key, i) => [key, row[i] ?? ""])));
};

/** The years whose counts look consistent with the city's own report. */
export const inHeadline = (day: number) => schoolYear(day) >= 2013 && schoolYear(day) <= 2015;

const RENUMBERED = parseDay("2016-09-01")!;
/** After the renumbering four schools carry another school's name. Their second name column is right. */
const MISNAMED: Record<string, string> = {
  "409 CONTRIE (M/E)": "FREDUREAU (M)",
  "507 FONTENY (M)": "JEAN ZAY M (M)",
  "509 JEAN ZAY E (E)": "LUCIE AUBRAC (M/E)",
  "510 LUCIE AUBRAC (M/E)": "LELOUP BOUHIER (M/E)",
};

export function loadNantes() {
  const strikes = new Set(read("strikes").map((row) => parseDay(row.date)));
  const breaks: Break[] = [];
  for (const row of read("holidays")) {
    // Dates are midnight in Paris written in UTC, so add three hours to land on the right day.
    const day = (text: string) => Math.floor((Date.parse(text) / 3_600_000 + 3) / 24);
    const item = { start: day(row.start_date), end: day(row.end_date) };
    if (item.end > item.start && !breaks.some((b) => b.start === item.start && b.end === item.end)) {
      breaks.push(item);
    }
  }
  interface Meal { day: number; label: string; id: string; planned: number; served: number }
  const meals = read("meals").flatMap((row): Meal[] => {
    const day = parseDay(row.date);
    // Wednesday is not a school day in most of these years; those rows are holiday centres.
    if (day === null || weekday(day) === 2 || row.prevision === "" || row.reel === "") return [];
    return [{
      day, id: row.site_id, label: `${row.site_nom} (${row.site_type})`,
      planned: Number(row.prevision), served: Number(row.reel),
    }];
  });

  // A kitchen has no lasting number in this data. Rows have none before 2013, and all numbers
  // were handed out again on 1 September 2016. So the first numbering is the identity, and
  // rows from before and after it are joined by name.
  const labels = new Map<string, Map<string, number>>();
  for (const { id, label, day } of meals) {
    if (id === "" || day >= RENUMBERED) continue;
    const uses = labels.get(id) ?? new Map<string, number>();
    labels.set(id, uses.set(label, (uses.get(label) ?? 0) + 1));
  }
  const numberOf = new Map<string, { id: string; uses: number }>();
  for (const [id, uses] of labels) {
    for (const [label, count] of uses) {
      if (count > (numberOf.get(label)?.uses ?? 0)) numberOf.set(label, { id, uses: count });
    }
  }
  const raw: MealRow[] = meals.map((row) => {
    const label = row.day >= RENUMBERED ? (MISNAMED[`${row.id} ${row.label}`] ?? row.label) : row.label;
    return {
      kitchen: row.id !== "" && row.day < RENUMBERED ? row.id : (numberOf.get(label)?.id ?? label), day: row.day,
      planned: row.planned, served: row.served, disrupted: strikes.has(row.day),
    };
  });
  const latest = new Map<string, { day: number; label: string }>();
  for (const { id, label, day } of meals) {
    if (id !== "" && day < RENUMBERED && day >= (latest.get(id)?.day ?? -Infinity)) latest.set(id, { day, label });
  }
  return { cleaned: cleanRows(raw), breaks, names: tidyNames(latest) };
}

/**
 * The city writes "BOCCAGE E (E)": M is a nursery, E a primary school, M/E both. The note is
 * kept only where two sites would otherwise share a name.
 */
const KINDS: Record<string, string> = { M: "nursery", E: "primary", "M/E": "nursery and primary" };

function tidyNames(labels: Map<string, { label: string }>): Map<string, string> {
  const tidy = (text: string) =>
    text.toLowerCase().replace(/(^|[\s/'-])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase());
  const parts = [...labels].map(([id, { label }]) => {
    const [, base, kind] = /^(.*?)(?: [EM]\.?)?(?: \(([^)]*)\))?$/.exec(label)!;
    return { id, base: tidy(base), kind: KINDS[kind] ?? kind };
  });
  const count = (items: string[]) => items.reduce((map, item) => map.set(item, (map.get(item) ?? 0) + 1), new Map<string, number>());
  const bases = count(parts.map((p) => p.base));
  const full = parts.map((p) => ({ id: p.id, name: bases.get(p.base)! > 1 ? `${p.base} (${p.kind})` : p.base }));
  const names = count(full.map((p) => p.name));
  return new Map(full.map(({ id, name }) => [id, names.get(name)! > 1 ? `${name}, site ${id}` : name]));
}
