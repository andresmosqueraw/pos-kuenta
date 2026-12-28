// AttachedDocument: el "contenedor" que se le entrega al comprador con la
// factura (o nota) firmada y la respuesta de validación de la DIAN.
// dian-kit no lo arma; aquí se construye y luego se firma con signXml.
import { Buffer } from 'node:buffer';

const NS = [
  'xmlns="urn:oasis:names:specification:ubl:schema:xsd:AttachedDocument-2"',
  'xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"',
  'xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"',
  'xmlns:ccts="urn:un:unece:uncefact:data:specification:CoreComponentTypeSchemaModule:2"',
  'xmlns:ds="http://www.w3.org/2000/09/xmldsig#"',
  'xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"',
  'xmlns:xades="http://uri.etsi.org/01903/v1.3.2#"',
  'xmlns:xades141="http://uri.etsi.org/01903/v1.4.1#"',
].join(' ');

const etiqueta = (xml: string, nombre: string) => xml.match(new RegExp(`<${nombre}[^>]*>([^<]*)</${nombre}>`))?.[1] ?? '';

/** Bloque PartyTaxScheme de una de las partes, tal como va en el documento firmado. */
function esquemaParte(xml: string, parte: 'AccountingSupplierParty' | 'AccountingCustomerParty'): string {
  const bloque = xml.match(new RegExp(`<cac:${parte}>([\\s\\S]*?)</cac:${parte}>`))?.[1] ?? '';
  return bloque.match(/<cac:PartyTaxScheme>[\s\S]*?<\/cac:PartyTaxScheme>/)?.[0] ?? '';
}

const cdata = (s: string) => `<![CDATA[${s.replaceAll(']]>', ']]]]><![CDATA[>')}]]>`;

/** Respuesta de validación (ApplicationResponse) que viene en base64 dentro del SOAP de la DIAN. */
export function respuestaDeAplicacion(soap: string): string | null {
  const b64 = soap.match(/<(?:\w+:)?XmlBase64Bytes>([^<]+)<\/(?:\w+:)?XmlBase64Bytes>/)?.[1];
  return b64 ? Buffer.from(b64, 'base64').toString('utf8') : null;
}

const TIPOS: Record<string, string> = {
  Invoice: 'Factura Electrónica de Venta',
  CreditNote: 'Nota Crédito',
  DebitNote: 'Nota Débito',
};

/** AttachedDocument sin firmar. La firma va en el primer UBLExtension. */
export function armarAdjunto(documentoFirmado: string, respuesta: string): string {
  const raiz = documentoFirmado.match(/<(Invoice|CreditNote|DebitNote)[\s>]/)?.[1] ?? 'Invoice';
  const numero = etiqueta(documentoFirmado, 'cbc:ID');
  const cufe = etiqueta(documentoFirmado, 'cbc:UUID');
  const fecha = etiqueta(documentoFirmado, 'cbc:IssueDate');
  const hora = etiqueta(documentoFirmado, 'cbc:IssueTime');
  const fechaValidacion = etiqueta(respuesta, 'cbc:IssueDate') || fecha;
  const horaValidacion = etiqueta(respuesta, 'cbc:IssueTime') || hora;
  const perfil = TIPOS[raiz] ?? TIPOS.Invoice!;
  const sinDeclaracion = (x: string) => x.replace(/^<\?xml[^>]*\?>\s*/, '');

  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<AttachedDocument ${NS}>
<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>
<cbc:UBLVersionID>UBL 2.1</cbc:UBLVersionID>
<cbc:CustomizationID>Documentos adjuntos</cbc:CustomizationID>
<cbc:ProfileID>${perfil}</cbc:ProfileID>
<cbc:ProfileExecutionID>${etiqueta(documentoFirmado, 'cbc:ProfileExecutionID') || '1'}</cbc:ProfileExecutionID>
<cbc:ID>${numero}</cbc:ID>
<cbc:IssueDate>${fecha}</cbc:IssueDate>
<cbc:IssueTime>${hora}</cbc:IssueTime>
<cbc:DocumentType>Contenedor de Factura Electrónica</cbc:DocumentType>
<cbc:ParentDocumentID>${numero}</cbc:ParentDocumentID>
<cac:SenderParty>${esquemaParte(documentoFirmado, 'AccountingSupplierParty')}</cac:SenderParty>
<cac:ReceiverParty>${esquemaParte(documentoFirmado, 'AccountingCustomerParty')}</cac:ReceiverParty>
<cac:Attachment><cac:ExternalReference><cbc:MimeCode>text/xml</cbc:MimeCode><cbc:EncodingCode>UTF-8</cbc:EncodingCode><cbc:Description>${cdata(sinDeclaracion(documentoFirmado))}</cbc:Description></cac:ExternalReference></cac:Attachment>
<cac:ParentDocumentLineReference><cbc:LineID>1</cbc:LineID><cac:DocumentReference><cbc:ID>${numero}</cbc:ID><cbc:UUID schemeName="${raiz === 'Invoice' ? 'CUFE-SHA384' : 'CUDE-SHA384'}">${cufe}</cbc:UUID><cbc:IssueDate>${fecha}</cbc:IssueDate><cbc:DocumentType>ApplicationResponse</cbc:DocumentType><cac:Attachment><cac:ExternalReference><cbc:MimeCode>text/xml</cbc:MimeCode><cbc:EncodingCode>UTF-8</cbc:EncodingCode><cbc:Description>${cdata(sinDeclaracion(respuesta))}</cbc:Description></cac:ExternalReference></cac:Attachment><cac:ResultOfVerification><cbc:ValidatorID>Unidad Especial Dirección de Impuestos y Aduanas Nacionales</cbc:ValidatorID><cbc:ValidationResultCode>02</cbc:ValidationResultCode><cbc:ValidationDate>${fechaValidacion}</cbc:ValidationDate><cbc:ValidationTime>${horaValidacion}</cbc:ValidationTime></cac:ResultOfVerification></cac:DocumentReference></cac:ParentDocumentLineReference>
</AttachedDocument>`;
}
