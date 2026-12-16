/**
 * Branches de ConfirmBookingPayment sans réseau Stripe.
 * La réservation et la facture passent par Mongo ; la preuve, l'e-mail et les events sont simulés.
 */
import { MongoClient, ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockVerifyPaymentProof,
  mockSendPaymentConfirmationEmail,
  mockSendCustomEmail,
  mockEmitPaymentSucceeded,
  mockEmitBookingConfirmed,
} = vi.hoisted(() => ({
  mockVerifyPaymentProof: vi.fn(),
  mockSendPaymentConfirmationEmail: vi.fn(),
  mockSendCustomEmail: vi.fn(),
  mockEmitPaymentSucceeded: vi.fn(),
  mockEmitBookingConfirmed: vi.fn(),
}));

vi.mock('@/services/payment/payment.service', () => ({
  paymentService: { verifyPaymentProof: mockVerifyPaymentProof },
}));
vi.mock('@/services/email/email.service', () => ({
  emailService: {
    sendPaymentConfirmationEmail: mockSendPaymentConfirmationEmail,
    sendCustomEmail: mockSendCustomEmail,
  },
}));
vi.mock('@/lib/events', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/events')>();
  return {
    ...actual,
    paymentEvents: { ...actual.paymentEvents, emitPaymentSucceeded: mockEmitPaymentSucceeded },
    bookingEvents: { ...actual.bookingEvents, emitBookingConfirmed: mockEmitBookingConfirmed },
  };
});

import { bookingService } from '@/services/booking/booking.service';
import { ConfirmBookingPaymentService } from '@/services/booking/confirm-booking-payment.service';
import { invoiceService } from '@/services/invoice/invoice.service';

const db = () =>
  ((globalThis as any).__DIASPOMONEY_TEST_MONGO__ as MongoClient).db(process.env['MONGODB_DB']);

const SERVICE_ID = 'consultation-branches-paiement';
const oid = () => new ObjectId().toString();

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

async function createBooking(metadata: Record<string, unknown> = {}) {
  const booking = await bookingService.createBooking({
    requesterId: oid(),
    providerId: oid(),
    serviceId: SERVICE_ID,
    serviceType: 'HEALTH',
    appointmentDate: new Date(Date.now() + 3 * 86_400_000),
    timeslot: '10:00',
    consultationMode: 'cabinet',
    recipient: { firstName: 'Awa', lastName: 'Diallo', phone: '+237600000000' },
    metadata: {
      totalAmount: 19,
      clientEmail: 'client@test.fr',
      serviceLabel: 'Consultation',
      ...metadata,
    },
  } as never);
  return booking.id!;
}

