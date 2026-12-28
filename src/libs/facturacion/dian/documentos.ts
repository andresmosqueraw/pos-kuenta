// Traduce una venta de Kuenta a los datos que dian-kit convierte en XML UBL 2.1.
// Sin efectos: se prueba con vitest (documentos.test.ts).
import type { Address, InvoiceLine, LegalMonetaryTotal, Party, TaxTotal } from '@dian-kit/core';
import type { CreditNoteInput, InvoiceInput } from '@dian-kit/sdk-node';
import type { ClienteFactura, ImpuestoLocal, ItemVentaFactura } from '@/utils/FacturaElectronica';
import { codigoMedioPago, CONSUMIDOR_FINAL, precioSinImpuesto } from '@/utils/FacturaElectronica';

/** Datos del emisor tal como están en su RUT (tabla facturacion_local.emisor). */
export type Emisor = {
  nit: string;
  dv: string;
  tipoPersona: '1' | '2'; // 1 jurídica · 2 natural
  razonSocial: string;
  nombreComercial?: string;
  responsabilidades: string[]; // ej. ['O-47'] régimen simple · ['R-99-PN'] no aplica
  tributo: '01' | '04' | 'ZZ'; // 01 IVA · 04 INC · ZZ no aplica
  direccion: string;
  municipioCodigo: string; // DIVIPOLA, ej. 11001
  municipio: string;
  departamento: string;
  correo: string;
  telefono?: string;
};

export const CAMPOS_EMISOR: (keyof Emisor)[] = ['nit', 'dv', 'tipoPersona', 'razonSocial', 'responsabilidades', 'tributo', 'direccion', 'municipioCodigo', 'municipio', 'departamento', 'correo'];

/** Qué falta en los datos del emisor; vacío si está completo. */
export function faltantesEmisor(e: Partial<Emisor>): string[] {
  return CAMPOS_EMISOR.filter((c) => {
    const v = e[c];
    return Array.isArray(v) ? v.length === 0 : !String(v ?? '').trim();
  });
}

const centavos = (n: number) => Math.round(n * 100) / 100;

/** Dígito de verificación de un NIT (algoritmo de la DIAN). */
export function digitoVerificacion(nit: string): string {
  const primos = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
  const digitos = nit.replace(/\D/g, '').split('').reverse();
  const suma = digitos.reduce((s, d, i) => s + Number(d) * primos[i]!, 0);
  const r = suma % 11;
  return String(r > 1 ? 11 - r : r);
}

function direccionEmisor(e: Emisor): Address {
  return {
    street: e.direccion,
    cityCode: e.municipioCodigo,
    cityName: e.municipio,
    departmentCode: e.municipioCodigo.slice(0, 2),
    departmentName: e.departamento,
    countryCode: 'CO',
    countryName: 'Colombia',
  };
}

export function partyEmisor(e: Emisor): Party {
  const id = { number: e.nit, type: '31' as const, dv: e.dv };
  const direccion = direccionEmisor(e);
  return {
    name: e.nombreComercial?.trim() || e.razonSocial,
    identification: id,
    personType: e.tipoPersona,
    fiscalResponsibilities: e.responsabilidades,
    taxInfo: {
      registrationName: e.razonSocial,
      companyId: id,
      taxLevelCode: e.responsabilidades.join(';'),
      taxScheme: { code: e.tributo },
      address: direccion,
    },
    address: direccion,
    email: e.correo,
    ...(e.telefono ? { phone: e.telefono } : {}),
  };
}

/** Comprador. Sin dirección propia se usa el municipio del local. */
export function partyCliente(c: ClienteFactura, e: Emisor): Party {
  const direccion = direccionEmisor(e);
  if (c.tipo === 'consumidor_final') {
    const id = { number: CONSUMIDOR_FINAL, type: '13' as const };
    return {
      name: 'Consumidor Final',
      identification: id,
      personType: '2',
      fiscalResponsibilities: ['R-99-PN'],
      taxInfo: { registrationName: 'Consumidor Final', companyId: id, taxLevelCode: 'R-99-PN', taxScheme: { code: 'ZZ' } },
      address: { ...direccion, street: 'Sin dirección' },
    };
  }
  const numero = c.numero.trim().toUpperCase();
  const esNit = c.documento === '31';
  const id = esNit ? { number: numero, type: '31' as const, dv: digitoVerificacion(numero) } : { number: numero, type: c.documento };
  const nombre = c.nombre.trim();
  return {
    name: nombre,
    identification: id,
    personType: esNit ? '1' : '2',
    fiscalResponsibilities: ['R-99-PN'],
    taxInfo: { registrationName: nombre, companyId: id, taxLevelCode: 'R-99-PN', taxScheme: { code: 'ZZ' } },
    address: { ...direccion, street: c.direccion?.trim() || 'Sin dirección' },
    ...(c.correo?.trim() ? { email: c.correo.trim() } : {}),
    ...(c.telefono?.trim() ? { phone: c.telefono.trim() } : {}),
  };
}

type Cuerpo = Pick<InvoiceInput, 'lines' | 'taxTotals' | 'legalMonetaryTotal'>;

/**
 * Líneas, impuestos y totales. Los precios del POS traen el impuesto incluido:
 * se saca la base por unidad (a centavos) y el impuesto por línea, igual que con Factus.
 */
