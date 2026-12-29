import { NextResponse } from 'next/server';
import { getRestaurantesPermitidos } from '@/services/acceso.service';
import { ErrorExtracto, leerPaginaExtracto } from '@/services/lector-extracto.service';

export const maxDuration = 120;

/** Ordena en movimientos el texto de una página de extracto bancario. No guarda nada. */
export async function POST(request: Request) {
  const cuerpo = await request.json().catch(() => null) as { restauranteId?: number; texto?: string; entidad?: string; anio?: string } | null;
  const restauranteId = Number(cuerpo?.restauranteId);
  if (!cuerpo?.texto?.trim() || !Number.isInteger(restauranteId)) {
    return NextResponse.json({ error: 'Falta el texto o el local.' }, { status: 400 });
  }
  if (cuerpo.texto.length > 80_000) {
    return NextResponse.json({ error: 'La página tiene demasiado texto.' }, { status: 413 });
  }
  const local = (await getRestaurantesPermitidos()).find(r => r.id === restauranteId);
  if (local?.rol !== 'admin') {
    return NextResponse.json({ error: 'Solo el administrador del local puede importar extractos.' }, { status: 403 });
  }
  try {
    const movimientos = await leerPaginaExtracto(cuerpo.texto, {
      entidad: (cuerpo.entidad ?? 'Nequi').slice(0, 30),
      anio: /^\d{4}$/.test(cuerpo.anio ?? '') ? cuerpo.anio! : String(new Date().getFullYear()),
    });
    return NextResponse.json({ movimientos }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof ErrorExtracto ? e.message : 'No se pudo leer el extracto.' }, { status: 502 });
  }
}
