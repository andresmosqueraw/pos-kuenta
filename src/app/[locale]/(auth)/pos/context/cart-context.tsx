'use client';

import type { ReactNode } from 'react';
import type { ItemCarrito } from '../datos/pos-store';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { claveCarrito, guardarCarrito, leerCarrito, traerCarrito } from '../datos/pos-store';

export type Product = {
  id: number;
  name: string;
  price: number;
  image: string;
  category: string;
  productoRestauranteId?: number;
  /** Existencia en inventario; null o ausente = no lleva inventario */
  stock?: number | null;
};

type CartItem = ItemCarrito;

type CartContextType = {
  cart: CartItem[];
  addToCart: (product: Product) => Promise<void>;
  removeFromCart: (productId: number) => Promise<void>;
  updateQuantity: (productId: number, quantity: number) => Promise<void>;
  clearCart: () => Promise<void>;
  /** Espera a que todo lo pendiente quede guardado y devuelve el id del carrito en el servidor. */
  sincronizar: () => Promise<number | null>;
  cartTotal: number;
  itemCount: number;
  /** Solo es verdadero si no hay nada guardado de este pedido y se está trayendo del servidor. */
  isLoading: boolean;
  carritoId: number | null;
  /** Se conserva por compatibilidad: los cambios ya no bloquean los botones. */
  updatingItems: Set<number>;
  /** Mensaje si un cambio no se pudo guardar (el pedido se recarga del servidor). */
  errorGuardado: string | null;
};

type CartProviderProps = {
  children: ReactNode;
  tipo?: 'mesa' | 'domicilio' | null;
  id?: string | null;
  restauranteId?: string | null;
};

const CartContext = createContext<CartContextType | undefined>(undefined);
const SIN_ITEMS: CartItem[] = [];
const SIN_ACTUALIZAR = new Set<number>();

async function enviar(url: string, cuerpo: unknown): Promise<Record<string, unknown>> {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  const data = await r.json().catch(() => ({})) as Record<string, unknown>;
  if (!r.ok || !data.success) {
    throw new Error(typeof data.error === 'string' ? data.error : `HTTP ${r.status}`);
  }
  return data;
}

function firma(items: CartItem[]) {
  return JSON.stringify(items.map(i => [i.id, i.quantity]));
}

/**
 * Pedido de una mesa o domicilio. Cada toque cambia la pantalla al instante;
 * el servidor se actualiza por detrás, en orden, uno por uno.
 */
