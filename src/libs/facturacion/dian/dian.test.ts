import type { Emisor } from './documentos';
import { Buffer } from 'node:buffer';
import { createHash, randomBytes } from 'node:crypto';
import { generateTestP12, loadP12, signXml } from '@dian-kit/core';
import { DianKit } from '@dian-kit/sdk-node';
import { beforeAll, describe, expect, it } from 'vitest';
import { armarAdjunto, respuestaDeAplicacion } from './adjunto';
import { cifrar, descifrar } from './cifrado';
import { rechazoDeConexion } from './conector';
import { cuerpoDocumento, digitoVerificacion, entradaFactura, entradaNotaCredito, horaBogota, medioPago, partyEmisor } from './documentos';
import { leerDocumento } from './lectura';

const emisor: Emisor = {
  nit: '1022417447',
  dv: digitoVerificacion('1022417447'),
  tipoPersona: '2',
  razonSocial: 'TITULAR DE PRUEBA',
  nombreComercial: 'Restaurante de prueba',
  responsabilidades: ['O-47'],
  tributo: '04',
  direccion: 'Calle 1 # 2-3',
  municipioCodigo: '11001',
  municipio: 'Bogotá, D.C.',
  departamento: 'Bogotá',
  correo: 'facturas@ejemplo.co',
};
const INC = { codigo: '04' as const, tarifa: 8 };
const CLAVE_TECNICA = 'fc8eac422eba16e22ffd8c6f94b3f40a6e38162c';
const PIN = '12345';
const sha384 = (s: string) => createHash('sha384').update(s).digest('hex');
const etiqueta = (xml: string, t: string) => xml.match(new RegExp(`<${t}[^>]*>([^<]*)</${t}>`))?.[1] ?? '';

let p12: Buffer;

beforeAll(() => {
  p12 = generateTestP12('prueba');
}, 60_000);

async function kitCon() {
  return new DianKit({
    certificate: p12,
    certificatePassword: 'prueba',
    environment: '2',
    supplier: partyEmisor(emisor),
    software: { id: 'software-prueba', pin: PIN, providerNit: emisor.nit, providerName: emisor.razonSocial },
    numbering: { authorizationNumber: '18760000001', prefix: 'SETP', startNumber: 990000000, endNumber: 995000000, startDate: new Date(2019, 0, 19), endDate: new Date(2030, 0, 19), technicalKey: CLAVE_TECNICA },
  });
}

describe('documentos', () => {
  it('calcula el dígito de verificación de la DIAN', () => {
    expect(digitoVerificacion('900373115')).toBe('3');
    expect(digitoVerificacion('800197268')).toBe('4');
  });

  it('saca el INC de precios con impuesto incluido, por línea', () => {
    const c = cuerpoDocumento([{ productoId: 1, nombre: 'Almuerzo', cantidad: 2, precioUnitario: 18000 }], INC);

    expect(c.lines[0]!.price).toBe(16666.67);
    expect(c.lines[0]!.lineExtensionAmount).toBe(33333.34);
    expect(c.taxTotals[0]!.taxAmount).toBe(2666.67);
    expect(c.legalMonetaryTotal.payableAmount).toBe(36000.01);
    expect(c.taxTotals[0]!.subtotals[0]!.taxScheme.code).toBe('04');
  });

  it('sin impuesto factura al 0 %', () => {
    const c = cuerpoDocumento([{ productoId: 1, nombre: 'Camisa', cantidad: 1, precioUnitario: 50000 }], { codigo: null, tarifa: 0 });

    expect(c.legalMonetaryTotal.payableAmount).toBe(50000);
    expect(c.taxTotals[0]!.taxAmount).toBe(0);
  });

  it('elige el medio de pago de mayor monto', () => {
    expect(medioPago([{ metodo: 'efectivo', monto: 10 }, { metodo: 'nequi', monto: 30 }])).toBe('47');
    expect(medioPago([])).toBe('10');
  });

  it('pone la hora de Bogotá en los campos locales del Date', () => {
    const d = horaBogota(new Date('2026-12-29T02:30:00Z')); // 28 dic, 9:30 p. m. en Bogotá

    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 28, 21, 30]);
  });
});

