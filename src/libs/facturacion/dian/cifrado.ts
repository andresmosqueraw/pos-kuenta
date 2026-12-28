// Cifrado de los secretos de cada local (certificado .p12, su clave y el PIN del software).
// AES-256-GCM con una llave maestra en FACTURACION_LLAVE (32 bytes en base64:
// `openssl rand -base64 32`). El id del local va como dato autenticado, así un
// secreto copiado a otro local no se puede descifrar.
// Formato: v1.<iv>.<tag>.<datos>, todo en base64url.
import { Buffer } from 'node:buffer';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function llave(): Buffer {
  const b64 = process.env.FACTURACION_LLAVE;
  if (!b64) {
    throw new Error('Falta FACTURACION_LLAVE en las variables de entorno del servidor.');
  }
  const k = Buffer.from(b64, 'base64');
  if (k.length !== 32) {
    throw new Error('FACTURACION_LLAVE debe tener 32 bytes en base64 (openssl rand -base64 32).');
  }
  return k;
}

export function llaveConfigurada(): boolean {
  try {
    llave();
    return true;
  } catch {
    return false;
  }
}

export function cifrar(datos: Buffer | string, restauranteId: number): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', llave(), iv);
  c.setAAD(Buffer.from(`local:${restauranteId}`));
  const cifrado = Buffer.concat([c.update(typeof datos === 'string' ? Buffer.from(datos, 'utf8') : datos), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), cifrado.toString('base64url')].join('.');
}

export function descifrar(texto: string, restauranteId: number): Buffer {
  const [version, iv, tag, datos] = texto.split('.');
  if (version !== 'v1' || !iv || !tag || datos === undefined) {
    throw new Error('Secreto con formato desconocido.');
  }
  const d = createDecipheriv('aes-256-gcm', llave(), Buffer.from(iv, 'base64url'));
  d.setAAD(Buffer.from(`local:${restauranteId}`));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(datos, 'base64url')), d.final()]);
}
