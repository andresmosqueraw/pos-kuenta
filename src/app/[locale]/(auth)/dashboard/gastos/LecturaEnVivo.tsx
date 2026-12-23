'use client';

import { Check, Loader2, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { formatearPesos } from '@/utils/Moneda';

export type Vivo = {
  /** Cuándo empezó la página actual (ms) */
  inicio: number;
  modelo: string | null;
  pensando: string | null;
  gastos: { concepto: string; monto: number | null }[];
  /** Gastos ya leídos en páginas anteriores */
  gastosAntes: number;
};

/** Primera idea de un resumen de pensamiento ("**Leyendo fechas**\n\n…" → "Leyendo fechas"). */
function idea(texto: string): string {
  const titulo = texto.match(/\*\*(.+?)\*\*/)?.[1];
  const frase = (titulo ?? texto).replace(/\s+/g, ' ').trim();
  return frase.length > 120 ? `${frase.slice(0, 117)}…` : frase;
}

/** Cuánto de una página se estima leído según el tiempo, sin llegar nunca al final. */
function avanceEstimado(segundos: number, gastos: number): number {
  const porTiempo = 1 - Math.exp(-segundos / 14);
  const porGastos = Math.min(0.85, gastos * 0.05);
  return Math.min(0.95, Math.max(porTiempo, porGastos));
}

export function LecturaEnVivo({ hecho, total, numero, estado, vivo, onDetener }: {
  hecho: number;
  total: number;
  /** Número de página que se está leyendo */
  numero: number | null;
  estado: string;
  vivo: Vivo;
  onDetener: () => void;
}) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  const segundos = Math.max(0, (ahora - vivo.inicio) / 1000);
  const parte = hecho < total ? avanceEstimado(segundos, vivo.gastos.length) : 0;
  const porcentaje = Math.min(100, ((hecho + parte) / Math.max(1, total)) * 100);
  const etapa = vivo.gastos.length > 0 ? 3 : vivo.modelo ? 2 : 1;
  const encontrados = vivo.gastosAntes + vivo.gastos.length;
  const ultimos = vivo.gastos.slice(-5).reverse();

  const pasos = ['Preparando la imagen', 'La IA está mirando la hoja', 'Anotando gastos'];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">
          {numero !== null && total > 1 ? `Página ${numero} · ${hecho + 1} de ${total}` : 'Leyendo…'}
        </span>
        <span className="text-muted-foreground tabular-nums">
          {Math.round(porcentaje)}
          {' % · '}
          {Math.floor(segundos)}
          {' s'}
        </span>
      </div>

      <div className="relative h-3 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${porcentaje}%` }} />
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent"
          style={{ animation: 'brillo-carga 1.6s ease-in-out infinite' }}
        />
      </div>

      <ol className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {pasos.map((texto, i) => {
          const n = i + 1;
          const listo = n < etapa;
          const actual = n === etapa;
          return (
            <li key={texto} className={`flex items-center gap-1 ${listo ? 'text-emerald-600 dark:text-emerald-400' : actual ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>
              {listo ? <Check className="size-3.5" /> : actual ? <Loader2 className="size-3.5 animate-spin" /> : <span className="size-3.5" />}
              {texto}
              {n === 2 && vivo.modelo && <span className="font-normal text-muted-foreground">{`(${vivo.modelo})`}</span>}
            </li>
          );
        })}
      </ol>

      {estado && !estado.startsWith('Leyendo') && <p className="text-xs text-amber-700 dark:text-amber-400">{estado}</p>}

      {vivo.pensando && vivo.gastos.length === 0 && (
        <p key={vivo.pensando} className="flex animate-in items-start gap-1.5 text-xs text-muted-foreground italic fade-in">
          <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" />
          {idea(vivo.pensando)}
        </p>
      )}

      {encontrados > 0 && (
        <div className="rounded-md border bg-muted/30 p-2">
          <p className="mb-1 text-xs font-medium">
            {encontrados}
            {encontrados === 1 ? ' gasto encontrado' : ' gastos encontrados'}
          </p>
          <ul className="flex flex-col gap-0.5 text-xs">
            {ultimos.map((g, i) => (
              <li key={`${vivo.gastos.length - i}-${g.concepto}`} className={`flex animate-in justify-between gap-3 fade-in slide-in-from-top-1 ${i === 0 ? '' : 'text-muted-foreground'}`}>
                <span className="truncate">{g.concepto}</span>
                <span className="tabular-nums">{g.monto === null ? '—' : formatearPesos(g.monto)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Button variant="outline" size="sm" className="self-start" onClick={onDetener}>
        Detener y revisar lo leído
      </Button>
    </div>
  );
}
