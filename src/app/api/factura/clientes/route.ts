import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { buscarClientes } from '@/services/factura-electronica.service';

/** Clientes guardados del local (RLS: solo los de locales con acceso). */
export async function GET(request: NextRequest) {
  const restauranteId = Number(request.nextUrl.searchParams.get('restauranteId'));
  const q = (request.nextUrl.searchParams.get('q') ?? '').slice(0, 60);
  if (!Number.isInteger(restauranteId) || restauranteId <= 0) {
    return NextResponse.json({ clientes: [] }, { status: 400 });
  }
  return NextResponse.json({ clientes: await buscarClientes(restauranteId, q) });
}
