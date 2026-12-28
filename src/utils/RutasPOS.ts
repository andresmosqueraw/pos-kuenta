import type { DomicilioConRestaurantes } from '@/services/restaurante.service';
import type { Mesa } from '@/types/database';

/** Local del domicilio (el primero asociado; 1 si no tiene). */
export function restauranteDeDomicilio(domicilio: DomicilioConRestaurantes): number {
  return domicilio.restaurantes_ids && domicilio.restaurantes_ids.length > 0
    ? domicilio.restaurantes_ids[0]!
    : 1;
}

/** URL del POS de una mesa. Debe ser idéntica al precargar y al navegar. */
export function urlPOSMesa(mesa: Mesa) {
  const nombre = mesa.nombre?.trim() ? `&nombre=${encodeURIComponent(mesa.nombre.trim())}` : '';
  return `/pos?tipo=mesa&id=${mesa.id}&numero=${mesa.numero_mesa}${nombre}&restauranteId=${mesa.restaurante_id}`;
}

/** URL del POS de un domicilio. Debe ser idéntica al precargar y al navegar. */
export function urlPOSDomicilio(domicilio: DomicilioConRestaurantes) {
  return `/pos?tipo=domicilio&id=${domicilio.id}&clienteId=${domicilio.cliente_id}&restauranteId=${restauranteDeDomicilio(domicilio)}`;
}

type Enrutador = { prefetch: (href: string, opciones?: never) => void };

/**
 * Precarga la página completa (no solo su esqueleto) para que al tocar abra sin ir al servidor.
 * Next 16 acepta { kind: 'full' } en router.prefetch aunque su tipo público no lo muestre.
 */
export function precargarCompleta(router: Enrutador, href: string) {
  router.prefetch(href, { kind: 'full' } as never);
}
