/**
 * Avisa a la ventana de caja (en Mesas y Domicilios) que hace falta abrir la caja
 * antes de entrar al POS. Así no se navega a una página que solo redirige de vuelta.
 */
export const EVENTO_PEDIR_CAJA = 'kuenta:pedir-caja';

export type PedidoCaja = { destino: string };

export function pedirCaja(destino: string) {
  window.dispatchEvent(new CustomEvent<PedidoCaja>(EVENTO_PEDIR_CAJA, { detail: { destino } }));
}
