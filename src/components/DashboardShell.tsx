import type { SeccionDashboard } from '@/components/app-sidebar';
import type { RestauranteConRol } from '@/types/database';
import { AppSidebar, tituloSeccion } from '@/components/app-sidebar';
import { DashboardHeader } from '@/components/dashboard-header';
import { RestaurantUrlSync } from '@/components/RestaurantUrlSync';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { RestaurantProvider } from '@/contexts/RestaurantContext';

export function DashboardShell({
  restaurantes,
  restauranteSeleccionado,
  seccion,
  children,
}: {
  restaurantes: RestauranteConRol[];
  restauranteSeleccionado: RestauranteConRol | undefined;
  seccion: SeccionDashboard;
  children: React.ReactNode;
}) {
  return (
    <RestaurantProvider defaultRestaurant={restauranteSeleccionado}>
      <RestaurantUrlSync restaurantes={restaurantes} />
      <SidebarProvider defaultOpen={false}>
        <AppSidebar
          restaurantes={restaurantes}
          restauranteId={restauranteSeleccionado?.id}
          seccion={seccion}
        />
        <SidebarInset>
          <DashboardHeader titulo={tituloSeccion(seccion)} />
          {children}
        </SidebarInset>
      </SidebarProvider>
    </RestaurantProvider>
  );
}
