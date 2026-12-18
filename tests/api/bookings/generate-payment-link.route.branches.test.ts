// @vitest-environment node
/**
 * Branches encore ouvertes de POST /api/bookings/[id]/generate-payment-link.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const BOOKING_ID = '69429b5327a945897d990327';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({
    user: { id: 'admin-1', roles: ['ADMIN'] },
  })),
  getBooking: vi.fn(async (_id: string) => null as Record<string, unknown> | null),
  createCheckout: vi.fn(async (_input: Record<string, unknown>) => ({
    url: 'https://checkout.stripe.com/c/pay/cs_test',
    sessionId: 'cs_test',
  })),
  sendEmail: vi.fn(async (..._args: unknown[]) => true),
  update: vi.fn(async (_id: string, _data: Record<string, unknown>) => ({})),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/services/booking/booking.service', () => ({
  bookingService: { getBookingById: (id: string) => h.getBooking(id) },
}));
vi.mock('@/lib/stripe-checkout', () => ({
  createCheckoutSession: (input: Record<string, unknown>) => h.createCheckout(input),
}));
vi.mock('@/lib/email/resend', () => ({
  sendPaymentLinkEmail: (...args: unknown[]) => h.sendEmail(...args),
}));
vi.mock('@/repositories', () => ({
  getBookingRepository: () => ({
    update: (id: string, data: Record<string, unknown>) => h.update(id, data),
  }),
}));
vi.mock('@/lib/logger', () => ({
  childLogger: (_ctx: Record<string, unknown>) => ({
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  }),
}));

import { POST } from '@/app/api/bookings/[id]/generate-payment-link/route';

function post(id: string, withHeaders: boolean, params: { params: Promise<{ id: string }> | { id: string } }) {
  const request = withHeaders
    ? new NextRequest(`http://localhost/api/bookings/${id}/generate-payment-link`, {
        method: 'POST',
        headers: { 'x-request-id': 'req-pay' },
      })
    : new NextRequest(`http://localhost/api/bookings/${id}/generate-payment-link`, {
        method: 'POST',
      });
  return POST(request, params);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: 'admin-1', roles: ['ADMIN'] } });
  h.getBooking.mockResolvedValue(null);
  h.createCheckout.mockResolvedValue({
    url: 'https://checkout.stripe.com/c/pay/cs_test',
    sessionId: 'cs_test',
  });
  h.sendEmail.mockResolvedValue(true);
  h.update.mockResolvedValue({});
});

describe('branches restantes /api/bookings/[id]/generate-payment-link', () => {
  it('refuse sans rôle et si les paramètres échouent', async () => {
    h.auth.mockResolvedValueOnce({ user: { id: 'u1' } });
    expect((await post(BOOKING_ID, true, { params: { id: BOOKING_ID } })).status).toBe(403);

    const rejected = Promise.reject(new Error('params'));
    rejected.catch(() => undefined);
    const failed = await post(BOOKING_ID, false, { params: rejected });
    expect(failed.status).toBe(400);
  });

  it('refuse une réservation sans métadonnées, sans montant ou au montant invalide', async () => {
    h.auth.mockResolvedValue({ user: { id: 'admin-1', roles: ['SUPERADMIN'] } });
    h.getBooking.mockResolvedValueOnce({ id: BOOKING_ID });
    expect((await post(BOOKING_ID, true, { params: Promise.resolve({ id: BOOKING_ID }) })).status).toBe(400);

    h.getBooking.mockResolvedValueOnce({
      id: BOOKING_ID,
      metadata: { clientEmail: 'ada@example.com' },
    });
    const missing = await post(BOOKING_ID, false, { params: { id: BOOKING_ID } });
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toMatch(/montant/);

    for (const totalAmount of ['abc', 0, -3]) {
      h.getBooking.mockResolvedValueOnce({
        id: BOOKING_ID,
        metadata: { clientEmail: 'ada@example.com', totalAmount },
      });
      const invalid = await post(BOOKING_ID, true, { params: { id: BOOKING_ID } });
      expect(invalid.status).toBe(400);
    }
  });

  it('génère le lien avec les replis de nom, de devise et d’e-mail non envoyé', async () => {
    const names = [
      { clientFirstName: 'Ada' },
      { clientLastName: 'Lovelace' },
      {},
    ];
    for (const [index, name] of names.entries()) {
      h.getBooking.mockResolvedValueOnce({
        id: BOOKING_ID,
        metadata: {
          clientEmail: 'ada@example.com',
          totalAmount: 42,
          ...name,
        },
      });
      h.sendEmail.mockResolvedValueOnce(false);
      const response = await post(BOOKING_ID, index === 0, { params: { id: BOOKING_ID } });
      const body = await response.json();
      expect(response.status).toBe(200);
      expect(body.emailSent).toBe(false);
    }

    const checkout = h.createCheckout.mock.calls[0]?.[0] as {
      currency: string;
      serviceName: string;
      reservationNumber: string;
    };
    expect(checkout.currency).toBe('EUR');
    expect(checkout.serviceName).toBe('Service');
    expect(checkout.reservationNumber).toBe(BOOKING_ID);
    expect(h.sendEmail.mock.calls.map((call) => call[1])).toEqual(['Ada', 'Lovelace', 'Client']);
  });

  it('relance l’erreur de création du lien', async () => {
    h.getBooking.mockResolvedValueOnce({
      id: BOOKING_ID,
      metadata: { clientEmail: 'ada@example.com', totalAmount: 10, currency: 'XOF' },
    });
    h.createCheckout.mockRejectedValueOnce(new Error('stripe'));
    const response = await post(BOOKING_ID, false, { params: Promise.resolve({ id: BOOKING_ID }) });
    expect(response.status).toBe(500);
  });
});
