import { createClient } from '@/libs/supabase/server';

export type ProductoInventario = {
  productoId: number;
  nombre: string;
  categoria: string | null;
  precio: number;
  stock: number | null;
  costo: number | null;
  disponible: boolean;
};

export type MovimientoInventario = {
  id: number;
  productoId: number;
  nombre: string;
  tipo: 'importacion' | 'ajuste' | 'venta';
  cantidad: number;
  stockResultante: number | null;
  nota: string | null;
  creadoEn: string;
};

/** Productos del local con su existencia (null = no lleva inventario). */
export async function getInventario(restauranteId: number): Promise<ProductoInventario[]> {
  const supabase = await createClient();
  const [{ data: productos, error }, { data: categorias }] = await Promise.all([
    supabase
      .from('producto_restaurante')
      .select('producto_id, precio_venta, stock, costo_unitario, disponible, producto:producto_id (nombre, precio, producto_categoria (categoria:categoria_id (id, nombre)))')
      .eq('restaurante_id', restauranteId)
      .eq('eliminado', false),
    supabase
      .from('categoria_restaurante')
      .select('categoria_id, orden')
      .eq('restaurante_id', restauranteId),
  ]);
  if (error) {
    console.error('❌ [getInventario]', error);
    return [];
  }
  const delLocal = new Map((categorias ?? []).map(c => [c.categoria_id, c.orden ?? 0]));

  type Fila = {
    producto_id: number;
    precio_venta: number | string | null;
    stock: number | string | null;
    costo_unitario: number | string | null;
    disponible: boolean;
    producto: { nombre: string; precio: number | string; producto_categoria: { categoria: { id: number; nombre: string } | null }[] } | null;
  };

  return ((productos ?? []) as unknown as Fila[])
    .filter(p => p.producto)
    .map((p) => {
      const cat = p.producto!.producto_categoria.map(pc => pc.categoria).filter((c): c is { id: number; nombre: string } => !!c && delLocal.has(c.id)).sort((a, b) => (delLocal.get(a.id) ?? 0) - (delLocal.get(b.id) ?? 0))[0];
      return {
        productoId: p.producto_id,
        nombre: p.producto!.nombre,
        categoria: cat?.nombre ?? null,
        precio: Number(p.precio_venta ?? p.producto!.precio),
        stock: p.stock === null ? null : Number(p.stock),
        costo: p.costo_unitario === null ? null : Number(p.costo_unitario),
        disponible: p.disponible,
        orden: cat ? (delLocal.get(cat.id) ?? 0) : Number.MAX_SAFE_INTEGER,
      };
    })
    // Mismo orden de categorías que en el POS
    .sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es'))
    .map(({ orden: _orden, ...p }) => p);
}

export async function getMovimientosInventario(restauranteId: number, limite = 30): Promise<MovimientoInventario[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('inventario_movimiento')
    .select('id, producto_id, tipo, cantidad, stock_resultante, nota, creado_en, producto:producto_id (nombre)')
    .eq('restaurante_id', restauranteId)
    .order('creado_en', { ascending: false })
    .order('id', { ascending: false })
    .limit(limite);
  if (error) {
    console.error('❌ [getMovimientosInventario]', error);
    return [];
  }
  return (data ?? []).map((m) => {
    const prod = (Array.isArray(m.producto) ? m.producto[0] : m.producto) as { nombre: string } | null;
    return {
      id: m.id,
      productoId: m.producto_id,
      nombre: prod?.nombre ?? '—',
      tipo: m.tipo as MovimientoInventario['tipo'],
      cantidad: Number(m.cantidad),
      stockResultante: m.stock_resultante === null ? null : Number(m.stock_resultante),
      nota: m.nota,
      creadoEn: m.creado_en,
    };
  });
}
