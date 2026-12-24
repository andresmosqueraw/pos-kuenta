'use client';

import type { ResultadoInventario } from './actions';
import type { FilaInventario, LecturaInventario } from '@/utils/ImportarInventario';
import { FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { formatearPesos } from '@/utils/Moneda';
import { importarInventarioAction } from './actions';

const ETIQUETA: Record<FilaInventario['coincidencia'], { texto: string; clase: string }> = {
  exacta: { texto: 'Existe', clase: 'text-muted-foreground' },
  parecida: { texto: 'Parecido', clase: 'text-amber-600' },
  nuevo: { texto: 'Nuevo', clase: 'text-blue-600' },
  sin_precio: { texto: 'No se guarda', clase: 'text-destructive' },
};

const cantidad = (n: number | null) => (n === null ? '—' : n.toLocaleString('es-CO', { maximumFractionDigits: 2 }));

export function ImportarInventario({ restauranteId }: { restauranteId: number }) {
  const [abierto, setAbierto] = useState(false);
  const [archivo, setArchivo] = useState<string | null>(null);
  const [lectura, setLectura] = useState<LecturaInventario | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoInventario | null>(null);
  const [guardando, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const reiniciar = () => {
    setArchivo(null);
    setLectura(null);
    setError(null);
    setResultado(null);
    if (input.current) {
      input.current.value = '';
    }
  };

  const leer = async (f: File) => {
    reiniciar();
    setArchivo(f.name);
    setLeyendo(true);
    try {
      const form = new FormData();
      form.set('restauranteId', String(restauranteId));
      form.set('archivo', f);
      const r = await fetch('/api/inventario/leer', { method: 'POST', body: form });
      const data = await r.json().catch(() => ({ error: 'No se pudo leer el archivo.' }));
      if (!r.ok || data.error) {
        setError(data.error ?? 'No se pudo leer el archivo.');
        return;
      }
      setLectura(data as LecturaInventario);
    } catch {
      setError('Sin conexión. Intenta de nuevo.');
    } finally {
      setLeyendo(false);
    }
  };

  const guardar = () => {
    if (!lectura) {
      return;
    }
    startTransition(async () => {
      const r = await importarInventarioAction(restauranteId, lectura.filas);
      if (r.error) {
        setError(r.error);
        return;
      }
      setResultado(r);
      setLectura(null);
    });
  };

  const filas = lectura?.filas ?? [];
  const aGuardar = filas.filter(f => f.stock !== null && f.coincidencia !== 'sin_precio');
  const nuevos = aGuardar.filter(f => f.coincidencia === 'nuevo').length;
  const unidades = aGuardar.reduce((s, f) => s + (f.stock ?? 0), 0);

  return (
    <Dialog
      open={abierto}
      onOpenChange={(v) => {
        setAbierto(v);
        if (!v) {
          reiniciar();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Upload className="size-4" />
          Importar de Excel
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Importar inventario de Excel</DialogTitle>
          <DialogDescription>
            El archivo necesita una columna con el nombre del producto y otra con la cantidad (stock, saldo o existencia).
            Si trae precio, los productos que no existan se crean. La existencia queda igual a la del archivo.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={input}
          type="file"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              void leer(f);
            }
          }}
        />

        {!lectura && !resultado && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={leyendo}
            className="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-sm text-muted-foreground hover:border-primary hover:text-foreground"
          >
            {leyendo ? <Loader2 className="size-8 animate-spin" /> : <FileSpreadsheet className="size-8" />}
            {leyendo ? `Leyendo ${archivo}…` : 'Toca para elegir el archivo (.xlsx o .csv)'}
          </button>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        {lectura && (
          <div className="flex flex-col gap-3">
            <p className="text-sm">
              <span className="font-medium">{archivo}</span>
              {` · ${aGuardar.length} productos · ${cantidad(unidades)} unidades`}
              {nuevos > 0 && ` · ${nuevos} nuevos`}
            </p>
            {lectura.avisos.map(a => <p key={a} className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">{a}</p>)}
            {filas.length > 0 && (
              <div className="max-h-[45vh] overflow-y-auto rounded-md border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-background text-left text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="px-3 py-2 font-medium">Producto</th>
                      <th className="px-3 py-2 text-right font-medium">Ahora</th>
                      <th className="px-3 py-2 text-right font-medium">Queda</th>
                      <th className="px-3 py-2 text-right font-medium">Precio</th>
                      <th className="px-3 py-2 font-medium" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filas.map(f => (
                      <tr key={f.fila} className={cn(f.coincidencia === 'sin_precio' && 'opacity-60')}>
                        <td className="px-3 py-1.5">
                          {f.nombre}
                          {f.coincidencia === 'parecida' && <span className="block text-xs text-muted-foreground">{`→ ${f.productoNombre}`}</span>}
                        </td>
                        <td className="px-3 py-1.5 text-right text-muted-foreground tabular-nums">{cantidad(f.stockActual)}</td>
                        <td className="px-3 py-1.5 text-right font-medium tabular-nums">{cantidad(f.stock)}</td>
                        <td className="px-3 py-1.5 text-right text-muted-foreground tabular-nums">{f.precio ? formatearPesos(f.precio) : '—'}</td>
                        <td className={cn('px-3 py-1.5 text-xs whitespace-nowrap', ETIQUETA[f.coincidencia].clase)}>{ETIQUETA[f.coincidencia].texto}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {resultado?.ok && (
          <div className="flex flex-col gap-2">
            <p role="status" className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm">{resultado.ok}</p>
            {(resultado.omitidos ?? []).length > 0 && (
              <p className="text-sm text-muted-foreground">
                {`No se guardaron: ${resultado.omitidos!.map(o => `${o.nombre} (${o.motivo})`).join(', ')}.`}
              </p>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          {lectura && (
            <>
              <Button type="button" variant="ghost" onClick={reiniciar} disabled={guardando}>Elegir otro archivo</Button>
              <Button type="button" onClick={guardar} disabled={guardando || aGuardar.length === 0}>
                {guardando && <Loader2 className="size-4 animate-spin" />}
                {`Guardar inventario (${aGuardar.length})`}
              </Button>
            </>
          )}
          {resultado && <Button type="button" onClick={() => setAbierto(false)}>Listo</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
