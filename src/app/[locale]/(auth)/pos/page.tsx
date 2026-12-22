import Link from 'next/link';
import { CajaRapida } from '@/components/caja/CajaRapida';
import { Button } from '@/components/ui/button';
import { getRestaurantesPermitidos, tieneAccesoRestaurante } from '@/services/acceso.service';
import { getDatosCajaRapida } from '@/services/caja-rapida.service';
import { getCajaAbierta } from '@/services/caja.service';
import { getMenuAdmin } from '@/services/menu-admin.service';
import { getCategoriasConSlug, getProductosByRestaurante } from '@/services/producto.service';
import { getResumenSuscripcion } from '@/services/suscripcion.service';
import { estadoCaja } from '@/utils/DiaTrabajo';
import { formatearFechaHora } from '@/utils/Moneda';
import { POSClient } from './POSClient';

export default async function POSPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const restauranteId = typeof params.restauranteId === 'string' ? params.restauranteId : undefined;

  if (restauranteId && !(await tieneAccesoRestaurante(Number(restauranteId)))) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-red-600">Sin acceso</h1>
          <p className="text-muted-foreground">No tienes permiso para vender en este local</p>
          <Link href="/dashboard" className="mt-4 inline-block underline underline-offset-4">Volver</Link>
        </div>
      </div>
    );
  }

  // Obtener productos, categorías y caja abierta del restaurante
  const [productos, categorias, caja, suscripcion] = restauranteId
    ? await Promise.all([
        getProductosByRestaurante(Number(restauranteId)),
        getCategoriasConSlug(Number(restauranteId)),
        getCajaAbierta(Number(restauranteId)),
        getResumenSuscripcion(Number(restauranteId)),
      ])
    : [[], [], null, null];

  if (!restauranteId) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-red-600">Error</h1>
          <p className="text-muted-foreground">
            No se especificó el restaurante
          </p>
        </div>
      </div>
    );
  }

  if (suscripcion && !suscripcion.activo) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center">
          <h1 className="text-2xl font-bold">Suscripción inactiva</h1>
          <p className="text-muted-foreground">Activa la suscripción de este local para poder vender</p>
          <Link
            href={`/dashboard/administrar?restauranteId=${restauranteId}`}
            className="mt-4 inline-block underline underline-offset-4"
          >
            Ir a activar
          </Link>
        </div>
      </div>
    );
  }

  const estado = caja ? estadoCaja(caja) : null;

  if (!caja || estado?.vencida) {
    const datosCaja = await getDatosCajaRapida(Number(restauranteId), caja);
    return (
      <div className="flex h-screen items-center justify-center bg-background p-6">
        <div className="flex max-w-md flex-col items-center gap-4 text-center">
          <h1 className="text-2xl font-bold">{caja ? 'Cierra la caja de ayer' : 'Caja cerrada'}</h1>
          <p className="text-muted-foreground">
            {caja
              ? `La caja abierta es de un día anterior (desde ${formatearFechaHora(caja.abierta_en)}). Ciérrala y abre la de hoy para seguir vendiendo.`
              : 'Abre la caja de este local para poder vender.'}
          </p>
          <CajaRapida
            restauranteId={Number(restauranteId)}
            ultimaBase={datosCaja.ultimaBase}
            caja={datosCaja.cajaParaCerrar}
            abrirDespues
            abiertoInicial
            irAlTerminar={`/dashboard?restauranteId=${restauranteId}`}
          >
            <Button size="lg" className="h-14 px-8 text-lg">
              {caja ? 'Cerrar y abrir la de hoy' : 'Abrir caja'}
            </Button>
          </CajaRapida>
          <Link href={`/dashboard?restauranteId=${restauranteId}`} className="text-sm text-muted-foreground underline underline-offset-4">
            Volver a mesas
          </Link>
        </div>
      </div>
    );
  }

  const esAdmin = (await getRestaurantesPermitidos())
    .some(r => r.id === Number(restauranteId) && r.rol === 'admin');
  const gestion = esAdmin
    ? { restauranteId: Number(restauranteId), ...(await getMenuAdmin(Number(restauranteId))) }
    : null;

  if (productos.length === 0 && !gestion) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center">
          <h1 className="text-2xl font-bold">Sin Productos</h1>
          <p className="text-muted-foreground">
            Este restaurante no tiene productos disponibles
          </p>
        </div>
      </div>
    );
  }

  return <POSClient productos={productos} categorias={categorias} gestion={gestion} />;
}
