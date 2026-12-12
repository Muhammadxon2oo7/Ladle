import type { ComponentProps } from "react";
import { ChevronsUpDown } from "./icons";

/** The browser's own menu, which is the best one on a phone, inside a control that matches the rest. */
export function Select({ className = "", ...props }: ComponentProps<"select">) {
  return (
    <span className={`relative inline-flex items-center text-ink ${className}`}>
      <select
        {...props}
        className="min-h-11 w-full cursor-pointer appearance-none truncate rounded-full bg-sunken py-2 pl-4.5 pr-10 font-medium tabular-nums"
      />
      <span className="pointer-events-none absolute right-3.5 text-soft"><ChevronsUpDown /></span>
    </span>
  );
}
