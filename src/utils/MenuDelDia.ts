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

export async function obtenerMenuDelDia(negocio: NegocioMenu, señal?: AbortSignal): Promise<MenuDelDia> {
  const r = await fetch(`${URL_MENUS}/menu/${negocio}`, { signal: señal, cache: 'no-store' });
  if (!r.ok) {
    throw new Error(`El servidor de menús respondió ${r.status}`);
  }
  return r.json() as Promise<MenuDelDia>;
}

/** Descarga y decodifica las imágenes para que el navegador las pinte al instante cuando se abra el menú. */
export async function precargarImagenes(urls: string[]): Promise<void> {
  await Promise.all(urls.map(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
  }));
}
