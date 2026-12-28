import type { DiaLeido, PaginaLeida, TipoDocumento } from '@/utils/LecturaGastos';
import { adivinarCategoria, CATEGORIAS_GASTO, esCategoria } from '@/utils/CategoriaGasto';

// Cuánto "piensa" Gemini: low es varias veces más rápido y basta para transcribir
const PENSAR = process.env.GEMINI_THINKING || 'low';
// Detalle con que Gemini mira la imagen: ultra_high ayuda con dígitos pequeños escritos a mano
const RESOLUCION = process.env.GEMINI_RESOLUCION || 'media_resolution_ultra_high';
const URL_GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';

/**
 * Orden en que se intenta leer cada página. Primero todo lo gratis; la llave de pago
 * de Gemini (GEMINI_API_KEY) solo se usa cuando las gratis están agotadas.
 * Un proveedor sin llave configurada se salta.
 */
type Proveedor = {
  nombre: string;
  tipo: 'gemini' | 'openai';
  llave: string | undefined;
  modelo: string;
  url?: string;
  /** El modelo acepta esquema JSON y opciones de Gemini 3 (pensar, resolución) */
  completo?: boolean;
  gratis: boolean;
};

function cadena(): Proveedor[] {
  const gratis = process.env.GEMINI_API_KEY_GRATIS;
  const gemini = (modelo: string, completo = true): Proveedor =>
    ({ nombre: `Gemini gratis (${modelo})`, tipo: 'gemini', llave: gratis, modelo, completo, gratis: true });
  return [
    // Google AI Studio, plan gratis: cada modelo tiene su propio cupo diario.
    // Primero los Flash completos: leen bien la letra a mano. Los Lite son más rápidos y leen
    // bien facturas, pero en la libreta confunden totales con gastos; quedan de respaldo (500 al día)
    gemini(process.env.GEMINI_MODEL_GRATIS || 'gemini-3.8-flash'),
    gemini('gemini-3.6-flash'),
    gemini('gemini-3-flash-preview'),
    gemini('gemini-3.5-flash-lite'),
    gemini('gemini-3.1-flash-lite'),
    gemini('gemma-4-31b-it', false),
    // OpenRouter: modelos gratis con visión (50 lecturas al día en total)
    {
      nombre: 'OpenRouter gratis',
      tipo: 'openai',
      llave: process.env.OPENROUTER_API_KEY,
      modelo: process.env.OPENROUTER_MODEL || 'nvidia/nemotron-3.5-super-vl:free',
      url: 'https://openrouter.ai/api/v1/chat/completions',
      gratis: true,
    },
    // Groq: plan gratis (100 lecturas al día)
    {
      nombre: 'Groq gratis',
      tipo: 'openai',
      llave: process.env.GROQ_API_KEY,
      modelo: process.env.GROQ_MODEL || 'qwen/qwen3.8-27b',
      url: 'https://api.groq.com/openai/v1/chat/completions',
      gratis: true,
    },
    // Último recurso: Gemini con la llave de pago
    {
      nombre: 'Gemini de pago',
      tipo: 'gemini',
      llave: process.env.GEMINI_API_KEY,
      modelo: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
      completo: true,
      gratis: false,
    },
  ];
}

// Proveedores agotados en esta instancia del servidor: clave → hasta cuándo (ms)
const RESPALDO_OPENROUTER = ['google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'];

