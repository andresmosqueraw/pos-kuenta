// Conexión directa con la DIAN ("software propio") para muchos locales, cada uno con su NIT.
//
// Flujo de cada documento, pensado para no perder ni duplicar números:
//   1. la base de datos entrega el siguiente número (reservar_numero_dian)
//   2. se arma y firma el XML con el certificado del local
//   3. se guarda en Storage y en documento_dian como "pendiente" ANTES de enviarlo
//   4. se envía con SendBillSync; la respuesta lo deja "aceptado" o "rechazado"
//   5. si la conexión se corta, queda "pendiente" y se reintenta EL MISMO documento
//      (primero se pregunta su estado por el CUFE; nunca se genera otro número)
//
// Solo corre en el servidor (runtime Node) con la clave secreta de Supabase.
import type { CertificateData, DianSendResponse, DianStatusResponse } from '@dian-kit/core';
import type { DocumentResult } from '@dian-kit/sdk-node';
import type { DatosFactura, DatosNotaCredito, Emisor } from './documentos';
import { Buffer } from 'node:buffer';
import { getStatus, getStatusZip, loadP12, sendBill, signXml } from '@dian-kit/core';
import { DianKit } from '@dian-kit/sdk-node';
import { zipSync } from 'fflate';
import { createAdminClient } from '@/libs/supabase/admin';
import { getBaseUrl } from '@/utils/Helpers';
import { armarAdjunto, respuestaDeAplicacion } from './adjunto';
import { descifrar } from './cifrado';
import { entradaFactura, entradaNotaCredito, faltantesEmisor, partyEmisor, urlConsultaDian } from './documentos';

const BUCKET = 'documentos-dian';
const TIMEOUT_MS = 20_000;

export type TipoDocumentoDian = 'factura' | 'nota_credito' | 'nota_debito';
export type Ambiente = 'pruebas' | 'produccion';

export type ConfigDian = {
  restauranteId: number;
  ambiente: Ambiente;
  emisor: Emisor;
  softwareId: string;
  testSetId: string | null;
  actualizadoEn: string;
};

type Numeracion = {
  id: number;
  prefijo: string;
  resolucion: string | null;
  desde: number;
  hasta: number;
  fecha_desde: string | null;
  fecha_hasta: string | null;
  clave_tecnica: string | null;
};

type Secretos = { certificado: CertificateData; p12: Buffer; clave: string; pin: string };

export type DocumentoDian = {
  id: number;
  restaurante_id: number;
  tipo: TipoDocumentoDian;
  ambiente: Ambiente;
  numero: string;
  cufe: string;
  estado: 'pendiente' | 'aceptado' | 'rechazado';
  xml_ruta: string;
  track_id: string | null;
  set_pruebas: boolean;
  intentos: number;
  cliente_correo: string | null;
  total: number | string;
  fecha_emision: string;
};

export type ResultadoEnvio = {
  documento: DocumentoDian;
  estado: 'aceptado' | 'pendiente' | 'rechazado';
  errores: string[];
};

export class ErrorDian extends Error {}

const admin = () => createAdminClient();

// ---------------------------------------------------------------------------
// Configuración y secretos del local
// ---------------------------------------------------------------------------

export async function configDian(restauranteId: number): Promise<ConfigDian | null> {
  const { data } = await admin()
    .from('facturacion_local')
    .select('proveedor, ambiente, emisor, software_id, test_set_id, actualizado_en')
    .eq('restaurante_id', restauranteId)
    .maybeSingle();
  if (!data || data.proveedor !== 'dian' || !data.software_id) {
    return null;
  }
  const emisor = data.emisor as Emisor;
  if (faltantesEmisor(emisor).length > 0) {
    return null;
  }
  return {
    restauranteId,
    ambiente: data.ambiente as Ambiente,
    emisor,
    softwareId: data.software_id,
    testSetId: data.test_set_id,
    actualizadoEn: data.actualizado_en,
  };
}

// Certificados descifrados en memoria mientras la función siga viva (máx. 100 locales)
const cacheSecretos = new Map<string, Secretos>();

