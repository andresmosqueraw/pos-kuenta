import type { DiaLeido, PaginaLeida, TipoDocumento } from '@/utils/LecturaGastos';

const MODELO = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
// Cuánto "piensa" el modelo: low es varias veces más rápido y basta para transcribir
const PENSAR = process.env.GEMINI_THINKING || 'low';
// Detalle con que mira la imagen: ultra_high ayuda con dígitos pequeños escritos a mano
const RESOLUCION = process.env.GEMINI_RESOLUCION || 'media_resolution_ultra_high';
const URL_GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';

const numeroONull = { type: ['number', 'null'] };

const ESQUEMA = {
  type: 'object',
  properties: {
    tipo: {
      type: 'string',
      enum: ['libreta', 'factura', 'otro'],
      description: 'libreta: hoja del cuaderno diario de gastos y cierre. factura: cuenta de cobro, remisión o factura de un proveedor. otro: nada de lo anterior.',
    },
    proveedor: { type: ['string', 'null'], description: 'Solo factura: el nombre del vendedor o almacén impreso o escrito como emisor. El "Cliente" de la factura es el propio local: nunca es el proveedor. null si no aparece el vendedor.' },
    total_factura: { ...numeroONull, description: 'Solo factura: el total escrito.' },
    dias: {
      type: 'array',
      description: 'Libreta: un elemento por cada día de la hoja, en el orden en que aparecen. Factura: un solo elemento.',
      items: {
        type: 'object',
        properties: {
          fecha: { type: ['string', 'null'], description: 'Fecha en formato YYYY-MM-DD.' },
          fecha_texto: { type: 'string', description: 'La fecha tal como está escrita (ej. "Jueves 22/oct/2026").' },
          gastos: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                concepto: { type: 'string', description: 'Lo comprado o pagado, como está escrito, con ortografía corregida (ej. "Aguacate", "Turnos", "Arriendo", "Fama").' },
                monto: { ...numeroONull, description: 'Valor en pesos colombianos como número entero, sin puntos ni signos.' },
                cantidad: { ...numeroONull, description: 'Cantidad si está escrita (sobre todo en facturas).' },
                dudoso: { type: 'boolean', description: 'true si la letra no se lee con seguridad.' },
              },
              required: ['concepto', 'monto', 'cantidad', 'dudoso'],
            },
          },
          cierre: {
            type: ['object', 'null'],
            description: 'Totales anotados al final del día en la libreta. null en facturas.',
            properties: {
              gastos_anotados: { ...numeroONull, description: 'El total "Gastos" escrito.' },
              efectivo: numeroONull,
              nequi: numeroONull,
              qr: numeroONull,
              daviplata: numeroONull,
              venta_total: { ...numeroONull, description: '"TOTAL" o "V. TOTAL" de venta del día.' },
              desayunos: numeroONull,
              postres: numeroONull,
            },
            required: ['gastos_anotados', 'efectivo', 'nequi', 'qr', 'daviplata', 'venta_total', 'desayunos', 'postres'],
          },
          personal: {
            type: 'array',
            description: 'Quién trabajó: Caja, Cocina, Meseros, Domicilios, Descanso…',
            items: {
              type: 'object',
              properties: {
                rol: { type: 'string' },
                nombres: { type: 'array', items: { type: 'string' } },
              },
              required: ['rol', 'nombres'],
            },
          },
          notas: { type: 'string', description: 'Algo importante que no encaje en lo demás, o vacío.' },
        },
        required: ['fecha', 'fecha_texto', 'gastos', 'cierre', 'personal', 'notas'],
      },
    },
  },
  required: ['tipo', 'proveedor', 'total_factura', 'dias'],
};

function instrucciones(contexto: { local: string; ultimaFecha?: string | null; hoy: string; tipoEsperado?: TipoDocumento }) {
  return `Eres un asistente contable de restaurantes en Colombia. Lee esta imagen escrita a mano o impresa del local "${contexto.local}" y transcribe sus datos exactamente.

Hay dos clases de documento:
1. Libreta diaria (cuaderno contable): cada día tiene un encabezado con día de la semana y fecha; debajo una lista de gastos (concepto y valor con $); al final del día los totales: "Gastos", "Efectivo", "Nequi", "QR", "Daviplata", "TOTAL" o "V. TOTAL", "Desayunos", "Postres"; y luego el personal del turno (Caja, Cocina, Meseros, Domicilios, Descanso). Una hoja puede tener 1, 2 o 3 días, en columnas o seguidos.
2. Factura o cuenta de cobro de un proveedor: cliente, fecha, renglones con cantidad, artículo y valor total, y un total. El "Cliente" anotado es el propio local (comprador), no el proveedor.

Reglas:
- Los totales del final del día NO son gastos: van en "cierre", nunca en "gastos".
- Valores en pesos colombianos: "$1'504.980" = 1504980; "490.000" = 490000; "-o-" o "—" = null.
- Si un renglón está tachado y reescrito, usa el valor corregido.
- Una fecha incompleta como "23/oct/26" o "Jueves 04" complétala con el contexto. ${contexto.ultimaFecha ? `La página anterior terminó el ${contexto.ultimaFecha}; normalmente esta sigue después.` : ''} Hoy es ${contexto.hoy}; no hay fechas futuras.
- No inventes renglones ni valores. Si algo no se lee, marca dudoso: true y escribe tu mejor lectura.
- Un día marcado solo como "Descanso" o sin gastos va con gastos vacíos.
${contexto.tipoEsperado && contexto.tipoEsperado !== 'otro' ? `- Se espera una ${contexto.tipoEsperado}.` : ''}`;
}

