/**
 * Branches restantes de POST /api/bookings/[id]/resend-payment-link.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ROLES } from '@/lib/constants';

const ID = '507f1f77bcf86cd799439011';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  getBooking: vi.fn(),
  createCheckout: vi.fn(),
  sendEmail: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/services/booking/booking.service', () => ({
  bookingService: { getBookingById: (id: string) => h.getBooking(id) },
}));
vi.mock('@/lib/stripe-checkout', () => ({
  createCheckoutSession: (input: Record<string, unknown>) => h.createCheckout(input),
}));
vi.mock('@/lib/email/resend', () => ({
  sendPaymentLinkEmail: (
    email: string,
    name: string,
    reservation: string,
    service: string,
    amount: number,
    currency: string,
    url: string,
  ) => h.sendEmail(email, name, reservation, service, amount, currency, url),
}));
vi.mock('@/repositories', () => ({
  getBookingRepository: () => ({
    update: (id: string, data: Record<string, unknown>) => h.update(id, data),
  }),
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { POST } from '@/app/api/bookings/[id]/resend-payment-link/route';

function session(roles?: string[]) {
  const user: Record<string, unknown> = { id: 'admin-1' };
  if (roles) user['roles'] = roles;
  h.auth.mockResolvedValue({ user } as never);
}

function booking(metadata?: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  h.getBooking.mockResolvedValue({
    id: ID,
    reservationNumber: 'RES-1',
    ...(metadata === undefined ? {} : { metadata }),
    ...extra,
  } as never);
}

function post(
  params: Promise<{ id: string }> | { id: string } = { id: ID },
  headers?: Record<string, string>,
) {
  const request = headers
    ? new NextRequest(`http://localhost/api/bookings/${ID}/resend-payment-link`, { method: 'POST', headers })
    : new NextRequest(`http://localhost/api/bookings/${ID}/resend-payment-link`, { method: 'POST' });
  return POST(request, { params });
}

function sentName(): string {
  const call = h.sendEmail.mock.calls.at(-1);
  return String(call?.[1] ?? '');
}

describe('POST /api/bookings/[id]/resend-payment-link — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session([ROLES.ADMIN]);
    booking({
      clientEmail: 'a@b.fr',
      clientFirstName: 'Ada',
      clientLastName: 'Lovelace',
      totalAmount: 50,
      serviceLabel: 'Consultation',
      currency: 'XOF',
    });
    h.createCheckout.mockResolvedValue({ url: 'https://pay.example/cs', sessionId: 'cs_1' });
    h.sendEmail.mockResolvedValue(true);
    h.update.mockResolvedValue({});
  });

  it('refuse session, rôle, paramètres et réservation', async () => {
    h.auth.mockResolvedValue(null as never);
    expect((await post()).status).toBe(401);

    h.auth.mockResolvedValue({ user: { id: 'u' } } as never);
    expect((await post()).status).toBe(403);
    session([]);
    expect((await post()).status).toBe(403);
    session([ROLES.CUSTOMER]);
    expect((await post()).status).toBe(403);

    session([ROLES.SUPERADMIN]);
    expect((await post({
      then(
        _resolve: (value: { id: string }) => unknown,
        reject?: (reason: unknown) => unknown,
      ) {
        if (reject) reject(new Error('params'));
        else throw new Error('params');
      },
    } as Promise<{ id: string }>)).status).toBe(400);
    expect((await post({ id: 'bad-id' })).status).toBe(400);

    h.getBooking.mockResolvedValue(null as never);
    expect((await post()).status).toBe(404);

    booking(undefined);
    expect((await post()).status).toBe(400);
    booking({});
    expect((await (await post()).json()).error).toContain('email');
  });

  it('refuse un montant absent, nul, négatif ou illisible', async () => {
    booking({ clientEmail: 'a@b.fr' });
    expect((await (await post()).json()).error).toContain('montant');

    booking({ clientEmail: 'a@b.fr', totalAmount: 'abc' });
    expect((await post()).status).toBe(400);
    booking({ clientEmail: 'a@b.fr', totalAmount: '0' });
    expect((await post()).status).toBe(400);
    booking({ clientEmail: 'a@b.fr', totalAmount: 0 });
    expect((await post()).status).toBe(400);
    booking({ clientEmail: 'a@b.fr', totalAmount: -5 });
    expect((await post()).status).toBe(400);
  });

  it('renvoie le lien selon le nom, la devise et l’échec d’email', async () => {
    const ok = await post(Promise.resolve({ id: ID }), { 'x-request-id': 'req-pay' });
    const body = await ok.json();
    expect(body.emailSent).toBe(true);
    expect(sentName()).toBe('Ada Lovelace');
    expect(h.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 50,
        currency: 'XOF',
        reservationNumber: 'RES-1',
        serviceName: 'Consultation',
      }),
    );

    booking({ clientEmail: 'a@b.fr', clientFirstName: 'Ada', totalAmount: '1 250,50 €' });
    await post();
    expect(sentName()).toBe('Ada');
    expect(h.createCheckout).toHaveBeenLastCalledWith(expect.objectContaining({ amount: 1250.5, currency: 'EUR' }));

    booking({ clientEmail: 'a@b.fr', clientLastName: 'Lovelace', totalAmount: 12 }, { reservationNumber: undefined });
    await post();
    expect(sentName()).toBe('Lovelace');
    expect(h.createCheckout).toHaveBeenLastCalledWith(
      expect.objectContaining({ reservationNumber: ID, serviceName: 'Service' }),
    );

    booking({ clientEmail: 'a@b.fr', clientFirstName: '', clientLastName: '', totalAmount: 8, serviceLabel: '', currency: '' });
    h.sendEmail.mockResolvedValueOnce(false);
    const failedMail = await (await post()).json();
    expect(sentName()).toBe('Client');
    expect(failedMail.success).toBe(true);
    expect(failedMail.emailSent).toBe(false);

    h.createCheckout.mockRejectedValueOnce(new Error('stripe'));
    expect((await post()).status).toBe(500);
  });
});
