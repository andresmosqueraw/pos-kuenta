'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/libs/supabase/server';
import { mensajeErrorCaja } from '@/services/caja.service';

export type ResultadoPuesto = { ok: true } | { ok: false; error: string };

async function rpc(fn: string, params: Record<string, unknown>): Promise<ResultadoPuesto> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, params);
  if (error) {
    console.error(`❌ [${fn}]`, error);
    return { ok: false, error: mensajeErrorCaja(error.message) };
  }
  revalidatePath('/[locale]/dashboard', 'layout');
  revalidatePath('/[locale]/pos', 'layout');
  return { ok: true };
}

/** Nombre, zona y capacidad de un puesto (mesa, barra, para llevar, caja). Solo administradores. */
export async function guardarPuestoAction(mesaId: number, datos: { nombre: string; zona: string; capacidad: number | null }) {
  return rpc('editar_mesa', { p_mesa_id: mesaId, p_nombre: datos.nombre, p_zona: datos.zona, p_capacidad: datos.capacidad });
}

export async function agregarPuestosAction(restauranteId: number, cantidad: number, zona: string) {
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 50) {
    return { ok: false, error: 'Agrega de 1 a 50.' } as ResultadoPuesto;
  }
  return rpc('agregar_mesas', { p_restaurante_id: restauranteId, p_cantidad: cantidad, p_zona: zona.trim() || null });
}

export async function eliminarPuestoAction(mesaId: number) {
  return rpc('eliminar_mesa', { p_mesa_id: mesaId });
}
