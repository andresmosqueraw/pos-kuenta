'use client';

import posthog from 'posthog-js';
import { useEffect } from 'react';

/**
 * Asocia lo que pasa en el navegador al usuario y al local seleccionado, para filtrar en PostHog
 * por Ana Gourmet, Rica Arepa… No se envía el correo ni otros datos personales.
 */
export function IdentificarPostHog({ usuarioId, local }: { usuarioId?: string; local?: { id: number; nombre: string; rol: string } }) {
  const localId = local?.id;
  const nombre = local?.nombre;
  const rol = local?.rol;
  useEffect(() => {
    if (!posthog.__loaded || !usuarioId) {
      return;
    }
    posthog.identify(usuarioId, rol ? { rol } : undefined);
    if (localId) {
      posthog.group('local', String(localId), { name: nombre });
    }
  }, [usuarioId, localId, nombre, rol]);
  return null;
}
