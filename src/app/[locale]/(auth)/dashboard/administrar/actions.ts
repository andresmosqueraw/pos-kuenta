'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { crearSuscripcionMP, mercadoPagoConfigurado } from '@/libs/MercadoPago';
import { createAdminClient } from '@/libs/supabase/admin';
import { createClient } from '@/libs/supabase/server';
import { getRestaurantesPermitidos } from '@/services/acceso.service';
import { mensajeErrorCaja } from '@/services/caja.service';
import { getSuscripcion } from '@/services/suscripcion.service';
import { parsearPesos } from '@/utils/Moneda';

export type AdminState = { error?: string; ok?: string };

function revalidar() {
  revalidatePath('/[locale]/dashboard', 'layout');
  revalidatePath('/[locale]/pos', 'layout');
}

async function llamar(fn: string, params: Record<string, unknown>, ok: string): Promise<AdminState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, params);
  if (error) {
    console.error(`❌ [${fn}] Error:`, error);
    return { error: mensajeErrorCaja(error.message) };
  }
  revalidar();
  return { ok };
}

const id = (v: FormDataEntryValue | null) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const texto = (v: FormDataEntryValue | null) => String(v ?? '').trim();

export async function actualizarLocalAction(_prev: AdminState, f: FormData) {
  return llamar('actualizar_local', {
    p_restaurante_id: id(f.get('restauranteId')),
    p_nombre: texto(f.get('nombre')),
    p_direccion: texto(f.get('direccion')),
    p_telefono: texto(f.get('telefono')),
  }, 'Datos guardados');
}

export async function agregarMesasAction(_prev: AdminState, f: FormData) {
  const cantidad = Number(f.get('cantidad'));
  if (!Number.isInteger(cantidad) || cantidad < 1) {
    return { error: 'Escribe cuántas mesas agregar.' };
  }
  return llamar('agregar_mesas', { p_restaurante_id: id(f.get('restauranteId')), p_cantidad: cantidad, p_zona: texto(f.get('zona')) || null }, 'Mesas agregadas');
}

/** Le pone nombre propio a un puesto («Para llevar 1»); vacío lo deja como «Mesa N». */
export async function nombrarMesaAction(_prev: AdminState, f: FormData): Promise<AdminState> {
  const restauranteId = id(f.get('restauranteId'));
  const numero = Number(f.get('numero'));
  const nombre = texto(f.get('nombre'));
  if (!restauranteId || !Number.isInteger(numero) || numero < 1) {
    return { error: 'Escribe el número.' };
  }
  const supabase = await createClient();
  const { data: mesa } = await supabase.from('mesa').select('id').eq('restaurante_id', restauranteId).eq('numero_mesa', numero).maybeSingle();
  if (!mesa) {
    return { error: `No hay un puesto con el número ${numero}.` };
  }
  const { error } = await supabase.rpc('cambiar_nombre_mesa', { p_mesa_id: mesa.id, p_nombre: nombre || null });
  if (error) {
    console.error('❌ [nombrarMesaAction]', error);
    return { error: mensajeErrorCaja(error.message) };
  }
  revalidar();
  return { ok: nombre ? `El ${numero} ahora se llama «${nombre}»` : `El ${numero} vuelve a ser «Mesa ${numero}»` };
}

/** Pone en una zona (salón, terraza…) las mesas de la número «desde» a la «hasta». */
export async function asignarZonaAction(_prev: AdminState, f: FormData): Promise<AdminState> {
  const restauranteId = id(f.get('restauranteId'));
  const desde = Number(f.get('desde'));
  const hasta = Number(f.get('hasta'));
  const zona = texto(f.get('zona'));
  if (!restauranteId || !Number.isInteger(desde) || !Number.isInteger(hasta) || desde < 1 || hasta < desde) {
    return { error: 'Escribe de qué mesa a qué mesa.' };
  }
  const supabase = await createClient();
  const { data: mesas } = await supabase
    .from('mesa')
    .select('id')
    .eq('restaurante_id', restauranteId)
    .gte('numero_mesa', desde)
    .lte('numero_mesa', hasta);
  if (!mesas?.length) {
    return { error: 'No hay mesas con esos números.' };
  }
  for (const m of mesas) {
    const { error } = await supabase.rpc('cambiar_zona_mesa', { p_mesa_id: m.id, p_zona: zona || null });
    if (error) {
      console.error('❌ [asignarZonaAction]', error);
      return { error: mensajeErrorCaja(error.message) };
    }
  }
  revalidar();
  return { ok: zona ? `${mesas.length} mesas en «${zona}»` : `${mesas.length} mesas sin zona` };
}

export async function eliminarMesaAction(_prev: AdminState, f: FormData) {
  return llamar('eliminar_mesa', { p_mesa_id: id(f.get('mesaId')) }, 'Mesa eliminada');
}