describe('factura firmada con dian-kit', () => {
  it('cUFE con la fórmula de la DIAN, INC en ValOtroIm y firma XAdES', async () => {
    const k = await kitCon();
    const inv = await k.createInvoice(entradaFactura({
      numero: 'SETP990000001',
      fecha: new Date('2026-12-28T17:00:00Z'),
      cliente: { tipo: 'consumidor_final' },
      items: [{ productoId: 1, nombre: 'Almuerzo', cantidad: 1, precioUnitario: 20000 }],
      impuesto: INC,
      pagos: [{ metodo: 'efectivo', monto: 20000 }],
    }, emisor));
    const x = inv.signedXml;

    expect(etiqueta(x, 'cbc:IssueDate')).toBe('2026-12-28');
    expect(etiqueta(x, 'cbc:IssueTime')).toBe('12:00:00-05:00');

    const cadena = `SETP990000001${etiqueta(x, 'cbc:IssueDate')}${etiqueta(x, 'cbc:IssueTime')}18518.5201${'0.00'}04${'1481.48'}03${'0.00'}20000.00${emisor.nit}222222222222${CLAVE_TECNICA}2`;

    expect(inv.uuid).toBe(sha384(cadena));
    expect(x).toContain('ValOtroIm: 1481.48');
    expect(x).toContain('<ds:SignatureValue');
    expect(x).toContain('<cbc:TaxLevelCode listName="49">O-47</cbc:TaxLevelCode>');

    const leido = leerDocumento(x);

    expect(leido.numero).toBe('SETP990000001');
    expect(leido.total).toBe(20000);
    expect(leido.lineas).toHaveLength(1);
    expect(leido.impuestos[0]).toMatchObject({ nombre: 'INC', tarifa: 8, valor: 1481.48 });
    expect(leido.resolucion?.prefijo).toBe('SETP');
  }, 60_000);

  it('nota crédito: CUDE con el PIN del software y referencia a la factura', async () => {
    const k = await kitCon();
    const nc = await k.createCreditNote(entradaNotaCredito({
      numero: 'NC1',
      fecha: new Date('2026-12-28T18:00:00Z'),
      factura: { numero: 'SETP990000001', cufe: 'a'.repeat(96), fecha: new Date('2026-12-28T17:00:00Z') },
      concepto: '2',
      motivo: 'Venta anulada',
      cliente: { tipo: 'cliente', documento: '31', numero: '900373115', nombre: 'Empresa SAS', correo: 'c@e.co' },
      items: [{ productoId: 1, nombre: 'Almuerzo', cantidad: 1, precioUnitario: 20000 }],
      impuesto: INC,
      metodoPago: 'nequi',
    }, emisor));
    const x = nc.signedXml;
    const cadena = `NC1${etiqueta(x, 'cbc:IssueDate')}${etiqueta(x, 'cbc:IssueTime')}18518.5201${'0.00'}04${'1481.48'}03${'0.00'}20000.00${emisor.nit}900373115${PIN}2`;

    expect(nc.uuid).toBe(sha384(cadena));
    expect(x).toContain('<cbc:ResponseCode>2</cbc:ResponseCode>');
    expect(x).toMatch(/schemeID="3"[^>]*schemeName="31"[^>]*>900373115|schemeName="31"[^>]*schemeID="3"/);
    expect(leerDocumento(x).referencia?.numero).toBe('SETP990000001');
  }, 60_000);

  it('arma y firma el AttachedDocument con la respuesta de la DIAN', async () => {
    const k = await kitCon();
    const inv = await k.createInvoice(entradaFactura({
      numero: 'SETP990000002',
      fecha: new Date(),
      cliente: { tipo: 'consumidor_final' },
      items: [{ productoId: null, nombre: 'Jugo <natural> & fruta', cantidad: 2, precioUnitario: 6500 }],
      impuesto: INC,
      pagos: [{ metodo: 'efectivo', monto: 13000 }],
    }, emisor));
    const respuesta = '<?xml version="1.0"?><ApplicationResponse><cbc:IssueDate>2026-12-28</cbc:IssueDate><cbc:IssueTime>12:00:05-05:00</cbc:IssueTime></ApplicationResponse>';
    const soap = `<s:Envelope><b:XmlBase64Bytes>${Buffer.from(respuesta).toString('base64')}</b:XmlBase64Bytes></s:Envelope>`;

    expect(respuestaDeAplicacion(soap)).toBe(respuesta);

    const adjunto = armarAdjunto(inv.signedXml, respuesta);
    const { signedXml } = await signXml({ xml: adjunto, certificate: loadP12(p12, 'prueba'), signatureLocation: 'ext:UBLExtensions/ext:UBLExtension[1]/ext:ExtensionContent' });

    expect(signedXml).toContain('<cbc:ParentDocumentID>SETP990000002</cbc:ParentDocumentID>');
    expect(signedXml).toContain(`<cbc:UUID schemeName="CUFE-SHA384">${inv.uuid}</cbc:UUID>`);
    expect(signedXml).toContain('<ds:SignatureValue');
    expect(signedXml).toContain('<cbc:ValidationTime>12:00:05-05:00</cbc:ValidationTime>');
    expect(leerDocumento(inv.signedXml).lineas[0]!.descripcion).toBe('Jugo <natural> & fruta');
  }, 60_000);
});

describe('cifrado', () => {
  it('descifra solo en el mismo local', () => {
    process.env.FACTURACION_LLAVE = randomBytes(32).toString('base64');
    const c = cifrar('secreto', 7);

    expect(descifrar(c, 7).toString()).toBe('secreto');
    expect(() => descifrar(c, 8)).toThrow();
    expect(c).not.toContain('secreto');
  });
});

describe('respuestas de la DIAN', () => {
  it('un SOAP Fault de cliente es rechazo, no caída', () => {
    const fault = '<s:Envelope><s:Body><s:Fault><s:Code><s:Value>s:Client</s:Value></s:Code><s:Reason><s:Text xml:lang="en-US">The creator of this fault did not specify a Reason.</s:Text></s:Reason></s:Fault></s:Body></s:Envelope>';

    expect(rechazoDeConexion({ name: 'DianTransportError', statusCode: 500, rawResponse: fault })).toMatch(/rechazó la conexión/);
    expect(rechazoDeConexion({ name: 'DianTransportError', message: 'timeout' })).toBeNull();
    expect(rechazoDeConexion(new Error('fetch failed'))).toBeNull();
  });
});
