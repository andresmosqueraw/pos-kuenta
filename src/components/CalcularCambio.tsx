'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { formatearPesos } from '@/utils/Moneda';

const BILLETES = [10_000, 20_000, 50_000, 100_000];
const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0'];

/**
 * Panel para cobrar en efectivo cuando hay que dar vueltas: con cuánto paga el
 * cliente y cuánto se le devuelve. Se abre encima del pedido, sin cambiar de página.
 */
export function CalcularCambio({
  abierto,
  alCambiar,
  total,
  ocupado,
  alConfirmar,
}: {
  abierto: boolean;
  alCambiar: (abierto: boolean) => void;
  total: number;
  ocupado: boolean;
  alConfirmar: (dineroRecibido: number, cambio: number) => void;
}) {
  // null = todavía no escribe con cuánto paga
  const [recibido, setRecibido] = useState<string | null>(null);

  const recibidoNumero = recibido === null ? 0 : Number(recibido);
  const cambio = Math.max(0, recibidoNumero - total);
  const alcanza = recibido !== null && recibidoNumero >= total;

  const escribir = (tecla: string) => {
    setRecibido((prev) => {
      const siguiente = `${prev ?? ''}${tecla}`.replace(/^0+(?=\d)/, '');
      return siguiente.length > 9 ? prev : siguiente;
    });
  };
  const borrar = () => setRecibido(prev => (prev && prev.length > 1 ? prev.slice(0, -1) : null));

  const confirmar = () => {
    if (alcanza && !ocupado) {
      alConfirmar(recibidoNumero, cambio);
    }
  };

  // También se puede escribir con el teclado del computador
  useEffect(() => {
    if (!abierto) {
      return;
    }
    const alTeclear = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        escribir(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        borrar();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        confirmar();
      }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  });

  return (
    <Sheet
      open={abierto}
      onOpenChange={(v) => {
        alCambiar(v);
        if (!v) {
          setRecibido(null);
        }
      }}
    >
      <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle>Calcular cambio</SheetTitle>
          <SheetDescription>Toca el billete o escribe con cuánto paga el cliente.</SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
          <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 px-4 py-3 text-center">
            <div>
              <p className="text-sm text-muted-foreground">Total</p>
              <p className="text-xl font-semibold tabular-nums">{formatearPesos(total)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Recibido</p>
              <p className="text-xl font-semibold tabular-nums">{recibido === null ? '—' : formatearPesos(recibidoNumero)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Cambio</p>
              <p className={cn('text-xl font-semibold tabular-nums', alcanza && 'text-emerald-600')}>
                {alcanza ? formatearPesos(cambio) : '—'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {BILLETES.map(b => (
              <Button
                key={b}
                type="button"
                variant={recibido === String(b) ? 'default' : 'outline'}
                className="h-12 tabular-nums"
                onClick={() => setRecibido(String(b))}
              >
                {formatearPesos(b)}
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {TECLAS.map(tecla => (
              <Button key={tecla} type="button" variant="secondary" className="h-14 text-xl font-semibold" onClick={() => escribir(tecla)}>
                {tecla}
              </Button>
            ))}
            <Button type="button" variant="secondary" className="h-14 text-xl" onClick={borrar} aria-label="Borrar">
              ⌫
            </Button>
          </div>
        </div>

        <div className="border-t p-4">
          <Button className="h-16 w-full text-xl" disabled={!alcanza || ocupado} onClick={confirmar}>
            {ocupado
              ? 'Cobrando…'
              : recibido === null
                ? 'Escribe con cuánto paga'
                : !alcanza
                    ? 'El recibido es menor al total'
                    : `Confirmar pago · vueltas ${formatearPesos(cambio)}`}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
