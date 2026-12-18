import { CajaEstadoBanner } from '@/components/CajaEstadoBanner';
import { DashboardContent } from '@/components/DashboardContent';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { getCajaAbierta } from '@/services/caja.service';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import {
  getDomiciliosConCarritoActivo,
  getDomiciliosConRelaciones,
  getMesasByRestaurante,
  getMesasConCarritoActivo,
} from '@/services/restaurante.service';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ restauranteId?: string }>;
}) {
  const { restauranteId } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);

  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }

  // Solo se cargan datos del local elegido, y solo si el usuario tiene acceso a él
  const [mesas, domicilios, mesasConCarrito, domiciliosConCarrito, caja] = await Promise.all([
    getMesasByRestaurante(seleccionado.id),
    getDomiciliosConRelaciones(seleccionado.id),
    getMesasConCarritoActivo(seleccionado.id),
    getDomiciliosConCarritoActivo(seleccionado.id),
    getCajaAbierta(seleccionado.id),
  ]);

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="mesas">
      <div className="px-6 pt-6">
        <CajaEstadoBanner caja={caja} restauranteId={seleccionado.id} />
      </div>
      <DashboardContent
        todasLasMesas={mesas}
        todosLosDomicilios={domicilios}
        mesasConCarrito={mesasConCarrito}
        domiciliosConCarrito={domiciliosConCarrito}
      />
    </DashboardShell>
  );
}
