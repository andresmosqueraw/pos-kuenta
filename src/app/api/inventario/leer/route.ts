import type { NextRequest } from 'next/server';
import { Buffer } from 'node:buffer';
import ExcelJS from 'exceljs';
import { NextResponse } from 'next/server';
import { esAdminRestaurante } from '@/services/acceso.service';
import { getInventario } from '@/services/inventario.service';
import { emparejarInventario, leerFilasInventario } from '@/utils/ImportarInventario';

const MAXIMO = 10 * 1024 * 1024;

/** Lee un Excel de inventario y devuelve cada fila emparejada con los productos del local (sin guardar nada). */
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const restauranteId = Number(form?.get('restauranteId'));
  const archivo = form?.get('archivo');
  if (!Number.isInteger(restauranteId) || restauranteId <= 0 || !(archivo instanceof File)) {
    return NextResponse.json({ error: 'Falta el archivo.' }, { status: 400 });
  }
  if (!(await esAdminRestaurante(restauranteId))) {
    return NextResponse.json({ error: 'Solo el administrador del local puede importar inventario.' }, { status: 403 });
  }
  if (archivo.size > MAXIMO) {
    return NextResponse.json({ error: 'El archivo pesa más de 10 MB.' }, { status: 400 });
  }

  const libro = new ExcelJS.Workbook();
  try {
    const datos = await archivo.arrayBuffer();
    if (/\.csv$/i.test(archivo.name)) {
      const { Readable } = await import('node:stream');
      await libro.csv.read(Readable.from(Buffer.from(datos)));
    } else {
      await libro.xlsx.load(datos);
    }
  } catch {
    return NextResponse.json({ error: 'No pude abrir el archivo. Guárdalo como Excel (.xlsx) o CSV e intenta de nuevo.' }, { status: 400 });
  }

  const hojas: unknown[][][] = libro.worksheets.map((ws) => {
    const filas: unknown[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const valores = (row.values as unknown[]).slice(1).map((c) => {
        if (c && typeof c === 'object') {
          const o = c as { result?: unknown; richText?: { text: string }[]; text?: string };
          return o.result ?? o.richText?.map(t => t.text).join('') ?? o.text ?? null;
        }
        return c;
      });
      filas[n - 1] = valores;
    });
    return Array.from(filas, f => f ?? []);
  });

  const { filas, avisos } = leerFilasInventario(hojas);
  const productos = await getInventario(restauranteId);
  return NextResponse.json({
    filas: emparejarInventario(filas, productos.map(p => ({ productoId: p.productoId, nombre: p.nombre, stock: p.stock }))),
    avisos,
  });
}
