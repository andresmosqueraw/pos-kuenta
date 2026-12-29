import type { NextRequest } from 'next/server';
import { detectBot } from '@arcjet/next';
import createMiddleware from 'next-intl/middleware';
import { NextResponse } from 'next/server';
import arcjet from '@/libs/Arcjet';
import { updateSession } from '@/libs/supabase/middleware';
import { routing } from './libs/I18nRouting';

const handleI18nRouting = createMiddleware(routing);

const localePattern = `(?:/(?:${routing.locales.join('|')}))?`;
const protectedRoute = new RegExp(`^${localePattern}/(?:dashboard|pos)(?:/|$)`);
const authPage = new RegExp(`^${localePattern}/(?:sign-in|sign-up)(?:/|$)`);
// API routes that must work without a session (auth callback from the email link,
// Mercado Pago webhook, Vercel Cron with its own secret, XML of a DIAN document by its CUFE)
const publicApiRoute = /^\/api\/(?:auth|mercadopago\/webhook|cron|documento-dian|transacciones\/aviso)(?:\/|$)/;

function getLocalePrefix(pathname: string) {
  const match = pathname.match(new RegExp(`^/(${routing.locales.join('|')})(?:/|$)`));
  return match ? `/${match[1]}` : '';
}

// Keep refreshed session cookies when we answer with a different response
function withCookies(target: NextResponse, source: NextResponse) {
  source.cookies.getAll().forEach(cookie => target.cookies.set(cookie));
  return target;
}

// Improve security with Arcjet
const aj = arcjet.withRule(
  detectBot({
    mode: 'LIVE',
    // Block all bots except the following
    allow: [
      // See https://docs.arcjet.com/bot-protection/identifying-bots
      'CATEGORY:SEARCH_ENGINE', // Allow search engines
      'CATEGORY:PREVIEW', // Allow preview links to show OG images
      'CATEGORY:MONITOR', // Allow uptime monitoring services
    ],
  }),
);

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // API routes: refresh the session and require a signed-in user
  if (pathname.startsWith('/api/')) {
    const { response, claims } = await updateSession(request, req => NextResponse.next({ request: req }));

    if (!claims && !publicApiRoute.test(pathname)) {
      return withCookies(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }), response);
    }

    return response;
  }

  // Verify the request with Arcjet
  // Use `process.env` instead of Env to reduce bundle size in middleware
  if (process.env.ARCJET_KEY) {
    const decision = await aj.protect(request);

    if (decision.isDenied()) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  const { response, claims } = await updateSession(request, handleI18nRouting);
  const locale = getLocalePrefix(pathname);

  if (!claims && protectedRoute.test(pathname)) {
    const signInUrl = new URL(`${locale}/sign-in`, request.url);
    signInUrl.searchParams.set('next', pathname);
    return withCookies(NextResponse.redirect(signInUrl), response);
  }

  if (claims && authPage.test(pathname)) {
    return withCookies(NextResponse.redirect(new URL(`${locale}/dashboard`, request.url)), response);
  }

  return response;
}

export const config = {
  // Match all pathnames except for
  // - … if they start with `/_next`, `/_vercel` or `ingest` (PostHog)
  // - … the ones containing a dot (e.g. `favicon.ico`)
  matcher: ['/api/:path*', '/((?!api|_next|_vercel|ingest|.*\\..*).*)'],
};
