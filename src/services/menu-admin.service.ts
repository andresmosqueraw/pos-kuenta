import { createClient } from '@/libs/supabase/server';
import { asignarImagenAProducto } from '@/services/producto.service';

export type CategoriaAdmin = { id: number; nombre: string; orden: number | null; visible: boolean | null };
export type ProductoAdmin = {
  id: number;
  nombre: string;
  precio: number;
  categoriaId: number | null;
  disponible: boolean;
  /** Foto que se ve en el POS (la propia o la asignada por nombre). */
  imagen: string;
  imagenPropia: boolean;
};

/** Categorías y productos de un local para editarlos (incluye los no disponibles, no los eliminados). */
export async function getMenuAdmin(restauranteId: number): Promise<{ categorias: CategoriaAdmin[]; productos: ProductoAdmin[] }> {
  const supabase = await createClient();
  const [categorias, productos] = await Promise.all([
    supabase
      .from('categoria_restaurante')
      .select('categoria_id, orden, visible, categoria:categoria_id (nombre)')
      .eq('restaurante_id', restauranteId)
      .order('orden', { nullsFirst: false }),
    supabase
      .from('producto_restaurante')
      .select('producto_id, precio_venta, disponible, imagen_url, producto:producto_id (nombre, precio)')
      .eq('restaurante_id', restauranteId)
      .eq('eliminado', false),
  ]);

  const cats = (categorias.data ?? []).map((c) => {
    const cat = Array.isArray(c.categoria) ? c.categoria[0] : c.categoria;
    return { id: c.categoria_id as number, nombre: (cat?.nombre as string) ?? '', orden: c.orden as number | null, visible: c.visible as boolean | null };
  });
  const catIds = cats.map(c => c.id);
  const prodIds = (productos.data ?? []).map(p => p.producto_id as number);

  const { data: prodCats } = prodIds.length && catIds.length
    ? await supabase.from('producto_categoria').select('producto_id, categoria_id').in('producto_id', prodIds).in('categoria_id', catIds)
    : { data: [] as { producto_id: number; categoria_id: number }[] };
  const catDeProducto = new Map((prodCats ?? []).map(pc => [pc.producto_id as number, pc.categoria_id as number]));

  const prods = (productos.data ?? []).map((p) => {
    const prod = Array.isArray(p.producto) ? p.producto[0] : p.producto;
    return {
      id: p.producto_id as number,
      nombre: (prod?.nombre as string) ?? '',
      precio: Number(p.precio_venta ?? prod?.precio ?? 0),
      categoriaId: catDeProducto.get(p.producto_id as number) ?? null,
      disponible: p.disponible !== false,
      imagen: (p.imagen_url as string | null) ?? asignarImagenAProducto((prod?.nombre as string) ?? '', p.producto_id as number),
      imagenPropia: !!p.imagen_url,
    };
  });

  const orden = new Map(cats.map((c, i) => [c.id, i]));
  prods.sort((a, b) =>
    (orden.get(a.categoriaId ?? -1) ?? 999) - (orden.get(b.categoriaId ?? -1) ?? 999)
    || a.nombre.localeCompare(b.nombre, 'es'));

  return { categorias: cats, productos: prods };
}
