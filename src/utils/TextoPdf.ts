// Texto de un PDF digital (extractos bancarios), página por página y en renglones,
// leído en el navegador. La contraseña del PDF nunca sale del equipo.

type ItemTexto = { str: string; transform: number[] };

export class PdfConClave extends Error {}

export async function textoDePdf(archivo: File, clave?: string): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), ...(clave ? { password: clave } : {}) }).promise;
  } catch (e) {
    if ((e as { name?: string }).name === 'PasswordException') {
      throw new PdfConClave(clave ? 'La contraseña no es correcta.' : 'El PDF tiene contraseña (en Nequi suele ser la cédula del titular).');
    }
    throw e;
  }
  const paginas: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const pagina = await pdf.getPage(n);
    const contenido = await pagina.getTextContent();
    // Agrupa por altura (y) para rearmar los renglones de la tabla
    const renglones = new Map<number, { x: number; s: string }[]>();
    for (const item of contenido.items as ItemTexto[]) {
      if (!item.str?.trim()) {
        continue;
      }
      const y = Math.round(item.transform[5]! / 3) * 3;
      const fila = renglones.get(y) ?? [];
      fila.push({ x: item.transform[4]!, s: item.str.trim() });
      renglones.set(y, fila);
    }
    paginas.push(
      [...renglones.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([, fila]) => fila.sort((a, b) => a.x - b.x).map(f => f.s).join(' | '))
        .join('\n'),
    );
  }
  await pdf.loadingTask.destroy();
  return paginas;
}
