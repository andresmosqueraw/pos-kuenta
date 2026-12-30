import type { CategoriaGasto } from '@/utils/CategoriaGasto';

export type ResumenMes = {
  vendido: number;
  /** Gastos del negocio, sin los personales del dueño */
  gastos: number;
  /** Lo que sacó el dueño para gastos personales */
  personales: number;
  /** Vendido menos gastos del negocio */
  quedo: number;
  /** Gastos del negocio por tipo, del mayor al menor (null = sin tipo) */
  porCategoria: { categoria: CategoriaGasto | null; monto: number }[];
  /** Días con ventas pero sin ningún gasto anotado: el resultado puede salir más alto que el real */
  diasSinGastos: number;
  /** Días con gastos pero sin ventas en la app: el resultado puede salir más bajo que el real */
  diasSinVentas: number;
};

/** Cuánto le quedó al local en un mes. Las ventas anuladas no suman. */
export function calcularResumenMes(
  ventas: { dia: string; total: number; anulada: boolean }[],
  gastos: { dia: string; monto: number; categoria: CategoriaGasto | null }[],
): ResumenMes {
  const validas = ventas.filter(v => !v.anulada);
  const delNegocio = gastos.filter(g => g.categoria !== 'personal');
  const sumar = (lista: { monto: number }[]) => lista.reduce((s, g) => s + Number(g.monto), 0);

  const porCategoria = new Map<CategoriaGasto | null, number>();
  for (const g of delNegocio) {
    porCategoria.set(g.categoria, (porCategoria.get(g.categoria) ?? 0) + Number(g.monto));
  }

  const conVentas = new Set(validas.map(v => v.dia));
  const conGastos = new Set(delNegocio.map(g => g.dia));
  const vendido = validas.reduce((s, v) => s + Number(v.total), 0);
  const totalGastos = sumar(delNegocio);

  return {
    vendido,
    gastos: totalGastos,
    personales: sumar(gastos.filter(g => g.categoria === 'personal')),
    quedo: vendido - totalGastos,
    porCategoria: [...porCategoria].map(([categoria, monto]) => ({ categoria, monto })).sort((a, b) => b.monto - a.monto),
    diasSinGastos: [...conVentas].filter(d => !conGastos.has(d)).length,
    diasSinVentas: [...conGastos].filter(d => !conVentas.has(d)).length,
  };
}
