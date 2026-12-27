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

/** Código DIAN del medio de pago: efectivo o transferencia (Nequi, Daviplata, QR, tarjeta). */
export function codigoMedioPago(metodo: string): string {
  return metodo === 'efectivo' ? '10' : '47';
}

/** Líneas en el formato de Factus y el total que calcula la DIAN (base + impuesto por línea, a centavos). */
function armarLineas(items: ItemVentaFactura[], impuesto: ImpuestoLocal) {
  const conImpuesto = impuesto.codigo !== null && impuesto.tarifa > 0;
  const precios = items.map(i => (conImpuesto ? precioSinImpuesto(i.precioUnitario, impuesto.tarifa) : i.precioUnitario));
  const totalCalculado = centavos(items.reduce((s, i, n) => {
    const base = centavos(precios[n]! * i.cantidad);
    return s + base + (conImpuesto ? centavos(base * impuesto.tarifa / 100) : 0);
  }, 0));
  const lineas = items.map((i, n) => ({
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
  }));
  return { lineas, totalCalculado };
}

/** Pagos repartidos por medio, con el total cuadrado a lo que pide la DIAN. */
function armarPagos(pagos: { metodo: string; monto: number }[], total: number) {
  const porCodigo = new Map<string, number>();
  for (const p of pagos) {
    if (p.monto > 0) {
      porCodigo.set(codigoMedioPago(p.metodo), (porCodigo.get(codigoMedioPago(p.metodo)) ?? 0) + p.monto);
    }
  }
  const lista = [...porCodigo.entries()];
  if (lista.length === 0) {
    lista.push(['10', total]);
  }
  // La diferencia de centavos se ajusta en el pago más grande
  const suma = lista.reduce((s, [, m]) => s + m, 0);
  const mayor = lista.reduce((a, b, n) => (b[1] > lista[a]![1] ? n : a), 0);
  lista[mayor]![1] = centavos(lista[mayor]![1] + total - suma);
  return lista.map(([codigo, monto]) => ({ payment_form: '1', payment_method_code: codigo, amount: dos(monto) }));
}

function armarCliente(cliente: ClienteFactura, municipio: string) {
  return cliente.tipo === 'consumidor_final'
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
}

export function armarFactura({
  referencia,
  cliente,
  items,
  impuesto,
  metodoPago,
  pagos,
  municipio,
  rangoId,
  observacion,
}: {
  referencia: string;
  cliente: ClienteFactura;
  items: ItemVentaFactura[];
  impuesto: ImpuestoLocal;
  metodoPago: string;
  /** Varios medios de pago (factura global); si no, todo va con `metodoPago`. */
  pagos?: { metodo: string; monto: number }[];
  municipio: string;
  rangoId?: number | null;
  observacion?: string;
}) {
  const total = centavos(items.reduce((s, i) => s + i.cantidad * i.precioUnitario, 0));
  const { lineas, totalCalculado } = armarLineas(items, impuesto);
  // Puede diferir del cobrado por centavos al quitar el impuesto: esa diferencia va como redondeo.
  const redondeo = centavos(total - totalCalculado);

  const customer = armarCliente(cliente, municipio);

  return {
    reference_code: referencia,
    ...(rangoId ? { numbering_range_id: rangoId } : {}),
    send_email: cliente.tipo === 'cliente' && Boolean(cliente.correo?.trim()),
    ...(redondeo !== 0 ? { cash_rounding_amount: dos(redondeo) } : {}),
    ...(observacion ? { observation: observacion.slice(0, 250) } : {}),
    // De contado: un pago por cada medio (efectivo '10' · transferencia '47')
    payment_details: armarPagos(pagos ?? [{ metodo: metodoPago, monto: total }], total),
    customer,
    items: lineas,
  };
}

/**
 * Nota crédito que anula ante la DIAN lo facturado de una venta.
 * Concepto '2' anula la factura completa; '1' devuelve solo esos productos
 * (una venta que iba dentro de una factura global). La nota no admite redondeo:
 * el pago va por el total que calcula la DIAN.
 */
export function armarNotaCredito({
  referencia,
  numeroFactura,
  concepto,
  cliente,
  items,
  impuesto,
  metodoPago,
  municipio,
  rangoId,
  motivo,
}: {
  referencia: string;
  numeroFactura: string;
  concepto: '1' | '2';
  cliente: ClienteFactura;
  items: ItemVentaFactura[];
  impuesto: ImpuestoLocal;
  metodoPago: string;
  municipio: string;
  rangoId?: number | null;
  motivo: string;
}) {
  const { lineas, totalCalculado } = armarLineas(items, impuesto);
  return {
    reference_code: referencia,
    correction_concept_code: concepto,
    customization_id: '20', // referencia una factura electrónica
    bill_number: numeroFactura,
    ...(rangoId ? { numbering_range_id: rangoId } : {}),
    observation: motivo.slice(0, 250),
    payment_details: [{ payment_form: '1', payment_method_code: codigoMedioPago(metodoPago), amount: dos(totalCalculado) }],
    customer: armarCliente(cliente, municipio),
    items: lineas.map(l => ({ ...l, note: '' })),
  };
}