async function secretos(cfg: ConfigDian): Promise<Secretos> {
  const llave = `${cfg.restauranteId}|${cfg.actualizadoEn}`;
  const guardado = cacheSecretos.get(llave);
  if (guardado) {
    return guardado;
  }
  const { data } = await admin()
    .from('facturacion_secreto')
    .select('certificado, certificado_clave, software_pin')
    .eq('restaurante_id', cfg.restauranteId)
    .maybeSingle();
  if (!data?.certificado || !data.certificado_clave || !data.software_pin) {
    throw new ErrorDian('Falta el certificado digital o el PIN del software de este local.');
  }
  const p12 = descifrar(data.certificado, cfg.restauranteId);
  const clave = descifrar(data.certificado_clave, cfg.restauranteId).toString('utf8');
  const pin = descifrar(data.software_pin, cfg.restauranteId).toString('utf8');
  const s = { certificado: loadP12(p12, clave), p12, clave, pin };
  if (cacheSecretos.size >= 100) {
    cacheSecretos.delete(cacheSecretos.keys().next().value!);
  }
  cacheSecretos.set(llave, s);
  return s;
}

async function numeracionActiva(restauranteId: number, tipo: TipoDocumentoDian, ambiente: Ambiente): Promise<Numeracion> {
  const { data } = await admin()
    .from('numeracion_dian')
    .select('id, prefijo, resolucion, desde, hasta, fecha_desde, fecha_hasta, clave_tecnica')
    .eq('restaurante_id', restauranteId)
    .eq('documento', tipo)
    .eq('ambiente', ambiente)
    .eq('activa', true)
    .maybeSingle();
  if (!data) {
    throw new ErrorDian(`Este local no tiene numeración de ${tipo === 'factura' ? 'facturas' : 'notas'} para ${ambiente === 'produccion' ? 'producción' : 'pruebas'}.`);
  }
  return data as Numeracion;
}

async function reservarNumero(restauranteId: number, tipo: TipoDocumentoDian, ambiente: Ambiente): Promise<{ numeracionId: number; numero: string }> {
  const { data, error } = await admin().rpc('reservar_numero_dian', { p_restaurante_id: restauranteId, p_documento: tipo, p_ambiente: ambiente });
  const fila = Array.isArray(data) ? data[0] : data;
  if (error || !fila) {
    throw new ErrorDian(error?.message.includes('SIN_NUMERACION')
      ? 'Se acabó o venció la numeración autorizada de este local. Pide una nueva resolución en la DIAN.'
      : `No se pudo reservar el número: ${error?.message ?? 'sin respuesta'}`);
  }
  return { numeracionId: fila.numeracion_id, numero: `${fila.prefijo}${fila.numero}` };
}

const fechaLocal = (d: string | null, respaldo: Date) => (d ? new Date(`${d}T00:00:00`) : respaldo);