export function CartProvider({ children, tipo, id, restauranteId }: CartProviderProps) {
  const clave = tipo && id && restauranteId ? claveCarrito(restauranteId, tipo, id) : null;

  const [inicial] = useState(() => (clave ? leerCarrito(clave) : undefined));
  const [cart, setCart] = useState<CartItem[]>(() => inicial?.valor.items ?? SIN_ITEMS);
  const [carritoId, setCarritoId] = useState<number | null>(() => inicial?.valor.carritoId ?? null);
  const [isLoading, setIsLoading] = useState(() => Boolean(clave) && !inicial);
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null);

  const carritoIdRef = useRef<number | null>(carritoId);
  const cartRef = useRef<CartItem[]>(cart);
  const pendientesRef = useRef(0);
  const huboCambiosRef = useRef(false);
  const resyncAlTerminarRef = useRef(false);
  // Todas las peticiones van en fila: la primera espera a saber qué hay en el servidor
  const colaRef = useRef<Promise<unknown>>(Promise.resolve());

  const aplicar = useCallback((items: CartItem[], nuevoId: number | null) => {
    cartRef.current = items;
    carritoIdRef.current = nuevoId;
    setCart(items);
    setCarritoId(nuevoId);
  }, []);

  const resincronizar = useCallback(async () => {
    if (!tipo || !id || !restauranteId) {
      return;
    }
    const servidor = await traerCarrito(restauranteId, tipo, id);
    if (servidor && pendientesRef.current === 0) {
      aplicar(servidor.items, servidor.carritoId);
    }
  }, [tipo, id, restauranteId, aplicar]);

  // Al abrir: mostrar lo guardado ya mismo y confirmar con el servidor por detrás
  useEffect(() => {
    if (!tipo || !id || !restauranteId) {
      return;
    }
    const base = cartRef.current;
    colaRef.current = traerCarrito(restauranteId, tipo, id).then((servidor) => {
      setIsLoading(false);
      if (!servidor) {
        return;
      }
      if (!huboCambiosRef.current) {
        aplicar(servidor.items, servidor.carritoId);
        return;
      }
      carritoIdRef.current = servidor.carritoId ?? carritoIdRef.current;
      setCarritoId(carritoIdRef.current);
      if (firma(servidor.items) !== firma(base)) {
        // Otro equipo cambió el pedido justo ahora: al terminar de guardar, traer la versión final
        resyncAlTerminarRef.current = true;
      }
    });
  }, [tipo, id, restauranteId, aplicar]);

  // Lo que se ve en pantalla queda en la memoria del navegador (Mesas lo usa al volver)
  useEffect(() => {
    if (clave && !isLoading) {
      guardarCarrito(clave, { carritoId, items: cart });
    }
  }, [clave, cart, carritoId, isLoading]);

  const encolar = useCallback((tarea: () => Promise<void>) => {
    huboCambiosRef.current = true;
    pendientesRef.current += 1;
    const siguiente = colaRef.current
      .catch(() => undefined)
      .then(tarea)
      .catch((error: unknown) => {
        console.error('No se pudo guardar el cambio del pedido:', error);
        setErrorGuardado('No se pudo guardar un cambio. Se recargó el pedido; revísalo.');
        resyncAlTerminarRef.current = true;
      })
      .finally(() => {
        pendientesRef.current -= 1;
        if (pendientesRef.current === 0 && resyncAlTerminarRef.current) {
          resyncAlTerminarRef.current = false;
          void resincronizar();
        }
      });
    colaRef.current = siguiente;
    return siguiente;
  }, [resincronizar]);

  const tipoPedido = useCallback(() => ({
    tipo,
    mesaId: tipo === 'mesa' ? Number.parseInt(id ?? '') : undefined,
    domicilioId: tipo === 'domicilio' ? Number.parseInt(id ?? '') : undefined,
  }), [tipo, id]);

  const addToCart = useCallback(async (product: Product) => {
    if (!tipo || !id || !restauranteId) {
      console.error('Faltan parámetros para agregar al carrito');
      return;
    }
    setErrorGuardado(null);
    const prev = cartRef.current;
    const items = prev.some(i => i.id === product.id)
      ? prev.map(i => (i.id === product.id ? { ...i, quantity: i.quantity + 1 } : i))
      : [...prev, { ...product, quantity: 1 }];
    aplicar(items, carritoIdRef.current);

    void encolar(async () => {
      if (!carritoIdRef.current) {
        const data = await enviar('/api/carrito/crear', {
          tipoPedido: tipoPedido(),
          carritoData: {
            restauranteId: Number.parseInt(restauranteId),
            productos: [{
              productoId: product.id,
              productoRestauranteId: product.productoRestauranteId,
              cantidad: 1,
              precioUnitario: product.price,
              subtotal: product.price,
            }],
          },
        });
        carritoIdRef.current = Number(data.carritoId);
        setCarritoId(carritoIdRef.current);
        return;
      }
      await enviar('/api/carrito/agregar-producto', {
        carritoId: carritoIdRef.current,
        productoRestauranteId: product.productoRestauranteId,
        productoId: product.id,
        restauranteId: Number.parseInt(restauranteId),
        cantidad: 1,
        precioUnitario: product.price,
      });
    });
  }, [tipo, id, restauranteId, aplicar, encolar, tipoPedido]);

  const removeFromCart = useCallback(async (productId: number) => {
    if (!restauranteId) {
      return;
    }
    setErrorGuardado(null);
    aplicar(cartRef.current.filter(i => i.id !== productId), carritoIdRef.current);
    void encolar(async () => {
      if (!carritoIdRef.current) {
        return;
      }
      await enviar('/api/carrito/eliminar-producto', {
        carritoId: carritoIdRef.current,
        restauranteId: Number.parseInt(restauranteId),
        productoId: productId,
      });
    });
  }, [restauranteId, aplicar, encolar]);

  const updateQuantity = useCallback(async (productId: number, quantity: number) => {
    if (!restauranteId) {
      return;
    }
    if (quantity <= 0) {
      await removeFromCart(productId);
      return;
    }
    const item = cartRef.current.find(i => i.id === productId);
    if (!item) {
      return;
    }
    setErrorGuardado(null);
    aplicar(cartRef.current.map(i => (i.id === productId ? { ...i, quantity } : i)), carritoIdRef.current);
    void encolar(async () => {
      if (!carritoIdRef.current) {
        return;
      }
      await enviar('/api/carrito/actualizar-cantidad', {
        carritoId: carritoIdRef.current,
        restauranteId: Number.parseInt(restauranteId),
        productoId: productId,
        cantidad: quantity,
        precioUnitario: item.price,
      });
    });
  }, [restauranteId, aplicar, encolar, removeFromCart]);

  const clearCart = useCallback(async () => {
    if (!tipo || !id) {
      return;
    }
    const idAnterior = carritoIdRef.current;
    aplicar(SIN_ITEMS, null);
    if (!idAnterior) {
      return;
    }
    void encolar(async () => {
      await enviar('/api/carrito/limpiar-vacio', { carritoId: idAnterior, tipoPedido: tipoPedido() });
    });
  }, [tipo, id, aplicar, encolar, tipoPedido]);

  const sincronizar = useCallback(async () => {
    // Esperar hasta que la fila quede vacía (pudieron llegar cambios mientras se esperaba)
    let actual: Promise<unknown>;
    do {
      actual = colaRef.current;
      await actual.catch(() => undefined);
    } while (actual !== colaRef.current);
    return carritoIdRef.current;
  }, []);

  const cartTotal = cart.reduce((total, item) => total + item.price * item.quantity, 0);
  const itemCount = cart.reduce((count, item) => count + item.quantity, 0);

  const contextValue = useMemo(
    () => ({
      cart,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      sincronizar,
      cartTotal,
      itemCount,
      isLoading,
      carritoId,
      updatingItems: SIN_ACTUALIZAR,
      errorGuardado,
    }),
    [cart, cartTotal, itemCount, addToCart, removeFromCart, updateQuantity, clearCart, sincronizar, isLoading, carritoId, errorGuardado],
  );

  return <CartContext value={contextValue}>{children}</CartContext>;
}

export function useCart() {
  const context = use(CartContext);
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
