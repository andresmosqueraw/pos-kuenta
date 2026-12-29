'use client';

import { Check, Printer } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { FacturarVenta } from '@/components/FacturarVenta';
import { Button } from '@/components/ui/button';
import { useThermalPrinter } from '@/hooks/useThermalPrinter';
import { precargarCompleta } from '@/utils/RutasPOS';
import { useCart } from '../context/cart-context';
import { alConfirmar, olvidarPago, pagoDe } from '../datos/pago';
import { claveCarrito, guardarCarrito, leerCarrito, useDatosPOS } from '../datos/pos-store';

type Restaurante = {
  id: number;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  nit: number | null;
};

type PrintError = 'not-installed' | 'no-printer' | 'error' | null;

const SEGUNDOS_VOLVER = 3;
// Poner en true para volver solo a las mesas unos segundos después de cobrar
const VOLVER_SOLO = false;

export default function SuccessPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { cart, cartTotal, clearCart } = useCart();
  const { print } = useThermalPrinter();

  const total = cartTotal;
  const ventaId = searchParams.get('ventaId');
  const mesaNumero = searchParams.get('numero');
  const mesaNombre = searchParams.get('nombre');
  const restauranteId = searchParams.get('restauranteId');
  const metodo = searchParams.get('metodo');
  const tipo = searchParams.get('tipo');
  const pedidoId = searchParams.get('id');
  const clave = restauranteId && tipo && pedidoId ? claveCarrito(restauranteId, tipo, pedidoId) : '';
  const urlMesas = restauranteId ? `/dashboard?restauranteId=${restauranteId}` : '/dashboard';

  // El cobro se registra por detrás: el recibo se ve ya y confirma cuando el servidor responde
  const [estadoPago, setEstadoPago] = useState<'registrando' | 'ok' | 'error' | 'desconocido'>(() => (ventaId ? 'ok' : 'registrando'));
  const [errorPago, setErrorPago] = useState<string | null>(null);
  const [ventaConfirmada, setVentaConfirmada] = useState<string | null>(ventaId);
  const receiptNumber = ventaConfirmada ?? '…';
  const [date] = useState(() =>
    new Intl.DateTimeFormat('es-CO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date()),
  );
  const restaurante = (useDatosPOS(restauranteId ? Number(restauranteId) : null)?.restaurante ?? null) as Restaurante | null;
  const [printError, setPrintError] = useState<PrintError>(null);
  // El botón de factura electrónica solo aparece si el local la tiene conectada
  const [facturacion, setFacturacion] = useState(false);
  useEffect(() => {
    if (!restauranteId) {
      return;
    }
    let vigente = true;
    fetch(`/api/factura/emitir?restauranteId=${restauranteId}`)
      .then(r => r.json())
      .then((d: { conectada?: boolean }) => vigente && setFacturacion(Boolean(d.conectada)))
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [restauranteId]);
  const [printing, setPrinting] = useState(false);
  // Volver solo a las mesas: el cobro queda en Pagar → Confirmar. Tocar la pantalla lo detiene.
  const [segundos, setSegundos] = useState<number | null>(() => (VOLVER_SOLO && ventaId ? SEGUNDOS_VOLVER : null));

  useEffect(() => {
    precargarCompleta(router, urlMesas);
    if (ventaId) {
      return;
    }
    const pago = pagoDe(clave);
    if (!pago) {
      setEstadoPago('desconocido');
      return;
    }
    let vigente = true;
    void pago.then((r) => {
      if (!vigente) {
        return;
      }
      if (r.ok) {
        setVentaConfirmada(String(r.ventaId));
        setEstadoPago('ok');
        if (VOLVER_SOLO) {
          setSegundos(SEGUNDOS_VOLVER);
        }
      } else {
        setErrorPago(r.error);
        setEstadoPago('error');
      }
    });
    return () => {
      vigente = false;
    };
  }, [clave, ventaId, router, urlMesas]);

  const volverAlPedido = () => {
    olvidarPago(clave);
    const p = new URLSearchParams(searchParams.toString());
    p.delete('metodo');
    p.delete('ventaId');
    router.push(`/pos?${p.toString()}`);
  };

  useEffect(() => {
    if (cart.length === 0) {
      router.push(urlMesas);
    }
  }, [cart, router, urlMesas]);

  const handleBackToDashboard = () => {
    if (estadoPago === 'error') {
      return;
    }
    if (estadoPago === 'registrando') {
      // Se vuelve ya: la mesa se ve libre y el pedido se vacía cuando el servidor confirme
      const antes = leerCarrito(clave)?.valor;
      const pedido = mesaNombre || (mesaNumero ? `mesa ${mesaNumero}` : 'el pedido');
      const esperando = alConfirmar(clave, {
        siPago: () => {
          void clearCart();
          guardarCarrito(clave, { carritoId: null, items: [] });
        },
        siFallo: (error) => {
          if (antes) {
            guardarCarrito(clave, antes);
          }
          // eslint-disable-next-line no-alert
          window.alert(`No se registró el pago de ${pedido}: ${error}\nEl pedido sigue abierto; vuelve a cobrarlo.`);
        },
      });
      if (esperando && antes) {
        guardarCarrito(clave, { ...antes, items: [] });
      }
      router.push(urlMesas);
      return;
    }
    olvidarPago(clave);
    void clearCart();
    router.push(urlMesas);
  };

  useEffect(() => {
    if (segundos === null) {
      return;
    }
    if (segundos <= 0) {
      handleBackToDashboard();
      return;
    }
    const t = setTimeout(() => setSegundos(s => (s === null ? null : s - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segundos]);

  const handlePrint = async () => {
    setSegundos(null);
    setPrintError(null);
    setPrinting(true);
    // Si el cobro aún se registra, se espera su número y se imprime apenas llegue
    let numero = ventaConfirmada;
    if (!numero) {
      const r = await pagoDe(clave);
      if (!r?.ok) {
        // Si falló, el aviso de error ya queda en pantalla
        setPrinting(false);
        return;
      }
      numero = String(r.ventaId);
    }
    const result = await print({ restaurante, cart, total, receiptNumber: numero, date, mesaNumero, mesaNombre });
    setPrinting(false);
    if (!result.ok) {
      setPrintError(result.reason);
    }
  };

  if (cart.length === 0) {
    return null;
  }

  const totalItems = cart.reduce((acc, item) => acc + item.quantity, 0);

  return (
    <div className="container mx-auto max-w-md py-8">
      {estadoPago === 'error'
        ? (
            <div role="alert" className="print-hidden mx-auto mb-4 w-[80mm] space-y-3 rounded-md border border-red-500/50 bg-red-500/10 p-3 text-center">
              <p className="font-semibold text-red-600 dark:text-red-400">No se registró el pago</p>
              <p className="text-sm text-red-700 dark:text-red-300">{errorPago}</p>
              <Button className="h-12 w-full" onClick={volverAlPedido}>Volver al pedido</Button>
            </div>
          )
        : (
            <div className="print-hidden mb-4 flex items-center justify-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20">
                <Check className="h-4 w-4 text-emerald-600" />
              </div>
              <span className="font-medium text-emerald-600">
                {estadoPago === 'registrando' ? 'Registrando pago…' : estadoPago === 'desconocido' ? 'Revisa en Ventas que el pago quedó registrado' : 'Pago registrado'}
              </span>
            </div>
          )}

      <div className="mx-auto w-[80mm] bg-white p-4 font-mono text-sm text-black shadow-md print:shadow-none">
        <div className="text-center">
          <h2 className="text-lg font-bold">{restaurante?.nombre ?? 'MI RESTAURANTE'}</h2>
          {restaurante?.nit && (
            <p>
              NIT:
              {' '}
              {restaurante.nit.toLocaleString('es-CO')}
            </p>
          )}
          {restaurante?.direccion && <p>{restaurante.direccion}</p>}
          {restaurante?.telefono && (
            <p>
              Tel:
              {' '}
              {restaurante.telefono}
            </p>
          )}
          <div className="mt-4">
            <p className="font-bold">FACTURA DE VENTA</p>
            <p>
              Recibo #
              {receiptNumber}
            </p>
          </div>
        </div>

        <div className="my-3 border-t border-dashed border-black" />

        <div className="space-y-1">
          <div className="flex justify-between">
            <span>Fecha</span>
            <span>{date}</span>
          </div>
          {mesaNumero && (
            <div className="flex justify-between">
              <span>{mesaNombre ? 'Pedido' : 'Mesa'}</span>
              <span>{mesaNombre || mesaNumero}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span>Cliente</span>
            <span>Consumidor Final</span>
          </div>
        </div>

        <div className="my-3 border-t border-dashed border-black" />

        {cart.map(item => (
          <div key={item.id} className="mb-2">
            <div className="flex justify-between gap-2">
              <span className="flex-1 break-words">
                {item.quantity}
                {' '}
                x
                {' '}
                {item.name}
              </span>
              <span className="shrink-0">
                $
                {(item.price * item.quantity).toLocaleString('es-CO')}
              </span>
            </div>
            <div className="text-xs text-gray-500">
              $
              {item.price.toLocaleString('es-CO')}
              {' '}
              c/u
            </div>
          </div>
        ))}

        <div className="my-3 border-t border-dashed border-black" />

        <div className="space-y-1">
          <div className="flex justify-between text-xs text-gray-500">
            <span>
              {totalItems}
              {' '}
              {totalItems === 1 ? 'artículo' : 'artículos'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>
              $
              {total.toLocaleString('es-CO')}
            </span>
          </div>
          <div className="flex justify-between text-base font-bold">
            <span>TOTAL</span>
            <span>
              $
              {total.toLocaleString('es-CO')}
            </span>
          </div>
        </div>

        <div className="my-3 border-t border-dashed border-black" />

        <div className="text-center text-xs">
          <p>
            Forma de pago:
            {' '}
            {metodo === 'card' ? 'Nequi / tarjeta' : 'Efectivo'}
          </p>
          <p>¡Gracias por su compra!</p>
        </div>
      </div>

      <div className="print-hidden mt-6 flex flex-col gap-3">
        <Button onClick={handleBackToDashboard} disabled={estadoPago === 'error'} className="mx-auto h-14 w-[80mm] text-lg">
          {segundos === null ? 'Volver a las mesas' : `Volviendo a las mesas en ${segundos}…`}
        </Button>
        {/* Con la cuenta regresiva, siempre ocupa su lugar para que los botones no salten al confirmarse el pago */}
        {VOLVER_SOLO && (
          <button
            type="button"
            className={`mx-auto text-sm text-muted-foreground underline underline-offset-4 ${segundos === null ? 'invisible' : ''}`}
            onClick={() => setSegundos(null)}
            tabIndex={segundos === null ? -1 : 0}
            aria-hidden={segundos === null}
          >
            Quedarme aquí
          </button>
        )}
        <Button
          onClick={handlePrint}
          disabled={printing || (estadoPago !== 'ok' && estadoPago !== 'registrando')}
          variant="outline"
          className="mx-auto w-[80mm]"
        >
          <Printer className="mr-2 h-4 w-4" />
          {printing ? 'Imprimiendo...' : 'Imprimir Recibo'}
        </Button>

        {/* Aparece de una vez; si se abre antes de confirmar el cobro, espera el número de la venta */}
        {estadoPago !== 'error' && (
          <div className="mx-auto flex w-[80mm] justify-center [&>button]:w-full">
            <FacturarVenta ventaId={ventaConfirmada ? Number(ventaConfirmada) : null} restauranteId={restauranteId ? Number(restauranteId) : undefined} activa={facturacion} alAbrir={() => setSegundos(null)} />
          </div>
        )}

        {printError && (
          <div className="mx-auto w-[80mm] space-y-2 rounded-md border border-red-200 bg-red-50 p-3 text-center text-xs">
            {printError === 'not-installed'
              ? (
                  <>
                    <p className="font-medium text-red-600">
                      QZ Tray no está instalado en este computador.
                    </p>
                    <p className="text-gray-600">
                      Descárgalo e instálalo como cualquier programa (doble clic):
                    </p>
                    <a
                      href="https://qz.io/download/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block font-medium text-blue-600 underline"
                    >
                      Descargar QZ Tray
                    </a>
                    <p className="text-gray-400">
                      Disponible para Windows, Mac y Linux. Solo se instala una vez.
                    </p>
                  </>
                )
              : printError === 'no-printer'
                ? (
                    <p className="text-red-600">
                      No se encontró ninguna impresora. Verifica que esté conectada y encendida.
                    </p>
                  )
                : (
                    <p className="text-red-600">
                      Error al imprimir. Verifica que la impresora esté lista.
                    </p>
                  )}
          </div>
        )}

      </div>
    </div>
  );
}
