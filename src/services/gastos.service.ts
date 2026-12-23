import { createClient } from '@/libs/supabase/server';

export type GastoGuardado = {
  id: number;
  dia: string;
  concepto: string;
  monto: number;
  cantidad: number | null;
  proveedor: string | null;
  origen: 'manual' | 'libreta' | 'factura';
};

export type CierreLibreta = {
  dia: string;
  gastos_anotados: number | null;
  efectivo: number | null;
  nequi: number | null;
  qr: number | null;
  daviplata: number | null;
  venta_total: number | null;
  desayunos: number | null;
  postres: number | null;
  personal: { rol: string; nombres: string[] }[];
};

/** Gastos y cierres de libreta de un mes (YYYY-MM) de un local. */
export async function getGastosDelMes(restauranteId: number, mes: string) {
  const desde = `${mes}-01`;
  const d = new Date(`${desde}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const hasta = d.toISOString().slice(0, 10);

  const supabase = await createClient();
  const [gastos, cierres] = await Promise.all([
    supabase
      .from('gasto')
      .select('id, dia, concepto, monto, cantidad, proveedor, origen')
      .eq('restaurante_id', restauranteId)
      .gte('dia', desde)
      .lt('dia', hasta)
      .order('dia', { ascending: false })
      .order('id', { ascending: true }),
    supabase
      .from('cierre_libreta')
      .select('dia, gastos_anotados, efectivo, nequi, qr, daviplata, venta_total, desayunos, postres, personal')
      .eq('restaurante_id', restauranteId)
      .gte('dia', desde)
      .lt('dia', hasta),
  ]);

  if (gastos.error) {
    console.error('❌ [getGastosDelMes] gastos:', gastos.error);
  }
  if (cierres.error) {
    console.error('❌ [getGastosDelMes] cierres:', cierres.error);
  }

  return {
    gastos: ((gastos.data ?? []) as GastoGuardado[]).map(g => ({ ...g, monto: Number(g.monto), cantidad: g.cantidad === null ? null : Number(g.cantidad) })),
    cierres: (cierres.data ?? []) as CierreLibreta[],
  };
}
