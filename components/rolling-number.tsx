import type { CSSProperties } from "react";
import { number } from "@/lib/format";

/** Digits roll to their new value, each from wherever it is now. Screen readers get plain text. */
export function RollingNumber({ value }: { value: number }) {
  const text = number(value);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-flex select-none tabular-nums">
        {[...text].map((character, i) => {
          // Counted from the right, so units stay units when a digit is gained or lost.
          const key = text.length - i;
          return /\d/.test(character) ? (
            <span key={key} className="digit" style={{ "--n": character } as CSSProperties} />
          ) : (
            <span key={key} className="leading-[1.16]">{character}</span>
          );
        })}
      </span>
    </>
  );
}
