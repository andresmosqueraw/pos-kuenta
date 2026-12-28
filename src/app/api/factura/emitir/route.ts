import type { NextRequest } from 'next/server';
import type { ClienteFactura } from '@/utils/FacturaElectronica';
import { after, NextResponse } from 'next/server';
import { estadoFacturacion } from '@/libs/facturacion';
import { procesarPendientes } from '@/libs/facturacion/dian/conector';
import { registrarEvento } from '@/libs/PostHogServer';
import { facturarVenta } from '@/services/factura-electronica.service';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { ventaId?: unknown; cliente?: ClienteFactura } | null;
  const ventaId = Number(body?.ventaId);
  if (!Number.isInteger(ventaId) || ventaId <= 0 || !body?.cliente) {
    return NextResponse.json({ ok: false, error: 'Faltan datos de la venta o del cliente.' }, { status: 400 });
  }
  const resultado = await facturarVenta(ventaId, body.cliente);
  // Si la DIAN no respondió, se vuelve a intentar al terminar (sin hacer esperar a la caja)
  if (resultado.ok && resultado.factura.estado === 'pendiente') {
    after(() => procesarPendientes({ limite: 5 }).then(() => {}).catch(e => console.error('❌ [emitir] pendientes', e)));
  }
  await registrarEvento(resultado.ok ? 'factura electronica emitida' : 'factura electronica fallida', null);
  return NextResponse.json(resultado, { status: resultado.ok ? 200 : 422 });
}

/** ¿El local tiene la facturación electrónica conectada? (para mostrar o no el botón) */
export async function GET(request: NextRequest) {
  const restauranteId = Number(request.nextUrl.searchParams.get('restauranteId'));
  const conectada = Number.isInteger(restauranteId) && restauranteId > 0 && (await estadoFacturacion(restauranteId)).conectada;
  return NextResponse.json({ conectada });
}
