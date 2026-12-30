import type { PreapprovalMP } from '@/libs/MercadoPago';
import { estadoDesdeMP, obtenerPreapprovalMP, restauranteDeReferencia } from '@/libs/MercadoPago';
import { createAdminClient } from '@/libs/supabase/admin';

const GRACIA_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Copia a la tabla suscripcion el estado real de una suscripción de Mercado Pago.
 * Siempre se consulta a Mercado Pago: nunca se confía en lo que trae la notificación.
 */
export async function sincronizarPreapproval(preapprovalId: string) {
  const pre: PreapprovalMP = await obtenerPreapprovalMP(preapprovalId);
  const restauranteId = restauranteDeReferencia(pre.external_reference);
  if (!restauranteId) {
    console.warn('⚠️ [sincronizarPreapproval] Sin local en external_reference', pre.id);
    return null;
  }

  const admin = createAdminClient();
  const { data: actual } = await admin
    .from('suscripcion')
    .select('mp_preapproval_id, vigente_hasta')
    .eq('restaurante_id', restauranteId)
    .maybeSingle();

  if (!actual) {
    console.warn('⚠️ [sincronizarPreapproval] El local no tiene suscripción', restauranteId);
    return null;
  }

  // Un intento viejo (otra suscripción sin pagar o cancelada) no pisa la vigente
  if (actual.mp_preapproval_id && actual.mp_preapproval_id !== pre.id && pre.status !== 'authorized') {
    return restauranteId;
  }

  const estado = estadoDesdeMP(pre.status);
  const cambios: Record<string, unknown> = {
    mp_preapproval_id: pre.id,
    mp_estado: pre.status,
    actualizado_en: new Date().toISOString(),
  };
  if (estado !== 'pendiente') {
    cambios.estado = estado;
  }
  if (estado === 'activa' && pre.auto_recurring?.transaction_amount) {
    cambios.precio = pre.auto_recurring.transaction_amount;
  }
  if (estado === 'activa' && pre.next_payment_date) {
    const hasta = new Date(Date.parse(pre.next_payment_date) + GRACIA_MS).toISOString();
    // Nunca acortar el periodo ya pagado
    if (!actual.vigente_hasta || hasta > actual.vigente_hasta) {
      cambios.vigente_hasta = hasta;
    }
  }

  const { error } = await admin.from('suscripcion').update(cambios).eq('restaurante_id', restauranteId);
  if (error) {
    throw new Error(`No se pudo actualizar la suscripción: ${error.message}`);
  }
  return restauranteId;
}

/** Cobro (mensual o anual) de una suscripción (authorized_payment) → su preapproval */
export async function preapprovalDeCobro(authorizedPaymentId: string): Promise<string | null> {
  const token = process.env.MERCADOPAGO_ACCESS_TOKEN;
  const res = await fetch(`https://api.mercadopago.com/authorized_payments/${encodeURIComponent(authorizedPaymentId)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) {
    console.error('❌ [preapprovalDeCobro]', res.status);
    return null;
  }
  const body = await res.json();
  return body?.preapproval_id ?? null;
}
