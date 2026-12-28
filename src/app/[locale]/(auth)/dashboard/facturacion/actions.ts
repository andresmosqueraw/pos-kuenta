'use server';

import type { Emisor } from '@/libs/facturacion/dian/documentos';
import type { ImpuestoLocal } from '@/utils/FacturaElectronica';
import { Buffer } from 'node:buffer';
import { getNumberingRange, loadP12 } from '@dian-kit/core';
import { revalidatePath } from 'next/cache';
import { cifrar, llaveConfigurada } from '@/libs/facturacion/dian/cifrado';
import { configDian, enviarSetDePruebas, estadoSetPruebas, procesarPendientes } from '@/libs/facturacion/dian/conector';
import { digitoVerificacion } from '@/libs/facturacion/dian/documentos';
import { registrarEvento } from '@/libs/PostHogServer';
import { createAdminClient } from '@/libs/supabase/admin';
import { createClient } from '@/libs/supabase/server';

export type FacturacionState = { error?: string; ok?: string; detalle?: string[] };

const texto = (v: FormDataEntryValue | null) => String(v ?? '').trim();

/** Id del local si quien llama es su administrador; si no, null. */
async function localDelAdmin(f: FormData): Promise<number | null> {
  const id = Number(f.get('restauranteId'));
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }
  const supabase = await createClient();
  const { data } = await supabase.rpc('es_admin_restaurante', { p_restaurante_id: id });
  return data === true ? id : null;
}

const SIN_PERMISO: FacturacionState = { error: 'Solo el administrador del local puede cambiar la facturación.' };

function refrescar() {
  revalidatePath('/[locale]/dashboard/facturacion', 'page');
  revalidatePath('/[locale]/dashboard/administrar', 'page');
}

async function guardarLocal(restauranteId: number, cambios: Record<string, unknown>) {
  const { error } = await createAdminClient()
    .from('facturacion_local')
    .upsert({ restaurante_id: restauranteId, ...cambios, actualizado_en: new Date().toISOString() }, { onConflict: 'restaurante_id' });
  return error;
}

export async function guardarProveedorAction(_p: FacturacionState, f: FormData): Promise<FacturacionState> {
  const id = await localDelAdmin(f);
  if (!id) {
    return SIN_PERMISO;
  }
  const proveedor = texto(f.get('proveedor'));
  const ambiente = texto(f.get('ambiente'));
  if (!['factus', 'dian'].includes(proveedor) || !['pruebas', 'produccion'].includes(ambiente)) {
    return { error: 'Elige el proveedor y el ambiente.' };
  }
  if (proveedor === 'dian' && ambiente === 'produccion') {
    const { data } = await createAdminClient().from('facturacion_local').select('habilitado_en').eq('restaurante_id', id).maybeSingle();
    if (!data?.habilitado_en) {
      return { error: 'Primero pasa el set de pruebas y marca el local como habilitado por la DIAN.' };
    }
  }
  const error = await guardarLocal(id, { proveedor, ambiente });
  if (error) {
    return { error: error.message };
  }
  await registrarEvento('facturacion proveedor cambiado', id, { proveedor, ambiente });
  refrescar();
  return { ok: 'Guardado.' };
}

export async function guardarEmisorAction(_p: FacturacionState, f: FormData): Promise<FacturacionState> {
  const id = await localDelAdmin(f);
  if (!id) {
    return SIN_PERMISO;
  }
  const nit = texto(f.get('nit')).replace(/\D/g, '');
  if (nit.length < 5) {
    return { error: 'Escribe el NIT sin dígito de verificación, solo números.' };
  }
  const dv = texto(f.get('dv')) || digitoVerificacion(nit);
  if (dv !== digitoVerificacion(nit)) {
    return { error: `El dígito de verificación de ese NIT es ${digitoVerificacion(nit)}, no ${dv}.` };
  }
  const municipioCodigo = texto(f.get('municipioCodigo'));
  if (!/^\d{5}$/.test(municipioCodigo)) {
    return { error: 'El código de municipio (DIVIPOLA) tiene 5 dígitos, ej. 11001 Bogotá, 76001 Cali.' };
  }
  const emisor: Emisor = {
    nit,
    dv,
    tipoPersona: texto(f.get('tipoPersona')) === '1' ? '1' : '2',
    razonSocial: texto(f.get('razonSocial')),
    nombreComercial: texto(f.get('nombreComercial')) || undefined,
    responsabilidades: texto(f.get('responsabilidades')).split(/[;,\s]+/).filter(Boolean),
    tributo: (['01', '04', 'ZZ'].includes(texto(f.get('tributo'))) ? texto(f.get('tributo')) : 'ZZ') as Emisor['tributo'],
    direccion: texto(f.get('direccion')),
    municipioCodigo,
    municipio: texto(f.get('municipio')),
    departamento: texto(f.get('departamento')),
    correo: texto(f.get('correo')),
    telefono: texto(f.get('telefono')) || undefined,
  };
  if (!emisor.razonSocial || !emisor.direccion || !emisor.municipio || !emisor.departamento || !emisor.correo || emisor.responsabilidades.length === 0) {
    return { error: 'Completa todos los datos del RUT.' };
  }
  const softwareId = texto(f.get('softwareId'));
  const testSetId = texto(f.get('testSetId'));
  const error = await guardarLocal(id, { emisor, software_id: softwareId || null, test_set_id: testSetId || null });
  if (error) {
    return { error: error.message };
  }
  const pin = texto(f.get('pin'));
  if (pin) {
    if (!llaveConfigurada()) {
      return { error: 'Falta FACTURACION_LLAVE en el servidor; no se puede guardar el PIN.' };
    }
    const { error: e } = await createAdminClient()
      .from('facturacion_secreto')
      .upsert({ restaurante_id: id, software_pin: cifrar(pin, id), actualizado_en: new Date().toISOString() }, { onConflict: 'restaurante_id' });
    if (e) {
      return { error: e.message };
    }
  }
  refrescar();
  return { ok: 'Datos del emisor guardados.' };
}

