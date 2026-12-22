'use client';

import type { Sugerencia } from './TecladoMonto';
import { CheckCircle2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { abrirCajaRapidaAction, cerrarCajaRapidaAction } from '@/app/[locale]/(auth)/dashboard/caja/actions';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatearFechaHora, formatearPesos } from '@/utils/Moneda';
import { TecladoMonto } from './TecladoMonto';

export type CajaParaCerrar = {
  id: number;
  abiertaEn: string;
  efectivoEsperado: number;
  numVentas: number;
  totalVentas: number;
  vencida: boolean;
};

const BASES_COMUNES = [0, 100_000, 200_000, 300_000, 500_000];

function sugerenciasBase(ultimaBase: number | null): Sugerencia[] {
  const lista: Sugerencia[] = [];
  if (ultimaBase !== null && ultimaBase > 0) {
    lista.push({ etiqueta: `Misma de antes: ${formatearPesos(ultimaBase)}`, valor: ultimaBase, destacada: true });
  }
  for (const v of BASES_COMUNES) {
    if (v !== ultimaBase) {
      lista.push({ etiqueta: v === 0 ? '$ 0' : formatearPesos(v), valor: v });
    }
  }
  return lista;
}

/**
 * Abrir o cerrar la caja en una ventana, con teclado táctil grande.
 * Con `caja` empieza cerrándola; si está vencida (de un día anterior) sigue directo a abrir la de hoy.
 */
