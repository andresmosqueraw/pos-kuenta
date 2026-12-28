'use client';

export function BotonImprimir() {
  return (
    <button type="button" className="underline underline-offset-4" onClick={() => window.print()}>
      Imprimir o guardar en PDF
    </button>
  );
}
