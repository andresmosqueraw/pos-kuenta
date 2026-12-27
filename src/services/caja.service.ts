import type { CajaSesion, ResumenCaja } from '@/types/database';
import { createClient } from '@/libs/supabase/server';

export async function getCajaAbierta(restauranteId: number): Promise<CajaSesion | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('caja_sesion')
    .select('*')
    .eq('restaurante_id', restauranteId)
    .eq('estado', 'abierta')
    .maybeSingle();

  if (error) {
    console.error('❌ [getCajaAbierta] Error:', error);
    return null;
  }

  return data;
}

export async function getResumenCaja(cajaId: number): Promise<ResumenCaja | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .rpc('resumen_caja', { p_caja_id: cajaId })
    .single<ResumenCaja>();

  if (error || !data) {
    console.error('❌ [getResumenCaja] Error:', error);
    return null;
  }

  return {
    num_ventas: Number(data.num_ventas),
    total_ventas: Number(data.total_ventas),
    total_efectivo: Number(data.total_efectivo),
    totales_por_metodo: data.totales_por_metodo ?? {},
    efectivo_esperado: Number(data.efectivo_esperado),
  };
}

/** Base (efectivo inicial) de la última caja del local, para sugerirla al abrir. */
export async function getUltimaBase(restauranteId: number): Promise<number | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('caja_sesion')
    .select('monto_inicial')
    .eq('restaurante_id', restauranteId)
    .order('abierta_en', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? Number(data.monto_inicial) : null;
}

export async function getHistorialCajas(restauranteId: number, limite = 10): Promise<CajaSesion[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('caja_sesion')
    .select('*')
    .eq('restaurante_id', restauranteId)
    .eq('estado', 'cerrada')
    .order('cerrada_en', { ascending: false })
    .limit(limite);

  if (error) {
    console.error('❌ [getHistorialCajas] Error:', error);
    return [];
  }

  return data ?? [];
}

/** Traduce los errores de las funciones SQL (abrir_caja, cerrar_caja, trigger de venta) a un mensaje para el usuario. */
export function mensajeErrorCaja(message: string | undefined): string {
  const texto = message ?? '';
  const conocido = texto.match(/^(SIN_ACCESO|CAJA_CERRADA|CAJA_VENCIDA|CAJA_YA_ABIERTA|CAJA_YA_CERRADA|MONTO_INVALIDO|SUSCRIPCION_INACTIVA|DATO_INVALIDO|YA_ANULADA|FACTURADA): (.*)$/);
  if (conocido?.[2]) {
    return conocido[2].charAt(0).toUpperCase() + conocido[2].slice(1);
  }
  return 'No se pudo completar la operación de caja';
}
