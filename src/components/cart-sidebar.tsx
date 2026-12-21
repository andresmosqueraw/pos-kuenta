'use client';

import { CreditCard, Loader2, Minus, Plus, ShoppingCart, Trash2, Wallet } from 'lucide-react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { formatearPesos } from '@/utils/Moneda';
import { useCart } from '../app/[locale]/(auth)/pos/context/cart-context';

/** Botones secundarios bien visibles sobre el fondo oscuro. */
const BOTON_GRIS = 'border-0 bg-neutral-200 text-neutral-900 hover:bg-neutral-300 dark:bg-neutral-700 dark:text-neutral-50 dark:hover:bg-neutral-600';

export default function CartSidebar() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const params = useParams<{ locale: string }>();
  const { cart, removeFromCart, updateQuantity, cartTotal, itemCount, updatingItems, carritoId, isLoading } = useCart();
  // Cobro en un toque: el método elegido aquí (efectivo por defecto) y el valor exacto
  const [metodo, setMetodo] = useState<'cash' | 'card'>('cash');
  const [cobrando, setCobrando] = useState(false);
  const [errorPago, setErrorPago] = useState<string | null>(null);

  const parametrosPedido = () => {
    const p = new URLSearchParams();
    for (const clave of ['tipo', 'id', 'numero', 'clienteId', 'restauranteId']) {
      const valor = searchParams.get(clave);
      if (valor) {
        p.set(clave, valor);
      }
    }
    return p;
  };

  /** Registra la venta de una vez: valor exacto y el método elegido. */
  const handlePagar = async () => {
    const restauranteId = searchParams.get('restauranteId');
    const clienteId = searchParams.get('clienteId');
    if (!carritoId || !restauranteId) {
      setErrorPago('El pedido todavía se está guardando. Intenta de nuevo en un segundo.');
      return;
    }

    setErrorPago(null);
    setCobrando(true);
    try {
      const response = await fetch('/api/venta/crear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          carritoId,
          restauranteId: Number(restauranteId),
          clienteId: clienteId ? Number(clienteId) : null,
          total: cartTotal,
          dineroRecibido: cartTotal,
          cambioDado: 0,
          tipoDePedido: searchParams.get('tipo') === 'mesa' ? 'MESA' : 'DOMICILIO',
          metodoPago: metodo === 'card' ? 'nequi' : 'efectivo',
        }),
      });
      const result = await response.json();
      if (!result.success) {
        throw new Error(result.error || 'No se pudo registrar el pago');
      }

      const p = parametrosPedido();
      p.set('metodo', metodo);
      p.set('ventaId', String(result.venta.id));
      router.push(`/${params.locale ?? 'es'}/pos/success?${p.toString()}`);
    } catch (error) {
      setErrorPago(error instanceof Error ? error.message : 'No se pudo registrar el pago');
      setCobrando(false);
    }
  };

  /** Pantalla de pago con teclado, solo cuando hay que calcular el cambio. */
  const handleConCambio = () => {
    router.push(`/${params.locale ?? 'es'}/pos/checkout?${parametrosPedido().toString()}`);
  };

  const ocupado = cobrando || isLoading || updatingItems.size > 0;

  return (
    <div className="flex w-100 flex-col border-l bg-background">
      <div className="flex items-center justify-between border-b p-4">
        <h2 className="flex items-center text-lg font-semibold">
          <ShoppingCart className="mr-2 h-5 w-5" />
          Carrito
        </h2>
        <span className="rounded-full bg-primary px-2 py-1 text-xs font-medium text-primary-foreground">
          {itemCount}
          {' '}
          {itemCount === 1 ? 'artículo' : 'artículos'}
        </span>
      </div>

      <div className="flex-1 overflow-auto p-4">
        {cart.length === 0
          ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <ShoppingCart className="mb-2 h-12 w-12 text-muted-foreground" />
                <h3 className="font-medium">Tu carrito está vacío</h3>
                <p className="text-sm text-muted-foreground">Agrega productos para comenzar</p>
              </div>
            )
          : (
              <div className="space-y-4">
                {cart.map((item) => {
                  const isUpdating = updatingItems.has(item.id);
                  return (
                    <div key={item.id} className={`flex gap-3 ${isUpdating ? 'opacity-60' : ''}`}>
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md border">
                        <img src={item.image || '/placeholder.svg'} alt={item.name} className="h-full w-full object-cover" />
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex justify-between gap-2">
                          <h3 className="flex-1 leading-tight font-medium break-words">{item.name}</h3>
                          <div className="flex shrink-0 items-center gap-2">
                            {isUpdating && (
                              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                            )}
                            <p className="font-medium">
                              $
                              {(item.price * item.quantity).toFixed(2)}
                            </p>
                          </div>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          $
                          {item.price.toFixed(2)}
                          {' '}
                          cada uno
                        </p>
                        <div className="mt-auto flex items-center justify-between">
                          <div className="flex items-center">
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => updateQuantity(item.id, item.quantity - 1)}
                              disabled={isUpdating}
                            >
                              <Minus className="h-8 w-8" />
                            </Button>
                            <span className="w-10 text-center text-lg font-semibold">{item.quantity}</span>
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => updateQuantity(item.id, item.quantity + 1)}
                              disabled={isUpdating}
                            >
                              <Plus className="h-8 w-8" />
                            </Button>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground"
                            onClick={() => removeFromCart(item.id)}
                            disabled={isUpdating}
                          >
                            <Trash2 className="h-8 w-8" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
      </div>

      <div className="flex flex-col gap-3 border-t p-4">
        <div className="flex items-center justify-between text-xl font-semibold">
          <p>Total</p>
          <p className="tabular-nums">{formatearPesos(cartTotal)}</p>
        </div>

        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Método de pago">
          <Button
            type="button"
            role="radio"
            aria-checked={metodo === 'cash'}
            variant={metodo === 'cash' ? 'default' : 'outline'}
            className={cn('h-12', metodo !== 'cash' && BOTON_GRIS)}
            onClick={() => setMetodo('cash')}
          >
            <Wallet className="mr-1 size-4" />
            Efectivo
          </Button>
          <Button
            type="button"
            role="radio"
            aria-checked={metodo === 'card'}
            variant={metodo === 'card' ? 'default' : 'outline'}
            className={cn('h-12', metodo !== 'card' && BOTON_GRIS)}
            onClick={() => setMetodo('card')}
          >
            <CreditCard className="mr-1 size-4" />
            Nequi / tarjeta
          </Button>
        </div>

        {errorPago && (
          <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-600 dark:bg-red-950 dark:text-red-400">
            {errorPago}
          </p>
        )}

        <Button className="h-16 w-full text-xl" disabled={cart.length === 0 || ocupado} onClick={handlePagar}>
          {cobrando
            ? 'Cobrando…'
            : `Pagar ${formatearPesos(cartTotal)} · ${metodo === 'card' ? 'Nequi' : 'Efectivo'}`}
        </Button>

        {metodo === 'cash' && cart.length > 0 && (
          <Button
            type="button"
            variant="outline"
            className={cn('h-12 w-full text-base', BOTON_GRIS)}
            onClick={handleConCambio}
            disabled={ocupado}
          >
            Calcular cambio o vueltas
          </Button>
        )}
      </div>
    </div>
  );
}
