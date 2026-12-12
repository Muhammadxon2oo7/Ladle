import { describe, expect, it } from "vitest";
import { cleanRows } from "../engine/clean";
import { parseCsv, toCsv } from "../engine/csv";
import { parseDay, schoolYear, toIso, weekday } from "../engine/dates";
import { buildFeatures } from "../engine/features";
import { mealsAt, walkForward } from "../engine/forecast";
import { binColumns, fitGbdt, predictGbdt } from "../engine/gbdt";
import { addTally, advise, CHOICES, emptyTally, lastReportedDay, replayDays, type DayRecord } from "../engine/policy";
import { LEVELS, type MealRow } from "../engine/types";

/** Small repeatable generator, so a failing test fails every time. */
function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const START = parseDay("2024-01-01")!;
const OPTIONS = { horizon: 14, breaks: [] };

/** Planners who always order `padding` times the typical attendance, on weekdays. */
function history(kitchens: number, days: number, padding: number | ((kitchen: number) => number)): MealRow[] {
  const paddingOf = typeof padding === "number" ? () => padding : padding;
  const next = random(7);
  const rows: MealRow[] = [];
  for (let k = 0; k < kitchens; k++) {
    for (let d = 0; d < days; d++) {
      if (weekday(START + d) > 4) continue;
      const expected = 100 + k * 10;
      const served = Math.round(expected * (0.95 + next() * 0.1));
      rows.push({ kitchen: `K${k}`, day: START + d, planned: Math.round(expected * paddingOf(k)), served });
    }
  }
  return cleanRows(rows).rows;
}

const forecastAll = (rows: MealRow[], from: number) =>
  LEVELS.map((level) => walkForward(rows, OPTIONS, { from, refitDays: 60 }, level));

describe("dates", () => {
  it("reads the common formats and rejects impossible days", () => {
    expect(toIso(parseDay("2015-02-03")!)).toBe("2015-02-03");
    expect(parseDay("03/02/2015")).toBe(parseDay("2015-02-03"));
    expect(parseDay("03.02.2015")).toBe(parseDay("2015-02-03"));
    expect(parseDay("02/03/2015", true)).toBe(parseDay("2015-02-03"));
    expect(parseDay("2015-02-30")).toBeNull();
    expect(parseDay("soon")).toBeNull();
  });
  it("knows Mondays and school years", () => {
    expect(weekday(parseDay("2026-12-14")!)).toBe(0);
    expect(schoolYear(parseDay("2015-01-30")!)).toBe(2014);
    expect(schoolYear(parseDay("2015-09-01")!)).toBe(2015);
  });
});

