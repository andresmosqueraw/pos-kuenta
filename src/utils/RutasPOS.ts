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
  return `/pos?tipo=mesa&id=${mesa.id}&numero=${mesa.numero_mesa}&restauranteId=${mesa.restaurante_id}`;
}

/** URL del POS de un domicilio. Debe ser idéntica al precargar y al navegar. */
export function urlPOSDomicilio(domicilio: DomicilioConRestaurantes) {
  return `/pos?tipo=domicilio&id=${domicilio.id}&clienteId=${domicilio.cliente_id}&restauranteId=${restauranteDeDomicilio(domicilio)}`;
}
