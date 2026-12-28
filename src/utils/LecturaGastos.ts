/** Lo que sale de leer una página (libreta diaria o factura de proveedor), y las reglas que lo revisan. */

import type { CategoriaGasto } from '@/utils/CategoriaGasto';

export type TipoDocumento = 'libreta' | 'factura' | 'otro';

export type GastoLeido = {
  concepto: string;
  monto: number | null;
  cantidad: number | null;
  /** Tipo de gasto: nómina, proveedor, arriendo… */
  categoria: CategoriaGasto;
  /** El modelo no estaba seguro de leerlo bien. */
  dudoso: boolean;
};

export type CierreLeido = {
  gastos_anotados: number | null;
  efectivo: number | null;
  nequi: number | null;
  qr: number | null;
  daviplata: number | null;
  venta_total: number | null;
  desayunos: number | null;
  postres: number | null;
};

export type TurnoLeido = { rol: string; nombres: string[] };

export type DiaLeido = {
  /** YYYY-MM-DD, o null si no se pudo leer. */
  fecha: string | null;
  fecha_texto: string;
  gastos: GastoLeido[];
  cierre: CierreLeido | null;
  personal: TurnoLeido[];
  notas: string;
  /** Explicación de la IA cuando la suma no da el total anotado; vacío si cuadra. */
  cuadre?: string;
};

export type PaginaLeida = {
  tipo: TipoDocumento;
  proveedor: string | null;
  total_factura: number | null;
  dias: DiaLeido[];
  /** Modelo de IA que leyó la página */
  leidoCon?: string;
};

export const CAMPOS_CIERRE: { clave: keyof CierreLeido; etiqueta: string }[] = [
  { clave: 'gastos_anotados', etiqueta: 'Gastos anotados' },
  { clave: 'efectivo', etiqueta: 'Efectivo' },
  { clave: 'nequi', etiqueta: 'Nequi' },
  { clave: 'qr', etiqueta: 'QR' },
  { clave: 'daviplata', etiqueta: 'Daviplata' },
  { clave: 'venta_total', etiqueta: 'Venta total' },
  { clave: 'desayunos', etiqueta: 'Desayunos' },
  { clave: 'postres', etiqueta: 'Postres' },
];

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export function fechaValida(fecha: string | null | undefined): fecha is string {
  if (!fecha || !FECHA.test(fecha)) {
    return false;
  }
  const d = new Date(`${fecha}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
}

export function sumaGastos(gastos: { monto: number | null }[]): number {
  return gastos.reduce((s, g) => s + (typeof g.monto === 'number' && Number.isFinite(g.monto) ? g.monto : 0), 0);
}

export type Revision = { nivel: 'error' | 'aviso'; texto: string };

/** Reglas para lo que no cuadra en un día leído, antes de guardarlo. */
export function revisarDia(
  dia: { fecha: string | null; gastos: GastoLeido[]; cierre: CierreLeido | null; cuadre?: string },
  opciones: { tipo: TipoDocumento; anterior?: string | null; totalFactura?: number | null; hoy: string },
): Revision[] {
  const r: Revision[] = [];
  if (!fechaValida(dia.fecha)) {
    r.push({ nivel: 'error', texto: 'Falta la fecha o no es válida.' });
  } else {
    if (dia.fecha > opciones.hoy) {
      r.push({ nivel: 'error', texto: 'La fecha es futura.' });
    }
    if (opciones.anterior && fechaValida(opciones.anterior)) {
      const dias = (Date.parse(dia.fecha) - Date.parse(opciones.anterior)) / 86_400_000;
      if (dias < 0 || dias > 7) {
        r.push({ nivel: 'aviso', texto: 'La fecha no sigue a la del día anterior: revísala.' });
      }
    }
  }

  const sinMonto = dia.gastos.filter(g => g.concepto.trim() && (g.monto === null || !Number.isFinite(g.monto)));
  if (sinMonto.length) {
    r.push({ nivel: 'error', texto: `${sinMonto.length} gasto(s) sin valor.` });
  }
  const dudosos = dia.gastos.filter(g => g.dudoso).length;
  if (dudosos) {
    r.push({ nivel: 'aviso', texto: `${dudosos} renglón(es) con letra difícil: revisa los marcados.` });
  }
  const grandes = dia.gastos.filter(g => (g.monto ?? 0) > 20_000_000).length;
  if (grandes) {
    r.push({ nivel: 'aviso', texto: 'Hay valores muy altos: revisa que no sobre un cero.' });
  }

  const suma = sumaGastos(dia.gastos);
  const anotado = opciones.tipo === 'factura' ? opciones.totalFactura : dia.cierre?.gastos_anotados;
  if (typeof anotado === 'number' && anotado > 0 && Math.abs(anotado - suma) >= 1) {
    r.push({
      nivel: 'aviso',
      texto: `No cuadra: la suma de los gastos (${formatoCorto(suma)}) no da lo anotado (${formatoCorto(anotado)}); diferencia ${formatoCorto(suma - anotado)}.${dia.cuadre ? ` Según la IA: ${dia.cuadre}` : ''}`,
    });
  }
  return r;
}

function formatoCorto(n: number) {
  return `$ ${Math.round(n).toLocaleString('es-CO')}`;
}