export async function subirCertificadoAction(_p: FacturacionState, f: FormData): Promise<FacturacionState> {
  const id = await localDelAdmin(f);
  if (!id) {
    return SIN_PERMISO;
  }
  if (!llaveConfigurada()) {
    return { error: 'Falta FACTURACION_LLAVE en el servidor; no se puede guardar el certificado.' };
  }
  const archivo = f.get('certificado');
  const clave = String(f.get('clave') ?? '');
  if (!(archivo instanceof File) || archivo.size === 0) {
    return { error: 'Elige el archivo .p12 o .pfx del certificado.' };
  }
  if (archivo.size > 50_000) {
    return { error: 'Ese archivo es muy grande para ser un certificado .p12.' };
  }
  const p12 = Buffer.from(await archivo.arrayBuffer());
  let datos;
  try {
    datos = loadP12(p12, clave);
  } catch {
    return { error: 'No se pudo abrir el certificado: revisa la contraseña.' };
  }
  if (datos.notAfter.getTime() < Date.now()) {
    return { error: `Ese certificado venció el ${datos.notAfter.toLocaleDateString('es-CO')}.` };
  }
  const db = createAdminClient();
  const { error } = await db
    .from('facturacion_secreto')
    .upsert({ restaurante_id: id, certificado: cifrar(p12, id), certificado_clave: cifrar(clave, id), actualizado_en: new Date().toISOString() }, { onConflict: 'restaurante_id' });
  if (error) {
    return { error: error.message };
  }
  const e2 = await guardarLocal(id, { certificado_titular: datos.subjectName.slice(0, 300), certificado_vence: datos.notAfter.toISOString() });
  if (e2) {
    return { error: e2.message };
  }
  await registrarEvento('facturacion certificado subido', id);
  refrescar();
  return { ok: `Certificado guardado. Vence el ${datos.notAfter.toLocaleDateString('es-CO')}.` };
}

export async function guardarNumeracionAction(_p: FacturacionState, f: FormData): Promise<FacturacionState> {
  const id = await localDelAdmin(f);
  if (!id) {
    return SIN_PERMISO;
  }
  const documento = texto(f.get('documento'));
  const ambiente = texto(f.get('ambiente'));
  if (!['factura', 'nota_credito', 'nota_debito'].includes(documento) || !['pruebas', 'produccion'].includes(ambiente)) {
    return { error: 'Elige el documento y el ambiente.' };
  }
  const desde = Number(texto(f.get('desde')));
  const hasta = Number(texto(f.get('hasta')));
  const siguiente = texto(f.get('siguiente')) ? Number(texto(f.get('siguiente'))) : desde;
  if (!Number.isSafeInteger(desde) || !Number.isSafeInteger(hasta) || desde < 0 || hasta < desde || siguiente < desde || siguiente > hasta) {
    return { error: 'Revisa el rango: desde ≤ siguiente ≤ hasta.' };
  }
  const resolucion = texto(f.get('resolucion'));
  const claveTecnica = texto(f.get('claveTecnica'));
  if (documento === 'factura' && (!resolucion || !claveTecnica)) {
    return { error: 'La numeración de facturas necesita el número de resolución y la clave técnica.' };
  }
  const db = createAdminClient();
  await db.from('numeracion_dian').update({ activa: false }).eq('restaurante_id', id).eq('documento', documento).eq('ambiente', ambiente).eq('activa', true);
  const { error } = await db.from('numeracion_dian').insert({
    restaurante_id: id,
    documento,
    ambiente,
    prefijo: texto(f.get('prefijo')).toUpperCase(),
    resolucion: resolucion || null,
    desde,
    hasta,
    siguiente,
    fecha_desde: texto(f.get('fechaDesde')) || null,
    fecha_hasta: texto(f.get('fechaHasta')) || null,
    clave_tecnica: claveTecnica || null,
  });
  if (error) {
    return { error: error.message };
  }
  refrescar();
  return { ok: 'Numeración guardada; la anterior quedó inactiva.' };
}

