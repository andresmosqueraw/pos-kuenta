import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { firmaWebhookValida } from '@/libs/MercadoPago';
import { preapprovalDeCobro, sincronizarPreapproval } from '@/services/suscripcion-mp.service';

/**
 * Notificaciones (webhooks) de Mercado Pago para las suscripciones.
 * Eventos: subscription_preapproval (alta, pausa, cancelación) y
 * subscription_authorized_payment (cada cobro mensual o anual).
 */
export async function POST(request: NextRequest) {
  const url = request.nextUrl;
  const body = await request.json().catch(() => ({} as Record<string, any>));
  const tipo: string | undefined = body?.type ?? url.searchParams.get('type') ?? url.searchParams.get('topic') ?? undefined;
  const dataId: string | null = url.searchParams.get('data.id') ?? body?.data?.id?.toString() ?? null;

  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  if (secret && !firmaWebhookValida({
    signature: request.headers.get('x-signature'),
    requestId: request.headers.get('x-request-id'),
    dataId: url.searchParams.get('data.id'),
    secret,
  })) {
    return NextResponse.json({ error: 'Firma inválida' }, { status: 401 });
  }

  if (!dataId) {
    return NextResponse.json({ ok: true, ignorado: 'sin id' });
  }

  try {
    if (tipo === 'subscription_preapproval') {
      await sincronizarPreapproval(dataId);
    } else if (tipo === 'subscription_authorized_payment') {
      const preapprovalId = await preapprovalDeCobro(dataId);
      if (preapprovalId) {
        await sincronizarPreapproval(preapprovalId);
      }
    }
  } catch (error) {
    console.error('❌ [webhook mercadopago]', tipo, dataId, error);
    // 500 → Mercado Pago reintenta más tarde
    return NextResponse.json({ error: 'No se pudo procesar' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
