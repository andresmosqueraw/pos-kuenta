import { describe, expect, it } from 'vitest';
import { conHuellas, limpiarMovimientos, saltosDeSaldo } from './Transacciones';

describe('Transacciones', () => {
  it('descarta renglones sin fecha válida o sin valor', () => {
    const m = limpiarMovimientos([
      { fecha: '2026-12-01', hora: '9:05', descripcion: 'Recibí de Juan', valor: 15000, saldo: 15000 },
      { fecha: '01/12/2026', descripcion: 'x', valor: 1 },
      { fecha: '2026-12-01', descripcion: 'Saldo', valor: 0 },
      'basura',
    ]);

    expect(m).toHaveLength(1);
    expect(m[0]!.hora).toBe('09:05');
  });

  it('distingue dos movimientos idénticos del mismo día', () => {
    const base = { fecha: '2026-12-01', hora: null, descripcion: 'Recibí', contraparte: null, valor: 5000, saldo: null, referencia: null };
    const h = conHuellas([base, base]);

    expect(h[0]!.huella).not.toBe(h[1]!.huella);
    expect(conHuellas([base, base])[1]!.huella).toBe(h[1]!.huella);
  });

  it('marca donde el saldo no cuadra', () => {
    const m = (valor: number, saldo: number) => ({ fecha: '2026-12-01', hora: null, descripcion: 'x', contraparte: null, valor, saldo, referencia: null });

    expect(saltosDeSaldo([m(100, 100), m(50, 150), m(-20, 130)])).toEqual([]);
    expect(saltosDeSaldo([m(-20, 130), m(50, 150), m(100, 100)])).toEqual([]);
    expect(saltosDeSaldo([m(100, 100), m(50, 999)])).toEqual([1]);
  });
});
