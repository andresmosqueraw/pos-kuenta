import type { ClienteFactura, ImpuestoLocal, TipoDocumento } from '@/utils/FacturaElectronica';
import { emitirFactura, emitirNotaCredito, estadoFacturacion } from '@/libs/facturacion';
import { createClient } from '@/libs/supabase/server';
import { mensajeErrorCaja } from '@/services/caja.service';
import { validarCliente } from '@/utils/FacturaElectronica';

export type FacturaDeVenta = {
  venta_id: number;
  numero: string | null;
  cufe: string | null;
  url_publica: string | null;
  creado_en: string;
  /** La venta va dentro de una factura global del día */
  global?: boolean;
  /** pendiente: firmada, esperando la respuesta de la DIAN */
  estado?: 'emitida' | 'pendiente';
};

export type NotaCreditoDeVenta = {
  venta_id: number;
  numero: string | null;
  url_publica: string | null;
  creado_en: string;
};

export type ClienteGuardado = {
  id: number;
  documento: TipoDocumento;
  numero: string;
  nombre: string;
  correo: string | null;
  direccion: string | null;
  telefono: string | null;
};

export type ResultadoFactura = { ok: true; factura: FacturaDeVenta; prueba: boolean } | { ok: false; error: string };

type Supabase = Awaited<ReturnType<typeof createClient>>;

type FilaFactura = {
  id: number;
  venta_id: number | null;
  tipo: 'venta' | 'global';
  numero: string | null;
  cufe: string | null;
  url_publica: string | null;
  cliente: ClienteFactura;
  creado_en: string;
};

type Detalle = { producto_id: number | null; nombre_producto: string; cantidad: number; precio_unitario: number | string };

const COLUMNAS_FACTURA = 'id, venta_id, tipo, numero, cufe, url_publica, cliente, creado_en';
const VIGENTES = ['emitida', 'pendiente'];
const NO_CONECTADA = 'La facturación electrónica de este local todavía no está conectada.';

type LocalFactura = { impuesto_codigo: '01' | '04' | null; impuesto_tarifa: number | string; municipio_codigo: string };

async function datosLocal(supabase: Supabase, restauranteId: number) {
  const { data } = await supabase
    .from('restaurante')
    .select('impuesto_codigo, impuesto_tarifa, municipio_codigo')
    .eq('id', restauranteId)
    .maybeSingle();
  const local = data as LocalFactura | null;
  const impuesto: ImpuestoLocal = { codigo: local?.impuesto_codigo ?? null, tarifa: Number(local?.impuesto_tarifa ?? 0) };
  return { impuesto, municipio: local?.municipio_codigo ?? '11001' };
}

const itemsDe = (detalle: Detalle[]) =>
  detalle.map(d => ({ productoId: d.producto_id, nombre: d.nombre_producto, cantidad: d.cantidad, precioUnitario: Number(d.precio_unitario) }));

/** Facturas emitidas (propias o globales) de varias ventas, para la lista de Ventas. */
export async function getFacturasDeVentas(ventaIds: number[]): Promise<Record<number, FacturaDeVenta>> {
  if (ventaIds.length === 0) {
    return {};
  }
  const supabase = await createClient();
  const [propias, globales] = await Promise.all([
    supabase.from('factura_electronica').select('venta_id, numero, cufe, url_publica, creado_en, estado').in('estado', VIGENTES).in('venta_id', ventaIds),
    supabase.from('factura_global_venta').select('venta_id, factura:factura_id (numero, cufe, url_publica, creado_en, estado)').in('venta_id', ventaIds),
  ]);
  if (propias.error || globales.error) {
    console.error('❌ [getFacturasDeVentas]', propias.error ?? globales.error);
  }
  const resultado: Record<number, FacturaDeVenta> = {};
  for (const g of globales.data ?? []) {
    const f = (Array.isArray(g.factura) ? g.factura[0] : g.factura) as Omit<FacturaDeVenta, 'venta_id'> | null;
    if (f) {
      resultado[g.venta_id] = { ...f, venta_id: g.venta_id, global: true };
    }
  }
  for (const f of propias.data ?? []) {
    resultado[f.venta_id as number] = f as FacturaDeVenta;
  }
  return resultado;
}

