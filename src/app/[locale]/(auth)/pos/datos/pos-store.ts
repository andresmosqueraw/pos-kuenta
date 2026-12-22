'use client';

import type { GestionProductosDatos } from '../components/GestionProductos';
import type { Product } from '../context/cart-context';
import type { CategoriaConSlug } from '@/services/producto.service';
import { useEffect, useSyncExternalStore } from 'react';

/**
 * Memoria del POS en el navegador.
 *
 * Abrir una mesa, volver a mesas o tocar un producto no debe esperar al servidor
 * (eso tarda 300 ms o más desde la tablet). Aquí se guarda lo que ya se sabe de cada
 * local y de cada pedido para pintar la pantalla al instante; el servidor se consulta
 * por detrás y, si algo cambió, la pantalla se actualiza sola.
 */

export type RestauranteRecibo = {
  id: number;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  nit?: string | null;
};

export type DatosPOS = {
  productos: Product[];
  categorias: CategoriaConSlug[];
  cajaLista: boolean;
  suscripcionActiva: boolean;
  gestion: GestionProductosDatos | null;
  restaurante: RestauranteRecibo | null;
  sinAcceso?: boolean;
};

export type ItemCarrito = Product & { quantity: number };

export type CarritoLocal = {
  carritoId: number | null;
  items: ItemCarrito[];
};

type Entrada<T> = { valor: T; t: number };

const datos = new Map<number, Entrada<DatosPOS>>();
const carritos = new Map<string, Entrada<CarritoLocal>>();
const enVuelo = new Map<string, Promise<unknown>>();
const oyentes = new Set<() => void>();

const CLAVE_LOCAL = 'kuenta:pos:';
/** Pasado este tiempo, los datos del local se vuelven a pedir por detrás al abrir el POS. */
const VIGENCIA_DATOS_MS = 15_000;

function avisar() {
  for (const oyente of oyentes) {
    oyente();
  }
}

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

// ---------- Datos del local (productos, categorías, caja) ----------

export function leerDatosPOS(restauranteId: number): DatosPOS | null {
  const enMemoria = datos.get(restauranteId);
  if (enMemoria) {
    return enMemoria.valor;
  }
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    // Lo guardado en una visita anterior pinta la pantalla mientras llega lo nuevo
    const guardado = window.localStorage.getItem(CLAVE_LOCAL + restauranteId);
    if (guardado) {
      const valor = JSON.parse(guardado) as DatosPOS;
      datos.set(restauranteId, { valor, t: 0 });
      return valor;
    }
  } catch {
    // localStorage lleno o bloqueado: se sigue sin él
  }
  return null;
}

export function recargarDatosPOS(restauranteId: number): Promise<unknown> {
  const clave = `datos:${restauranteId}`;
  const actual = enVuelo.get(clave);
  if (actual) {
    return actual;
  }
  const promesa = fetch(`/api/pos/datos?restauranteId=${restauranteId}`, { cache: 'no-store' })
    .then(async (r) => {
      if (r.status === 403) {
        return { sinAcceso: true } as Partial<DatosPOS>;
      }
      if (!r.ok) {
        throw new Error(`HTTP ${r.status}`);
      }
      return r.json() as Promise<DatosPOS>;
    })
    .then((valor) => {
      const completo: DatosPOS = {
        productos: [],
        categorias: [],
        cajaLista: false,
        suscripcionActiva: true,
        gestion: null,
        restaurante: null,
        ...valor,
      };
      datos.set(restauranteId, { valor: completo, t: Date.now() });
      try {
        window.localStorage.setItem(CLAVE_LOCAL + restauranteId, JSON.stringify(completo));
      } catch {
        // sin espacio: solo queda en memoria
      }
      avisar();
    })
    .catch((error) => {
      console.error('No se pudieron cargar los datos del POS:', error);
    })
    .finally(() => {
      enVuelo.delete(clave);
    });
  enVuelo.set(clave, promesa);
  return promesa;
}

