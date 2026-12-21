import { describe, expect, it } from 'vitest';
import { diaTrabajo, esDiaValido, estadoCaja, sumarDias } from './DiaTrabajo';

describe('diaTrabajo', () => {
  it('una venta a la 1 a. m. cuenta para la noche anterior', () => {
    expect(diaTrabajo(new Date('2026-12-21T01:00:00-05:00'))).toBe('2026-12-20');
  });

  it('desde las 5 a. m. empieza el día siguiente', () => {
    expect(diaTrabajo(new Date('2026-12-21T05:00:00-05:00'))).toBe('2026-12-21');
    expect(diaTrabajo(new Date('2026-12-21T04:59:00-05:00'))).toBe('2026-12-20');
  });
});

describe('estadoCaja', () => {
  const caja = { abierta_en: '2026-12-20T12:00:00-05:00', dia_trabajo: '2026-12-20' };

  it('la caja de hoy no está vencida', () => {
    expect(estadoCaja(caja, new Date('2026-12-20T18:00:00-05:00'))).toEqual({ vencida: false, larga: false, horasAbierta: 6 });
  });

  it('pasada la medianoche sigue siendo del mismo día de trabajo, pero avisa', () => {
    expect(estadoCaja(caja, new Date('2026-12-21T02:00:00-05:00'))).toEqual({ vencida: false, larga: true, horasAbierta: 14 });
  });

  it('al día siguiente queda vencida', () => {
    expect(estadoCaja(caja, new Date('2026-12-21T11:00:00-05:00')).vencida).toBe(true);
  });
});

describe('sumarDias', () => {
  it('cruza meses y años', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('valida el formato', () => {
    expect(esDiaValido('2026-12-20')).toBe(true);
    expect(esDiaValido('20-12-2026')).toBe(false);
    expect(esDiaValido(undefined)).toBe(false);
  });
});
