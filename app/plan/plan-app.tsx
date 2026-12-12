"use client";

import { useEffect, useState } from "react";
import { decodeText, guessMapping, mergeRows, readRows, readTable, REQUIRED, type Field, type Mapping } from "@/engine/import";
import type { MealRow } from "@/engine/types";
import { lastReportedDay } from "@/engine/policy";
import { isZip, readXlsx } from "@/engine/xlsx";
import { Select } from "@/components/select";
import { SheetPreview } from "@/components/sheet-preview";
import { number } from "@/lib/format";
import { PlanView } from "./plan-view";
import { clear, load, save, type Saved } from "./storage";
import { usePlan } from "./use-plan";

const ACCEPT = ".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MAX_BYTES = 12_000_000;
const TEMPLATE =
  "date,kitchen,planned,served,disrupted\n2026-11-30,North School,180,168,\n2026-11-30,River School,95,97,\n2026-12-21,North School,180,,\n2026-12-21,River School,95,,\n";

interface Pending {
  name: string;
  table: string[][];
  mapping: Mapping;
}

export function PlanApp() {
  const { state, run, reset } = usePlan();
  const [saved, setSaved] = useState<Saved | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Saved | null>(null);
  // False until local storage has been read, so returning planners never see the start page flash by.
  const [checked, setChecked] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);

  const open = (next: Saved) => {
    setSaved(next);
    setPending(null);
    setProblem(null);
    setRemoved(null);
    if (!save(next)) setNote("This browser could not save your data, so it will be gone when you close the page.");
    run(next.rows);
  };

  useEffect(() => {
    const before = load();
    // Local storage only exists in the browser, so it can only be read after mounting.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChecked(true);
    if (!before) return;
    setSaved(before);
    run(before.rows);
  }, [run]);

  const importTable = ({ name, table, mapping }: Pending, source: Saved["source"]) => {
    const { rows: fresh, badLines, unclearDates, monthFirst } = readRows(table, mapping, saved?.monthFirst);
    const rows = saved ? mergeRows(saved.rows, fresh) : fresh;
    const known = rows.filter((row) => row.served !== null).length;
    if (known < 60) {
      setProblem(
        `Ladle found ${number(known)} past rows with meals served and needs at least 60 to learn from.`,
      );
      return;
    }
    const last = lastReportedDay(rows);
    if (last === null || !rows.some((row) => row.day > last)) {
      setProblem("There is nothing to plan yet. Add rows after your last reported day, with the served column left empty.");
      return;
    }
    const notes = [
      badLines.length
        ? `${number(badLines.length)} lines could not be read and were skipped, starting at line ${badLines[0]}.`
        : "",
      unclearDates ? "Dates such as 03/04/2026 were read as day, then month." : "",
    ].filter(Boolean);
    setNote(notes.length ? notes.join(" ") : null);
    open(saved ? { ...saved, rows, monthFirst } : { source, name, rows, monthFirst });
  };

  const openTable = (table: string[][], name: string, source: Saved["source"]) => {
    if (table.length < 2) {
      setProblem("That file has no rows. Check that it has a header line and at least one day.");
      return;
    }
    const next = { name, table, mapping: guessMapping(table[0]) };
    if (REQUIRED.every((field) => next.mapping[field] !== undefined)) importTable(next, source);
    else {
      setProblem(null);
      setPending(next);
    }
  };

  const openSample = async () => {
    setLoadingSample(true);
    try {
      const response = await fetch("/sample/nantes.csv");
      if (!response.ok) throw new Error();
      openTable(readTable(await response.text()), "Nantes school canteens, January 2015", "sample");
    } catch {
      setProblem("The sample did not load. Check your connection and try again.");
    } finally {
      setLoadingSample(false);
    }
  };

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setProblem("That file is larger than 12 MB. Export the last three years only and try again.");
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const workbook = isZip(bytes);
    const text = workbook ? null : decodeText(bytes);
    const table = workbook ? await readXlsx(bytes) : text === null ? null : readTable(text);
    if (table === null) {
      setProblem("Ladle could not read that file. Save it as an Excel workbook (.xlsx) or as CSV, then open it here.");
      return;
    }
    openTable(table, file.name.replace(/\.\w+$/, ""), "own");
  };

  const startOver = () => {
    clear();
    reset();
    setRemoved(saved);
    setSaved(null);
    setPending(null);
    setProblem(null);
    setNote(null);
  };

  const update = (rows: MealRow[]) => saved && open({ ...saved, rows });

  if (pending) {
    return (
      <MatchColumns
        pending={pending}
        problem={problem}
        onChange={(mapping) => setPending({ ...pending, mapping })}
        onDone={() => importTable(pending, "own")}
        onCancel={() => {
          setPending(null);
          setProblem(null);
        }}
      />
    );
  }

  if (!saved) {
    return (
      <div className={checked ? undefined : "invisible"}>
        <Start
          problem={problem}
          busy={loadingSample}
          onSample={openSample}
          onFile={openFile}
          onUndo={removed ? () => open(removed) : undefined}
        />
      </div>
    );
  }

  return (
    <PlanView
      saved={saved}
      state={state}
      note={problem ?? note}
      accept={ACCEPT}
      onUpdate={update}
      onAddFile={openFile}
      onStartOver={startOver}
    />
  );
}

