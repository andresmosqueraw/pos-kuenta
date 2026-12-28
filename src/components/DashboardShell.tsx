import type { SeccionDashboard } from '@/components/app-sidebar';
import type { RestauranteConRol } from '@/types/database';
import { AppSidebar, tituloSeccion } from '@/components/app-sidebar';
import { DashboardHeader } from '@/components/dashboard-header';
import { RestaurantUrlSync } from '@/components/RestaurantUrlSync';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { RestaurantProvider } from '@/contexts/RestaurantContext';
import { createClient } from '@/libs/supabase/server';
import { getEmailActual } from '@/services/local-seleccionado';
import { marcaDeTiempo } from '@/utils/Tiempo';

/** true si todos los puestos del local tienen nombre propio (cajas de una tienda): no son mesas. */
async function vendeSinMesas(restauranteId: number): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.from('mesa').select('nombre').eq('restaurante_id', restauranteId);
  return Boolean(data?.length) && data!.every(m => Boolean(m.nombre?.trim()));
}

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
  const sinMesas = restauranteSeleccionado ? await vendeSinMesas(restauranteSeleccionado.id) : false;
  return (
    <RestaurantProvider defaultRestaurant={restauranteSeleccionado}>
      <RestaurantUrlSync restaurantes={restaurantes} />
      <SidebarProvider defaultOpen={false}>
        <AppSidebar
          restaurantes={restaurantes}
          restauranteId={restauranteSeleccionado?.id}
          seccion={seccion}
          email={email}
          generadoEn={marcaDeTiempo()}
          sinMesas={sinMesas}
        />
        <SidebarInset>
          <DashboardHeader titulo={tituloSeccion(seccion, sinMesas)} accion={accion} />
          {children}
        </SidebarInset>
      </SidebarProvider>
    </RestaurantProvider>
  );
}
