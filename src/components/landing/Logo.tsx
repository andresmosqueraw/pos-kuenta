/** Marca de Kuenta. El mismo dibujo está en public/icon.svg */
export function Logo() {
  return (
    <span className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-white">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="#e78a53" />
        <path d="M11 8v16M21.5 8 12 16.5 21.5 24" fill="none" stroke="#1b1310" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Kuenta
    </span>
  );
}
