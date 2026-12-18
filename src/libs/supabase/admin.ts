import { createClient } from '@supabase/supabase-js';

/**
 * Cliente con la clave secreta de Supabase: ignora RLS.
 * Solo para el servidor (webhook de Mercado Pago y registro de suscripciones).
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error('Falta SUPABASE_SECRET_KEY en las variables de entorno');
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
