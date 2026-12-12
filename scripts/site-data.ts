/** Shapes the backtest output into the small files the site ships. Run after backtest. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { toCsv } from "../engine/csv";
import { parseDay, toIso } from "../engine/dates";
import type { Tally } from "../engine/policy";
import { standardDeviation } from "../engine/stats";
import { inHeadline, loadNantes } from "./nantes";

interface Detail {
  horizon: number;
  days: { day: number; follow: string; planner: Tally; ladle: Tally }[];
  /** Kitchen, day, planned, served, sent by Ladle, and what would be enough at each trained level. */
  kitchens: [string, number, number, number, number, number[]][];
}
const { cleaned, names } = loadNantes();
const detail: Detail[] = JSON.parse(readFileSync("data/results/detail.json", "utf8"));
const backtest = JSON.parse(readFileSync("data/results/backtest.json", "utf8"));
mkdirSync("data/site", { recursive: true });
mkdirSync("public/sample", { recursive: true });
writeFileSync("data/site/evidence.json", JSON.stringify(backtest));

const cooking = detail.find((entry) => entry.horizon === 3)!;
// [day, planner left over, Ladle left over, planner missing, Ladle missing]
writeFileSync("data/site/replay.json", JSON.stringify(
  cooking.days.map((d) => [d.day, d.planner.surplus, d.ladle.surplus, d.planner.missing, d.ladle.missing]),
));

// The example is the most typical day: the one closest to the average on all four totals.
const candidates = cooking.days.filter((d) => inHeadline(d.day));
const measures = ([["planner", "surplus"], ["ladle", "surplus"], ["planner", "missing"], ["ladle", "missing"]] as const).map(([side, key]) => {
  const values = candidates.map((d) => d[side][key]);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const spread = standardDeviation(values);
  return (d: Detail["days"][number]) => ((d[side][key] - mean) / spread) ** 2;
});
const distance = (d: Detail["days"][number]) => measures.reduce((sum, measure) => sum + measure(d), 0);
const example = candidates.reduce((best, d) => (distance(d) < distance(best) ? d : best));
writeFileSync("data/site/example.json", JSON.stringify({
  day: example.day,
  list: cooking.kitchens.filter((k) => k[1] === example.day)
    .map(([name, , planned, served, send]) => ({ name: names.get(name)!, planned, served, send }))
    .sort((a, b) => a.name.localeCompare(b.name)),
}));

// One ordinary kitchen on that day, with the forty days Ladle knew about, to show how it decides.
const ONE = [...names].find(([, name]) => name === "Ampere")![0];
const its = cooking.kitchens.filter((k) => k[0] === ONE);
const that = its.find((k) => k[1] === example.day)!;
writeFileSync("data/site/one-kitchen.json", JSON.stringify({
  name: names.get(ONE), day: that[1], planned: that[2], served: that[3], send: that[4], enough: that[5],
  past: its.filter((k) => k[1] <= example.day - 3).slice(-40).map(([, day, planned, served]) => [day, planned, served]),
}));
console.log("example", toIso(example.day), example);

// Sample for the planner: two years of history up to a Friday, then a week to plan.
const from = parseDay("2013-01-07")!;
const today = parseDay("2015-01-30")!;
const rows = cleaned.rows.filter(({ day }) => day >= from && day <= today + 14)
  .map((row) => ({ ...row, kitchen: names.get(row.kitchen)! }))
  .sort((a, b) => a.kitchen.localeCompare(b.kitchen) || a.day - b.day);
const header = ["date", "kitchen", "planned", "served", "disrupted"];
writeFileSync("public/sample/nantes.csv", toCsv([header, ...rows.map((r) =>
  [toIso(r.day), r.kitchen, r.planned, r.day <= today ? r.served! : "", r.disrupted ? 1 : ""])]));
writeFileSync("public/sample/outcome.csv", toCsv([header.slice(0, 4), ...rows.filter((r) => r.day > today)
  .map((r) => [toIso(r.day), r.kitchen, r.planned, r.served!])]));
console.log("sample rows", rows.length);
