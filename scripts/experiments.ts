/**
 * Two questions a sceptic should ask, answered on the same 340 days as the headline.
 * Run after the backtest, with: npm run experiments
 *
 * 1. Would something simpler do? Each simple rule gets its best setting with hindsight, which
 *    Ladle does not, and is compared at the same number of meals short.
 * 2. What about one shared reserve for the whole city? It looks far better on paper, until you
 *    count the kitchens that would need a delivery during lunch.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { weekday } from "../engine/dates";
import { walkForward } from "../engine/forecast";
import { median, quantile, upperBound } from "../engine/stats";
import { loadNantes } from "./nantes";

const { cleaned: { rows }, breaks } = loadNantes();
const detail = JSON.parse(readFileSync("data/results/detail.json", "utf8"));
const backtest = JSON.parse(readFileSync("data/results/backtest.json", "utf8"));
const WINDOW = 60;

interface Past {
  ratio: number[];
  served: number[];
  day: number[];
}

/** For every row, what that kitchen had reported `horizon` days earlier. */
function knownHistory(horizon: number): Past[] {
  const result: Past[] = [];
  for (let first = 0; first < rows.length; ) {
    let last = first;
    while (last < rows.length && rows[last].kitchen === rows[first].kitchen) last++;
    const known = rows.slice(first, last).filter((row) => !row.disrupted);
    const days = known.map((row) => row.day);
    for (let i = first; i < last; i++) {
      const end = upperBound(days, rows[i].day - horizon);
      const past = known.slice(Math.max(0, end - WINDOW), end).filter((row) => rows[i].day - row.day < 200);
      result.push({ ratio: past.map((r) => r.served! / r.planned), served: past.map((r) => r.served!), day: past.map((r) => r.day) });
    }
    first = last;
  }
  return result;
}

const steps = (from: number, to: number, count: number) => Array.from({ length: count }, (_, i) => from + ((to - from) * i) / (count - 1));

const horizons = [14, 3].map((horizon) => {
  const { headline } = backtest.horizons.find((h: { horizon: number }) => h.horizon === horizon);
  const inScope = new Set<number>();
  for (const { day } of detail.find((d: { horizon: number }) => d.horizon === horizon).days) {
    const date = new Date(day * 86_400_000);
    const year = date.getUTCMonth() >= 7 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
    if (year >= 2013 && year <= 2015) inScope.add(day);
  }
  const scope = rows.flatMap((row, i) => (inScope.has(row.day) && !row.disrupted ? [i] : []));
  const past = knownHistory(horizon);

  /** Surplus change at Ladle's number of meals short, read off the rule's whole range of settings. */
  const compare = (settings: number[], meals: (i: number, setting: number) => number) => {
    const order = scope.reduce((sum, i) => sum + Math.max(0, rows[i].planned - rows[i].served!), 0);
    const points = settings.map((setting) => {
      let surplus = 0;
      let missing = 0;
      for (const i of scope) {
        const gap = (past[i].ratio.length < 5 ? rows[i].planned : Math.round(meals(i, setting))) - rows[i].served!;
        if (gap >= 0) surplus += gap;
        else missing -= gap;
      }
      return { surplus, missing };
    });
    const target = headline.ladle.missing;
    for (let s = 1; s < points.length; s++) {
      const [a, b] = [points[s - 1], points[s]];
      if (a.missing < target || b.missing >= target) continue;
      const share = (a.missing - target) / (a.missing - b.missing);
      return (a.surplus + share * (b.surplus - a.surplus)) / order - 1;
    }
    throw new Error("The range of settings does not reach Ladle's number of meals short");
  };

  // Order and recent attendance, mixed; then a buffer from the kitchen's own recent misses.
  const blend = (weight: number) => {
    const base = rows.map((row, i) => {
      let total = 0;
      let sum = 0;
      past[i].served.slice(-30).forEach((served, j, recent) => {
        const day = past[i].day[past[i].day.length - recent.length + j];
        const w = 0.5 ** ((row.day - horizon - day) / 21) * (weekday(day) === weekday(row.day) ? 3 : 1);
        total += w;
        sum += w * Math.log(served);
      });
      return total ? Math.exp((1 - weight) * Math.log(row.planned) + (weight * sum) / total) : row.planned;
    });
    const misses = new Map<string, { day: number; miss: number }[]>();
    rows.forEach((row, i) => {
      if (row.disrupted) return;
      const list = misses.get(row.kitchen) ?? [];
      list.push({ day: row.day, miss: row.served! / base[i] });
      misses.set(row.kitchen, list);
    });
    const recent = new Map(scope.map((i) => {
      const list = misses.get(rows[i].kitchen)!;
      const end = upperBound(list.map((m) => m.day), rows[i].day - horizon);
      return [i, list.slice(Math.max(0, end - WINDOW), end).map((m) => m.miss)];
    }));
    return compare(steps(0.5, 0.97, 21), (i, level) => base[i] * quantile(recent.get(i)!, level));
  };

  const rules = [
    { name: "Cut every order by the same share", change: compare(steps(0.9, 1.1, 41), (i, factor) => rows[i].planned * factor) },
    { name: "Each kitchen’s own recent misses", change: compare(steps(0.5, 0.95, 21), (i, level) => rows[i].planned * quantile(past[i].ratio, level)) },
    { name: "Its usual miss, with one margin for all", change: compare(steps(0.9, 1.2, 41), (i, factor) => rows[i].planned * median(past[i].ratio.slice(-30)) * factor) },
    { name: "Orders mixed with recent attendance", change: Math.min(...[0.2, 0.3, 0.4, 0.5].map(blend)) },
  ];
  return { horizon, rules, ladle: headline.ladle.surplus / headline.planner.surplus - 1, scope };
});

