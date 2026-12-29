import { describe, expect, it } from 'vitest';
import { conHuellas, leerAviso, leerPesos, limpiarMovimientos, saltosDeSaldo } from './Transacciones';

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

describe('avisos del celular', () => {
  it('lee pesos en formato colombiano y gringo', () => {
    expect(leerPesos('$15.000')).toBe(15000);
    expect(leerPesos('$ 1.234.567,50')).toBe(1234567.5);
    expect(leerPesos('$15,000.00')).toBe(15000);
    expect(leerPesos('$ 0')).toBeNull();
  });

  it('reconoce plata que llega y quién la envía', () => {
    expect(leerAviso('Nequi', 'JUAN PEREZ te envió $25.000, ¡lo mejor!')).toEqual({ tipo: 'ingreso', valor: 25000, contraparte: 'JUAN PEREZ' });
    expect(leerAviso('¡Te llegó plata!', 'Recibiste $8.500 de Maria Lopez')).toEqual({ tipo: 'ingreso', valor: 8500, contraparte: 'Maria Lopez' });
    expect(leerAviso('Nequi', 'Recibiste $12.000 por Bre-B')).toMatchObject({ tipo: 'ingreso', valor: 12000, contraparte: null });
    expect(leerAviso('Nequi', 'Te enviaron $4.000')).toMatchObject({ tipo: 'ingreso', valor: 4000 });
  });

  it('ignora lo que sale de la cuenta y la publicidad', () => {
    expect(leerAviso('Nequi', 'Enviaste $10.000 a Pedro').tipo).toBe('otro');
    expect(leerAviso('Nequi', 'Pagaste $30.000 en Tienda')).toMatchObject({ tipo: 'otro' });
    expect(leerAviso('Nequi', 'Aprovecha el 2x1 este fin de semana').tipo).toBe('otro');
  });
});