async function impuestoDelLocal(id: number): Promise<ImpuestoLocal> {
  const { data } = await createAdminClient().from('restaurante').select('impuesto_codigo, impuesto_tarifa').eq('id', id).single();
  return { codigo: (data?.impuesto_codigo ?? null) as ImpuestoLocal['codigo'], tarifa: Number(data?.impuesto_tarifa ?? 0) };
}

export async function enviarSetPruebasAction(_p: FacturacionState, f: FormData): Promise<FacturacionState> {
  const id = await localDelAdmin(f);
  if (!id) {
    return SIN_PERMISO;
  }
  const cfg = await configDian(id);
  if (!cfg) {
    return { error: 'Completa los datos del emisor, el software y elige "DIAN directo" antes del set de pruebas.' };
  }
  try {
    const r = await enviarSetDePruebas(cfg, await impuestoDelLocal(id), {
      facturas: Math.min(Math.max(Number(f.get('facturas')) || 10, 1), 30),
      notasCredito: Math.min(Math.max(Number(f.get('notas')) || 2, 0), 10),
    });
    refrescar();
    const malos = r.filter(x => x.estado === 'rechazado');
    return malos.length
      ? { error: `${malos.length} de ${r.length} documentos no se pudieron enviar.`, detalle: malos.map(x => `${x.numero}: ${x.errores.join(' · ')}`) }
      : { ok: `${r.length} documentos enviados. Espera unos minutos y consulta el resultado.` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'No se pudo enviar el set de pruebas.' };
  }
}

export async function consultarSetPruebasAction(_p: FacturacionState, f: FormData): Promise<FacturacionState> {
  const id = await localDelAdmin(f);
  if (!id) {
    return SIN_PERMISO;
  }
  const cfg = await configDian(id);
  if (!cfg) {
    return { error: 'La configuración DIAN del local está incompleta.' };
  }
  try {
    const docs = await estadoSetPruebas(cfg);
    refrescar();
    const cuenta = (e: string) => docs.filter(d => d.estado === e).length;
    return {
      ok: `Aceptados ${cuenta('aceptado')} · pendientes ${cuenta('pendiente')} · rechazados ${cuenta('rechazado')}.`,
      detalle: docs.filter(d => d.estado === 'rechazado').map(d => `${d.numero}: ${((d.errores as string[] | null) ?? []).join(' · ')}`),
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'No se pudo consultar.' };
  }
}

export async function marcarHabilitadoAction(_p: FacturacionState, f: FormData): Promise<FacturacionState> {
  const id = await localDelAdmin(f);
  if (!id) {
    return SIN_PERMISO;
  }
  const habilitado = f.get('habilitado') === 'si';
  const error = await guardarLocal(id, { habilitado_en: habilitado ? new Date().toISOString() : null, ...(habilitado ? {} : { ambiente: 'pruebas' }) });
  if (error) {
    return { error: error.message };
  }
  await registrarEvento('facturacion habilitada dian', id, { habilitado });
  refrescar();
  return { ok: habilitado ? 'Marcado como habilitado. Ya puedes cargar la numeración de producción y pasar a producción.' : 'Quitado.' };
}

export async function reintentarPendientesAction(_p: FacturacionState, f: FormData): Promise<FacturacionState> {
  const id = await localDelAdmin(f);
  if (!id) {
    return SIN_PERMISO;
  }
  const r = await procesarPendientes({ restauranteId: id, limite: 50 });
  refrescar();
  return { ok: `Aceptados ${r.aceptados} · rechazados ${r.rechazados} · siguen pendientes ${r.pendientes}.` };
}

/** Rangos de numeración que la DIAN tiene asociados al software del local. */
export async function consultarRangosAction(_p: FacturacionState, f: FormData): Promise<FacturacionState> {
  const id = await localDelAdmin(f);
  if (!id) {
    return SIN_PERMISO;
  }
  const cfg = await configDian(id);
  if (!cfg) {
    return { error: 'La configuración DIAN del local está incompleta.' };
  }
  try {
    const { data } = await createAdminClient().from('facturacion_secreto').select('certificado, certificado_clave').eq('restaurante_id', id).single();
    const { descifrar } = await import('@/libs/facturacion/dian/cifrado');
    const cert = loadP12(descifrar(data!.certificado, id), descifrar(data!.certificado_clave, id).toString('utf8'));
    const r = await getNumberingRange({
      accountCode: cfg.emisor.nit,
      accountCodeT: cfg.emisor.nit,
      softwareCode: cfg.softwareId,
      auth: { certificate: cert },
      environment: cfg.ambiente === 'produccion' ? '1' : '2',
    });
    if (r.ranges.length === 0) {
      return { error: 'La DIAN no devolvió rangos para este software. Asocia el prefijo al software en el portal de la DIAN.' };
    }
    return {
      ok: `La DIAN tiene ${r.ranges.length} rango(s):`,
      detalle: r.ranges.map(x => `Resolución ${x.authorizationNumber} · prefijo ${x.prefix} · ${x.fromNumber}–${x.toNumber} · ${x.startDate} a ${x.endDate} · clave técnica ${x.technicalKey}`),
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'No se pudo consultar a la DIAN.' };
  }
}
