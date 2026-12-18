import type { Suscripcion } from '@/types/database';
import { createClient } from '@/libs/supabase/server';

export async function getSuscripcion(restauranteId: number): Promise<Suscripcion | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('suscripcion')
    .select('*')
    .eq('restaurante_id', restauranteId)
    .maybeSingle();
  if (error) {
    console.error('❌ [getSuscripcion] Error:', error);
    return null;
  }
  return data as Suscripcion | null;
}

export type ResumenSuscripcion = {
  /** Locales antiguos (sin fila de suscripción) no pagan */
  exento: boolean;
  activo: boolean;
  enPrueba: boolean;
  diasPrueba: number;
  suscripcion: Suscripcion | null;
};

const DIA = 24 * 60 * 60 * 1000;

/** Misma regla que la función local_activo() de la base de datos */
export function resumirSuscripcion(suscripcion: Suscripcion | null, ahora = Date.now()): ResumenSuscripcion {
  if (!suscripcion) {
    return { exento: true, activo: true, enPrueba: false, diasPrueba: 0, suscripcion };
  }
  const pruebaHasta = suscripcion.prueba_hasta ? Date.parse(suscripcion.prueba_hasta) : 0;
  const vigenteHasta = suscripcion.vigente_hasta ? Date.parse(suscripcion.vigente_hasta) : 0;
  const enPrueba = suscripcion.estado !== 'activa' && pruebaHasta > ahora;
  return {
    exento: false,
    activo: suscripcion.estado === 'activa' || pruebaHasta > ahora || vigenteHasta > ahora,
    enPrueba,
    diasPrueba: enPrueba ? Math.ceil((pruebaHasta - ahora) / DIA) : 0,
    suscripcion,
  };
}

export async function getResumenSuscripcion(restauranteId: number) {
  return resumirSuscripcion(await getSuscripcion(restauranteId));
}
