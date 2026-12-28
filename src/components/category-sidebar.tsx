'use client';

import type React from 'react';

import type { CategoriaConSlug } from '@/services/producto.service';
import { ArrowLeft, Coffee, IceCream, LayoutGrid, Loader2, ShoppingBag, Utensils } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const EMPTY_CATEGORIAS: CategoriaConSlug[] = [];

type CategorySidebarProps = {
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  categorias?: CategoriaConSlug[];
};

type CategoryItem = {
  id: string;
  name: string;
  icon: React.ElementType;
};

// Categorías por defecto (fallback)
const categoriasEstaticas: CategoryItem[] = [
  {
    id: 'all',
    name: 'Todos',
    icon: LayoutGrid,
  },
  {
    id: 'food',
    name: 'Food',
    icon: Utensils,
  },
  {
    id: 'drinks',
    name: 'Drinks',
    icon: Coffee,
  },
  {
    id: 'desserts',
    name: 'Desserts',
    icon: IceCream,
  },
];

// Mapa de iconos por slug de categoría
const ICONOS_POR_CATEGORIA: Record<string, React.ElementType> = {
  all: LayoutGrid,
  food: Utensils,
  comida: Utensils,
  drinks: Coffee,
  bebidas: Coffee,
  desserts: IceCream,
  postres: IceCream,
  default: ShoppingBag,
};

export function BotonGuardarYVolver() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isNavigating, setIsNavigating] = useState(false);

  const handleBackToDashboard = () => {
    setIsNavigating(true);
    // Mantener el local seleccionado al volver a Mesas
    const restauranteId = searchParams.get('restauranteId');
    const dashboardUrl = restauranteId ? `/dashboard?restauranteId=${restauranteId}` : '/dashboard';
    // Mesas ya está precargada: abre al instante y se actualiza sola por detrás
    router.push(dashboardUrl);
  };

  return (
    <Button
      type="button"
      className="shrink-0 shadow-sm"
      onClick={handleBackToDashboard}
      disabled={isNavigating}
    >
      {isNavigating ? <Loader2 className="size-4 animate-spin" /> : <ArrowLeft className="size-4" />}
      {isNavigating ? 'Cargando...' : 'Guardar y volver'}
    </Button>
  );
}

/** Selector de categorías horizontal, abajo como un pie de página. */
export default function CategorySidebar({
  selectedCategory,
  onSelectCategory,
  categorias = EMPTY_CATEGORIAS,
  accion,
}: CategorySidebarProps & {
  /** Al final de la barra: «Editar categorías» (solo administradores) */
  accion?: React.ReactNode;
}) {
  // Construir lista de categorías dinámicamente
  const categoriasMostradas = useMemo(() => {
    if (categorias.length === 0) {
      return categoriasEstaticas;
    }
    return [
      { id: 'all', name: 'Todos', icon: LayoutGrid },
      ...categorias.map(cat => ({
        id: cat.slug,
        name: cat.nombre,
        icon: ICONOS_POR_CATEGORIA[cat.slug] || ShoppingBag,
      })),
    ] satisfies CategoryItem[];
  }, [categorias]);

  return (
    <nav aria-label="Categorías" className="shrink-0 border-t bg-background px-4 py-2">
      <div className="overflow-x-auto">
        <div className="mx-auto flex w-max gap-2">
          {categoriasMostradas.map((category) => {
            const Icon = category.icon;
            const activa = selectedCategory === category.id;
            return (
              <Button
                key={category.id}
                variant="ghost"
                aria-pressed={activa}
                className={cn(
                  'h-auto shrink-0 flex-col gap-1 border bg-transparent px-5 py-2 hover:bg-transparent',
                  activa
                    ? 'border-2 border-primary font-medium text-foreground'
                    : 'border-muted text-muted-foreground hover:border-muted-foreground hover:text-foreground',
                )}
                onClick={() => onSelectCategory(category.id)}
              >
                <Icon className="size-5" />
                <span className="text-sm whitespace-nowrap">{category.name}</span>
              </Button>
            );
          })}
          {accion}
        </div>
      </div>
    </nav>
  );
}
