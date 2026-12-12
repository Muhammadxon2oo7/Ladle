/** Trains in parallel and scores day by day. The backtest and the extra checks share this. */
import { fork } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { walkForward, type ModelSettings } from "../engine/forecast";
import { addTally, advise, emptyTally, replayDays, type Tally } from "../engine/policy";
import { quantile } from "../engine/stats";
import { LEVELS, type MealRow } from "../engine/types";
import { loadNantes } from "./nantes";

const REFIT_DAYS = 91;

export interface Setup {
  horizon: number;
  /** First day to forecast. */
  from: number;
  /** Forecasting stops after this day. */
  to?: number;
  /** Leave out to use every kitchen. */
  kitchens?: string[];
  model?: Partial<ModelSettings>;
}

/** The rows a setup works on, in the order its predictions come back in. */
export const rowsFor = (rows: MealRow[], { kitchens, to }: Setup) => {
  const wanted = kitchens && new Set(kitchens);
  return rows.filter((row) => (!wanted || wanted.has(row.kitchen)) && (to === undefined || row.day <= to));
};

/** One set of forecasts per setup, and within it one per trained level. */
export async function train(setups: Setup[]): Promise<Float64Array[][]> {
  const jobs = setups.flatMap((setup, s) => LEVELS.map((level, l) => ({ setup, level, s, l })));
  const results: Float64Array[][] = setups.map(() => []);
  let next = 0;
  // Each process takes one job after another, so the data is read once per process.
  const lane = () => new Promise<void>((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url), ["train"], { serialization: "advanced" });
    let job: (typeof jobs)[number] | undefined;
    const give = () => {
      job = jobs[next++];
      if (job) child.send({ setup: job.setup, level: job.level });
      else {
        child.disconnect();
        resolve();
      }
    };
    child.on("message", (message) => {
      results[job!.s][job!.l] = message as Float64Array;
      give();
    });
    child.once("error", reject);
    child.once("exit", (code) => code && reject(new Error(`Training stopped with code ${code}`)));
    give();
  });
  const lanes = Math.min(jobs.length, Math.max(1, availableParallelism() - 2));
  await Promise.all(Array.from({ length: lanes }, lane));
  return results;
}

/** Every normal day Ladle had enough history for, with what the planner did and what Ladle would have done. */
export function scoreDays(
  rows: MealRow[], predictions: Float64Array[], horizon: number, minKitchens: number, window?: number,
) {
  const records = replayDays(rows, predictions).filter((record) => record.kitchens >= minKitchens);
  return records.flatMap((record) => {
    const { follow, choice } = advise(records, record.day, horizon, window);
    if (record.disrupted || follow === "wait") return [];
    const ladle = follow === "ladle" ? record.choices[choice] : record.planner;
    return [{ day: record.day, kitchens: record.kitchens, follow, choice, planner: record.planner, ladle, choices: record.choices }];
  });
}

export type ScoredDay = ReturnType<typeof scoreDays>[number];

export const summarise = (days: ScoredDay[]) => ({
  days: days.length,
  kitchenDays: days.reduce((sum, d) => sum + d.kitchens, 0),
  followed: days.filter((d) => d.follow === "ladle").length,
  planner: days.reduce((sum, d) => addTally(sum, d.planner), emptyTally()),
  ladle: days.reduce((sum, d) => addTally(sum, d.ladle), emptyTally()),
});

/**
 * How far the result could move by luck: draws the same number of days again and again, in
 * runs of ten so that good and bad weeks stay together, and keeps the middle 95%.
 */
export function intervals(days: { planner: Tally; ladle: Tally }[], draws = 4000, run = 10) {
  let seed = 1;
  const next = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const keys = ["surplus", "missing"] as const;
  const changes = keys.map(() => new Float64Array(draws));
  for (let draw = 0; draw < draws; draw++) {
    const totals = keys.map(() => [0, 0]);
    for (let taken = 0; taken < days.length; taken += run) {
      const start = Math.floor(next() * (days.length - run + 1));
      for (let i = start; i < start + run; i++) {
        keys.forEach((key, k) => {
          totals[k][0] += days[i].planner[key];
          totals[k][1] += days[i].ladle[key];
        });
      }
    }
    totals.forEach(([planner, ladle], k) => (changes[k][draw] = ladle / planner - 1));
  }
  const [surplus, missing] = changes.map((values) => [quantile(values, 0.025), quantile(values, 0.975)]);
  return { surplus, missing };
}

if (process.send && process.argv[2] === "train") {
  const { cleaned, breaks } = loadNantes();
  process.on("message", ({ setup, level }: { setup: Setup; level: number }) => {
    const schedule = { from: setup.from, refitDays: REFIT_DAYS };
    process.send!(walkForward(rowsFor(cleaned.rows, setup), { horizon: setup.horizon, breaks }, schedule, level, undefined, setup.model));
  });
}
