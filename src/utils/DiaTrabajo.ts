import type { CajaSesion } from '@/types/database';

/** El día de trabajo termina a las 5 a. m. (hora de Colombia): igual que public.dia_trabajo() en la base de datos. */
const HORAS_CORTE = 5;
/** Desde cuántas horas abierta se avisa que conviene cerrar la caja. */
export const HORAS_AVISO_CAJA = 12;

export function diaTrabajo(momento: Date): string {
  return new Date(momento.getTime() - HORAS_CORTE * 3_600_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Bogota',
  });
}

export type EstadoCaja = {
  /** La caja es de un día de trabajo anterior: no se puede vender hasta cerrarla. */
  vencida: boolean;
  /** Lleva abierta más de HORAS_AVISO_CAJA horas. */
  larga: boolean;
  horasAbierta: number;
};

export function estadoCaja(caja: Pick<CajaSesion, 'abierta_en' | 'dia_trabajo'>, ahora = new Date()): EstadoCaja {
  const horasAbierta = Math.max(0, Math.floor((ahora.getTime() - new Date(caja.abierta_en).getTime()) / 3_600_000));
  return {
    vencida: caja.dia_trabajo < diaTrabajo(ahora),
    larga: horasAbierta >= HORAS_AVISO_CAJA,
    horasAbierta,
  };
}

/** Suma días a una fecha YYYY-MM-DD. */
export function sumarDias(dia: string, dias: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function esDiaValido(dia: string | undefined): dia is string {
  return !!dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) && !Number.isNaN(new Date(`${dia}T12:00:00Z`).getTime());
}
