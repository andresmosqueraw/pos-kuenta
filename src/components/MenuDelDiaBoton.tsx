'use client';

import type { MenuDelDia, NegocioMenu } from '@/utils/MenuDelDia';
import { BookOpenText, Loader2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { negocioDelLocal, obtenerMenuDelDia, precargarImagenes } from '@/utils/MenuDelDia';

const CADA = 10 * 60 * 1000; // se revisa cada 10 min y al volver a la pestaña, por si confirmaron o cambiaron el menú

const clave = (negocio: NegocioMenu) => `menu-del-dia:${negocio}`;

function guardado(negocio: NegocioMenu): MenuDelDia | null {
  try {
    const d = JSON.parse(localStorage.getItem(clave(negocio)) ?? 'null') as MenuDelDia | null;
    return d?.fecha === hoyBogota() ? d : null;
  } catch {
    return null;
  }
}

function hoyBogota() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
}

/** Trae el menú, deja sus imágenes listas para pintarse y lo guarda para la próxima visita. */
async function traerMenu(negocio: NegocioMenu): Promise<MenuDelDia> {
  const nuevo = await obtenerMenuDelDia(negocio);
  await precargarImagenes(nuevo.imagenes); // se cambia solo cuando la imagen nueva ya está lista
  localStorage.setItem(clave(negocio), JSON.stringify(nuevo));
  return nuevo;
}

/**
 * Botón «Menú» del punto de venta, solo en los locales con bot de Telegram (Ana Gourmet y Anita Gourmet).
 * Muestra solo la imagen del menú del día del local seleccionado. Se trae y se decodifica apenas carga la página
 * (y queda guardada en el navegador), así que al tocar el botón aparece al instante.
 */
export function MenuDelDiaBoton({ nombreLocal, size }: { nombreLocal: string | null | undefined; size?: 'sm' | 'default' }) {
  const negocio = negocioDelLocal(nombreLocal);
  const [ultimo, setUltimo] = useState<MenuDelDia | null>(null);
  const datos = ultimo?.negocio === negocio ? ultimo : null; // al cambiar de local no se ve el menú del otro
  const [error, setError] = useState(false);

  const actualizar = useCallback((cual: NegocioMenu) => traerMenu(cual).then((nuevo) => {
    setUltimo(nuevo);
    setError(false);
  }, () => setError(true)), []);

  useEffect(() => {
    if (!negocio) {
      return undefined;
    }
    const previo = guardado(negocio); // el de la última visita de hoy: se puede mostrar mientras llega el actual
    if (previo) {
      void precargarImagenes(previo.imagenes).then(() => setUltimo(u => (u?.negocio === negocio ? u : previo)), () => {});
    }
    void actualizar(negocio);
    const alVolver = () => document.visibilityState === 'visible' && void actualizar(negocio);
    const intervalo = setInterval(() => void actualizar(negocio), CADA);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [negocio, actualizar]);

  if (!negocio) {
    return null;
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size={size} className="gap-2">
          <BookOpenText className="size-4" />
          Menú
        </Button>
      </DialogTrigger>
      <DialogContent className="w-auto max-w-[calc(100%-1rem)] gap-0 p-2 duration-0 sm:max-w-none">
        <DialogTitle className="sr-only">{`Menú del día · ${datos?.nombre ?? nombreLocal ?? ''}`}</DialogTitle>
        <DialogDescription className="sr-only">Imagen del menú del día</DialogDescription>
        {datos && datos.imagenes.length > 0
          ? (
              <div className="flex max-h-[calc(100dvh-2rem)] flex-col gap-2 overflow-y-auto">
                {datos.imagenes.map(src => (
                  // Imagen del servidor de menús (dominio externo), ya precargada: <img> simple, sin optimización de Next
                  // eslint-disable-next-line next/no-img-element
                  <img
                    key={src}
                    src={src}
                    alt={`Menú del día de ${datos.nombre}`}
                    width={1080}
                    height={1350}
                    decoding="sync"
                    className="h-auto max-h-[calc(100dvh-2rem)] w-auto rounded-md object-contain"
                  />
                ))}
              </div>
            )
          : error
            ? (
                <div className="flex flex-col items-center gap-3 p-6 text-center">
                  <p className="text-sm text-destructive">No se pudo traer el menú. Revisa la conexión.</p>
                  <Button variant="outline" size="sm" onClick={() => void actualizar(negocio)} className="gap-2">
                    <RefreshCw className="size-4" />
                    Reintentar
                  </Button>
                </div>
              )
            : (
                <div className="flex items-center gap-2 p-10 text-muted-foreground">
                  <Loader2 className="size-5 animate-spin" />
                  Preparando el menú…
                </div>
              )}
      </DialogContent>
    </Dialog>
  );
}
