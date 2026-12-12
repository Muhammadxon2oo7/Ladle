/**
 * Turns history into model inputs. The one rule that matters here: a row for day D may
 * only look at outcomes up to D - horizon, because that is all a planner would know.
 * Orders are placed in advance, so orders for D and earlier may be used.
 */
import { toDate, weekday } from "./dates";
import { median, quantile, standardDeviation, upperBound } from "./stats";
import type { Break, ForecastOptions, MealRow } from "./types";

export const FEATURES = [
  "usual miss, 30 services",
  "usual miss, 8 services",
  "usual miss on this weekday",
  "how steady the misses are",
  "recent miss across all kitchens",
  "order vs recent attendance",
  "order vs same weekday",
  "size of the order",
  "weekday",
  "day of the year",
  "days to the next break",
  "days since the last break",
  "how other kitchens ordered that day",
  "order vs how others ordered",
  "jump from this kitchen's usual order",
  "how often the same number is ordered",
  "high end of past misses",
  "low end of past misses",
  "usual miss when ordering this much",
  "usual miss this time last year",
] as const;

export interface FeatureTable {
  columns: Float64Array[];
  /** False when the kitchen has too little recent history to say anything. */
  usable: Uint8Array;
}

const MAX_AGE = 200;
const MIN_HISTORY = 5;
const FAR = 60;

const missOf = (row: MealRow) => Math.log(row.served! / row.planned);

/** `rows` must come from cleanRows: sorted by kitchen, then day. */
export function buildFeatures(rows: MealRow[], { horizon, breaks }: ForecastOptions): FeatureTable {
  const columns = FEATURES.map(() => new Float64Array(rows.length).fill(NaN));
  const usable = new Uint8Array(rows.length);
  const cityMiss = recentCityMiss(rows);
  const starts = breaks.map((b) => b.start).sort((a, b) => a - b);
  const ends = breaks.map((b) => b.end).sort((a, b) => a - b);
  const pressure = new Float64Array(rows.length).fill(NaN);

  for (let first = 0; first < rows.length; ) {
    let last = first;
    while (last < rows.length && rows[last].kitchen === rows[first].kitchen) last++;
    const known: MealRow[] = [];
    const knownDays: number[] = [];
    let next = first;
    for (let i = first; i < last; i++) {
      const { day, planned } = rows[i];
      while (next < last && rows[next].day <= day - horizon) {
        if (rows[next].served !== null && !rows[next].disrupted) {
          known.push(rows[next]);
          knownDays.push(rows[next].day);
        }
        next++;
      }
      const recent = known.slice(-30).filter((row) => day - row.day < MAX_AGE);
      if (recent.length < MIN_HISTORY) continue;
      usable[i] = 1;

      const misses = recent.map(missOf);
      const sameWeekday = recent.filter((row) => weekday(row.day) === weekday(day)).slice(-6);
      let weight = 0;
      let weighted = 0;
      for (const row of recent) {
        const w = 0.5 ** ((day - horizon - row.day) / 21);
        weight += w;
        weighted += w * row.served!;
      }
      pressure[i] = Math.log(planned / (weighted / weight));

      const orders = rows.slice(Math.max(first, i - 12), i).map((row) => row.planned);
      const longer = known.slice(-40);
      const alike = longer.filter((row) => Math.abs(Math.log(row.planned / planned)) < 0.03);
      const lastYear = known.slice(
        upperBound(knownDays, day - 364 - 11),
        upperBound(knownDays, day - 364 + 10),
      );
      const start = starts[upperBound(starts, day - 1)];
      const end = ends[upperBound(ends, day) - 1];
      const enough = longer.length >= 8;
      const values = [
        median(misses),
        median(misses.slice(-8)),
        sameWeekday.length ? median(sameWeekday.map(missOf)) : NaN,
        standardDeviation(misses),
        cityMiss(day - horizon),
        planned / (weighted / weight),
        sameWeekday.length ? planned / median(sameWeekday.map((row) => row.served!)) : NaN,
        Math.log(planned),
        weekday(day),
        dayOfYear(day),
        start === undefined ? FAR : Math.min(FAR, start - day),
        end === undefined ? FAR : Math.min(FAR, day - end),
        NaN, // filled below, once every kitchen's order is known
        NaN,
        orders.length >= 4 ? Math.log(planned / median(orders)) : NaN,
        orders.length >= 4 ? orders.filter((order) => order === planned).length / orders.length : NaN,
        enough ? quantile(longer.map(missOf), 0.85) : NaN,
        enough ? quantile(longer.map(missOf), 0.15) : NaN,
        enough && alike.length >= 3 ? median(alike.map(missOf)) : NaN,
        lastYear.length >= 2 ? median(lastYear.map(missOf)) : NaN,
      ];
      for (let f = 0; f < values.length; f++) columns[f][i] = values[f];
    }
    first = last;
  }
  compareWithOthers(rows, pressure, columns[12], columns[13]);
  return { columns, usable };
}

/** When most kitchens order less than usual, something city-wide is going on. */
function compareWithOthers(
  rows: MealRow[], pressure: Float64Array, others: Float64Array, relative: Float64Array,
) {
  const totals = new Map<number, { sum: number; count: number }>();
  rows.forEach((row, i) => {
    if (Number.isNaN(pressure[i])) return;
    const total = totals.get(row.day) ?? { sum: 0, count: 0 };
    total.sum += pressure[i];
    total.count++;
    totals.set(row.day, total);
  });
  rows.forEach((row, i) => {
    const total = totals.get(row.day);
    if (!total || total.count < 2 || Number.isNaN(pressure[i])) return;
    others[i] = (total.sum - pressure[i]) / (total.count - 1);
    relative[i] = pressure[i] - others[i];
  });
}

function dayOfYear(day: number): number {
  return day - Date.UTC(toDate(day).getUTCFullYear(), 0, 1) / 86_400_000;
}

/** Mean miss over the last ten normal service days across all kitchens. */
function recentCityMiss(rows: MealRow[]): (lastKnownDay: number) => number {
  const totals = new Map<number, { planned: number; served: number }>();
  for (const row of rows) {
    if (row.served === null || row.disrupted) continue;
    const total = totals.get(row.day) ?? { planned: 0, served: 0 };
    total.planned += row.planned;
    total.served += row.served;
    totals.set(row.day, total);
  }
  const days = [...totals.keys()].sort((a, b) => a - b);
  const misses = days.map((day) => Math.log(totals.get(day)!.served / totals.get(day)!.planned));
  return (lastKnownDay) => {
    const end = upperBound(days, lastKnownDay);
    const recent = misses.slice(Math.max(0, end - 10), end);
    return recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : NaN;
  };
}

/** A stretch of more than five days without any service is a holiday. */
export function inferBreaks(rows: MealRow[]): Break[] {
  const days = [...new Set(rows.map((row) => row.day))].sort((a, b) => a - b);
  return days.flatMap((day, i) =>
    i > 0 && day - days[i - 1] > 5 ? [{ start: days[i - 1] + 1, end: day }] : [],
  );
}
