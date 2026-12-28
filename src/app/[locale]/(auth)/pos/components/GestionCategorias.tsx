'use client';

import type { CategoriaAdmin } from '@/services/menu-admin.service';
import { LayoutList } from 'lucide-react';
import { CategoriaForm } from '@/app/[locale]/(auth)/dashboard/administrar/AdminForms';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

/** Agregar, renombrar, ordenar y ocultar categorías del menú sin salir del punto de venta (solo administradores). */
export function GestionCategorias({ restauranteId, categorias }: { restauranteId: number; categorias: CategoriaAdmin[] }) {
  const ordenadas = [...categorias].sort((a, b) => (a.orden ?? 999) - (b.orden ?? 999) || a.nombre.localeCompare(b.nombre));
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" className="gap-2">
          <LayoutList className="size-4" />
          Categorías
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-xl">
        <SheetHeader className="border-b">
          <SheetTitle>Categorías del menú</SheetTitle>
          <SheetDescription>
            El orden define cómo aparecen en la pantalla de venta (menor primero). Desmarca «Visible» para ocultar una categoría sin borrar sus productos.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-3 overflow-y-auto p-4">
          <div className="rounded-md border border-dashed p-3">
            <p className="mb-2 text-sm font-medium">Nueva categoría</p>
            <CategoriaForm restauranteId={restauranteId} />
          </div>
          {ordenadas.map(c => (
            <CategoriaForm key={`${c.id}-${c.nombre}-${c.orden}-${c.visible}`} restauranteId={restauranteId} categoria={c} />
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
