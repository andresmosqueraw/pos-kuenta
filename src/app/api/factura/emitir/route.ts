import type { NextRequest } from 'next/server';
import type { ClienteFactura } from '@/utils/FacturaElectronica';
import { NextResponse } from 'next/server';
import { factusConfigurado } from '@/libs/Factus';
import { registrarEvento } from '@/libs/PostHogServer';
import { facturarVenta } from '@/services/factura-electronica.service';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { ventaId?: unknown; cliente?: ClienteFactura } | null;
  const ventaId = Number(body?.ventaId);
  if (!Number.isInteger(ventaId) || ventaId <= 0 || !body?.cliente) {
    return NextResponse.json({ ok: false, error: 'Faltan datos de la venta o del cliente.' }, { status: 400 });
  }
  const resultado = await facturarVenta(ventaId, body.cliente);
  await registrarEvento(resultado.ok ? 'factura electronica emitida' : 'factura electronica fallida', null);
  return NextResponse.json(resultado, { status: resultado.ok ? 200 : 422 });
}

/** ¿El local tiene la facturación electrónica conectada? (para mostrar o no el botón) */
export async function GET(request: NextRequest) {
  const restauranteId = Number(request.nextUrl.searchParams.get('restauranteId'));
  return NextResponse.json({ conectada: Number.isInteger(restauranteId) && restauranteId > 0 && factusConfigurado(restauranteId) });
}
