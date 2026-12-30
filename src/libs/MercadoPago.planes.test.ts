import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearSuscripcionMP } from './MercadoPago';

describe('crearSuscripcionMP', () => {
  const fetchFalso = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ id: 'x', status: 'pending' })));

  beforeEach(() => {
    vi.stubEnv('MERCADOPAGO_ACCESS_TOKEN', 'falso');
    vi.stubGlobal('fetch', fetchFalso);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchFalso.mockClear();
  });

  it.each([
    ['mensual', 1, 100_000],
    ['anual', 12, 1_000_000],
  ] as const)('el plan %s cobra cada %i meses %i pesos', async (plan, frequency, transaction_amount) => {
    await crearSuscripcionMP({ restauranteId: 4, nombreLocal: 'Local', payerEmail: 'a@b.co', plan, backUrl: 'https://x.co' });

    const body = JSON.parse(String(fetchFalso.mock.calls[0]?.[1].body));

    expect(body.auto_recurring).toEqual({ frequency, frequency_type: 'months', transaction_amount, currency_id: 'COP' });
  });
});
