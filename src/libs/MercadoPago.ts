import type { PlanLocal } from '@/utils/Planes';
import { Buffer } from 'node:buffer';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { PLANES } from '@/utils/Planes';

const API = 'https://api.mercadopago.com';

export type PreapprovalMP = {
  id: string;
  status: 'pending' | 'authorized' | 'paused' | 'cancelled' | string;
  external_reference?: string | null;
  init_point?: string;
  next_payment_date?: string | null;
  payer_email?: string | null;
  auto_recurring?: { transaction_amount?: number | null } | null;
};

function accessToken() {
  const token = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!token) {
    throw new Error('Falta MERCADOPAGO_ACCESS_TOKEN en las variables de entorno');
  }
  return token;
}

export function mercadoPagoConfigurado() {
  return Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN && process.env.SUPABASE_SECRET_KEY);
}

async function llamarMP<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'Authorization': `Bearer ${accessToken()}`,
      'Content-Type': 'application/json',
      ...init?.headers,
    },
    cache: 'no-store',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('❌ [MercadoPago]', path, res.status, body);
    throw new Error(`Mercado Pago respondió ${res.status}: ${body?.message ?? 'error'}`);
  }
  return body as T;
}

/**
 * Crea una suscripción mensual o anual sin plan de Mercado Pago, con pago pendiente: Mercado Pago
 * devuelve init_point, a donde se envía al cliente para que elija cómo pagar.
 * Si el local está en prueba, el primer cobro se hace cuando termina la prueba.
 */
export async function crearSuscripcionMP({
  restauranteId,
  nombreLocal,
  payerEmail,
  plan,
  inicioCobro,
  backUrl,
}: {
  restauranteId: number;
  nombreLocal: string;
  payerEmail: string;
  plan: PlanLocal;
  inicioCobro?: Date;
  backUrl: string;
}) {
  const autoRecurring: Record<string, unknown> = {
    // Mercado Pago no tiene frecuencia en años: el plan anual son 12 meses
    frequency: PLANES[plan].meses,
    frequency_type: 'months',
    transaction_amount: PLANES[plan].precio,
    currency_id: 'COP',
  };
  if (inicioCobro && inicioCobro.getTime() > Date.now() + 60_000) {
    autoRecurring.start_date = inicioCobro.toISOString();
  }

  return llamarMP<PreapprovalMP>('/preapproval', {
    method: 'POST',
    body: JSON.stringify({
      reason: `Kuenta POS (${plan}) · ${nombreLocal}`.slice(0, 120),
      external_reference: `local-${restauranteId}`,
      payer_email: payerEmail,
      auto_recurring: autoRecurring,
      back_url: backUrl,
      status: 'pending',
    }),
  });
}

export async function obtenerPreapprovalMP(id: string) {
  return llamarMP<PreapprovalMP>(`/preapproval/${encodeURIComponent(id)}`);
}

export function restauranteDeReferencia(ref: string | null | undefined): number | null {
  const m = ref?.match(/^local-(\d+)$/);
  return m ? Number(m[1]) : null;
}

/** Estado de nuestra tabla a partir del estado de Mercado Pago */
export function estadoDesdeMP(status: string): 'activa' | 'pausada' | 'cancelada' | 'pendiente' {
  switch (status) {
    case 'authorized':
      return 'activa';
    case 'paused':
      return 'pausada';
    case 'cancelled':
      return 'cancelada';
    default:
      return 'pendiente';
  }
}

/**
 * Verifica la cabecera x-signature de un webhook de Mercado Pago
 * (HMAC-SHA256 de "id:<data.id>;request-id:<x-request-id>;ts:<ts>;").
 */
export function firmaWebhookValida({
  signature,
  requestId,
  dataId,
  secret,
}: {
  signature: string | null;
  requestId: string | null;
  dataId: string | null;
  secret: string;
}) {
  if (!signature) {
    return false;
  }
  const partes = Object.fromEntries(
    signature.split(',').map((p) => {
      const [k, ...v] = p.trim().split('=');
      return [k, v.join('=')];
    }),
  );
  const ts = partes.ts;
  const v1 = partes.v1;
  if (!ts || !v1) {
    return false;
  }

  let manifest = '';
  if (dataId) {
    manifest += `id:${/^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId};`;
  }
  if (requestId) {
    manifest += `request-id:${requestId};`;
  }
  manifest += `ts:${ts};`;

  const esperado = createHmac('sha256', secret).update(manifest).digest('hex');
  const a = Buffer.from(esperado);
  const b = Buffer.from(v1);
  return a.length === b.length && timingSafeEqual(a, b);
}