describe("csv", () => {
  it("handles quotes, semicolons, a byte order mark and Windows line ends", () => {
    expect(parseCsv('﻿a;b\r\n"x;1";"say ""hi"""\r\n')).toEqual([["a", "b"], ["x;1", 'say "hi"']]);
  });
  it("does not let a kitchen name run as a spreadsheet formula", () => {
    expect(toCsv([["=SUM(A1)", 5]])).toBe("'=SUM(A1),5");
  });
  it("round-trips", () => {
    const rows = [["a,b", "line\nbreak", 'q"']];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});

describe("cleaning", () => {
  it("drops closed days, duplicates and typing errors, and counts each", () => {
    const row = (day: number, planned: number, served: number): MealRow => ({ kitchen: "A", day, planned, served });
    const report = cleanRows([row(1, 100, 95), row(1, 100, 95), row(2, 0, 0), row(3, 100, 9500), row(4, 101, 97)]);
    expect(report).toMatchObject({ duplicates: 1, closed: 1, typos: 1 });
    expect(report.rows.map((r) => r.day)).toEqual([1, 4]);
  });
  it("keeps a huge coming order and marks it, because dropping it would leave a kitchen without food", () => {
    const { rows, typos } = cleanRows([
      { kitchen: "A", day: 1, planned: 120, served: 115 },
      { kitchen: "A", day: 2, planned: 600, served: null },
    ]);
    expect(typos).toBe(0);
    expect(rows[1]).toMatchObject({ planned: 600, unusual: true });
  });
});

describe("boosted trees", () => {
  const settings = { trees: 120, learningRate: 0.1, maxLeaves: 4, minLeaf: 10 };
  it("learns a step and a missing-value branch", () => {
    const x = Float64Array.from({ length: 600 }, (_, i) => (i % 3 === 0 ? NaN : i % 100));
    const y = x.map((v) => (Number.isNaN(v) || v < 50 ? 1 : 3));
    const model = fitGbdt(binColumns([x]), y, { ...settings, level: 0.5 });
    const at = (value: number) => predictGbdt(model, [Float64Array.of(value)], 0);
    expect(at(10)).toBeCloseTo(1, 1);
    expect(at(90)).toBeCloseTo(3, 1);
    expect(at(NaN)).toBeCloseTo(1, 1);
  });
  it("covers the share of cases it was asked to cover, even when noise differs by group", () => {
    const next = random(3);
    const x = Float64Array.from({ length: 4000 }, (_, i) => i % 2);
    const y = x.map((group) => next() * (group ? 10 : 1));
    for (const level of [0.6, 0.9]) {
      const model = fitGbdt(binColumns([x]), y, { ...settings, level });
      for (const group of [0, 1]) {
        const limit = predictGbdt(model, [Float64Array.of(group)], 0);
        const inGroup = y.filter((_, i) => x[i] === group);
        expect(inGroup.filter((v) => v <= limit).length / inGroup.length).toBeCloseTo(level, 1);
      }
    }
  });
});

describe("no peeking", () => {
  it("inputs for a day never change when later outcomes change", () => {
    const rows = history(3, 120, 1.1);
    const day = START + 100;
    const before = buildFeatures(rows, OPTIONS);
    const after = buildFeatures(rows.map((r) => (r.day > day - 14 ? { ...r, served: 1 } : r)), OPTIONS);
    rows.forEach((row, i) => {
      if (row.day > day) return;
      before.columns.forEach((column, f) => expect(after.columns[f][i]).toBe(column[i]));
    });
  });
  it("forecasts for a day never change when later outcomes change", () => {
    const rows = history(3, 200, 1.1);
    const from = START + 150;
    const run = (input: MealRow[]) => walkForward(input, OPTIONS, { from, refitDays: 30 }, 0.75);
    const before = run(rows);
    const after = run(rows.map((r) => (r.day > from - 14 ? { ...r, served: 1 } : r)));
    const first = rows.flatMap((row, i) => (row.day === from ? [i] : []));
    expect(first.length).toBeGreaterThan(0);
    for (const i of first) {
      expect(before[i]).not.toBeNaN();
      expect(after[i]).toBe(before[i]);
    }
  });
  it("advice for a day never changes when later outcomes change", () => {
    const rows = history(6, 300, 1.12);
    const predictions = forecastAll(rows, START + 120);
    const day = START + 250;
    const later = rows.map((r) => (r.day > day - 14 ? { ...r, served: 500 } : r));
    expect(advise(replayDays(later, predictions), day, 14)).toEqual(advise(replayDays(rows, predictions), day, 14));
  });
});

describe("planning", () => {
  const replay = (rows: MealRow[]) => {
    const records = replayDays(rows, forecastAll(rows, START + 120));
    const planner = emptyTally();
    const ladle = emptyTally();
    for (const record of records) {
      const { follow, choice } = advise(records, record.day, 14);
      if (follow === "wait") continue;
      addTally(planner, record.planner);
      addTally(ladle, follow === "ladle" ? record.choices[choice] : record.planner);
    }
    expect(planner.days).toBeGreaterThan(100);
    return { planner, ladle };
  };
  it("moves meals from kitchens that pad to kitchens that run out", () => {
    const { planner, ladle } = replay(history(12, 420, (k) => (k % 2 ? 1.12 : 0.99)));
    expect(ladle.surplus).toBeLessThan(planner.surplus * 0.8);
    expect(ladle.missing).toBeLessThanOrEqual(planner.missing);
  });
  it("changes nothing when every kitchen already orders as well as possible", () => {
    const { planner, ladle } = replay(history(12, 420, 1.03));
    expect(ladle).toEqual(planner);
  });
  it("never sends fewer meals when asked to be more careful", () => {
    const rows = history(4, 260, 1.1);
    const predictions = forecastAll(rows, START + 150);
    rows.forEach((_, i) => {
      const meals = CHOICES.map((choice) => mealsAt(predictions, i, choice));
      if (meals[0] === null) return;
      for (let c = 1; c < meals.length; c++) expect(meals[c]!).toBeGreaterThanOrEqual(meals[c - 1]!);
    });
  });
  it("offers nothing for a kitchen without history", () => {
    const { rows } = cleanRows([{ kitchen: "New", day: START, planned: 80, served: null }]);
    expect(mealsAt(forecastAll(rows, START), 0, 0.8)).toBeNull();
  });
});

describe("gaps in the records", () => {
  it("is not stopped by one blank cell, or by a kitchen that never reports", () => {
    const rows = history(6, 300, 1.12);
    const last = Math.max(...rows.map((r) => r.day));
    const gappy = rows.map((r) => (r.kitchen === "K0" || r.day === START + 200 && r.kitchen === "K1" ? { ...r, served: null } : r));
    expect(lastReportedDay(gappy)).toBe(last);
    const advice = advise(replayDays(gappy, forecastAll(gappy, START + 120)), last + 14, 14);
    expect(advice.planner.days).toBe(60);
  });
  it("treats a day with only a few early counts as still to come", () => {
    const day = (d: number, reported: number) =>
      Array.from({ length: 4 }, (_, k): MealRow => ({ kitchen: `K${k}`, day: d, planned: 100, served: k < reported ? 95 : null }));
    expect(lastReportedDay([...day(1, 4), ...day(2, 1)])).toBe(1);
    expect(lastReportedDay(day(1, 0))).toBeNull();
  });
});

describe("advice", () => {
  const record = (i: number, planner: [number, number], ladle: [number, number]): DayRecord => {
    const tally = ([surplus, missing]: [number, number]) => ({ days: 1, served: 100, surplus, missing, short: 0 });
    return { day: START + i, kitchens: 1, disrupted: false, known: true, planner: tally(planner),
      choices: CHOICES.map((_, c) => tally([ladle[0] + c, Math.max(0, ladle[1] - c)])) };
  };
  const run = (planner: [number, number], ladle: [number, number], days = 60) =>
    advise(Array.from({ length: days }, (_, i) => record(i, planner, ladle)), START + 100, 14);
  it("picks the least careful level that leaves no more meals missing than the planner", () => {
    expect(run([30, 2], [10, 5])).toMatchObject({ follow: "ladle", choice: 3 });
  });
  it("leaves a planner who is never short alone, however much food is left over", () => {
    expect(run([400, 0], [10, 20]).follow).toBe("planner");
  });
  it("steps aside when the planner has been doing better", () => {
    expect(run([5, 0], [10, 2]).follow).toBe("planner");
  });
  it("asks for the counts to be checked when most orders end short", () => {
    const days = (short: number) => Array.from({ length: 60 }, (_, i) => {
      const day = record(i, [30, 20], [10, 5]);
      return { ...day, kitchens: 10, planner: { ...day.planner, short } };
    });
    expect(advise(days(2), START + 100, 14).oddCounts).toBe(false);
    expect(advise(days(6), START + 100, 14)).toMatchObject({ oddCounts: true, shortShare: 0.6 });
  });
  it("waits until it has proof", () => {
    expect(run([30, 2], [10, 1], 10).follow).toBe("wait");
  });
});