const agotados = new Map<string, number>();
const claveDe = (p: Proveedor) => `${p.nombre}|${p.modelo}`;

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
                categoria: {
                  type: 'string',
                  enum: CATEGORIAS_GASTO.map(c => c.valor),
                  description: `Tipo de gasto. ${CATEGORIAS_GASTO.map(c => `${c.valor}: ${c.ayuda}`).join('. ')}.`,
                },
                dudoso: { type: 'boolean', description: 'true si la letra no se lee con seguridad.' },
              },
              required: ['concepto', 'monto', 'cantidad', 'categoria', 'dudoso'],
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
          cuadre: { type: 'string', description: 'Vacío si la suma de los gastos da el total "Gastos" anotado (o no hay total). Si no da: en una frase corta, la diferencia y su causa más probable. Ej.: "La cajera sumó mal: los renglones dan 2.844.175 y anotó 2.843.950." o "Faltan 60.000: Pollo puede ser 477.200 o 417.200."' },
        },
        required: ['fecha', 'fecha_texto', 'gastos', 'cierre', 'personal', 'notas', 'cuadre'],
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
- Comprueba cada día: la suma de sus gastos debe dar el total "Gastos" anotado. Si no da, vuelve a leer cifra por cifra antes de responder; casi siempre la diferencia es un dígito mal leído (60.000, 600.000, 6.000, 80.000, 100.000, 200.000 o 2.000 de diferencia). Si después de revisar sigue sin dar, deja tu mejor lectura, marca dudoso el renglón sospechoso y no cambies el total escrito. Explica la diferencia en "cuadre": si todos los renglones se leen claros, di que la cajera sumó mal (las cajeras se equivocan sumando o dejan un renglón por fuera del total); si hay una cifra borrosa, di cuál y sus dos lecturas posibles.
- Errores de lectura que ya se cometieron en estas libretas y NO debes repetir:
  · El 1 manuscrito tiene un trazo inicial y se parece a un 7. Un 7 lleva barra horizontal arriba bien marcada; si no la tiene, es 1. Ej.: "$140.000" se leyó 740.000, "$110.000" se leyó 710.000, "$183.200" se leyó 783.200, "$12.000" se leyó 72.000, "$15.900" se leyó 75.900, "$123.000" se leyó 723.000. Un 7 al inicio que vuelve el valor absurdo para el producto (bagres, pollo, huevos, plátano, aguacates, varios de 700.000) casi seguro es 1.
  · El 8 se ha leído como 2 o como 3: aguacates de "$80.000" quedaron en 20.000 varias veces, "$85.000" en 25.000, "$958.000" en 752.000. Aguacates suelen costar entre 40.000 y 120.000.
  · El 3 se ha leído como 5 ("$315.800" como 515.800, "$333.100" como 533.100) y el 0 como 6 ("$140.000" como 146.000). El 9 se ha leído como 7 ("$590.000" como 510.000, "$192.600" como 112.600).
  · Un "1" antes del valor no es un dígito extra si no cuadra: "$34.000" se leyó 134.000 y "$40.000" como 140.000. Al revés, no omitas un dígito: "$1'561.000" se leyó 156.000.
  · El signo "$" pegado a un 1 parece un 7 ("$1" se ve como "$7" o "#7"). Se leyó "$137.400" como 737.400, "$10.000" como 70.000, "$13.000" como 73.000, "$12.000" como 72.000 y el total "$1'013.900" como 1'793.900. Precios normales en estas libretas: pollo 80.000–200.000, Fama 150.000–330.000, huevos ~108.000, banano ~10.000, moto/taxi/uber 5.000–20.000, placita 3.000–50.000, pan 2.000–12.000, aseo ~10.000. Si un valor que empieza en 7 queda varias veces por encima de eso, es un 1. Ojo: la leche sí vale 23.400, 46.800 o 70.200 (múltiplos de 23.400).
  · Lee el total "Gastos" por su cuenta, cifra por cifra. Nunca lo ajustes para que cuadre con tus renglones: si los dos están mal leídos, el día parece cuadrar y el error se esconde.
  · El 0 se ha leído como 9: aguacate de "$20.000" quedó en 29.000.
  · Fechas: "06/nov" se leyó como 6 de febrero y "Martes 01-12" como 7 de diciembre. El día de la semana escrito debe coincidir con la fecha (calendario ${contexto.hoy.slice(0, 4)}) y las fechas van en orden, sin saltos hacia atrás.
  · Cada encabezado con fecha empieza un día nuevo, aunque esté en la misma columna o al lado de otro: "28-octubre" y "29-oct" en la misma hoja son dos días con sus propios gastos y totales; no los juntes en uno.
  · Una columna marcada "NO" (encerrado en círculo), tachada entera o sin total, y que luego se reescribe más abajo, está anulada: ignórala y usa solo la reescrita.
  · Un renglón cuyo valor es "—", "- -" o "-0-" (ej. "Ahorro —", "Arriendo - -") no es un gasto ese día: no lo incluyas.
  · Si no aparece un día entre dos hojas (ej. falta el 21 y 22), puede faltar una hoja en el escaneo: no inventes esos días.
  · Correcciones en rojo o tinta de otro color (valor tachado y uno nuevo al lado, "F=…", total corregido) mandan sobre lo escrito antes: usa el valor corregido. Un renglón agregado en rojo también es un gasto.
  · Nombres frecuentes: "Colandes" (no Colanta ni Colander), "Grata" (esponja, no Grasa), "Fama", "Ajover" (no Asover, Aover, Alover, Gover, Drover ni Prover), "Arroz Diana" (a veces solo "Diana"), "Coca Cola", "Francesa", "Salsamentaria", "Placita", "Mute".
