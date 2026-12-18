import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthForm } from '@/components/AuthForm';
import { getI18nPath } from '@/utils/Helpers';

type ISignInPageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string; error?: string; confirmed?: string }>;
};

export async function generateMetadata(props: ISignInPageProps): Promise<Metadata> {
  const { locale } = await props.params;
  const t = await getTranslations({
    locale,
    namespace: 'SignIn',
  });

  return {
    title: t('meta_title'),
    description: t('meta_description'),
  };
}

export default async function SignInPage(props: ISignInPageProps) {
  const { locale } = await props.params;
  const { next, error, confirmed } = await props.searchParams;
  setRequestLocale(locale);

  return (
    <AuthForm
      mode="sign-in"
      localePrefix={getI18nPath('', locale)}
      next={next}
      linkError={error === 'link'}
      emailConfirmed={confirmed === '1'}
    />
  );
};
