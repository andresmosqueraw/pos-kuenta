// Lectura de un Excel de inventario: encuentra la fila de encabezados, las
// columnas de nombre, cantidad, precio y costo, y empareja cada fila con los
// productos del local (por nombre, tolerando tildes, espacios y errores pequeños).

export type FilaLeida = { fila: number; nombre: string; stock: number | null; precio: number | null; costo: number | null };

export type ProductoLocal = { productoId: number; nombre: string; stock: number | null };

export type FilaInventario = FilaLeida & {
  productoId: number | null;
  productoNombre: string | null;
  stockActual: number | null;
  coincidencia: 'exacta' | 'parecida' | 'nuevo' | 'sin_precio';
};

export type LecturaInventario = { filas: FilaInventario[]; avisos: string[] };

export function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function numero(v: unknown): number | null {
  if (typeof v === 'number') {
    return Number.isFinite(v) ? v : null;
  }
  if (typeof v !== 'string') {
    return null;
  }
  const limpio = v.replace(/[$\s]/g, '');
  if (!limpio) {
    return null;
  }
  // "1.234.567" o "1.234,50" (Colombia) → número
  const sinMiles = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(limpio) ? limpio.replace(/\./g, '').replace(',', '.') : limpio.replace(',', '.');
  const n = Number(sinMiles);
  return Number.isFinite(n) ? n : null;
}

type Columnas = { nombre: number; stock: number; precio: number | null; costoTotal: number | null; costoUnitario: number | null };

function buscarColumnas(encabezado: string[]): Columnas | null {
  const buscar = (patron: RegExp, excluir?: RegExp) =>
    encabezado.findIndex(h => patron.test(h) && !(excluir?.test(h)));
  const nombre = buscar(/nombre|producto|articulo|referencia|item|descripcion/, /codigo|sku|barras|unidad|marca|categoria/);
  const stock = buscar(/saldo inicial|stock|existencia|cantidad|inventario|unidades disponibles/, /costo|precio|valor/);
  if (nombre < 0 || stock < 0) {
    return null;
  }
  const precio = buscar(/precio/);
  const costoTotal = buscar(/costo total|valor total/);
  const costoUnitario = buscar(/costo/, /total/);
  return {
    nombre,
    stock,
    precio: precio >= 0 ? precio : null,
    costoTotal: costoTotal >= 0 ? costoTotal : null,
    costoUnitario: costoUnitario >= 0 ? costoUnitario : null,
  };
}

/** Lee las filas de la primera hoja que tenga encabezados de nombre y cantidad. */
export function leerFilasInventario(hojas: unknown[][][]): { filas: FilaLeida[]; avisos: string[] } {
  const avisos: string[] = [];
  for (const hoja of hojas) {
    for (let i = 0; i < Math.min(hoja.length, 15); i++) {
      const encabezado = (hoja[i] ?? []).map(c => normalizar(String(c ?? '')));
      const col = buscarColumnas(encabezado);
      if (!col) {
        continue;
      }
      const filas: FilaLeida[] = [];
      let costoIgualPrecio = 0;
      for (let j = i + 1; j < hoja.length; j++) {
        const r = hoja[j] ?? [];
        const nombre = String(r[col.nombre] ?? '').replace(/\s+/g, ' ').trim();
        if (!nombre) {
          continue;
        }
        const stock = numero(r[col.stock]);
        const precio = col.precio !== null ? numero(r[col.precio]) : null;
        let costo = col.costoUnitario !== null ? numero(r[col.costoUnitario]) : null;
        if (costo === null && col.costoTotal !== null && stock) {
          const total = numero(r[col.costoTotal]);
          costo = total !== null ? Math.round((total / stock) * 100) / 100 : null;
        }
        // Un "costo" igual al precio de venta no es costo real: no se guarda
        if (costo !== null && precio !== null && Math.abs(costo - precio) < 0.01) {
          costoIgualPrecio++;
          costo = null;
        }
        filas.push({ fila: j + 1, nombre, stock, precio, costo });
      }
      if (costoIgualPrecio > 0) {
        avisos.push(`En ${costoIgualPrecio} ${costoIgualPrecio === 1 ? 'producto' : 'productos'} el costo es igual al precio de venta, así que no se guardó como costo.`);
      }
      return { filas, avisos };
    }
  }
  avisos.push('No encontré las columnas de nombre del producto y cantidad (stock, saldo o existencia).');
  return { filas: [], avisos };
}

function distancia(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previo = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, previo + (a[i - 1] === b[j - 1] ? 0 : 1));
      previo = tmp;
    }
  }
  return d[b.length]!;
}

/** Empareja cada fila con un producto del local. */
export function emparejarInventario(filas: FilaLeida[], productos: ProductoLocal[]): FilaInventario[] {
  const porNombre = new Map(productos.map(p => [normalizar(p.nombre), p]));
  return filas.map((f) => {
    const clave = normalizar(f.nombre);
    let p = porNombre.get(clave);
    let coincidencia: FilaInventario['coincidencia'] = 'exacta';
    if (!p && clave.length >= 6) {
      // Error de escritura pequeño ("chaketa" / "chaqueta"): solo si hay un único candidato
      const candidatos = productos.filter(x => distancia(normalizar(x.nombre), clave) <= 2);
      if (candidatos.length === 1) {
        p = candidatos[0];
        coincidencia = 'parecida';
      }
    }
    if (!p) {
      coincidencia = f.precio && f.precio > 0 ? 'nuevo' : 'sin_precio';
    }
    return {
      ...f,
      productoId: p?.productoId ?? null,
      productoNombre: p?.nombre ?? null,
      stockActual: p?.stock ?? null,
      coincidencia,
    };
  });
}
