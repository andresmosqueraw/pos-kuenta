import type { ClienteFactura, ImpuestoLocal } from '@/utils/FacturaElectronica';
import { emitirFacturaFactus, factusConfigurado, factusEsPrueba, rangoFactus } from '@/libs/Factus';
import { createClient } from '@/libs/supabase/server';
import { armarFactura, validarCliente } from '@/utils/FacturaElectronica';

export type FacturaDeVenta = {
  venta_id: number;
  numero: string | null;
  cufe: string | null;
  url_publica: string | null;
  creado_en: string;
};

export type ResultadoFactura = { ok: true; factura: FacturaDeVenta; prueba: boolean } | { ok: false; error: string };

/** Facturas emitidas de varias ventas (para la lista de Ventas). */
export async function getFacturasDeVentas(ventaIds: number[]): Promise<Record<number, FacturaDeVenta>> {
  if (ventaIds.length === 0) {
    return {};
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('factura_electronica')
    .select('venta_id, numero, cufe, url_publica, creado_en')
    .eq('estado', 'emitida')
    .in('venta_id', ventaIds);
  if (error) {
    console.error('❌ [getFacturasDeVentas]', error);
    return {};
  }
  return Object.fromEntries((data ?? []).map(f => [f.venta_id, f as FacturaDeVenta]));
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
    .select('id, restaurante_id, total, metodo_pago, restaurante:restaurante_id (impuesto_codigo, impuesto_tarifa, municipio_codigo), venta_detalle (producto_id, nombre_producto, cantidad, precio_unitario)')
    .eq('id', ventaId)
    .maybeSingle();
  if (!venta) {
    return { ok: false, error: 'No se encontró la venta.' };
  }

  const { data: previa } = await supabase
    .from('factura_electronica')
    .select('venta_id, numero, cufe, url_publica, creado_en')
    .eq('venta_id', ventaId)
    .eq('estado', 'emitida')
    .maybeSingle();
  if (previa) {
    return { ok: true, factura: previa as FacturaDeVenta, prueba: factusEsPrueba() };
  }

  if (!factusConfigurado(venta.restaurante_id)) {
    return { ok: false, error: 'La facturación electrónica de este local todavía no está conectada con Factus.' };
  }

  const local = (Array.isArray(venta.restaurante) ? venta.restaurante[0] : venta.restaurante) as
    { impuesto_codigo: '01' | '04' | null; impuesto_tarifa: number | string; municipio_codigo: string } | null;
  const impuesto: ImpuestoLocal = { codigo: local?.impuesto_codigo ?? null, tarifa: Number(local?.impuesto_tarifa ?? 0) };
  const detalle = (venta.venta_detalle ?? []) as { producto_id: number | null; nombre_producto: string; cantidad: number; precio_unitario: number | string }[];
  if (detalle.length === 0) {
    return { ok: false, error: 'La venta no tiene productos para facturar.' };
  }

  const factura = armarFactura({
    // Único por intento: si uno falla, el siguiente no choca con el anterior en Factus
    referencia: `V${ventaId}-${Date.now().toString(36)}`,
    cliente,
    impuesto,
    metodoPago: venta.metodo_pago,
    municipio: local?.municipio_codigo ?? '11001',
    rangoId: rangoFactus(venta.restaurante_id),
    items: detalle.map(d => ({ productoId: d.producto_id, nombre: d.nombre_producto, cantidad: d.cantidad, precioUnitario: Number(d.precio_unitario) })),
  });

  try {
    const emitida = await emitirFacturaFactus(venta.restaurante_id, factura);
    const { data: guardada, error } = await supabase
      .from('factura_electronica')
      .insert({
        venta_id: ventaId,
        restaurante_id: venta.restaurante_id,
        estado: 'emitida',
        numero: emitida.numero,
        cufe: emitida.cufe,
        url_publica: emitida.urlPublica,
        qr: emitida.qr,
        cliente,
        total: venta.total, // lo cobrado; Factus da el total sin el redondeo de centavos
      })
      .select('venta_id, numero, cufe, url_publica, creado_en')
      .single();
    if (error) {
      console.error('❌ [facturarVenta] guardar', error);
      // La DIAN ya la aceptó: se muestra aunque no se haya podido guardar aquí
      return { ok: true, prueba: factusEsPrueba(), factura: { venta_id: ventaId, numero: emitida.numero, cufe: emitida.cufe, url_publica: emitida.urlPublica, creado_en: new Date().toISOString() } };
    }
    return { ok: true, factura: guardada as FacturaDeVenta, prueba: factusEsPrueba() };
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : 'No se pudo emitir la factura.';
    await supabase.from('factura_electronica').insert({
      venta_id: ventaId,
      restaurante_id: venta.restaurante_id,
      estado: 'error',
      cliente,
      total: venta.total,
      error: mensaje,
    });
    return { ok: false, error: mensaje };
  }
}
