'use client';

import type { Product } from '../app/[locale]/(auth)/pos/context/cart-context';
import { PlusCircle } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatearPesos } from '@/utils/Moneda';
import { useCart } from '../app/[locale]/(auth)/pos/context/cart-context';
import { products as productosEstaticos } from '../app/[locale]/(auth)/pos/data/products';

type ProductGridProps = {
  category: string;
  searchQuery: string;
  productos?: Product[];
};

export default function ProductGrid({
  category,
  searchQuery,
  productos,
}: ProductGridProps) {
  const { addToCart } = useCart();

  // Usar productos dinámicos si están disponibles, o los estáticos como fallback
  const todosLosProductos = productos || productosEstaticos;

  const filteredProducts = todosLosProductos.filter((product) => {
    const matchesCategory = category === 'all' || product.category === category;
    const matchesSearch = product.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
      {filteredProducts.map(product => (
        <Card
          key={product.id}
          // content-visibility: las tarjetas fuera de pantalla no se pintan hasta que se ven
          className="group relative cursor-pointer gap-0 overflow-hidden transition-transform duration-100 [contain-intrinsic-size:auto_280px] [content-visibility:auto] active:scale-95"
          onClick={() => addToCart(product)}
        >
          <div className="relative aspect-square bg-muted">
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
              <PlusCircle className="h-10 w-10 text-white" />
            </div>
            {/* img liviana: la foto ya viene en el tamaño justo; se decodifica sin frenar la pantalla */}
            <img
              src={product.image || '/placeholder.svg'}
              alt={product.name}
              loading="lazy"
              decoding="async"
              draggable={false}
              className="absolute inset-0 h-full w-full object-cover"
            />
            {product.stock !== null && product.stock !== undefined && (
              <span
                className={cn(
                  'absolute top-2 right-2 z-20 rounded-full px-2 py-0.5 text-xs font-semibold shadow-sm tabular-nums',
                  product.stock <= 0 ? 'bg-red-600 text-white' : product.stock <= 3 ? 'bg-amber-400 text-black' : 'bg-white/90 text-black',
                )}
              >
                {product.stock <= 0 ? 'Agotado' : `Quedan ${product.stock.toLocaleString('es-CO')}`}
              </span>
            )}
          </div>
          <CardContent className="px-3 pt-2 pb-3">
            <div>
              <h3 className="text-lg leading-snug font-semibold break-words">{product.name}</h3>
              <p className="text-xl font-bold text-foreground tabular-nums">{formatearPesos(product.price)}</p>
            </div>
          </CardContent>
        </Card>
      ))}

      {filteredProducts.length === 0 && (
        <div className="col-span-full py-12 text-center">
          <p className="text-muted-foreground">No se encontraron productos</p>
        </div>
      )}
    </div>
  );
}
