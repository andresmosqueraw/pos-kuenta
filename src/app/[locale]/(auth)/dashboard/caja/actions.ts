'use server';

import { revalidatePath } from 'next/cache';
import { registrarEvento } from '@/libs/PostHogServer';
import { createClient } from '@/libs/supabase/server';
import { tieneAccesoRestaurante } from '@/services/acceso.service';
import { mensajeErrorCaja } from '@/services/caja.service';

export type CajaActionState = {
  error?: string;
};

function revalidarDashboard() {
  revalidatePath('/[locale]/dashboard', 'layout');
  revalidatePath('/[locale]/pos', 'layout');
}

/** Abrir caja desde la ventana rápida (teclado táctil). */
export async function abrirCajaRapidaAction(restauranteId: number, montoInicial: number): Promise<CajaActionState> {
  if (!Number.isFinite(montoInicial) || montoInicial < 0) {
    return { error: 'Escribe con cuánto efectivo empieza la caja (puede ser 0).' };
  }
  if (!(await tieneAccesoRestaurante(restauranteId))) {
    return { error: 'No tienes acceso a este local.' };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('abrir_caja', {
    p_restaurante_id: restauranteId,
    p_monto_inicial: Math.round(montoInicial),
    p_notas: null,
  });

  if (error) {
    console.error('❌ [abrirCajaRapidaAction] Error:', error);
    return { error: mensajeErrorCaja(error.message) };
  }

  revalidarDashboard();
  await registrarEvento('caja abierta', restauranteId);
  return {};
}

/** Cerrar caja desde la ventana rápida (teclado táctil). */
export async function cerrarCajaRapidaAction(cajaId: number, efectivoContado: number, notas?: string): Promise<CajaActionState> {
  if (!Number.isFinite(efectivoContado) || efectivoContado < 0) {
    return { error: 'Escribe cuánto efectivo contaste en la caja.' };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('cerrar_caja', {
    p_caja_id: cajaId,
    p_efectivo_contado: Math.round(efectivoContado),
    p_notas: notas?.trim() || null,
  });

  if (error) {
    console.error('❌ [cerrarCajaRapidaAction] Error:', error);
    return { error: mensajeErrorCaja(error.message) };
  }

  revalidarDashboard();
  const { data: caja } = await supabase.from('caja').select('restaurante_id').eq('id', cajaId).maybeSingle();
  await registrarEvento('caja cerrada', caja?.restaurante_id ?? null);
  return {};
}
