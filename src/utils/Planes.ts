import { formatearPesos } from '@/utils/Moneda';

export type PlanLocal = 'mensual' | 'anual';

/** Precio por local en pesos y cada cuántos meses se cobra */
export const PLANES: Record<PlanLocal, { precio: number; meses: number; cada: string }> = {
  mensual: { precio: 100_000, meses: 1, cada: 'al mes' },
  anual: { precio: 1_000_000, meses: 12, cada: 'al año' },
};

export const AHORRO_ANUAL = PLANES.mensual.precio * 12 - PLANES.anual.precio;

export function esPlan(valor: unknown): valor is PlanLocal {
  return valor === 'mensual' || valor === 'anual';
}

/** «$ 100.000 al mes o $ 1.000.000 al año» */
export function textoPrecios(): string {
  return `${formatearPesos(PLANES.mensual.precio)} ${PLANES.mensual.cada} o ${formatearPesos(PLANES.anual.precio)} ${PLANES.anual.cada}`;
}
