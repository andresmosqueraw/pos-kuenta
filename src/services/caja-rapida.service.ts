import type { CajaParaCerrar } from '@/components/caja/CajaRapida';
import type { CajaSesion } from '@/types/database';
import { getResumenCaja, getUltimaBase } from '@/services/caja.service';
import { estadoCaja } from '@/utils/DiaTrabajo';

export type DatosCajaRapida = {
  ultimaBase: number | null;
  cajaParaCerrar: CajaParaCerrar | null;
};

/** Lo que necesita la ventana rápida de caja: base sugerida y, si hay caja abierta, lo esperado al cerrarla. */
export async function getDatosCajaRapida(restauranteId: number, caja: CajaSesion | null): Promise<DatosCajaRapida> {
  const [ultimaBase, resumen] = await Promise.all([
    getUltimaBase(restauranteId),
    caja ? getResumenCaja(caja.id) : Promise.resolve(null),
  ]);

  return {
    ultimaBase,
    cajaParaCerrar: caja
      ? {
          id: caja.id,
          abiertaEn: caja.abierta_en,
          efectivoEsperado: Number(resumen?.efectivo_esperado ?? caja.monto_inicial),
          numVentas: resumen?.num_ventas ?? 0,
          totalVentas: resumen?.total_ventas ?? 0,
          vencida: estadoCaja(caja).vencida,
        }
      : null,
  };
}
