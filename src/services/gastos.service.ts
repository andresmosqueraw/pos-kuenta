import type { CategoriaGasto } from '@/utils/CategoriaGasto';
import { createClient } from '@/libs/supabase/server';

export type GastoGuardado = {
  id: number;
  dia: string;
  concepto: string;
  monto: number;
  cantidad: number | null;
  proveedor: string | null;
  origen: 'manual' | 'libreta' | 'factura' | 'nomina';
  categoria: CategoriaGasto | null;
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
  /** Por qué el día no cuadra con lo anotado, si alguien lo explicó */
  notas: string | null;
};

const POR_PAGINA = 1000;

/** Gastos y cierres de libreta de un local entre dos fechas (desde incluida, hasta sin incluir). */
export async function getGastosEntre(restauranteId: number, desde: string, hasta: string) {
  const supabase = await createClient();

  // Supabase devuelve como mucho 1000 filas por consulta: un año puede tener varios miles de gastos
  let incompleto = false;
  const leerGastos = async () => {
    const todos: GastoGuardado[] = [];
    for (let pagina = 0; ; pagina++) {
      const { data, error } = await supabase
        .from('gasto')
        .select('id, dia, concepto, monto, cantidad, proveedor, origen, categoria')
        .eq('restaurante_id', restauranteId)
        .gte('dia', desde)
        .lt('dia', hasta)
        .order('dia', { ascending: false })
        .order('id', { ascending: true })
        .range(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA - 1);
      if (error) {
        console.error('❌ [getGastosEntre] gastos:', error);
        incompleto = true;
        break;
      }
      todos.push(...(data as GastoGuardado[]));
      if (data.length < POR_PAGINA) {
        break;
      }
    }
    return todos;
  };

  const [gastos, cierres] = await Promise.all([
    leerGastos(),
    supabase
      .from('cierre_libreta')
      .select('dia, gastos_anotados, efectivo, nequi, qr, daviplata, venta_total, desayunos, postres, personal, notas')
      .eq('restaurante_id', restauranteId)
      .gte('dia', desde)
      .lt('dia', hasta)
      .limit(1000),
  ]);
  if (cierres.error) {
    console.error('❌ [getGastosEntre] cierres:', cierres.error);
  }

  return {
    gastos: gastos.map(g => ({ ...g, monto: Number(g.monto), cantidad: g.cantidad === null ? null : Number(g.cantidad) })),
    cierres: (cierres.data ?? []) as CierreLibreta[],
    /** Falló la lectura de los gastos: faltan filas y no se deben sumar como si fueran todas */
    incompleto,
  };
}
