// Representación gráfica de una factura o nota crédito emitida directo con la DIAN.
// Pública por su CUFE (96 caracteres imposibles de adivinar), como el enlace de Factus.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { leerArchivo, qrDian } from '@/libs/facturacion/dian/conector';
import { leerDocumento } from '@/libs/facturacion/dian/lectura';
import { createAdminClient } from '@/libs/supabase/admin';
import { formatearPesos } from '@/utils/Moneda';
import { BotonImprimir } from './BotonImprimir';

export const metadata: Metadata = { title: 'Factura electrónica', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const TITULOS = { factura: 'Factura electrónica de venta', nota_credito: 'Nota crédito electrónica', nota_debito: 'Nota débito electrónica' };

export default async function FacturaPublica({ params }: { params: Promise<{ cufe: string }> }) {
  const { cufe } = await params;
  if (!/^[0-9a-f]{96}$/.test(cufe)) {
    notFound();
  }
  const { data: doc } = await createAdminClient()
    .from('documento_dian')
    .select('estado, ambiente, xml_ruta')
    .eq('cufe', cufe)
    .maybeSingle();
  if (!doc) {
    notFound();
  }
  const d = leerDocumento(await leerArchivo(doc.xml_ruta));
  const qr = await QRCode.toString(qrDian(cufe, doc.ambiente), { type: 'svg', margin: 0, width: 140 });

  return (
    <main className="mx-auto max-w-3xl p-6 text-sm print:p-0">
      {doc.ambiente !== 'produccion' && (
        <p className="mb-4 rounded-md border border-blue-500/40 bg-blue-500/10 px-3 py-2">Documento de prueba (habilitación): no tiene validez ante la DIAN.</p>
      )}
      {doc.estado === 'pendiente' && (
        <p className="mb-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2">Enviándose a la DIAN. Vuelve a abrir este enlace en unos minutos.</p>
      )}
      {doc.estado === 'rechazado' && (
        <p className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2">La DIAN rechazó este documento: no es válido.</p>
      )}

      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-lg font-semibold">{d.emisor.nombre}</h1>
          {d.emisor.razonSocial !== d.emisor.nombre && <p>{d.emisor.razonSocial}</p>}
          <p>{`NIT ${d.emisor.nit}`}</p>
          <p>{`${d.emisor.direccion} · ${d.emisor.ciudad}`}</p>
          {d.emisor.correo && <p>{d.emisor.correo}</p>}
          <p className="text-xs text-muted-foreground">{`Responsabilidades: ${d.emisor.responsabilidades}`}</p>
        </div>
        <div className="text-right">
          <p className="font-semibold">{TITULOS[d.tipo]}</p>
          <p className="text-lg font-semibold">{d.numero}</p>
          <p>{`${d.fecha} ${d.hora.slice(0, 8)}`}</p>
        </div>
      </header>

      <section className="grid gap-1 border-b py-4">
        <p>
          <span className="text-muted-foreground">Cliente: </span>
          {d.cliente.nombre}
        </p>
        <p>
          <span className="text-muted-foreground">Documento: </span>
          {d.cliente.documento}
        </p>
        {d.referencia && (
          <p>
            <span className="text-muted-foreground">Factura que corrige: </span>
            {d.referencia.numero}
          </p>
        )}
      </section>

      <table className="my-4 w-full">
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th className="py-1">Descripción</th>
            <th className="py-1 text-right">Cant.</th>
            <th className="py-1 text-right">Precio</th>
            <th className="py-1 text-right">Impuesto</th>
            <th className="py-1 text-right">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {d.lineas.map((l, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <tr key={i} className="border-b border-dashed">
              <td className="py-1">{l.descripcion}</td>
              <td className="py-1 text-right">{l.cantidad}</td>
              <td className="py-1 text-right">{formatearPesos(l.precio)}</td>
              <td className="py-1 text-right">{l.tarifa ? `${l.tarifa} %` : '—'}</td>
              <td className="py-1 text-right">{formatearPesos(l.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="flex flex-wrap items-start justify-between gap-6">
        {/* eslint-disable-next-line react-dom/no-dangerously-set-innerhtml */}
        <div className="size-[140px]" dangerouslySetInnerHTML={{ __html: qr }} />
        <dl className="grid min-w-56 grid-cols-2 gap-x-6 gap-y-1">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="text-right">{formatearPesos(d.subtotal)}</dd>
          {d.impuestos.filter(t => t.valor > 0).map(t => (
            <div key={`${t.nombre}-${t.tarifa}`} className="contents">
              <dt className="text-muted-foreground">{`${t.nombre} ${t.tarifa} %`}</dt>
              <dd className="text-right">{formatearPesos(t.valor)}</dd>
            </div>
          ))}
          <dt className="font-semibold">Total</dt>
          <dd className="text-right font-semibold">{formatearPesos(d.total)}</dd>
          <dt className="text-muted-foreground">Pago</dt>
          <dd className="text-right">{d.medioPago}</dd>
        </dl>
      </section>

      <footer className="mt-6 grid gap-1 border-t pt-4 text-xs text-muted-foreground">
        {d.notas.map(n => <p key={n}>{n}</p>)}
        {d.resolucion && (
          <p>{`Resolución DIAN ${d.resolucion.numero}, prefijo ${d.resolucion.prefijo} del ${d.resolucion.desde} al ${d.resolucion.hasta}, vigencia ${d.resolucion.vigencia}.`}</p>
        )}
        <p className="break-all">{`${d.tipo === 'factura' ? 'CUFE' : 'CUDE'}: ${d.cufe}`}</p>
        <p>Software propio del facturador · Generado con Kuenta</p>
        <div className="mt-2 flex gap-4 print:hidden">
          <BotonImprimir />
          <a className="underline underline-offset-4" href={`/api/documento-dian/${cufe}`}>Descargar XML</a>
        </div>
      </footer>
    </main>
  );
}
