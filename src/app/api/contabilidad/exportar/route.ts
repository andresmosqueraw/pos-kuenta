import type { NextRequest } from 'next/server';
import ExcelJS from 'exceljs';
import { NextResponse } from 'next/server';
import { createClient } from '@/libs/supabase/server';
import { getRestaurantesPermitidos } from '@/services/acceso.service';
import { getGastosEntre } from '@/services/gastos.service';
import { getVentasContables } from '@/services/reportes.service';
import { nombreCategoria } from '@/utils/CategoriaGasto';
import { nombreMetodoPago } from '@/utils/MetodoPago';

const FORMATO_PESOS = '"$"#,##0';
const FORMATO_FECHA = 'dd/mm/yyyy';
const FORMATO_FECHA_HORA = 'dd/mm/yyyy h:mm AM/PM';
const ORIGEN = { libreta: 'Libreta', factura: 'Factura', manual: 'A mano', nomina: 'Nómina' } as const;

/** Fecha sin hora (YYYY-MM-DD) como fecha de Excel, sin correrse por la zona horaria. */
const fecha = (dia: string) => new Date(`${dia}T00:00:00Z`);
/** Excel no guarda zona horaria: se escribe la hora de Colombia como si fuera la hora del archivo. */
const horaColombia = (iso: string) => new Date(new Date(iso).getTime() - 5 * 3_600_000);

function encabezado(hoja: ExcelJS.Worksheet) {
  const fila = hoja.getRow(1);
  fila.font = { bold: true };
  fila.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  hoja.views = [{ state: 'frozen', ySplit: 1 }];
}

function siguienteMes(mes: string) {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
}

