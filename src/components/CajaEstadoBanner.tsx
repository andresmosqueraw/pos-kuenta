import type { CajaSesion } from '@/types/database';
import { AlertTriangle, Lock, LockOpen } from 'lucide-react';
import Link from 'next/link';
import { estadoCaja } from '@/utils/DiaTrabajo';
import { formatearFechaHora } from '@/utils/Moneda';

export function CajaEstadoBanner({
  caja,
  restauranteId,
  soloAvisos = false,
}: {
  caja: CajaSesion | null;
  restauranteId: number;
  /** Mostrar solo cuando hay algo que avisar (caja vencida o abierta hace mucho). */
  soloAvisos?: boolean;
}) {
  const href = `/dashboard/caja?restauranteId=${restauranteId}`;

  if (caja) {
    const estado = estadoCaja(caja);

    if (estado.vencida || estado.larga) {
      return (
        <div
          className={
            estado.vencida
              ? 'flex items-center justify-between gap-3 rounded-lg border border-red-500/50 bg-red-500/10 px-4 py-2 text-sm'
              : 'flex items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm'
          }
        >
          <span className={`flex items-center gap-2 ${estado.vencida ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>
            <AlertTriangle className="size-4 shrink-0" />
            {estado.vencida
              ? `La caja es de un día anterior (abierta el ${formatearFechaHora(caja.abierta_en)}). No se puede vender hasta cerrarla y abrir la de hoy.`
              : `La caja lleva ${estado.horasAbierta} horas abierta (desde ${formatearFechaHora(caja.abierta_en)}). Ciérrala al terminar el día.`}
          </span>
          <Link href={href} className="shrink-0 font-medium underline underline-offset-4">
            Cerrar caja
          </Link>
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
        <Link href={href} className="font-medium underline underline-offset-4">
          Ver / cerrar caja
        </Link>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm">
      <span className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
        <Lock className="size-4" />
        La caja está cerrada: no se pueden registrar ventas.
      </span>
      <Link href={href} className="font-medium underline underline-offset-4">
        Abrir caja
      </Link>
    </div>
  );
}
