import Link from 'next/link';
import { SignOutButton } from '@/components/SignOutButton';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PRECIO_MENSUAL_LOCAL } from '@/libs/MercadoPago';
import { formatearPesos } from '@/utils/Moneda';

export function SinAccesoLocal({ email }: { email?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Todavía no tienes un local</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm text-muted-foreground">
          <p>
            Crea tu restaurante en Kuenta y empieza a vender hoy: mesas, domicilios, caja y tu menú.
            Los primeros 14 días son gratis; después cuesta
            {' '}
            {formatearPesos(PRECIO_MENSUAL_LOCAL)}
            {' '}
            al mes por local.
          </p>
          <Button asChild>
            <Link href="/dashboard/locales/nuevo">Crear mi local</Link>
          </Button>
          <p>
            ¿Trabajas en un local que ya usa Kuenta? Pídele al administrador que dé acceso a
            {email
              ? (
                  <>
                    {' '}
                    <span className="font-medium text-foreground">{email}</span>
                  </>
                )
              : ' tu correo'}
            .
          </p>
          <SignOutButton className="w-full justify-start" />
        </CardContent>
      </Card>
    </div>
  );
}
