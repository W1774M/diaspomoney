// @vitest-environment node
/**
 * Branches encore ouvertes de BookingService : noms du bénéficiaire,
 * rappel sans réassignation, étapes hors carte, paiement et relecture.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const PID = '507f1f77bcf86cd799439011';
const PID2 = '507f191e810c19729de860ea';

const h = vi.hoisted(() => {
  const passThrough = () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) =>
    descriptor;

  const stripe = {
    paymentIntents: {
      retrieve: vi.fn(),
      cancel: vi.fn(),
    },
    refunds: { create: vi.fn() },
  };

  return {
    passThrough,
    capture: vi.fn(),
    toArray: vi.fn(),
    getStripe: vi.fn(),
    stripe,
    createCheckoutSession: vi.fn(),
    sendPaymentLinkEmail: vi.fn(),
    sendNotification: vi.fn(),
    booking: {
      linkGuestBookingsToUser: vi.fn(),
      findBookingsWithFilters: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateStatus: vi.fn(),
      delete: vi.fn(),
      findByRequester: vi.fn(),
      findByProvider: vi.fn(),
      findUpcoming: vi.fn(),
    },
    catalog: { findByCustomId: vi.fn() },
    transactions: {
      findOne: vi.fn(),
      findByPaymentIntentId: vi.fn(),
      delete: vi.fn(),
    },
    invoices: {
      findInvoicesWithFilters: vi.fn(),
      delete: vi.fn(),
    },
  };
});

vi.mock('@/lib/decorators/cache.decorator', () => ({
  Cacheable: h.passThrough,
  InvalidateCache: h.passThrough,
}));
vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/validate.decorator', () => ({ Validate: h.passThrough }));
vi.mock('@/lib/decorators/audit.decorator', () => ({ Audit: h.passThrough }));
vi.mock('@/lib/decorators/performance.decorator', () => ({
  Performance: h.passThrough,
}));
vi.mock('@/lib/decorators/transaction.decorator', () => ({
  Transaction: h.passThrough,
}));
vi.mock('@/lib/decorators/authorize.decorator', () => ({
  Authorize: h.passThrough,
}));
vi.mock('@/repositories', () => ({
  getBookingRepository: () => h.booking,
  getServiceRepository: () => h.catalog,
  getTransactionRepository: () => h.transactions,
  getInvoiceRepository: () => h.invoices,
}));
vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
  childLogger: (..._args: unknown[]) => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: (...args: unknown[]) => h.capture(...args),
  captureMessage: vi.fn(),
}));
vi.mock('@/services/notification/notification.service', () => ({
  notificationService: {
    sendNotification: (...args: unknown[]) => h.sendNotification(...args),
  },
}));
vi.mock('@/lib/stripe-checkout', () => ({
  createCheckoutSession: (...args: unknown[]) => h.createCheckoutSession(...args),
}));
vi.mock('@/lib/email/resend', () => ({
  sendPaymentLinkEmail: (...args: unknown[]) => h.sendPaymentLinkEmail(...args),
}));
vi.mock('@/lib/mongodb', () => ({
  mongoClient: Promise.resolve({
    db: () => ({
      collection: () => ({
        find: () => ({
          toArray: () => h.toArray(),
        }),
      }),
    }),
  }),
}));
vi.mock('@/lib/stripe-config', () => ({
  getStripeInstance: () => h.getStripe(),
}));

import { bookingService } from '@/services/booking/booking.service';
import { BOOKING_STATUSES } from '@/lib/constants';

function book(overrides: Record<string, unknown> = {}) {
  return {
    id: 'booking-12345678',
    _id: 'booking-12345678',
    reservationNumber: 'RSV-100',
    requesterId: 'requester-1',
    providerId: PID,
    serviceId: 'svc-1',
    serviceType: 'HEALTH',
    status: BOOKING_STATUSES.PENDING,
    metadata: {},
    createdAt: new Date('2026-06-01T09:30:00.000Z'),
    updatedAt: new Date('2026-06-01T09:30:00.000Z'),
    ...overrides,
  };
}

const when = new Date('2026-08-02T08:15:00.000Z');
const later = new Date('2026-08-09T08:15:00.000Z');

describe('BookingService — branches restantes', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    h.getStripe.mockReturnValue(h.stripe);
    h.toArray.mockResolvedValue([]);
    h.sendNotification.mockResolvedValue({ ok: true });
    h.createCheckoutSession.mockResolvedValue({
      url: 'https://pay.example/checkout',
      sessionId: 'cs_test',
    });
    h.sendPaymentLinkEmail.mockResolvedValue(true);
    h.catalog.findByCustomId.mockResolvedValue(null);
    h.booking.linkGuestBookingsToUser.mockResolvedValue(0);
    h.booking.findBookingsWithFilters.mockResolvedValue({ data: [], total: 0 });
    h.booking.findById.mockResolvedValue(null);
    h.booking.create.mockImplementation(async (...args: unknown[]) => {
      const data = (args[0] ?? {}) as Record<string, unknown>;
      return { ...book(), ...data };
    });
    h.booking.update.mockImplementation(async (...args: unknown[]) => {
      const data = (args[1] ?? {}) as Record<string, unknown>;
      return { ...book(), ...data };
    });
    h.booking.updateStatus.mockResolvedValue(true);
    h.booking.delete.mockResolvedValue(true);
    h.booking.findByRequester.mockResolvedValue({ data: [], total: 0 });
    h.booking.findByProvider.mockResolvedValue({ data: [], total: 0 });
    h.booking.findUpcoming.mockResolvedValue({ data: [], total: 0 });
    h.transactions.findOne.mockResolvedValue(null);
    h.transactions.findByPaymentIntentId.mockResolvedValue(null);
    h.transactions.delete.mockResolvedValue(true);
    h.invoices.findInvoicesWithFilters.mockResolvedValue({ data: [] });
    h.invoices.delete.mockResolvedValue(true);
    h.stripe.paymentIntents.retrieve.mockResolvedValue({ status: 'canceled' });
    h.stripe.paymentIntents.cancel.mockResolvedValue({});
    h.stripe.refunds.create.mockResolvedValue({});
  });

  it('nomme le bénéficiaire depuis l’existant, puis retombe sur le libellé générique', async () => {
    h.booking.findById.mockResolvedValueOnce(book({
      status: BOOKING_STATUSES.PENDING,
      providerId: PID,
      appointmentDate: when,
      metadata: {
        clientEmail: 'client@example.com',
        beneficiaryEmail: 'ben@example.com',
        beneficiaryFirstName: 'Awa',
        beneficiaryLastName: 'Diallo',
        serviceLabel: 'Soin',
      },
    }));
    h.booking.update.mockResolvedValueOnce(book({
      status: BOOKING_STATUSES.CONFIRMED,
      providerId: PID,
      appointmentDate: later,
      metadata: {
        clientEmail: 'client@example.com',
        beneficiaryEmail: 'ben@example.com',
        beneficiaryFirstName: 'Awa',
        serviceLabel: 'Soin',
      },
    }));

    await bookingService.updateBooking('booking-12345678', {
      status: BOOKING_STATUSES.CONFIRMED,
      providerId: PID,
      appointmentDate: later,
    } as never);

    const named = h.sendNotification.mock.calls
      .map((call) => call[0] as { recipient?: string; data?: { clientName?: string } })
      .find((payload) => payload.recipient === 'ben@example.com');
    expect(named?.data?.clientName).toBe('Awa Diallo');

    h.sendNotification.mockClear();
    h.booking.findById.mockResolvedValueOnce(book({
      status: BOOKING_STATUSES.PENDING,
      providerId: PID,
      metadata: {
        clientEmail: 'client@example.com',
        beneficiaryEmail: 'autre@example.com',
        beneficiaryFirstName: 'Seul',
      },
    }));
    h.booking.update.mockResolvedValueOnce(book({
      status: BOOKING_STATUSES.CONFIRMED,
      providerId: PID2,
      appointmentDate: later,
      metadata: {
        clientEmail: 'client@example.com',
        beneficiaryEmail: 'autre@example.com',
        beneficiaryFirstName: 'Fatou',
        beneficiaryLastName: 'Ba',
      },
    }));
    await bookingService.updateBooking('booking-12345678', {
      status: BOOKING_STATUSES.CONFIRMED,
      providerId: PID2,
      appointmentDate: later,
    } as never);
    const renamed = h.sendNotification.mock.calls
      .map((call) => call[0] as { recipient?: string; data?: { clientName?: string } })
      .find((payload) => payload.recipient === 'autre@example.com');
    expect(renamed?.data?.clientName).toBe('Fatou Ba');

    h.sendNotification.mockClear();
    h.booking.findById.mockResolvedValueOnce(book({
      status: BOOKING_STATUSES.PENDING,
      providerId: PID,
      metadata: { clientEmail: 'client@example.com' },
    }));
    h.booking.update.mockResolvedValueOnce(book({
      status: BOOKING_STATUSES.CANCELLED,
      providerId: PID,
      metadata: {
        clientEmail: 'client@example.com',
        beneficiaryEmail: 'sans-nom@example.com',
      },
    }));
    await bookingService.updateBooking('booking-12345678', {
      status: BOOKING_STATUSES.CANCELLED,
    } as never);
    const generic = h.sendNotification.mock.calls
      .map((call) => call[0] as { recipient?: string; data?: { clientName?: string } })
      .find((payload) => payload.recipient === 'sans-nom@example.com');
    expect(generic?.data?.clientName).toBe('Bénéficiaire');

    h.sendNotification.mockClear();
    h.booking.findById.mockResolvedValueOnce(book({
      status: BOOKING_STATUSES.PENDING,
      requesterId: '',
      providerId: '',
      metadata: { clientEmail: 'client@example.com' },
    }));
    h.booking.update.mockResolvedValueOnce(book({
      status: BOOKING_STATUSES.CONFIRMED,
      requesterId: '',
      providerId: '',
      metadata: { clientEmail: 'client@example.com' },
    }));
    await bookingService.updateBooking('booking-12345678', {
      status: BOOKING_STATUSES.CONFIRMED,
      requesterId: '',
    } as never);
    expect(
      h.sendNotification.mock.calls.some(
        (call) => (call[0] as { recipient?: string }).recipient === 'requester-1',
      ),
    ).toBe(false);
  });

  it('refuse une étape inconnue, une étape déjà dépassée, et valide l’étape zéro sans métadonnées', async () => {
    h.booking.findById.mockResolvedValueOnce(book({ metadata: { currentStep: 0 } }));
    await expect(bookingService.validateStep('booking-12345678', 6)).rejects.toThrow(
      /Étape 6/,
    );

    h.booking.findById.mockResolvedValueOnce(book({ metadata: { currentStep: 5 } }));
    await expect(bookingService.validateStep('booking-12345678', 0)).rejects.toThrow(
      /Étape 0/,
    );

    h.booking.findById.mockResolvedValueOnce(book({ metadata: null }));
    await expect(bookingService.validateStep('booking-12345678', 0)).resolves.toMatchObject({
      id: 'booking-12345678',
    });
  });

  it('ignore un montant illisible et paie une réservation sans numéro', async () => {
    const paidHistory = {
      currentStep: 2,
      progressHistory: [
        { step: 1, completed: true },
        { step: 2, completed: true },
      ],
      clientEmail: 'a@b.c',
      currency: 'EUR',
    };
    h.booking.findById.mockResolvedValueOnce(book({
      metadata: { ...paidHistory, totalAmount: 'gratuit' },
    }));
    await bookingService.validateStep('booking-12345678', 3);
    expect(h.createCheckoutSession).not.toHaveBeenCalled();

    h.createCheckoutSession.mockClear();
    h.booking.findById.mockResolvedValueOnce(book({
      reservationNumber: '',
      metadata: { ...paidHistory, totalAmount: 25 },
    }));
    await bookingService.validateStep('booking-12345678', 3);
    expect(h.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ reservationNumber: 'booking-12345678' }),
    );
    expect(h.sendPaymentLinkEmail).toHaveBeenCalledWith(
      'a@b.c',
      'Client',
      'booking-12345678',
      'Service',
      25,
      'EUR',
      'https://pay.example/checkout',
    );
  });

  it('relit une réservation sans métadonnées et journalise une erreur sans message', async () => {
    h.booking.findById
      .mockResolvedValueOnce(book({ metadata: { currentStep: 0 } }))
      .mockResolvedValueOnce(book({ metadata: null }));
    h.booking.update.mockResolvedValueOnce(null);

    await expect(bookingService.validateStep('booking-12345678', 1)).resolves.toMatchObject({
      id: 'booking-12345678',
    });

    h.booking.findById.mockResolvedValueOnce(book({ metadata: { currentStep: 0 } }));
    h.booking.update.mockRejectedValueOnce(new Error(''));
    await expect(bookingService.validateStep('booking-12345678', 1)).rejects.toThrow(Error);
    expect(h.capture).toHaveBeenCalled();
  });
});
