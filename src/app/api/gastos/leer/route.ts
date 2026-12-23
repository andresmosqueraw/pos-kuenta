import type { AvanceLectura } from '@/services/lector-gastos.service';
import type { TipoDocumento } from '@/utils/LecturaGastos';
import { NextResponse } from 'next/server';
import { getRestaurantesPermitidos } from '@/services/acceso.service';
import { ErrorLector, leerPaginaGastos } from '@/services/lector-gastos.service';
import { diaTrabajo } from '@/utils/DiaTrabajo';

// Leer una hoja escrita a mano puede tardar varios segundos
export const maxDuration = 300;

const MAX_BASE64 = 6_000_000;
const MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** Lee una página (foto de la libreta o de una factura) y devuelve lo que dice, sin guardar nada. */
export async function POST(request: Request) {
  const cuerpo = await request.json().catch(() => null) as {
    restauranteId?: number;
    imagen?: string;
    mime?: string;
    ultimaFecha?: string | null;
    tipoEsperado?: TipoDocumento;
    forzar?: string;
    /** Responder por partes (una línea JSON por avance) para mostrar el progreso */
    enVivo?: boolean;
  } | null;

  const restauranteId = Number(cuerpo?.restauranteId);
  if (!cuerpo?.imagen || !Number.isFinite(restauranteId)) {
    return NextResponse.json({ error: 'Falta la imagen o el local.' }, { status: 400 });
  }
  if (cuerpo.imagen.length > MAX_BASE64 || !MIMES.has(cuerpo.mime ?? '')) {
    return NextResponse.json({ error: 'La imagen es muy grande o no es una foto.' }, { status: 413 });
  }

  const local = (await getRestaurantesPermitidos()).find(r => r.id === restauranteId);
  if (!local) {
    return NextResponse.json({ error: 'No tienes acceso a este local.' }, { status: 403 });
  }

  const leer = (alAvanzar?: (a: AvanceLectura) => void) => leerPaginaGastos(
    { base64: cuerpo.imagen!, mime: cuerpo.mime! },
    { local: local.nombre, ultimaFecha: cuerpo.ultimaFecha, hoy: diaTrabajo(new Date()), tipoEsperado: cuerpo.tipoEsperado },
    typeof cuerpo.forzar === 'string' && cuerpo.forzar ? cuerpo.forzar : undefined,
    alAvanzar,
  );

  if (cuerpo.enVivo) {
    const codificar = new TextEncoder();
    const flujo = new ReadableStream({
      async start(control) {
        const enviar = (dato: object) => control.enqueue(codificar.encode(`${JSON.stringify(dato)}\n`));
        try {
          enviar({ tipo: 'fin', pagina: await leer(enviar) });
        } catch (e) {
          if (!(e instanceof ErrorLector)) {
            console.error('❌ [api/gastos/leer]', e);
          }
          enviar({
            tipo: 'error',
            error: e instanceof ErrorLector ? e.message : 'No se pudo leer la página.',
            reintentarEn: e instanceof ErrorLector ? e.reintentarEn ?? null : 5,
          });
        }
        control.close();
      },
    });
    return new Response(flujo, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
  }

  try {
    const pagina = await leer();
    return NextResponse.json({ pagina }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof ErrorLector) {
      return NextResponse.json(
        { error: e.message, reintentarEn: e.reintentarEn ?? null },
        { status: e.reintentarEn ? 429 : 502 },
      );
    }
    console.error('❌ [api/gastos/leer]', e);
    return NextResponse.json({ error: 'No se pudo leer la página.' }, { status: 500 });
  }
}
