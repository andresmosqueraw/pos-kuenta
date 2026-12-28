'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/libs/supabase/server';
import { esAdminRestaurante } from '@/services/acceso.service';
import { fechaValida } from '@/utils/LecturaGastos';

export type Frecuencia = 'dia' | 'semana' | 'quincena' | 'mes';

export type DatosEmpleado = {
  id?: number;
  nombre: string;
  documento: string;
  cargo: string;
  telefono: string;
  pago: string;
  frecuencia: Frecuencia;
};

export type Resultado = { ok: true } | { ok: false; error: string };

const SIN_PERMISO: Resultado = { ok: false, error: 'Solo el administrador del local puede manejar la nómina.' };

function revalidar() {
  revalidatePath('/[locale]/dashboard/nomina', 'page');
  revalidatePath('/[locale]/dashboard/gastos', 'page');
  revalidatePath('/[locale]/dashboard/reportes', 'page');
}

/** Crea o edita un empleado. */
export async function guardarEmpleadoAction(restauranteId: number, datos: DatosEmpleado): Promise<Resultado> {
  if (!(await esAdminRestaurante(restauranteId))) {
    return SIN_PERMISO;
  }
  const nombre = datos.nombre.trim();
  if (!nombre || nombre.length > 120) {
    return { ok: false, error: 'Escribe el nombre del empleado.' };
  }
  const pago = datos.pago.replace(/\D/g, '');
  const fila = {
    restaurante_id: restauranteId,
    nombre,
    documento: datos.documento.replace(/[.\s]/g, '').trim() || null,
    cargo: datos.cargo.trim() || null,
    telefono: datos.telefono.trim() || null,
    pago: pago ? Number(pago) : null,
    frecuencia: datos.frecuencia,
    actualizado_en: new Date().toISOString(),
  };
  const supabase = await createClient();
  const { error } = datos.id
    ? await supabase.from('empleado').update(fila).eq('id', datos.id).eq('restaurante_id', restauranteId)
    : await supabase.from('empleado').insert(fila);
  if (error) {
    console.error('❌ [guardarEmpleadoAction]', error);
    return { ok: false, error: error.code === '23505' ? 'Ya hay un empleado con ese nombre.' : 'No se pudo guardar el empleado.' };
  }
  revalidar();
  return { ok: true };
}

/** Retirar (deja de aparecer en la lista de activos) o volver a activar. Los pagos se conservan. */
export async function cambiarActivoEmpleadoAction(restauranteId: number, id: number, activo: boolean): Promise<Resultado> {
  if (!(await esAdminRestaurante(restauranteId))) {
    return SIN_PERMISO;
  }
  const supabase = await createClient();
  const { error } = await supabase.from('empleado').update({ activo, actualizado_en: new Date().toISOString() }).eq('id', id).eq('restaurante_id', restauranteId);
  if (error) {
    console.error('❌ [cambiarActivoEmpleadoAction]', error);
    return { ok: false, error: 'No se pudo cambiar el empleado.' };
  }
  revalidar();
  return { ok: true };
}

/** Registra un pago de nómina. Queda como gasto del día, así cuenta en Gastos y Reportes. */
export async function pagarEmpleadoAction(
  restauranteId: number,
  pago: { empleadoId: number; dia: string; monto: number; detalle: string },
): Promise<Resultado> {
  if (!(await esAdminRestaurante(restauranteId))) {
    return SIN_PERMISO;
  }
  if (!fechaValida(pago.dia) || !Number.isFinite(pago.monto) || pago.monto <= 0) {
    return { ok: false, error: 'Escribe la fecha y el valor pagado.' };
  }
  const supabase = await createClient();
  const { data: empleado } = await supabase.from('empleado').select('nombre').eq('id', pago.empleadoId).eq('restaurante_id', restauranteId).single();
  if (!empleado) {
    return { ok: false, error: 'No se encontró el empleado.' };
  }
  const detalle = pago.detalle.trim();
  const { error } = await supabase.from('gasto').insert({
    restaurante_id: restauranteId,
    dia: pago.dia,
    concepto: detalle ? `Nómina · ${detalle}` : 'Nómina',
    monto: Math.round(pago.monto),
    proveedor: empleado.nombre,
    origen: 'nomina',
    categoria: 'nomina',
    empleado_id: pago.empleadoId,
  });
  if (error) {
    console.error('❌ [pagarEmpleadoAction]', error);
    return { ok: false, error: 'No se pudo guardar el pago.' };
  }
  revalidar();
  return { ok: true };
}

export async function eliminarPagoAction(restauranteId: number, gastoId: number): Promise<Resultado> {
  if (!(await esAdminRestaurante(restauranteId))) {
    return SIN_PERMISO;
  }
  const supabase = await createClient();
  const { error, count } = await supabase
    .from('gasto')
    .delete({ count: 'exact' })
    .eq('id', gastoId)
    .eq('restaurante_id', restauranteId)
    .eq('origen', 'nomina');
  if (error || !count) {
    console.error('❌ [eliminarPagoAction]', error);
    return { ok: false, error: 'No se pudo eliminar el pago.' };
  }
  revalidar();
  return { ok: true };
}
