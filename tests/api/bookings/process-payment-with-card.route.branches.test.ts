// @vitest-environment node
/**
 * Branches encore ouvertes de POST /api/bookings/process-payment-with-card.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({
    user: { id: 'u1', email: 'client@example.com' },
  })),
  listCustomers: vi.fn(async (_query: Record<string, unknown>) => ({
    data: [] as Array<{ id: string }>,
  })),
  createCustomer: vi.fn(async (_params: Record<string, unknown>) => ({ id: 'cus_new' })),
  createMethod: vi.fn(async (_params: Record<string, unknown>) => ({ id: 'pm_1' })),
  attachMethod: vi.fn(async (_id: string, _params: Record<string, unknown>) => ({})),
  createIntent: vi.fn(async (_params: Record<string, unknown>) => ({
    id: 'pi_created',
    status: 'succeeded',
  })),
  createTransaction: vi.fn(async (_data: Record<string, unknown>) => ({ id: 'tx_1' })),
  createInvoice: vi.fn(async (_data: Record<string, unknown>) => ({ id: 'in_1' })),
  createBooking: vi.fn(async (_data: Record<string, unknown>) => ({
    success: true,
    booking: { id: 'book_1' },
  })),
  sendCustomEmail: vi.fn(async (_to: string, _subject: string, _html: string, _text: string) => true),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/api/error-handler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/error-handler')>();
  return {
    ...actual,
    validateBody: (body: unknown, _schema: { parse: (data: unknown) => unknown }) => body,
  };
});
vi.mock('@/lib/stripe-config', () => ({
  getStripeInstance: () => ({
    customers: { list: h.listCustomers, create: h.createCustomer },
    paymentMethods: { create: h.createMethod, attach: h.attachMethod },
    paymentIntents: { create: h.createIntent },
  }),
}));
vi.mock('@/facades/service-booking.facade', () => ({
  serviceBookingFacade: {
    createBookingWithPayment: (data: Record<string, unknown>) => h.createBooking(data),
  },
}));
vi.mock('@/services/transaction/transaction.service', () => ({
  transactionService: {
    createTransaction: (data: Record<string, unknown>) => h.createTransaction(data),
  },
}));
vi.mock('@/services/invoice/invoice.service', () => ({
  invoiceService: { createInvoice: (data: Record<string, unknown>) => h.createInvoice(data) },
}));
vi.mock('@/services/email/email.service', () => ({
  emailService: {
    sendCustomEmail: (to: string, subject: string, html: string, text: string) =>
      h.sendCustomEmail(to, subject, html, text),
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

import { POST } from '@/app/api/bookings/process-payment-with-card/route';

const url = 'http://localhost/api/bookings/process-payment-with-card';

function post(body: unknown, withHeaders: boolean) {
  const payload = JSON.stringify(body);
  if (withHeaders) {
    return POST(
      new NextRequest(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: payload,
      }),
    );
  }
  return POST(new NextRequest(url, { method: 'POST', body: payload }));
}

function payment(expiryDate: string, extra: Record<string, unknown> = {}) {
  return {
    appointment: {
      recipient: { firstName: 'Awa', lastName: 'Diop' },
    },
    paymentData: {
      amount: 40,
      paymentIntentId: 'pi_test_card',
      cardNumber: '4242424242424242',
      expiryDate,
      cvv: '123',
      cardholderName: 'Awa Diop',
      ...extra,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: 'u1', email: 'client@example.com' } });
  h.listCustomers.mockResolvedValue({ data: [] });
  h.createCustomer.mockResolvedValue({ id: 'cus_new' });
  h.createMethod.mockResolvedValue({ id: 'pm_1' });
  h.attachMethod.mockResolvedValue({});
  h.createIntent.mockResolvedValue({ id: 'pi_created', status: 'succeeded' });
  h.createTransaction.mockResolvedValue({ id: 'tx_1' });
  h.createInvoice.mockResolvedValue({ id: 'in_1' });
  h.createBooking.mockResolvedValue({ success: true, booking: { id: 'book_1' } });
  h.sendCustomEmail.mockResolvedValue(true);
});

describe('branches restantes /api/bookings/process-payment-with-card', () => {
  it('crée le client sans nom et retombe sur les valeurs par défaut', async () => {
    const shortYear = await post(payment('/30'), true);
    expect(shortYear.status).toBe(200);
    const customer = h.createCustomer.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(customer['name']).toBeUndefined();
    const method = h.createMethod.mock.calls[0]?.[0] as {
      card: { exp_month: number; exp_year: number; cvc: string };
    };
    expect(method.card.exp_month).toBe(0);
    expect(method.card.exp_year).toBe(2030);
    const intent = h.createIntent.mock.calls[0]?.[0] as { currency: string; metadata: { appointmentId: string } };
    expect(intent.currency).toBe('eur');
    expect(intent.metadata.appointmentId).toBe('');
    expect(h.sendCustomEmail).toHaveBeenCalledTimes(1);
    const html = String(h.sendCustomEmail.mock.calls[0]?.[2]);
    expect(html).toContain('N/A');
    expect(String(h.sendCustomEmail.mock.calls[0]?.[3])).toContain('Client');

    const shortMonth = await post(payment('12/'), false);
    expect(shortMonth.status).toBe(200);
    const second = h.createMethod.mock.calls[1]?.[0] as { card: { exp_month: number; exp_year: number } };
    expect(second.card.exp_month).toBe(12);
    expect(second.card.exp_year).toBe(2000);

    const booking = h.createBooking.mock.calls[0]?.[0] as {
      recipient: { phone: string };
    };
    expect(booking.recipient.phone).toBe('');
  });

  it('journalise un échec sans identifiant de rendez-vous', async () => {
    h.listCustomers.mockResolvedValueOnce({ data: [{ id: 'cus_1' }] });
    h.createMethod.mockRejectedValueOnce(new Error('card'));
    const response = await post(payment('12/30', { currency: 'EUR' }), true);
    expect(response.status).toBe(500);
  });
});