// The discarded idea: send every kitchen its median, and hold one reserve for the whole city.
const HORIZON = 14;
const { scope } = horizons[0];
const middle = walkForward(rows, { horizon: HORIZON, breaks }, { from: Math.min(...scope.map((i) => rows[i].day)) - 220, refitDays: 91 }, 0.5);
const days = new Map<number, { send: number; served: number; planned: number; short: number; kitchens: number; disrupted: boolean }>();
rows.forEach((row, i) => {
  if (Number.isNaN(middle[i])) return;
  const day = days.get(row.day) ?? { send: 0, served: 0, planned: 0, short: 0, kitchens: 0, disrupted: row.disrupted ?? false };
  const send = Math.round(middle[i]);
  day.send += send;
  day.served += row.served!;
  day.planned += Math.max(0, row.planned - row.served!);
  day.kitchens++;
  if (row.served! > send) day.short++;
  days.set(row.day, day);
});
const usual = [...days].filter(([, d]) => !d.disrupted && d.kitchens >= 40).sort((a, b) => a[0] - b[0]);
const wanted = new Set(scope.map((i) => rows[i].day));
const totals = { days: 0, kitchens: 0, deliveries: 0, plannerSurplus: 0, surplus: 0 };
for (const [day, d] of usual) {
  if (!wanted.has(day)) continue;
  const end = upperBound(usual.map(([other]) => other), day - HORIZON);
  const misses = usual.slice(Math.max(0, end - WINDOW), end).map(([, past]) => past.served / past.send);
  const reserve = Math.max(0, Math.round(d.send * (quantile(misses, 0.95) - 1)));
  totals.days++;
  totals.kitchens += d.kitchens;
  totals.deliveries += d.short;
  totals.plannerSurplus += d.planned;
  // On paper, any spare lunch can feed any child.
  totals.surplus += Math.max(0, d.send + reserve - d.served);
}
const sharedReserve = {
  kitchens: Math.round(totals.kitchens / totals.days),
  deliveries: Math.round(totals.deliveries / totals.days),
  change: totals.surplus / totals.plannerSurplus - 1,
};

const result = { simpler: horizons.map(({ horizon, rules, ladle }) => ({ horizon, rules, ladle })), sharedReserve };
console.log(JSON.stringify(result, null, 1));
mkdirSync("data/site", { recursive: true });
writeFileSync("data/site/experiments.json", JSON.stringify(result));
