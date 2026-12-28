import { PostHog } from 'posthog-node';
import { getClaimsActuales } from '@/libs/supabase/server';

let cliente: PostHog | null | undefined;

/** Cliente de PostHog en el servidor, o null si no hay clave (desarrollo o sin configurar). */
function posthogServidor(): PostHog | null {
  if (cliente === undefined) {
    const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
    cliente = token && process.env.NODE_ENV === 'production'
      // En Vercel la función se congela al responder: se envía cada evento enseguida
      ? new PostHog(token, { host: 'https://us.i.posthog.com', flushAt: 1, flushInterval: 0 })
      : null;
  }
  return cliente;
}

async function usuarioActual(): Promise<string | null> {
  try {
    const claims = await getClaimsActuales();
    return (claims?.sub as string | undefined) ?? null;
  } catch {
    return null;
  }
}

/**
 * Anota un evento del negocio (caja abierta, venta cobrada…) a nombre del usuario con sesión.
 * Nunca rompe la acción que lo llama.
 */
export async function registrarEvento(evento: string, restauranteId: number | null, propiedades: Record<string, unknown> = {}) {
  const ph = posthogServidor();
  if (!ph) {
    return;
  }
  try {
    const distinctId = await usuarioActual();
    if (!distinctId) {
      return;
    }
    await ph.captureImmediate({
      distinctId,
      event: evento,
      properties: { ...propiedades, restaurante_id: restauranteId },
      groups: restauranteId ? { local: String(restauranteId) } : undefined,
    });
  } catch (e) {
    console.error('❌ [PostHog] evento', evento, e);
  }
}

export async function capturarErrorServidor(error: unknown, propiedades: Record<string, unknown>) {
  const ph = posthogServidor();
  if (!ph) {
    return;
  }
  try {
    await ph.captureExceptionImmediate(error, {
      distinctId: (await usuarioActual()) ?? undefined,
      properties: propiedades,
    });
  } catch (e) {
    console.error('❌ [PostHog] error', e);
  }
}
