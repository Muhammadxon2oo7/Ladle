"use client";

import { useState, type CSSProperties } from "react";
import { LEVELS } from "@/engine/types";
import { number } from "@/lib/format";

export interface OneKitchen {
  name: string;
  date: string;
  planned: number;
  served: number;
  send: number;
  /** Meals that would be enough at each trained level. */
  enough: number[];
  /** [day, ordered, eaten] */
  past: number[][];
}

const STEPS = [
  { title: "It starts from the planner", text: "Planners know about trips and events. Ladle keeps their order and learns how it tends to miss, by kitchen, weekday and season." },
  { title: "It asks what is enough", text: "An average would leave half the kitchens short. Ladle estimates how many meals are enough on 60%, 75%, 86% or 95% of days like this one." },
  { title: "It protects lunch first", text: "It takes the leanest level that, over the last 60 known days, left no more meals short than the planner did. If no level can do that, the planner’s order stands." },
];

/** A phone has room for fewer past days beside the labels, so it shows only the latest. */
const ON_PHONE = 18;

/** The same method in three steps, shown on one real kitchen and one real day. */
export function HowItDecides({ kitchen }: { kitchen: OneKitchen }) {
  const [step, setStep] = useState(0);
  const { past, planned, served, send, enough } = kitchen;
  const values = [...past.flatMap(([, ordered, eaten]) => [ordered, eaten]), planned, served, ...enough];
  const low = Math.floor(Math.min(...values) / 10) * 10;
  const high = Math.ceil(Math.max(...values) / 10) * 10;
  /** Distance from the top of the plot, in percent. */
  const height = (meals: number) => ((high - meals) / (high - low)) * 100;
  const top = (meals: number) => `${height(meals)}%`;
  const final = apart([planned, send, served].map(height));
  const hidden = past.length - ON_PHONE;
  const middle = Math.round((low + high) / 20) * 10;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
      <ol className="-mx-5 grid content-center gap-1">
        {STEPS.map(({ title, text }, i) => (
          <li key={title}>
            <button
              type="button"
              aria-pressed={i === step}
              onClick={() => setStep(i)}
              className={`pressable w-full rounded-3xl px-5 py-4 text-left ${i === step ? "bg-card" : "hover:bg-card/60"}`}
            >
              <span className="title block">{title}</span>
              <span className="mt-1.5 block text-soft">{text}</span>
            </button>
          </li>
        ))}
      </ol>

      <figure className="panel p-5 sm:p-8">
        <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <span className="title">One kitchen: {kitchen.name}</span>
          <span className="small flex gap-5 text-soft">
            <span className="flex items-center gap-2"><span className="h-0.75 w-3.5 rounded-full bg-planner" aria-hidden="true" />Ordered</span>
            <span className="flex items-center gap-2"><span className="size-2 rounded-full bg-ink" aria-hidden="true" />Eaten</span>
          </span>
        </figcaption>
        <p className="sr-only">
          On {kitchen.date} the planner ordered {planned} meals. Ladle estimated that {enough.map((meals, i) => `${meals} would be enough on ${LEVELS[i] * 100}% of days`).join(", ")}. It
          sent {send}, and {served} were eaten.
        </p>
        <div aria-hidden="true" className="tiny mt-8 grid grid-cols-[1.5rem_1fr] gap-x-2 text-soft tabular-nums [--split:40%] sm:grid-cols-[2rem_1fr] sm:gap-x-3 sm:[--split:60%]">
          <div className="relative text-right">
            {[low, middle, high].map((tick) => (
              <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: top(tick) }}>{number(tick)}</span>
            ))}
          </div>
          <div className="relative h-72 sm:h-84">
            {[low, middle, high].map((tick) => (
              <span key={tick} className="absolute inset-x-0 h-px bg-line" style={{ top: top(tick) }} />
            ))}
            <div className={`absolute inset-0 transition-opacity duration-300 ${step === 0 ? "" : "opacity-30"}`}>
              {past.map(([day, ordered, eaten], i) => (
                <span
                  key={day}
                  className={`absolute inset-y-0 left-[calc(var(--split)*var(--phone))] w-0 sm:left-[calc(var(--split)*var(--wide))] ${i < hidden ? "max-sm:hidden" : ""}`}
                  style={{ "--wide": (i + 0.5) / past.length, "--phone": (i - hidden + 0.5) / ON_PHONE } as CSSProperties}
                >
                  <span className="absolute w-px -translate-x-1/2 bg-soft/35" style={{ top: top(Math.max(ordered, eaten)), bottom: `calc(100% - ${top(Math.min(ordered, eaten))})` }} />
                  <span className="absolute h-0.75 w-1.75 -translate-1/2 rounded-full bg-planner sm:w-2" style={{ top: top(ordered) }} />
                  <span className="absolute size-1.5 -translate-1/2 rounded-full bg-ink" style={{ top: top(eaten) }} />
                </span>
              ))}
            </div>
            <div className="absolute inset-y-0 left-[calc(var(--split)+4%)] right-0">
              {apart(enough.map(height)).map((label, i) => (
                <Mark key={LEVELS[i]} at={height(enough[i])} label={label} tone="bg-ladle" shown={step === 1} rest={step === 2 ? 0.18 : 0} delay={i * 45} text={`on ${LEVELS[i] * 100}% of days`} value={enough[i]} />
              ))}
              <Mark at={height(planned)} label={final[0]} tone="bg-planner" shown={step !== 1} rest={0.35} text="ordered" value={planned} />
              <Mark at={height(send)} label={final[1]} tone="bg-ladle" shown={step === 2} text="with Ladle" value={send} />
              <Mark at={height(served)} label={final[2]} tone="bg-ink" dot shown={step === 2} delay={90} text="eaten" value={served} />
            </div>
          </div>
          <span />
          <div className="relative mt-3 h-5">
            <span className="sm:hidden">{ON_PHONE} days before</span>
            <span className="max-sm:hidden">The last {past.length} days it could see</span>
            <span className="absolute left-[calc(var(--split)+4%)] top-0">{kitchen.date}</span>
          </div>
        </div>
      </figure>
    </div>
  );
}

