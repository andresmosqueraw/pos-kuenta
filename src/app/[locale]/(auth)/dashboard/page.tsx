import { CajaBotonHeader } from '@/components/CajaEstadoBanner';
import { DashboardContent } from '@/components/DashboardContent';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { SuscripcionBanner } from '@/components/SuscripcionBanner';
import { getDatosCajaRapida } from '@/services/caja-rapida.service';
import { getCajaAbierta } from '@/services/caja.service';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { getMenuAdmin } from '@/services/menu-admin.service';
import {
  getDomiciliosConCarritoActivo,
  getDomiciliosConRelaciones,
  getMesasByRestaurante,
  getMesasConCarritoActivo,
} from '@/services/restaurante.service';
import { getResumenSuscripcion } from '@/services/suscripcion.service';
import { estadoCaja } from '@/utils/DiaTrabajo';
import { marcaDeTiempo } from '@/utils/Tiempo';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ restauranteId?: string; caja?: string }>;
}) {
  const { restauranteId, caja: pedirCaja } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);

  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }

  // Solo se cargan datos del local elegido, y solo si el usuario tiene acceso a él
  const esAdmin = seleccionado.rol === 'admin';
  const [mesas, domicilios, mesasConCarrito, domiciliosConCarrito, caja, suscripcion, menu] = await Promise.all([
    getMesasByRestaurante(seleccionado.id),
    getDomiciliosConRelaciones(seleccionado.id),
    getMesasConCarritoActivo(seleccionado.id),
    getDomiciliosConCarritoActivo(seleccionado.id),
    getCajaAbierta(seleccionado.id),
    getResumenSuscripcion(seleccionado.id),
    esAdmin ? getMenuAdmin(seleccionado.id) : Promise.resolve(null),
  ]);

  const datosCaja = await getDatosCajaRapida(seleccionado.id, caja);

  return (
    <DashboardShell
      restaurantes={restaurantes}
      restauranteSeleccionado={seleccionado}
      seccion="mesas"
      accion={<CajaBotonHeader caja={caja} restauranteId={seleccionado.id} datos={datosCaja} abrirAlCargar={pedirCaja === '1'} />}
    >
      <div className="flex flex-col gap-2 px-6 pt-6 empty:hidden">
        <SuscripcionBanner resumen={suscripcion} restauranteId={seleccionado.id} />
      </div>
      <DashboardContent
        todasLasMesas={mesas}
        todosLosDomicilios={domicilios}
        mesasConCarrito={mesasConCarrito}
        domiciliosConCarrito={domiciliosConCarrito}
        cajaLista={!!caja && !estadoCaja(caja).vencida}
        restauranteId={seleccionado.id}
        menu={menu}
        generadoEn={marcaDeTiempo()}
      />
    </DashboardShell>
  );
}
