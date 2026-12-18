import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { estadoDesdeMP, firmaWebhookValida, restauranteDeReferencia } from './MercadoPago';

describe('MercadoPago', () => {
  const secret = 'secreto-de-prueba';
  const firmar = (manifest: string) => createHmac('sha256', secret).update(manifest).digest('hex');

  it('acepta una firma correcta y rechaza una alterada', () => {
    const v1 = firmar('id:abc123;request-id:req-1;ts:1704908010;');
    const base = { requestId: 'req-1', dataId: 'ABC123', secret };

    expect(firmaWebhookValida({ ...base, signature: `ts=1704908010,v1=${v1}` })).toBe(true);
    expect(firmaWebhookValida({ ...base, signature: `ts=1704908011,v1=${v1}` })).toBe(false);
    expect(firmaWebhookValida({ ...base, dataId: 'otro', signature: `ts=1704908010,v1=${v1}` })).toBe(false);
    expect(firmaWebhookValida({ ...base, signature: null })).toBe(false);
  });

  it('traduce estados y referencias', () => {
    expect(estadoDesdeMP('authorized')).toBe('activa');
    expect(estadoDesdeMP('paused')).toBe('pausada');
    expect(estadoDesdeMP('cancelled')).toBe('cancelada');
    expect(estadoDesdeMP('pending')).toBe('pendiente');
    expect(restauranteDeReferencia('local-42')).toBe(42);
    expect(restauranteDeReferencia('otra-cosa')).toBeNull();
  });
});
