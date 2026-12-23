/** Periodos para ver los gastos: el rango de fechas, su nombre y cómo moverse al anterior o siguiente. */
export type Periodo = 'anio' | 'semestre' | 'trimestre' | 'mes' | 'dia';

export const PERIODOS: { valor: Periodo; nombre: string }[] = [
  { valor: 'anio', nombre: 'Año' },
  { valor: 'semestre', nombre: 'Semestre' },
  { valor: 'trimestre', nombre: 'Trimestre' },
  { valor: 'mes', nombre: 'Mes' },
  { valor: 'dia', nombre: 'Día' },
];

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const MES = /^\d{4}-\d{2}$/;
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export type RangoPeriodo = {
  periodo: Periodo;
  /** Primer día del periodo (YYYY-MM-DD) */
  desde: string;
  /** Día siguiente al último (YYYY-MM-DD), sin incluir */
  hasta: string;
  /** Un día dentro del periodo, para los enlaces */
  fecha: string;
  titulo: string;
  /** Fecha para ir al periodo anterior / siguiente (null si sería futuro) */
  anterior: string;
  siguiente: string | null;
};

function sumarMeses(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const esPeriodo = (p: string | undefined): p is Periodo => PERIODOS.some(x => x.valor === p);

/**
 * Lee el periodo de la URL. Por defecto el año actual.
 * Acepta el formato viejo `mes=YYYY-MM`.
 */
export function resolverPeriodo(params: { periodo?: string; fecha?: string; mes?: string }, hoy: string): RangoPeriodo {
  let periodo: Periodo = esPeriodo(params.periodo) ? params.periodo : 'anio';
  let fecha = params.fecha && DIA.test(params.fecha) ? params.fecha : hoy;
  if (!params.periodo && params.mes && MES.test(params.mes)) {
    periodo = 'mes';
    fecha = `${params.mes}-01`;
  }
  if (fecha > hoy) {
    fecha = hoy;
  }

  const anio = Number(fecha.slice(0, 4));
  const mes = Number(fecha.slice(5, 7));
  let desde: string;
  let hasta: string;
  let titulo: string;

  if (periodo === 'dia') {
    desde = fecha;
    hasta = sumarDias(fecha, 1);
    titulo = new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-CO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  } else if (periodo === 'mes') {
    desde = `${fecha.slice(0, 7)}-01`;
    hasta = sumarMeses(desde, 1);
    titulo = new Date(`${desde}T12:00:00Z`).toLocaleDateString('es-CO', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  } else if (periodo === 'trimestre') {
    const inicio = Math.floor((mes - 1) / 3) * 3 + 1;
    desde = `${anio}-${String(inicio).padStart(2, '0')}-01`;
    hasta = sumarMeses(desde, 3);
    titulo = `Trimestre ${(inicio + 2) / 3} de ${anio} (${MESES_CORTOS[inicio - 1]}–${MESES_CORTOS[inicio + 1]})`;
  } else if (periodo === 'semestre') {
    const primero = mes <= 6;
    desde = `${anio}-${primero ? '01' : '07'}-01`;
    hasta = sumarMeses(desde, 6);
    titulo = `${primero ? 'Primer' : 'Segundo'} semestre de ${anio} (${primero ? 'ene–jun' : 'jul–dic'})`;
  } else {
    desde = `${anio}-01-01`;
    hasta = `${anio + 1}-01-01`;
    titulo = `Año ${anio}`;
  }

  const anterior = periodo === 'dia' ? sumarDias(desde, -1) : sumarMeses(desde, periodo === 'mes' ? -1 : periodo === 'trimestre' ? -3 : periodo === 'semestre' ? -6 : -12);
  return { periodo, desde, hasta, fecha, titulo, anterior, siguiente: hasta <= hoy ? hasta : null };
}
