import { marcaDeTiempo } from '@/utils/Tiempo';
import { POSClient } from './POSClient';

/**
 * El POS se pinta con los datos que el navegador ya tiene del local (ver datos/pos-store);
 * aquí no se consulta nada para que abrir una mesa sea instantáneo.
 */
export default async function POSPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const restauranteId = typeof params.restauranteId === 'string' ? Number(params.restauranteId) : null;

  // generado cambia cuando el servidor vuelve a pintar la página (p. ej. tras editar productos)
  return <POSClient restauranteId={restauranteId} generado={marcaDeTiempo()} />;
}
