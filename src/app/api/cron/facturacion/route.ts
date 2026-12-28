// Tarea diaria (Vercel Cron): reintenta los documentos que quedaron esperando a la DIAN
// y revisa certificados y numeraciones por vencer. Vercel manda CRON_SECRET en Authorization.
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { procesarPendientes } from '@/libs/facturacion/dian/conector';
import { createAdminClient } from '@/libs/supabase/admin';

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || request.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }

  const pendientes = await procesarPendientes({ limite: 100 });

  const db = createAdminClient();
  const en30Dias = new Date(Date.now() + 30 * 864e5);
  const [{ data: certificados }, { data: numeraciones }] = await Promise.all([
    db.from('facturacion_local').select('restaurante_id, certificado_vence').eq('proveedor', 'dian').lt('certificado_vence', en30Dias.toISOString()),
    db.from('numeracion_dian').select('restaurante_id, documento, ambiente, prefijo, siguiente, hasta, fecha_hasta').eq('activa', true).eq('ambiente', 'produccion'),
  ]);
  const numeracionesPorVencer = (numeraciones ?? []).filter(n =>
    (n.fecha_hasta && new Date(n.fecha_hasta) < en30Dias) || Number(n.hasta) - Number(n.siguiente) < 200);

  const avisos = {
    certificadosPorVencer: (certificados ?? []).map(c => ({ local: c.restaurante_id, vence: c.certificado_vence })),
    numeracionesPorVencer: numeracionesPorVencer.map(n => ({ local: n.restaurante_id, documento: n.documento, prefijo: n.prefijo, quedan: Number(n.hasta) - Number(n.siguiente) + 1, vence: n.fecha_hasta })),
  };
  if (avisos.certificadosPorVencer.length || avisos.numeracionesPorVencer.length) {
    console.warn('⚠️ [cron facturacion] por vencer', JSON.stringify(avisos));
  }
  return NextResponse.json({ pendientes, ...avisos });
}
