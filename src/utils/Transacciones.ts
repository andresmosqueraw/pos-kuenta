// Movimientos de cuentas bancarias: validación y huella para no repetirlos al importar.

export type MovimientoLeido = {
  fecha: string; // YYYY-MM-DD
  hora: string | null; // HH:MM
  descripcion: string;
  contraparte: string | null;
  valor: number; // positivo entra, negativo sale
  saldo: number | null;
  referencia: string | null;
};

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Limpia lo que devuelve la IA; descarta renglones sin fecha o sin valor. */
export function limpiarMovimientos(crudos: unknown): MovimientoLeido[] {
  if (!Array.isArray(crudos)) {
    return [];
  }
  const numero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
  const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : null);
  return crudos.flatMap((c) => {
    const m = c as Record<string, unknown>;
    const fecha = texto(m.fecha);
    const valor = numero(m.valor);
    if (!fecha || !FECHA.test(fecha) || valor === null || valor === 0) {
      return [];
    }
    const hora = texto(m.hora);
    return [{
      fecha,
      hora: hora && /^\d{1,2}:\d{2}/.test(hora) ? hora.slice(0, 5).padStart(5, '0') : null,
      descripcion: texto(m.descripcion) ?? 'Movimiento',
      contraparte: texto(m.contraparte),
      valor,
      saldo: numero(m.saldo),
      referencia: texto(m.referencia),
    }];
  });
}

/**
 * Huella de cada movimiento. Dos movimientos idénticos en el mismo extracto
 * (mismo día, valor y descripción, sin saldo) se distinguen por su orden.
 */
export function conHuellas<T extends MovimientoLeido>(movimientos: T[]): (T & { huella: string })[] {
  const vistas = new Map<string, number>();
  return movimientos.map((m) => {
    const base = [m.fecha, m.hora ?? '', m.valor.toFixed(2), m.saldo?.toFixed(2) ?? '', m.referencia ?? '', m.descripcion.toLowerCase().replace(/\s+/g, ' ')].join('|');
    const n = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, n);
    return { ...m, huella: n > 1 ? `${base}#${n}` : base };
  });
}

/**
 * Revisa que el saldo cuadre renglón a renglón (saldo anterior + valor = saldo).
 * Devuelve los índices que no cuadran, para marcarlos en la vista previa.
 */
export function saltosDeSaldo(movimientos: MovimientoLeido[]): number[] {
  const malos: number[] = [];
  for (let i = 1; i < movimientos.length; i++) {
    const a = movimientos[i - 1]!;
    const b = movimientos[i]!;
    if (a.saldo === null || b.saldo === null) {
      continue;
    }
    // El extracto puede ir del más viejo al más nuevo o al revés
    const haciaAdelante = Math.abs(a.saldo + b.valor - b.saldo) < 0.01;
    const haciaAtras = Math.abs(b.saldo + a.valor - a.saldo) < 0.01;
    if (!haciaAdelante && !haciaAtras) {
      malos.push(i);
    }
  }
  return malos;
}