- A cada gasto ponle su tipo en "categoria". En la libreta, "T." o "Turno" seguido de un nombre (ej. "T. Angie", "Turnos empleados") es un pago a un trabajador: nomina. Lo que se compra para cocinar o vender (pollo, Fama, plaza, aguacates, gaseosas) es proveedor. En una factura de proveedor casi todo es proveedor, salvo desechables o aseo.
${contexto.tipoEsperado && contexto.tipoEsperado !== 'otro' ? `- Se espera una ${contexto.tipoEsperado}.` : ''}`;
}

/** Lo que va pasando mientras se lee, para mostrarlo en pantalla. */
export type AvanceLectura
  = | { tipo: 'modelo'; modelo: string }
    | { tipo: 'pensando'; texto: string }
    | { tipo: 'gasto'; concepto: string; monto: number | null };

type AlAvanzar = (avance: AvanceLectura) => void;

/** Avisa cada gasto completo que aparece en el JSON a medida que llega. */
function vigilarGastos(alAvanzar?: AlAvanzar) {
  let texto = '';
  let vistos = 0;
  return (trozo: string) => {
    if (!alAvanzar) {
      return;
    }
    texto += trozo;
    const objetos = texto.match(/\{[^{}]*"concepto"[^{}]*\}/g) ?? [];
    for (; vistos < objetos.length; vistos++) {
      try {
        const g = JSON.parse(objetos[vistos]!) as { concepto?: unknown; monto?: unknown };
        if (typeof g.concepto === 'string' && g.concepto.trim()) {
          alAvanzar({ tipo: 'gasto', concepto: g.concepto.trim(), monto: typeof g.monto === 'number' ? g.monto : null });
        }
      } catch {}
    }
  };
}

export class ErrorLector extends Error {
  constructor(message: string, readonly reintentarEn?: number) {
    super(message);
  }
}

// Renglones que en realidad son los totales del cierre (la IA a veces los pone como gasto)
const ES_TOTAL = /^(?:total(?:es)?|gastos?|v\.? ?total|efectivo|nequi|qr|daviplata)$/i;

function limpiarDia(d: DiaLeido): DiaLeido {
  const totales = (d.gastos ?? []).filter(g => ES_TOTAL.test(String(g.concepto ?? '').trim()));
  if (totales.length > 0) {
    const anotado = totales.find(g => /^gastos?$/i.test(String(g.concepto).trim()))?.monto;
    if (typeof anotado === 'number' && d.cierre && d.cierre.gastos_anotados == null) {
      d.cierre.gastos_anotados = anotado;
    } else if (typeof anotado === 'number' && !d.cierre) {
      d.cierre = { gastos_anotados: anotado, efectivo: null, nequi: null, qr: null, daviplata: null, venta_total: null, desayunos: null, postres: null };
    }
    d.gastos = d.gastos.filter(g => !totales.includes(g));
  }
  return {
    fecha: d.fecha ?? null,
    fecha_texto: String(d.fecha_texto ?? ''),
    gastos: (d.gastos ?? [])
      .filter(g => String(g.concepto ?? '').trim())
      .map(g => ({
        concepto: String(g.concepto).trim(),
        monto: typeof g.monto === 'number' && Number.isFinite(g.monto) ? Math.round(g.monto) : null,
        cantidad: typeof g.cantidad === 'number' && Number.isFinite(g.cantidad) ? g.cantidad : null,
        categoria: esCategoria(g.categoria) ? g.categoria : adivinarCategoria(String(g.concepto)),
        dudoso: Boolean(g.dudoso),
      })),
    cierre: d.cierre ?? null,
    personal: (d.personal ?? []).filter(p => p?.rol),
    notas: String(d.notas ?? ''),
    cuadre: String(d.cuadre ?? '').trim(),
  };
}

class FalloProveedor extends Error {
  constructor(message: string, readonly pausa: number) {
    super(message);
  }
}

/** Esquema con additionalProperties: false en cada objeto (lo exigen los modelos estilo OpenAI). */
function esquemaEstricto(nodo: unknown): unknown {
  if (Array.isArray(nodo)) {
    return nodo.map(esquemaEstricto);
  }
  if (nodo && typeof nodo === 'object') {
    const copia = Object.fromEntries(Object.entries(nodo).map(([k, v]) => [k, esquemaEstricto(v)]));
    const tipo = (copia as { type?: unknown }).type;
    if (tipo === 'object' || (Array.isArray(tipo) && tipo.includes('object'))) {
      return { ...copia, additionalProperties: false };
    }
    return copia;
  }
  return nodo;
}

const PIDE_JSON = `\n\nResponde SOLO con un objeto JSON (sin texto antes ni después) que siga este esquema:\n${JSON.stringify(ESQUEMA)}`;

/** Saca el JSON de la respuesta aunque venga entre ```json ... ``` o con texto alrededor. */
function extraerJson(texto: string): PaginaLeida {
  const limpio = texto.replace(/<think>[\s\S]*?<\/think>/g, '');
  const inicio = limpio.indexOf('{');
  const fin = limpio.lastIndexOf('}');
  if (inicio < 0 || fin <= inicio) {
    throw new SyntaxError('sin JSON');
  }
  return JSON.parse(limpio.slice(inicio, fin + 1)) as PaginaLeida;
}

/** Cuánto dejar quieto un proveedor según su respuesta de error, en segundos. */
function pausaPorError(estado: number, cuerpo: string, retryAfter: string | null): number {
  if (estado === 429) {
    // Cupo del día agotado: se vuelve a probar en una hora
    if (/per ?day|RPD|daily|free-models-per-day/i.test(cuerpo)) {
      return 3600;
    }
    return Number(cuerpo.match(/"retryDelay":\s*"(\d+)/)?.[1] ?? retryAfter ?? 60);
  }
  if (estado === 401 || estado === 402 || estado === 403 || (estado === 400 && /API key|api_key|invalid.*key/i.test(cuerpo))) {
    return 3600; // llave mala o sin saldo
  }
  if (estado === 404) {
    return 6 * 3600; // el modelo no existe para esa llave
  }
  return 20; // error del servidor del proveedor
}

async function llamarGemini(p: Proveedor, imagen: { base64: string; mime: string }, prompt: string, completo: boolean, alAvanzar?: AlAvanzar) {
  const respuesta = await fetch(`${URL_GEMINI}/${p.modelo}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': p.llave! },
    signal: AbortSignal.timeout(110_000),
    body: JSON.stringify({
      contents: [{
        parts: [
          completo
            ? { inlineData: { mimeType: imagen.mime, data: imagen.base64 }, mediaResolution: { level: RESOLUCION } }
            : { inlineData: { mimeType: imagen.mime, data: imagen.base64 } },
          { text: completo ? prompt : prompt + PIDE_JSON },
        ],
      }],
      generationConfig: completo
        ? { temperature: 0, thinkingConfig: { thinkingLevel: PENSAR, includeThoughts: true }, responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: ESQUEMA } } }
        : { temperature: 0 },
    }),
  });
  if (!respuesta.ok || !respuesta.body) {
    return { ok: false as const, estado: respuesta.status, cuerpo: await respuesta.text(), retryAfter: respuesta.headers.get('retry-after') };
  }
  // Respuesta por partes (SSE): se va mostrando lo que piensa y cada gasto que encuentra
  const vigilar = vigilarGastos(alAvanzar);
  const lector = respuesta.body.pipeThrough(new TextDecoderStream()).getReader();
  let pendiente = '';
  let texto = '';
  for (;;) {
    const { done, value } = await lector.read();
    pendiente += value ?? '';
    const lineas = done ? pendiente.split('\n') : pendiente.split('\n').slice(0, -1);
    pendiente = done ? '' : pendiente.slice(pendiente.lastIndexOf('\n') + 1);
    for (const linea of lineas) {
      if (!linea.startsWith('data:')) {
        continue;
      }
      try {
        const datos = JSON.parse(linea.slice(5)) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
        for (const parte of datos.candidates?.[0]?.content?.parts ?? []) {
          if (parte.thought) {
            if (parte.text?.trim()) {
              alAvanzar?.({ tipo: 'pensando', texto: parte.text.trim() });
            }
          } else if (parte.text) {
            texto += parte.text;
            vigilar(parte.text);
          }
        }
      } catch {}
    }
    if (done) {
      break;
    }
  }
  return { ok: true as const, texto };
}

