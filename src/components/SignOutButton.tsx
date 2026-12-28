'use client';

import { LogOut } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import posthog from 'posthog-js';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { createClient } from '@/libs/supabase/client';

export function SignOutButton(props: { className?: string }) {
  const t = useTranslations('AuthForm');
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleSignOut = async () => {
    setLoading(true);
    await createClient().auth.signOut();
    posthog.reset();
    router.replace('/');
    router.refresh();
  };

  return (
    <Button variant="ghost" className={props.className} onClick={handleSignOut} disabled={loading}>
      <LogOut />
      {t('sign_out')}
    </Button>
  );
}
