import type { NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { tieneAccesoRestaurante } from '@/services/acceso.service';
import { facturaGlobalDelDia } from '@/services/factura-electronica.service';
import { esDiaValido } from '@/utils/DiaTrabajo';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { restauranteId?: unknown; dia?: unknown } | null;
  const restauranteId = Number(body?.restauranteId);
  const dia = typeof body?.dia === 'string' ? body.dia : undefined;
  if (!Number.isInteger(restauranteId) || restauranteId <= 0 || !esDiaValido(dia)) {
    return NextResponse.json({ ok: false, error: 'Faltan el local o el día.' }, { status: 400 });
  }
  if (!(await tieneAccesoRestaurante(restauranteId))) {
    return NextResponse.json({ ok: false, error: 'No tienes acceso a este local.' }, { status: 403 });
  }
  const resultado = await facturaGlobalDelDia(restauranteId, dia);
  if (resultado.ok) {
    revalidatePath('/[locale]/dashboard/ventas', 'page');
  }
  return NextResponse.json(resultado, { status: resultado.ok ? 200 : 422 });
}
