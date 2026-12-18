import type { EmailOtpType } from '@supabase/supabase-js';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { createClient } from '@/libs/supabase/server';

// Landing point for the links Supabase sends by email (sign-up confirmation).
// Supports both the PKCE `code` flow and the `token_hash` flow.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const nextParam = searchParams.get('next') ?? '/dashboard';
  // Only allow relative redirects to avoid open redirects
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/dashboard';

  const supabase = await createClient();

  // Supabase rejected the link itself (expired or already used)
  if (searchParams.get('error')) {
    return NextResponse.redirect(new URL('/sign-in?error=link', origin));
  }

  let error: Error | null = null;
  if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
    // A `code` only reaches us after Supabase verified the email. If the exchange
    // fails (e.g. the link was opened in another browser, without the PKCE
    // verifier cookie) the account is still confirmed: ask the user to sign in.
    if (error) {
      return NextResponse.redirect(new URL(`/sign-in?confirmed=1&next=${encodeURIComponent(next)}`, origin));
    }
  } else if (tokenHash && type) {
    ({ error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash }));
  } else {
    error = new Error('Missing code');
  }

  if (error) {
    return NextResponse.redirect(new URL('/sign-in?error=link', origin));
  }

  return NextResponse.redirect(new URL(next, origin));
}
