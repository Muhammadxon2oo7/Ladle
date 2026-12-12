/** Drawn on one 20-unit grid with one stroke, so they sit together. */
function Icon({ children, className = "size-5" }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true">
      {children}
    </svg>
  );
}

export const ChevronRight = () => <Icon className="size-4"><path d="m7.5 4.5 5.5 5.5-5.5 5.5" /></Icon>;
export const ChevronsUpDown = () => <Icon className="size-4"><path d="m6.5 7.5 3.5-3.5 3.5 3.5M6.5 12.5 10 16l3.5-3.5" /></Icon>;
export const SearchIcon = () => <Icon className="size-4.5"><circle cx="8.75" cy="8.75" r="5.25" /><path d="m12.75 12.75 4 4" /></Icon>;
export const DownloadIcon = () => <Icon className="size-4.5"><path d="M10 3.5v9M6.25 9.25 10 13l3.75-3.75M3.5 16.5h13" /></Icon>;
