/**
 * Branches restantes de POST /api/stripe/webhook.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  verify: vi.fn(),
  confirm: vi.fn(async (_input?: unknown) => ({ success: true, emailSent: false })),
  emitSucceeded: vi.fn(async (_payload?: unknown) => undefined),
  emitFailed: vi.fn(async (_id?: string, _msg?: string) => undefined),
}));

vi.mock('@/lib/stripe-server', () => ({
  verifyStripeSignature: (args: unknown) => h.verify(args),
}));
vi.mock('@/services/booking/confirm-booking-payment.service', () => ({
  confirmBookingPaymentService: {
    execute: (input: unknown) => h.confirm(input),
  },
}));
vi.mock('@/lib/events', () => ({
  paymentEvents: {
    emitPaymentSucceeded: (payload: unknown) => h.emitSucceeded(payload),
    emitPaymentFailed: (id: string, msg: string) => h.emitFailed(id, msg),
  },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: (_ctx?: unknown) => ({
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  }),
}));

import { POST } from '@/app/api/stripe/webhook/route';

function post(body = '{}', requestId?: string) {
  const headers = new Headers({
    'stripe-signature': 't=1,v1=test',
    'content-type': 'application/json',
  });
  if (requestId) headers.set('x-request-id', requestId);
  return POST(
    new NextRequest('http://localhost/api/stripe/webhook', {
      method: 'POST',
      headers,
      body,
    }),
  );
}

describe('POST /api/stripe/webhook — branches', () => {
  const previousSecret = process.env['STRIPE_WEBHOOK_SECRET'];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env['STRIPE_WEBHOOK_SECRET'] = 'whsec_test';
    h.emitSucceeded.mockResolvedValue(undefined);
    h.emitFailed.mockResolvedValue(undefined);
    h.confirm.mockResolvedValue({ success: true, emailSent: false });
  });

  afterEach(() => {
    if (previousSecret === undefined) delete process.env['STRIPE_WEBHOOK_SECRET'];
    else process.env['STRIPE_WEBHOOK_SECRET'] = previousSecret;
  });

  it('résout userId via customer objet et avale l’échec d’émission', async () => {
    h.emitSucceeded.mockRejectedValueOnce(new Error('bus'));
    h.verify.mockReturnValue({
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_obj',
          amount: 2000,
          currency: 'eur',
          customer: { id: 'cus_obj' },
          metadata: {},
        },
      },
    });

    expect((await post('{}', 'req-bus')).status).toBe(200);
    expect(h.emitSucceeded).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'cus_obj' }),
    );
  });

  it('retombe sur unknown sans customer ni metadata', async () => {
    h.verify.mockReturnValue({
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_unknown',
          amount: 1000,
          currency: 'usd',
          customer: {},
          metadata: {},
        },
      },
    });

    expect((await post()).status).toBe(200);
    expect(h.emitSucceeded).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'unknown' }),
    );
  });

  it('utilise les fallbacks payment_failed et avale l’échec d’émission', async () => {
    h.emitFailed.mockRejectedValueOnce(new Error('bus-fail'));
    h.verify.mockReturnValue({
      type: 'payment_intent.payment_failed',
      data: {
        object: {
          last_payment_error: {},
        },
      },
    });

    expect((await post()).status).toBe(200);
    expect(h.emitFailed).toHaveBeenCalledWith('unknown', 'Payment failed');
  });

  it('confirme checkout sans montant ni devise et logue l’échec', async () => {
    h.confirm.mockResolvedValueOnce({ success: false, error: 'missing booking' } as never);
    h.verify.mockReturnValue({
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_bare',
          payment_status: 'paid',
          amount_total: null,
          currency: null,
          metadata: { bookingId: 'book-1' },
        },
      },
    });

    expect((await post()).status).toBe(200);
    expect(h.confirm).toHaveBeenCalledWith({
      proofId: 'cs_bare',
      bookingId: 'book-1',
      expectedCurrency: 'EUR',
      acceptProcessing: false,
    });
  });

  it('répond 400 avec message par défaut si l’erreur n’en a pas', async () => {
    h.verify.mockImplementation(() => {
      throw { statusCode: 400 };
    });
    const res = await post();
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Webhook handling error');
  });
});
