/**
 * Decides how cautious to be, and whether to speak at all.
 *
 * Every candidate is judged per kitchen, on days whose outcome was already known. A spare
 * lunch in one school does not feed a child in another, so kitchens never cancel out.
 */
import { mealsAt } from "./forecast";
import { upperBound } from "./stats";
import type { MealRow } from "./types";

/** Levels a plan may use. Below 0.7 too many kitchens would run short. */
export const CHOICES = [0.7, 0.725, 0.75, 0.775, 0.8, 0.825, 0.85, 0.875, 0.9, 0.925, 0.95];
/** One missing meal weighs as much as this many surplus ones when comparing overall. */
export const MISSING_WEIGHT = 5;
const WINDOW = 60;
const MIN_DAYS = 20;
/**
 * Planners add a few meals to be safe, so most orders end with some left over. When more than
 * half end short instead, the two columns probably count different things.
 */
const ODD_SHARE = 0.5;

export interface Tally {
  days: number;
  served: number;
  /** Meals cooked in a kitchen where nobody ate them. */
  surplus: number;
  /**
   * Meals eaten beyond what the kitchen was sent. The data cannot say whether anyone went
   * without, or whether the kitchen found more food.
   */
  missing: number;
  /** Kitchen-days that ran short. */
  short: number;
}

export const emptyTally = (): Tally => ({ days: 0, served: 0, surplus: 0, missing: 0, short: 0 });

export function addTally(target: Tally, source: Tally): Tally {
  target.days += source.days;
  target.served += source.served;
  target.surplus += source.surplus;
  target.missing += source.missing;
  target.short += source.short;
  return target;
}

export const costOf = (tally: Tally) => tally.surplus + MISSING_WEIGHT * tally.missing;

export interface DayRecord {
  day: number;
  kitchens: number;
  disrupted: boolean;
  /** True once at least half the kitchens have reported. */
  known: boolean;
  planner: Tally;
  /** One tally per entry of CHOICES. */
  choices: Tally[];
}

/** Scores the planner and every choice, per day. Rows Ladle cannot forecast are left out of both. */
export function replayDays(rows: MealRow[], predictions: Float64Array[]): DayRecord[] {
  const records = new Map<number, DayRecord>();
  const reported = new Map<number, number>();
  rows.forEach((row, i) => {
    if (mealsAt(predictions, i, CHOICES[0]) === null) return;
    let record = records.get(row.day);
    if (!record) {
      record = {
        day: row.day, kitchens: 0, disrupted: false, known: false,
        planner: { ...emptyTally(), days: 1 },
        choices: CHOICES.map(() => ({ ...emptyTally(), days: 1 })),
      };
      records.set(row.day, record);
    }
    record.kitchens++;
    record.disrupted ||= row.disrupted ?? false;
    if (row.served === null) return;
    reported.set(row.day, (reported.get(row.day) ?? 0) + 1);
    count(record.planner, row.planned, row.served);
    for (let c = 0; c < CHOICES.length; c++) {
      count(record.choices[c], mealsAt(predictions, i, CHOICES[c])!, row.served);
    }
  });
  for (const record of records.values()) record.known = 2 * (reported.get(record.day) ?? 0) >= record.kitchens;
  return [...records.values()].sort((a, b) => a.day - b.day);
}

/** The newest day that at least half the kitchens have reported. Later days can still be planned. */
export function lastReportedDay(rows: MealRow[]): number | null {
  const days = new Map<number, { all: number; reported: number }>();
  for (const { day, served } of rows) {
    const entry = days.get(day) ?? { all: 0, reported: 0 };
    entry.all++;
    if (served !== null) entry.reported++;
    days.set(day, entry);
  }
  let last: number | null = null;
  for (const [day, { all, reported }] of days) {
    if (reported > 0 && 2 * reported >= all && (last === null || day > last)) last = day;
  }
  return last;
}

function count(tally: Tally, cooked: number, served: number) {
  tally.served += served;
  if (cooked >= served) tally.surplus += cooked - served;
  else {
    tally.missing += served - cooked;
    tally.short++;
  }
}

export interface Advice {
  /** "wait": not enough known days yet. "planner": the planner has been doing better. */
  follow: "ladle" | "planner" | "wait";
  /** Index into CHOICES. */
  choice: number;
  /** How the recent known days would have gone. */
  planner: Tally;
  choices: Tally[];
  /** Share of those orders where more was eaten than ordered, and whether that is too many to believe. */
  shortShare: number;
  oddCounts: boolean;
}

/**
 * Picks the least cautious level that, over the last 60 known days, would have left no
 * more meals short than the planner did. When no level manages that, the planner keeps the
 * decision: less waste is never bought with missing lunches.
 */
export function advise(records: DayRecord[], day: number, horizon: number, window = WINDOW): Advice {
  const known = records.filter((record) => record.known && !record.disrupted);
  const end = upperBound(known.map((record) => record.day), day - horizon);
  const recent = known.slice(Math.max(0, end - window), end);
  const planner = recent.reduce((sum, record) => addTally(sum, record.planner), emptyTally());
  const choices = CHOICES.map((_, c) =>
    recent.reduce((sum, record) => addTally(sum, record.choices[c]), emptyTally()),
  );
  const safe = choices.findIndex((tally) => tally.missing <= planner.missing);
  const choice = safe < 0 ? CHOICES.length - 1 : safe;
  const follow =
    recent.length < MIN_DAYS ? "wait" : safe >= 0 && costOf(choices[safe]) < costOf(planner) ? "ladle" : "planner";
  const shortShare = planner.short / Math.max(1, recent.reduce((sum, record) => sum + record.kitchens, 0));
  return { follow, choice, planner, choices, shortShare, oddCounts: follow !== "wait" && shortShare > ODD_SHARE };
}
