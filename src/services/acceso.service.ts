import type { RestauranteConRol, RolLocal } from '@/types/database';
import { cache } from 'react';
import { createClient, getClaimsActuales } from '@/libs/supabase/server';

/**
 * Locales a los que el usuario con sesión tiene acceso (tabla acceso_restaurante).
 * Un usuario sin filas en acceso_restaurante no ve ningún local.
 */
export const getRestaurantesPermitidos = cache(async (): Promise<RestauranteConRol[]> => {
  const claims = await getClaimsActuales();
  const userId = claims?.sub;
  if (!userId) {
    return [];
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from('acceso_restaurante')
    .select('rol, restaurante:restaurante_id (*)')
    .eq('user_id', userId);

  if (error) {
    console.error('❌ [getRestaurantesPermitidos] Error:', error);
    return [];
  }

  return (data ?? [])
    .map((fila) => {
      const restaurante = Array.isArray(fila.restaurante) ? fila.restaurante[0] : fila.restaurante;
      return restaurante ? { ...restaurante, rol: fila.rol as RolLocal } : null;
    })
    .filter((r): r is RestauranteConRol => r !== null)
    .sort((a, b) => a.id - b.id);
});

export async function tieneAccesoRestaurante(restauranteId: number): Promise<boolean> {
  if (!Number.isFinite(restauranteId)) {
    return false;
  }
  const restaurantes = await getRestaurantesPermitidos();
  return restaurantes.some(r => r.id === restauranteId);
}

export async function esAdminRestaurante(restauranteId: number): Promise<boolean> {
  if (!Number.isFinite(restauranteId)) {
    return false;
  }
  const restaurantes = await getRestaurantesPermitidos();
  return restaurantes.some(r => r.id === restauranteId && r.rol === 'admin');
}
