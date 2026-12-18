import type { ResumenSuscripcion } from '@/services/suscripcion.service';
import { AlertTriangle, Gift } from 'lucide-react';
import Link from 'next/link';

/** Aviso de prueba gratis o de suscripción vencida (nada para locales al día) */
export function SuscripcionBanner({
  resumen,
  restauranteId,
  ocultarEnlace,
}: {
  resumen: ResumenSuscripcion;
  restauranteId: number;
  ocultarEnlace?: boolean;
}) {
  const s = resumen.suscripcion;
  if (resumen.exento || !s || s.estado === 'activa') {
    return null;
  }
  const href = `/dashboard/administrar?restauranteId=${restauranteId}`;

  if (resumen.enPrueba) {
    // Con el pago ya autorizado en Mercado Pago no hace falta insistir
    if (s.mp_estado === 'authorized') {
      return null;
    }
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-2 text-sm">
        <span className="flex items-center gap-2 text-sky-700 dark:text-sky-400">
          <Gift className="size-4" />
          Prueba gratis: te
          {' '}
          {resumen.diasPrueba === 1 ? 'queda 1 día' : `quedan ${resumen.diasPrueba} días`}
          .
        </span>
        {!ocultarEnlace && (
          <Link href={href} className="font-medium underline underline-offset-4">Activar suscripción</Link>
        )}
      </div>
    );
  }

  if (resumen.activo) {
    return null;
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm">
      <span className="flex items-center gap-2 text-red-700 dark:text-red-400">
        <AlertTriangle className="size-4" />
        La suscripción de este local no está activa: no se puede abrir caja ni vender.
      </span>
      {!ocultarEnlace && (
        <Link href={href} className="font-medium underline underline-offset-4">Activar</Link>
      )}
    </div>
  );
}
