'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/libs/supabase/server';
import { tieneAccesoRestaurante } from '@/services/acceso.service';

export type DatosProveedor = {
  id?: number;
  nombre: string;
  nit: string;
  telefono: string;
  correo: string;
  direccion: string;
  notas: string;
};

export type ResultadoProveedor = { ok: true } | { ok: false; error: string };

/** Crea o edita un proveedor del local. */
export async function guardarProveedorAction(restauranteId: number, datos: DatosProveedor): Promise<ResultadoProveedor> {
  if (!(await tieneAccesoRestaurante(restauranteId))) {
    return { ok: false, error: 'No tienes acceso a este local.' };
  }
  const nombre = datos.nombre.trim();
  if (!nombre || nombre.length > 120) {
    return { ok: false, error: 'Escribe el nombre del proveedor.' };
  }
  const fila = {
    restaurante_id: restauranteId,
    nombre,
    nit: datos.nit.replace(/[.\s]/g, '').trim() || null,
    telefono: datos.telefono.trim() || null,
    correo: datos.correo.trim() || null,
    direccion: datos.direccion.trim() || null,
    notas: datos.notas.trim() || null,
    actualizado_en: new Date().toISOString(),
  };
  const supabase = await createClient();
  const { error } = datos.id
    ? await supabase.from('proveedor').update(fila).eq('id', datos.id).eq('restaurante_id', restauranteId)
    : await supabase.from('proveedor').insert(fila);
  if (error) {
    console.error('❌ [guardarProveedorAction]', error);
    return { ok: false, error: error.code === '23505' ? 'Ya hay un proveedor con ese nombre.' : 'No se pudo guardar el proveedor.' };
  }
  revalidatePath('/[locale]/dashboard/proveedores', 'page');
  return { ok: true };
}

export async function eliminarProveedorAction(restauranteId: number, id: number): Promise<ResultadoProveedor> {
  if (!(await tieneAccesoRestaurante(restauranteId))) {
    return { ok: false, error: 'No tienes acceso a este local.' };
  }
  const supabase = await createClient();
  const { error } = await supabase.from('proveedor').delete().eq('id', id).eq('restaurante_id', restauranteId);
  if (error) {
    console.error('❌ [eliminarProveedorAction]', error);
    return { ok: false, error: 'No se pudo eliminar el proveedor.' };
  }
  revalidatePath('/[locale]/dashboard/proveedores', 'page');
  return { ok: true };
}
