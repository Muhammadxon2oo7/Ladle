import { change } from "@/lib/format";

/** Bars from a shared zero line: left is less food left over, right is more. */
export function SimplerRules({ rules, ladle }: { rules: { name: string; change: number }[]; ladle: number }) {
  const all = [{ name: "Ladle", change: ladle }, ...[...rules].sort((a, b) => a.change - b.change)];
  const low = Math.min(...all.map((r) => r.change));
  const high = Math.max(0, ...all.map((r) => r.change));
  const share = (value: number) => ((value - low) / (high - low)) * 100;
  return (
    <ul className="grid gap-y-5">
      {all.map(({ name, change: value }, i) => (
        <li key={name} className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-2">
          <span className={i ? "text-soft" : "font-semibold"}>{name}</span>
          <span className="font-semibold tabular-nums">{change(value)}</span>
          <span className="relative col-span-2 h-2" aria-hidden="true">
            <span
              className={`absolute inset-y-0 ${value < 0 ? "rounded-l-full" : "rounded-r-full"} ${i ? "bg-soft/55" : "bg-ladle"}`}
              style={{ left: `${share(Math.min(0, value))}%`, width: `${Math.abs(share(value) - share(0))}%` }}
            />
            <span className="absolute -inset-y-1.5 w-px bg-soft/60" style={{ left: `${share(0)}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
