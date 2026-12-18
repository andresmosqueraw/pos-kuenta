import type { CajaSesion } from '@/types/database';
import { Lock, LockOpen } from 'lucide-react';
import Link from 'next/link';
import { formatearFechaHora } from '@/utils/Moneda';

export function CajaEstadoBanner({
  caja,
  restauranteId,
}: {
  caja: CajaSesion | null;
  restauranteId: number;
}) {
  const href = `/dashboard/caja?restauranteId=${restauranteId}`;

  if (caja) {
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