function kit(cfg: ConfigDian, s: Secretos, n: Numeracion): DianKit {
  return new DianKit({
    certificate: s.p12,
    certificatePassword: s.clave,
    environment: cfg.ambiente === 'produccion' ? '1' : '2',
    supplier: partyEmisor(cfg.emisor),
    software: { id: cfg.softwareId, pin: s.pin, providerNit: cfg.emisor.nit, providerName: cfg.emisor.razonSocial },
    numbering: {
      authorizationNumber: n.resolucion ?? '',
      prefix: n.prefijo,
      startNumber: Number(n.desde),
      endNumber: Number(n.hasta),
      startDate: fechaLocal(n.fecha_desde, new Date(2019, 0, 1)),
      endDate: fechaLocal(n.fecha_hasta, new Date(2099, 0, 1)),
      technicalKey: n.clave_tecnica ?? undefined,
    },
    timeoutMs: TIMEOUT_MS,
  });
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

async function guardarArchivo(ruta: string, contenido: string | Uint8Array, tipo = 'application/xml') {
  const { error } = await admin().storage.from(BUCKET).upload(ruta, contenido, { contentType: tipo, upsert: true });
  if (error) {
    throw new ErrorDian(`No se pudo guardar ${ruta}: ${error.message}`);
  }
}

export async function leerArchivo(ruta: string): Promise<string> {
  const { data, error } = await admin().storage.from(BUCKET).download(ruta);
  if (error || !data) {
    throw new ErrorDian(`No se pudo leer ${ruta}`);
  }
  return data.text();
}

const carpeta = (d: { restaurante_id: number; ambiente: string; tipo: string; numero: string }) =>
  `${d.restaurante_id}/${d.ambiente}/${d.tipo}/${d.numero}`;

// ---------------------------------------------------------------------------
// Emisión
// ---------------------------------------------------------------------------

type Construir = (k: DianKit, numero: string) => Promise<DocumentResult>;

async function crearYEnviar(
  cfg: ConfigDian,
  tipo: TipoDocumentoDian,
  construir: Construir,
  extra: { total: number; correo?: string | null; setPruebas?: boolean },
): Promise<ResultadoEnvio> {
  const s = await secretos(cfg);
  const n = await numeracionActiva(cfg.restauranteId, tipo, cfg.ambiente);
  const { numeracionId, numero } = await reservarNumero(cfg.restauranteId, tipo, cfg.ambiente);
  const doc = await construir(kit(cfg, s, n), numero);

  const base = { restaurante_id: cfg.restauranteId, ambiente: cfg.ambiente, tipo, numero };
  const xmlRuta = `${carpeta(base)}.xml`;
  await guardarArchivo(xmlRuta, doc.signedXml);

  const { data: fila, error } = await admin()
    .from('documento_dian')
    .insert({
      ...base,
      numeracion_id: numeracionId,
      cufe: doc.uuid,
      fecha_emision: new Date().toISOString(),
      total: extra.total,
      cliente_correo: extra.correo ?? null,
      set_pruebas: extra.setPruebas ?? false,
      xml_ruta: xmlRuta,
    })
    .select('*')
    .single();
  if (error || !fila) {
    throw new ErrorDian(`No se pudo registrar el documento ${numero}: ${error?.message}`);
  }

  if (extra.setPruebas) {
    return enviarSetPruebas(cfg, s, fila as DocumentoDian, doc.signedXml);
  }
  return enviar(cfg, s, fila as DocumentoDian, doc.signedXml);
}

export async function emitirFacturaDian(cfg: ConfigDian, datos: Omit<DatosFactura, 'numero' | 'fecha'>, extra: { total: number; correo?: string | null }) {
  return crearYEnviar(cfg, 'factura', (k, numero) => k.createInvoice(entradaFactura({ ...datos, numero, fecha: new Date() }, cfg.emisor)), extra);
}

export async function emitirNotaCreditoDian(cfg: ConfigDian, datos: Omit<DatosNotaCredito, 'numero' | 'fecha'>, extra: { total: number; correo?: string | null }) {
  return crearYEnviar(cfg, 'nota_credito', (k, numero) => k.createCreditNote(entradaNotaCredito({ ...datos, numero, fecha: new Date() }, cfg.emisor)), extra);
}

// ---------------------------------------------------------------------------
// Envío, respuesta y reintentos
// ---------------------------------------------------------------------------

const textoErrores = (r: { errors: { code: string; description: string }[]; statusDescription: string }) =>
  r.errors.length > 0 ? r.errors.map(e => `${e.code}: ${e.description}`) : [r.statusDescription || 'Rechazado por la DIAN'];

/**
 * La DIAN contestó con un SOAP Fault de cliente (HTTP 500, s:Client): rechaza la
 * conexión misma (certificado no reconocido, NIT o software sin habilitar). No es
 * una caída: reintentar no sirve.
 */
export function rechazoDeConexion(e: unknown): string | null {
  const err = e as { name?: string; statusCode?: number; rawResponse?: string };
  if (err?.name === 'DianTransportError' && err.statusCode && /<(?:\w+:)?Value>(?:\w+:)?Client</.test(err.rawResponse ?? '')) {
    const razon = err.rawResponse?.match(/<(?:\w+:)?Text[^>]*>([^<]*)</)?.[1];
    return `La DIAN rechazó la conexión (revisa que el certificado sea del NIT del local y que el software esté registrado)${razon && !/did not specify/i.test(razon) ? `: ${razon}` : ''}.`;
  }
  return null;
}

/** "Documento procesado anteriormente" (regla 90): ya está en la DIAN. */
const yaProcesado = (r: DianSendResponse) => r.errors.some(e => /\b90\b/.test(e.code) || /procesad[oa] anteriormente/i.test(e.description));

async function marcarIntento(doc: DocumentoDian, cambios: Record<string, unknown>) {
  await admin()
    .from('documento_dian')
    .update({ intentos: doc.intentos + 1, ultimo_intento: new Date().toISOString(), ...cambios })
    .eq('id', doc.id);
}

async function aceptar(cfg: ConfigDian, s: Secretos, doc: DocumentoDian, firmado: string, soap: string): Promise<ResultadoEnvio> {
  const respuesta = respuestaDeAplicacion(soap);
  const cambios: Record<string, unknown> = { estado: 'aceptado', errores: null };
  if (respuesta) {
    const ruta = `${carpeta(doc)}-respuesta.xml`;
    await guardarArchivo(ruta, respuesta);
    cambios.respuesta_ruta = ruta;
    try {
      const { signedXml } = await signXml({
        xml: armarAdjunto(firmado, respuesta),
        certificate: s.certificado,
        signatureLocation: 'ext:UBLExtensions/ext:UBLExtension[1]/ext:ExtensionContent',
      });
      const rutaAdjunto = `${carpeta(doc)}-adjunto.xml`;
      await guardarArchivo(rutaAdjunto, signedXml);
      cambios.adjunto_ruta = rutaAdjunto;
    } catch (e) {
      console.error('❌ [dian] AttachedDocument', doc.numero, e);
    }
  }
  await marcarIntento(doc, cambios);
  await reflejarEstado(doc.id, 'aceptado', null);
  const aceptado = { ...doc, estado: 'aceptado' as const };
  if (!doc.set_pruebas) {
    await enviarCorreo(cfg, aceptado).catch(e => console.error('❌ [dian] correo', doc.numero, e));
  }
  return { documento: aceptado, estado: 'aceptado', errores: [] };
}

async function rechazar(doc: DocumentoDian, errores: string[]): Promise<ResultadoEnvio> {
  await marcarIntento(doc, { estado: 'rechazado', errores });
  await reflejarEstado(doc.id, 'rechazado', errores.join(' · '));
  return { documento: { ...doc, estado: 'rechazado' }, estado: 'rechazado', errores };
}

async function enviar(cfg: ConfigDian, s: Secretos, doc: DocumentoDian, firmado: string): Promise<ResultadoEnvio> {
  let r: DianSendResponse;
  try {
    r = await sendBill({
      signedXml: firmado,
      supplierNit: cfg.emisor.nit,
      documentNumber: doc.numero,
      auth: { certificate: s.certificado },
      environment: cfg.ambiente === 'produccion' ? '1' : '2',
      timeoutMs: TIMEOUT_MS,
    });
  } catch (e) {
    const rechazo = rechazoDeConexion(e);
    if (rechazo) {
      return rechazar(doc, [rechazo]);
    }
    // Sin respuesta: no se sabe si llegó. Queda pendiente y se consulta después por el CUFE.
    const mensaje = e instanceof Error ? e.message : String(e);
    await marcarIntento(doc, { errores: [`Sin respuesta de la DIAN: ${mensaje.slice(0, 300)}`] });
    return { documento: doc, estado: 'pendiente', errores: [mensaje] };
  }
  if (r.isValid) {
    return aceptar(cfg, s, doc, firmado, r.rawResponse);
  }
  if (yaProcesado(r)) {
    return consultarYResolver(cfg, s, doc, firmado);
  }
  return rechazar(doc, textoErrores(r));
}

/** Pregunta a la DIAN por el CUFE; si no lo conoce, reenvía el mismo XML. */
async function consultarYResolver(cfg: ConfigDian, s: Secretos, doc: DocumentoDian, firmado: string): Promise<ResultadoEnvio> {
  let estado: DianStatusResponse;
  try {
    estado = await getStatus({ trackId: doc.cufe, auth: { certificate: s.certificado }, environment: cfg.ambiente === 'produccion' ? '1' : '2', timeoutMs: TIMEOUT_MS });
  } catch (e) {
    const rechazo = rechazoDeConexion(e);
    if (rechazo) {
      return rechazar(doc, [rechazo]);
    }
    const mensaje = e instanceof Error ? e.message : String(e);
    await marcarIntento(doc, { errores: [`Sin respuesta de la DIAN: ${mensaje.slice(0, 300)}`] });
    return { documento: doc, estado: 'pendiente', errores: [mensaje] };
  }
  if (estado.isValid) {
    return aceptar(cfg, s, doc, firmado, estado.rawResponse);
  }
  // 66 / 90 / "no encontrado": la DIAN nunca lo recibió → se reenvía igual
  const noLoConoce = ['66', '90'].includes(estado.statusCode) || /no (?:se )?encontr/i.test(estado.statusDescription);
  if (noLoConoce) {
    return enviar(cfg, s, doc, firmado);
  }
  return rechazar(doc, textoErrores(estado));
}

/** Lleva el estado de la DIAN a la factura o nota de Kuenta que apunta a este documento. */
async function reflejarEstado(documentoId: number, estado: 'aceptado' | 'rechazado', error: string | null) {
  const db = admin();
  const cambios = estado === 'aceptado' ? { estado: 'emitida' } : { estado: 'error', error: `Rechazada por la DIAN: ${error ?? ''}`.slice(0, 1000) };
  await Promise.all([
    db.from('factura_electronica').update(cambios).eq('documento_dian_id', documentoId).eq('estado', 'pendiente'),
    db.from('nota_credito').update(cambios).eq('documento_dian_id', documentoId).eq('estado', 'pendiente'),
  ]);
}

/**
 * Reintenta los documentos pendientes (de un local o de todos), del más viejo al más nuevo.
 * Lo llaman el cron diario, el botón "Reintentar" y cada nueva factura del local.
 */
export async function procesarPendientes({ restauranteId, limite = 25 }: { restauranteId?: number; limite?: number } = {}) {
  let q = admin()
    .from('documento_dian')
    .select('*')
    .eq('estado', 'pendiente')
    .eq('set_pruebas', false)
    .or(`ultimo_intento.is.null,ultimo_intento.lt.${new Date(Date.now() - 60_000).toISOString()}`)
    .order('id')
    .limit(limite);
  if (restauranteId) {
    q = q.eq('restaurante_id', restauranteId);
  }
  const { data } = await q;
  const resumen = { aceptados: 0, rechazados: 0, pendientes: 0 };
  const configs = new Map<number, ConfigDian | null>();
  for (const doc of (data ?? []) as DocumentoDian[]) {
    if (!configs.has(doc.restaurante_id)) {
      configs.set(doc.restaurante_id, await configDian(doc.restaurante_id));
    }
    const cfg = configs.get(doc.restaurante_id);
    if (!cfg || cfg.ambiente !== doc.ambiente) {
      resumen.pendientes++;
      continue;
    }
    try {
      const r = await consultarYResolver(cfg, await secretos(cfg), doc, await leerArchivo(doc.xml_ruta));
      resumen[r.estado === 'aceptado' ? 'aceptados' : r.estado === 'rechazado' ? 'rechazados' : 'pendientes']++;
    } catch (e) {
      console.error('❌ [dian] reintento', doc.numero, e);
      resumen.pendientes++;
    }
  }
  return resumen;
}

// ---------------------------------------------------------------------------
// Set de pruebas (habilitación)
// ---------------------------------------------------------------------------

async function enviarSetPruebas(cfg: ConfigDian, s: Secretos, doc: DocumentoDian, firmado: string): Promise<ResultadoEnvio> {
  if (!cfg.testSetId) {
    throw new ErrorDian('Falta el TestSetId del portal de habilitación de la DIAN.');
  }
  try {
    const r = await sendBill({
      signedXml: firmado,
      supplierNit: cfg.emisor.nit,
      documentNumber: doc.numero,
      auth: { certificate: s.certificado },
      environment: '2',
      method: 'SendTestSetAsync',
      testSetId: cfg.testSetId,
      timeoutMs: TIMEOUT_MS,
    });
    const errores = r.trackId ? [] : textoErrores(r);
    await marcarIntento(doc, { track_id: r.trackId ?? null, errores: errores.length ? errores : null, ...(r.trackId ? {} : { estado: 'rechazado' }) });
    return { documento: { ...doc, track_id: r.trackId ?? null }, estado: r.trackId ? 'pendiente' : 'rechazado', errores };
  } catch (e) {
    const mensaje = rechazoDeConexion(e) ?? (e instanceof Error ? e.message : String(e));
    await marcarIntento(doc, { estado: 'rechazado', errores: [mensaje.slice(0, 500)] });
    return { documento: doc, estado: 'rechazado', errores: [mensaje] };
  }
}

/** Datos de ejemplo para el set de pruebas: ventas variadas con el impuesto del local. */
function ventaDePrueba(i: number, impuesto: DatosFactura['impuesto']): Omit<DatosFactura, 'numero' | 'fecha'> {
  const productos = [
    { nombre: 'Almuerzo ejecutivo', precio: 18000 },
    { nombre: 'Jugo natural', precio: 6500 },
    { nombre: 'Postre de la casa', precio: 7900 },
    { nombre: 'Bandeja paisa', precio: 32000 },
  ];
  const items = productos.slice(0, 1 + (i % productos.length)).map((p, n) => ({ productoId: null, nombre: p.nombre, cantidad: 1 + ((i + n) % 3), precioUnitario: p.precio }));
  return {
    cliente: i % 2 === 0
      ? { tipo: 'consumidor_final' }
      : { tipo: 'cliente', documento: '13', numero: `10${String(100000 + i)}`, nombre: `Cliente de prueba ${i}`, correo: undefined },
    items,
    impuesto,
    pagos: [{ metodo: i % 3 === 0 ? 'nequi' : 'efectivo', monto: items.reduce((s, x) => s + x.cantidad * x.precioUnitario, 0) }],
  };
}

/**
 * Envía el set de pruebas de la DIAN: facturas y notas crédito con la numeración
 * de pruebas (prefijo SETP y la clave técnica del portal). La DIAN los valida
 * aparte; el estado se consulta con estadoSetPruebas.
 */
export async function enviarSetDePruebas(cfg: ConfigDian, impuesto: DatosFactura['impuesto'], { facturas = 10, notasCredito = 2 } = {}) {
  if (cfg.ambiente !== 'pruebas') {
    throw new ErrorDian('El set de pruebas se envía con el local en ambiente de pruebas.');
  }
  const enviados: ResultadoEnvio[] = [];
  const emitidas: { numero: string; cufe: string; datos: Omit<DatosFactura, 'numero' | 'fecha'> }[] = [];
  for (let i = 0; i < facturas; i++) {
    const datos = ventaDePrueba(i, impuesto);
    const total = datos.pagos[0]!.monto;
    const r = await crearYEnviar(cfg, 'factura', (k, numero) => k.createInvoice(entradaFactura({ ...datos, numero, fecha: new Date() }, cfg.emisor)), { total, setPruebas: true });
    enviados.push(r);
    emitidas.push({ numero: r.documento.numero, cufe: r.documento.cufe, datos });
  }
  for (let i = 0; i < notasCredito && i < emitidas.length; i++) {
    const f = emitidas[i]!;
    const r = await crearYEnviar(cfg, 'nota_credito', (k, numero) => k.createCreditNote(entradaNotaCredito({
      numero,
      fecha: new Date(),
      factura: { numero: f.numero, cufe: f.cufe, fecha: new Date() },
      concepto: '2',
      motivo: 'Anulación de prueba',
      cliente: f.datos.cliente,
      items: f.datos.items,
      impuesto,
      metodoPago: f.datos.pagos[0]!.metodo,
    }, cfg.emisor)), { total: f.datos.pagos[0]!.monto, setPruebas: true });
    enviados.push(r);
  }
  return enviados.map(r => ({ numero: r.documento.numero, tipo: r.documento.tipo, estado: r.estado, errores: r.errores }));
}

/** Consulta en la DIAN los documentos del set que siguen pendientes. */
export async function estadoSetPruebas(cfg: ConfigDian) {
  const s = await secretos(cfg);
  const { data } = await admin()
    .from('documento_dian')
    .select('*')
    .eq('restaurante_id', cfg.restauranteId)
    .eq('set_pruebas', true)
    .order('id');
  const docs = (data ?? []) as DocumentoDian[];
  for (const doc of docs.filter(d => d.estado === 'pendiente' && d.track_id)) {
    try {
      const r = await getStatusZip({ trackId: doc.track_id!, auth: { certificate: s.certificado }, environment: '2', timeoutMs: TIMEOUT_MS });
      if (r.isValid) {
        await marcarIntento(doc, { estado: 'aceptado', errores: null });
        doc.estado = 'aceptado';
      } else if (r.statusCode && r.statusCode !== '98' && !/en proceso/i.test(r.statusDescription)) {
        await marcarIntento(doc, { estado: 'rechazado', errores: textoErrores(r) });
        doc.estado = 'rechazado';
      }
    } catch (e) {
      console.error('❌ [dian] estado set', doc.numero, e);
    }
  }
  const { data: final } = await admin()
    .from('documento_dian')
    .select('numero, tipo, estado, errores')
    .eq('restaurante_id', cfg.restauranteId)
    .eq('set_pruebas', true)
    .order('id');
  return final ?? [];
}

// ---------------------------------------------------------------------------
// Entrega al comprador
// ---------------------------------------------------------------------------

export const urlPublica = (cufe: string) => `${getBaseUrl()}/f/${cufe}`;
export const qrDian = (cufe: string, ambiente: Ambiente) => urlConsultaDian(cufe, ambiente === 'produccion');

/**
 * Envía por correo el ZIP con el AttachedDocument y el enlace a la representación gráfica.
 * Opcional: solo si hay RESEND_API_KEY y FACTURACION_CORREO_DE en el servidor.
 */
async function enviarCorreo(cfg: ConfigDian, doc: DocumentoDian) {
  const clave = process.env.RESEND_API_KEY;
  const de = process.env.FACTURACION_CORREO_DE;
  if (!clave || !de || !doc.cliente_correo) {
    return;
  }
  const { data } = await admin().from('documento_dian').select('adjunto_ruta').eq('id', doc.id).single();
  if (!data?.adjunto_ruta) {
    return;
  }
  const adjunto = await leerArchivo(data.adjunto_ruta);
  const nombre = `ad${cfg.emisor.nit.padStart(10, '0')}${doc.numero}`;
  const zip = zipSync({ [`${nombre}.xml`]: new TextEncoder().encode(adjunto) });
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${clave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: de,
      to: [doc.cliente_correo],
      // Asunto con el formato que pide la DIAN: NIT;Nombre;Número;Tipo;Nombre comercial
      subject: `${cfg.emisor.nit};${cfg.emisor.razonSocial};${doc.numero};${doc.tipo === 'factura' ? '01' : '91'};${cfg.emisor.nombreComercial || cfg.emisor.razonSocial}`,
      html: `<p>${cfg.emisor.nombreComercial || cfg.emisor.razonSocial} te envía ${doc.tipo === 'factura' ? 'la factura electrónica' : 'la nota crédito'} ${doc.numero}.</p><p><a href="${urlPublica(doc.cufe)}">Ver e imprimir</a></p>`,
      attachments: [{ filename: `${nombre}.zip`, content: Buffer.from(zip).toString('base64') }],
    }),
  });
  if (r.ok) {
    await admin().from('documento_dian').update({ correo_enviado_en: new Date().toISOString() }).eq('id', doc.id);
  } else {
    console.error('❌ [dian] correo', doc.numero, r.status, await r.text().catch(() => ''));
  }
}
