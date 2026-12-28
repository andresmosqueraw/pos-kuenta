/**
 * Cómo se llama un puesto de venta. Si tiene nombre propio («Para llevar 1», «Caja 1», «Barra»)
 * se usa ese; si no, «Mesa N». Así lo que no es una mesa no aparece como mesa.
 */
export function nombreMesa(mesa: { numero_mesa?: number | string | null; nombre?: string | null }): string {
  const propio = mesa.nombre?.trim();
  if (propio) {
    return propio;
  }
  return mesa.numero_mesa !== null && mesa.numero_mesa !== undefined && mesa.numero_mesa !== '' ? `Mesa ${mesa.numero_mesa}` : 'Mesa';
}

/** Nombre con la zona, solo si aporta algo: «Mesa 3 · Salón», pero «Para llevar 1» a secas. */
export function nombreMesaConZona(mesa: { numero_mesa?: number | string | null; nombre?: string | null; zona?: string | null }): string {
  const nombre = nombreMesa(mesa);
  return !mesa.nombre?.trim() && mesa.zona ? `${nombre} · ${mesa.zona}` : nombre;
}