/**
 * Excel del mes para la contadora: ventas con base e impuesto, resumen diario,
 * facturas electrónicas, notas crédito, gastos y un comprobante contable
 * (débito/crédito) cuyas cuentas salen de la hoja «Cuentas», que ella puede cambiar.
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const restauranteId = Number(q.get('restauranteId'));
  const mes = q.get('mes') ?? '';
  if (!Number.isInteger(restauranteId) || restauranteId <= 0 || !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(mes)) {
    return NextResponse.json({ error: 'Faltan el local o el mes' }, { status: 400 });
  }
  const local = (await getRestaurantesPermitidos()).find(r => r.id === restauranteId);
  if (!local) {
    return NextResponse.json({ error: 'Sin acceso a este local' }, { status: 403 });
  }

  const desde = `${mes}-01`;
  const hasta = `${siguienteMes(mes)}-01`;
  const supabase = await createClient();
  const [ventas, { gastos }, restaurante, facturas, notas] = await Promise.all([
    getVentasContables(restauranteId, desde, hasta),
    getGastosEntre(restauranteId, desde, hasta),
    supabase.from('restaurante').select('impuesto_codigo, impuesto_tarifa').eq('id', restauranteId).maybeSingle(),
    supabase
      .from('factura_electronica')
      .select('numero, tipo, dia, cliente, total, cufe, url_publica, creado_en, venta_id')
      .eq('restaurante_id', restauranteId)
      .eq('estado', 'emitida')
      .gte('creado_en', `${desde}T05:00:00Z`)
      .lt('creado_en', `${hasta}T05:00:00Z`)
      .order('creado_en'),
    supabase
      .from('nota_credito')
      .select('numero, venta_id, motivo, total, cude, url_publica, creado_en, factura:factura_id (numero)')
      .eq('restaurante_id', restauranteId)
      .eq('estado', 'emitida')
      .gte('creado_en', `${desde}T05:00:00Z`)
      .lt('creado_en', `${hasta}T05:00:00Z`)
      .order('creado_en'),
  ]);
  if (!ventas) {
    return NextResponse.json({ error: 'No se pudieron cargar las ventas' }, { status: 500 });
  }

  const codigoImpuesto = restaurante.data?.impuesto_codigo as '01' | '04' | null | undefined;
  const tarifa = codigoImpuesto ? Number(restaurante.data?.impuesto_tarifa ?? 0) : 0;
  const nombreImpuesto = codigoImpuesto === '04' ? 'INC' : codigoImpuesto === '01' ? 'IVA' : 'Impuesto';
  const base = (total: number) => (tarifa > 0 ? Math.round(total / (1 + tarifa / 100)) : total);

  const libro = new ExcelJS.Workbook();
  libro.creator = 'Kuenta POS';
  libro.created = new Date();

  // Hoja 1: una fila por venta (las anuladas se ven pero no suman)
  const hojaVentas = libro.addWorksheet('Ventas');
  hojaVentas.columns = [
    { header: 'Fecha y hora', key: 'momento', width: 20, style: { numFmt: FORMATO_FECHA_HORA } },
    { header: 'Día de trabajo', key: 'dia', width: 13, style: { numFmt: FORMATO_FECHA } },
    { header: 'Venta #', key: 'id', width: 10 },
    { header: 'Método de pago', key: 'metodo', width: 17 },
    { header: 'Base', key: 'base', width: 13, style: { numFmt: FORMATO_PESOS } },
    { header: `${nombreImpuesto}${tarifa ? ` ${tarifa} %` : ''}`, key: 'impuesto', width: 12, style: { numFmt: FORMATO_PESOS } },
    { header: 'Total', key: 'total', width: 13, style: { numFmt: FORMATO_PESOS } },
    { header: 'Factura electrónica', key: 'factura', width: 18 },
    { header: 'Nota crédito', key: 'nota', width: 14 },
    { header: 'Estado', key: 'estado', width: 40 },
  ];
  type Dia = { ventas: number; efectivo: number; otros: number; total: number };
  const porDia = new Map<string, Dia>();
  for (const v of ventas) {
    const total = Number(v.total);
    const fila = hojaVentas.addRow({
      momento: horaColombia(v.momento),
      dia: fecha(v.dia),
      id: v.id,
      metodo: nombreMetodoPago(v.metodo_pago),
      base: v.anulada ? null : base(total),
      impuesto: v.anulada ? null : total - base(total),
      total: v.anulada ? null : total,
      factura: v.factura ?? '',
      nota: v.nota_credito ?? '',
      estado: v.anulada ? `Anulada (${total.toLocaleString('es-CO')}): ${v.motivo_anulacion ?? ''}` : '',
    });
    if (v.anulada) {
      fila.font = { color: { argb: 'FF9CA3AF' } };
      continue;
    }
    const d = porDia.get(v.dia) ?? { ventas: 0, efectivo: 0, otros: 0, total: 0 };
    d.ventas += 1;
    d.total += total;
    if (v.metodo_pago === 'efectivo') {
      d.efectivo += total;
    } else {
      d.otros += total;
    }
    porDia.set(v.dia, d);
  }
  const totalVentas = [...porDia.values()].reduce((s, d) => s + d.total, 0);
  const filaTotalVentas = hojaVentas.addRow({ metodo: 'TOTAL', base: base(totalVentas), impuesto: totalVentas - base(totalVentas), total: totalVentas });
  filaTotalVentas.font = { bold: true };
  encabezado(hojaVentas);

  // Hoja 2: resumen por día (lo que normalmente se registra como un comprobante diario)
  const hojaDias = libro.addWorksheet('Resumen diario');
  hojaDias.columns = [
    { header: 'Día', key: 'dia', width: 12, style: { numFmt: FORMATO_FECHA } },
    { header: 'Ventas', key: 'ventas', width: 9 },
    { header: 'Efectivo', key: 'efectivo', width: 14, style: { numFmt: FORMATO_PESOS } },
    { header: 'Transferencias / tarjeta', key: 'otros', width: 22, style: { numFmt: FORMATO_PESOS } },
    { header: 'Base', key: 'base', width: 14, style: { numFmt: FORMATO_PESOS } },
    { header: nombreImpuesto, key: 'impuesto', width: 12, style: { numFmt: FORMATO_PESOS } },
    { header: 'Total', key: 'total', width: 14, style: { numFmt: FORMATO_PESOS } },
    { header: 'Gastos', key: 'gastos', width: 14, style: { numFmt: FORMATO_PESOS } },
  ];
  const gastosPorDia = new Map<string, number>();
  for (const g of gastos) {
    gastosPorDia.set(g.dia, (gastosPorDia.get(g.dia) ?? 0) + Number(g.monto));
  }
  const dias = [...new Set([...porDia.keys(), ...gastosPorDia.keys()])].sort();
  for (const dia of dias) {
    const d = porDia.get(dia) ?? { ventas: 0, efectivo: 0, otros: 0, total: 0 };
    hojaDias.addRow({ dia: fecha(dia), ventas: d.ventas, efectivo: d.efectivo, otros: d.otros, base: base(d.total), impuesto: d.total - base(d.total), total: d.total, gastos: gastosPorDia.get(dia) ?? 0 });
  }
  encabezado(hojaDias);

  // Hoja 3: facturas electrónicas
  const hojaFacturas = libro.addWorksheet('Facturas electrónicas');
  hojaFacturas.columns = [
    { header: 'Número', key: 'numero', width: 16 },
    { header: 'Fecha', key: 'fecha', width: 20, style: { numFmt: FORMATO_FECHA_HORA } },
    { header: 'Tipo', key: 'tipo', width: 18 },
    { header: 'Cliente', key: 'cliente', width: 30 },
    { header: 'Documento', key: 'documento', width: 16 },
    { header: 'Total', key: 'total', width: 13, style: { numFmt: FORMATO_PESOS } },
    { header: 'CUFE', key: 'cufe', width: 40 },
    { header: 'Ver', key: 'url', width: 40 },
  ];
  for (const f of facturas.data ?? []) {
    const c = f.cliente as { tipo: string; nombre?: string; numero?: string };
    hojaFacturas.addRow({
      numero: f.numero,
      fecha: horaColombia(f.creado_en),
      tipo: f.tipo === 'global' ? `Global del día ${f.dia ?? ''}` : `Venta #${f.venta_id}`,
      cliente: c.tipo === 'cliente' ? c.nombre : 'Consumidor final',
      documento: c.tipo === 'cliente' ? c.numero : '222222222222',
      total: Number(f.total ?? 0),
      cufe: f.cufe,
      url: f.url_publica,
    });
  }
  encabezado(hojaFacturas);

  // Hoja 4: notas crédito
  const hojaNotas = libro.addWorksheet('Notas crédito');
  hojaNotas.columns = [
    { header: 'Número', key: 'numero', width: 14 },
    { header: 'Fecha', key: 'fecha', width: 20, style: { numFmt: FORMATO_FECHA_HORA } },
    { header: 'Factura', key: 'factura', width: 16 },
    { header: 'Venta #', key: 'venta', width: 10 },
    { header: 'Motivo', key: 'motivo', width: 34 },
    { header: 'Total', key: 'total', width: 13, style: { numFmt: FORMATO_PESOS } },
    { header: 'CUDE', key: 'cude', width: 40 },
  ];
  for (const n of notas.data ?? []) {
    const f = (Array.isArray(n.factura) ? n.factura[0] : n.factura) as { numero: string | null } | null;
    hojaNotas.addRow({ numero: n.numero, fecha: horaColombia(n.creado_en), factura: f?.numero ?? '', venta: n.venta_id, motivo: n.motivo, total: Number(n.total ?? 0), cude: n.cude });
  }
  encabezado(hojaNotas);

  // Hoja 5: gastos
  const hojaGastos = libro.addWorksheet('Gastos');
  hojaGastos.columns = [
    { header: 'Fecha', key: 'fecha', width: 12, style: { numFmt: FORMATO_FECHA } },
    { header: 'Concepto', key: 'concepto', width: 34 },
    { header: 'Cantidad', key: 'cantidad', width: 10 },
    { header: 'Proveedor', key: 'proveedor', width: 24 },
    { header: 'Tipo', key: 'tipo', width: 22 },
    { header: 'Origen', key: 'origen', width: 10 },
    { header: 'Valor', key: 'valor', width: 14, style: { numFmt: FORMATO_PESOS } },
  ];
  for (const g of [...gastos].sort((a, b) => a.dia.localeCompare(b.dia) || a.id - b.id)) {
    hojaGastos.addRow({ fecha: fecha(g.dia), concepto: g.concepto, cantidad: g.cantidad, proveedor: g.proveedor ?? '', tipo: nombreCategoria(g.categoria), origen: ORIGEN[g.origen], valor: Number(g.monto) });
  }
  const totalGastos = gastos.reduce((s, g) => s + Number(g.monto), 0);
  const filaTotalGastos = hojaGastos.addRow({ origen: 'TOTAL', valor: totalGastos });
  filaTotalGastos.font = { bold: true };
  encabezado(hojaGastos);

  // Hoja 6: cuentas del PUC (sugeridas; la contadora las cambia aquí y el comprobante se actualiza)
  const hojaCuentas = libro.addWorksheet('Cuentas');
  hojaCuentas.columns = [
    { header: 'Concepto', key: 'clave', width: 12 },
    { header: 'Cuenta', key: 'cuenta', width: 12 },
    { header: 'Nombre de la cuenta', key: 'nombre', width: 36 },
    { header: 'Para qué', key: 'uso', width: 50 },
  ];
  const esRestaurante = codigoImpuesto === '04';
  const cuentas = [
    { clave: 'CAJA', cuenta: '110505', nombre: 'Caja general', uso: 'Ventas cobradas en efectivo y gastos pagados de la caja' },
    { clave: 'BANCOS', cuenta: '111005', nombre: 'Bancos moneda nacional', uso: 'Ventas por Nequi, Daviplata, QR o tarjeta' },
    { clave: 'INGRESOS', cuenta: esRestaurante ? '414005' : '413505', nombre: esRestaurante ? 'Hoteles y restaurantes' : 'Comercio al por mayor y menor', uso: 'Ventas sin impuesto (base)' },
    { clave: 'IMPUESTO', cuenta: codigoImpuesto === '01' ? '240805' : '249505', nombre: codigoImpuesto === '01' ? 'IVA por pagar' : 'Impuesto nacional al consumo por pagar', uso: `${nombreImpuesto} cobrado en las ventas` },
    { clave: 'GASTOS', cuenta: '519595', nombre: 'Gastos diversos', uso: 'Gastos de la libreta y facturas de proveedores' },
  ];
  for (const c of cuentas) {
    hojaCuentas.addRow(c);
  }
  hojaCuentas.addRow({});
  hojaCuentas.addRow({ clave: 'Cuentas sugeridas: cámbialas en la columna «Cuenta» y el comprobante se actualiza solo.' }).font = { italic: true };
  encabezado(hojaCuentas);

  // Hoja 7: comprobante contable por día (débito = crédito)
  const hojaComprobante = libro.addWorksheet('Comprobante');
  hojaComprobante.columns = [
    { header: 'Fecha', key: 'fecha', width: 12, style: { numFmt: FORMATO_FECHA } },
    { header: 'Cuenta', key: 'cuenta', width: 12 },
    { header: 'Nombre de la cuenta', key: 'nombre', width: 34 },
    { header: 'Descripción', key: 'descripcion', width: 36 },
    { header: 'Débito', key: 'debito', width: 14, style: { numFmt: FORMATO_PESOS } },
    { header: 'Crédito', key: 'credito', width: 14, style: { numFmt: FORMATO_PESOS } },
  ];
  const linea = (dia: string, clave: string, descripcion: string, debito: number, credito: number) => {
    if (!debito && !credito) {
      return;
    }
    const fila = hojaComprobante.addRow({ fecha: fecha(dia), descripcion, debito: debito || null, credito: credito || null });
    fila.getCell('cuenta').value = { formula: `VLOOKUP("${clave}",Cuentas!$A:$C,2,FALSE)` };
    fila.getCell('nombre').value = { formula: `VLOOKUP("${clave}",Cuentas!$A:$C,3,FALSE)` };
  };
  for (const dia of dias) {
    const d = porDia.get(dia);
    if (d) {
      linea(dia, 'CAJA', 'Ventas del día en efectivo', d.efectivo, 0);
      linea(dia, 'BANCOS', 'Ventas del día por transferencia', d.otros, 0);
      linea(dia, 'INGRESOS', 'Ventas del día', 0, base(d.total));
      linea(dia, 'IMPUESTO', `${nombreImpuesto} de las ventas del día`, 0, d.total - base(d.total));
    }
    const g = gastosPorDia.get(dia);
    if (g) {
      linea(dia, 'GASTOS', 'Gastos del día', g, 0);
      linea(dia, 'CAJA', 'Gastos del día pagados de la caja', 0, g);
    }
  }
  const ultima = hojaComprobante.rowCount;
  const filaSumas = hojaComprobante.addRow({ descripcion: 'SUMAS IGUALES' });
  filaSumas.getCell('debito').value = { formula: `SUM(E2:E${ultima})` };
  filaSumas.getCell('credito').value = { formula: `SUM(F2:F${ultima})` };
  filaSumas.font = { bold: true };
  encabezado(hojaComprobante);

  const buffer = await libro.xlsx.writeBuffer();
  const nombre = local.nombre.normalize('NFD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase();
  return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="contabilidad-${nombre}-${mes}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
