// Lee de un XML UBL firmado (factura o nota crédito) lo necesario para la
// representación gráfica. El XML lo genera Kuenta, así que su forma es conocida.

const decodificar = (s: string) => s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', '\'').replaceAll('&amp;', '&');

function valor(xml: string, etiqueta: string): string {
  const m = xml.match(new RegExp(`<${etiqueta}(?:\\s[^>]*)?>([\\s\\S]*?)</${etiqueta}>`));
  return m ? decodificar(m[1]!.trim()) : '';
}

function bloque(xml: string, etiqueta: string): string {
  return xml.match(new RegExp(`<${etiqueta}(?:\\s[^>]*)?>[\\s\\S]*?</${etiqueta}>`))?.[0] ?? '';
}

export type DocumentoLeido = {
  tipo: 'factura' | 'nota_credito' | 'nota_debito';
  numero: string;
  cufe: string;
  fecha: string;
  hora: string;
  emisor: { nombre: string; razonSocial: string; nit: string; direccion: string; ciudad: string; correo: string; responsabilidades: string };
  cliente: { nombre: string; documento: string; correo: string };
  resolucion: { numero: string; prefijo: string; desde: string; hasta: string; vigencia: string } | null;
  referencia: { numero: string; cufe: string } | null;
  lineas: { descripcion: string; cantidad: number; precio: number; subtotal: number; impuesto: number; tarifa: number }[];
  subtotal: number;
  impuestos: { nombre: string; tarifa: number; base: number; valor: number }[];
  total: number;
  medioPago: string;
  notas: string[];
  qr: string;
};

export function leerDocumento(xml: string): DocumentoLeido {
  const raiz = xml.match(/<(Invoice|CreditNote|DebitNote)[\s>]/)?.[1] ?? 'Invoice';
  const tipo = raiz === 'CreditNote' ? 'nota_credito' : raiz === 'DebitNote' ? 'nota_debito' : 'factura';
  const proveedor = bloque(xml, 'cac:AccountingSupplierParty');
  const comprador = bloque(xml, 'cac:AccountingCustomerParty');
  const control = bloque(xml, 'sts:InvoiceControl');
  const referencia = bloque(xml, 'cac:BillingReference');
  const totales = bloque(xml, 'cac:LegalMonetaryTotal');
  const lineaTag = raiz === 'Invoice' ? 'cac:InvoiceLine' : raiz === 'CreditNote' ? 'cac:CreditNoteLine' : 'cac:DebitNoteLine';
  const lineas = [...xml.matchAll(new RegExp(`<${lineaTag}>[\\s\\S]*?</${lineaTag}>`, 'g'))].map(([l]) => ({
    descripcion: valor(l, 'cbc:Description'),
    cantidad: Number(valor(l, `cbc:${raiz === 'Invoice' ? 'Invoiced' : raiz === 'CreditNote' ? 'Credited' : 'Debited'}Quantity`)),
    precio: Number(valor(l, 'cbc:PriceAmount')),
    subtotal: Number(valor(l, 'cbc:LineExtensionAmount')),
    impuesto: Number(valor(bloque(l, 'cac:TaxTotal'), 'cbc:TaxAmount')),
    tarifa: Number(valor(l, 'cbc:Percent')),
  }));
  // TaxTotal del documento: los que no están dentro de una línea
  const sinLineas = xml.replace(new RegExp(`<${lineaTag}>[\\s\\S]*?</${lineaTag}>`, 'g'), '');
  const impuestos = [...sinLineas.matchAll(/<cac:TaxSubtotal>[\s\S]*?<\/cac:TaxSubtotal>/g)].map(([t]) => ({
    nombre: valor(t, 'cbc:Name'),
    tarifa: Number(valor(t, 'cbc:Percent')),
    base: Number(valor(t, 'cbc:TaxableAmount')),
    valor: Number(valor(t, 'cbc:TaxAmount')),
  }));
  const direccion = bloque(proveedor, 'cac:PhysicalLocation');
  return {
    tipo,
    numero: valor(xml, 'cbc:ID'),
    cufe: valor(xml, 'cbc:UUID'),
    fecha: valor(xml, 'cbc:IssueDate'),
    hora: valor(xml, 'cbc:IssueTime'),
    emisor: {
      nombre: valor(proveedor, 'cbc:Name'),
      razonSocial: valor(proveedor, 'cbc:RegistrationName'),
      nit: valor(bloque(proveedor, 'cac:PartyIdentification'), 'cbc:ID'),
      direccion: valor(direccion, 'cbc:Line'),
      ciudad: valor(direccion, 'cbc:CityName'),
      correo: valor(proveedor, 'cbc:ElectronicMail'),
      responsabilidades: valor(proveedor, 'cbc:TaxLevelCode'),
    },
    cliente: {
      nombre: valor(comprador, 'cbc:RegistrationName') || valor(comprador, 'cbc:Name'),
      documento: valor(bloque(comprador, 'cac:PartyIdentification'), 'cbc:ID'),
      correo: valor(comprador, 'cbc:ElectronicMail'),
    },
    resolucion: control
      ? {
          numero: valor(control, 'sts:InvoiceAuthorization'),
          prefijo: valor(control, 'sts:Prefix'),
          desde: valor(control, 'sts:From'),
          hasta: valor(control, 'sts:To'),
          vigencia: `${valor(control, 'cbc:StartDate')} a ${valor(control, 'cbc:EndDate')}`,
        }
      : null,
    referencia: referencia ? { numero: valor(referencia, 'cbc:ID'), cufe: valor(referencia, 'cbc:UUID') } : null,
    lineas,
    subtotal: Number(valor(totales, 'cbc:LineExtensionAmount')),
    impuestos,
    total: Number(valor(totales, 'cbc:PayableAmount')),
    medioPago: valor(bloque(xml, 'cac:PaymentMeans'), 'cbc:PaymentMeansCode') === '10' ? 'Efectivo' : 'Transferencia',
    notas: [...xml.matchAll(/<cbc:Note>([\s\S]*?)<\/cbc:Note>/g)].map(m => decodificar(m[1]!)),
    qr: valor(xml, 'sts:QRCode'),
  };
}
