import { after } from 'next/server';
import { registrarEvento } from '@/libs/PostHogServer';
import { createClient } from '@/libs/supabase/server';
import { mensajeErrorCaja } from '@/services/caja.service';

export type CrearVentaData = {
  carritoId: number;
  restauranteId: number;
  clienteId?: number | null;
  total: number;
  dineroRecibido: number;
  cambioDado: number;
  tipoDePedido: 'MESA' | 'DOMICILIO';
  metodoPago: string;
};

/**
 * Registra la venta en una sola transacción (función registrar_venta):
 * venta + detalle + cerrar el pedido + liberar la mesa. El total se
 * recalcula en la base de datos con los productos del pedido.
 */
export async function crearVenta(data: CrearVentaData) {
  const supabase = await createClient();

  const { data: venta, error } = await supabase
    .rpc('registrar_venta', {
      p_carrito_id: data.carritoId,
      p_total: data.total,
      p_dinero_recibido: data.dineroRecibido,
      p_cambio_dado: data.cambioDado,
      p_metodo_pago: data.metodoPago,
      p_cliente_id: data.clienteId || null,
    })
    .single();

  if (error || !venta) {
    console.error('❌ [crearVenta] Error registrando venta:', error);
    if (/^(?:CAJA_CERRADA|CAJA_VENCIDA|SUSCRIPCION_INACTIVA|SIN_ACCESO|DATO_INVALIDO):/.test(error?.message ?? '')) {
      throw new Error(mensajeErrorCaja(error?.message));
    }
    throw new Error('Error al crear la venta');
  }

  // La estadística se envía después de responder: el cobro no la espera
  after(() => registrarEvento('venta cobrada', data.restauranteId, { metodo_pago: data.metodoPago, tipo_pedido: data.tipoDePedido }));
  return { success: true, venta: venta as Record<string, unknown> };
}
