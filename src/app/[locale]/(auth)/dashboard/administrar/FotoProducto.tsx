'use client';

import { Camera, Loader2, X } from 'lucide-react';
import Image from 'next/image';
import { useRef, useState, useTransition } from 'react';
import { cn } from '@/lib/utils';
import { createClient } from '@/libs/supabase/client';
import { cambiarImagenProductoAction } from './actions';

const LADO_MAXIMO = 800;

/** Achica la foto en el navegador (las de la cámara pesan varios MB) y la pasa a WebP o JPEG. */
async function prepararFoto(archivo: File): Promise<Blob> {
  const bitmap = await createImageBitmap(archivo);
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const aBlob = (tipo: string) => new Promise<Blob | null>(resolve => canvas.toBlob(resolve, tipo, 0.82));
  const webp = await aBlob('image/webp');
  if (webp?.type === 'image/webp') {
    return webp;
  }
  const jpeg = await aBlob('image/jpeg');
  if (!jpeg) {
    throw new Error('No se pudo leer la foto');
  }
  return jpeg;
}

/** Miniatura del producto: tocarla abre la cámara o la galería para cambiar la foto. */
export function FotoProducto({
  restauranteId,
  productoId,
  nombre,
  imagen,
  imagenPropia,
}: {
  restauranteId: number;
  productoId: number;
  nombre: string;
  imagen: string;
  imagenPropia: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [vista, setVista] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const ocupado = subiendo || pendiente;

  const subir = async (archivo: File) => {
    setError(null);
    setSubiendo(true);
    try {
      const foto = await prepararFoto(archivo);
      setVista(URL.createObjectURL(foto));
      const extension = foto.type === 'image/webp' ? 'webp' : 'jpg';
      const ruta = `${restauranteId}/${productoId}-${Date.now()}.${extension}`;

      const supabase = createClient();
      const { error: errorSubida } = await supabase.storage
        .from('productos')
        .upload(ruta, foto, { contentType: foto.type, cacheControl: '31536000' });
      if (errorSubida) {
        throw errorSubida;
      }
      const { data } = supabase.storage.from('productos').getPublicUrl(ruta);

      startTransition(async () => {
        const r = await cambiarImagenProductoAction(restauranteId, productoId, data.publicUrl);
        if (r.error) {
          setError(r.error);
          setVista(null);
        }
      });
    } catch (e) {
      console.error('❌ [FotoProducto]', e);
      setError('No se pudo subir la foto. Inténtalo de nuevo.');
      setVista(null);
    } finally {
      setSubiendo(false);
    }
  };

  const quitar = () => {
    setError(null);
    startTransition(async () => {
      const r = await cambiarImagenProductoAction(restauranteId, productoId, null);
      if (r.error) {
        setError(r.error);
      } else {
        setVista(null);
      }
    });
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={ocupado}
        className="group relative block size-14 overflow-hidden rounded-md border bg-muted"
        aria-label={`Cambiar foto de ${nombre}`}
        title={error ?? `Cambiar foto de ${nombre}`}
      >
        <Image src={vista ?? imagen} alt={nombre} fill sizes="56px" className="object-cover" unoptimized={!!vista} />
        <span
          className={cn(
            'absolute inset-0 flex items-center justify-center bg-black/40 text-white transition-opacity',
            ocupado ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
          )}
        >
          {ocupado ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />}
        </span>
        {error && <span className="absolute inset-x-0 bottom-0 bg-destructive text-[10px] text-white">Error</span>}
      </button>
      {imagenPropia && !ocupado && (
        <button
          type="button"
          onClick={quitar}
          className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm"
          aria-label={`Quitar foto de ${nombre}`}
          title="Quitar foto (vuelve la de por defecto)"
        >
          <X className="size-3.5" />
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          e.target.value = '';
          if (archivo) {
            void subir(archivo);
          }
        }}
      />
    </div>
  );
}
