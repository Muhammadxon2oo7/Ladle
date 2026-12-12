"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { DownloadIcon, SearchIcon } from "@/components/icons";
import type { FieldKitchen } from "@/components/kitchen-field";
import { KitchensDemo } from "@/components/kitchens-demo";
import { RollingNumber } from "@/components/rolling-number";
import { Segmented } from "@/components/segmented";
import { TradeoffChart } from "@/components/tradeoff-chart";
import { parseCsv, toCsv } from "@/engine/csv";
import { formatDay, parseDay, toIso } from "@/engine/dates";
import { mealsAt } from "@/engine/forecast";
import { advise, CHOICES, costOf, MISSING_WEIGHT, replayDays, type Advice, type Tally } from "@/engine/policy";
import type { MealRow } from "@/engine/types";
import { count, number, percent } from "@/lib/format";
import type { Saved } from "./storage";
import type { PlanResult, PlanState } from "./use-plan";

interface Props {
  saved: Saved;
  state: PlanState;
  note: string | null;
  accept: string;
  onUpdate: (rows: MealRow[]) => void;
  onAddFile: (file: File | undefined) => void;
  onStartOver: () => void;
}

export function PlanView({ saved, state, note, accept, onUpdate, onAddFile, onStartOver }: Props) {
  const working = state.status === "working";
  const result = state.status === "ready" ? state.result : working ? state.previous : null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-5">
        <h1 className="heading text-[clamp(1.7rem,3.2vw,2.4rem)] [overflow-wrap:anywhere]">{saved.name}</h1>
        <div className="flex flex-wrap gap-2">
          <label className="pressable button button-quiet focus-within:outline-2 focus-within:outline-offset-3 focus-within:outline-ladle">
            Add newer days
            <input
              type="file"
              accept={accept}
              className="sr-only"
              onChange={(event) => {
                onAddFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
          <button type="button" className="pressable button text-soft hover:text-ink" onClick={onStartOver}>
            Remove data
          </button>
        </div>
      </div>

      {note ? <p role="status" className="appear mt-6 rounded-2xl bg-notice px-5 py-4">{note}</p> : null}
      {state.status === "error" ? (
        <p role="alert" className="appear mt-6 rounded-2xl bg-notice px-5 py-4">{state.message}</p>
      ) : null}
      {working ? <Progress done={state.done} /> : null}
      {result ? (
        <div inert={working} className={`transition-opacity duration-300 ${working ? "opacity-40" : "appear"}`}>
          <Result key={result.id} result={result} saved={saved} onUpdate={onUpdate} />
        </div>
      ) : null}
    </>
  );
}

const STEPS = 60;

/** Sixty circles, for the sixty days Ladle will check itself on. */
function Progress({ done }: { done: number }) {
  return (
    <div className="my-10 max-w-xl" role="progressbar" aria-label="Learning how your orders tend to miss" aria-valuenow={Math.round(done * 100)}>
      <p className="title">Learning how your orders tend to miss</p>
      <p className="mt-1.5 text-soft">Replaying your last six months, in this browser.</p>
      <div className="mt-7 grid grid-cols-15 gap-2 sm:grid-cols-20" aria-hidden="true">
        {Array.from({ length: STEPS }, (_, i) => {
          const full = done * STEPS > i;
          return (
            <span key={i} className="aspect-square rounded-full bg-sunken">
              <span className={`block size-full rounded-full bg-ladle transition-[scale,opacity] duration-500 ease-spring ${full ? "" : "scale-50 opacity-0"}`} />
            </span>
          );
        })}
      </div>
    </div>
  );
}

type Outcomes = Record<string, string>;
interface PlannedKitchen extends MealRow {
  /** Null when Ladle leaves this kitchen's order alone. */
  suggested: number | null;
}

function Result({ result, saved, onUpdate }: { result: PlanResult; saved: Saved; onUpdate: Props["onUpdate"] }) {
  const { rows, predictions, horizon, lastKnown } = result;
  const [chosenDay, setChosenDay] = useState<number | null>(null);
  const [chosenLevel, setChosenLevel] = useState<number | null>(null);
  const [override, setOverride] = useState<"ladle" | "planner" | null>(null);
  const [outcomes, setOutcomes] = useState<Outcomes>({});
  const [query, setQuery] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const records = useMemo(() => replayDays(rows, predictions), [rows, predictions]);
  const coming = useMemo(() => {
    const days = new Map<number, { day: number; disrupted: boolean; kitchens: { row: MealRow; index: number }[] }>();
    rows.forEach((row, index) => {
      if (row.day <= lastKnown) return;
      const entry = days.get(row.day) ?? { day: row.day, disrupted: false, kitchens: [] };
      entry.disrupted ||= row.disrupted ?? false;
      entry.kitchens.push({ row, index });
      days.set(row.day, entry);
    });
    // School 2 comes before School 10.
    const names = new Intl.Collator("en", { numeric: true });
    for (const { kitchens } of days.values()) kitchens.sort((a, b) => names.compare(a.row.kitchen, b.row.kitchen));
    return [...days.values()].sort((a, b) => a.day - b.day);
  }, [rows, lastKnown]);

  const current = coming.find(({ day }) => day === chosenDay) ?? coming[0];
  if (!current) {
    return (
      <p className="panel mt-8 p-7">
        Every day here already has an outcome. Choose <strong>Add newer days</strong> and open a file with the days
        to plan, leaving served empty.
      </p>
    );
  }

  const advice = advise(records, current.day, horizon);
  const choice = chosenLevel ?? advice.choice;
  const advised = current.disrupted || advice.oddCounts || advice.follow !== "ladle" ? "planner" : "ladle";
  const canUseLadle = advice.follow !== "wait";
  const follow = canUseLadle ? (override ?? advised) : "planner";
  const useLadle = follow === "ladle";

  const kitchens: PlannedKitchen[] = current.kitchens.map(({ row, index }) => ({
    ...row,
    suggested: row.unusual ? null : mealsAt(predictions, index, CHOICES[choice]),
  }));
  const sendTo = (kitchen: PlannedKitchen) => (useLadle ? (kitchen.suggested ?? kitchen.planned) : kitchen.planned);
  const planned = kitchens.reduce((sum, kitchen) => sum + kitchen.planned, 0);
  const cooked = kitchens.reduce((sum, kitchen) => sum + sendTo(kitchen), 0);
  const keyOf = (kitchen: MealRow) => `${kitchen.day}|${kitchen.kitchen}`;
  const textOf = (row: MealRow) => outcomes[keyOf(row)] ?? (row.served === null ? "" : String(row.served));
  const reported: FieldKitchen[] = kitchens.flatMap((kitchen) => {
    const served = readCount(textOf(kitchen));
    return served === null
      ? []
      : [{ name: kitchen.kitchen, planned: kitchen.planned, send: kitchen.suggested ?? kitchen.planned, served }];
  });
  const visible = kitchens.filter((row) => row.kitchen.toLowerCase().includes(query.trim().toLowerCase()));
  const entered = Object.values(outcomes).some((value) => readCount(value) !== null);
  const newsAge = current.day - lastKnown;

  const reveal = async () => {
    setProblem(null);
    try {
      const response = await fetch("/sample/outcome.csv");
      if (!response.ok) throw new Error();
      const next: Outcomes = { ...outcomes };
      for (const [date, kitchen, , meals] of parseCsv(await response.text()).slice(1)) {
        if (parseDay(date) === current.day) next[`${current.day}|${kitchen}`] = meals;
      }
      setOutcomes(next);
    } catch {
      setProblem("The real counts did not load. Check your connection and try again.");
    }
  };

  const learn = () => {
    onUpdate(saved.rows.map((row) => {
      const value = readCount(outcomes[keyOf(row)]);
      return value === null ? row : { ...row, served: value };
    }));
  };

  const download = () => {
    const lines: (string | number)[][] = [["date", "kitchen", "planned", "send"]];
    for (const kitchen of kitchens) lines.push([toIso(current.day), kitchen.kitchen, kitchen.planned, sendTo(kitchen)]);
    const url = URL.createObjectURL(new Blob([`﻿${toCsv(lines)}`], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `ladle-${toIso(current.day)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      <div className="-mx-5 -my-1 mt-7 overflow-x-auto scroll-smooth px-5 py-1 [scrollbar-width:none]">
        <Segmented
          label="Day to plan"
          options={coming.map(({ day }) => ({ value: String(day), label: formatDay(day, "short") }))}
          value={String(current.day)}
          onChange={(day) => {
            setChosenDay(Number(day));
            setChosenLevel(null);
            setOverride(null);
          }}
          scrolls
        />
      </div>

      <section className="panel mt-5 grid gap-x-16 gap-y-10 p-6 sm:p-10 lg:grid-cols-2">
        <div className="flex flex-col">
          <h2 className="text-soft">{formatDay(current.day)}</h2>
          <div aria-live="polite">
            <p className={`-ml-0.5 mt-1 font-semibold tracking-[-0.045em] ${cooked < 1e6 ? "text-7xl sm:text-8xl" : "text-5xl sm:text-7xl"}`}><RollingNumber value={cooked} /></p>
            <p className="title mt-2">meals to cook for {count(kitchens.length, "kitchen")}</p>
            <p className="mt-1 text-soft">{compare(planned, cooked)}</p>
          </div>
          <div className="mt-8 max-w-md">
            <AdviceText advice={advice} choice={choice} disrupted={current.disrupted} checkCounts={advice.oddCounts && !useLadle} />
            {canUseLadle && !current.disrupted && !advice.oddCounts && newsAge > horizon ? (
              <p className="small mt-3 text-soft">
                Your newest counts will be {newsAge} days old by then. That record was earned with counts{" "}
                {horizon === 1 ? "1 day" : `${horizon} days`} old, so expect a little less.
              </p>
            ) : null}
          </div>
          {canUseLadle ? (
            <div className="mt-auto pt-8">
              <Segmented
                label="Whose numbers to use"
                options={[{ value: "ladle", label: "Use Ladle" }, { value: "planner", label: "Keep my order" }]}
                value={follow}
                onChange={setOverride}
              />
            </div>
          ) : null}
        </div>
        {canUseLadle ? (
          <div>
            <h3 className="title mb-6">Your last {advice.planner.days} known days, at each setting</h3>
            <TradeoffChart
              planner={advice.planner}
              choices={advice.choices}
              choice={choice}
              plannerLabel="Your orders"
              ladleLabel="Ladle"
            />
            <Caution advice={advice} choice={choice} disabled={!useLadle} onChange={setChosenLevel} />
          </div>
        ) : null}
      </section>

      {2 * reported.length >= kitchens.length ? (
        <section className="appear px-1 py-14 sm:py-16">
          <h2 className="heading mb-8 text-[clamp(1.6rem,3vw,2.25rem)]">
            {number(reported.reduce((sum, kitchen) => sum + kitchen.served, 0))} meals were eaten.
          </h2>
          <KitchensDemo
            key={current.day}
            kitchens={reported}
            caption={`${count(reported.length, "kitchen")}, ${formatDay(current.day)}`}
            labels={{ planner: "Your order", ladle: "With Ladle" }}
          />
          {canUseLadle ? (
            <p className="mt-8 max-w-2xl text-soft">
              One day can go either way. Over the {advice.planner.days} known days before it, your orders left{" "}
              {perDay(advice.planner, "surplus")} meals over and {perDay(advice.planner, "missing")} short a day. At this
              setting Ladle would have left {perDay(advice.choices[choice], "surplus")} over and{" "}
              {perDay(advice.choices[choice], "missing")} short.
            </p>
          ) : null}
        </section>
      ) : saved.source === "sample" ? (
        <section className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 px-1 py-9">
          <p className="max-w-lg"><strong className="font-semibold">This day has already happened.</strong> <span className="text-soft">Settle on your order, then compare it with what children ate.</span></p>
          <button type="button" className="pressable button button-primary" onClick={reveal}>Reveal what was eaten</button>
        </section>
      ) : <div className="h-5" />}
      {problem ? <p role="alert" className="appear mb-5 rounded-2xl bg-notice px-5 py-4">{problem}</p> : null}

      <section className="panel p-5 sm:p-8">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="title mr-auto">Order by kitchen</h2>
          <span className="relative flex w-full items-center sm:w-56">
            <span className="pointer-events-none absolute left-4 text-soft"><SearchIcon /></span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find a kitchen"
              aria-label="Find a kitchen"
              className="min-h-11 w-full rounded-full bg-sunken pl-11 pr-4 placeholder:text-soft"
            />
          </span>
          {entered ? (
            <button type="button" className="appear pressable button button-quiet max-sm:flex-1 max-sm:px-2" onClick={learn}>Save and learn</button>
          ) : null}
          <button type="button" className="pressable button button-quiet max-sm:flex-1 max-sm:px-2" onClick={download}>
            <DownloadIcon />
            <span>Download<span className="max-sm:sr-only"> order</span></span>
          </button>
        </div>
        <div className="mt-6 max-h-[38rem] overflow-auto overscroll-contain">
          <table className="w-full text-right tabular-nums">
            <thead className="small sticky top-0 z-10 bg-card text-soft">
              <tr>
                <th scope="col" className="py-3 text-left font-medium">Kitchen</th>
                <th scope="col" className="px-1.5 font-medium max-[22rem]:hidden sm:px-3">Ordered</th>
                <th scope="col" className="px-1.5 font-medium sm:px-3">Send</th>
                <th scope="col" className="hidden px-3 font-medium sm:table-cell">Change</th>
                <th scope="col" className="pl-1.5 font-medium sm:pl-3">Eaten</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const text = textOf(row);
                return (
                  <tr key={row.kitchen} className="border-t border-line">
                    <th scope="row" className="py-2 pr-2 text-left font-normal leading-snug [overflow-wrap:anywhere]">
                      {row.kitchen}
                      {row.unusual || (useLadle && row.suggested === null) ? (
                        <span className="small block text-soft">
                          {row.unusual ? "Far above its usual order, kept as it is" : "Too little history, order kept"}
                        </span>
                      ) : null}
                    </th>
                    <td className="px-1.5 text-soft max-[22rem]:hidden sm:px-3">{number(row.planned)}</td>
                    <td className="px-1.5 font-semibold sm:px-3">{number(sendTo(row))}</td>
                    <td className="hidden px-3 text-soft sm:table-cell">{signed(sendTo(row) - row.planned)}</td>
                    <td className="py-1 pl-1.5 sm:pl-3">
                      <input
                        inputMode="numeric"
                        value={text}
                        onChange={(event) => setOutcomes({ ...outcomes, [keyOf(row)]: event.target.value })}
                        aria-label={`Meals eaten at ${row.kitchen}`}
                        aria-invalid={text !== "" && readCount(text) === null}
                        className="h-11 w-16 rounded-xl bg-sunken px-3 text-right transition-colors focus:bg-page aria-invalid:outline-2 aria-invalid:outline-planner sm:w-20"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visible.length === 0 ? <p className="py-10 text-center text-soft">No kitchen matches “{query}”.</p> : null}
        </div>
        <LeftOut result={result} />
      </section>
    </>
  );
}

/** How many meals to keep in hand, in eleven steps. The mark shows the step Ladle suggests. */
function Caution({ advice, choice, disabled, onChange }: {
  advice: Advice;
  choice: number;
  disabled: boolean;
  onChange: (choice: number | null) => void;
}) {
  const last = CHOICES.length - 1;
  const suggested = advice.follow === "ladle" ? advice.choice : null;
  return (
    <div className="mt-8">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <label htmlFor="caution" className="font-medium">How careful</label>
        {suggested !== null && choice === suggested ? <span className="small text-soft">Suggested</span> : null}
        {suggested !== null && choice !== suggested ? (
          <button type="button" className="pressable small button button-quiet min-h-9 px-4" onClick={() => onChange(null)} disabled={disabled}>
            Back to suggested
          </button>
        ) : null}
      </div>
      <div className="relative">
        {suggested !== null ? (
          <span
            aria-hidden="true"
            className="absolute top-0.5 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-ladle"
            style={{ left: `calc(0.875rem + (100% - 1.75rem) * ${suggested / last})` }}
          />
        ) : null}
        <input
          id="caution"
          type="range"
          min={0}
          max={last}
          value={choice}
          disabled={disabled}
          aria-valuetext={`${perDay(advice.choices[choice], "surplus")} meals left over and ${perDay(advice.choices[choice], "missing")} short a day`}
          onChange={(event) => onChange(Number(event.target.value))}
          className="slider block"
          style={{ "--fill": choice / last } as CSSProperties}
        />
      </div>
      <div className="small flex justify-between text-soft">
        <span>Less left over</span>
        <span>Fewer short</span>
      </div>
    </div>
  );
}

/** Says what the setting on screen would have done, not what the suggested one would. */
function AdviceText({ advice, choice, disrupted, checkCounts }: {
  advice: Advice;
  choice: number;
  disrupted: boolean;
  checkCounts: boolean;
}) {
  const { planner, choices, follow } = advice;
  if (disrupted) {
    return (
      <Message title="Use your own judgement.">
        This day is marked as disrupted. Ladle only knows normal days, so it keeps your order.
      </Message>
    );
  }
  if (follow === "wait") {
    return (
      <Message title="Keep your order for now.">
        Ladle has {count(planner.days, "day")} it can check itself against and needs 20. Add more past days and it will
        try again.
      </Message>
    );
  }
  if (checkCounts) {
    return (
      <Message title="Check your counts first.">
        In {percent(advice.shortShare, 0)} of your latest orders, more meals were eaten than ordered. The two columns
        may count different things, such as pupils in one and staff in the other. If both are right, choose Use Ladle
        and it will cook more.
      </Message>
    );
  }
  if (follow === "planner") {
    return (
      <Message title="Keep your order.">
        {choices.every((tally) => tally.missing > planner.missing)
          ? `Your orders ${planner.missing ? `were only ${number(planner.missing)} short` : "were never short"} in the last ${planner.days} known days. No setting could match that, so Ladle steps aside.`
          : `Over your last ${planner.days} known days your own numbers did better, so Ladle steps aside.`}
      </Message>
    );
  }
  const now = choices[choice];
  const fewer = 1 - now.surplus / planner.surplus;
  if (now.missing > planner.missing) {
    return (
      <Message title="Leaner than Ladle suggests.">
        On your last {planner.days} known days this would have left {percent(fewer, 0)} fewer meals over, but{" "}
        {number((now.missing - planner.missing) / planner.days)} more short a day than your orders.
      </Message>
    );
  }
  if (fewer > 0) {
    return (
      <Message title="Ladle has earned this one.">
        On your last {planner.days} known days it would have left {percent(fewer, 0)} fewer meals over, with no more
        short than your orders.
      </Message>
    );
  }
  const better = 1 - costOf(now) / costOf(planner);
  return (
    <Message title={choice > advice.choice ? "More careful than Ladle suggests." : "Your orders have been running short."}>
      On your last {planner.days} known days this would have cooked more and left{" "}
      {percent(1 - now.missing / planner.missing, 0)} fewer meals short.{" "}
      {better > 0 ? `Counting a short meal as ${MISSING_WEIGHT} leftover ones, that is ${percent(better, 0)} better.` : ""}
    </Message>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <p>
      <strong className="block font-semibold">{title}</strong>
      <span className="text-soft">{children}</span>
    </p>
  );
}

function LeftOut({ result }: { result: PlanResult }) {
  const blanks = result.rows.filter((row) => row.served === null && row.day <= result.lastKnown).length;
  const parts = [
    result.closed ? `${count(result.closed, "closed day")}` : "",
    result.duplicates ? `${count(result.duplicates, "duplicate")}` : "",
    result.typos ? `${count(result.typos, "likely typing error")}` : "",
    blanks ? `${count(blanks, "missing past count")}` : "",
  ].filter(Boolean);
  return parts.length ? <p className="small mt-5 text-soft">Left out of the calculation: {parts.join(", ")}.</p> : null;
}

const perDay = (tally: Tally, key: "surplus" | "missing") => number(tally[key] / tally.days);

function readCount(text: string | undefined): number | null {
  const value = text?.trim();
  return value && /^\d{1,6}$/.test(value) && Number(value) > 0 ? Number(value) : null;
}

function compare(planned: number, cooked: number): string {
  const difference = planned - cooked;
  if (difference === 0) return "The same total you ordered";
  return `${number(Math.abs(difference))} ${difference > 0 ? "fewer" : "more"} than the ${number(planned)} you ordered`;
}

const signed = (value: number) => (value === 0 ? "0" : value > 0 ? `+${number(value)}` : `−${number(-value)}`);
