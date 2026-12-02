// Marca do Anzol: um anzol com a ponta em âmbar e o nome em Manrope.
export function Logo({ suffix, className = "" }: { suffix?: string; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="text-primary" aria-hidden>
        <path d="M15 3v11a5 5 0 0 1-10 0v-2" />
        <path d="M5 12l-2 3" />
        <circle cx="15" cy="3" r="1.4" fill="var(--money)" stroke="var(--money)" />
      </svg>
      <span className="font-heading text-[17px] font-extrabold tracking-tight">anzol</span>
      {suffix && <span className="text-sm font-medium text-muted-foreground">{suffix}</span>}
    </span>
  );
}
