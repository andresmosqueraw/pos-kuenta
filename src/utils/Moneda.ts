const formatoPesos = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

export function formatearPesos(valor: number | null | undefined): string {
  return formatoPesos.format(Number(valor ?? 0));
}

/** Acepta "150000", "150.000" o "$ 150.000" y devuelve 150000. Devuelve null si no hay dígitos. */
export function parsearPesos(texto: FormDataEntryValue | null): number | null {
  const digitos = String(texto ?? '').replace(/\D/g, '');
  return digitos ? Number(digitos) : null;
}

export function formatearFechaHora(iso: string | null | undefined): string {
  if (!iso) {
    return '—';
  }
  return new Date(iso).toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}