/** Moves labels that would overlap just far enough apart, keeping their order and their centre. */
function apart(heights: number[], gap = 8): number[] {
  const order = heights.map((_, i) => i).sort((a, b) => heights[a] - heights[b]);
  const result = [...heights];
  for (let pass = 0; pass < 40; pass++) {
    for (let i = 1; i < order.length; i++) {
      const overlap = gap - (result[order[i]] - result[order[i - 1]]);
      if (overlap <= 0) continue;
      result[order[i - 1]] -= overlap / 2;
      result[order[i]] += overlap / 2;
    }
  }
  return result;
}

function Mark({ at, label, tone, shown, rest = 0, delay = 0, dot, text, value }: {
  /** Where the value sits, and where its label does, in percent from the top. */
  at: number;
  label: number;
  tone: string;
  shown: boolean;
  /** Opacity of the mark, without its label, when it is not the subject. */
  rest?: number;
  delay?: number;
  dot?: boolean;
  text: string;
  value: number;
}) {
  const wait = { transitionDelay: shown ? `${delay}ms` : "0ms" };
  return (
    <>
      <span
        className={`absolute -translate-y-1/2 rounded-full transition-[opacity,scale] duration-500 ease-spring ${dot ? "left-1.75 size-2.5" : "left-0 h-1 w-6"} ${tone}`}
        style={{ ...wait, top: `${at}%`, opacity: shown ? 1 : rest, scale: shown || rest ? "1" : "0.6" }}
      />
      <span className={`transition-opacity duration-300 ${shown ? "" : "opacity-0"}`} style={wait}>
        <svg viewBox="0 0 1 100" preserveAspectRatio="none" className="absolute inset-y-0 left-7 h-full w-2 overflow-visible sm:w-3.5">
          <path d={`M0 ${at}L1 ${label}`} stroke="var(--soft)" strokeOpacity="0.5" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="absolute left-10 -translate-y-1/2 sm:left-12 whitespace-nowrap" style={{ top: `${label}%` }}>
          <span className="small font-semibold text-ink">{number(value)}</span> {text.startsWith("on ") ? <><span className="max-sm:hidden">on </span>{text.slice(3)}</> : text}
        </span>
      </span>
    </>
  );
}
