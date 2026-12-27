// Conexión con Factus (proveedor de facturación electrónica ante la DIAN).
// Credenciales en Vercel, por local o compartidas:
//   FACTUS_URL (https://api.factus.com.co; sin ella se usa el sandbox de pruebas)
//   FACTUS_CLIENT_ID, FACTUS_CLIENT_SECRET, FACTUS_USUARIO, FACTUS_CLAVE
//   o con el id del local al final para un local con su propio NIT: FACTUS_USUARIO_4, FACTUS_CLAVE_4, …
//   FACTUS_RANGO_<id> (opcional): rango de numeración a usar si la cuenta tiene varios activos
//   FACTUS_RANGO_NC_<id> (opcional): lo mismo para las notas crédito

const SANDBOX = 'https://api-sandbox.factus.com.co';

type Credenciales = { url: string; clientId: string; clientSecret: string; usuario: string; clave: string };

function env(nombre: string, restauranteId: number): string | undefined {
  return process.env[`FACTUS_${nombre}_${restauranteId}`] || process.env[`FACTUS_${nombre}`] || undefined;
}

function credenciales(restauranteId: number): Credenciales | null {
  const clientId = env('CLIENT_ID', restauranteId);
  const clientSecret = env('CLIENT_SECRET', restauranteId);
  const usuario = env('USUARIO', restauranteId);
  const clave = env('CLAVE', restauranteId);
  if (!clientId || !clientSecret || !usuario || !clave) {
    return null;
  }
  return { url: (process.env.FACTUS_URL || SANDBOX).replace(/\/$/, ''), clientId, clientSecret, usuario, clave };
}

export function factusConfigurado(restauranteId: number): boolean {
  return credenciales(restauranteId) !== null;
}

export function factusEsPrueba(): boolean {
  return !process.env.FACTUS_URL || process.env.FACTUS_URL.includes('sandbox');
}

export function rangoFactus(restauranteId: number, documento: 'factura' | 'nota_credito' = 'factura'): number | null {
  const r = Number(env(documento === 'factura' ? 'RANGO' : 'RANGO_NC', restauranteId));
  return Number.isInteger(r) && r > 0 ? r : null;
}

// Token por cuenta (dura 1 hora); se reutiliza mientras la función siga viva
const tokens = new Map<string, { token: string; vence: number }>();

async function token(c: Credenciales): Promise<string> {
  const clave = `${c.url}|${c.usuario}`;
  const guardado = tokens.get(clave);
  if (guardado && guardado.vence > Date.now() + 60_000) {
    return guardado.token;
  }
  const form = new FormData();
  form.set('grant_type', 'password');
  form.set('client_id', c.clientId);
  form.set('client_secret', c.clientSecret);
  form.set('username', c.usuario);
  form.set('password', c.clave);
  const r = await fetch(`${c.url}/oauth/token`, { method: 'POST', headers: { Accept: 'application/json' }, body: form });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) {
    throw new Error('Factus rechazó las credenciales. Revisa FACTUS_USUARIO, FACTUS_CLAVE y el cliente en Vercel.');
  }
  tokens.set(clave, { token: data.access_token, vence: Date.now() + Number(data.expires_in ?? 3600) * 1000 });
  return data.access_token;
}

export type FacturaEmitida = { numero: string; cufe: string | null; urlPublica: string | null; qr: string | null; total: number | null };

/** Mensaje legible a partir de la respuesta de error de Factus. */
type RespuestaFactus = {
  message?: unknown;
  errors?: unknown;
  data?: {
    errors?: unknown;
    number?: string;
    cufe?: string | null;
    cude?: string | null;
    links?: { public_url?: string | null; qr?: string | null };
    totals?: { total?: string | number | null };
  };
};

function mensajeError(data: RespuestaFactus, status: number): string {
  const partes: string[] = [];
  if (typeof data?.message === 'string') {
    partes.push(data.message);
  }
  const errores = data?.data?.errors ?? data?.errors;
  if (errores && typeof errores === 'object') {
    for (const v of Object.values(errores)) {
      partes.push(Array.isArray(v) ? v.join(' ') : String(v));
    }
  }
  return partes.join(' · ').slice(0, 500) || `Factus respondió ${status}`;
}

async function validarEnFactus(restauranteId: number, ruta: string, documento: unknown): Promise<FacturaEmitida> {
  const c = credenciales(restauranteId);
  if (!c) {
    throw new Error('La facturación electrónica de este local todavía no está conectada.');
  }
  const r = await fetch(`${c.url}${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'Authorization': `Bearer ${await token(c)}` },
    body: JSON.stringify(documento),
  });
  const data: RespuestaFactus = await r.json().catch(() => ({}));
  const d = data.data;
  if (!r.ok || !d?.number) {
    throw new Error(mensajeError(data, r.status));
  }
  return {
    numero: String(d.number),
    cufe: d.cufe ?? d.cude ?? null,
    urlPublica: d.links?.public_url ?? null,
    qr: d.links?.qr ?? null,
    total: d.totals?.total != null ? Number(d.totals.total) : null,
  };
}

export async function emitirFacturaFactus(restauranteId: number, factura: unknown): Promise<FacturaEmitida> {
  return validarEnFactus(restauranteId, '/v2/bills/validate', factura);
}

/** Nota crédito; en `cufe` viene el CUDE de la nota. */
export async function emitirNotaCreditoFactus(restauranteId: number, nota: unknown): Promise<FacturaEmitida> {
  return validarEnFactus(restauranteId, '/v2/credit-notes/validate', nota);
}
