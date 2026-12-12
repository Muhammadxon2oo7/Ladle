"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cleanRows, type CleanReport } from "@/engine/clean";
import { lastReportedDay } from "@/engine/policy";
import { LEVELS, type MealRow } from "@/engine/types";
import type { PlanRequest, PlanResponse } from "./worker";

export interface PlanResult extends CleanReport {
  id: number;
  /** The newest day with counts, and how many days before the first day to plan that is. */
  lastKnown: number;
  horizon: number;
  predictions: Float64Array[];
}

export type PlanState =
  | { status: "idle" }
  | { status: "working"; done: number; previous: PlanResult | null }
  | { status: "ready"; result: PlanResult }
  | { status: "error"; message: string };

/** Owns the forecasting workers. A newer request always replaces one still running. */
export function usePlan() {
  const [state, setState] = useState<PlanState>({ status: "idle" });
  const workers = useRef<Worker[]>([]);
  const latest = useRef(0);

  const stop = useCallback(() => {
    for (const worker of workers.current) worker.terminate();
    workers.current = [];
    latest.current++;
  }, []);

  useEffect(() => stop, [stop]);

  const run = useCallback(
    (input: MealRow[]) => {
      stop();
      const id = latest.current;
      const cleaned = cleanRows(input);
      const lastKnown = lastReportedDay(cleaned.rows);
      if (lastKnown === null) {
        setState({ status: "error", message: "No past days with meals served were found in this file." });
        return;
      }
      let first = Infinity;
      for (const { day } of cleaned.rows) if (day > lastKnown) first = Math.min(first, day);
      // Ladle is checked on its past with news exactly as old as it is for the coming plan.
      const horizon = Number.isFinite(first) ? first - lastKnown : 1;
      setState((before) => ({
        status: "working", done: 0, previous: before.status === "ready" ? before.result : null,
      }));

      const progress = LEVELS.map(() => 0);
      const predictions: Float64Array[] = [];
      let finished = 0;
      workers.current = LEVELS.map((level, i) => {
        const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = ({ data }: MessageEvent<PlanResponse>) => {
          if (id !== latest.current) return;
          if (data.type === "progress") {
            progress[i] = data.done;
            const done = progress.reduce((a, b) => a + b, 0) / LEVELS.length;
            setState((before) => (before.status === "working" ? { ...before, done } : before));
            return;
          }
          predictions[i] = data.predictions;
          worker.terminate();
          if (++finished === LEVELS.length) {
            setState({ status: "ready", result: { ...cleaned, id, lastKnown, horizon, predictions } });
          }
        };
        worker.onerror = () => {
          if (id !== latest.current) return;
          stop();
          setState({ status: "error", message: "The forecast stopped unexpectedly. Reload the page to try again." });
        };
        worker.postMessage({ rows: cleaned.rows, horizon, level, lastKnown } satisfies PlanRequest);
        return worker;
      });
    },
    [stop],
  );

  const reset = useCallback(() => {
    stop();
    setState({ status: "idle" });
  }, [stop]);

  return { state, run, reset };
}
