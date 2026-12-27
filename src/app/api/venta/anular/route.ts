import type { NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { anularVenta } from '@/services/factura-electronica.service';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { ventaId?: unknown; motivo?: unknown } | null;
  const ventaId = Number(body?.ventaId);
  const motivo = typeof body?.motivo === 'string' ? body.motivo : '';
  if (!Number.isInteger(ventaId) || ventaId <= 0) {
    return NextResponse.json({ ok: false, error: 'Falta la venta.' }, { status: 400 });
  }
  const resultado = await anularVenta(ventaId, motivo);
  if (resultado.ok) {
    revalidatePath('/[locale]/dashboard', 'layout');
  }
  return NextResponse.json(resultado, { status: resultado.ok ? 200 : 422 });
}
