import type { RestauranteConRol } from '@/types/database';
import { createClient } from '@/libs/supabase/server';
import { getRestaurantesPermitidos } from '@/services/acceso.service';

/**
 * Locales permitidos para el usuario y el local elegido en la URL (?restauranteId=).
 * Si la URL pide un local sin permiso, se usa el primero permitido.
 */
export async function resolverLocalSeleccionado(restauranteIdParam: string | undefined) {
  const restaurantes = await getRestaurantesPermitidos();
  const pedido = restauranteIdParam ? Number.parseInt(restauranteIdParam, 10) : Number.NaN;
  const seleccionado: RestauranteConRol | undefined
    = restaurantes.find(r => r.id === pedido) ?? restaurantes[0];

  return { restaurantes, seleccionado };
}

export async function getEmailActual(): Promise<string | undefined> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.email as string | undefined;
}