/** Notas crédito emitidas de varias ventas. */
export async function getNotasDeVentas(ventaIds: number[]): Promise<Record<number, NotaCreditoDeVenta>> {
  if (ventaIds.length === 0) {
    return {};
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('nota_credito')
    .select('venta_id, numero, url_publica, creado_en')
    .in('estado', VIGENTES)
    .in('venta_id', ventaIds);
  if (error) {
    console.error('❌ [getNotasDeVentas]', error);
  }
  return Object.fromEntries((data ?? []).map(n => [n.venta_id, n as NotaCreditoDeVenta]));
}

/** Guarda (o actualiza) el cliente para no volver a escribir sus datos. */
async function guardarCliente(supabase: Supabase, restauranteId: number, cliente: ClienteFactura) {
  if (cliente.tipo !== 'cliente') {
    return;
  }
  const { error } = await supabase.from('cliente_factura').upsert({
    restaurante_id: restauranteId,
    documento: cliente.documento,
    numero: cliente.numero.trim().toUpperCase(),
    nombre: cliente.nombre.trim(),
    correo: cliente.correo?.trim() || null,
    direccion: cliente.direccion?.trim() || null,
    telefono: cliente.telefono?.trim() || null,
    actualizado_en: new Date().toISOString(),
  }, { onConflict: 'restaurante_id,documento,numero' });
  if (error) {
    console.error('❌ [guardarCliente]', error);
  }
}

/** Clientes guardados del local que coinciden con el número o el nombre. */
export async function buscarClientes(restauranteId: number, texto: string): Promise<ClienteGuardado[]> {
  const q = texto.trim().replace(/[%,()*]/g, '');
  const supabase = await createClient();
  let consulta = supabase
    .from('cliente_factura')
    .select('id, documento, numero, nombre, correo, direccion, telefono')
    .eq('restaurante_id', restauranteId)
    .order('actualizado_en', { ascending: false })
    .limit(8);
  if (q) {
    consulta = consulta.or(`numero.ilike.${q}%,nombre.ilike.%${q}%`);
  }
  const { data, error } = await consulta;
  if (error) {
    console.error('❌ [buscarClientes]', error);
    return [];
  }
  return (data ?? []) as ClienteGuardado[];
}

export async function facturarVenta(ventaId: number, cliente: ClienteFactura): Promise<ResultadoFactura> {
  const invalido = validarCliente(cliente);
  if (invalido) {
    return { ok: false, error: invalido };
  }
  const supabase = await createClient();

  // RLS: solo se ven las ventas de los locales a los que se tiene acceso
  const { data: venta } = await supabase
    .from('venta')
    .select('id, restaurante_id, total, metodo_pago, anulada_en, venta_detalle (producto_id, nombre_producto, cantidad, precio_unitario)')
    .eq('id', ventaId)
    .maybeSingle();
  if (!venta) {
    return { ok: false, error: 'No se encontró la venta.' };
  }
  if (venta.anulada_en) {
    return { ok: false, error: 'Esta venta está anulada.' };
  }

  const conexion = await estadoFacturacion(venta.restaurante_id);
  const previa = (await getFacturasDeVentas([ventaId]))[ventaId];
  if (previa) {
    return { ok: true, factura: previa, prueba: conexion.prueba };
  }

  if (!conexion.conectada) {
    return { ok: false, error: NO_CONECTADA };
  }

  const { impuesto, municipio } = await datosLocal(supabase, venta.restaurante_id);
  const detalle = (venta.venta_detalle ?? []) as Detalle[];
  if (detalle.length === 0) {
    return { ok: false, error: 'La venta no tiene productos para facturar.' };
  }

  const items = itemsDe(detalle);
  await guardarCliente(supabase, venta.restaurante_id, cliente);

  try {
    const emitida = await emitirFactura(venta.restaurante_id, {
      // Único por intento: si uno falla, el siguiente no choca con el anterior en Factus
      referencia: `V${ventaId}-${Date.now().toString(36)}`,
      cliente,
      impuesto,
      pagos: [{ metodo: venta.metodo_pago, monto: items.reduce((s, i) => s + i.cantidad * i.precioUnitario, 0) }],
      municipio,
      items,
      total: Number(venta.total),
    });
    const { data: guardada, error } = await supabase
      .from('factura_electronica')
      .insert({
        venta_id: ventaId,
        restaurante_id: venta.restaurante_id,
        tipo: 'venta',
        estado: emitida.estado,
        proveedor: emitida.proveedor,
        documento_dian_id: emitida.documentoDianId,
        numero: emitida.numero,
        cufe: emitida.cufe,
        url_publica: emitida.urlPublica,
        qr: emitida.qr,
        cliente,
        total: venta.total, // lo cobrado; Factus da el total sin el redondeo de centavos
      })
      .select('venta_id, numero, cufe, url_publica, creado_en, estado')
      .single();
    if (error) {
      console.error('❌ [facturarVenta] guardar', error);
      // La DIAN ya la tiene: se muestra aunque no se haya podido guardar aquí
      return { ok: true, prueba: conexion.prueba, factura: { venta_id: ventaId, numero: emitida.numero, cufe: emitida.cufe, url_publica: emitida.urlPublica, creado_en: new Date().toISOString(), estado: emitida.estado } };
    }
    return { ok: true, factura: guardada as FacturaDeVenta, prueba: conexion.prueba };
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : 'No se pudo emitir la factura.';
    await supabase.from('factura_electronica').insert({
      venta_id: ventaId,
      restaurante_id: venta.restaurante_id,
      tipo: 'venta',
      estado: 'error',
      proveedor: conexion.proveedor,
      cliente,
      total: venta.total,
      error: mensaje,
    });
    return { ok: false, error: mensaje };
  }
}

export type ResumenFacturaGlobal = {
  ventas: number[];
  total: number;
  por_metodo: Record<string, number>;
  items: { producto_id: number | null; nombre: string; precio: number; cantidad: number }[];
};

/** Ventas del día que todavía no tienen factura (ni están anuladas). */
export async function getPendientesFacturaGlobal(restauranteId: number, dia: string): Promise<ResumenFacturaGlobal | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('ventas_para_factura_global', { p_restaurante_id: restauranteId, p_dia: dia });
  if (error || !data) {
    console.error('❌ [getPendientesFacturaGlobal]', error);
    return null;
  }
  return data as ResumenFacturaGlobal;
}