export class ErrorLector extends Error {
  constructor(message: string, readonly reintentarEn?: number) {
    super(message);
  }
}

function limpiarDia(d: DiaLeido): DiaLeido {
  return {
    fecha: d.fecha ?? null,
    fecha_texto: String(d.fecha_texto ?? ''),
    gastos: (d.gastos ?? [])
      .filter(g => String(g.concepto ?? '').trim())
      .map(g => ({
        concepto: String(g.concepto).trim(),
        monto: typeof g.monto === 'number' && Number.isFinite(g.monto) ? Math.round(g.monto) : null,
        cantidad: typeof g.cantidad === 'number' && Number.isFinite(g.cantidad) ? g.cantidad : null,
        dudoso: Boolean(g.dudoso),
      })),
    cierre: d.cierre ?? null,
    personal: (d.personal ?? []).filter(p => p?.rol),
    notas: String(d.notas ?? ''),
  };
}

/** Lee una página (imagen) con Gemini y devuelve los datos sin guardar nada. */
export async function leerPaginaGastos(
  imagen: { base64: string; mime: string },
  contexto: { local: string; ultimaFecha?: string | null; hoy: string; tipoEsperado?: TipoDocumento },
): Promise<PaginaLeida> {
  const llave = process.env.GEMINI_API_KEY;
  if (!llave) {
    throw new ErrorLector('Falta configurar la llave de Gemini (GEMINI_API_KEY) en el servidor.');
  }

  const respuesta = await fetch(`${URL_GEMINI}/${MODELO}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': llave },
    body: JSON.stringify({
      contents: [{
        parts: [
          { inlineData: { mimeType: imagen.mime, data: imagen.base64 }, mediaResolution: { level: RESOLUCION } },
          { text: instrucciones(contexto) },
        ],
      }],
      generationConfig: {
        temperature: 0,
        thinkingConfig: { thinkingLevel: PENSAR },
        responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: ESQUEMA } },
      },
    }),
  });

  if (!respuesta.ok) {
    const cuerpo = await respuesta.text().catch(() => '');
    console.error('❌ [leerPaginaGastos] Gemini', respuesta.status, cuerpo.slice(0, 500));
    if (respuesta.status === 429) {
      const segundos = Number(cuerpo.match(/"retryDelay":\s*"(\d+)/)?.[1] ?? 30);
      throw new ErrorLector('Gemini pidió esperar un momento (límite del plan gratis).', segundos);
    }
    if (respuesta.status === 400 && /API key/i.test(cuerpo)) {
      throw new ErrorLector('La llave de Gemini no es válida.');
    }
    if (respuesta.status === 403) {
      throw new ErrorLector('La llave de Gemini no tiene permiso para este modelo.');
    }
    if (respuesta.status === 404) {
      throw new ErrorLector(`El modelo ${MODELO} no existe para esta llave. Cambia GEMINI_MODEL.`);
    }
    throw new ErrorLector('Gemini no pudo leer la página. Inténtalo de nuevo.', respuesta.status >= 500 ? 5 : undefined);
  }

  const datos = await respuesta.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const texto = datos.candidates?.[0]?.content?.parts?.map(p => p.text ?? '').join('') ?? '';
  let pagina: PaginaLeida;
  try {
    pagina = JSON.parse(texto) as PaginaLeida;
  } catch {
    console.error('❌ [leerPaginaGastos] respuesta no es JSON:', texto.slice(0, 300));
    throw new ErrorLector('La lectura salió incompleta. Inténtalo de nuevo.', 2);
  }

  return {
    tipo: pagina.tipo === 'libreta' || pagina.tipo === 'factura' ? pagina.tipo : 'otro',
    proveedor: pagina.proveedor?.trim() || null,
    total_factura: typeof pagina.total_factura === 'number' ? pagina.total_factura : null,
    dias: (pagina.dias ?? []).map(limpiarDia),
  };
}
