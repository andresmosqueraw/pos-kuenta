'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { precargarCompleta } from '@/utils/RutasPOS';

/**
 * Deja listas en memoria las otras secciones del panel y esta misma sección en los otros locales,
 * para que cambiar de tab o de local se vea al instante. Al llegar a una vista que salió de la memoria,
 * trae lo último del servidor por detrás.
 */
export function PrecargaDashboard({
  secciones,
  locales,
  restauranteId,
  generadoEn,
}: {
  secciones: string[];
  locales: number[];
  restauranteId?: number;
  /** Cuándo armó el servidor esta vista. */
  generadoEn: number;
}) {
  const router = useRouter();
  const pathname = usePathname();

  // Vista sacada de la memoria: mostrarla ya y actualizarla por detrás
  useEffect(() => {
    if (Date.now() - generadoEn > 2000) {
      router.refresh();
    }
  }, [generadoEn, router]);

  // Se repite con cada vista nueva del servidor, porque refrescar borra lo precargado
  useEffect(() => {
    const id = window.setTimeout(() => {
      const query = restauranteId ? `?restauranteId=${restauranteId}` : '';
      for (const ruta of secciones) {
        if (ruta !== pathname) {
          precargarCompleta(router, `${ruta}${query}`);
        }
      }
      for (const otro of locales) {
        if (otro !== restauranteId) {
          precargarCompleta(router, `${pathname}?restauranteId=${otro}`);
        }
      }
    }, 300);
    return () => window.clearTimeout(id);
  }, [generadoEn, secciones, locales, restauranteId, pathname, router]);

  return null;
}
