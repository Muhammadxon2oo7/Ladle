import { inferBreaks } from "../../engine/features";
import { walkForward } from "../../engine/forecast";
import type { MealRow } from "../../engine/types";

/** Trains one level. The page starts one of these per level, so they run side by side. */
export interface PlanRequest {
  rows: MealRow[];
  horizon: number;
  level: number;
  lastKnown: number;
}

export type PlanResponse =
  | { type: "progress"; done: number }
  | { type: "done"; predictions: Float64Array };

/** Coarser than the published replay, so a plan takes seconds on an ordinary laptop. */
const REFIT_DAYS = 65;
/** About six months: enough past service days to compare with the planner. */
const REPLAY_BLOCKS = 3;

onmessage = ({ data }: MessageEvent<PlanRequest>) => {
  const { rows, horizon, level, lastKnown } = data;
  const predictions = walkForward(
    rows,
    { horizon, breaks: inferBreaks(rows) },
    // The last block starts on the first unknown day, so the plan comes from the freshest model.
    { from: lastKnown + 1 - REPLAY_BLOCKS * REFIT_DAYS, refitDays: REFIT_DAYS },
    level,
    (done) => postMessage({ type: "progress", done } satisfies PlanResponse),
  );
  postMessage({ type: "done", predictions } satisfies PlanResponse);
};
