import { SignOutButton } from '@/components/SignOutButton';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function SinAccesoLocal({ email }: { email?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Sin acceso a ningún local</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm text-muted-foreground">
          <p>
            Tu cuenta
            {email && (
              <>
                {' '}
                <span className="font-medium text-foreground">{email}</span>
              </>
            )}
            {' '}
            todavía no tiene permiso para Ana Gourmet, Anita Gourmet ni el Piqueteadero.
            Pídele al administrador que te dé acceso.
          </p>
          <SignOutButton className="w-full justify-start" />
        </CardContent>
      </Card>
    </div>
  );
}
