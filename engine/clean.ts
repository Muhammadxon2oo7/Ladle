import { median } from "./stats";
import type { MealRow } from "./types";

export interface CleanReport {
  rows: MealRow[];
  duplicates: number;
  closed: number;
  typos: number;
}

/** A count this many times the kitchen's normal size is a typing error (138 typed as 1380). */
const TYPO_FACTOR = 4;

/**
 * Sorts rows by kitchen then day and removes past rows that cannot be a real service. A
 * coming order is never removed, however odd: leaving it out would leave a kitchen without food.
 */
export function cleanRows(input: MealRow[]): CleanReport {
  const seen = new Set<string>();
  const byKitchen = new Map<string, MealRow[]>();
  let duplicates = 0;
  let closed = 0;
  for (const row of input) {
    if (!(row.planned > 0) || (row.served !== null && !(row.served > 0))) {
      closed++;
      continue;
    }
    const key = `${row.kitchen}\u0000${row.day}`;
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    const list = byKitchen.get(row.kitchen);
    if (list) list.push(row);
    else byKitchen.set(row.kitchen, [row]);
  }

  let typos = 0;
  const rows: MealRow[] = [];
  for (const kitchen of [...byKitchen.keys()].sort()) {
    const list = byKitchen.get(kitchen)!;
    const served = list.flatMap((row) => (row.served === null ? [] : [row.served]));
    const limit = served.length ? median(served) * TYPO_FACTOR : Infinity;
    for (const row of list.sort((a, b) => a.day - b.day)) {
      if (row.served === null) rows.push(row.planned > limit ? { ...row, unusual: true } : row);
      else if (row.planned > limit || row.served > limit) typos++;
      else rows.push(row);
    }
  }
  return { rows, duplicates, closed, typos };
}