/** Pide los datos del local si no están o ya son viejos (sin esperar). */
export function precargarDatosPOS(restauranteId: number) {
  const entrada = datos.get(restauranteId);
  if (!entrada || Date.now() - entrada.t > VIGENCIA_DATOS_MS) {
    void recargarDatosPOS(restauranteId);
  }
}

/** Los datos del local llegaron del servidor hace poco (no son solo lo guardado de otra visita). */
export function datosFrescos(restauranteId: number) {
  const entrada = datos.get(restauranteId);
  return !!entrada && Date.now() - entrada.t < 5 * 60_000;
}

/** Mesas sabe por el servidor si la caja está abierta: se guarda para que el POS no lo adivine. */
export function marcarCajaLista(restauranteId: number, cajaLista: boolean) {
  leerDatosPOS(restauranteId);
  const entrada = datos.get(restauranteId);
  if (entrada && entrada.valor.cajaLista !== cajaLista) {
    datos.set(restauranteId, { valor: { ...entrada.valor, cajaLista }, t: Date.now() });
    avisar();
  }
}

export function useDatosPOS(restauranteId: number | null): DatosPOS | null {
  const valor = useSyncExternalStore(
    suscribir,
    () => (restauranteId ? leerDatosPOS(restauranteId) : null),
    () => null,
  );
  useEffect(() => {
    if (restauranteId) {
      precargarDatosPOS(restauranteId);
    }
  }, [restauranteId]);
  return valor;
}

// ---------- Pedidos (carrito de cada mesa o domicilio) ----------

export function claveCarrito(restauranteId: number | string, tipo: string, id: number | string) {
  return `${restauranteId}:${tipo}:${id}`;
}

export function leerCarrito(clave: string): Entrada<CarritoLocal> | undefined {
  return carritos.get(clave);
}

export function guardarCarrito(clave: string, valor: CarritoLocal, t = Date.now()) {
  const actual = carritos.get(clave);
  if (actual && actual.t > t) {
    return;
  }
  carritos.set(clave, { valor, t });
  avisar();
}

type RespuestaCarrito = { success?: boolean; carritoId?: number | null; productos?: ItemCarrito[] };

/** Trae el pedido del servidor y lo guarda. Devuelve null si falló. */
export function traerCarrito(restauranteId: number | string, tipo: string, id: number | string): Promise<CarritoLocal | null> {
  const clave = claveCarrito(restauranteId, tipo, id);
  const llave = `carrito:${clave}`;
  const actual = enVuelo.get(llave) as Promise<CarritoLocal | null> | undefined;
  if (actual) {
    return actual;
  }
  const pedidoEn = Date.now();
  const promesa = fetch(`/api/carrito/obtener-completo?tipo=${tipo}&id=${id}&restauranteId=${restauranteId}`, { cache: 'no-store' })
    .then(r => (r.ok ? (r.json() as Promise<RespuestaCarrito>) : null))
    .then((data) => {
      if (!data?.success) {
        return null;
      }
      const valor: CarritoLocal = { carritoId: data.carritoId ?? null, items: data.productos ?? [] };
      // Solo reemplaza si nadie lo cambió en este equipo mientras llegaba la respuesta
      guardarCarrito(clave, valor, pedidoEn);
      return valor;
    })
    .catch(() => null)
    .finally(() => {
      enVuelo.delete(llave);
    });
  enVuelo.set(llave, promesa);
  return promesa;
}

/** Versión que cambia cada vez que algo de la memoria cambia. */
let version = 0;
oyentes.add(() => {
  version++;
});

let instantanea: ReadonlyMap<string, Entrada<CarritoLocal>> = new Map();
let versionInstantanea = -1;
function leerInstantanea() {
  if (versionInstantanea !== version) {
    instantanea = new Map(carritos);
    versionInstantanea = version;
  }
  return instantanea;
}

/**
 * Lo que este equipo sabe de cada pedido, para pintar Mesas sin esperar.
 * Cada clave trae el pedido y desde cuándo se sabe (t).
 */
export function useEstadoPedidos(): ReadonlyMap<string, Entrada<CarritoLocal>> {
  return useSyncExternalStore(suscribir, leerInstantanea, leerInstantanea);
}
