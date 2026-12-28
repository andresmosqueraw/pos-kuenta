import type { NextRequest } from 'next/server';
import ExcelJS from 'exceljs';
import { NextResponse } from 'next/server';
import { getRestaurantesPermitidos } from '@/services/acceso.service';
import { getGastosEntre } from '@/services/gastos.service';
import { nombreCategoria } from '@/utils/CategoriaGasto';
import { diaTrabajo } from '@/utils/DiaTrabajo';
import { resolverPeriodo } from '@/utils/PeriodoGastos';

const FORMATO_PESOS = '"$"#,##0';
const FORMATO_FECHA = 'dd/mm/yyyy';
const ORIGEN = { libreta: 'Libreta', factura: 'Factura', manual: 'A mano', nomina: 'Nómina' } as const;

/** Fecha sin hora (YYYY-MM-DD) como fecha de Excel, sin correrse por la zona horaria. */
const fecha = (dia: string) => new Date(`${dia}T00:00:00Z`);

function encabezado(hoja: ExcelJS.Worksheet) {
  const fila = hoja.getRow(1);
  fila.font = { bold: true };
  fila.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  hoja.views = [{ state: 'frozen', ySplit: 1 }];
}

const numero = (v: number | string | null | undefined) => (v === null || v === undefined ? null : Number(v));

