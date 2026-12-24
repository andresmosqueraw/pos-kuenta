'use server';

import type { FilaInventario } from '@/utils/ImportarInventario';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/libs/supabase/server';
import { mensajeErrorCaja } from '@/services/caja.service';

export type ResultadoInventario = { error?: string; ok?: string; omitidos?: { nombre: string; motivo: string }[] };

function revalidar() {
  revalidatePath('/[locale]/dashboard/inventario', 'page');
  revalidatePath('/[locale]/pos', 'layout');
}

export async function ajustarExistenciaAction(
  restauranteId: number,
  productoId: number,
  stock: number | null,
  nota: string,
): Promise<ResultadoInventario> {
  if (stock !== null && (!Number.isFinite(stock) || stock < 0)) {
    return { error: 'Escribe una cantidad de 0 en adelante.' };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc('ajustar_inventario', {
    p_restaurante_id: restauranteId,
    p_producto_id: productoId,
    p_stock: stock,
    p_nota: nota.trim() || null,
  });
  if (error) {
    return { error: mensajeErrorCaja(error.message) };
  }
  revalidar();
  return { ok: stock === null ? 'Ya no lleva inventario' : 'Existencia guardada' };
}

export async function importarInventarioAction(restauranteId: number, filas: FilaInventario[]): Promise<ResultadoInventario> {
  const validas = filas
    .filter(f => f.stock !== null && f.stock >= 0 && f.coincidencia !== 'sin_precio')
    .map(f => ({ producto_id: f.productoId, nombre: f.nombre, precio: f.precio, stock: f.stock, costo: f.costo }));
  if (validas.length === 0) {
    return { error: 'No hay productos con cantidad para guardar.' };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('importar_inventario', { p_restaurante_id: restauranteId, p_filas: validas });
  if (error) {
    return { error: mensajeErrorCaja(error.message) };
  }
  revalidar();
  const r = data as { actualizados: number; creados: number; omitidos: { nombre: string; motivo: string }[] };
  const partes = [`${r.actualizados} ${r.actualizados === 1 ? 'producto actualizado' : 'productos actualizados'}`];
  if (r.creados > 0) {
    partes.push(`${r.creados} ${r.creados === 1 ? 'producto nuevo' : 'productos nuevos'}`);
  }
  return { ok: `Inventario guardado: ${partes.join(' y ')}.`, omitidos: r.omitidos };
}
