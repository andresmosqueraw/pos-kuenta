import { describe, expect, it } from 'vitest';
import { calcularResumenMes } from './ResumenMes';

const venta = (dia: string, total: number, anulada = false) => ({ dia, total, anulada });

describe('calcularResumenMes', () => {
  it('resta los gastos y no suma las ventas anuladas', () => {
    const r = calcularResumenMes(
      [venta('2026-12-01', 500_000), venta('2026-12-01', 90_000, true)],
      [{ dia: '2026-12-01', monto: 200_000, categoria: 'proveedor' }],
    );

    expect(r).toMatchObject({ vendido: 500_000, gastos: 200_000, quedo: 300_000 });
  });

  it('separa los gastos personales del dueño', () => {
    const r = calcularResumenMes(
      [venta('2026-12-01', 500_000)],
      [
        { dia: '2026-12-01', monto: 100_000, categoria: 'nomina' },
        { dia: '2026-12-01', monto: 50_000, categoria: 'personal' },
      ],
    );

    expect(r).toMatchObject({ gastos: 100_000, personales: 50_000, quedo: 400_000 });
  });

  it('ordena los tipos de gasto y junta los que no tienen tipo', () => {
    const r = calcularResumenMes([], [
      { dia: '2026-12-01', monto: 10, categoria: null },
      { dia: '2026-12-02', monto: 20, categoria: null },
      { dia: '2026-12-02', monto: 100, categoria: 'arriendo' },
    ]);

    expect(r.porCategoria).toEqual([{ categoria: 'arriendo', monto: 100 }, { categoria: null, monto: 30 }]);
    expect(r.quedo).toBe(-130);
  });

  it('cuenta los días incompletos', () => {
    const r = calcularResumenMes(
      [venta('2026-12-01', 1), venta('2026-12-02', 1), venta('2026-12-03', 1, true)],
      [{ dia: '2026-12-02', monto: 1, categoria: 'otro' }, { dia: '2026-12-03', monto: 1, categoria: 'otro' }],
    );

    expect(r).toMatchObject({ diasSinGastos: 1, diasSinVentas: 1 });
  });
});
