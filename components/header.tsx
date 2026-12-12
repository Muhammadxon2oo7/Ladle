"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Header() {
  const planning = usePathname() === "/plan";
  return (
    <header className="scroll-edge sticky top-0 z-40">
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-6xl items-center gap-1 px-5">
        <Link href="/" className="pressable -ml-2 mr-auto flex items-center gap-2.5 rounded-full px-2 py-1.5 text-lg font-semibold tracking-tight">
          <Mark />
          Ladle
        </Link>
        {[["Method", "/#method"], ["Evidence", "/#evidence"], ["Limits", "/#limits"]].map(([name, href]) => (
          <Link key={name} href={href} className={`small min-h-11 content-center rounded-full px-3 text-soft transition-colors hover:text-ink ${planning ? "max-sm:hidden" : "max-md:hidden"}`}>
            {name}
          </Link>
        ))}
        {planning ? null : <Link href="/plan" className="pressable button button-primary ml-3 min-h-10 text-[0.9375rem]">Make a plan</Link>}
      </nav>
    </header>
  );
}

function Mark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true">
      <path d="M19.5 2.5v12" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M3.5 14.5h16a8 8 0 0 1-16 0Z" fill="var(--ladle)" />
    </svg>
  );
}
