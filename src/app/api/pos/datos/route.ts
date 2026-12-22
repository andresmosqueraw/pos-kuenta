import { NextResponse } from 'next/server';
import { createClient } from '@/libs/supabase/server';
import { getRestaurantesPermitidos } from '@/services/acceso.service';
import { getCajaAbierta } from '@/services/caja.service';
import { getMenuAdmin } from '@/services/menu-admin.service';
import { getCategoriasConSlug, getProductosByRestaurante } from '@/services/producto.service';
import { getResumenSuscripcion } from '@/services/suscripcion.service';
import { estadoCaja } from '@/utils/DiaTrabajo';

/**
 * Todo lo que el POS de un local necesita para pintarse, en una sola petición.
 * El navegador lo guarda y lo reutiliza: así abrir una mesa no espera al servidor.
 */
export async function GET(request: Request) {
  const restauranteId = Number(new URL(request.url).searchParams.get('restauranteId'));
  if (!Number.isFinite(restauranteId) || restauranteId <= 0) {
    return NextResponse.json({ error: 'restauranteId inválido' }, { status: 400 });
  }

  const permitidos = await getRestaurantesPermitidos();
  const local = permitidos.find(r => r.id === restauranteId);
  if (!local) {
    return NextResponse.json({ sinAcceso: true }, { status: 403 });
  }

  const supabase = await createClient();
  const [productos, categorias, caja, suscripcion, gestion, restaurante] = await Promise.all([
    getProductosByRestaurante(restauranteId),
    getCategoriasConSlug(restauranteId),
    getCajaAbierta(restauranteId),
    getResumenSuscripcion(restauranteId),
    local.rol === 'admin' ? getMenuAdmin(restauranteId) : Promise.resolve(null),
    supabase.from('restaurante').select('id, nombre, direccion, telefono, nit').eq('id', restauranteId).single(),
  ]);

  return NextResponse.json(
    {
      productos,
      categorias,
      cajaLista: !!caja && !estadoCaja(caja).vencida,
      suscripcionActiva: !suscripcion || suscripcion.activo,
      gestion: gestion ? { restauranteId, ...gestion } : null,
      restaurante: restaurante.data ?? null,
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
