'use server';

import type { TipoDocumento } from '@/utils/FacturaElectronica';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/libs/supabase/server';
import { tieneAccesoRestaurante } from '@/services/acceso.service';
import { validarCliente } from '@/utils/FacturaElectronica';

export type DatosCliente = {
  id?: number;
  documento: TipoDocumento;
  numero: string;
  nombre: string;
  correo: string;
  direccion: string;
  telefono: string;
};

export type ResultadoCliente = { ok: true } | { ok: false; error: string };

/** Crea o edita un cliente del local (los que se usan para la factura electrónica). */
export async function guardarClienteAction(restauranteId: number, datos: DatosCliente): Promise<ResultadoCliente> {
  if (!(await tieneAccesoRestaurante(restauranteId))) {
    return { ok: false, error: 'No tienes acceso a este local.' };
  }
  const numero = datos.numero.replace(/[.\s-]/g, '').toUpperCase();
  const invalido = validarCliente({ tipo: 'cliente', documento: datos.documento, numero, nombre: datos.nombre, correo: datos.correo });
  if (invalido) {
    return { ok: false, error: invalido };
  }
  const fila = {
    restaurante_id: restauranteId,
    documento: datos.documento,
    numero,
    nombre: datos.nombre.trim(),
    correo: datos.correo.trim() || null,
    direccion: datos.direccion.trim() || null,
    telefono: datos.telefono.trim() || null,
    actualizado_en: new Date().toISOString(),
  };
  const supabase = await createClient();
  const { error } = datos.id
    ? await supabase.from('cliente_factura').update(fila).eq('id', datos.id).eq('restaurante_id', restauranteId)
    : await supabase.from('cliente_factura').insert(fila);
  if (error) {
    console.error('❌ [guardarClienteAction]', error);
    return { ok: false, error: error.code === '23505' ? 'Ya hay un cliente con ese documento.' : 'No se pudo guardar el cliente.' };
  }
  revalidatePath('/[locale]/dashboard/clientes', 'page');
  return { ok: true };
}

export async function eliminarClienteAction(restauranteId: number, id: number): Promise<ResultadoCliente> {
  if (!(await tieneAccesoRestaurante(restauranteId))) {
    return { ok: false, error: 'No tienes acceso a este local.' };
  }
  const supabase = await createClient();
  const { error } = await supabase.from('cliente_factura').delete().eq('id', id).eq('restaurante_id', restauranteId);
  if (error) {
    console.error('❌ [eliminarClienteAction]', error);
    return { ok: false, error: 'No se pudo eliminar el cliente.' };
  }
  revalidatePath('/[locale]/dashboard/clientes', 'page');
  return { ok: true };
}
