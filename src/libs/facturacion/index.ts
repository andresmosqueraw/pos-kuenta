// Facturación electrónica. Todos los locales facturan directo con la DIAN
// (software propio). Factus queda como respaldo en el código: solo se usa si
// alguien pone proveedor = 'factus' a mano en facturacion_local; la app no lo ofrece.
// El resto de la app solo usa estas funciones; no sabe qué proveedor hay detrás.
import type { ClienteFactura, ImpuestoLocal, ItemVentaFactura } from '@/utils/FacturaElectronica';
import { emitirFacturaFactus, emitirNotaCreditoFactus, factusConfigurado, factusEsPrueba, rangoFactus } from '@/libs/Factus';
import { createAdminClient } from '@/libs/supabase/admin';
import { armarFactura, armarNotaCredito } from '@/utils/FacturaElectronica';
import { llaveConfigurada } from './dian/cifrado';
import { configDian, emitirFacturaDian, emitirNotaCreditoDian, qrDian, urlPublica } from './dian/conector';

export type Proveedor = 'factus' | 'dian';

export type EstadoFacturacion = {
  proveedor: Proveedor;
  conectada: boolean;
  prueba: boolean;
};

export type Emitida = {
  numero: string;
  cufe: string | null;
  urlPublica: string | null;
  qr: string | null;
  /** pendiente: firmada y con número, esperando la respuesta de la DIAN */
  estado: 'emitida' | 'pendiente';
  proveedor: Proveedor;
  documentoDianId: number | null;
};

async function proveedorDe(restauranteId: number): Promise<Proveedor> {
  try {
    const { data } = await createAdminClient()
      .from('facturacion_local')
      .select('proveedor')
      .eq('restaurante_id', restauranteId)
      .maybeSingle();
    return data?.proveedor === 'factus' ? 'factus' : 'dian';
  } catch {
    return 'dian';
  }
}

export async function estadoFacturacion(restauranteId: number): Promise<EstadoFacturacion> {
  const proveedor = await proveedorDe(restauranteId);
  if (proveedor === 'factus') {
    return { proveedor, conectada: factusConfigurado(restauranteId), prueba: factusEsPrueba() };
  }
  const cfg = await configDian(restauranteId);
  if (!cfg || !llaveConfigurada()) {
    return { proveedor, conectada: false, prueba: true };
  }
  const { data } = await createAdminClient()
    .from('facturacion_secreto')
    .select('restaurante_id')
    .eq('restaurante_id', restauranteId)
    .not('certificado', 'is', null)
    .maybeSingle();
  return { proveedor, conectada: Boolean(data), prueba: cfg.ambiente !== 'produccion' };
}

export type DatosFacturaVenta = {
  referencia: string;
  cliente: ClienteFactura;
  items: ItemVentaFactura[];
  impuesto: ImpuestoLocal;
  pagos: { metodo: string; monto: number }[];
  municipio: string;
  observacion?: string;
  total: number;
};

function errorDian(errores: string[]): Error {
  return new Error(`La DIAN rechazó el documento: ${errores.join(' · ')}`.slice(0, 900));
}

export async function emitirFactura(restauranteId: number, d: DatosFacturaVenta): Promise<Emitida> {
  const proveedor = await proveedorDe(restauranteId);
  if (proveedor === 'dian') {
    const cfg = await configDian(restauranteId);
    if (!cfg) {
      throw new Error('La facturación directa con la DIAN de este local no está completa.');
    }
    const correo = d.cliente.tipo === 'cliente' ? d.cliente.correo?.trim() || null : null;
    const r = await emitirFacturaDian(cfg, { cliente: d.cliente, items: d.items, impuesto: d.impuesto, pagos: d.pagos, observacion: d.observacion }, { total: d.total, correo });
    if (r.estado === 'rechazado') {
      throw errorDian(r.errores);
    }
    return {
      numero: r.documento.numero,
      cufe: r.documento.cufe,
      urlPublica: urlPublica(r.documento.cufe),
      qr: qrDian(r.documento.cufe, cfg.ambiente),
      estado: r.estado === 'aceptado' ? 'emitida' : 'pendiente',
      proveedor,
      documentoDianId: r.documento.id,
    };
  }

  const factura = armarFactura({
    referencia: d.referencia,
    cliente: d.cliente,
    impuesto: d.impuesto,
    metodoPago: d.pagos[0]?.metodo ?? 'efectivo',
    pagos: d.pagos,
    municipio: d.municipio,
    rangoId: rangoFactus(restauranteId),
    observacion: d.observacion,
    items: d.items,
  });
  const e = await emitirFacturaFactus(restauranteId, factura);
  return { numero: e.numero, cufe: e.cufe, urlPublica: e.urlPublica, qr: e.qr, estado: 'emitida', proveedor, documentoDianId: null };
}

export type DatosNotaCreditoVenta = {
  referencia: string;
  factura: { numero: string; cufe: string | null; fecha: string };
  concepto: '1' | '2';
  cliente: ClienteFactura;
  items: ItemVentaFactura[];
  impuesto: ImpuestoLocal;
  metodoPago: string;
  municipio: string;
  motivo: string;
  total: number;
};

export async function emitirNotaCredito(restauranteId: number, d: DatosNotaCreditoVenta): Promise<Emitida> {
  const proveedor = await proveedorDe(restauranteId);
  if (proveedor === 'dian') {
    const cfg = await configDian(restauranteId);
    if (!cfg) {
      throw new Error('La facturación directa con la DIAN de este local no está completa.');
    }
    if (!d.factura.cufe) {
      throw new Error('La factura no tiene CUFE; no se puede hacer la nota crédito.');
    }
    const r = await emitirNotaCreditoDian(cfg, {
      factura: { numero: d.factura.numero, cufe: d.factura.cufe, fecha: new Date(d.factura.fecha) },
      concepto: d.concepto,
      motivo: d.motivo,
      cliente: d.cliente,
      items: d.items,
      impuesto: d.impuesto,
      metodoPago: d.metodoPago,
    }, { total: d.total, correo: d.cliente.tipo === 'cliente' ? d.cliente.correo?.trim() || null : null });
    if (r.estado === 'rechazado') {
      throw errorDian(r.errores);
    }
    return {
      numero: r.documento.numero,
      cufe: r.documento.cufe,
      urlPublica: urlPublica(r.documento.cufe),
      qr: qrDian(r.documento.cufe, cfg.ambiente),
      estado: r.estado === 'aceptado' ? 'emitida' : 'pendiente',
      proveedor,
      documentoDianId: r.documento.id,
    };
  }

  const nota = armarNotaCredito({
    referencia: d.referencia,
    numeroFactura: d.factura.numero,
    concepto: d.concepto,
    cliente: d.cliente,
    impuesto: d.impuesto,
    metodoPago: d.metodoPago,
    municipio: d.municipio,
    rangoId: rangoFactus(restauranteId, 'nota_credito'),
    motivo: d.motivo,
    items: d.items,
  });
  const e = await emitirNotaCreditoFactus(restauranteId, nota);
  return { numero: e.numero, cufe: e.cufe, urlPublica: e.urlPublica, qr: e.qr, estado: 'emitida', proveedor, documentoDianId: null };
}
