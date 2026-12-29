'use client';

import type { MenuDelDia, NegocioMenu } from '@/utils/MenuDelDia';
import { BookOpenText, ImageIcon, List, Loader2, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { menusParaMostrar, negocioDelLocal, obtenerMenuDelDia } from '@/utils/MenuDelDia';
import { formatearPesos } from '@/utils/Moneda';

const OPCIONES: [NegocioMenu, string][] = [['ana', 'Ana Gourmet'], ['anita', 'Anita Gourmet']];

/**
 * Botón «Menú» del punto de venta: solo en los locales con bot de Telegram (Ana Gourmet y Anita Gourmet). Abre el
 * menú del día (el confirmado en el bot o el sugerido), arranca en el del propio local y deja ver el del otro.
 */
export function MenuDelDiaBoton({ nombreLocal, size }: { nombreLocal: string | null | undefined; size?: 'sm' | 'default' }) {
  const [negocio, setNegocio] = useState<NegocioMenu>(() => negocioDelLocal(nombreLocal) ?? 'ana');
  const [datos, setDatos] = useState<MenuDelDia | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [verImagen, setVerImagen] = useState(false);
  const propio = negocioDelLocal(nombreLocal);

  const cargar = async (cual: NegocioMenu) => {
    setNegocio(cual);
    setCargando(true);
    setError(null);
    setDatos(null);
    try {
      setDatos(await obtenerMenuDelDia(cual));
    } catch {
      setError('No se pudo traer el menú. Revisa la conexión e intenta de nuevo.');
    } finally {
      setCargando(false);
    }
  };

  if (!propio) {
    return null;
  }

  return (
    <Dialog onOpenChange={abierto => abierto && void cargar(propio ?? negocio)}>
      <DialogTrigger asChild>
        <Button variant="outline" size={size} className="gap-2">
          <BookOpenText className="size-4" />
          Menú
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Menú del día
            {datos && (
              <span className={datos.confirmado
                ? 'rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-600'
                : 'rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-600'}
              >
                {datos.confirmado ? 'Confirmado' : 'Sugerido, sin confirmar'}
              </span>
            )}
          </DialogTitle>
          <DialogDescription>
            {datos ? `${datos.fecha_texto.charAt(0).toUpperCase()}${datos.fecha_texto.slice(1)} · ${datos.mensaje}` : 'Cargando el menú de hoy…'}
          </DialogDescription>
        </DialogHeader>

        <div className="inline-flex w-fit rounded-lg border p-1">
          {OPCIONES.map(([clave, nombre]) => (
            <Button
              key={clave}
              size="sm"
              variant={negocio === clave ? 'default' : 'ghost'}
              onClick={() => clave !== negocio && void cargar(clave)}
              disabled={cargando}
            >
              {nombre}
            </Button>
          ))}
        </div>

        {cargando && !datos && (
          <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
            Cargando…
          </div>
        )}

        {error && (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="text-sm text-destructive">{error}</p>
            <Button variant="outline" size="sm" onClick={() => void cargar(negocio)} className="gap-2">
              <RefreshCw className="size-4" />
              Reintentar
            </Button>
          </div>
        )}

        {datos && !verImagen && (
          <div className="space-y-5">
            {menusParaMostrar(datos).map(m => (
              <section key={m.titulo} className="space-y-3">
                <h3 className="flex items-baseline justify-between border-b pb-1 text-lg font-bold">
                  <span>{m.titulo}</span>
                  {m.precio ? <span className="text-base">{formatearPesos(m.precio)}</span> : null}
                </h3>
                <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {m.secciones.map(s => (
                    <div key={s.titulo}>
                      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{s.titulo}</p>
                      <ul className="mt-1 space-y-0.5 text-sm">
                        {s.platos.map(p => <li key={p}>{`• ${p}`}</li>)}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {datos && verImagen && (
          <div className="space-y-3">
            {datos.imagenes.map(src => (
              // Imagen generada por el servidor de menús (dominio externo): <img> simple, sin optimización de Next
              // eslint-disable-next-line next/no-img-element
              <img key={src} src={src} alt={`Menú de ${datos.nombre}`} className="w-full rounded-md border" />
            ))}
          </div>
        )}

        {datos && datos.imagenes.length > 0 && (
          <Button variant="secondary" onClick={() => setVerImagen(v => !v)} className="gap-2">
            {verImagen ? <List className="size-4" /> : <ImageIcon className="size-4" />}
            {verImagen ? 'Ver como lista' : 'Ver imagen para publicar'}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
