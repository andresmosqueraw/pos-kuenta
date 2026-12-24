// Armado de la factura electrónica (API v2 de Factus) a partir de una venta.
// Los precios del POS llevan el impuesto incluido; Factus pide el precio sin impuesto.

export type TipoDocumento = '13' | '31' | '22' | '41';

export const TIPOS_DOCUMENTO: { codigo: TipoDocumento; nombre: string }[] = [
  { codigo: '13', nombre: 'Cédula de ciudadanía' },
  { codigo: '31', nombre: 'NIT' },
  { codigo: '22', nombre: 'Cédula de extranjería' },
  { codigo: '41', nombre: 'Pasaporte' },
];

export type ClienteFactura
  = | { tipo: 'consumidor_final' }
    | { tipo: 'cliente'; documento: TipoDocumento; numero: string; nombre: string; correo?: string; direccion?: string; telefono?: string };

export type ImpuestoLocal = { codigo: '01' | '04' | null; tarifa: number };

export type ItemVentaFactura = { productoId: number | null; nombre: string; cantidad: number; precioUnitario: number };

export const CONSUMIDOR_FINAL = '222222222222';

const dos = (n: number) => n.toFixed(2);
const centavos = (n: number) => Math.round(n * 100) / 100;

/** Precio sin impuesto a partir del precio con impuesto incluido. */
export function precioSinImpuesto(precioConImpuesto: number, tarifa: number): number {
  return tarifa > 0 ? Math.round((precioConImpuesto / (1 + tarifa / 100)) * 100) / 100 : precioConImpuesto;
}

/** Valida los datos del cliente; devuelve el mensaje de error o null. */
export function validarCliente(c: ClienteFactura): string | null {
  if (c.tipo === 'consumidor_final') {
    return null;
  }
  if (!TIPOS_DOCUMENTO.some(t => t.codigo === c.documento)) {
    return 'Elige el tipo de documento.';
  }
  if (!c.numero.trim()) {
    return 'Escribe el número de documento.';
  }
  if (!/^[\dA-Z]{3,20}$/i.test(c.numero.trim())) {
    return 'Escribe el número de documento sin puntos ni guiones.';
  }
  if (c.nombre.trim().length < 3) {
    return 'Escribe el nombre o la razón social del cliente.';
  }
  if (c.correo && !/^[^\s@]+@[^\s@][^\s.@]*\.[^\s@]+$/.test(c.correo.trim())) {
    return 'El correo no es válido.';
  }
  return null;
}

export function armarFactura({
  referencia,
  cliente,
  items,
  impuesto,
  metodoPago,
  municipio,
  rangoId,
}: {
  referencia: string;
  cliente: ClienteFactura;
  items: ItemVentaFactura[];
  impuesto: ImpuestoLocal;
  metodoPago: string;
  municipio: string;
  rangoId?: number | null;
}) {
  const conImpuesto = impuesto.codigo !== null && impuesto.tarifa > 0;
  const total = items.reduce((s, i) => s + i.cantidad * i.precioUnitario, 0);
  const precios = items.map(i => (conImpuesto ? precioSinImpuesto(i.precioUnitario, impuesto.tarifa) : i.precioUnitario));
  // Total que calcula la DIAN (base + impuesto por línea, a centavos). Puede diferir
  // del cobrado por centavos al quitar el impuesto: esa diferencia va como redondeo.
  const totalCalculado = items.reduce((s, i, n) => {
    const base = centavos(precios[n]! * i.cantidad);
    return s + base + (conImpuesto ? centavos(base * impuesto.tarifa / 100) : 0);
  }, 0);
  const redondeo = centavos(total - totalCalculado);

  const customer = cliente.tipo === 'consumidor_final'
    ? {
        identification_document_code: '13',
        identification: CONSUMIDOR_FINAL,
        names: 'Consumidor Final',
        legal_organization_code: '2',
        tribute_code: 'ZZ',
        municipality_code: municipio,
      }
    : {
        identification_document_code: cliente.documento,
        identification: cliente.numero.trim().toUpperCase(),
        // Con NIT se factura a la empresa (razón social); con cédula o pasaporte, a la persona
        ...(cliente.documento === '31'
          ? { legal_organization_code: '1', company: cliente.nombre.trim() }
          : { legal_organization_code: '2', names: cliente.nombre.trim() }),
        tribute_code: 'ZZ',
        municipality_code: municipio,
        ...(cliente.correo?.trim() ? { email: cliente.correo.trim() } : {}),
        ...(cliente.direccion?.trim() ? { address: cliente.direccion.trim() } : {}),
        ...(cliente.telefono?.trim() ? { phone: cliente.telefono.trim() } : {}),
      };

  return {
    reference_code: referencia,
    ...(rangoId ? { numbering_range_id: rangoId } : {}),
    send_email: cliente.tipo === 'cliente' && Boolean(cliente.correo?.trim()),
    ...(redondeo !== 0 ? { cash_rounding_amount: dos(redondeo) } : {}),
    payment_details: [{
      payment_form: '1', // contado
      payment_method_code: metodoPago === 'efectivo' ? '10' : '47', // efectivo · transferencia (Nequi)
      amount: dos(total),
    }],
    customer,
    items: items.map((i, n) => ({
      code_reference: i.productoId ? `P${i.productoId}` : `I${n + 1}`,
      name: i.nombre,
      quantity: dos(i.cantidad),
      discount_rate: '0.00',
      price: dos(precios[n]!),
      unit_measure_code: '94', // unidad
      standard_code: '999', // código propio del vendedor
      // Factus exige el impuesto en cada línea; quien no cobra impuesto (no responsable
      // de IVA) va con IVA al 0 %, validado así en el sandbox.
      taxes: [conImpuesto ? { code: impuesto.codigo, rate: dos(impuesto.tarifa) } : { code: '01', rate: '0.00' }],
    })),
  };
}
