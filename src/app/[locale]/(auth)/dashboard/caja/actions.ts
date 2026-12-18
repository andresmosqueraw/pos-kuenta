'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/libs/supabase/server';
import { tieneAccesoRestaurante } from '@/services/acceso.service';
import { mensajeErrorCaja } from '@/services/caja.service';
import { parsearPesos } from '@/utils/Moneda';

export type CajaActionState = {
  error?: string;
};

function revalidarDashboard() {
  revalidatePath('/[locale]/dashboard', 'layout');
  revalidatePath('/[locale]/pos', 'layout');
}

export async function abrirCajaAction(_prev: CajaActionState, formData: FormData): Promise<CajaActionState> {
  const restauranteId = Number(formData.get('restauranteId'));
  const montoInicial = parsearPesos(formData.get('montoInicial'));
  const notas = String(formData.get('notas') ?? '');

  if (montoInicial === null) {
    return { error: 'Escribe cuánto efectivo hay en la caja al abrir (puede ser 0).' };
  }
  if (!(await tieneAccesoRestaurante(restauranteId))) {
    return { error: 'No tienes acceso a este local.' };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('abrir_caja', {
    p_restaurante_id: restauranteId,
    p_monto_inicial: montoInicial,
    p_notas: notas,
  });

  if (error) {
    console.error('❌ [abrirCajaAction] Error:', error);
    return { error: mensajeErrorCaja(error.message) };
  }

  revalidarDashboard();
  return {};
}

export async function cerrarCajaAction(_prev: CajaActionState, formData: FormData): Promise<CajaActionState> {
  const cajaId = Number(formData.get('cajaId'));
  const efectivoContado = parsearPesos(formData.get('efectivoContado'));
  const notas = String(formData.get('notas') ?? '');

  if (efectivoContado === null) {
    return { error: 'Escribe cuánto efectivo contaste en la caja.' };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('cerrar_caja', {
    p_caja_id: cajaId,
    p_efectivo_contado: efectivoContado,
    p_notas: notas,
  });

  if (error) {
    console.error('❌ [cerrarCajaAction] Error:', error);
    return { error: mensajeErrorCaja(error.message) };
  }

  revalidarDashboard();
  return {};
}
