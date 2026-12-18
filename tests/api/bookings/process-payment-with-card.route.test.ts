/**
 * POST /api/bookings/process-payment-with-card — auth et validation (sans Stripe réel).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mockAuth, stripe, bookingFacade, transactionService, invoiceService, sendCustomEmail } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  stripe: {
    customers: { list: vi.fn(), create: vi.fn() },
    paymentMethods: { create: vi.fn(), attach: vi.fn() },
    paymentIntents: { create: vi.fn() },
  },
  bookingFacade: { createBookingWithPayment: vi.fn() },
  transactionService: { createTransaction: vi.fn() },
  invoiceService: { createInvoice: vi.fn() },
  sendCustomEmail: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/lib/stripe-config', () => ({
  getStripeInstance: () => stripe,
}));
vi.mock('@/facades/service-booking.facade', () => ({
  serviceBookingFacade: bookingFacade,
}));
vi.mock('@/services/transaction/transaction.service', () => ({
  transactionService,
}));
vi.mock('@/services/invoice/invoice.service', () => ({
  invoiceService,
}));
vi.mock('@/services/email/email.service', () => ({
  emailService: { sendCustomEmail },
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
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

import { POST } from '@/app/api/bookings/process-payment-with-card/route';

function makeRequest(body: unknown) {
  return new NextRequest('http://localhost/api/bookings/process-payment-with-card', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/bookings/process-payment-with-card', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('répond 401 sans session', async () => {
    mockAuth.mockResolvedValue(null);
    const res = await POST(
      makeRequest({
        appointment: { selectedService: { name: 'S', price: 10 } },
        paymentData: {
          amount: 10,
          currency: 'EUR',
          paymentIntentId: 'pi_test',
        },
      }),
    );
    expect(res.status).toBe(401);
  });

  it('répond 400 si paymentIntentId / checkoutSessionId manquent', async () => {
    mockAuth.mockResolvedValue({
      user: { id: 'u1', email: 'u@example.com' },
    });
    const res = await POST(
      makeRequest({
        appointment: {
          selectedService: { name: 'Consultation', price: 50 },
          provider: { id: 'p1', name: 'Clinique' },
        },
        paymentData: {
          amount: 50,
          currency: 'EUR',
          cardNumber: '4242424242424242',
          expiryDate: '12/30',
          cvv: '123',
          cardholderName: 'Ada',
        },
      }),
    );
    expect(res.status).toBe(400);
  });

  const session = { user: { id: 'u1', email: 'client@example.com' } };
  const cardBody = (extra: Record<string, unknown> = {}) => ({
    appointment: {
      id: 'apt-1',
      serviceType: 'HEALTH',
      consultationMode: 'VIDEO',
      timeslot: '2026-06-01T10:00:00.000Z',
      selectedService: { name: 'Consultation', price: 50 },
      provider: { id: 'p1', name: 'Clinique' },
      requester: { firstName: 'Awa', lastName: 'Diop', email: 'awa@example.com', phone: '+221' },
      recipient: { firstName: 'Moussa', lastName: 'Diop', phone: '+221' },
      ...(extra['appointment'] as object),
    },
    paymentData: {
      amount: 50,
      currency: 'EUR',
      paymentIntentId: 'pi_test_existing',
      cardNumber: '4242 4242 4242 4242',
      expiryDate: '12/2030',
      cvv: '123',
      cardholderName: 'Awa Diop',
      ...(extra['paymentData'] as object),
    },
  });

  function primeStripe(status = 'succeeded') {
    stripe.customers.list.mockResolvedValue({ data: [{ id: 'cus_1' }] });
    stripe.customers.create.mockResolvedValue({ id: 'cus_new' });
    stripe.paymentMethods.create.mockResolvedValue({ id: 'pm_1' });
    stripe.paymentMethods.attach.mockResolvedValue({});
    stripe.paymentIntents.create.mockResolvedValue({ id: 'pi_created', status });
    transactionService.createTransaction.mockResolvedValue({ id: 'tx_1' });
    invoiceService.createInvoice.mockResolvedValue({ id: 'in_1' });
    bookingFacade.createBookingWithPayment.mockResolvedValue({
      success: true,
      booking: { id: 'book_1' },
    });
    sendCustomEmail.mockResolvedValue(true);
  }

  it('refuse une session sans e-mail et une carte incomplète', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'u1' } });
    expect((await POST(makeRequest(cardBody()))).status).toBe(401);

    mockAuth.mockResolvedValue(session);
    const incomplete = await POST(makeRequest(cardBody({ paymentData: { cvv: '' } })));
    expect(incomplete.status).toBe(500);
    expect(await incomplete.json()).toMatchObject({ success: false });

    const badDate = await POST(makeRequest(cardBody({ paymentData: { cvv: '123', expiryDate: '12' } })));
    expect(badDate.status).toBe(500);
  });

  it('confirme le paiement, crée la réservation et envoie les e-mails', async () => {
    mockAuth.mockResolvedValue(session);
    primeStripe();
    const res = await POST(makeRequest(cardBody()));
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.reservationNumber).toMatch(/^RES-/);
    expect(data.bookingId).toBe('book_1');
    expect(sendCustomEmail).toHaveBeenCalledTimes(2);
    expect(stripe.customers.create).not.toHaveBeenCalled();
  });

  it('crée le client Stripe, accepte une année courte et un identifiant _id', async () => {
    mockAuth.mockResolvedValue(session);
    primeStripe();
    stripe.customers.list.mockResolvedValue({ data: [] });
    bookingFacade.createBookingWithPayment.mockResolvedValue({
      success: true,
      booking: { _id: 'abcd1234' },
    });
    const res = await POST(
      makeRequest(
        cardBody({
          appointment: {
            id: undefined,
            _id: 'apt_legacy',
            serviceType: undefined,
            consultationMode: undefined,
            timeslot: undefined,
            provider: undefined,
            recipient: undefined,
            selectedService: { name: 'Bilan', price: 20 },
            requester: { firstName: 'Fatou', lastName: 'Ndiaye', email: 'fatou@example.com' },
          },
          paymentData: { expiryDate: '03/28', currency: 'XOF', cardNumber: '4242424242424242' },
        }),
      ),
    );
    expect(res.status).toBe(200);
    expect(stripe.customers.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Fatou Ndiaye' }),
    );
    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ currency: 'xof' }),
    );
    expect(sendCustomEmail).toHaveBeenCalled();
  });

  it('signale un échec Stripe, un paiement non abouti ou une réservation refusée', async () => {
    mockAuth.mockResolvedValue(session);
    primeStripe();
    stripe.customers.list.mockRejectedValue(new Error('stripe down'));
    expect((await POST(makeRequest(cardBody()))).status).toBe(500);

    primeStripe('requires_action');
    expect((await POST(makeRequest(cardBody()))).status).toBe(500);

    primeStripe('processing');
    expect((await POST(makeRequest(cardBody()))).status).toBe(500);

    primeStripe();
    bookingFacade.createBookingWithPayment.mockResolvedValue({ success: false });
    const refused = await POST(makeRequest(cardBody({ appointment: { requester: undefined, recipient: undefined, timeslot: undefined, provider: undefined, selectedService: undefined } })));
    expect(refused.status).toBe(500);
  });
});