export type ResultadoFacturaGlobal
  = | { ok: true; numero: string; url_publica: string | null; ventas: number; total: number; prueba: boolean; pendiente: boolean }
    | { ok: false; error: string };

/** Una sola factura a consumidor final con todas las ventas del día que no se facturaron. */
export async function facturaGlobalDelDia(restauranteId: number, dia: string): Promise<ResultadoFacturaGlobal> {
  const conexion = await estadoFacturacion(restauranteId);
  if (!conexion.conectada) {
    return { ok: false, error: NO_CONECTADA };
  }
  const pendientes = await getPendientesFacturaGlobal(restauranteId, dia);
  if (!pendientes) {
    return { ok: false, error: 'No se pudieron cargar las ventas del día.' };
  }
  if (pendientes.ventas.length === 0) {
    return { ok: false, error: 'Todas las ventas de este día ya tienen factura.' };
  }

  const supabase = await createClient();
  const { impuesto, municipio } = await datosLocal(supabase, restauranteId);
  const cliente: ClienteFactura = { tipo: 'consumidor_final' };
  let emitida;
  try {
    emitida = await emitirFactura(restauranteId, {
      referencia: `G${restauranteId}-${dia}-${Date.now().toString(36)}`,
      cliente,
      impuesto,
      pagos: Object.entries(pendientes.por_metodo).map(([metodo, monto]) => ({ metodo, monto: Number(monto) })),
      municipio,
      observacion: `Ventas del día ${dia} (${pendientes.ventas.length} ventas)`,
      items: pendientes.items.map(i => ({ productoId: i.producto_id, nombre: i.nombre, cantidad: Number(i.cantidad), precioUnitario: Number(i.precio) })),
      total: Number(pendientes.total),
    });
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : 'No se pudo emitir la factura.';
    await supabase.from('factura_electronica').insert({ restaurante_id: restauranteId, tipo: 'global', dia, estado: 'error', proveedor: conexion.proveedor, cliente, total: pendientes.total, error: mensaje });
    return { ok: false, error: mensaje };
  }

  const { data: guardada, error } = await supabase
    .from('factura_electronica')
    .insert({
      restaurante_id: restauranteId,
      tipo: 'global',
      dia,
      estado: emitida.estado,
      proveedor: emitida.proveedor,
      documento_dian_id: emitida.documentoDianId,
      numero: emitida.numero,
      cufe: emitida.cufe,
      url_publica: emitida.urlPublica,
      qr: emitida.qr,
      cliente,
      total: pendientes.total,
    })
    .select('id')
    .single();
  if (error || !guardada) {
    console.error('❌ [facturaGlobalDelDia] guardar', error);
  } else {
    const { error: errorVentas } = await supabase
      .from('factura_global_venta')
      .insert(pendientes.ventas.map(v => ({ factura_id: guardada.id, venta_id: v })));
    if (errorVentas) {
      console.error('❌ [facturaGlobalDelDia] ventas', errorVentas);
    }
  }
  return { ok: true, numero: emitida.numero, url_publica: emitida.urlPublica, ventas: pendientes.ventas.length, total: Number(pendientes.total), prueba: conexion.prueba, pendiente: emitida.estado === 'pendiente' };
}