export function CajaRapida({
  restauranteId,
  ultimaBase,
  caja = null,
  abrirDespues = false,
  abiertoInicial = false,
  irAlTerminar,
  children,
}: {
  restauranteId: number;
  ultimaBase: number | null;
  caja?: CajaParaCerrar | null;
  /** Después de cerrar, seguir con abrir la caja nueva. */
  abrirDespues?: boolean;
  abiertoInicial?: boolean;
  /** Al terminar (o cerrar la ventana tras cerrar la caja), ir a esta ruta en vez de refrescar. */
  irAlTerminar?: string;
  /** Botón que abre la ventana. */
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pasoInicial = caja ? 'cerrar' : 'abrir';
  const [abierto, setAbierto] = useState(abiertoInicial);
  const [paso, setPaso] = useState<'cerrar' | 'abrir'>(pasoInicial);
  const [cerrada, setCerrada] = useState(false);
  const [valor, setValor] = useState('');
  const [nota, setNota] = useState('');
  const [verNota, setVerNota] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();

  const bases = useMemo(() => sugerenciasBase(ultimaBase), [ultimaBase]);
  const monto = valor === '' ? null : Number(valor);

  const terminar = () => {
    if (irAlTerminar) {
      router.push(irAlTerminar);
    } else {
      router.refresh();
    }
  };

  const reiniciar = (nuevoAbierto: boolean) => {
    setAbierto(nuevoAbierto);
    if (!nuevoAbierto) {
      if (cerrada) {
        // Se cerró la caja anterior y no se abrió otra
        terminar();
      }
      setPaso(pasoInicial);
      setCerrada(false);
      setValor('');
      setNota('');
      setVerNota(false);
      setError(null);
    }
  };

  const abrirCaja = () => {
    if (monto === null) {
      return;
    }
    setError(null);
    startTransition(async () => {
      const r = await abrirCajaRapidaAction(restauranteId, monto);
      if (r.error) {
        setError(r.error);
        return;
      }
      // Si antes se cerró la caja anterior, reiniciar() ya llama a terminar()
      const yaTermina = cerrada;
      reiniciar(false);
      if (!yaTermina) {
        terminar();
      }
    });
  };

  const cerrarCaja = () => {
    if (!caja || monto === null) {
      return;
    }
    setError(null);
    startTransition(async () => {
      const r = await cerrarCajaRapidaAction(caja.id, monto, nota);
      if (r.error) {
        setError(r.error);
        return;
      }
      if (abrirDespues) {
        // No refrescar todavía: la pantalla de fondo cambiaría y se perdería este paso
        setCerrada(true);
        setPaso('abrir');
        setValor('');
        setNota('');
        setVerNota(false);
      } else {
        reiniciar(false);
        terminar();
      }
    });
  };

  const diferencia = caja && monto !== null ? monto - caja.efectivoEsperado : null;

  return (
    <Dialog open={abierto} onOpenChange={reiniciar}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="gap-4 sm:max-w-md" onOpenAutoFocus={e => e.preventDefault()}>
        {paso === 'cerrar' && caja
          ? (
              <>
                <DialogHeader>
                  <DialogTitle>{caja.vencida ? 'Cerrar la caja de ayer' : 'Cerrar caja'}</DialogTitle>
                  <DialogDescription>
                    Abierta el
                    {' '}
                    {formatearFechaHora(caja.abiertaEn)}
                    {' · '}
                    {caja.numVentas}
                    {' ventas por '}
                    {formatearPesos(caja.totalVentas)}
                  </DialogDescription>
                </DialogHeader>

                <div className="flex items-center justify-between rounded-lg bg-muted/40 px-4 py-2 text-sm">
                  <span className="text-muted-foreground">Efectivo que debería haber</span>
                  <span className="text-lg font-semibold tabular-nums">{formatearPesos(caja.efectivoEsperado)}</span>
                </div>

                <p className="-mb-2 text-sm font-medium">¿Cuánto efectivo hay en la caja?</p>
                <TecladoMonto
                  valor={valor}
                  onChange={setValor}
                  sugerencias={[{ etiqueta: `Cuadra exacto: ${formatearPesos(caja.efectivoEsperado)}`, valor: caja.efectivoEsperado, destacada: true }]}
                />

                {diferencia !== null && (
                  <p className={diferencia === 0 ? 'text-center font-medium text-emerald-600' : 'text-center font-medium text-amber-600'}>
                    {diferencia === 0 && 'Cuadra exacto'}
                    {diferencia > 0 && `Sobran ${formatearPesos(diferencia)}`}
                    {diferencia < 0 && `Faltan ${formatearPesos(-diferencia)}`}
                  </p>
                )}

                {verNota
                  ? <Input value={nota} onChange={e => setNota(e.target.value)} placeholder="Nota (opcional)" className="h-11" />
                  : (
                      <button type="button" className="text-sm text-muted-foreground underline underline-offset-4" onClick={() => setVerNota(true)}>
                        Agregar una nota
                      </button>
                    )}

                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

                <Button className="h-14 text-lg" disabled={monto === null || pendiente} onClick={cerrarCaja}>
                  {pendiente
                    ? 'Cerrando…'
                    : monto === null
                      ? 'Escribe el efectivo contado'
                      : abrirDespues
                        ? `Cerrar con ${formatearPesos(monto)} y seguir`
                        : `Cerrar caja con ${formatearPesos(monto)}`}
                </Button>
              </>
            )
          : (
              <>
                <DialogHeader>
                  <DialogTitle>Abrir caja</DialogTitle>
                  <DialogDescription>¿Con cuánto efectivo empieza la caja?</DialogDescription>
                </DialogHeader>

                {cerrada && (
                  <p className="flex items-center gap-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="size-4" />
                    Caja anterior cerrada. Ahora abre la de hoy.
                  </p>
                )}

                <TecladoMonto valor={valor} onChange={setValor} sugerencias={bases} />

                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

                <Button className="h-14 text-lg" disabled={monto === null || pendiente} onClick={abrirCaja}>
                  {pendiente
                    ? 'Abriendo…'
                    : monto === null
                      ? 'Elige o escribe la base'
                      : `Abrir caja con ${formatearPesos(monto)}`}
                </Button>
              </>
            )}
      </DialogContent>
    </Dialog>
  );
}
