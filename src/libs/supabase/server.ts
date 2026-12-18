import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { cache } from 'react';

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a Server Component where setting cookies isn't allowed.
          }
        },
      },
    },
  );
}

/**
 * Sesión del usuario actual, leída una sola vez por petición (React cache).
 * Con la clave JWT antigua (HS256) cada getClaims() es una llamada de red a
 * Supabase, así que no conviene repetirla en cada servicio.
 */
export const getClaimsActuales = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims ?? null;
});
