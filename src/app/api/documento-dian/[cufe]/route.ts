// XML de un documento emitido directo con la DIAN, para el comprador:
// el AttachedDocument (factura + validación de la DIAN) o, si aún no existe, el XML firmado.
// Público por su CUFE, como la representación gráfica.
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { leerArchivo } from '@/libs/facturacion/dian/conector';
import { createAdminClient } from '@/libs/supabase/admin';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ cufe: string }> }) {
  const { cufe } = await params;
  if (!/^[0-9a-f]{96}$/.test(cufe)) {
    return NextResponse.json({ error: 'No encontrado' }, { status: 404 });
  }
  const { data } = await createAdminClient()
    .from('documento_dian')
    .select('numero, xml_ruta, adjunto_ruta')
    .eq('cufe', cufe)
    .maybeSingle();
  if (!data) {
    return NextResponse.json({ error: 'No encontrado' }, { status: 404 });
  }
  const xml = await leerArchivo(data.adjunto_ruta ?? data.xml_ruta);
  return new NextResponse(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Content-Disposition': `attachment; filename="${data.numero}.xml"`,
      'Cache-Control': 'private, max-age=60',
    },
  });
}