async function llamarOpenAI(p: Proveedor, imagen: { base64: string; mime: string }, prompt: string) {
  const respuesta = await fetch(p.url!, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${p.llave}` },
    signal: AbortSignal.timeout(110_000),
    body: JSON.stringify({
      model: p.modelo,
      // OpenRouter: si el modelo principal falla, prueba estos (también gratis y con visión)
      ...(p.url?.includes('openrouter') ? { models: [p.modelo, ...RESPALDO_OPENROUTER.filter(m => m !== p.modelo)] } : {}),
      temperature: 0,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt + PIDE_JSON },
          { type: 'image_url', image_url: { url: `data:${imagen.mime};base64,${imagen.base64}` } },
        ],
      }],
      response_format: { type: 'json_schema', json_schema: { name: 'pagina', strict: true, schema: esquemaEstricto(ESQUEMA) } },
    }),
  });
  const cuerpo = await respuesta.text();
  if (!respuesta.ok) {
    return { ok: false as const, estado: respuesta.status, cuerpo, retryAfter: respuesta.headers.get('retry-after') };
  }
  const datos = JSON.parse(cuerpo) as { choices?: { message?: { content?: string } }[] };
  return { ok: true as const, texto: datos.choices?.[0]?.message?.content ?? '' };
}

/** Intenta leer con un proveedor; lanza FalloProveedor si hay que pasar al siguiente. */
async function leerCon(p: Proveedor, imagen: { base64: string; mime: string }, prompt: string, alAvanzar?: AlAvanzar): Promise<PaginaLeida> {
  let r = p.tipo === 'gemini'
    ? await llamarGemini(p, imagen, prompt, Boolean(p.completo), alAvanzar)
    : await llamarOpenAI(p, imagen, prompt);
  // Algunos modelos no aceptan esquema u opciones avanzadas: se repite en modo sencillo
  if (!r.ok && r.estado === 400 && p.tipo === 'gemini' && p.completo && !/API key/i.test(r.cuerpo)) {
    r = await llamarGemini(p, imagen, prompt, false, alAvanzar);
  }
  if (!r.ok) {
    console.error(`❌ [leerPaginaGastos] ${p.nombre}`, r.estado, r.cuerpo.slice(0, 300));
    throw new FalloProveedor(`${p.nombre}: error ${r.estado}`, pausaPorError(r.estado, r.cuerpo, r.retryAfter));
  }
  try {
    return extraerJson(r.texto);
  } catch {
    console.error(`❌ [leerPaginaGastos] ${p.nombre} no devolvió JSON:`, r.texto.slice(0, 300));
    throw new FalloProveedor(`${p.nombre}: respuesta incompleta`, 0);
  }
}

/**
 * Lee una página (imagen) y devuelve los datos sin guardar nada.
 * Prueba los proveedores en orden (gratis primero) y salta los agotados.
 */
export async function leerPaginaGastos(
  imagen: { base64: string; mime: string },
  contexto: { local: string; ultimaFecha?: string | null; hoy: string; tipoEsperado?: TipoDocumento },
  /** Solo para probar: usa únicamente la IA gratis cuyo modelo contenga este texto */
  forzar?: string,
  /** Recibe el avance (modelo, lo que piensa, gastos encontrados) mientras lee */
  alAvanzar?: AlAvanzar,
): Promise<PaginaLeida> {
  const proveedores = cadena().filter(p => p.llave && (!forzar || (p.gratis && p.modelo.includes(forzar))));
  if (forzar) {
    for (const p of proveedores) {
      agotados.delete(claveDe(p));
    }
  }
  if (proveedores.length === 0) {
    throw new ErrorLector('Falta configurar una llave de IA (GEMINI_API_KEY_GRATIS o GEMINI_API_KEY) en el servidor.');
  }

  const prompt = instrucciones(contexto);
  const inicio = Date.now();
  let esperaMinima = Infinity;

  for (const p of proveedores) {
    const ahora = Date.now();
    const hasta = agotados.get(claveDe(p)) ?? 0;
    if (hasta > ahora) {
      esperaMinima = Math.min(esperaMinima, (hasta - ahora) / 1000);
      continue;
    }
    // Deja margen para no pasar el tiempo máximo de la función (300 s)
    if (ahora - inicio > 170_000) {
      break;
    }
    try {
      alAvanzar?.({ tipo: 'modelo', modelo: p.gratis ? p.modelo : `${p.modelo} (pago)` });
      const pagina = await leerCon(p, imagen, prompt, alAvanzar);
      agotados.delete(claveDe(p));
      return {
        tipo: pagina.tipo === 'libreta' || pagina.tipo === 'factura' ? pagina.tipo : 'otro',
        proveedor: pagina.proveedor?.trim() || null,
        total_factura: typeof pagina.total_factura === 'number' ? pagina.total_factura : null,
        dias: (pagina.dias ?? []).map(limpiarDia),
        leidoCon: p.gratis ? p.modelo : `${p.modelo} (pago)`,
      };
    } catch (e) {
      const pausa = e instanceof FalloProveedor ? e.pausa : 20;
      if (pausa > 0) {
        agotados.set(claveDe(p), Date.now() + pausa * 1000);
        esperaMinima = Math.min(esperaMinima, pausa);
      }
      if (!(e instanceof FalloProveedor)) {
        console.error(`❌ [leerPaginaGastos] ${p.nombre}:`, e instanceof Error ? `${e.name} ${e.message}` : e);
      }
    }
  }

  const espera = Math.max(5, Math.min(Number.isFinite(esperaMinima) ? Math.ceil(esperaMinima) : 30, 120));
  throw new ErrorLector('Todas las IA están ocupadas o sin cupo en este momento.', espera);
}
