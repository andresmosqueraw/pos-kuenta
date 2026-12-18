import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PRECIO_MENSUAL_LOCAL } from '@/libs/MercadoPago';
import { createClient } from '@/libs/supabase/server';
import { getRestaurantesPermitidos } from '@/services/acceso.service';
import { formatearPesos } from '@/utils/Moneda';
import { CrearLocalForm } from './CrearLocalForm';

export default async function NuevoLocalPage() {
  const restaurantes = await getRestaurantesPermitidos();

  // La prueba gratis es solo para el primer local de cada cuenta
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const { count } = await supabase
    .from('suscripcion')
    .select('restaurante_id', { count: 'exact', head: true })
    .eq('user_id', claims?.claims?.sub ?? '');
  const conPrueba = (count ?? 0) === 0;

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Crea tu local</CardTitle>
          <CardDescription>
            {conPrueba
              ? `Pruébalo gratis 14 días. Después cuesta ${formatearPesos(PRECIO_MENSUAL_LOCAL)} al mes por local y puedes cancelar cuando quieras.`
              : `Cada local nuevo cuesta ${formatearPesos(PRECIO_MENSUAL_LOCAL)} al mes. Lo activas con Mercado Pago después de crearlo.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <CrearLocalForm />
          <p className="text-xs text-muted-foreground">
            Lo creamos con 4 categorías de ejemplo (Platos, Bebidas, Adiciones, Postres). Luego agregas tus mesas y productos.
          </p>
          {restaurantes.length > 0 && (
            <Link href="/dashboard" className="text-sm underline underline-offset-4">Volver a mis locales</Link>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
