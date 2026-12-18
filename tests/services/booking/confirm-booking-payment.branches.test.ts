/**
 * Branches de ConfirmBookingPaymentService — suite serveur (mocks, sans Mongo).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockVerifyPaymentProof,
  mockGetBookingById,
  mockUpdateBooking,
  mockSendPaymentConfirmationEmail,
  mockSendCustomEmail,
  mockEmitPaymentSucceeded,
  mockEmitBookingConfirmed,
  mockIssueInvoice,
  captureException,
} = vi.hoisted(() => ({
  mockVerifyPaymentProof: vi.fn(),
  mockGetBookingById: vi.fn(),
  mockUpdateBooking: vi.fn(),
  mockSendPaymentConfirmationEmail: vi.fn(),
  mockSendCustomEmail: vi.fn(),
  mockEmitPaymentSucceeded: vi.fn(),
  mockEmitBookingConfirmed: vi.fn(),
  mockIssueInvoice: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock('@/services/payment/payment.service', () => ({
  paymentService: { verifyPaymentProof: mockVerifyPaymentProof },
}));
vi.mock('@/services/booking/booking.service', () => ({
  bookingService: {
    getBookingById: mockGetBookingById,
    updateBooking: mockUpdateBooking,
  },
}));
vi.mock('@/services/email/email.service', () => ({
  emailService: {
    sendPaymentConfirmationEmail: mockSendPaymentConfirmationEmail,
    sendCustomEmail: mockSendCustomEmail,
  },
}));
vi.mock('@/services/booking/booking-invoice', () => ({
  issueInvoiceForPaidBooking: (...args: unknown[]) => mockIssueInvoice(...args),
}));
vi.mock('@/lib/events', () => ({
  paymentEvents: { emitPaymentSucceeded: mockEmitPaymentSucceeded },
  bookingEvents: { emitBookingConfirmed: mockEmitBookingConfirmed },
}));
vi.mock('@sentry/nextjs', () => ({ captureException }));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

import { ConfirmBookingPaymentService } from '@/services/booking/confirm-booking-payment.service';

function proof(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    paymentIntentId: 'pi_branches',
    metadata: {
      status: 'succeeded',
      amount: 19,
      currency: 'eur',
      paymentStatus: 'confirmed',
    },
    ...overrides,
  };
}

function rawBooking(metadata: Record<string, unknown> = {}) {
  return {
    id: 'booking-1',
    _id: 'booking-1',
    reservationNumber: 'RES-1',
    requesterId: 'user-1',
    status: 'PENDING',
    metadata: {
      totalAmount: 19,
      clientEmail: 'client@test.fr',
      serviceLabel: 'Consultation',
      ...metadata,
    },
  };
}

describe('ConfirmBookingPaymentService — branches unitaires', () => {
  beforeEach(() => {
    ConfirmBookingPaymentService.resetInstanceForTests();
    vi.clearAllMocks();
    mockVerifyPaymentProof.mockResolvedValue(proof());
    mockGetBookingById.mockResolvedValue(rawBooking());
    mockUpdateBooking.mockResolvedValue(rawBooking());
    mockSendPaymentConfirmationEmail.mockResolvedValue(true);
    mockSendCustomEmail.mockResolvedValue(true);
    mockEmitPaymentSucceeded.mockResolvedValue(undefined);
    mockEmitBookingConfirmed.mockResolvedValue(undefined);
    mockIssueInvoice.mockResolvedValue({
      status: 'issued',
      invoiceId: 'inv-1',
      invoiceNumber: 'FAC-1',
      created: true,
    });
  });

  it('réutilise le singleton puis en crée un nouveau après reset', () => {
    const first = ConfirmBookingPaymentService.getInstance();
    expect(ConfirmBookingPaymentService.getInstance()).toBe(first);
    ConfirmBookingPaymentService.resetInstanceForTests();
    expect(ConfirmBookingPaymentService.getInstance()).not.toBe(first);
  });

  it('rejette une preuve invalide et confirme sans bookingId', async () => {
    const svc = ConfirmBookingPaymentService.getInstance();
    mockVerifyPaymentProof.mockResolvedValueOnce({ success: false });
    await expect(svc.execute({ proofId: 'pi_x' })).resolves.toMatchObject({
      success: false,
      error: 'Paiement non confirmé auprès de Stripe',
    });

    mockVerifyPaymentProof.mockResolvedValueOnce({
      success: true,
      metadata: { status: '', paymentStatus: 'confirmed' },
    });
    const bare = await svc.execute({ proofId: 'pi_bare', skipEmail: true });
    expect(bare.success).toBe(true);
    expect(bare.eventsEmitted).toBe(true);
    expect(mockEmitPaymentSucceeded).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 0, currency: 'EUR', userId: 'unknown' }),
    );
  });

  it('confirme une réservation, envoie l’e-mail, émet events et facture', async () => {
    const svc = ConfirmBookingPaymentService.getInstance();
    const first = await svc.execute({
      proofId: 'pi_branches',
      bookingId: 'booking-1',
      expectedAmount: 19,
      expectedCurrency: 'EUR',
    });
    expect(first.success).toBe(true);
    expect(first.emailSent).toBe(true);
    expect(first.eventsEmitted).toBe(true);
    expect(first.invoiceCreated).toBe(true);
    expect(mockUpdateBooking).toHaveBeenCalled();

    mockGetBookingById.mockResolvedValueOnce(
      rawBooking({
        paymentStatus: 'confirmed',
        paymentIntentId: 'pi_branches',
        paymentEventsEmitted: true,
        confirmationEmailSent: true,
        invoiceId: 'inv-1',
      }),
    );
    const replay = await svc.execute({
      proofId: 'pi_branches',
      bookingId: 'booking-1',
      skipEmail: true,
    });
    expect(replay.idempotent).toBe(true);
  });

  it('gère processing, conflit de preuve, e-mail manquant et facture skippée', async () => {
    const svc = ConfirmBookingPaymentService.getInstance();
    mockVerifyPaymentProof.mockResolvedValueOnce(
      proof({
        metadata: { status: 'processing', paymentStatus: 'processing', amount: 19, currency: 'eur' },
      }),
    );
    const processing = await svc.execute({
      proofId: 'pi_proc',
      bookingId: 'booking-1',
      acceptProcessing: true,
    });
    expect(processing.paymentStatus).toBe('processing');
    expect(processing.eventsEmitted).toBe(false);

    mockGetBookingById.mockResolvedValueOnce(
      rawBooking({ paymentStatus: 'confirmed', paymentIntentId: 'pi_old' }),
    );
    mockVerifyPaymentProof.mockResolvedValueOnce(proof({ paymentIntentId: 'pi_new' }));
    const conflict = await svc.execute({ proofId: 'pi_new', bookingId: 'booking-1' });
    expect(conflict.success).toBe(false);
    expect(conflict.alreadyConfirmed).toBe(true);

    mockGetBookingById.mockResolvedValueOnce(
      rawBooking({ clientEmail: undefined, totalAmount: undefined }),
    );
    mockVerifyPaymentProof.mockResolvedValueOnce(proof());
    mockIssueInvoice.mockResolvedValueOnce({ status: 'skipped', reason: 'missing' });
    const noMail = await svc.execute({ proofId: 'pi_branches', bookingId: 'booking-1' });
    expect(noMail.emailSent).toBe(false);
    expect(noMail.invoiceId).toBeUndefined();
  });

  it('envoie les e-mails legacy et tolère les échecs d’events / facture', async () => {
    const svc = ConfirmBookingPaymentService.getInstance();
    mockEmitPaymentSucceeded.mockRejectedValueOnce(new Error('bus'));
    mockEmitBookingConfirmed.mockRejectedValueOnce(new Error('bus'));
    mockVerifyPaymentProof.mockResolvedValueOnce(
      proof({ paymentIntentId: undefined, metadata: { status: 'succeeded', paymentStatus: 'confirmed' } }),
    );

    const legacy = await svc.execute({
      proofId: 'cs_legacy',
      emailContext: {
        amount: 8,
        currency: 'xof',
        requesterEmail: 'client@test.fr',
        contactEmail: 'desk@test.fr',
      },
    });
    expect(legacy.success).toBe(true);
    expect(legacy.emailSent).toBe(true);
    expect(mockSendCustomEmail).toHaveBeenCalledTimes(2);

    mockSendCustomEmail.mockResolvedValue(false);
    mockEmitPaymentSucceeded.mockResolvedValue(undefined);
    const defaults = await svc.execute({
      proofId: 'cs_defaults',
      emailContext: { amount: 4, currency: 'eur' },
    });
    expect(defaults.emailSent).toBe(false);

    mockIssueInvoice.mockRejectedValueOnce(new Error('mongo'));
    mockGetBookingById.mockResolvedValueOnce(rawBooking());
    mockVerifyPaymentProof.mockResolvedValueOnce(proof({ paymentIntentId: 'pi_fail_inv' }));
    const invoiceFail = await svc.execute({
      proofId: 'pi_fail_inv',
      bookingId: 'booking-1',
      skipEmail: true,
    });
    expect(invoiceFail.success).toBe(true);
    expect(captureException).toHaveBeenCalled();
  });

  it('retourne l’échec métier après preuve valide', async () => {
    mockGetBookingById.mockRejectedValueOnce(new Error('lecture'));
    const failed = await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'pi_branches',
      bookingId: 'booking-1',
    });
    expect(failed).toMatchObject({ success: false, error: 'lecture' });

    mockGetBookingById.mockRejectedValueOnce({});
    const fallback = await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'pi_branches',
      bookingId: 'booking-1',
    });
    expect(fallback.error).toBe('Erreur lors de la confirmation du paiement');
  });

  it('couvre les replis id/_id/metadata et e-mail sans libellé', async () => {
    mockGetBookingById.mockResolvedValueOnce({
      _id: 'mongo-1',
      reservationNumber: 'RES-2',
      status: 'PENDING',
    });
    mockVerifyPaymentProof.mockResolvedValueOnce(
      proof({
        error: 'warn',
        metadata: { status: 'succeeded', paymentStatus: 'confirmed', amount: 5, currency: 'eur' },
      }),
    );
    mockIssueInvoice.mockResolvedValueOnce({
      status: 'issued',
      invoiceId: 'inv-2',
      invoiceNumber: 'FAC-2',
      created: false,
    });
    const fromId = await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'pi_branches',
      bookingId: 'booking-1',
      skipEmail: true,
    });
    expect(fromId.success).toBe(true);

    mockGetBookingById.mockResolvedValueOnce(
      rawBooking({
        clientEmail: '@test.fr',
        serviceLabel: undefined,
        totalAmount: 19,
      }),
    );
    mockVerifyPaymentProof.mockResolvedValueOnce(proof({ paymentIntentId: 'pi_mail' }));
    mockSendPaymentConfirmationEmail.mockResolvedValueOnce(true);
    const mail = await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'pi_mail',
      bookingId: 'booking-1',
    });
    expect(mail.emailSent).toBe(true);
    expect(mockSendPaymentConfirmationEmail).toHaveBeenCalledWith(
      '@test.fr',
      'Client',
      19,
      'EUR',
      'Service DiaspoMoney',
    );

    const prev = process.env['EMAIL_CONTACT'];
    delete process.env['EMAIL_CONTACT'];
    mockVerifyPaymentProof.mockResolvedValueOnce(proof());
    mockSendCustomEmail.mockClear();
    await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'pi_legacy2',
      emailContext: { amount: 3, currency: 'eur' },
    });
    expect(mockSendCustomEmail).toHaveBeenCalled();
    if (prev !== undefined) process.env['EMAIL_CONTACT'] = prev;
  });
});
