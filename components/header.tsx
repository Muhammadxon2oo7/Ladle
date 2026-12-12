"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./logo";

export function Header() {
  const planning = usePathname() === "/plan";
  return (
    <header className="scroll-edge sticky top-0 z-40">
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-6xl items-center gap-1 px-5">
        <Link href="/" className="group pressable -ml-2 mr-auto flex items-center gap-3 rounded-full px-2 py-1.5 text-lg font-semibold tracking-tight">
          <Logo className="h-7" />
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
