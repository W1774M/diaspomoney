/**
 * Branches restantes de POST /api/bookings/confirm-payment.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({
    user: { email: 'user@example.com' },
  })),
  execute: vi.fn(async (_input?: unknown) => ({
    success: true,
    reservationNumber: 'RES-1',
    paymentIntentId: 'pi_ok',
    emailSent: true,
  })),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/services/booking/confirm-booking-payment.service', () => ({
  confirmBookingPaymentService: {
    execute: (input: unknown) => h.execute(input),
  },
}));
vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  },
  childLogger: (_ctx?: unknown) => ({
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  }),
}));

import { POST } from '@/app/api/bookings/confirm-payment/route';

function post(body: unknown) {
  return POST(
    new NextRequest('http://localhost/api/bookings/confirm-payment', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { email: 'user@example.com' } });
  h.execute.mockResolvedValue({
    success: true,
    reservationNumber: 'RES-1',
    paymentIntentId: 'pi_ok',
    emailSent: true,
  });
  vi.unstubAllEnvs();
});

describe('POST /api/bookings/confirm-payment — branches', () => {
  it('répond 401 sans email de session', async () => {
    h.auth.mockResolvedValueOnce(null);
    expect(
      (
        await post({
          appointment: {},
          paymentData: { amount: 10, currency: 'EUR', paymentIntentId: 'pi_x' },
        })
      ).status,
    ).toBe(401);

    h.auth.mockResolvedValueOnce({ user: { id: 'u1' } });
    expect(
      (
        await post({
          appointment: {},
          paymentData: { amount: 10, currency: 'EUR', paymentIntentId: 'pi_x' },
        })
      ).status,
    ).toBe(401);
  });

  it('utilise checkoutSessionId, _id et les fallbacks email', async () => {
    vi.stubEnv('EMAIL_CONTACT', '');
    const res = await post({
      appointment: {
        _id: 'appt_oid',
        timeslot: '2026-06-01T10:00:00.000Z',
      },
      paymentData: {
        amount: 75,
        currency: 'EUR',
        checkoutSessionId: 'cs_test_session',
      },
    });

    expect(res.status).toBe(200);
    expect(h.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        proofId: 'cs_test_session',
        bookingId: 'appt_oid',
        emailContext: expect.objectContaining({
          requesterName: 'Client',
          amount: 75,
          currency: 'EUR',
          contactEmail: 'contact@diaspomoney.fr',
        }),
      }),
    );
    const ctx = (h.execute.mock.calls[0]?.[0] as { emailContext: Record<string, unknown> })
      .emailContext;
    expect(ctx['requesterEmail']).toBeUndefined();
    expect(ctx['serviceName']).toBeUndefined();
    expect(ctx['providerName']).toBeUndefined();
    expect(String(ctx['formattedDate'])).not.toBe('Non spécifié');
  });

  it('retombe sur le message paiement par défaut si error absente', async () => {
    h.execute.mockResolvedValueOnce({ success: false } as never);
    const res = await post({
      appointment: {
        id: 'appt_1',
        requester: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' },
        selectedService: { name: 'Consult', price: 40 },
        provider: { id: 'p1', name: 'Clinique' },
      },
      paymentData: { amount: 40, currency: 'EUR', paymentIntentId: 'pi_fail' },
    });
    expect(res.status).toBe(402);
    const body = await res.json();
    expect(String(body.error || body.message)).toMatch(/Paiement non confirmé/i);
  });
});
