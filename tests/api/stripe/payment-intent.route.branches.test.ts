/**
 * Branches restantes de GET /api/stripe/payment-intent/[id].
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ROLES } from '@/lib/constants';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  paymentIntents: vi.fn(),
  charges: vi.fn(),
  paymentMethods: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/stripe-config', () => ({
  getStripeInstance: () => ({
    paymentIntents: { retrieve: h.paymentIntents },
    charges: { retrieve: h.charges },
    paymentMethods: { retrieve: h.paymentMethods },
  }),
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: (error: unknown, extra: unknown) => h.captureException(error, extra),
}));

import { GET } from '@/app/api/stripe/payment-intent/[id]/route';

function admin(roles: string[] | null = [ROLES.ADMIN]) {
  const user: { id: string; roles?: string[] } = { id: 'admin-1' };
  if (roles) user.roles = roles;
  h.auth.mockResolvedValue({ user });
}

function get(id: unknown, asPromise = false) {
  const params = asPromise ? Promise.resolve({ id: id as string }) : { id: id as string };
  return GET(new NextRequest(`http://localhost/api/stripe/payment-intent/${String(id)}`), {
    params,
  } as { params: { id: string } });
}

beforeEach(() => {
  vi.clearAllMocks();
  admin();
  h.charges.mockResolvedValue({ receipt_url: 'https://receipt', receipt_number: 'R-1' });
  h.paymentMethods.mockResolvedValue({
    type: 'card',
    card: { brand: 'visa', last4: '4242' },
  });
});

describe('GET /api/stripe/payment-intent/[id] — branches', () => {
  it('refuse un rôle absent et accepte un superadmin', async () => {
    admin(null);
    expect((await get('pi_1')).status).toBe(403);

    admin([ROLES.SUPERADMIN]);
    h.paymentIntents.mockResolvedValueOnce({
      id: 'pi_1',
      amount: 500,
      currency: 'eur',
      status: 'succeeded',
      created: 10,
      latest_charge: 'ch_1',
      payment_method: 'pm_1',
    });
    const res = await get('pi_1', true);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.paymentMethod).toEqual({ type: 'card', card: { brand: 'visa', last4: '4242' } });
    expect(body.charges.data[0]).toEqual({ receipt_url: 'https://receipt', receipt_number: 'R-1' });
  });

  it('lit une charge objet et une méthode déjà développée, même sans reçu ni carte', async () => {
    h.paymentIntents.mockResolvedValueOnce({
      id: 'pi_2',
      amount: 100,
      currency: 'eur',
      status: 'succeeded',
      created: 11,
      latest_charge: { id: 'ch_obj' },
      payment_method: { type: 'sepa_debit' },
    });
    h.charges.mockResolvedValueOnce({ receipt_url: null, receipt_number: null });
    const body = await (await get('pi_2')).json();
    expect(h.charges).toHaveBeenCalledWith('ch_obj', { expand: ['payment_method'] });
    expect(h.paymentMethods).not.toHaveBeenCalled();
    expect(body.paymentMethod).toEqual({ type: 'sepa_debit', card: undefined });
    expect(body.charges.data[0].receipt_url).toBeUndefined();
  });

  it('conserve le paiement si le détail de la charge échoue', async () => {
    h.paymentIntents.mockResolvedValueOnce({
      id: 'pi_3',
      amount: 100,
      currency: 'eur',
      status: 'succeeded',
      created: 12,
      latest_charge: 'ch_missing',
      payment_method: { type: 'card', card: { brand: 'mastercard', last4: '4444' } },
    });
    h.charges.mockRejectedValueOnce(new Error('charge'));
    const body = await (await get('pi_3')).json();
    expect(body.paymentIntentId).toBe('pi_3');
    expect(body.charges).toBeUndefined();
    expect(body.paymentMethod.card.brand).toBe('mastercard');
  });

  it('répond 400 si les paramètres ou l’identifiant sont vides, et 500 si Stripe échoue autrement', async () => {
    const rejected = Promise.reject(new Error('params'));
    void rejected.catch(() => undefined);
    const badParams = await GET(new NextRequest('http://localhost/api/stripe/payment-intent/pi_x'), {
      params: rejected,
    } as { params: Promise<{ id: string }> });
    expect(badParams.status).toBe(400);

    expect((await get('')).status).toBe(400);

    const stripeError = new Error('stripe down');
    (stripeError as { type?: string }).type = 'StripeAPIError';
    h.paymentIntents.mockRejectedValueOnce(stripeError);
    const res = await get('pi_down');
    expect(res.status).toBe(500);
    expect(h.captureException).toHaveBeenCalled();
  });
});
