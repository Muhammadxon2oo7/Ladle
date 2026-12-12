/**
 * The letter L as a ladle, holding exactly one portion, level with the rim. Wall, gap and
 * portion share one centre, so the portion can rock without ever touching the bowl.
 */
export const LADLE = "M11 7.5a3.5 3.5 0 0 1 7 0V39a14 14 0 0 0 28 0h7a21 21 0 0 1-42 0z";
export const PORTION = "M21 39h22a11 11 0 0 1-22 0z";
export const LOGO_BOX = "11 4 42 56";

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox={LOGO_BOX} className={className} aria-hidden="true">
      <path d={LADLE} fill="var(--ink)" />
      <path d={PORTION} fill="var(--ladle)" className="portion" />
    </svg>
  );
}
