import { buildFeatures } from "./features";
import { binColumns, fitGbdt, predictGbdt } from "./gbdt";
import { LEVELS, type ForecastOptions, type MealRow } from "./types";

const MIN_TRAINING_ROWS = 60;

export interface ModelSettings {
  /** How far back a model learns from. */
  trainingDays: number;
  trees: number;
  learningRate: number;
  maxLeaves: number;
}

const MODEL: ModelSettings = { trainingDays: 3 * 365, trees: 150, learningRate: 0.08, maxLeaves: 15 };

export interface Schedule {
  /** First day to forecast. */
  from: number;
  /** Retrain this often, in days. */
  refitDays: number;
}

/**
 * Walk-forward forecast for one level: each block of `refitDays` is predicted by a model
 * that saw only outcomes known `horizon` days before the block began.
 *
 * The model learns served / planned and multiplies it back, so it corrects the planner's
 * number instead of ignoring it. Rows with nothing to learn from stay NaN.
 */
export function walkForward(
  rows: MealRow[],
  options: ForecastOptions,
  { from, refitDays }: Schedule,
  level: number,
  onProgress?: (done: number) => void,
  settings?: Partial<ModelSettings>,
): Float64Array {
  const { trainingDays, ...model } = { ...MODEL, ...settings };
  const { columns, usable } = buildFeatures(rows, options);
  const predictions = new Float64Array(rows.length).fill(NaN);
  let end = -Infinity;
  for (const row of rows) end = Math.max(end, row.day);

  for (let start = from; start <= end; start += refitDays) {
    const cutoff = start - options.horizon;
    const training: number[] = [];
    const block: number[] = [];
    rows.forEach((row, i) => {
      if (!usable[i]) return;
      if (row.day >= start && row.day < start + refitDays) block.push(i);
      else if (
        row.served !== null && !row.disrupted && row.day <= cutoff && row.day > cutoff - trainingDays
      ) training.push(i);
    });
    if (block.length > 0 && training.length >= MIN_TRAINING_ROWS) {
      const binned = binColumns(columns.map((column) => Float64Array.from(training, (i) => column[i])));
      const target = Float64Array.from(training, (i) => rows[i].served! / rows[i].planned);
      const fitted = fitGbdt(binned, target, {
        ...model,
        level,
        minLeaf: Math.min(100, Math.max(8, Math.round(training.length / 60))),
      });
      for (const i of block) {
        predictions[i] = Math.max(1, rows[i].planned * predictGbdt(fitted, columns, i));
      }
    }
    onProgress?.(Math.min(1, (start + refitDays - from) / (end - from + 1)));
  }
  return predictions;
}

/**
 * Meals to send for a chosen level, interpolated between the trained ones. Separate
 * quantile models can cross by a meal or two, so they are put in order first.
 * Returns null when there was nothing to learn from.
 */
export function mealsAt(predictions: Float64Array[], row: number, level: number): number | null {
  const values = predictions.map((column) => column[row]);
  if (values.some(Number.isNaN)) return null;
  values.sort((a, b) => a - b);
  const clamped = Math.min(LEVELS[LEVELS.length - 1], Math.max(LEVELS[0], level));
  let upper = 1;
  while (LEVELS[upper] < clamped) upper++;
  const share = (clamped - LEVELS[upper - 1]) / (LEVELS[upper] - LEVELS[upper - 1]);
  return Math.round(values[upper - 1] + (values[upper] - values[upper - 1]) * share);
}
