'use client';

import type { ResultadoAnular, ResultadoFacturaGlobal } from '@/services/factura-electronica.service';
import { Ban, ExternalLink, FileStack, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { formatearPesos } from '@/utils/Moneda';

const MOTIVOS = ['Error al cobrar', 'Pedido repetido', 'El cliente no pagó', 'Producto equivocado'];

/** Anula una venta ya cobrada: deja de contar en totales y caja; si tenía factura, envía la nota crédito. */
export function AnularVenta({ ventaId, total, facturada }: { ventaId: number; total: number; facturada: boolean }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const anular = async () => {
    setError(null);
    setEnviando(true);
    try {
      const r = await fetch('/api/venta/anular', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ventaId, motivo }),
      });
      const data = (await r.json().catch(() => ({ ok: false, error: 'No se pudo anular la venta.' }))) as ResultadoAnular;
      if (!data.ok) {
        setError(data.error);
        return;
      }
      setAbierto(false);
      router.refresh();
    } catch {
      setError('Sin conexión. Intenta de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog
      open={abierto}
      onOpenChange={(v) => {
        setAbierto(v);
        if (v) {
          setMotivo('');
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="text-destructive hover:text-destructive">
          <Ban className="size-4" />
          Anular venta
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{`Anular venta #${ventaId} · ${formatearPesos(total)}`}</DialogTitle>
          <DialogDescription>
            Queda en la lista como anulada, con el motivo y quién la anuló, pero ya no suma en las ventas ni en la caja. Lo vendido vuelve al inventario.
          </DialogDescription>
        </DialogHeader>
        {facturada && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
            Esta venta tiene factura electrónica: al anularla se envía una nota crédito a la DIAN.
          </p>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor={`motivo-${ventaId}`}>Motivo</Label>
          <div className="flex flex-wrap gap-1.5">
            {MOTIVOS.map(m => (
              <Button key={m} type="button" size="sm" variant={motivo === m ? 'default' : 'outline'} onClick={() => setMotivo(m)}>
                {m}
              </Button>
            ))}
          </div>
          <textarea
            id={`motivo-${ventaId}`}
            value={motivo}
            onChange={e => setMotivo(e.target.value)}
            maxLength={200}
            rows={2}
            placeholder="O escribe el motivo"
            className="rounded-md border bg-transparent px-3 py-2 text-sm"
          />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setAbierto(false)} disabled={enviando}>Cancelar</Button>
          <Button type="button" variant="destructive" onClick={anular} disabled={enviando || motivo.trim().length < 3}>
            {enviando && <Loader2 className="size-4 animate-spin" />}
            {enviando ? (facturada ? 'Enviando nota crédito…' : 'Anulando…') : 'Anular venta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Una factura electrónica a consumidor final con todas las ventas del día que no se facturaron. */
export function FacturaGlobal({ restauranteId, dia, ventas, total, activa = true }: { restauranteId: number; dia: string; ventas: number; total: number; activa?: boolean }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [hecha, setHecha] = useState<Extract<ResultadoFacturaGlobal, { ok: true }> | null>(null);

  const emitir = async () => {
    setError(null);
    setEnviando(true);
    try {
      const r = await fetch('/api/factura/global', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restauranteId, dia }),
      });
      const data = (await r.json().catch(() => ({ ok: false, error: 'No se pudo emitir la factura.' }))) as ResultadoFacturaGlobal;
      if (!data.ok) {
        setError(data.error);
        return;
      }
      setHecha(data);
      router.refresh();
    } catch {
      setError('Sin conexión. Intenta de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog
      open={abierto}
      onOpenChange={(v) => {
        setAbierto(v);
        if (v) {
          setError(null);
          setHecha(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="gap-2">
          <FileStack className="size-4" />
          Factura global del día
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Factura global del día</DialogTitle>
          <DialogDescription>
            Una sola factura electrónica a consumidor final con las ventas de este día que todavía no tienen factura. Las anuladas no entran.
          </DialogDescription>
        </DialogHeader>
        {hecha
          ? (
              <div className="flex flex-col gap-1 text-sm">
                <p className="font-medium text-emerald-700 dark:text-emerald-400">{`Factura ${hecha.numero} emitida`}</p>
                <p className="text-muted-foreground">{`${hecha.ventas} ventas por ${formatearPesos(hecha.total)}.`}</p>
                {hecha.prueba && <p className="text-xs text-muted-foreground">Emitida en modo de prueba: no tiene validez ante la DIAN.</p>}
                {hecha.url_publica && (
                  <a href={hecha.url_publica} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4">
                    Ver factura
                    <ExternalLink className="size-3" />
                  </a>
                )}
              </div>
            )
          : (
              <p className="text-sm">
                {`Se facturarán ${ventas} ${ventas === 1 ? 'venta' : 'ventas'} por `}
                <span className="font-semibold tabular-nums">{formatearPesos(total)}</span>
                .
              </p>
            )}
        {!activa && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
            Este local todavía no tiene la facturación electrónica conectada (falta la cuenta de Factus). Puedes revisar todo, pero no se envía a la DIAN.
          </p>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          {hecha
            ? <Button type="button" onClick={() => setAbierto(false)}>Listo</Button>
            : (
                <Button type="button" onClick={emitir} disabled={enviando || !activa || ventas === 0}>
                  {enviando && <Loader2 className="size-4 animate-spin" />}
                  {enviando ? 'Enviando a la DIAN…' : 'Emitir factura global'}
                </Button>
              )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