describe('ConfirmBookingPayment — branches', () => {
  beforeEach(async () => {
    ConfirmBookingPaymentService.resetInstanceForTests();
    mockVerifyPaymentProof.mockReset();
    mockSendPaymentConfirmationEmail.mockReset();
    mockSendCustomEmail.mockReset();
    mockEmitPaymentSucceeded.mockReset();
    mockEmitBookingConfirmed.mockReset();
    mockVerifyPaymentProof.mockResolvedValue(proof());
    mockSendPaymentConfirmationEmail.mockResolvedValue(true);
    mockSendCustomEmail.mockResolvedValue(true);
    mockEmitPaymentSucceeded.mockResolvedValue(undefined);
    mockEmitBookingConfirmed.mockResolvedValue(undefined);
    await db().collection('services').insertOne({
      id: SERVICE_ID,
      name: 'Consultation généraliste',
      category: 'HEALTH',
      price: 19,
      isActive: true,
    });
  });

  it('renvoie la même instance puis une instance neuve après reset', () => {
    const first = ConfirmBookingPaymentService.getInstance();
    expect(ConfirmBookingPaymentService.getInstance()).toBe(first);
    ConfirmBookingPaymentService.resetInstanceForTests();
    expect(ConfirmBookingPaymentService.getInstance()).not.toBe(first);
  });

  it('rejette une preuve invalide, avec ou sans message', async () => {
    const svc = ConfirmBookingPaymentService.getInstance();
    mockVerifyPaymentProof.mockResolvedValue({ success: false, error: 'carte refusée' });
    await expect(svc.execute({ proofId: 'pi_refus' })).resolves.toMatchObject({
      success: false,
      error: 'carte refusée',
    });

    mockVerifyPaymentProof.mockResolvedValue({ success: false });
    await expect(svc.execute({ proofId: 'pi_sans_message' })).resolves.toMatchObject({
      success: false,
      error: 'Paiement non confirmé auprès de Stripe',
    });

    mockVerifyPaymentProof.mockRejectedValue(new Error('stripe down'));
    await expect(svc.execute({ proofId: 'pi_throw' })).rejects.toThrow('stripe down');
  });

  it('confirme, saute l’e-mail, et reste idempotent au second passage', async () => {
    const bookingId = await createBooking();
    const svc = ConfirmBookingPaymentService.getInstance();
    mockVerifyPaymentProof.mockResolvedValue(proof({
      paymentIntentId: 'pi_skip',
      metadata: {
        status: 'succeeded',
        amount: 19,
        currency: 'eur',
        paymentStatus: 'confirmed',
        checkoutSessionId: 'cs_skip',
      },
    }));

    const first = await svc.execute({
      proofId: 'pi_skip',
      bookingId,
      skipEmail: true,
      expectedAmount: 19,
      expectedCurrency: 'EUR',
      acceptProcessing: false,
    });
    expect(first.success).toBe(true);
    expect(first.emailSent).toBe(false);
    expect(first.eventsEmitted).toBe(true);
    expect(first.invoiceCreated).toBe(true);
    expect(mockSendPaymentConfirmationEmail).not.toHaveBeenCalled();
    expect(mockVerifyPaymentProof).toHaveBeenCalledWith('pi_skip', {
      acceptProcessing: false,
      expectedAmount: 19,
      expectedCurrency: 'EUR',
    });

    const replay = await svc.execute({ proofId: 'pi_skip', bookingId, skipEmail: true });
    expect(replay.idempotent).toBe(true);
    expect(replay.alreadyConfirmed).toBe(true);
    expect(replay.invoiceCreated).toBe(false);
    expect(replay.invoiceId).toBe(first.invoiceId);
    expect(mockEmitPaymentSucceeded).toHaveBeenCalledTimes(1);
  });

  it('n’envoie rien tant que le paiement est en cours de traitement', async () => {
    const bookingId = await createBooking();
    mockVerifyPaymentProof.mockResolvedValue(proof({
      metadata: { status: 'processing', amount: 19, currency: 'eur', paymentStatus: 'processing' },
    }));

    const result = await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'pi_branches',
      bookingId,
      acceptProcessing: true,
    });

    expect(result.success).toBe(true);
    expect(result.paymentStatus).toBe('processing');
    expect(result.emailSent).toBe(false);
    expect(result.eventsEmitted).toBe(false);
    expect(result.invoiceId).toBeUndefined();
    expect(mockSendPaymentConfirmationEmail).not.toHaveBeenCalled();
    expect(mockEmitBookingConfirmed).not.toHaveBeenCalled();
  });

  it('envoie l’e-mail de réservation et tolère un échec d’envoi ou un montant absent', async () => {
    const withEmail = await createBooking();
    const sent = await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'pi_branches',
      bookingId: withEmail,
    });
    expect(sent.emailSent).toBe(true);
    expect(mockSendPaymentConfirmationEmail).toHaveBeenCalledWith(
      'client@test.fr',
      'client',
      19,
      'EUR',
      'Consultation',
    );

    mockSendPaymentConfirmationEmail.mockResolvedValue(false);
    const silent = await createBooking();
    const notSent = await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'pi_mail_false',
      bookingId: silent,
    });
    expect(notSent.success).toBe(true);
    expect(notSent.emailSent).toBe(false);
    expect(notSent.eventsEmitted).toBe(true);

    const noContact = await createBooking({ clientEmail: undefined, totalAmount: undefined });
    mockVerifyPaymentProof.mockResolvedValue(proof({
      paymentIntentId: 'pi_sans_contact',
      metadata: { status: 'succeeded', paymentStatus: 'confirmed' },
    }));
    const skipped = await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'pi_sans_contact',
      bookingId: noContact,
    });
    expect(skipped.success).toBe(true);
    expect(skipped.emailSent).toBe(false);
    expect(skipped.invoiceId).toBeUndefined();
  });

  it('refuse une autre preuve et une réservation inconnue', async () => {
    const bookingId = await createBooking();
    const svc = ConfirmBookingPaymentService.getInstance();
    await svc.execute({ proofId: 'pi_branches', bookingId, skipEmail: true });

    mockVerifyPaymentProof.mockResolvedValue(proof({ paymentIntentId: 'pi_autre' }));
    const conflict = await svc.execute({ proofId: 'pi_autre', bookingId });
    expect(conflict.success).toBe(false);
    expect(conflict.alreadyConfirmed).toBe(true);
    expect(conflict.error).toMatch(/different payment proof/);

    mockVerifyPaymentProof.mockResolvedValue(proof());
    const missing = await svc.execute({ proofId: 'pi_branches', bookingId: oid() });
    expect(missing.success).toBe(false);
    expect(missing.error).toBe('Réservation non trouvée');
  });

  it('émet les events sans réservation, avec les replis de montant et de devise', async () => {
    const svc = ConfirmBookingPaymentService.getInstance();
    mockVerifyPaymentProof.mockResolvedValue({ success: true, metadata: { status: '' } });

    const bare = await svc.execute({ proofId: 'pi_bare', skipEmail: true });
    expect(bare.success).toBe(true);
    expect(bare.paymentIntentId).toBe('pi_bare');
    expect(bare.paymentStatus).toBe('confirmed');
    expect(bare.eventsEmitted).toBe(true);
    expect(mockEmitPaymentSucceeded).toHaveBeenCalledWith(expect.objectContaining({
      transactionId: 'pi_bare',
      amount: 0,
      currency: 'EUR',
      userId: 'unknown',
      provider: 'STRIPE',
    }));
    expect(mockEmitBookingConfirmed).not.toHaveBeenCalled();

    mockEmitPaymentSucceeded.mockClear();
    mockVerifyPaymentProof.mockResolvedValue({ success: true, metadata: {} });
    await svc.execute({
      proofId: 'pi_amount',
      skipEmail: true,
      expectedAmount: 12,
      expectedCurrency: 'usd',
    });
    expect(mockEmitPaymentSucceeded).toHaveBeenCalledWith(expect.objectContaining({
      amount: 12,
      currency: 'USD',
    }));
    expect(mockVerifyPaymentProof).toHaveBeenCalledWith('pi_amount', {
      acceptProcessing: false,
      expectedAmount: 12,
      expectedCurrency: 'usd',
    });
  });

  it('envoie les e-mails legacy et continue si le bus d’events échoue', async () => {
    mockVerifyPaymentProof.mockResolvedValue(proof({
      paymentIntentId: undefined,
      metadata: { status: 'succeeded', paymentStatus: 'confirmed' },
    }));
    mockEmitPaymentSucceeded.mockRejectedValue(new Error('bus down'));
    mockEmitBookingConfirmed.mockRejectedValue(new Error('bus down'));

    const legacy = await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'cs_legacy',
      emailContext: {
        amount: 8,
        currency: 'xof',
        requesterEmail: 'client@test.fr',
        requesterName: 'Awa',
        serviceName: 'Consultation',
        providerName: 'Dr Ngo',
        formattedDate: '16/12/2026',
        contactEmail: 'desk@test.fr',
      },
    });

    expect(legacy.success).toBe(true);
    expect(legacy.emailSent).toBe(true);
    expect(legacy.eventsEmitted).toBe(true);
    expect(legacy.reservationNumber).toMatch(/^RES-/);
    expect(mockSendCustomEmail).toHaveBeenCalledTimes(2);
    expect(mockEmitPaymentSucceeded).toHaveBeenCalledWith(expect.objectContaining({
      amount: 8,
      currency: 'XOF',
      userId: 'client@test.fr',
      transactionId: 'cs_legacy',
    }));

    mockSendCustomEmail.mockClear();
    mockSendCustomEmail.mockResolvedValue(false);
    mockEmitPaymentSucceeded.mockResolvedValue(undefined);
    const defaults = await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'cs_defaults',
      emailContext: { amount: 4, currency: 'eur' },
    });
    expect(defaults.emailSent).toBe(false);
    expect(mockSendCustomEmail).toHaveBeenCalledTimes(1);
    const subject = mockSendCustomEmail.mock.calls[0]?.[1] as string;
    expect(subject).toContain('Confirmation de réservation');
  });

  it('ne fait pas échouer la confirmation si la facture ne peut pas être émise', async () => {
    const bookingId = await createBooking();
    const spy = vi.spyOn(invoiceService, 'issuePaidInvoiceForPayment')
      .mockRejectedValueOnce(new Error('mongo down'));

    const result = await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'pi_invoice_fail',
      bookingId,
      skipEmail: true,
    });

    expect(result.success).toBe(true);
    expect(result.invoiceId).toBeUndefined();
    expect(result.eventsEmitted).toBe(true);
    spy.mockRestore();
  });

  it('ignore la facture quand le client de la réservation est vide', async () => {
    const bookingId = await createBooking();
    await db().collection('bookings').updateOne(
      { _id: new ObjectId(bookingId) },
      { $set: { requesterId: '' } },
    );
    mockVerifyPaymentProof.mockResolvedValue(proof({ paymentIntentId: 'pi_no_client' }));

    const result = await ConfirmBookingPaymentService.getInstance().execute({
      proofId: 'pi_no_client',
      bookingId,
      skipEmail: true,
    });

    expect(result.success).toBe(true);
    expect(result.invoiceCreated).toBeFalsy();
    expect(await db().collection('invoices').countDocuments({ paymentIntentId: 'pi_no_client' })).toBe(0);
  });
});