export function cuerpoDocumento(items: ItemVentaFactura[], impuesto: ImpuestoLocal): Cuerpo {
  const conImpuesto = impuesto.codigo !== null && impuesto.tarifa > 0;
  const lines: InvoiceLine[] = items.map((i, n) => {
    const precio = conImpuesto ? precioSinImpuesto(i.precioUnitario, impuesto.tarifa) : i.precioUnitario;
    const base = centavos(precio * i.cantidad);
    const valor = conImpuesto ? centavos(base * impuesto.tarifa / 100) : 0;
    return {
      id: String(n + 1),
      quantity: i.cantidad,
      unitCode: '94', // unidad
      description: i.nombre.slice(0, 300),
      price: precio,
      lineExtensionAmount: base,
      // Quien no es responsable de IVA ni INC factura al 0 %
      taxTotals: [{
        taxAmount: valor,
        subtotals: [{ taxableAmount: base, taxAmount: valor, percent: conImpuesto ? impuesto.tarifa : 0, taxScheme: { code: conImpuesto ? impuesto.codigo! : '01' } }],
      }],
    };
  });
  const base = centavos(lines.reduce((s, l) => s + l.lineExtensionAmount, 0));
  const valor = centavos(lines.reduce((s, l) => s + l.taxTotals[0]!.taxAmount, 0));
  const taxTotals: TaxTotal[] = [{
    taxAmount: valor,
    subtotals: [{ taxableAmount: base, taxAmount: valor, percent: conImpuesto ? impuesto.tarifa : 0, taxScheme: { code: conImpuesto ? impuesto.codigo! : '01' } }],
  }];
  const total = centavos(base + valor);
  const legalMonetaryTotal: LegalMonetaryTotal = {
    lineExtensionAmount: base,
    taxExclusiveAmount: base,
    taxInclusiveAmount: total,
    allowanceTotalAmount: 0,
    chargeTotalAmount: 0,
    prepaidAmount: 0,
    payableAmount: total,
  };
  return { lines, taxTotals, legalMonetaryTotal };
}

/** Medio de pago principal (la DIAN admite uno en este formato): el de mayor monto. */
export function medioPago(pagos: { metodo: string; monto: number }[]): '10' | '47' {
  const porCodigo = new Map<string, number>();
  for (const p of pagos) {
    if (p.monto > 0) {
      const c = codigoMedioPago(p.metodo);
      porCodigo.set(c, (porCodigo.get(c) ?? 0) + p.monto);
    }
  }
  let mejor: string = '10';
  let monto = -1;
  for (const [c, m] of porCodigo) {
    if (m > monto) {
      mejor = c;
      monto = m;
    }
  }
  return mejor as '10' | '47';
}

/**
 * dian-kit escribe fecha y hora con los métodos locales de Date y les pone -05:00.
 * En Vercel el servidor está en UTC, así que se le pasa un Date cuyos campos
 * locales son la hora de Bogotá.
 */
export function horaBogota(instante: Date): Date {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(instante)
      .map(x => [x.type, x.value]),
  );
  return new Date(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
}

export type DatosFactura = {
  numero: string;
  fecha: Date;
  cliente: ClienteFactura;
  items: ItemVentaFactura[];
  impuesto: ImpuestoLocal;
  pagos: { metodo: string; monto: number }[];
  observacion?: string;
};

export function entradaFactura(d: DatosFactura, emisor: Emisor): InvoiceInput {
  const fecha = horaBogota(d.fecha);
  return {
    id: d.numero,
    issueDate: fecha,
    issueTime: fecha,
    customer: partyCliente(d.cliente, emisor),
    ...cuerpoDocumento(d.items, d.impuesto),
    paymentMeans: { paymentForm: '1', paymentMethod: medioPago(d.pagos) },
    ...(d.observacion ? { notes: [d.observacion.slice(0, 250)] } : {}),
  };
}

export type DatosNotaCredito = {
  numero: string;
  fecha: Date;
  factura: { numero: string; cufe: string; fecha: Date };
  /** '1' devolución parcial · '2' anulación de la factura */
  concepto: '1' | '2';
  motivo: string;
  cliente: ClienteFactura;
  items: ItemVentaFactura[];
  impuesto: ImpuestoLocal;
  metodoPago: string;
};

export function entradaNotaCredito(d: DatosNotaCredito, emisor: Emisor): CreditNoteInput {
  const fecha = horaBogota(d.fecha);
  return {
    id: d.numero,
    issueDate: fecha,
    issueTime: fecha,
    customer: partyCliente(d.cliente, emisor),
    ...cuerpoDocumento(d.items, d.impuesto),
    paymentMeans: { paymentForm: '1', paymentMethod: medioPago([{ metodo: d.metodoPago, monto: 1 }]) },
    billingReference: { id: d.factura.numero, uuid: d.factura.cufe, issueDate: horaBogota(d.factura.fecha) },
    discrepancyResponse: { referenceId: d.factura.numero, responseCode: d.concepto, description: d.motivo.slice(0, 250) },
    notes: [d.motivo.slice(0, 250)],
  };
}

/** URL de consulta en la DIAN que va en el QR. */
export function urlConsultaDian(cufe: string, produccion: boolean): string {
  return `https://catalogo-vpfe${produccion ? '' : '-hab'}.dian.gov.co/document/searchqr?documentkey=${cufe}`;
}
