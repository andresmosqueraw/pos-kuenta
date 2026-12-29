// Ordena con IA el texto de un extracto bancario (Nequi, Daviplata, bancos) en movimientos.
// El texto ya viene extraído del PDF en el navegador: aquí no llegan ni el PDF ni su contraseña.
import type { MovimientoLeido } from '@/utils/Transacciones';
import { limpiarMovimientos } from '@/utils/Transacciones';

const URL_GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';

const numeroONull = { type: ['number', 'null'] };
const ESQUEMA = {
  type: 'object',
  properties: {
    movimientos: {
      type: 'array',
      description: 'Un elemento por cada movimiento de la tabla, en el mismo orden del extracto.',
      items: {
        type: 'object',
        properties: {
          fecha: { type: 'string', description: 'Fecha del movimiento en formato YYYY-MM-DD.' },
          hora: { type: ['string', 'null'], description: 'Hora HH:MM si aparece.' },
          descripcion: { type: 'string', description: 'La descripción tal como aparece (ej. "RECIBI POR BRE-B DE: JUAN PEREZ").' },
          contraparte: { type: ['string', 'null'], description: 'Nombre de quien envía o recibe, si aparece.' },
          valor: { type: 'number', description: 'Valor en pesos: POSITIVO si entra dinero a la cuenta, NEGATIVO si sale.' },
          saldo: { ...numeroONull, description: 'Saldo después del movimiento, si aparece.' },
          referencia: { type: ['string', 'null'], description: 'Número de referencia o autorización, si aparece.' },
        },
        required: ['fecha', 'descripcion', 'valor'],
      },
    },
  },
  required: ['movimientos'],
};

function instrucciones(contexto: { entidad: string; anio: string }) {
  return `Este es el texto de una página de un extracto de ${contexto.entidad} de un restaurante en Colombia. Las columnas vienen separadas por " | ".
Devuelve cada movimiento de la tabla de movimientos. Reglas:
- No inventes movimientos ni incluyas totales, resúmenes, saldo inicial/final, encabezados ni publicidad.
- Valores en pesos colombianos: "$1.234.567,89" o "$1,234,567.89" es 1234567.89. Quita "$", puntos y comas de miles.
- Signo: entradas (recibí, recarga, abono, consignación, "de:") en positivo; salidas (envío, pago, compra, retiro, "para:", comisión, 4x1000/GMF) en negativo. Si el extracto ya trae el signo o columnas de débito/crédito, respétalo.
- Fechas sin año: usa ${contexto.anio} salvo que el extracto diga otro año.
- Si la página no tiene movimientos, devuelve una lista vacía.`;
}

type Modelo = { llave: string | undefined; modelo: string };

function cadena(): Modelo[] {
  const gratis = process.env.GEMINI_API_KEY_GRATIS;
  return [
    { llave: gratis, modelo: 'gemini-3.5-flash-lite' },
    { llave: gratis, modelo: 'gemini-3.1-flash-lite' },
    { llave: gratis, modelo: process.env.GEMINI_MODEL_GRATIS || 'gemini-3.8-flash' },
    { llave: process.env.GEMINI_API_KEY, modelo: process.env.GEMINI_MODEL || 'gemini-3.8-flash' },
  ].filter(m => m.llave);
}

export class ErrorExtracto extends Error {}

function extraerJson(texto: string): unknown {
  const limpio = texto.replace(/```(?:json)?/g, '');
  const inicio = limpio.indexOf('{');
  const fin = limpio.lastIndexOf('}');
  if (inicio < 0 || fin < inicio) {
    throw new ErrorExtracto('La IA no devolvió movimientos.');
  }
  return JSON.parse(limpio.slice(inicio, fin + 1));
}

export async function leerPaginaExtracto(texto: string, contexto: { entidad: string; anio: string }): Promise<MovimientoLeido[]> {
  const modelos = cadena();
  if (modelos.length === 0) {
    throw new ErrorExtracto('Falta la llave de Gemini en el servidor.');
  }
  let ultimo = '';
  for (const m of modelos) {
    try {
      const r = await fetch(`${URL_GEMINI}/${m.modelo}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': m.llave! },
        signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${instrucciones(contexto)}\n\n--- TEXTO DE LA PÁGINA ---\n${texto.slice(0, 60_000)}` }] }],
          generationConfig: { temperature: 0, responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: ESQUEMA } } },
        }),
      });
      if (!r.ok) {
        ultimo = `${m.modelo}: ${r.status}`;
        continue;
      }
      const datos = await r.json() as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
      const salida = (datos.candidates?.[0]?.content?.parts ?? []).filter(p => !p.thought).map(p => p.text ?? '').join('');
      const json = extraerJson(salida) as { movimientos?: unknown };
      return limpiarMovimientos(json.movimientos);
    } catch (e) {
      ultimo = `${m.modelo}: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
  console.error('❌ [lector-extracto]', ultimo);
  throw new ErrorExtracto('No se pudo leer el extracto. Intenta de nuevo en un momento.');
}
