/** Relaciona los gastos (sobre todo los de la libreta) con proveedores y empleados por su nombre. */

/** Minúsculas, sin tildes ni signos: "Coca-Cola" y "coca cola" quedan iguales. */
export function normalizarNombre(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
}

const GENERICO = /^(?:emplead[ao]s?|turnos?|martes|lunes|miercoles|jueves|viernes|sabado|domingo|varios)$/;

/**
 * Nombre de la persona en un gasto de turno de la libreta: "T. Adriana" → "Adriana",
 * "Turno Patricia" → "Patricia". null si es un pago general ("T. Empleados", "Turnos").
 */
export function nombreEnTurno(concepto: string): string | null {
  const m = concepto.trim().match(/^(?:t\s*[.\-]\s*|t\s+|turnos?\s+|pago\s+)(\S.*)$/i);
  if (!m) {
    return null;
  }
  const nombre = m[1]!.trim();
  const primera = normalizarNombre(nombre).split(' ')[0] ?? '';
  if (!primera || primera.length < 3 || GENERICO.test(primera)) {
    return null;
  }
  return nombre;
}

/** El único elemento cuyo nombre empieza por las mismas palabras, o null si no hay o hay varios. */
function unicoQueEmpieza<T extends { nombre: string }>(buscado: string, lista: T[]): T | null {
  const palabras = normalizarNombre(buscado).split(' ').filter(Boolean);
  if (palabras.length === 0) {
    return null;
  }
  const exacto = lista.filter(x => normalizarNombre(x.nombre) === palabras.join(' '));
  if (exacto.length === 1) {
    return exacto[0]!;
  }
  const empiezan = lista.filter((x) => {
    const suyas = normalizarNombre(x.nombre).split(' ');
    return palabras.every((p, i) => suyas[i] === p);
  });
  return empiezan.length === 1 ? empiezan[0]! : null;
}

/** El empleado del gasto de turno "T. Adriana", si hay uno solo que se llame así. */
export function empleadoDeConcepto<T extends { nombre: string }>(concepto: string, empleados: T[]): T | null {
  const nombre = nombreEnTurno(concepto);
  return nombre ? unicoQueEmpieza(nombre, empleados) : null;
}

/** El proveedor de un gasto: el anotado, o el que coincide con el concepto ("Fama", "Salsamentaria" → "Salsamentaria García"). */
export function proveedorDeGasto<T extends { nombre: string }>(
  gasto: { proveedor: string | null; concepto: string },
  proveedores: T[],
): T | null {
  if (gasto.proveedor?.trim()) {
    return unicoQueEmpieza(gasto.proveedor, proveedores);
  }
  return unicoQueEmpieza(gasto.concepto, proveedores);
}
