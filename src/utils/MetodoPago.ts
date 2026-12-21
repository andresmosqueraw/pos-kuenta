export const nombresMetodoPago: Record<string, string> = {
  efectivo: 'Efectivo',
  nequi: 'Nequi / tarjeta',
};

export function nombreMetodoPago(metodo: string): string {
  return nombresMetodoPago[metodo] ?? metodo;
}
