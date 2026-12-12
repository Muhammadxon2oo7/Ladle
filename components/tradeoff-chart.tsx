import type { Tally } from "@/engine/policy";
import { number } from "@/lib/format";

interface Props {
  planner: Tally;
  choices: Tally[];
  /** Index of the highlighted setting. */
  choice: number;
  plannerLabel: string;
  ladleLabel: string;
}

/**
 * Every plan is a trade between meals left over and meals short. The line shows what
 * Ladle could have offered; a planner's dot above it means both could have been lower.
 */
export function TradeoffChart({ planner, choices, choice, plannerLabel, ladleLabel }: Props) {
  const point = (tally: Tally) => ({ x: tally.surplus / tally.days, y: tally.missing / tally.days });
  const line = choices.map(point);
  const order = point(planner);
  const all = [...line, order];
  const xScale = niceScale(Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x)));
  const yScale = niceScale(0, Math.max(...all.map((p) => p.y)));
  const x = (value: number) => ((value - xScale.low) / (xScale.high - xScale.low)) * 100;
  const y = (value: number) => ((yScale.high - value) / (yScale.high - yScale.low)) * 100;
  const now = line[choice];
  const path = line.map((p, i) => `${i ? "L" : "M"}${x(p.x).toFixed(2)} ${y(p.y).toFixed(2)}`).join("");

  return (
    <figure>
      <figcaption className="sr-only">
        {plannerLabel}: {number(order.x)} meals left over and {number(order.y)} short a day. {ladleLabel}:{" "}
        {number(now.x)} left over and {number(now.y)} short a day.
      </figcaption>
      <div aria-hidden="true" className="tiny text-soft">
        <p className="mb-3">Meals short a day</p>
        <div className="grid grid-cols-[2rem_1fr] gap-x-2">
          <div className="relative text-right tabular-nums">
            {yScale.ticks.map((tick) => (
              <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(tick)}%` }}>
                {number(tick)}
              </span>
            ))}
          </div>
          <div className="relative h-60">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              {yScale.ticks.map((tick) => (
                <line key={tick} x1="0" x2="100" y1={y(tick)} y2={y(tick)} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
              ))}
              <path d={path} fill="none" stroke="var(--ladle)" strokeOpacity="0.45" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
            {line.map((p, i) => (
              <span
                key={i}
                className="absolute size-1.5 -translate-1/2 rounded-full bg-ladle/60"
                style={{ left: `${x(p.x)}%`, top: `${y(p.y)}%` }}
              />
            ))}
            <Dot x={x(order.x)} y={y(order.y)} tone="bg-planner" label={plannerLabel} centred={order.x > now.x && x(order.x) <= 88} />
            <Dot x={x(now.x)} y={y(now.y)} tone="bg-ladle" label={ladleLabel} below />
          </div>
          <span />
          <div className="relative mt-2 h-5 tabular-nums">
            {xScale.ticks.map((tick) => (
              <span key={tick} className="absolute -translate-x-1/2" style={{ left: `${x(tick)}%` }}>
                {number(tick)}
              </span>
            ))}
          </div>
        </div>
        <p className="mt-1 text-right">Meals left over a day</p>
      </div>
    </figure>
  );
}

interface DotProps {
  x: number;
  y: number;
  tone: string;
  label: string;
  below?: boolean;
  /** Where there is no room beside the dot, keep the label over it and clear of the other dot. */
  centred?: boolean;
}

function Dot({ x, y, tone, label, below, centred }: DotProps) {
  // Ladle's curve falls to the right, so its label goes to the empty side, below and left.
  const onRight = below ? x < 18 : x <= 60;
  return (
    <span
      className="absolute transition-[left,top] duration-500 ease-spring"
      style={{ left: `${x}%`, top: `${y}%` }}
    >
      <span className={`absolute size-3.5 -translate-1/2 rounded-full ring-2 ring-card ${tone}`} />
      <span
        className={`absolute z-10 whitespace-nowrap small font-medium text-ink ${below ? "top-2.5" : "bottom-2.5"} ${onRight ? "left-1.5" : centred ? "-translate-x-1/2" : "right-1.5"}`}
      >
        {label}
      </span>
    </span>
  );
}

function niceScale(min: number, max: number) {
  // Meals are whole, so a step below one would print the same label twice.
  const rough = Math.max((max - min) / 4, 1);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  const low = Math.floor(min / step) * step;
  const high = Math.ceil(max / step) * step || step;
  const ticks: number[] = [];
  for (let tick = low; tick <= high + step / 2; tick += step) ticks.push(tick);
  return { low, high, ticks };
}
