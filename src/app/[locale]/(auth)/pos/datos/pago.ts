'use client';

/**
 * Cobro sin espera: al tocar Pagar se abre el recibo de una vez y la venta se
 * registra por detrás. El recibo muestra "Registrando…" hasta que el servidor confirma,
 * y si falla avisa y deja volver al pedido (que sigue intacto).
 */

export type ResultadoPago = { ok: true; ventaId: number } | { ok: false; error: string };

type DatosVenta = {
  restauranteId: number;
  clienteId: number | null;
  total: number;
  dineroRecibido: number;
  cambioDado: number;
  tipoDePedido: 'MESA' | 'DOMICILIO';
  metodoPago: 'efectivo' | 'nequi';
};

let actual: { clave: string; promesa: Promise<ResultadoPago> } | null = null;

export function iniciarPago(
  clave: string,
  obtenerCarritoId: () => Promise<number | null>,
  datos: DatosVenta,
): Promise<ResultadoPago> {
  const promesa = (async (): Promise<ResultadoPago> => {
    try {
      const carritoId = await obtenerCarritoId();
      if (!carritoId) {
        return { ok: false, error: 'El pedido no se pudo guardar. Vuelve al pedido e intenta de nuevo.' };
      }
      const r = await fetch('/api/venta/crear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ carritoId, ...datos }),
      });
      const result = await r.json().catch(() => ({}));
      if (!result.success) {
        return { ok: false, error: result.error || 'No se pudo registrar el pago' };
      }
      return { ok: true, ventaId: Number(result.venta.id) };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'No se pudo registrar el pago' };
    }
  })();
  actual = { clave, promesa };
  return promesa;
}

/** El cobro en curso (o recién terminado) de este pedido, si lo hay. */
export function pagoDe(clave: string): Promise<ResultadoPago> | null {
  return actual?.clave === clave ? actual.promesa : null;
}

export function olvidarPago(clave: string) {
  if (actual?.clave === clave) {
    actual = null;
  }
}

/**
 * Para salir del recibo sin esperar la confirmación: lo que falta se hace por detrás
 * cuando el servidor responda (vaciar el pedido si se pagó, o avisar si falló).
 * El pedido no se toca antes: vaciarlo mientras se registra dejaría la venta sin productos.
 */
export function alConfirmar(
  clave: string,
  acciones: { siPago: () => void; siFallo: (error: string) => void },
) {
  const promesa = pagoDe(clave);
  if (!promesa) {
    return false;
  }
  void promesa.then((r) => {
    olvidarPago(clave);
    if (r.ok) {
      acciones.siPago();
    } else {
      acciones.siFallo(r.error);
    }
  });
  return true;
}
