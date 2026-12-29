import type { SeccionDashboard } from '@/components/app-sidebar';
import type { RestauranteConRol } from '@/types/database';
import { AppSidebar, tituloSeccion } from '@/components/app-sidebar';
import { AvisosPago } from '@/components/AvisosPago';
import { DashboardHeader } from '@/components/dashboard-header';
import { IdentificarPostHog } from '@/components/IdentificarPostHog';
import { RestaurantUrlSync } from '@/components/RestaurantUrlSync';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { RestaurantProvider } from '@/contexts/RestaurantContext';
import { getClaimsActuales } from '@/libs/supabase/server';
import { getEmailActual } from '@/services/local-seleccionado';
import { marcaDeTiempo } from '@/utils/Tiempo';

export async function DashboardShell({
  restaurantes,
  restauranteSeleccionado,
  seccion,
  accion,
  children,
}: {
  restaurantes: RestauranteConRol[];
  restauranteSeleccionado: RestauranteConRol | undefined;
  seccion: SeccionDashboard;
  /** Botón del encabezado (en Mesas: abrir o cerrar caja). */
  accion?: React.ReactNode;
  children: React.ReactNode;
}) {
  const email = await getEmailActual();
  const usuarioId = (await getClaimsActuales())?.sub as string | undefined;
  return (
    <RestaurantProvider defaultRestaurant={restauranteSeleccionado}>
      <RestaurantUrlSync restaurantes={restaurantes} />
      <IdentificarPostHog
        usuarioId={usuarioId}
        local={restauranteSeleccionado ? { id: restauranteSeleccionado.id, nombre: restauranteSeleccionado.nombre, rol: restauranteSeleccionado.rol } : undefined}
      />
      <SidebarProvider defaultOpen={false}>
        <AppSidebar
          restaurantes={restaurantes}
          restauranteId={restauranteSeleccionado?.id}
          seccion={seccion}
          email={email}
          generadoEn={marcaDeTiempo()}
        />
        <SidebarInset>
          <DashboardHeader titulo={tituloSeccion(seccion)} accion={accion} />
          {children}
          {restauranteSeleccionado && <AvisosPago restauranteId={restauranteSeleccionado.id} />}
        </SidebarInset>
      </SidebarProvider>
    </RestaurantProvider>
  );
}
