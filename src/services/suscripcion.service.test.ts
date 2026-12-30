import type { Suscripcion } from '@/types/database';
import { describe, expect, it } from 'vitest';
import { resumirSuscripcion } from './suscripcion.service';

const ahora = Date.parse('2026-12-18T12:00:00Z');
const dia = 24 * 60 * 60 * 1000;
const base: Suscripcion = {
  restaurante_id: 4,
  user_id: 'u',
  estado: 'prueba',
  precio: 100000,
  prueba_hasta: null,
  vigente_hasta: null,
  mp_preapproval_id: null,
  mp_estado: null,
  creado_en: '',
  actualizado_en: '',
};

describe('resumirSuscripcion', () => {
  it('locales sin suscripción no pagan', () => {
    expect(resumirSuscripcion(null, ahora)).toMatchObject({ exento: true, activo: true });
  });

  it('cuenta los días de prueba', () => {
    const r = resumirSuscripcion({ ...base, prueba_hasta: new Date(ahora + 13.5 * dia).toISOString() }, ahora);

    expect(r).toMatchObject({ activo: true, enPrueba: true, diasPrueba: 14 });
  });

  it('prueba vencida sin pago bloquea el local', () => {
    const r = resumirSuscripcion({ ...base, prueba_hasta: new Date(ahora - dia).toISOString() }, ahora);

    expect(r).toMatchObject({ activo: false, enPrueba: false });
  });

  it('cancelada sigue activa hasta el fin del periodo pagado', () => {
    const vigente = resumirSuscripcion({ ...base, estado: 'cancelada', vigente_hasta: new Date(ahora + dia).toISOString() }, ahora);
    const vencida = resumirSuscripcion({ ...base, estado: 'cancelada', vigente_hasta: new Date(ahora - dia).toISOString() }, ahora);

    expect(vigente.activo).toBe(true);
    expect(vencida.activo).toBe(false);
  });

  it('activa siempre está activa', () => {
    expect(resumirSuscripcion({ ...base, estado: 'activa' }, ahora).activo).toBe(true);
  });
});