/** Gastos de un periodo (año, semestre, trimestre, mes o día) de un local en Excel: detalle, resumen por día y por concepto. */
export async function GET(request: NextRequest) {
  const restauranteId = Number(request.nextUrl.searchParams.get('restauranteId'));
  if (!Number.isInteger(restauranteId) || restauranteId <= 0) {
    return NextResponse.json({ error: 'Falta el local' }, { status: 400 });
  }
  const q = request.nextUrl.searchParams;
  const rango = resolverPeriodo(
    { periodo: q.get('periodo') ?? undefined, fecha: q.get('fecha') ?? undefined, mes: q.get('mes') ?? undefined },
    diaTrabajo(new Date()),
  );
  const local = (await getRestaurantesPermitidos()).find(r => r.id === restauranteId);
  if (!local) {
    return NextResponse.json({ error: 'Sin acceso a este local' }, { status: 403 });
  }

  const { gastos, cierres } = await getGastosEntre(restauranteId, rango.desde, rango.hasta);
  const ordenados = [...gastos].sort((a, b) => a.dia.localeCompare(b.dia) || a.id - b.id);

  const libro = new ExcelJS.Workbook();
  libro.creator = 'Kuenta POS';
  libro.created = new Date();

  // Hoja 1: un renglón por gasto
  const detalle = libro.addWorksheet('Gastos');
  detalle.columns = [
    { header: 'Fecha', key: 'fecha', width: 12, style: { numFmt: FORMATO_FECHA } },
    { header: 'Concepto', key: 'concepto', width: 34 },
    { header: 'Cantidad', key: 'cantidad', width: 10 },
    { header: 'Proveedor', key: 'proveedor', width: 24 },
    { header: 'Tipo', key: 'tipo', width: 22 },
    { header: 'Origen', key: 'origen', width: 10 },
    { header: 'Valor', key: 'valor', width: 14, style: { numFmt: FORMATO_PESOS } },
  ];
  for (const g of ordenados) {
    detalle.addRow({
      fecha: fecha(g.dia),
      concepto: g.concepto,
      cantidad: g.cantidad,
      proveedor: g.proveedor ?? '',
      tipo: nombreCategoria(g.categoria),
      origen: ORIGEN[g.origen],
      valor: g.monto,
    });
  }
  const total = detalle.addRow({ origen: 'TOTAL', valor: ordenados.length ? { formula: `SUM(G2:G${ordenados.length + 1})`, result: gastos.reduce((s, g) => s + g.monto, 0) } : 0 });
  total.font = { bold: true };
  encabezado(detalle);
  detalle.autoFilter = { from: 'A1', to: `G${Math.max(1, ordenados.length + 1)}` };

  // Hoja 2: un renglón por día, con el cierre anotado en la libreta
  const porDia = libro.addWorksheet('Por día');
  porDia.columns = [
    { header: 'Fecha', key: 'fecha', width: 12, style: { numFmt: FORMATO_FECHA } },
    { header: 'Gastos', key: 'num', width: 8 },
    { header: 'Suma de gastos', key: 'suma', width: 15, style: { numFmt: FORMATO_PESOS } },
    { header: 'Gastos anotados', key: 'anotados', width: 15, style: { numFmt: FORMATO_PESOS } },
    { header: 'Diferencia', key: 'diferencia', width: 13, style: { numFmt: FORMATO_PESOS } },
    { header: 'Efectivo', key: 'efectivo', width: 13, style: { numFmt: FORMATO_PESOS } },
    { header: 'Nequi', key: 'nequi', width: 13, style: { numFmt: FORMATO_PESOS } },
    { header: 'QR', key: 'qr', width: 13, style: { numFmt: FORMATO_PESOS } },
    { header: 'Daviplata', key: 'daviplata', width: 13, style: { numFmt: FORMATO_PESOS } },
    { header: 'Venta total', key: 'venta', width: 14, style: { numFmt: FORMATO_PESOS } },
    { header: 'Personal', key: 'personal', width: 60 },
  ];
  const cierrePorDia = new Map(cierres.map(c => [c.dia, c]));
  const dias = [...new Set([...gastos.map(g => g.dia), ...cierres.map(c => c.dia)])].sort();
  for (const dia of dias) {
    const lista = gastos.filter(g => g.dia === dia);
    const suma = lista.reduce((s, g) => s + g.monto, 0);
    const c = cierrePorDia.get(dia);
    const anotados = numero(c?.gastos_anotados);
    porDia.addRow({
      fecha: fecha(dia),
      num: lista.length,
      suma,
      anotados,
      diferencia: anotados === null ? null : suma - anotados,
      efectivo: numero(c?.efectivo),
      nequi: numero(c?.nequi),
      qr: numero(c?.qr),
      daviplata: numero(c?.daviplata),
      venta: numero(c?.venta_total),
      personal: (c?.personal ?? []).map(p => `${p.rol}: ${p.nombres.join(', ')}`).join(' · '),
    });
  }
  encabezado(porDia);

  // Hoja 3: en qué se gasta más
  const porConcepto = libro.addWorksheet('Por concepto');
  porConcepto.columns = [
    { header: 'Concepto', key: 'concepto', width: 34 },
    { header: 'Veces', key: 'veces', width: 8 },
    { header: 'Total', key: 'total', width: 15, style: { numFmt: FORMATO_PESOS } },
  ];
  const conceptos = new Map<string, { nombre: string; veces: number; total: number }>();
  for (const g of gastos) {
    const clave = g.concepto.trim().toLowerCase();
    const actual = conceptos.get(clave) ?? { nombre: g.concepto.trim(), veces: 0, total: 0 };
    actual.veces++;
    actual.total += g.monto;
    conceptos.set(clave, actual);
  }
  for (const c of [...conceptos.values()].sort((a, b) => b.total - a.total)) {
    porConcepto.addRow({ concepto: c.nombre, veces: c.veces, total: c.total });
  }
  encabezado(porConcepto);

  const nombreArchivo = `gastos-${local.nombre.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\W+/g, '-').toLowerCase()}-${rango.periodo === 'anio' ? rango.desde.slice(0, 4) : rango.periodo === 'mes' ? rango.desde.slice(0, 7) : rango.periodo === 'dia' ? rango.desde : `${rango.periodo}-${rango.desde.slice(0, 7)}`}.xlsx`;
  const buffer = await libro.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nombreArchivo}"`,
      'Cache-Control': 'no-store',
    },
  });
}
