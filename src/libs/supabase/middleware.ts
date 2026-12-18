import type { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

/**
 * Refreshes the Supabase session cookies on every request and returns the
 * authenticated user's claims (null when signed out).
 *
 * `buildResponse` is called again whenever Supabase writes new cookies, so the
 * final response (e.g. the one produced by next-intl) always carries them.
 */
export async function updateSession(
  request: NextRequest,
  buildResponse: (request: NextRequest) => NextResponse,
) {
  let response = buildResponse(request);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = buildResponse(request);
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // Do not run code between createServerClient and getClaims():
  // getClaims() validates the JWT and refreshes the session if needed.
  const { data } = await supabase.auth.getClaims();

  return { response, claims: data?.claims ?? null };
}
