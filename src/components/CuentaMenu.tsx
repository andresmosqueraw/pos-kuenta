'use client';

import type { Tema } from '@/utils/Tema';
import { ChevronsUpDown, LogOut, Moon, Plus, Settings, Sun } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import posthog from 'posthog-js';
import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import { createClient } from '@/libs/supabase/client';
import { cambiarTema, useTema } from '@/utils/Tema';

const OPCIONES_TEMA: { valor: Tema; etiqueta: string; icono: typeof Sun }[] = [
  { valor: 'light', etiqueta: 'Claro', icono: Sun },
  { valor: 'dark', etiqueta: 'Oscuro', icono: Moon },
];

/** Cuenta del usuario, abajo en el menú lateral: ajustes, crear local y cerrar sesión. */
export function CuentaMenu({ email }: { email?: string }) {
  const router = useRouter();
  const tema = useTema();
  const [ajustes, setAjustes] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const inicial = (email?.[0] ?? '?').toUpperCase();

  // Otra página (la de inicio) pudo dejar el modo oscuro puesto: aplicar el que eligió el usuario
  useEffect(() => {
    document.documentElement.classList.toggle('dark', tema === 'dark');
    document.body.classList.toggle('dark', tema === 'dark');
  }, [tema]);

  const cerrarSesion = async () => {
    setSaliendo(true);
    await createClient().auth.signOut();
    posthog.reset();
    router.replace('/');
    router.refresh();
  };

  return (
    <>
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton
                size="lg"
                className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
              >
                <div className="flex aspect-square size-8 items-center justify-center rounded-full bg-sidebar-primary text-sm font-semibold text-sidebar-primary-foreground">
                  {inicial}
                </div>
                <div className="flex min-w-0 flex-col gap-0.5 leading-none">
                  <span className="font-medium">Cuenta</span>
                  <span className="truncate text-xs text-muted-foreground">{email ?? 'Sin correo'}</span>
                </div>
                <ChevronsUpDown className="ml-auto" />
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
              {email && (
                <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{email}</DropdownMenuLabel>
              )}
              <DropdownMenuItem onSelect={() => setAjustes(true)}>
                <Settings />
                Ajustes
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/dashboard/locales/nuevo">
                  <Plus />
                  Crear otro local
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void cerrarSesion()} disabled={saliendo}>
                <LogOut />
                {saliendo ? 'Cerrando sesión…' : 'Cerrar sesión'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>

      <Dialog open={ajustes} onOpenChange={setAjustes}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Ajustes</DialogTitle>
            <DialogDescription>Se guardan en este equipo.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Apariencia</p>
            <div className="grid grid-cols-2 gap-2">
              {OPCIONES_TEMA.map(({ valor, etiqueta, icono: Icono }) => (
                <button
                  key={valor}
                  type="button"
                  onClick={() => cambiarTema(valor)}
                  aria-pressed={tema === valor}
                  className={`flex h-20 flex-col items-center justify-center gap-2 rounded-lg border-2 text-sm font-medium transition-colors ${
                    tema === valor ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted'
                  }`}
                >
                  <Icono className="size-5" />
                  {etiqueta}
                </button>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
