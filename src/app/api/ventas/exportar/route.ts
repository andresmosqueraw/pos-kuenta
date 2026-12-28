import type { NextRequest } from 'next/server';
import ExcelJS from 'exceljs';
import { NextResponse } from 'next/server';
import { tieneAccesoRestaurante } from '@/services/acceso.service';
import { getVentasDelDia } from '@/services/ventas.service';
import { esDiaValido } from '@/utils/DiaTrabajo';
import { nombreMetodoPago } from '@/utils/MetodoPago';
import { nombreMesaConZona } from '@/utils/NombreMesa';

const FORMATO_PESOS = '"$"#,##0';
const FORMATO_FECHA_HORA = 'dd/mm/yyyy h:mm AM/PM';

/** Excel no guarda zona horaria: se escribe la hora de Colombia como si fuera la hora del archivo. */
function horaColombia(iso: string): Date {
  return new Date(new Date(iso).getTime() - 5 * 3_600_000);
}

function encabezado(hoja: ExcelJS.Worksheet) {
  const fila = hoja.getRow(1);
  fila.font = { bold: true };
  fila.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  hoja.views = [{ state: 'frozen', ySplit: 1 }];
}

export async function GET(request: NextRequest) {
  const restauranteId = Number(request.nextUrl.searchParams.get('restauranteId'));
  const dia = request.nextUrl.searchParams.get('dia') ?? undefined;

  if (!Number.isInteger(restauranteId) || restauranteId <= 0 || !esDiaValido(dia)) {
    return NextResponse.json({ error: 'Faltan el local o el día' }, { status: 400 });
  }
  if (!(await tieneAccesoRestaurante(restauranteId))) {
    return NextResponse.json({ error: 'Sin acceso a este local' }, { status: 403 });
  }

  const datos = await getVentasDelDia(restauranteId, dia);
  if (!datos) {
    return NextResponse.json({ error: 'No se pudieron cargar las ventas' }, { status: 500 });
  }

  const libro = new ExcelJS.Workbook();
  libro.creator = 'Kuenta POS';
  libro.created = new Date();

  // Hoja 1: una fila por venta
  const ventas = libro.addWorksheet('Ventas');
  ventas.columns = [
    { header: 'Venta #', key: 'id', width: 10 },
    { header: 'Fecha y hora', key: 'momento', width: 20, style: { numFmt: FORMATO_FECHA_HORA } },
    { header: 'Pedido', key: 'pedido', width: 14 },
    { header: 'Cliente', key: 'cliente', width: 22 },
    { header: 'Método de pago', key: 'metodo', width: 17 },
    { header: 'Total', key: 'total', width: 13, style: { numFmt: FORMATO_PESOS } },
    { header: 'Recibido', key: 'recibido', width: 13, style: { numFmt: FORMATO_PESOS } },
    { header: 'Cambio', key: 'cambio', width: 12, style: { numFmt: FORMATO_PESOS } },
    { header: 'Productos', key: 'productos', width: 60 },
    { header: 'Anulada', key: 'anulada', width: 40 },
  ];
  // De la más antigua a la más reciente, como se lleva un libro de ventas.
  // Las anuladas quedan en la lista (sin sumar al total) para que se vean.
  const todas = [...datos.ventas].reverse();
  const ordenadas = todas.filter(v => !v.anulada_en);
  for (const v of todas) {
    const fila = ventas.addRow({
      id: v.id,
      momento: horaColombia(v.momento),
      pedido: v.tipo === 'MESA' ? nombreMesaConZona({ numero_mesa: v.mesa, nombre: v.mesa_nombre, zona: v.zona }) : 'Domicilio',
      cliente: v.cliente ?? '',
      metodo: nombreMetodoPago(v.metodo_pago),
      total: Number(v.total),
      recibido: Number(v.dinero_recibido ?? v.total),
      cambio: Number(v.cambio_dado ?? 0),
      productos: v.items.map(i => `${i.cantidad} × ${i.nombre}`).join(', '),
      anulada: v.anulada_en ? `Anulada: ${v.motivo_anulacion ?? ''} (${v.anulada_por ?? ''})` : '',
    });
    if (v.anulada_en) {
      fila.font = { color: { argb: 'FF9CA3AF' }, strike: true };
    }
  }
  const filaTotal = ventas.addRow({ metodo: 'TOTAL', total: Number(datos.resumen.total) });
  filaTotal.font = { bold: true };
  encabezado(ventas);

  // Hoja 2: una fila por producto vendido
  const detalle = libro.addWorksheet('Detalle');
  detalle.columns = [
    { header: 'Venta #', key: 'id', width: 10 },
    { header: 'Fecha y hora', key: 'momento', width: 20, style: { numFmt: FORMATO_FECHA_HORA } },
    { header: 'Pedido', key: 'pedido', width: 14 },
    { header: 'Método de pago', key: 'metodo', width: 17 },
    { header: 'Producto', key: 'producto', width: 34 },
    { header: 'Cantidad', key: 'cantidad', width: 10 },
    { header: 'Precio', key: 'precio', width: 12, style: { numFmt: FORMATO_PESOS } },
    { header: 'Subtotal', key: 'subtotal', width: 13, style: { numFmt: FORMATO_PESOS } },
  ];
  for (const v of ordenadas) {
    for (const i of v.items) {
      detalle.addRow({
        id: v.id,
        momento: horaColombia(v.momento),
        pedido: v.tipo === 'MESA' ? nombreMesaConZona({ numero_mesa: v.mesa, nombre: v.mesa_nombre, zona: v.zona }) : 'Domicilio',
        metodo: nombreMetodoPago(v.metodo_pago),
        producto: i.nombre,
        cantidad: Number(i.cantidad),
        precio: Number(i.precio),
        subtotal: Number(i.subtotal),
      });
    }
  }
  encabezado(detalle);

  // Hoja 3: resumen del día
  const resumen = libro.addWorksheet('Resumen');
  resumen.columns = [
    { header: 'Concepto', key: 'concepto', width: 34 },
    { header: 'Cantidad', key: 'cantidad', width: 10 },
    { header: 'Valor', key: 'valor', width: 15, style: { numFmt: FORMATO_PESOS } },
  ];
  const r = datos.resumen;
  resumen.addRow({ concepto: `Día de trabajo ${dia} (5:00 a. m. a 4:59 a. m.)` });
  resumen.addRow({ concepto: 'Total vendido', cantidad: r.num_ventas, valor: Number(r.total) });
  for (const [metodo, total] of Object.entries(r.por_metodo)) {
    resumen.addRow({ concepto: `  ${nombreMetodoPago(metodo)}`, valor: Number(total) });
  }
  for (const [tipo, t] of Object.entries(r.por_tipo)) {
    resumen.addRow({ concepto: `  ${tipo === 'MESA' ? 'Mesas' : 'Domicilios'}`, cantidad: t.num, valor: Number(t.total) });
  }
  if (r.anuladas?.num) {
    resumen.addRow({ concepto: 'Ventas anuladas (no suman)', cantidad: r.anuladas.num, valor: Number(r.anuladas.total) });
  }
  resumen.addRow({});
  const tituloProductos = resumen.addRow({ concepto: 'Productos vendidos', cantidad: 'Cantidad', valor: 'Total' });
  tituloProductos.font = { bold: true };
  for (const p of datos.productos) {
    resumen.addRow({ concepto: p.nombre, cantidad: Number(p.cantidad), valor: Number(p.total) });
  }
  encabezado(resumen);

  const buffer = await libro.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="ventas-${restauranteId}-${dia}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
