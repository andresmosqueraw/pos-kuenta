'use client';

import { ArrowLeft, CreditCard, MapPin, Table, Wallet } from 'lucide-react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';

import { cn } from '@/lib/utils';
import { formatearPesos } from '@/utils/Moneda';
import { useCart } from '../context/cart-context';

const BILLETES = [20_000, 50_000, 100_000];

export default function CheckoutPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const params = useParams<{ locale: string }>();
  const { cart, cartTotal, carritoId, isLoading } = useCart();
  // Cobro rápido: efectivo y el valor exacto por defecto (Pagar → Confirmar)
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'cash'>('cash');
  // null = paga exacto (el total); un texto = con cuánto pagó, para calcular el cambio
  const [cashReceived, setCashReceived] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Obtener información del tipo de pedido
  const tipo = searchParams.get('tipo');
  const id = searchParams.get('id');
  const numero = searchParams.get('numero');
  const clienteId = searchParams.get('clienteId');
  const restauranteId = searchParams.get('restauranteId');

  const total = cartTotal;

  const cashReceivedNumber = cashReceived === null ? total : Number(cashReceived);
  const change = paymentMethod === 'cash' ? Math.max(0, cashReceivedNumber - total) : 0;
  const montoSuficiente = paymentMethod !== 'cash' || cashReceivedNumber >= total;

  const escribir = (tecla: string) => {
    setCashReceived((prev) => {
      const siguiente = `${prev ?? ''}${tecla}`.replace(/^0+(?=\d)/, '');
      return siguiente.length > 9 ? prev : siguiente;
    });
  };

  const handlePayment = async () => {
    setPaymentError(null);

    if (!carritoId || !restauranteId) {
      setPaymentError('Error interno: faltan datos del carrito. Recarga la página.');
      return;
    }

    if (!montoSuficiente) {
      setPaymentError('El dinero recibido debe ser mayor o igual al total.');
      return;
    }

    setIsProcessing(true);

    try {
      const dineroRecibido = paymentMethod === 'cash' ? cashReceivedNumber : total;

      const tipoDePedido = tipo === 'mesa' ? 'MESA' : 'DOMICILIO';
      const locale = params.locale ?? 'es';

      const response = await fetch('/api/venta/crear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          carritoId,
          restauranteId: Number(restauranteId),
          clienteId: clienteId ? Number(clienteId) : null,
          total,
          dineroRecibido,
          cambioDado: change,
          tipoDePedido,
          metodoPago: paymentMethod === 'card' ? 'nequi' : 'efectivo',
        }),
      });

      const result = await response.json();

      if (!result.success) {
        throw new Error(result.error || 'Error al procesar el pago');
      }

      const successParams = new URLSearchParams();
      if (tipo) {
        successParams.set('tipo', tipo);
      }
      if (id) {
        successParams.set('id', id);
      }
      if (numero) {
        successParams.set('numero', numero);
      }
      if (clienteId) {
        successParams.set('clienteId', clienteId);
      }
      if (restauranteId) {
        successParams.set('restauranteId', restauranteId);
      }
      successParams.set('metodo', paymentMethod);
      successParams.set('ventaId', result.venta.id);

      router.push(`/${locale}/pos/success?${successParams.toString()}`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Error desconocido';
      setPaymentError(`Error al procesar el pago: ${msg}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const getPosUrl = () => {
    const locale = params.locale ?? 'es';
    const urlParams = new URLSearchParams();
    if (tipo) {
      urlParams.set('tipo', tipo);
    }
    if (id) {
      urlParams.set('id', id);
    }
    if (numero) {
      urlParams.set('numero', numero);
    }
    if (clienteId) {
      urlParams.set('clienteId', clienteId);
    }
    if (restauranteId) {
      urlParams.set('restauranteId', restauranteId);
    }
    return `/${locale}/pos?${urlParams.toString()}`;
  };

  if (cart.length === 0) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold">Tu carrito está vacío</h1>
          <p className="mt-2 text-muted-foreground">Agrega algunos productos antes de pagar</p>
          <Button className="mt-4" onClick={() => router.push(getPosUrl())}>
            Volver al POS
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-4xl py-8">
      <Button variant="ghost" className="mb-6" onClick={() => router.push(getPosUrl())}>
        <ArrowLeft className="mr-2 h-4 w-4" />
        Volver al POS
      </Button>

      {/* Banner de tipo de pedido */}
      {tipo && (
        <div
          className={`mb-6 rounded-lg border p-4 ${
            tipo === 'mesa'
              ? 'border-emerald-500/30 bg-emerald-500/20 dark:border-emerald-500/50 dark:bg-emerald-500/10'
              : 'border-blue-500/30 bg-blue-500/20 dark:border-blue-500/50 dark:bg-blue-500/10'
          }`}
        >
          <div className="flex items-center gap-2">
            {tipo === 'mesa'
              ? (
                  <>
                    <Table className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                    <span className="font-semibold text-emerald-900 dark:text-emerald-100">
                      Mesa
                      {' '}
                      {numero}
                    </span>
                    <span className="text-sm text-emerald-700 dark:text-emerald-300">
                      (ID:
                      {' '}
                      {id}
                      )
                    </span>
                  </>
                )
              : (
                  <>
                    <MapPin className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                    <span className="font-semibold text-blue-900 dark:text-blue-100">Pedido a Domicilio</span>
                    <span className="text-sm text-blue-700 dark:text-blue-300">
                      (Cliente ID:
                      {' '}
                      {clienteId}
                      )
                    </span>
                  </>
                )}
          </div>
        </div>
      )}

      <h1 className="mb-6 text-3xl font-bold">Pago</h1>

      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="mb-4 text-xl font-semibold">Resumen del Pedido</h2>
          <div className="rounded-lg border bg-card p-4">
            {cart.map(item => (
              <div key={item.id} className="mb-3 flex justify-between">
                <div>
                  <p className="font-medium">{item.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatearPesos(item.price)}
                    {' × '}
                    {item.quantity}
                  </p>
                </div>
                <p className="font-medium">{formatearPesos(item.price * item.quantity)}</p>
              </div>
            ))}

            <Separator className="my-4" />

            <div className="space-y-2">
              <div className="flex justify-between font-bold">
                <p>Total</p>
                <p>{formatearPesos(total)}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="order-first md:order-none">
          <h2 className="mb-4 text-xl font-semibold">Método de Pago</h2>
          <div className="flex flex-col gap-4 rounded-lg border bg-card p-4">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={paymentMethod === 'cash' ? 'default' : 'outline'}
                className="h-14 text-lg"
                onClick={() => setPaymentMethod('cash')}
              >
                <Wallet className="mr-2 size-5" />
                Efectivo
              </Button>
              <Button
                type="button"
                variant={paymentMethod === 'card' ? 'default' : 'outline'}
                className="h-14 text-lg"
                onClick={() => setPaymentMethod('card')}
              >
                <CreditCard className="mr-2 size-5" />
                Nequi / tarjeta
              </Button>
            </div>

            {paymentMethod === 'cash' && (
              <div className="flex items-center justify-between rounded-lg bg-muted/40 px-4 py-3">
                <div>
                  <p className="text-sm text-muted-foreground">Recibido</p>
                  <p className="text-2xl font-semibold tabular-nums">{formatearPesos(cashReceivedNumber)}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm text-muted-foreground">Cambio</p>
                  <p className={cn('text-2xl font-semibold tabular-nums', change > 0 && 'text-emerald-600')}>
                    {formatearPesos(change)}
                  </p>
                </div>
              </div>
            )}

            {paymentError && (
              <p className="rounded-md bg-red-50 p-3 text-sm text-red-600 dark:bg-red-950 dark:text-red-400">
                {paymentError}
              </p>
            )}

            <Button
              className="h-16 w-full text-xl"
              onClick={handlePayment}
              disabled={isProcessing || isLoading || !carritoId || !montoSuficiente}
            >
              {isLoading
                ? 'Cargando carrito...'
                : isProcessing
                  ? 'Procesando...'
                  : !montoSuficiente
                      ? 'El recibido es menor al total'
                      : `Confirmar pago ${formatearPesos(total)}`}
            </Button>

            {paymentMethod === 'cash' && (
              <div className="flex flex-col gap-2 border-t pt-4">
                <p className="text-sm text-muted-foreground">
                  Solo si necesitas calcular el cambio: toca el billete o escribe con cuánto paga.
                </p>
                <div className="grid grid-cols-4 gap-2">
                  <Button type="button" variant={cashReceived === null ? 'default' : 'outline'} className="h-12" onClick={() => setCashReceived(null)}>
                    Exacto
                  </Button>
                  {BILLETES.map(b => (
                    <Button key={b} type="button" variant={cashReceived === String(b) ? 'default' : 'outline'} className="h-12 tabular-nums" onClick={() => setCashReceived(String(b))}>
                      {formatearPesos(b)}
                    </Button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0'].map(tecla => (
                    <Button
                      key={tecla}
                      type="button"
                      variant="secondary"
                      className="h-12 text-xl font-semibold"
                      onClick={() => escribir(tecla)}
                    >
                      {tecla}
                    </Button>
                  ))}
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-12 text-xl"
                    onClick={() => setCashReceived(prev => (prev && prev.length > 1 ? prev.slice(0, -1) : null))}
                    aria-label="Borrar"
                  >
                    ⌫
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
