import type { RestauranteConRol } from '@/types/database';

import Link from 'next/link';
import * as React from 'react';
import { CuentaMenu } from '@/components/CuentaMenu';
import { PrecargaDashboard } from '@/components/PrecargaDashboard';
import { RestaurantSwitcher } from '@/components/restaurant-switcher';
import { SearchForm } from '@/components/search-form';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar';

export type SeccionDashboard = 'mesas' | 'ventas' | 'clientes' | 'reportes' | 'gastos' | 'proveedores' | 'nomina' | 'inventario' | 'caja' | 'transacciones' | 'documentos' | 'administrar';

const secciones: { id: SeccionDashboard; title: string; path: string; soloAdmin?: boolean }[] = [
  { id: 'mesas', title: 'Punto de venta', path: '/dashboard' },
  { id: 'ventas', title: 'Ventas', path: '/dashboard/ventas' },
  { id: 'clientes', title: 'Clientes', path: '/dashboard/clientes' },
  { id: 'reportes', title: 'Reportes', path: '/dashboard/reportes' },
  { id: 'gastos', title: 'Gastos', path: '/dashboard/gastos' },
  { id: 'proveedores', title: 'Proveedores', path: '/dashboard/proveedores' },
  { id: 'nomina', title: 'Nómina', path: '/dashboard/nomina', soloAdmin: true },
  { id: 'inventario', title: 'Inventario', path: '/dashboard/inventario' },
  { id: 'caja', title: 'Historial de caja', path: '/dashboard/caja' },
  { id: 'transacciones', title: 'Transacciones', path: '/dashboard/transacciones', soloAdmin: true },
  { id: 'documentos', title: 'Documentos', path: '/dashboard/documentos', soloAdmin: true },
  { id: 'administrar', title: 'Administrar local', path: '/dashboard/administrar', soloAdmin: true },
];

// Poner en true para mostrar de nuevo el buscador del menú lateral
const MOSTRAR_BUSCADOR = false;

export function tituloSeccion(seccion: SeccionDashboard): string {
  return secciones.find(s => s.id === seccion)?.title ?? '';
}

export function AppSidebar({
  restaurantes,
  restauranteId,
  seccion,
  email,
  generadoEn,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  restaurantes: RestauranteConRol[];
  restauranteId?: number;
  seccion: SeccionDashboard;
  email?: string;
  generadoEn: number;
}) {
  const query = restauranteId ? `?restauranteId=${restauranteId}` : '';
  const esAdmin = restaurantes.find(r => r.id === restauranteId)?.rol === 'admin';
  const visibles = secciones.filter(item => !item.soloAdmin || esAdmin);

  return (
    <Sidebar {...props}>
      <SidebarHeader>
        <div className="px-2 pt-1 pb-2 text-xl font-bold tracking-tight">Kuenta</div>
        <RestaurantSwitcher restaurantes={restaurantes} />
        {/* Buscador del menú: oculto por ahora */}
        {MOSTRAR_BUSCADOR && <SearchForm />}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {visibles.map(item => (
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
      <PrecargaDashboard
        secciones={visibles.map(item => item.path)}
        locales={restaurantes.map(r => r.id)}
        restauranteId={restauranteId}
        generadoEn={generadoEn}
      />
    </Sidebar>
  );
}
