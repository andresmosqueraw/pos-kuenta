'use client';

import type { Restaurante } from '@/types/database';
import { Check, ChevronsUpDown } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { LogoLocal } from '@/components/logo-local';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import { useRestaurant } from '@/contexts/RestaurantContext';

export function RestaurantSwitcher({
  restaurantes,
}: {
  restaurantes: Restaurante[];
}) {
  const { selectedRestaurant, setSelectedRestaurant } = useRestaurant();
  const router = useRouter();
  const pathname = usePathname();

  const handleSelectRestaurant = (restaurante: Restaurante) => {
    setSelectedRestaurant(restaurante);

    // Actualizar la URL con el restauranteId, quedándonos en la misma sección del dashboard
    if (pathname?.includes('/dashboard')) {
      const newUrl = `${pathname}?restauranteId=${restaurante.id}`;
      // Ya precargado: se ve al instante y se actualiza por detrás si venía de la memoria
      router.push(newUrl);
    }
  };

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <LogoLocal local={selectedRestaurant} />
              <span className="truncate font-medium">
                {selectedRestaurant?.nombre || 'Elegir local'}
              </span>
              <ChevronsUpDown className="ml-auto" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width)"
            align="start"
          >
            {restaurantes.length === 0
              ? (
                  <DropdownMenuItem disabled>
                    No tienes locales asignados
                  </DropdownMenuItem>
                )
              : (
                  restaurantes.map(restaurante => (
                    <DropdownMenuItem
                      key={restaurante.id}
                      onSelect={() => handleSelectRestaurant(restaurante)}
                    >
                      <LogoLocal local={restaurante} className="size-7 rounded-md" />
                      <div className="flex flex-col">
                        <span className="font-medium">{restaurante.nombre}</span>
                        {restaurante.direccion && (
                          <span className="text-xs text-muted-foreground">
                            {restaurante.direccion}
                          </span>
                        )}
                      </div>
                      {selectedRestaurant?.id === restaurante.id && (
                        <Check className="ml-auto size-4" />
                      )}
                    </DropdownMenuItem>
                  ))
                )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
