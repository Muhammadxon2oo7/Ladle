"use client";

import { useState } from "react";
import { KitchenField, totals, type FieldKitchen, type Side } from "./kitchen-field";
import { RollingNumber } from "./rolling-number";
import { Segmented } from "./segmented";

interface Props {
  kitchens: FieldKitchen[];
  caption: string;
  labels?: Record<Side, string>;
  initial?: Side;
  arrive?: boolean;
}

/** A day of lunches, as ordered and as Ladle would have sent them. Used on the home page and in the plan. */
export function KitchensDemo({ kitchens, caption, labels, initial = "planner", arrive }: Props) {
  const [side, setSide] = useState<Side>(initial);
  const { surplus, missing } = totals(kitchens, side);
  const name = { planner: "As ordered", ladle: "With Ladle", ...labels };
  return (
    <figure>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <figcaption className="text-soft">{caption}</figcaption>
        <Segmented
          label="Whose numbers to show"
          options={[{ value: "planner", label: name.planner }, { value: "ladle", label: name.ladle }]}
          value={side}
          onChange={setSide}
        />
      </div>
      <div className="my-5 sm:my-6">
        <KitchenField kitchens={kitchens} side={side} arrive={arrive} />
      </div>
      <dl className="flex flex-wrap gap-x-14 gap-y-4" aria-live="polite">
        <Total
          label="meals left over"
          value={surplus}
          mark={<span className={`size-3 rounded-full transition-colors duration-500 ${side === "ladle" ? "bg-ladle" : "bg-planner"}`} />}
        />
        <Total label="meals short" value={missing} mark={<span className="size-3 rounded-full border-2 border-ink" />} />
      </dl>
    </figure>
  );
}

function Total({ label, value, mark }: { label: string; value: number; mark: React.ReactNode }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="mt-1 flex items-center gap-2 text-soft">
        <span aria-hidden="true" className="grid">{mark}</span>
        {label}
      </dt>
      <dd className="text-5xl font-semibold tracking-[-0.035em] sm:text-6xl"><RollingNumber value={value} /></dd>
    </div>
  );
}
