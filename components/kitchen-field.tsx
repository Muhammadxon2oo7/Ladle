"use client";

import { useRef, useState, type PointerEvent } from "react";
import { number } from "@/lib/format";

export interface FieldKitchen {
  name: string;
  planned: number;
  served: number;
  send: number;
}
export type Side = "planner" | "ladle";

/** Ring thickness, as a share of the cell. */
const RING = 0.085;
const COLUMNS = 22;

interface Props {
  kitchens: FieldKitchen[];
  side: Side;
  /** Plays once, when the field is the first thing on a page. */
  arrive?: boolean;
}

/**
 * One circle per kitchen: filled means meals left over, a ring means the order was short. Area,
 * not width, is proportional to meals, and both sides share one scale.
 */
export function KitchenField({ kitchens, side, arrive = false }: Props) {
  const field = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<{ index: number; x: number; y: number; edge: number } | null>(null);
  const largest = Math.max(
    1,
    ...kitchens.flatMap((k) => [Math.abs(k.planned - k.served), Math.abs(k.send - k.served)]),
  );
  const gapOf = (kitchen: FieldKitchen) => (side === "ladle" ? kitchen.send : kitchen.planned) - kitchen.served;

  const point = (event: PointerEvent) => {
    const cell = (event.target as Element).closest<HTMLElement>("[data-kitchen]");
    if (!cell || !field.current) return;
    const index = Number(cell.dataset.kitchen);
    if (index === active?.index) return;
    const x = cell.offsetLeft + cell.offsetWidth / 2;
    // Keep the label inside the field: 0 pins its left side to the circle, 1 its right side.
    const edge = Math.min(1, Math.max(0, x / field.current.offsetWidth));
    setActive({ index, x, y: cell.offsetTop, edge });
  };
  const leave = () => setActive(null);
  const current = active ? kitchens[active.index] : null;
  const gap = current ? gapOf(current) : 0;

  return (
    <div className="relative" aria-hidden="true">
      <div
        ref={field}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={leave}
        className="grid grid-cols-8 sm:grid-cols-11 lg:grid-cols-22"
      >
        {kitchens.map((kitchen, i) => {
          const meals = gapOf(kitchen);
          const size = Math.sqrt(Math.abs(meals) / largest);
          const column = i % COLUMNS;
          const delay = `${column * 11 + Math.floor(i / COLUMNS) * 16}ms`;
          return (
            <span
              key={kitchen.name}
              data-kitchen={i}
              className={`relative grid aspect-square place-items-center p-[4%] *:col-start-1 *:row-start-1 ${arrive ? "arrive" : ""}`}
              style={arrive ? { animationDelay: delay } : undefined}
            >
              <span className={`size-1 rounded-full bg-soft transition-opacity duration-300 ${meals === 0 ? "opacity-50" : "opacity-0"}`} />
              <span
                className={`size-full rounded-full transition-[transform,background-color,opacity] duration-600 ease-spring ${meals < 0 ? "bg-ink" : side === "ladle" ? "bg-ladle" : "bg-planner"} ${active && active.index !== i ? "opacity-35" : ""}`}
                style={{ transform: `scale(${size.toFixed(3)})`, transitionDelay: active ? "0ms" : `${delay}, ${delay}, 0ms` }}
              />
              {/* The hole that turns a disc into a ring. Scaling two discs keeps the ring even without repainting. */}
              <span
                className="size-full rounded-full bg-page transition-transform duration-600 ease-spring"
                style={{ transform: `scale(${(meals < 0 ? Math.max(0, size - RING) : 0).toFixed(3)})`, transitionDelay: delay }}
              />
            </span>
          );
        })}
      </div>
      {current && active ? (
        <div
          className="pointer-events-none absolute left-0 top-0 z-20 transition-[opacity,scale] duration-150 ease-out starting:scale-95 starting:opacity-0"
          style={{ transform: `translate(${active.x}px, ${active.y - 8}px)`, transformOrigin: "0 0" }}
        >
          <div
            className="w-max max-w-60 rounded-2xl bg-page px-4 py-3 shadow-float dark:bg-card"
            style={{ transform: `translate(${-active.edge * 100}%, -100%)` }}
          >
            <p className="small font-semibold">{current.name}</p>
            <p className="small tabular-nums text-soft">
              {number(side === "ladle" ? current.send : current.planned)} {side === "ladle" ? "with Ladle" : "ordered"}, {number(current.served)} eaten
            </p>
            <p className="small tabular-nums">
              {gap === 0 ? "Exactly enough" : `${number(Math.abs(gap))} ${gap > 0 ? "left over" : "short"}`}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The two totals for a side of the field. */
export function totals(kitchens: FieldKitchen[], side: Side) {
  let surplus = 0;
  let missing = 0;
  for (const kitchen of kitchens) {
    const gap = (side === "ladle" ? kitchen.send : kitchen.planned) - kitchen.served;
    if (gap >= 0) surplus += gap;
    else missing -= gap;
  }
  return { surplus, missing };
}
