/**
 * Replays ten years of Nantes school canteens, one block at a time, and writes every
 * number the site shows. Run with: npm run backtest
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { parseDay, schoolYear } from "../engine/dates";
import { mealsAt } from "../engine/forecast";
import { addTally, CHOICES, costOf, emptyTally } from "../engine/policy";
import { LEVELS } from "../engine/types";
import { inHeadline, loadNantes } from "./nantes";
import { intervals, scoreDays, summarise, train } from "./replay";

/** Two weeks ahead is when orders are placed; three days ahead is when a central kitchen cooks. */
const HORIZONS = [14, 3];
const FROM = parseDay("2013-01-01")!;
const MIN_KITCHENS = 40;

async function main() {
  const started = Date.now();
  const { cleaned } = loadNantes();
  const { rows } = cleaned;
  const trained = await train(HORIZONS.map((horizon) => ({ horizon, from: FROM })));
  console.log(`${rows.length} kitchen-days, trained in ${((Date.now() - started) / 1000).toFixed(0)}s`);

  const horizons = HORIZONS.map((horizon, h) => {
    const predictions = trained[h];
    const days = scoreDays(rows, predictions, horizon, MIN_KITCHENS);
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

void main();