function Start({ problem, busy, onSample, onFile, onUndo }: {
  problem: string | null;
  busy: boolean;
  onSample: () => void;
  onFile: (file: File | undefined) => void;
  onUndo?: () => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      className="grid items-center gap-x-16 gap-y-12 py-4 max-lg:grid-cols-[minmax(0,1fr)] lg:min-h-[32rem] lg:grid-cols-[1fr_1.1fr]"
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        onFile(event.dataTransfer.files[0]);
      }}
    >
      <div>
        <h1 className="heading">Make a plan</h1>
        <p className="mt-5 max-w-md text-xl leading-snug tracking-[-0.016em] text-soft">
          Start with real lunches from 88 Nantes schools: two years of history, and the week that came next. Plan it,
          then reveal what children ate.
        </p>
        <button type="button" className="pressable button button-primary mt-7" onClick={onSample} disabled={busy}>
          {busy ? "Opening…" : "Open the sample"}
        </button>
        {problem ? <Problem>{problem}</Problem> : null}
        {onUndo ? (
          <p role="status" className="appear mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-soft">
            Your data was removed from this browser.
            <button type="button" className="pressable button button-quiet" onClick={onUndo}>Undo</button>
          </p>
        ) : null}
      </div>
      <section
        className={`panel p-6 transition-[scale,background-color,box-shadow] duration-400 ease-spring sm:p-9 ${over ? "scale-[1.015] bg-ladle-wash ring-2 ring-ladle" : ""}`}
      >
        <h2 className="title">Or use your own kitchens</h2>
        <p className="mb-6 mt-2 text-soft">
          An Excel or CSV file with these four columns. Leave served empty for the days to plan. Two years of history
          works best, and the file stays in this browser.
        </p>
        <SheetPreview />
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <label className="pressable button button-quiet focus-within:outline-2 focus-within:outline-offset-3 focus-within:outline-ladle">
            Choose a file
            <input
              type="file"
              accept={ACCEPT}
              className="sr-only"
              onChange={(event) => {
                onFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
          <a className="pressable button text-soft hover:text-ink" download="ladle-template.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`}>
            Get a template
          </a>
        </div>
      </section>
    </div>
  );
}

const LABELS: Record<Field, string> = {
  date: "Date",
  kitchen: "Kitchen",
  planned: "Meals planned",
  served: "Meals served",
  disrupted: "Disrupted day (optional)",
};

function MatchColumns({ pending, problem, onChange, onDone, onCancel }: {
  pending: Pending;
  problem: string | null;
  onChange: (mapping: Mapping) => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { table, mapping } = pending;
  const ready = REQUIRED.every((field) => mapping[field] !== undefined);
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="heading">Which column is which?</h1>
      <p className="mt-3 text-soft">Some columns in {pending.name} have names Ladle does not know.</p>
      {problem ? <Problem>{problem}</Problem> : null}
      <div className="panel mt-8 divide-y divide-line px-6">
        {(Object.keys(LABELS) as Field[]).map((field) => (
          <label key={field} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <span className="font-medium">{LABELS[field]}</span>
            <Select
              value={mapping[field] ?? ""}
              onChange={(event) =>
                onChange({ ...mapping, [field]: event.target.value === "" ? undefined : Number(event.target.value) })
              }
              className="max-w-full sm:max-w-80"
            >
              <option value="">Not chosen</option>
              {table[0].map((name, i) => (
                <option key={i} value={i}>
                  {name || `Column ${i + 1}`} (e.g. {table[1][i] || "empty"})
                </option>
              ))}
            </Select>
          </label>
        ))}
      </div>
      <div className="mt-6 flex gap-3">
        <button type="button" className="pressable button button-primary" disabled={!ready} onClick={onDone}>
          Make the plan
        </button>
        <button type="button" className="pressable button button-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="appear mt-6 rounded-2xl bg-notice px-5 py-4">
      {children}
    </p>
  );
}