async function facturaQueCubre(supabase: Supabase, ventaId: number): Promise<FilaFactura | null> {
  const { data: propia } = await supabase
    .from('factura_electronica')
    .select(COLUMNAS_FACTURA)
    .eq('venta_id', ventaId)
    .in('estado', VIGENTES)
    .maybeSingle();
  if (propia) {
    return propia as FilaFactura;
  }
  const { data: enlace } = await supabase
    .from('factura_global_venta')
    .select(`factura:factura_id (${COLUMNAS_FACTURA})`)
    .eq('venta_id', ventaId)
    .maybeSingle();
  const f = enlace ? (Array.isArray(enlace.factura) ? enlace.factura[0] : enlace.factura) : null;
  return (f as unknown as FilaFactura | null) ?? null;
}

export type ResultadoAnular = { ok: true; notaCredito: string | null; prueba: boolean } | { ok: false; error: string };

/**
 * Anula una venta. Si tiene factura electrónica, primero envía la nota crédito
 * a la DIAN (completa si la factura era solo de esta venta; parcial, con sus
 * productos, si iba dentro de una factura global).
 */
export async function anularVenta(ventaId: number, motivo: string): Promise<ResultadoAnular> {
  const motivoLimpio = motivo.trim();
  if (motivoLimpio.length < 3) {
    return { ok: false, error: 'Escribe el motivo de la anulación.' };
  }
  const supabase = await createClient();
  const { data: venta } = await supabase
    .from('venta')
    .select('id, restaurante_id, total, metodo_pago, anulada_en, caja_sesion_id, venta_detalle (producto_id, nombre_producto, cantidad, precio_unitario)')
    .eq('id', ventaId)
    .maybeSingle();
  if (!venta) {
    return { ok: false, error: 'No se encontró la venta.' };
  }
  if (venta.anulada_en) {
    return { ok: false, error: 'Esta venta ya estaba anulada.' };
  }

  // Se revisa antes de ir a la DIAN, para no dejar una nota crédito de una venta que no se puede anular
  const { data: caja } = venta.caja_sesion_id
    ? await supabase.from('caja_sesion').select('estado').eq('id', venta.caja_sesion_id).maybeSingle()
    : { data: null };
  if (caja?.estado !== 'abierta') {
    const { data: esAdmin } = await supabase.rpc('es_admin_restaurante', { p_restaurante_id: venta.restaurante_id });
    if (!esAdmin) {
      return { ok: false, error: 'La caja de esta venta ya se cerró; solo el administrador puede anularla.' };
    }
  }

  let notaCredito: string | null = null;
  const conexion = await estadoFacturacion(venta.restaurante_id);
  const factura = await facturaQueCubre(supabase, ventaId);
  if (factura) {
    const { data: notaPrevia } = await supabase
      .from('nota_credito')
      .select('numero')
      .eq('venta_id', ventaId)
      .in('estado', VIGENTES)
      .maybeSingle();
    notaCredito = notaPrevia?.numero ?? null;
    if (!notaPrevia) {
      if (!conexion.conectada) {
        return { ok: false, error: 'Esta venta tiene factura electrónica y la facturación del local no está conectada para hacer la nota crédito.' };
      }
      const { impuesto, municipio } = await datosLocal(supabase, venta.restaurante_id);
      const concepto = factura.tipo === 'global' ? '1' : '2';
      try {
        const emitida = await emitirNotaCredito(venta.restaurante_id, {
          referencia: `NC${ventaId}-${Date.now().toString(36)}`,
          factura: { numero: factura.numero ?? '', cufe: factura.cufe, fecha: factura.creado_en },
          concepto,
          cliente: factura.cliente,
          impuesto,
          metodoPago: venta.metodo_pago,
          municipio,
          motivo: `Venta #${ventaId} anulada: ${motivoLimpio}`,
          items: itemsDe((venta.venta_detalle ?? []) as Detalle[]),
          total: Number(venta.total),
        });
        notaCredito = emitida.numero;
        const { error } = await supabase.from('nota_credito').insert({
          restaurante_id: venta.restaurante_id,
          venta_id: ventaId,
          factura_id: factura.id,
          estado: emitida.estado,
          proveedor: emitida.proveedor,
          documento_dian_id: emitida.documentoDianId,
          concepto,
          motivo: motivoLimpio,
          numero: emitida.numero,
          cude: emitida.cufe,
          url_publica: emitida.urlPublica,
          qr: emitida.qr,
          total: venta.total,
        });
        if (error) {
          console.error('❌ [anularVenta] guardar nota', error);
          return { ok: false, error: `La DIAN tiene la nota crédito ${emitida.numero}, pero no se pudo guardar. Avísale a soporte antes de reintentar.` };
        }
      } catch (e) {
        const mensaje = e instanceof Error ? e.message : 'No se pudo emitir la nota crédito.';
        await supabase.from('nota_credito').insert({
          restaurante_id: venta.restaurante_id,
          venta_id: ventaId,
          factura_id: factura.id,
          estado: 'error',
          concepto,
          motivo: motivoLimpio,
          total: venta.total,
          error: mensaje,
        });
        return { ok: false, error: `No se pudo hacer la nota crédito: ${mensaje}` };
      }
    }
  }

  const { error } = await supabase.rpc('anular_venta', { p_venta_id: ventaId, p_motivo: motivoLimpio });
  if (error) {
    console.error('❌ [anularVenta]', error);
    return { ok: false, error: mensajeErrorCaja(error.message) };
  }
  return { ok: true, notaCredito, prueba: conexion.prueba };
}
