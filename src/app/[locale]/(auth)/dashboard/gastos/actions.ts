'use server';

import type { CategoriaGasto } from '@/utils/CategoriaGasto';
import type { CierreLeido, TurnoLeido } from '@/utils/LecturaGastos';
import { revalidatePath } from 'next/cache';
import { registrarEvento } from '@/libs/PostHogServer';
import { createClient } from '@/libs/supabase/server';
import { tieneAccesoRestaurante } from '@/services/acceso.service';
import { adivinarCategoria, esCategoria } from '@/utils/CategoriaGasto';
import { fechaValida } from '@/utils/LecturaGastos';

export type DiaParaGuardar = {
  dia: string;
  gastos: { concepto: string; monto: number; cantidad: number | null; categoria: CategoriaGasto; proveedor: string | null }[];
  cierre: (CierreLeido & { personal: TurnoLeido[]; notas?: string | null }) | null;
};

export type ResultadoGuardar = { error?: string; gastos?: number; dias?: number; reemplazados?: number };

function revalidar() {
  revalidatePath('/[locale]/dashboard/gastos', 'page');
}

/** Guarda lo revisado de un documento importado (libreta o factura). */
export async function guardarImportacionAction(
  restauranteId: number,
  tipo: 'libreta' | 'factura',
  archivo: string,
  paginas: number,
  dias: DiaParaGuardar[],
): Promise<ResultadoGuardar> {
  if (!(await tieneAccesoRestaurante(restauranteId))) {
    return { error: 'No tienes acceso a este local.' };
  }
  if (dias.some(d => !fechaValida(d.dia))) {
    return { error: 'Hay días sin fecha válida.' };
  }
  if (dias.some(d => d.gastos.some(g => !g.concepto.trim() || !Number.isFinite(g.monto) || g.monto < 0))) {
    return { error: 'Hay gastos sin concepto o sin valor.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('guardar_importacion_gastos', {
    p_restaurante_id: restauranteId,
    p_tipo: tipo,
    p_archivo: archivo,
    p_paginas: paginas,
    p_dias: dias,
  });
  if (error) {
    console.error('❌ [guardarImportacionAction]', error);
    return { error: 'No se pudo guardar. Inténtalo de nuevo.' };
  }
  revalidar();
  const r = data as { gastos: number; dias: number; reemplazados?: number };
  await registrarEvento(tipo === 'libreta' ? 'libreta importada' : 'factura de proveedor importada', restauranteId, { dias: r.dias, gastos: r.gastos });
  return { gastos: r.gastos, dias: r.dias, reemplazados: r.reemplazados ?? 0 };
}

export async function agregarGastoAction(
  restauranteId: number,
  gasto: { dia: string; concepto: string; monto: number; proveedor?: string; categoria?: CategoriaGasto },
): Promise<{ error?: string }> {
  if (!(await tieneAccesoRestaurante(restauranteId))) {
    return { error: 'No tienes acceso a este local.' };
  }
  if (!fechaValida(gasto.dia) || !gasto.concepto.trim() || !Number.isFinite(gasto.monto) || gasto.monto <= 0) {
    return { error: 'Escribe la fecha, qué se pagó y el valor.' };
  }
  const supabase = await createClient();
  const { error } = await supabase.from('gasto').insert({
    restaurante_id: restauranteId,
    dia: gasto.dia,
    concepto: gasto.concepto.trim(),
    monto: Math.round(gasto.monto),
    proveedor: gasto.proveedor?.trim() || null,
    origen: 'manual',
    categoria: esCategoria(gasto.categoria) ? gasto.categoria : adivinarCategoria(gasto.concepto),
  });
  if (error) {
    console.error('❌ [agregarGastoAction]', error);
    return { error: 'No se pudo guardar el gasto.' };
  }
  revalidar();
  return {};
}

export async function eliminarGastoAction(id: number): Promise<{ error?: string }> {
  const supabase = await createClient();
  // RLS solo deja borrar gastos de locales del usuario
  const { error, count } = await supabase.from('gasto').delete({ count: 'exact' }).eq('id', id);
  if (error || !count) {
    console.error('❌ [eliminarGastoAction]', error);
    return { error: 'No se pudo eliminar el gasto.' };
  }
  revalidar();
  return {};
}

export async function editarGastoAction(
  id: number,
  gasto: { dia: string; concepto: string; monto: number; cantidad: number | null; proveedor?: string; categoria?: CategoriaGasto },
): Promise<{ error?: string }> {
  if (!fechaValida(gasto.dia) || !gasto.concepto.trim() || !Number.isFinite(gasto.monto) || gasto.monto < 0) {
    return { error: 'Escribe la fecha, qué se pagó y el valor.' };
  }
  if (gasto.cantidad != null && (!Number.isFinite(gasto.cantidad) || gasto.cantidad <= 0)) {
    return { error: 'La cantidad debe ser mayor que cero.' };
  }
  const supabase = await createClient();
  // RLS solo deja editar gastos de locales del usuario
  const { error, count } = await supabase.from('gasto').update({
    dia: gasto.dia,
    concepto: gasto.concepto.trim(),
    monto: Math.round(gasto.monto),
    cantidad: gasto.cantidad,
    proveedor: gasto.proveedor?.trim() || null,
    ...(esCategoria(gasto.categoria) ? { categoria: gasto.categoria } : {}),
  }, { count: 'exact' }).eq('id', id);
  if (error || !count) {
    console.error('❌ [editarGastoAction]', error);
    return { error: 'No se pudo guardar el cambio.' };
  }
  revalidar();
  return {};
}
