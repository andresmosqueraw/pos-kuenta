import type { DatosCajaRapida } from '@/services/caja-rapida.service';
import type { CajaSesion } from '@/types/database';
import { AlertTriangle, Lock, LockOpen } from 'lucide-react';
import Link from 'next/link';
import { CajaRapida } from '@/components/caja/CajaRapida';
import { Button } from '@/components/ui/button';
import { estadoCaja } from '@/utils/DiaTrabajo';
import { formatearFechaHora } from '@/utils/Moneda';

export function CajaEstadoBanner({
  caja,
  restauranteId,
  datos,
  soloAvisos = false,
  abrirAlCargar = false,
}: {
  caja: CajaSesion | null;
  restauranteId: number;
  datos: DatosCajaRapida;
  /** Mostrar solo cuando hay algo que avisar (caja vencida o abierta hace mucho). */
  soloAvisos?: boolean;
  /** Abrir la ventana de caja apenas carga (cuando el POS mandó aquí porque no hay caja de hoy). */
  abrirAlCargar?: boolean;
}) {
  const href = `/dashboard/caja?restauranteId=${restauranteId}`;
  const mesas = `/dashboard?restauranteId=${restauranteId}`;

  if (caja) {
    const estado = estadoCaja(caja);

    if (estado.vencida || estado.larga) {
      return (
        <div
          className={
            estado.vencida
              ? 'flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/50 bg-red-500/10 px-4 py-2 text-sm'
              : 'flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm'
          }
        >
          <span className={`flex items-center gap-2 ${estado.vencida ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>
            <AlertTriangle className="size-4 shrink-0" />
            {estado.vencida
              ? `La caja es de un día anterior (abierta el ${formatearFechaHora(caja.abierta_en)}). No se puede vender hasta cerrarla y abrir la de hoy.`
              : `La caja lleva ${estado.horasAbierta} horas abierta (desde ${formatearFechaHora(caja.abierta_en)}). Ciérrala al terminar el día.`}
          </span>
          <CajaRapida
            restauranteId={restauranteId}
            ultimaBase={datos.ultimaBase}
            caja={datos.cajaParaCerrar}
            abrirDespues={estado.vencida}
            abiertoInicial={abrirAlCargar && estado.vencida}
            irAlTerminar={mesas}
            escucharPedido={estado.vencida}
          >
            <Button size="lg" variant={estado.vencida ? 'default' : 'outline'} className="shrink-0">
              {estado.vencida ? 'Cerrar y abrir la de hoy' : 'Cerrar caja'}
            </Button>
          </CajaRapida>
        </div>
      );
    }

    if (soloAvisos) {
      return null;
    }

    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm">
        <span className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
          <LockOpen className="size-4" />
          Caja abierta desde
          {' '}
          {formatearFechaHora(caja.abierta_en)}
        </span>
        <div className="flex items-center gap-3">
          <Link href={href} className="text-muted-foreground underline underline-offset-4">
            Historial
          </Link>
          <CajaRapida
            restauranteId={restauranteId}
            ultimaBase={datos.ultimaBase}
            caja={datos.cajaParaCerrar}
            irAlTerminar={mesas}
          >
            <Button size="sm" variant="outline" className="shrink-0">Cerrar caja</Button>
          </CajaRapida>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm">
      <span className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
        <Lock className="size-4" />
        La caja está cerrada: no se pueden registrar ventas.
      </span>
      <CajaRapida
        restauranteId={restauranteId}
        ultimaBase={datos.ultimaBase}
        abiertoInicial={abrirAlCargar}
        irAlTerminar={mesas}
        escucharPedido
      >
        <Button size="lg" className="shrink-0">Abrir caja</Button>
      </CajaRapida>
    </div>
  );
}
