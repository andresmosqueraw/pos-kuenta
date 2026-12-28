import { createClient } from '@/libs/supabase/server';

export type ItemVenta = { nombre: string; cantidad: number; precio: number; subtotal: number };

export type VentaDelDia = {
  id: number;
  momento: string;
  total: number;
  metodo_pago: string;
  tipo: 'MESA' | 'DOMICILIO';
  mesa: number | null;
  zona: string | null;
  mesa_nombre: string | null;
  cliente: string | null;
  direccion: string | null;
  dinero_recibido: number | null;
  cambio_dado: number | null;
  caja_id: number | null;
  anulada_en: string | null;
  anulada_por: string | null;
  motivo_anulacion: string | null;
  items: ItemVenta[];
};

export type VentasDelDia = {
  resumen: {
    num_ventas: number;
    total: number;
    por_metodo: Record<string, number>;
    por_tipo: Record<string, { num: number; total: number }>;
    anuladas?: { num: number; total: number };
  };
  productos: { nombre: string; cantidad: number; total: number }[];
  ventas: VentaDelDia[];
};

/** Ventas de un día de trabajo (de 5 a. m. a 5 a. m., hora de Colombia). `dia` en formato YYYY-MM-DD. */
export async function getVentasDelDia(restauranteId: number, dia: string): Promise<VentasDelDia | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('ventas_del_dia', { p_restaurante_id: restauranteId, p_dia: dia });

  if (error || !data) {
    console.error('❌ [getVentasDelDia] Error:', error);
    return null;
  }
  return data as VentasDelDia;
}
