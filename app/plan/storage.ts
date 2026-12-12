import type { MealRow } from "@/engine/types";

export interface Saved {
  source: "sample" | "own";
  name: string;
  /** How this canteen writes dates, once a file has settled it. */
  monthFirst?: boolean;
  rows: MealRow[];
}

const KEY = "ladle:v2";
type Packed = [string, number, number, number | null, 0 | 1];

/** Returns false when the browser refuses (private mode, or the file is too big to keep). */
export function save({ rows, ...rest }: Saved): boolean {
  try {
    const packed: Packed[] = rows.map((r) => [r.kitchen, r.day, r.planned, r.served, r.disrupted ? 1 : 0]);
    localStorage.setItem(KEY, JSON.stringify({ ...rest, rows: packed }));
    return true;
  } catch {
    return false;
  }
}

export function load(): Saved | null {
  try {
    const text = localStorage.getItem(KEY);
    if (!text) return null;
    const { rows, ...rest } = JSON.parse(text) as Omit<Saved, "rows"> & { rows: Packed[] };
    return {
      ...rest,
      rows: rows.map(([kitchen, day, planned, served, disrupted]) => ({
        kitchen, day, planned, served, disrupted: disrupted === 1,
      })),
    };
  } catch {
    return null;
  }
}

export function clear() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored, so there is nothing to remove.
  }
}
