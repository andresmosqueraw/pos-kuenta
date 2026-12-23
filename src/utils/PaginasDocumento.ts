'use client';

/** Convierte un PDF o una foto en imágenes de página, en el navegador (el archivo completo nunca se sube). */

export type PaginaImagen = {
  numero: number;
  base64: string;
  mime: 'image/jpeg';
  /** Para ver la página al revisar. */
  url: string;
};

const LADO_MAX = 2000;
const CALIDAD = 0.85;

async function lienzoAPagina(lienzo: HTMLCanvasElement, numero: number): Promise<PaginaImagen> {
  const blob = await new Promise<Blob>((ok, mal) =>
    lienzo.toBlob(b => (b ? ok(b) : mal(new Error('No se pudo convertir la página'))), 'image/jpeg', CALIDAD));
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binario = '';
  for (let i = 0; i < buffer.length; i += 0x8000) {
    binario += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
  }
  return { numero, base64: btoa(binario), mime: 'image/jpeg', url: URL.createObjectURL(blob) };
}

function escala(ancho: number, alto: number) {
  return Math.min(1, LADO_MAX / Math.max(ancho, alto));
}

export function esPdf(archivo: File) {
  return archivo.type === 'application/pdf' || archivo.name.toLowerCase().endsWith('.pdf');
}

/** Número de páginas (1 si es una foto). */
export async function contarPaginas(archivo: File): Promise<number> {
  if (!esPdf(archivo)) {
    return 1;
  }
  const pdf = await abrirPdf(archivo);
  const n = pdf.numPages;
  await pdf.loadingTask.destroy();
  return n;
}

async function abrirPdf(archivo: File) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  return pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) }).promise;
}

/** Entrega las páginas una por una (desde..hasta, contando desde 1). */
export async function* paginasDe(archivo: File, desde = 1, hasta = Number.POSITIVE_INFINITY): AsyncGenerator<PaginaImagen> {
  if (!esPdf(archivo)) {
    const bitmap = await createImageBitmap(archivo);
    const f = escala(bitmap.width, bitmap.height);
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(bitmap.width * f);
    lienzo.height = Math.round(bitmap.height * f);
    lienzo.getContext('2d')!.drawImage(bitmap, 0, 0, lienzo.width, lienzo.height);
    bitmap.close();
    yield await lienzoAPagina(lienzo, 1);
    return;
  }

  const pdf = await abrirPdf(archivo);
  try {
    const fin = Math.min(hasta, pdf.numPages);
    for (let n = Math.max(1, desde); n <= fin; n++) {
      const pagina = await pdf.getPage(n);
      const base = pagina.getViewport({ scale: 1 });
      // Las hojas escaneadas vienen en puntos (≈ 600×850): se amplían hasta ~2000 px de lado para leer la letra
      const viewport = pagina.getViewport({ scale: Math.min(3, LADO_MAX / Math.max(base.width, base.height)) });
      const lienzo = document.createElement('canvas');
      lienzo.width = Math.round(viewport.width);
      lienzo.height = Math.round(viewport.height);
      await pagina.render({ canvas: lienzo, viewport }).promise;
      pagina.cleanup();
      yield await lienzoAPagina(lienzo, n);
    }
  } finally {
    await pdf.loadingTask.destroy();
  }
}
