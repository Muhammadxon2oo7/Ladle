/**
 * Three more questions a sceptic should ask. Run with: npm run checks (about five minutes)
 *
 * 1. Does it work on days nobody looked at? Every setting was chosen on days from 2013 on. The
 *    days before that were only ever used for learning, so they can serve as an exam.
 * 2. Does the result hang on the settings? Each one is moved, and the headline days replayed.
 * 3. Does it need a whole city? The headline days again, with each kitchen or small group alone.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { parseDay } from "../engine/dates";
import type { ModelSettings } from "../engine/forecast";
import { addTally, emptyTally } from "../engine/policy";
import { inHeadline, loadNantes } from "./nantes";
import { intervals, rowsFor, scoreDays, summarise, train, type ScoredDay, type Setup } from "./replay";

const HORIZONS = [14, 3];
const MIN_KITCHENS = 40;
const YEARS = { from: parseDay("2013-01-01")!, to: parseDay("2016-07-31")! };
/** The records begin in January 2011. This leaves a first stretch to learn from. */
const EXAM = { from: parseDay("2011-09-01")!, to: parseDay("2012-12-31")! };

const { rows } = loadNantes().cleaned;

const changes = ({ planner, ladle }: Pick<ReturnType<typeof summarise>, "planner" | "ladle">) => ({
  surplus: ladle.surplus / planner.surplus - 1,
  missing: ladle.missing / planner.missing - 1,
});

async function score(setups: (Setup & { window?: number })[], minKitchens: number, scope: (day: number) => boolean): Promise<ScoredDay[][]> {
  const trained = await train(setups);
  return setups.map((setup, i) =>
    scoreDays(rowsFor(rows, setup), trained[i], setup.horizon, minKitchens, setup.window).filter(({ day }) => scope(day)));
}

async function exam() {
  const scored = await score(HORIZONS.map((horizon) => ({ horizon, ...EXAM })), MIN_KITCHENS, () => true);
  return scored.map((days, i) => ({
    horizon: HORIZONS[i], ...summarise(days), interval: intervals(days),
    first: days[0].day, last: days[days.length - 1].day,
  }));
}

async function settings() {
  const variants: { name: string; window?: number; model?: Partial<ModelSettings> }[] = [
    { name: "As published" },
    { name: "Check itself on 40 days, not 60", window: 40 },
    { name: "Check itself on 90 days, not 60", window: 90 },
    { name: "Learn from 2 years, not 3", model: { trainingDays: 2 * 365 } },
    { name: "Half as many trees", model: { trees: 75 } },
    { name: "Twice as many trees", model: { trees: 300 } },
    { name: "Simpler trees", model: { maxLeaves: 7 } },
    { name: "More complex trees", model: { maxLeaves: 31 } },
    { name: "Learn half as fast", model: { learningRate: 0.04 } },
  ];
  const setups = variants.flatMap(({ window, model }) => HORIZONS.map((horizon) => ({ horizon, ...YEARS, window, model })));
  const scored = await score(setups, MIN_KITCHENS, inHeadline);
  return variants.map(({ name }, v) => ({
    name,
    results: HORIZONS.map((horizon, h) => ({ horizon, ...changes(summarise(scored[v * HORIZONS.length + h])) })),
  }));
}

/** Kitchens are dealt out in turn from the alphabetical list, and every kitchen is in exactly one group. */
async function groups() {
  const kitchens = [...new Set(rows.filter(({ day }) => inHeadline(day)).map(({ kitchen }) => kitchen))].sort();
  const results = [];
  for (const size of [1, 5, 20]) {
    const count = Math.round(kitchens.length / size);
    const members = Array.from({ length: count }, (_, g) => kitchens.filter((_, i) => i % count === g));
    const setups = HORIZONS.flatMap((horizon) => members.map((group) => ({ horizon, ...YEARS, kitchens: group })));
    const scored = await score(setups, 1, inHeadline);
    for (const [h, horizon] of HORIZONS.entries()) {
      const own = scored.slice(h * count, (h + 1) * count).filter((days) => days.length).map(summarise);
      const planner = own.reduce((sum, s) => addTally(sum, s.planner), emptyTally());
      const ladle = own.reduce((sum, s) => addTally(sum, s.ladle), emptyTally());
      results.push({
        size, horizon, groups: own.length, ...changes({ planner, ladle }),
        /** Groups that ended with fewer meals left over, and no more short. */
        less: own.filter((s) => s.ladle.surplus < s.planner.surplus).length,
        lessAndNoShorter: own.filter((s) => s.ladle.surplus < s.planner.surplus && s.ladle.missing <= s.planner.missing).length,
      });
    }
  }
  return results;
}

async function main() {
  const result = { exam: await exam(), settings: await settings(), groups: await groups() };
  console.log("Days nobody looked at");
  console.table(result.exam.map((e) => ({ horizon: e.horizon, days: e.days, ...changes(e), range: e.interval.surplus.map((x) => x.toFixed(3)).join(" to ") })));
  console.log("Settings moved");
  console.table(result.settings.flatMap(({ name, results }) => results.map((r) => ({ name, ...r }))));
  console.log("Fewer kitchens");
  console.table(result.groups);
  mkdirSync("data/site", { recursive: true });
  writeFileSync("data/site/checks.json", JSON.stringify(result, null, 1));
}

void main();
