import type { RestauranteConRol } from '@/types/database';

import Link from 'next/link';
import * as React from 'react';
import { CuentaMenu } from '@/components/CuentaMenu';
import { RestaurantSwitcher } from '@/components/restaurant-switcher';
import { SearchForm } from '@/components/search-form';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar';

export type SeccionDashboard = 'mesas' | 'ventas' | 'caja' | 'administrar';

const secciones: { id: SeccionDashboard; title: string; path: string; soloAdmin?: boolean }[] = [
  { id: 'mesas', title: 'Mesas y Domicilios', path: '/dashboard' },
  { id: 'ventas', title: 'Ventas', path: '/dashboard/ventas' },
  { id: 'caja', title: 'Historial de caja', path: '/dashboard/caja' },
  { id: 'administrar', title: 'Administrar local', path: '/dashboard/administrar', soloAdmin: true },
];

export function tituloSeccion(seccion: SeccionDashboard): string {
  return secciones.find(s => s.id === seccion)?.title ?? '';
}

export function AppSidebar({
  restaurantes,
  restauranteId,
  seccion,
  email,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  restaurantes: RestauranteConRol[];
  restauranteId?: number;
  seccion: SeccionDashboard;
  email?: string;
}) {
  const query = restauranteId ? `?restauranteId=${restauranteId}` : '';
  const esAdmin = restaurantes.find(r => r.id === restauranteId)?.rol === 'admin';

  return (
    <Sidebar {...props}>
      <SidebarHeader>
        <RestaurantSwitcher restaurantes={restaurantes} />
        <SearchForm />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Local</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {secciones.filter(item => !item.soloAdmin || esAdmin).map(item => (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton asChild isActive={item.id === seccion}>
                    <Link href={`${item.path}${query}`}>{item.title}</Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <CuentaMenu email={email} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
