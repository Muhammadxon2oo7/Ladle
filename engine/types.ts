/** One kitchen on one day. Dates are whole days since 1970-01-01 (UTC). */
export interface MealRow {
  kitchen: string;
  day: number;
  /** Meals the planner ordered. */
  planned: number;
  /** Meals actually eaten; null when the day has not happened yet. */
  served: number | null;
  /** Known abnormal day (a strike notice, an event). Never used to learn normal behaviour. */
  disrupted?: boolean;
  /** A coming order far above the kitchen's normal size. It is kept exactly as ordered. */
  unusual?: boolean;
}

/** First day of a closure, and the first day after it. Known in advance. */
export interface Break {
  start: number;
  end: number;
}

export interface ForecastOptions {
  /** Days between making the plan and serving it. Nothing newer may be used. */
  horizon: number;
  breaks: Break[];
}

/**
 * The chances of having enough that a model is trained for. A plan at any level in
 * between is interpolated.
 */
export const LEVELS = [0.6, 0.75, 0.86, 0.95] as const;
