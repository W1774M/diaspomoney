/**
 * Branches restantes de POST /api/bookings/payment-error.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({
    user: { email: 'u@example.com', id: 'u1' },
  })),
  sendCustomEmail: vi.fn(async (_to?: string, _s?: string, _h?: string, _t?: string) => true),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/services/email/email.service', () => ({
  emailService: { sendCustomEmail: (...args: unknown[]) => h.sendCustomEmail(...(args as [string, string, string, string])) },
}));
vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
  childLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

import { POST } from '@/app/api/bookings/payment-error/route';

function post(body: unknown) {
  return POST(
    new NextRequest('http://localhost/api/bookings/payment-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { email: 'u@example.com', id: 'u1' } });
  h.sendCustomEmail.mockResolvedValue(true);
  vi.unstubAllEnvs();
  vi.stubEnv('EMAIL_CONTACT', 'contact@diaspomoney.fr');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://dev.diaspomoney.fr');
});

describe('POST /api/bookings/payment-error — branches', () => {
  it('utilise les fallbacks sans timeslot, requester ni services', async () => {
    const res = await post({
      appointment: {
        _id: 'appt_oid',
        id: 'appt_1',
      },
      paymentData: { amount: 40, currency: 'EUR' },
      errorMessage: 'timeout',
    });
    expect(res.status).toBe(200);
    expect(h.sendCustomEmail).toHaveBeenCalled();
    const html = String(h.sendCustomEmail.mock.calls[0]?.[2] ?? '');
    const text = String(h.sendCustomEmail.mock.calls[0]?.[3] ?? '');
    expect(html).toContain('N/A');
    expect(html).toContain('Non spécifié');
    expect(text).toContain('Client');
    expect(text).toContain('N/A');
  });

  it('retombe sur EMAIL_CONTACT par défaut si env vide', async () => {
    vi.stubEnv('EMAIL_CONTACT', '');
    const res = await post({
      appointment: {
        id: 'appt_2',
        selectedService: { name: 'Consult', price: 50 },
        provider: { id: 'prov_1', name: 'Clinique' },
        requester: {
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: 'ada@example.com',
        },
        timeslot: new Date(Date.now() + 86_400_000).toISOString(),
      },
      paymentData: { amount: 50, currency: 'EUR' },
      errorMessage: 'card_declined',
    });
    expect(res.status).toBe(200);
    const recipients = h.sendCustomEmail.mock.calls.map((c) => c[0]);
    expect(recipients).toContain('contact@diaspomoney.fr');
    expect(recipients).toContain('ada@example.com');
  });

  it('n’envoie qu’à contact sans requester', async () => {
    const res = await post({
      appointment: {
        id: 'appt_3',
        selectedService: { name: 'Consult', price: 50 },
        provider: { id: 'prov_1', name: 'Clinique' },
        timeslot: new Date(Date.now() + 86_400_000).toISOString(),
      },
      paymentData: { amount: 50, currency: 'EUR' },
      errorMessage: 'card_declined',
    });
    expect(res.status).toBe(200);
    expect(h.sendCustomEmail).toHaveBeenCalledTimes(1);
    expect(h.sendCustomEmail.mock.calls[0]?.[0]).toBe('contact@diaspomoney.fr');
  });
});
