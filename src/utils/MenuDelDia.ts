/**
 * Menú del día que sugiere/confirma el bot de Telegram (servidor de menús en PythonAnywhere).
 * Solo Ana Gourmet y Anita Gourmet tienen menú del día; los demás locales no muestran el botón.
 */
export const URL_MENUS = (process.env.NEXT_PUBLIC_MENU_API_URL ?? 'https://andresmosquera.pythonanywhere.com').replace(/\/$/, '');

export type NegocioMenu = 'ana' | 'anita';

export type SeccionesMenu = {
  entradas?: string[];
  proteinas?: string[];
  principios?: string[];
  acompanantes?: string[];
  ensaladas?: string[];
  jugos?: string[];
  precio_menu?: number | null;
  churrasquito?: number | null;
};

export type MenuDelDia = {
  negocio: NegocioMenu;
  nombre: string;
  fecha: string;
  fecha_texto: string;
  confirmado: boolean;
  mensaje: string;
  menu: SeccionesMenu & { ejecutivo?: SeccionesMenu };
  imagenes: string[];
};

/** «Ana Gourmet» → ana, «Anita Gourmet» → anita; cualquier otro local → null. */
export function negocioDelLocal(nombre: string | null | undefined): NegocioMenu | null {
  const n = (nombre ?? '').normalize('NFD').replace(/[\u0300-\u036F]/g, '').toLowerCase().trim();
  if (/^anita\b/.test(n)) {
    return 'anita';
  }
  if (/^ana\b/.test(n)) {
    return 'ana';
  }
  return null;
}

const TITULOS: [keyof SeccionesMenu, string][] = [
  ['entradas', 'Entradas'],
  ['proteinas', 'Proteínas'],
  ['principios', 'Principios'],
  ['acompanantes', 'Acompañantes'],
  ['ensaladas', 'Ensaladas'],
  ['jugos', 'Jugos'],
];

/** Secciones con platos, en orden, con el precio del churrasquito al lado. */
export function seccionesConPlatos(m: SeccionesMenu): { titulo: string; platos: string[] }[] {
  return TITULOS.flatMap(([clave, titulo]) => {
    const platos = (m[clave] as string[] | undefined) ?? [];
    if (platos.length === 0) {
      return [];
    }
    return [{
      titulo,
      platos: platos.map(p => (/^churrasquito/i.test(p) && m.churrasquito ? `${p} ($${m.churrasquito / 1000} mil)` : p)),
    }];
  });
}

/** Los menús a mostrar: Anita los fines de semana y festivos tiene ejecutivo y casero. */
export function menusParaMostrar(datos: MenuDelDia): { titulo: string; precio: number | null; secciones: { titulo: string; platos: string[] }[] }[] {
  const lista = [];
  if (datos.menu.ejecutivo) {
    lista.push({ titulo: 'Menú ejecutivo', precio: datos.menu.ejecutivo.precio_menu ?? null, secciones: seccionesConPlatos(datos.menu.ejecutivo) });
  }
  lista.push({
    titulo: datos.negocio === 'anita' ? 'Menú casero' : 'Menú ejecutivo',
    precio: datos.menu.precio_menu ?? null,
    secciones: seccionesConPlatos(datos.menu),
  });
  return lista;
}

export async function obtenerMenuDelDia(negocio: NegocioMenu, señal?: AbortSignal): Promise<MenuDelDia> {
  const r = await fetch(`${URL_MENUS}/menu/${negocio}`, { signal: señal, cache: 'no-store' });
  if (!r.ok) {
    throw new Error(`El servidor de menús respondió ${r.status}`);
  }
  return r.json() as Promise<MenuDelDia>;
}
