import { createClient } from '@/libs/supabase/server';

export type ReporteAnual = {
  meses: { mes: number; ventas: number; total: number }[];
  categorias: { categoria: string; mes: number; cantidad: number; total: number }[];
};

/** Ventas de un año por mes y por categoría (sin las anuladas). */
export async function getReporteAnual(restauranteId: number, anio: number): Promise<ReporteAnual | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('reporte_ventas_anual', { p_restaurante_id: restauranteId, p_anio: anio });
  if (error || !data) {
    console.error('❌ [getReporteAnual]', error);
    return null;
  }
  return data as ReporteAnual;
}

export type VentaContable = {
  id: number;
  momento: string;
  dia: string;
  total: number;
  metodo_pago: string;
  anulada: boolean;
  motivo_anulacion: string | null;
  factura: string | null;
  nota_credito: string | null;
};

/** Ventas de un periodo [desde, hasta) para la contadora. */
export async function getVentasContables(restauranteId: number, desde: string, hasta: string): Promise<VentaContable[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('ventas_para_contabilidad', { p_restaurante_id: restauranteId, p_desde: desde, p_hasta: hasta });
  if (error) {
    console.error('❌ [getVentasContables]', error);
    return null;
  }
  return (data ?? []) as VentaContable[];
}
