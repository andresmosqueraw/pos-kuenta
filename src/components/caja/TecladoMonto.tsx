'use client';

import { Delete } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { formatearPesos } from '@/utils/Moneda';

export type Sugerencia = { etiqueta: string; valor: number; destacada?: boolean };

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'borrar'] as const;
const MAX_DIGITOS = 9;
const SIN_SUGERENCIAS: Sugerencia[] = [];

/** Teclado numérico grande para pantallas táctiles (sin teclado físico). `valor` son solo dígitos. */
export function TecladoMonto({
  valor,
  onChange,
  sugerencias = SIN_SUGERENCIAS,
}: {
  valor: string;
  onChange: (valor: string) => void;
  sugerencias?: Sugerencia[];
}) {
  const pulsar = (tecla: (typeof TECLAS)[number]) => {
    if (tecla === 'borrar') {
      onChange(valor.slice(0, -1));
      return;
    }
    const nuevo = (valor === '0' ? '' : valor) + tecla;
    const limpio = nuevo.replace(/^0+(?=\d)/, '');
    if (limpio.length <= MAX_DIGITOS) {
      onChange(limpio);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        className="flex h-16 items-center justify-end rounded-lg border bg-muted/40 px-4 text-4xl font-semibold tabular-nums"
        aria-live="polite"
      >
        {valor === '' ? <span className="text-muted-foreground">$ 0</span> : formatearPesos(Number(valor))}
      </div>

      {sugerencias.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {sugerencias.map(s => (
            <Button
              key={`${s.etiqueta}-${s.valor}`}
              type="button"
              variant={s.destacada ? 'default' : 'outline'}
              className={cn('h-11 flex-auto px-3 text-base', String(s.valor) === valor && !s.destacada && 'border-primary text-primary')}
              onClick={() => onChange(String(s.valor))}
            >
              {s.etiqueta}
            </Button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        {TECLAS.map(tecla => (
          <Button
            key={tecla}
            type="button"
            variant="secondary"
            className="h-14 text-2xl font-semibold tabular-nums"
            onClick={() => pulsar(tecla)}
            onContextMenu={(e) => {
              // Mantener presionado ⌫ borra todo
              if (tecla === 'borrar') {
                e.preventDefault();
                onChange('');
              }
            }}
            aria-label={tecla === 'borrar' ? 'Borrar' : tecla}
          >
            {tecla === 'borrar' ? <Delete className="size-6" /> : tecla}
          </Button>
        ))}
      </div>
    </div>
  );
}
