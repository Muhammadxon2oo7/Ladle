import type { Tally } from "@/engine/policy";
import { ChevronRight } from "./icons";
import { percent, yearLabel } from "@/lib/format";

export interface YearResult {
  year: number;
  days: number;
  planner: Tally;
  ladle: Tally;
  followed: number;
}

const PANELS = [
  { key: "surplus", title: "Left over", max: 0.15, ticks: [0, 0.05, 0.1, 0.15] },
  { key: "missing", title: "Short", max: 0.06, ticks: [0, 0.03, 0.06] },
] as const;

export function YearChart({ years }: { years: YearResult[] }) {
  return (
    <div className="panel p-5 sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="title">Every school year, as a share of meals eaten</h3>
        <div className="small flex gap-5 text-soft">
          <Key tone="bg-planner" label="Planner" />
          <Key tone="bg-ladle" label="With Ladle" />
        </div>
      </div>
      <div className="mt-6 grid grid-cols-[4rem_2fr_1fr] small gap-x-5 sm:grid-cols-[5rem_2fr_1fr] sm:gap-x-8" aria-hidden="true">
        <span />
        {PANELS.map((panel) => (
          <span key={panel.key} className="font-medium">
            {panel.title}
          </span>
        ))}
        {years.map(({ year, planner, ladle }) => (
          <div key={year} className="col-span-3 grid h-9 grid-cols-subgrid items-center">
            <span className="text-soft tabular-nums">{yearLabel(year)}</span>
            {PANELS.map(({ key, max, ticks }) => {
              const a = Math.min(1, planner[key] / planner.served / max) * 100;
              const b = Math.min(1, ladle[key] / ladle.served / max) * 100;
              return (
                <div key={key} className="relative h-full">
                  {ticks.map((tick) => (
                    <span key={tick} className="absolute inset-y-0 w-px bg-line" style={{ left: `${(tick / max) * 100}%` }} />
                  ))}
                  <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-soft/40" style={{ left: `${Math.min(a, b)}%`, width: `${Math.abs(a - b)}%` }} />
                  <span className="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-planner ring-2 ring-card" style={{ left: `${a}%` }} />
                  <span className="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-ladle ring-2 ring-card" style={{ left: `${b}%` }} />
                </div>
              );
            })}
          </div>
        ))}
        <span />
        {PANELS.map(({ key, max, ticks }) => (
          <div key={key} className="relative mt-1 tiny h-5 text-soft tabular-nums">
            {ticks.map((tick) => (
              <span key={tick} className={`absolute ${tick === max ? "-translate-x-full" : tick === 0 ? "" : "-translate-x-1/2"}`} style={{ left: `${(tick / max) * 100}%` }}>
                {percent(tick, 0)}
              </span>
            ))}
          </div>
        ))}
      </div>
      <details className="disclosure small mt-6">
        <summary className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-full pr-3 font-medium"><ChevronRight />Show the numbers</summary>
        <div className="overflow-x-auto">
          <table className="w-full min-w-xl text-right tabular-nums">
            <thead className="text-soft">
              <tr className="border-b border-line">
                <th scope="col" className="py-2 text-left font-medium">School year</th>
                <th scope="col" className="font-medium">Days</th>
                <th scope="col" className="font-medium">Ladle used</th>
                <th scope="col" className="font-medium">Left over, planner</th>
                <th scope="col" className="font-medium">Left over, Ladle</th>
                <th scope="col" className="font-medium">Short, planner</th>
                <th scope="col" className="font-medium">Short, Ladle</th>
              </tr>
            </thead>
            <tbody>
              {years.map(({ year, days, planner, ladle, followed }) => (
                <tr key={year} className="border-b border-line">
                  <th scope="row" className="py-2 text-left font-medium">{yearLabel(year)}</th>
                  <td>{days}</td>
                  <td>{followed}</td>
                  <td>{percent(planner.surplus / planner.served)}</td>
                  <td>{percent(ladle.surplus / ladle.served)}</td>
                  <td>{percent(planner.missing / planner.served, 2)}</td>
                  <td>{percent(ladle.missing / ladle.served, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function Key({ tone, label }: { tone: string; label: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className={`size-2.5 rounded-full ${tone}`} aria-hidden="true" />
      {label}
    </span>
  );
}
