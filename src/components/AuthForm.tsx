'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createClient } from '@/libs/supabase/client';

type AuthFormProps = {
  mode: 'sign-in' | 'sign-up';
  /** Locale prefix for links, e.g. '' or '/fr' */
  localePrefix: string;
  /** Path to go to after signing in */
  next?: string;
  /** Show the "invalid or expired link" message */
  linkError?: boolean;
  /** Show the "email confirmed, now sign in" message */
  emailConfirmed?: boolean;
};

export function AuthForm({ mode, localePrefix, next, linkError, emailConfirmed }: AuthFormProps) {
  const t = useTranslations('AuthForm');
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(linkError ? t('link_error') : null);
  const [checkEmail, setCheckEmail] = useState(false);

  const isSignIn = mode === 'sign-in';
  const destination = next?.startsWith('/') && !next.startsWith('//') ? next : `${localePrefix}/dashboard`;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const supabase = createClient();

    if (isSignIn) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setError(t('invalid_credentials'));
        setLoading(false);
        return;
      }
      router.replace(destination);
      router.refresh();
      return;
    }

    const callbackUrl = new URL('/api/auth/callback', window.location.origin);
    callbackUrl.searchParams.set('next', destination);

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: callbackUrl.toString() },
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    // Email confirmation disabled in Supabase: the user is already signed in
    if (data.session) {
      router.replace(destination);
      router.refresh();
      return;
    }

    setCheckEmail(true);
    setLoading(false);
  };

  if (checkEmail) {
    return (
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{t('check_email_title')}</CardTitle>
          <CardDescription>{t('check_email_description', { email })}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{isSignIn ? t('sign_in_title') : t('sign_up_title')}</CardTitle>
        <CardDescription>{isSignIn ? t('sign_in_description') : t('sign_up_description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">{t('email')}</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">{t('password')}</Label>
            <Input
              id="password"
              type="password"
              autoComplete={isSignIn ? 'current-password' : 'new-password'}
              minLength={6}
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
          </div>

          {emailConfirmed && !error && (
            <p role="status" className="text-sm text-emerald-600 dark:text-emerald-400">{t('email_confirmed')}</p>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <Button type="submit" disabled={loading}>
            {loading ? t('loading') : isSignIn ? t('sign_in_button') : t('sign_up_button')}
          </Button>

          <p className="text-center text-sm text-muted-foreground">
            {isSignIn ? t('no_account') : t('have_account')}
            {' '}
            <Link
              href={`${localePrefix}${isSignIn ? '/sign-up' : '/sign-in'}`}
              className="font-medium text-foreground underline underline-offset-4"
            >
              {isSignIn ? t('sign_up_link') : t('sign_in_link')}
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
