import type { Restaurante } from '@/types/database';

import Link from 'next/link';
import * as React from 'react';
import { RestaurantSwitcher } from '@/components/restaurant-switcher';
import { SearchForm } from '@/components/search-form';
import { SignOutButton } from '@/components/SignOutButton';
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

export type SeccionDashboard = 'mesas' | 'caja';

const secciones: { id: SeccionDashboard; title: string; path: string }[] = [
  { id: 'mesas', title: 'Mesas y Domicilios', path: '/dashboard' },
  { id: 'caja', title: 'Apertura y cierre de caja', path: '/dashboard/caja' },
];

export function AppSidebar({
  restaurantes,
  restauranteId,
  seccion,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  restaurantes: Restaurante[];
  restauranteId?: number;
  seccion: SeccionDashboard;
}) {
  const query = restauranteId ? `?restauranteId=${restauranteId}` : '';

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
              {secciones.map(item => (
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
        <SignOutButton className="w-full justify-start" />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
