/**
 * Replays ten years of Nantes school canteens, one block at a time, and writes every
 * number the site shows. Run with: npm run backtest
 */
import { fork } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { parseDay, schoolYear } from "../engine/dates";
import { mealsAt, walkForward } from "../engine/forecast";
import { addTally, advise, CHOICES, costOf, emptyTally, replayDays, type Tally } from "../engine/policy";
import { quantile } from "../engine/stats";
import { LEVELS } from "../engine/types";
import { inHeadline, loadNantes } from "./nantes";

/** Two weeks ahead is when orders are placed; three days ahead is when a central kitchen cooks. */
const HORIZONS = [14, 3];
const FROM = parseDay("2013-01-01")!;
const REFIT_DAYS = 91;
const MIN_KITCHENS = 40;

function trainInParallel(jobs: { horizon: number; level: number }[]): Promise<Float64Array[]> {
  const results: Float64Array[] = [];
  let next = 0;
  const lane = async (): Promise<void> => {
    const index = next++;
    if (index >= jobs.length) return;
    const job = jobs[index];
    results[index] = await new Promise((resolve, reject) => {
      const child = fork(fileURLToPath(import.meta.url), [String(job.horizon), String(job.level)], {
        serialization: "advanced",
      });
      child.once("message", (message) => resolve(message as Float64Array)).once("error", reject);
      child.once("exit", (code) => code && reject(new Error(`Training stopped with code ${code}`)));
    });
    return lane();
  };
  const lanes = Math.min(jobs.length, Math.max(1, availableParallelism() - 2));
  return Promise.all(Array.from({ length: lanes }, lane)).then(() => results);
}

/**
 * How far the result could move by luck: draws the same number of days again and again, in
 * runs of ten so that good and bad weeks stay together, and keeps the middle 95%.
 */
function intervals(days: { planner: Tally; ladle: Tally }[], draws = 4000, run = 10) {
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

async function main() {
  const started = Date.now();
  const { cleaned } = loadNantes();
  const { rows } = cleaned;
  const jobs = HORIZONS.flatMap((horizon) => LEVELS.map((level) => ({ horizon, level })));
  const trained = await trainInParallel(jobs);
  console.log(`${rows.length} kitchen-days, trained in ${((Date.now() - started) / 1000).toFixed(0)}s`);

  const horizons = HORIZONS.map((horizon, h) => {
    const predictions = trained.slice(h * LEVELS.length, (h + 1) * LEVELS.length);
    const records = replayDays(rows, predictions).filter((record) => record.kitchens >= MIN_KITCHENS);
    const days = records.flatMap((record) => {
      const { follow, choice } = advise(records, record.day, horizon);
      if (record.disrupted || follow === "wait") return [];
      const ladle = follow === "ladle" ? record.choices[choice] : record.planner;
      return [{ day: record.day, kitchens: record.kitchens, follow, choice, planner: record.planner, ladle, choices: record.choices }];
    });
    const summarise = (set: typeof days) => ({
      days: set.length,
      kitchenDays: set.reduce((sum, d) => sum + d.kitchens, 0),
      followed: set.filter((d) => d.follow === "ladle").length,
      planner: set.reduce((sum, d) => addTally(sum, d.planner), emptyTally()),
      ladle: set.reduce((sum, d) => addTally(sum, d.ladle), emptyTally()),
    });
    const years = [...new Set(days.map((d) => schoolYear(d.day)))].map((year) => ({
      year, ...summarise(days.filter((d) => schoolYear(d.day) === year)),
    }));
    const trusted = days.filter((d) => inHeadline(d.day));
    const headline = {
      ...summarise(trusted),
      interval: intervals(trusted),
      worseDays: trusted.filter((d) => d.ladle.missing > d.planner.missing).length,
      choices: CHOICES.map((_, c) => trusted.reduce((sum, d) => addTally(sum, d.choices[c]), emptyTally())),
    };
    const pct = (a: number, b: number) => `${((100 * a) / b).toFixed(2)}%`;
    console.log(`\n${horizon} days ahead`);
    console.table([...years, { year: "2013-16", ...headline }].map((y) => ({
      year: y.year, days: y.days, followed: y.followed,
      surplus: `${pct(y.planner.surplus, y.planner.served)} > ${pct(y.ladle.surplus, y.ladle.served)}`,
      missing: `${pct(y.planner.missing, y.planner.served)} > ${pct(y.ladle.missing, y.ladle.served)}`,
      shortKitchens: `${(y.planner.short / y.days).toFixed(1)} > ${(y.ladle.short / y.days).toFixed(1)}`,
      surplusChange: pct(y.ladle.surplus - y.planner.surplus, y.planner.surplus),
      cost: pct(costOf(y.ladle) - costOf(y.planner), costOf(y.planner)),
    })));
    const choiceByDay = new Map(days.map((d) => [d.day, d]));
    const kitchens = rows.flatMap((row, i) => {
      const day = choiceByDay.get(row.day);
      const send = day ? mealsAt(predictions, i, CHOICES[day.choice]) : null;
      if (send === null) return [];
      return [[row.kitchen, row.day, row.planned, row.served, send, LEVELS.map((level) => mealsAt(predictions, i, level))]];
    });
    return { horizon, years, headline, days, kitchens };
  });

  mkdirSync("data/results", { recursive: true });
  writeFileSync("data/results/backtest.json", JSON.stringify({
    cleaning: { rows: rows.length, kitchens: new Set(rows.map((row) => row.kitchen)).size, duplicates: cleaned.duplicates, closed: cleaned.closed, typos: cleaned.typos },
    horizons: horizons.map(({ horizon, years, headline }) => ({ horizon, years, headline })),
  }, null, 1));
  writeFileSync("data/results/detail.json", JSON.stringify(
    horizons.map(({ horizon, days, kitchens }) => ({
      horizon, kitchens, days: days.map(({ day, follow, planner, ladle }) => ({ day, follow, planner, ladle })),
    })),
  ));
}

const [horizon, level] = process.argv.slice(2).map(Number);
if (process.send && level) {
  const { cleaned, breaks } = loadNantes();
  const schedule = { from: FROM, refitDays: REFIT_DAYS };
  process.send(walkForward(cleaned.rows, { horizon, breaks }, schedule, level), () => process.exit(0));
} else {
  void main();
}
