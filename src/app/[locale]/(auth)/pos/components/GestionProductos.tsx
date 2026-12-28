'use client';

import type { CategoriaAdmin, ProductoAdmin } from '@/services/menu-admin.service';
import { Pencil, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ProductoForm } from '@/app/[locale]/(auth)/dashboard/administrar/AdminForms';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

export type GestionProductosDatos = {
  restauranteId: number;
  categorias: CategoriaAdmin[];
  productos: ProductoAdmin[];
};

function normalizar(texto: string) {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

/** Agregar, editar y eliminar productos sin salir del POS (solo administradores). */
export function GestionProductos({ restauranteId, categorias, productos }: GestionProductosDatos) {
  const [busqueda, setBusqueda] = useState('');
  const categoriasSelect = useMemo(() => categorias.map(c => ({ id: c.id, nombre: c.nombre })), [categorias]);
  const nombreCategoria = useMemo(() => new Map(categorias.map(c => [c.id, c.nombre])), [categorias]);

  const filtrados = useMemo(() => {
    const q = normalizar(busqueda.trim());
    if (!q) {
      return productos;
    }
    return productos.filter(p =>
      normalizar(p.nombre).includes(q)
      || normalizar(nombreCategoria.get(p.categoriaId ?? -1) ?? '').includes(q));
  }, [busqueda, productos, nombreCategoria]);

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Pencil className="size-4" />
          Productos
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-3xl">
        <SheetHeader className="border-b">
          <SheetTitle>Productos del local</SheetTitle>
          <SheetDescription>
            Los cambios se ven en el POS al guardar. El pedido de la mesa no se pierde.
            Desmarca &quot;Disponible&quot; para ocultar un producto un rato, o usa la papelera para eliminarlo.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-4 overflow-y-auto p-4">
          {categoriasSelect.length > 0
            ? (
                <div className="rounded-md border border-dashed p-3">
                  <p className="mb-2 text-sm font-medium">Nuevo producto</p>
                  <ProductoForm restauranteId={restauranteId} categorias={categoriasSelect} />
                </div>
              )
            : <p className="text-sm text-muted-foreground">Crea primero una categoría con «Editar categorías», en la barra de abajo.</p>}

          <div className="relative">
            <Search className="absolute top-2.5 left-2 size-4 text-muted-foreground" />
            <Input
              placeholder={`Buscar entre ${productos.length} productos...`}
              className="pl-8"
              value={busqueda}
              onChange={e => setBusqueda(e.target.value)}
              aria-label="Buscar productos"
            />
          </div>

          <div className="flex flex-col gap-3">
            {filtrados.map(p => (
              <ProductoForm
                key={`${p.id}-${p.nombre}-${p.precio}-${p.categoriaId}-${p.disponible}-${p.imagen}`}
                restauranteId={restauranteId}
                categorias={categoriasSelect}
                producto={p}
              />
            ))}
            {filtrados.length === 0 && (
              <p className="text-sm text-muted-foreground">No hay productos que coincidan con la búsqueda.</p>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