export async function guardarCategoriaAction(_prev: AdminState, f: FormData) {
  const orden = Number(f.get('orden'));
  return llamar('guardar_categoria', {
    p_restaurante_id: id(f.get('restauranteId')),
    p_categoria_id: id(f.get('categoriaId')),
    p_nombre: texto(f.get('nombre')),
    p_orden: Number.isFinite(orden) && texto(f.get('orden')) !== '' ? Math.round(orden) : null,
    p_visible: f.get('visible') === 'on',
  }, 'Categoría guardada');
}

export async function guardarProductoAction(_prev: AdminState, f: FormData) {
  const precio = parsearPesos(f.get('precio'));
  if (precio === null) {
    return { error: 'Escribe el precio.' };
  }
  return llamar('guardar_producto', {
    p_restaurante_id: id(f.get('restauranteId')),
    p_producto_id: id(f.get('productoId')),
    p_nombre: texto(f.get('nombre')),
    p_precio: precio,
    p_categoria_id: id(f.get('categoriaId')),
    p_disponible: f.get('disponible') === 'on',
  }, 'Producto guardado');
}

export async function eliminarProductoAction(_prev: AdminState, f: FormData) {
  return llamar('quitar_producto', {
    p_restaurante_id: id(f.get('restauranteId')),
    p_producto_id: id(f.get('productoId')),
  }, 'Producto eliminado');
}

/** Guarda la foto ya subida al bucket "productos" (o la quita con null). */
export async function cambiarImagenProductoAction(restauranteId: number, productoId: number, url: string | null) {
  return llamar('cambiar_imagen_producto', {
    p_restaurante_id: restauranteId,
    p_producto_id: productoId,
    p_imagen_url: url,
  }, url ? 'Foto guardada' : 'Foto quitada');
}

export async function activarSuscripcionAction(_prev: AdminState, f: FormData): Promise<AdminState> {
  const restauranteId = id(f.get('restauranteId'));
  const payerEmail = texto(f.get('payerEmail')).toLowerCase();

  if (!mercadoPagoConfigurado()) {
    return { error: 'Los pagos todavía no están configurados. Escríbenos para activar tu local.' };
  }
  if (!/^[^\s@]+@[^\s@][^\s.@]*\.[^\s@]+$/.test(payerEmail)) {
    return { error: 'Escribe el correo de tu cuenta de Mercado Pago.' };
  }

  const local = (await getRestaurantesPermitidos()).find(r => r.id === restauranteId);
  if (!local || local.rol !== 'admin') {
    return { error: 'Solo el administrador del local puede activar la suscripción.' };
  }
  const suscripcion = await getSuscripcion(local.id);
  if (!suscripcion) {
    return { error: 'Este local no necesita suscripción.' };
  }
  if (suscripcion.estado === 'activa') {
    return { ok: 'La suscripción ya está activa.' };
  }

  const h = await headers();
  const origen = process.env.NEXT_PUBLIC_APP_URL
    || `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host')}`;

  let initPoint: string | undefined;
  try {
    const pre = await crearSuscripcionMP({
      restauranteId: local.id,
      nombreLocal: local.nombre,
      payerEmail,
      inicioCobro: suscripcion.prueba_hasta ? new Date(suscripcion.prueba_hasta) : undefined,
      backUrl: `${origen}/dashboard/administrar?restauranteId=${local.id}&mp=1`,
    });
    initPoint = pre.init_point;

    const { error } = await createAdminClient()
      .from('suscripcion')
      .update({ mp_preapproval_id: pre.id, mp_estado: pre.status, actualizado_en: new Date().toISOString() })
      .eq('restaurante_id', local.id);
    if (error) {
      throw error;
    }
  } catch (error) {
    console.error('❌ [activarSuscripcionAction]', error);
    return { error: 'Mercado Pago no aceptó la suscripción. Revisa el correo e inténtalo de nuevo.' };
  }

  if (!initPoint) {
    return { error: 'Mercado Pago no devolvió el enlace de pago. Inténtalo de nuevo.' };
  }
  redirect(initPoint);
}

// Impuesto incluido en los precios: "ninguno", "inc-8", "iva-19" o "iva-5"
const IMPUESTOS: Record<string, { codigo: '01' | '04' | null; tarifa: number }> = {
  'ninguno': { codigo: null, tarifa: 0 },
  'inc-8': { codigo: '04', tarifa: 8 },
  'iva-19': { codigo: '01', tarifa: 19 },
  'iva-5': { codigo: '01', tarifa: 5 },
};

export async function guardarImpuestoAction(_prev: AdminState, f: FormData) {
  const impuesto = IMPUESTOS[texto(f.get('impuesto'))];
  if (!impuesto) {
    return { error: 'Elige el impuesto del local.' };
  }
  return llamar('actualizar_impuesto_local', {
    p_restaurante_id: id(f.get('restauranteId')),
    p_codigo: impuesto.codigo,
    p_tarifa: impuesto.tarifa,
  }, 'Impuesto guardado');
}
