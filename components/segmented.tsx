"use client";

import { useId, useRef, type PointerEvent } from "react";

interface Props<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  /** For a row that may be wider than the screen: a swipe scrolls it, so the thumb cannot be dragged. */
  scrolls?: boolean;
}

/**
 * Tap a side, use the arrow keys, or pick the thumb up and slide it. While held, the thumb
 * follows the finger exactly; on release it goes where the movement was heading.
 */
export function Segmented<T extends string>({ label, options, value, onChange, className = "", scrolls }: Props<T>) {
  const name = useId();
  const track = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ startX: number; from: number; x: number; time: number; speed: number; moving: boolean } | null>(null);
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  const rest = (i: number) => `translateX(${i * 100}%)`;

  const onPointerDown = (event: PointerEvent) => {
    if (scrolls || !event.isPrimary || event.button !== 0 || !thumb.current) return;
    // Only the thumb can be picked up. A press anywhere else is a tap.
    const { left, right } = thumb.current.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right) return;
    drag.current = { startX: event.clientX, from: index, x: event.clientX, time: event.timeStamp, speed: 0, moving: false };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held || !thumb.current || !event.isPrimary) return;
    if (!held.moving) {
      if (Math.abs(event.clientX - held.startX) < 6) return;
      held.moving = true;
      track.current?.setPointerCapture(event.pointerId);
      thumb.current.style.transitionProperty = "scale";
    }
    const elapsed = Math.max(1, event.timeStamp - held.time);
    held.speed = 0.6 * ((event.clientX - held.x) / elapsed) + 0.4 * held.speed;
    held.x = event.clientX;
    held.time = event.timeStamp;
    const step = thumb.current.offsetWidth;
    const last = options.length - 1;
    const raw = held.from + (event.clientX - held.startX) / step;
    // Past either end the thumb resists instead of stopping dead.
    const past = raw < 0 ? raw : raw > last ? raw - last : 0;
    const position = Math.min(last, Math.max(0, raw)) + (past * 0.12) / (1 + Math.abs(past));
    thumb.current.style.transform = rest(position);
  };

  const onPointerEnd = (event: PointerEvent) => {
    const held = drag.current;
    drag.current = null;
    if (!held?.moving || !thumb.current) return;
    const step = thumb.current.offsetWidth;
    const heading = held.from + (held.x - held.startX + held.speed * 120) / step;
    const target = event.type === "pointercancel" ? index : Math.min(options.length - 1, Math.max(0, Math.round(heading)));
    thumb.current.style.transitionProperty = "";
    thumb.current.style.transform = rest(target);
    if (target !== index) onChange(options[target].value);
  };

  return (
    <div
      ref={track}
      role="radiogroup"
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      className={`group relative grid w-fit select-none ${scrolls ? "" : "touch-pan-y"} rounded-full bg-sunken p-0.5 ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}
    >
      <span
        ref={thumb}
        aria-hidden="true"
        className="absolute inset-y-0.5 left-0.5 rounded-full bg-raised shadow-thumb transition-[transform,scale] duration-500 ease-drag group-active:scale-[0.97]"
        style={{ width: `calc((100% - 0.25rem) / ${options.length})`, transform: rest(index) }}
      />
      {options.map((option) => (
        <label
          key={option.value}
          className="relative z-10 grid min-h-10 cursor-pointer place-items-center whitespace-nowrap rounded-full px-5 text-[0.9375rem] max-[22rem]:px-2.5 font-medium text-soft transition-colors duration-200 has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ladle"
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={(event) => {
              if (scrolls) event.target.parentElement?.scrollIntoView({ block: "nearest", inline: "center" });
              onChange(option.value);
            }}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
