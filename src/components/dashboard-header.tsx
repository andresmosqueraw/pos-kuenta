'use client';

import { useEffect, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from '@/components/ui/breadcrumb';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { useRestaurant } from '@/contexts/RestaurantContext';

// Fecha y hora del encabezado: ocultas por ahora (poner en true para mostrarlas de nuevo)
const MOSTRAR_RELOJ = false;

export function DashboardHeader({ titulo = 'Mesas y Domicilios', accion }: { titulo?: string; accion?: React.ReactNode }) {
  const { selectedRestaurant } = useRestaurant();
  const [currentTime, setCurrentTime] = useState<Date | null>(null);
  useEffect(() => {
    if (!MOSTRAR_RELOJ) {
      return;
    }
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('es-ES', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-card/50 backdrop-blur-sm">
      <div className="relative flex h-16 shrink-0 items-center gap-2 px-4">
        <div className="flex min-w-0 items-center gap-2">
          <SidebarTrigger className="-ml-1" />
          <Separator
            orientation="vertical"
            className="mr-2 data-[orientation=vertical]:h-4"
          />
          <div className="flex min-w-0 items-center gap-3">
            <Breadcrumb className="min-w-0">
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbPage className="block truncate text-base font-bold sm:text-lg">
                    {titulo}
                    {selectedRestaurant && (
                      <span className="ml-2">
                        -
                        {' '}
                        <span className="font-bold">{selectedRestaurant.nombre}</span>
                      </span>
                    )}
                  </BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>
        </div>

        <div className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-3">
          <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/20 px-2 py-0.5 text-xs font-medium text-emerald-500 xl:inline-block">
            EN VIVO
          </span>
          <h1 className="hidden text-xl font-bold tracking-tight text-foreground xl:block">Kuenta</h1>
        </div>

        <div className="ml-auto flex items-center gap-4">
          {currentTime && (
            <div className="hidden flex-col items-end font-mono text-sm sm:flex">
              <span className="text-xs text-muted-foreground">{formatDate(currentTime)}</span>
              <span className="text-foreground tabular-nums">{formatTime(currentTime)}</span>
            </div>
          )}

          {accion}
        </div>
      </div>
    </header>
  );
}
