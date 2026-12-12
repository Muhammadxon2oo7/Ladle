"use client";

import { useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatDay, schoolYear } from "@/engine/dates";
import { Segmented } from "./segmented";
import { Select } from "./select";
import { number, yearLabel } from "@/lib/format";

/** [day, planner left over, Ladle left over, planner missing, Ladle missing] */
export type ReplayDay = [number, number, number, number, number];

const MEASURES = [
  { name: "Left over", planner: 1, ladle: 2 },
  { name: "Short", planner: 3, ladle: 4 },
] as const;
const HEIGHT = 300;
const WIDTH = 1000;

export function ReplayChart({ days }: { days: ReplayDay[] }) {
  const years = useMemo(() => [...new Set(days.map((day) => schoolYear(day[0])))], [days]);
  const [year, setYear] = useState(2014);
  const [measure, setMeasure] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  const chart = useMemo(() => {
    const set = days.filter((day) => schoolYear(day[0]) === year);
    const planner = set.map((day) => day[MEASURES[measure].planner]);
    const ladle = set.map((day) => day[MEASURES[measure].ladle]);
    const highest = Math.max(...planner, ...ladle);
    const spacing = [50, 100, 200, 500, 1000, 2000, 5000].find((step) => highest / step <= 5) ?? 10000;
    const top = Math.ceil(highest / spacing) * spacing;
    const x = (i: number) => (set.length > 1 ? (i / (set.length - 1)) * WIDTH : 0);
    const y = (value: number) => ((top - value) / top) * HEIGHT;
    const path = (values: number[]) =>
      values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(value).toFixed(1)}`).join("");
    const ticks: number[] = [];
    for (let t = 0; t <= top; t += spacing) ticks.push(t);
    return { set, planner, ladle, x, y, ticks, plannerPath: path(planner), ladlePath: path(ladle),
      bandPath: `${path(planner)}${ladle.map((value, i) => `L${x(i).toFixed(1)} ${y(value).toFixed(1)}`).reverse().join("")}Z` };
  }, [days, year, measure]);

  const { set, planner, ladle, x, y, ticks } = chart;
  const index = active === null ? null : Math.min(active, set.length - 1);
  const shown = index ?? set.length - 1;

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setActive(Math.round(ratio * (set.length - 1)));
  };
  const onKey = (event: KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10 }[event.key];
    if (!move) return;
    event.preventDefault();
    setActive(Math.min(set.length - 1, Math.max(0, shown + move)));
  };

  return (
    <div className="panel p-5 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 className="title">Day by day, planned three days ahead</h3>
          <div className="small mt-2 flex gap-5 text-soft">
            <Key tone="bg-planner" label="Planner" />
            <Key tone="bg-ladle" label="With Ladle" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="What to show"
            options={MEASURES.map(({ name }) => ({ value: name, label: name }))}
            value={MEASURES[measure].name}
            onChange={(name) => setMeasure(MEASURES.findIndex((option) => option.name === name))}
          />
          <Select
            aria-label="School year"
            value={year}
            onChange={(event) => {
              setYear(Number(event.target.value));
              setActive(null);
            }}
          >
            {years.map((option) => (
              <option key={option} value={option}>{yearLabel(option)}</option>
            ))}
          </Select>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-[3rem_1fr] gap-x-2">
        <div className="relative tiny text-right text-soft tabular-nums" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${(y(tick) / HEIGHT) * 100}%` }}>
              {number(tick)}
            </span>
          ))}
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Service day"
          aria-valuemin={1}
          aria-valuemax={set.length}
          aria-valuenow={shown + 1}
          aria-valuetext={`${formatDay(set[shown][0])}: ${MEASURES[measure].name.toLowerCase()}, planner ${number(planner[shown])}, with Ladle ${number(ladle[shown])} meals`}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          className="relative h-64 cursor-crosshair touch-pan-y rounded-lg sm:h-80"
        >
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
            {ticks.map((tick) => (
              <line key={tick} x1="0" x2={WIDTH} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? "var(--soft)" : "var(--line)"} vectorEffect="non-scaling-stroke" />
            ))}
            <path d={chart.bandPath} fill="var(--ladle-wash)" />
            <path d={chart.plannerPath} fill="none" stroke="var(--planner)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            <path d={chart.ladlePath} fill="none" stroke="var(--ladle)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {index === null ? null : (
            <>
              <span className="pointer-events-none absolute inset-y-0 w-px bg-soft" style={{ left: `${x(index) / 10}%` }} />
              {[planner, ladle].map((values, i) => (
                <span
                  key={i}
                  className={`pointer-events-none absolute size-2.5 -translate-1/2 rounded-full ring-2 ring-card ${i ? "bg-ladle" : "bg-planner"}`}
                  style={{ left: `${x(index) / 10}%`, top: `${(y(values[index]) / HEIGHT) * 100}%` }}
                />
              ))}
            </>
          )}
        </div>
      </div>

      <div className="mt-5 flex small flex-wrap items-center gap-x-6 gap-y-1 tabular-nums">
        <span className="font-medium">{formatDay(set[shown][0])}</span>
        <span className="text-soft">Planner {number(planner[shown])}</span>
        <span className="text-soft">With Ladle {number(ladle[shown])}</span>
      </div>
    </div>
  );
}

function Key({ tone, label }: { tone: string; label: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className={`h-0.5 w-5 rounded-full ${tone}`} aria-hidden="true" />
      {label}
    </span>
  );
}
