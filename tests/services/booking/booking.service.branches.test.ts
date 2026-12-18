/**
 * Branches restantes de BookingService.
 * Les décorateurs sont des pass-through : le corps des méthodes s'exécute vraiment.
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

import { BookingService, bookingService } from '@/services/booking/booking.service';
import { BOOKING_STATUSES } from '@/lib/constants';
import { ExpectedDomainError } from '@/lib/errors/expected-domain-error';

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

function pageOf(data: unknown[], limit = 50, offset = 0) {
  return {
    data,
    total: data.length,
    pagination: { limit, offset, page: 1 },
  };
}

const catalogItem = {
  id: 'svc-1',
  label: 'Consultation',
  category: 'HEALTH',
  price: 40,
  isActive: true,
};

const baseCreate = {
  requesterId: 'requester-1',
  providerId: '',
  serviceId: 'svc-1',
  serviceType: 'HEALTH' as const,
};

describe('BookingService branches', () => {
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
    h.catalog.findByCustomId.mockResolvedValue(catalogItem);
    h.booking.linkGuestBookingsToUser.mockResolvedValue(0);
    h.booking.findBookingsWithFilters.mockResolvedValue(pageOf([]));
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
    h.booking.findByRequester.mockResolvedValue(pageOf([]));
    h.booking.findByProvider.mockResolvedValue(pageOf([]));
    h.booking.findUpcoming.mockResolvedValue(pageOf([]));
    h.transactions.findOne.mockResolvedValue(null);
    h.transactions.findByPaymentIntentId.mockResolvedValue(null);
    h.transactions.delete.mockResolvedValue(true);
    h.invoices.findInvoicesWithFilters.mockResolvedValue({ data: [] });
    h.invoices.delete.mockResolvedValue(true);
    h.stripe.paymentIntents.retrieve.mockResolvedValue({ status: 'canceled' });
    h.stripe.paymentIntents.cancel.mockResolvedValue({});
    h.stripe.refunds.create.mockResolvedValue({});
  });

  it('réutilise le singleton', () => {
    expect(BookingService.getInstance()).toBe(bookingService);
  });

  describe('linkGuestBookingsToUser', () => {
    it('retourne le nombre de liaisons et propage l’erreur', async () => {
      h.booking.linkGuestBookingsToUser.mockResolvedValueOnce(3);
      await expect(
        bookingService.linkGuestBookingsToUser('user-1', 'a@b.c'),
      ).resolves.toBe(3);
      expect(h.booking.linkGuestBookingsToUser).toHaveBeenCalledWith('user-1', 'a@b.c');

      h.booking.linkGuestBookingsToUser.mockRejectedValueOnce(new Error('lien'));
      await expect(
        bookingService.linkGuestBookingsToUser('user-1', 'a@b.c'),
      ).rejects.toThrow('lien');
      expect(h.capture).toHaveBeenCalled();
    });
  });

  describe('getBookings', () => {
    it('traduit chaque filtre, la pagination, et l’erreur', async () => {
      const from = new Date('2026-01-01T00:00:00.000Z');
      const to = new Date('2026-02-01T00:00:00.000Z');
      const rows = pageOf([book()], 25, 50);
      h.booking.findBookingsWithFilters.mockResolvedValueOnce(rows);

      const listed = await bookingService.getBookings({
        userId: 'user-1',
        providerId: PID,
        status: BOOKING_STATUSES.CONFIRMED,
        dateFrom: from,
        dateTo: to,
        limit: 25,
        offset: 50,
      });

      expect(listed).toEqual({
        data: rows.data,
        total: rows.total,
        limit: 25,
        offset: 50,
      });
      expect(h.booking.findBookingsWithFilters).toHaveBeenCalledWith(
        {
          requesterId: 'user-1',
          providerId: PID,
          status: BOOKING_STATUSES.CONFIRMED,
          dateFrom: from,
          dateTo: to,
        },
        { limit: 25, page: 3, offset: 50 },
      );

      h.booking.findBookingsWithFilters.mockResolvedValueOnce(pageOf([book()]));
      await bookingService.getBookings();
      expect(h.booking.findBookingsWithFilters).toHaveBeenLastCalledWith(
        {},
        { limit: 50, page: 1, offset: 0 },
      );

      h.booking.findBookingsWithFilters.mockResolvedValueOnce(pageOf([]));
      await bookingService.getBookings({ limit: 0, offset: 0 });
      expect(h.booking.findBookingsWithFilters).toHaveBeenLastCalledWith(
        {},
        { limit: 50, page: 1, offset: 0 },
      );

      h.booking.findBookingsWithFilters.mockRejectedValueOnce(new Error('liste'));
      await expect(bookingService.getBookings()).rejects.toThrow('liste');
      expect(h.capture).toHaveBeenCalled();
    });
  });

  describe('getBookingById', () => {
    it('retourne la réservation, refuse l’absence, et distingue l’erreur métier', async () => {
      const found = book();
      h.booking.findById.mockResolvedValueOnce(found);
      await expect(bookingService.getBookingById('booking-12345678')).resolves.toBe(found);

      h.booking.findById.mockResolvedValueOnce(null);
      await expect(bookingService.getBookingById('missing')).rejects.toBeInstanceOf(
        ExpectedDomainError,
      );
      expect(h.capture).not.toHaveBeenCalled();

      h.booking.findById.mockRejectedValueOnce(new ExpectedDomainError('métier'));
      await expect(bookingService.getBookingById('x')).rejects.toThrow('métier');
      expect(h.capture).not.toHaveBeenCalled();

      h.booking.findById.mockRejectedValueOnce(new Error('lecture'));
      await expect(bookingService.getBookingById('x')).rejects.toThrow('lecture');
      expect(h.capture).toHaveBeenCalled();
    });
  });

  describe('createBooking', () => {
    it('refuse les données incomplètes avant le catalogue', async () => {
      await expect(
        bookingService.createBooking({ ...baseCreate, requesterId: '' }),
      ).rejects.toThrow('Données de réservation incomplètes');

      await expect(
        bookingService.createBooking({ ...baseCreate, providerId: 12 } as never),
      ).rejects.toThrow('Données de réservation incomplètes');

      await expect(
        bookingService.createBooking({ ...baseCreate, serviceId: '' }),
      ).rejects.toThrow('Données de réservation incomplètes');

      expect(h.catalog.findByCustomId).not.toHaveBeenCalled();
      expect(h.capture).toHaveBeenCalled();
    });

    it('couvre le catalogue, le brouillon, et le retour sans prestataire', async () => {
      h.catalog.findByCustomId.mockResolvedValueOnce(null);
      await expect(bookingService.createBooking(baseCreate)).rejects.toThrow(
        'Catalog service not found: svc-1',
      );

      h.catalog.findByCustomId.mockResolvedValueOnce({
        ...catalogItem,
        isActive: false,
      });
      await expect(bookingService.createBooking(baseCreate)).rejects.toThrow('not bookable');

      h.catalog.findByCustomId.mockResolvedValueOnce({
        name: 'Par nom',
        price: undefined,
        isActive: undefined,
      } as never);
      const byName = await bookingService.createBooking({
        ...baseCreate,
        serviceType: 'BTP',
      });
      expect(byName.serviceType).toBe('BTP');

      h.catalog.findByCustomId.mockResolvedValueOnce({
        label: '',
        name: '',
        category: '',
        price: 0,
        isActive: true,
      });
      const byFallback = await bookingService.createBooking({
        ...baseCreate,
        serviceType: '' as never,
      });
      expect(byFallback.serviceId).toBe('svc-1');

      const labeled = await bookingService.createBooking(baseCreate);
      expect(labeled.status).toBe(BOOKING_STATUSES.PENDING);
      expect(h.sendNotification).not.toHaveBeenCalled();

      const draft = await bookingService.createBooking({
        ...baseCreate,
        serviceId: 'draft',
        providerId: '',
      });
      expect(draft.status).toBe(BOOKING_STATUSES.DRAFT);
      expect(h.catalog.findByCustomId).toHaveBeenCalledTimes(5);

      h.booking.create.mockRejectedValueOnce(new Error('insert'));
      await expect(bookingService.createBooking(baseCreate)).rejects.toThrow('insert');
    });

    it('notifie le prestataire, les CSM, et le rappel, y compris les replis', async () => {
      const when = new Date('2026-07-01T15:45:00.000Z');
      h.toArray.mockResolvedValueOnce([{ _id: { toString: () => 'csm-1' } }]);
      h.booking.create.mockResolvedValueOnce(
        book({
          providerId: PID,
          appointmentDate: when,
          timeslot: '15:45',
          reservationNumber: 'RSV-9',
          serviceId: 'svc-1',
        }),
      );

      const created = await bookingService.createBooking({
        ...baseCreate,
        providerId: PID,
        appointmentDate: when,
        timeslot: '15:45',
        metadata: { providerName: 'Dr House', serviceLabel: 'Visite' },
      });
      expect(created.providerId).toBe(PID);
      expect(h.sendNotification).toHaveBeenCalledTimes(3);

      h.sendNotification.mockClear();
      h.toArray.mockResolvedValueOnce([]);
      h.booking.create.mockResolvedValueOnce(
        book({
          providerId: PID,
          reservationNumber: '',
          id: 'abcdefghij',
          serviceId: 'svc-x',
          timeslot: '',
          appointmentDate: when,
        }),
      );
      await bookingService.createBooking({
        ...baseCreate,
        providerId: PID,
        appointmentDate: when,
      });
      expect(h.sendNotification).toHaveBeenCalled();

      h.sendNotification.mockClear();
      h.booking.create.mockResolvedValueOnce(
        book({
          providerId: PID,
          reservationNumber: '',
          id: '',
          _id: { toString: () => 'deadbeef' },
          serviceId: '',
        }),
      );
      await bookingService.createBooking({ ...baseCreate, providerId: PID });

      h.sendNotification.mockClear();
      h.booking.create.mockResolvedValueOnce(
        book({
          providerId: PID,
          reservationNumber: '',
          id: '',
          _id: undefined,
          serviceId: '',
        }),
      );
      await bookingService.createBooking({ ...baseCreate, providerId: PID });

      h.sendNotification.mockClear();
      h.toArray.mockRejectedValueOnce(new Error('csm'));
      h.booking.create.mockResolvedValueOnce(
        book({ providerId: PID, appointmentDate: when, timeslot: '' }),
      );
      await expect(
        bookingService.createBooking({
          ...baseCreate,
          providerId: PID,
          appointmentDate: when,
        }),
      ).resolves.toBeDefined();

      h.sendNotification.mockRejectedValueOnce(new Error('notif'));
      h.booking.create.mockResolvedValueOnce(book({ providerId: PID }));
      await expect(
        bookingService.createBooking({ ...baseCreate, providerId: PID }),
      ).resolves.toBeDefined();

      h.sendNotification.mockResolvedValue({ ok: true });
      await bookingService.createBooking({
        ...baseCreate,
        providerId: PID,
        serviceId: 'draft',
      });
      expect(h.catalog.findByCustomId).not.toHaveBeenCalledWith('draft');
    });
  });

  describe('updateBooking', () => {
    it('aligne le paiement quand le statut passe à confirmé ou terminé', async () => {
      const statuses = [
        BOOKING_STATUSES.CONFIRMED,
        BOOKING_STATUSES.FINISHED,
      ] as const;
      for (const next of statuses) {
        h.booking.findById.mockResolvedValueOnce(
          book({ metadata: { keep: true, paymentStatus: 'pending' } }),
        );
        h.booking.update.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.PENDING }));
        await bookingService.updateBooking('booking-12345678', {
          status: next,
          metadata: { extra: 1 },
        } as never);
        const payload = h.booking.update.mock.calls.at(-1)?.[1] as {
          metadata?: Record<string, unknown>;
        };
        expect(payload.metadata?.['paymentStatus']).toBe('confirmed');
        expect(payload.metadata?.['paymentPending']).toBe(false);
        expect(payload.metadata?.['keep']).toBe(true);
        expect(payload.metadata?.['extra']).toBe(1);
      }

      for (const paid of ['confirmed', 'completed', 'succeeded']) {
        h.booking.findById.mockResolvedValueOnce(
          book({ metadata: { paymentStatus: paid } }),
        );
        h.booking.update.mockResolvedValueOnce(book());
        await bookingService.updateBooking('booking-12345678', {
          status: BOOKING_STATUSES.CONFIRMED,
        } as never);
        const payload = h.booking.update.mock.calls.at(-1)?.[1] as {
          metadata?: Record<string, unknown>;
        };
        expect(payload.metadata).toBeUndefined();
      }

      h.booking.findById.mockResolvedValueOnce(book({ metadata: undefined }));
      h.booking.update.mockResolvedValueOnce(book());
      await bookingService.updateBooking('booking-12345678', {
        status: BOOKING_STATUSES.CONFIRMED,
      } as never);
      const createdMeta = h.booking.update.mock.calls.at(-1)?.[1] as {
        metadata?: Record<string, unknown>;
      };
      expect(createdMeta.metadata?.['paymentStatus']).toBe('confirmed');

      h.booking.findById.mockResolvedValueOnce(book());
      h.booking.update.mockResolvedValueOnce(book());
      await bookingService.updateBooking('booking-12345678', {
        status: BOOKING_STATUSES.PENDING,
      } as never);

      h.booking.findById.mockResolvedValueOnce(book());
      h.booking.update.mockResolvedValueOnce(book());
      await bookingService.updateBooking('booking-12345678', {
        timeslot: '09:00',
      } as never);

      await expect(bookingService.updateBooking('missing', {} as never)).rejects.toBeInstanceOf(
        ExpectedDomainError,
      );
      expect(h.capture).not.toHaveBeenCalled();
    });

    it('relit la réservation si le dépôt renvoie null, ou échoue si elle a disparu', async () => {
      const existing = book();
      h.booking.findById.mockResolvedValueOnce(existing);
      h.booking.update.mockResolvedValueOnce(null);
      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.CONFIRMED }));
      await expect(
        bookingService.updateBooking('booking-12345678', { timeslot: '11:00' } as never),
      ).resolves.toMatchObject({ status: BOOKING_STATUSES.CONFIRMED });

      h.booking.findById.mockResolvedValueOnce(existing);
      h.booking.update.mockResolvedValueOnce(null);
      h.booking.findById.mockResolvedValueOnce(null);
      await expect(
        bookingService.updateBooking('booking-12345678', { timeslot: '11:00' } as never),
      ).rejects.toBeInstanceOf(ExpectedDomainError);

      h.booking.findById.mockResolvedValueOnce(existing);
      h.booking.update.mockRejectedValueOnce(new Error('write'));
      await expect(
        bookingService.updateBooking('booking-12345678', { timeslot: '11:00' } as never),
      ).rejects.toThrow('write');
      expect(h.capture).toHaveBeenCalled();
    });

    it('notifie client, prestataire, bénéficiaire, admins et CSM selon les données disponibles', async () => {
      const when = new Date('2026-08-02T08:15:00.000Z');
      const richExisting = book({
        status: BOOKING_STATUSES.PENDING,
        providerId: PID,
        metadata: {
          paymentStatus: 'confirmed',
          serviceLabel: 'Ancien',
          providerName: 'Ancien prestataire',
          clientEmail: 'client@example.com',
          clientFirstName: 'Old',
          clientLastName: 'Name',
          beneficiaryEmail: 'ben@example.com',
          beneficiaryFirstName: 'Ben',
          beneficiaryLastName: 'Old',
        },
      });
      const richUpdated = book({
        status: BOOKING_STATUSES.FINISHED,
        providerId: PID2,
        reservationNumber: 'RSV-NEW',
        serviceId: 'svc-new',
        appointmentDate: when,
        timeslot: '08:15',
        requesterId: 'requester-1',
        metadata: {
          serviceLabel: 'Nouveau',
          providerName: 'Nouveau prestataire',
          clientEmail: 'client@example.com',
          clientFirstName: 'Awa',
          clientLastName: 'Diallo',
          beneficiaryEmail: 'other@example.com',
          beneficiaryFirstName: 'Fatou',
          beneficiaryLastName: 'Ba',
        },
      });
      h.toArray
        .mockResolvedValueOnce([
          { _id: { toString: () => 'admin-1' }, email: 'admin@example.com' },
          { _id: { toString: () => 'admin-2' } },
        ])
        .mockResolvedValueOnce([
          { _id: { toString: () => 'csm-1' }, email: 'csm@example.com' },
          { _id: { toString: () => 'csm-2' } },
        ]);
      h.booking.findById.mockResolvedValueOnce(richExisting);
      h.booking.update.mockResolvedValueOnce(richUpdated);

      await bookingService.updateBooking('booking-12345678', {
        status: BOOKING_STATUSES.FINISHED,
        providerId: PID2,
        appointmentDate: when,
        metadata: { providerName: 'Depuis payload' },
      } as never);
      expect(h.sendNotification.mock.calls.length).toBeGreaterThan(4);

      const sparseExisting = book({
        status: BOOKING_STATUSES.PENDING,
        providerId: PID,
        reservationNumber: '',
        requesterId: 'requester-1',
        serviceId: '',
        metadata: { paymentStatus: 'confirmed' },
      });
      const sparseUpdated = book({
        status: BOOKING_STATUSES.CONFIRMED,
        providerId: PID,
        reservationNumber: '',
        requesterId: '',
        serviceId: '',
        metadata: { paymentStatus: 'confirmed' },
      });
      h.sendNotification.mockClear();
      h.toArray.mockResolvedValue([]);
      h.booking.findById.mockResolvedValueOnce(sparseExisting);
      h.booking.update.mockResolvedValueOnce(sparseUpdated);
      await bookingService.updateBooking('booking-12345678', {
        status: BOOKING_STATUSES.CONFIRMED,
        providerId: '',
        appointmentDate: '',
      } as never);

      const midExisting = book({
        status: BOOKING_STATUSES.PENDING,
        providerId: PID,
        reservationNumber: 'RSV-OLD',
        serviceId: 'svc-old',
        appointmentDate: when,
        timeslot: '10:00',
        requesterId: 'requester-1',
        metadata: {
          paymentStatus: 'confirmed',
          serviceLabel: 'Label existant',
          providerName: 'Prestataire existant',
          clientFirstName: 'Moussa',
          clientLastName: 'Diop',
          beneficiaryEmail: 'ben@example.com',
          beneficiaryFirstName: 'Bin',
          beneficiaryLastName: 'Eta',
        },
      });
      const midUpdated = book({
        status: BOOKING_STATUSES.CONFIRMED,
        providerId: PID,
        reservationNumber: '',
        serviceId: 'svc-updated',
        appointmentDate: when,
        requesterId: 'requester-1',
        metadata: {
          paymentStatus: 'confirmed',
          clientEmail: 'same@example.com',
          beneficiaryEmail: 'same@example.com',
          clientFirstName: 'Seul',
        },
      });
      h.booking.findById.mockResolvedValueOnce(midExisting);
      h.booking.update.mockResolvedValueOnce(midUpdated);
      await bookingService.updateBooking('booking-12345678', {
        status: BOOKING_STATUSES.CONFIRMED,
        providerId: PID,
        metadata: { providerName: 'Depuis payload' },
      } as never);

      const dated = book({
        status: BOOKING_STATUSES.CONFIRMED,
        providerId: PID,
        reservationNumber: '',
        serviceId: 'svc-1',
        appointmentDate: when,
        requesterId: 'requester-1',
        metadata: {
          paymentStatus: 'confirmed',
          clientEmail: 'client@example.com',
          beneficiaryEmail: 'ben@example.com',
        },
      });
      h.booking.findById.mockResolvedValueOnce(
        book({
          status: BOOKING_STATUSES.PENDING,
          providerId: 'admin-draft',
          appointmentDate: when,
          metadata: { paymentStatus: 'confirmed', clientEmail: 'client@example.com' },
        }),
      );
      h.booking.update.mockResolvedValueOnce(dated);
      await bookingService.updateBooking('booking-12345678', {
        status: BOOKING_STATUSES.CONFIRMED,
        providerId: 4,
      } as never);

      h.booking.findById.mockResolvedValueOnce(
        book({
          status: BOOKING_STATUSES.PENDING,
          providerId: '',
          requesterId: 'requester-1',
          metadata: { paymentStatus: 'confirmed' },
        }),
      );
      h.booking.update.mockResolvedValueOnce(
        book({
          status: BOOKING_STATUSES.CANCELLED,
          providerId: '',
          requesterId: 'requester-1',
          metadata: { paymentStatus: 'confirmed' },
        }),
      );
      await bookingService.updateBooking('booking-12345678', {
        status: BOOKING_STATUSES.CANCELLED,
      } as never);

      h.toArray.mockRejectedValueOnce(new Error('admins')).mockResolvedValueOnce([]);
      h.booking.findById.mockResolvedValueOnce(
        book({ status: BOOKING_STATUSES.PENDING, metadata: { paymentStatus: 'confirmed' } }),
      );
      h.booking.update.mockResolvedValueOnce(
        book({ status: BOOKING_STATUSES.CONFIRMED, metadata: { paymentStatus: 'confirmed' } }),
      );
      await bookingService.updateBooking('booking-12345678', {
        status: BOOKING_STATUSES.CONFIRMED,
      } as never);

      h.toArray.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('csms'));
      h.booking.findById.mockResolvedValueOnce(
        book({ status: BOOKING_STATUSES.PENDING, metadata: { paymentStatus: 'confirmed' } }),
      );
      h.booking.update.mockResolvedValueOnce(
        book({ status: BOOKING_STATUSES.CONFIRMED, metadata: { paymentStatus: 'confirmed' } }),
      );
      await bookingService.updateBooking('booking-12345678', {
        status: BOOKING_STATUSES.CONFIRMED,
      } as never);

      h.sendNotification.mockRejectedValue(new Error('notif'));
      h.booking.findById.mockResolvedValueOnce(
        book({ status: BOOKING_STATUSES.PENDING, metadata: { paymentStatus: 'confirmed' } }),
      );
      h.booking.update.mockResolvedValueOnce(
        book({ status: BOOKING_STATUSES.CONFIRMED, metadata: { paymentStatus: 'confirmed' } }),
      );
      await expect(
        bookingService.updateBooking('booking-12345678', {
          status: BOOKING_STATUSES.CONFIRMED,
          providerId: PID2,
          appointmentDate: when,
        } as never),
      ).resolves.toMatchObject({ status: BOOKING_STATUSES.CONFIRMED });
    });
  });

  describe('updateBookingStatus', () => {
    it('accepte une transition valide et refuse les autres cas', async () => {
      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.PENDING }));
      await expect(
        bookingService.updateBookingStatus('booking-12345678', BOOKING_STATUSES.CONFIRMED),
      ).resolves.toBe(true);

      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.PENDING }));
      await expect(
        bookingService.updateBookingStatus('booking-12345678', BOOKING_STATUSES.PENDING),
      ).resolves.toBe(true);

      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.PENDING }));
      h.booking.updateStatus.mockResolvedValueOnce(false);
      await expect(
        bookingService.updateBookingStatus('booking-12345678', BOOKING_STATUSES.CONFIRMED),
      ).resolves.toBe(false);

      h.booking.findById.mockResolvedValueOnce(null);
      await expect(
        bookingService.updateBookingStatus('missing', BOOKING_STATUSES.CONFIRMED),
      ).rejects.toBeInstanceOf(ExpectedDomainError);

      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.PENDING }));
      await expect(
        bookingService.updateBookingStatus('booking-12345678', BOOKING_STATUSES.FINISHED),
      ).rejects.toThrow('Transition de statut booking invalide');

      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.DRAFT }));
      await bookingService.updateBookingStatus('booking-12345678', BOOKING_STATUSES.PENDING);

      h.booking.findById.mockRejectedValueOnce(new Error('statut'));
      await expect(
        bookingService.updateBookingStatus('booking-12345678', BOOKING_STATUSES.CONFIRMED),
      ).rejects.toThrow('statut');
      expect(h.capture).toHaveBeenCalled();
    });
  });

  describe('cancelBooking', () => {
    it('annule, refuse les statuts terminaux, et isole les échecs de notification', async () => {
      h.booking.findById.mockResolvedValueOnce(null);
      await expect(bookingService.cancelBooking('missing')).rejects.toBeInstanceOf(
        ExpectedDomainError,
      );

      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.CANCELLED }));
      await expect(bookingService.cancelBooking('booking-12345678')).rejects.toThrow(
        'déjà annulée',
      );

      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.FINISHED }));
      await expect(bookingService.cancelBooking('booking-12345678')).rejects.toThrow(
        'terminée',
      );

      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.CONFIRMED }));
      h.booking.updateStatus.mockResolvedValueOnce(false);
      await expect(bookingService.cancelBooking('booking-12345678')).rejects.toThrow(
        'annulation',
      );

      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.PENDING }));
      h.booking.updateStatus.mockResolvedValueOnce(true);
      h.booking.findById.mockResolvedValueOnce(null);
      await expect(bookingService.cancelBooking('booking-12345678')).rejects.toThrow(
        'après annulation',
      );

      const when = new Date('2026-09-03T11:00:00.000Z');
      h.toArray.mockResolvedValueOnce([{ _id: { toString: () => 'csm-1' } }]);
      h.booking.findById.mockResolvedValueOnce(
        book({ status: BOOKING_STATUSES.CONFIRMED, appointmentDate: when, timeslot: '11:00' }),
      );
      h.booking.updateStatus.mockResolvedValueOnce(true);
      h.booking.findById.mockResolvedValueOnce(
        book({
          status: BOOKING_STATUSES.CANCELLED,
          providerId: PID,
          appointmentDate: when,
          timeslot: '11:00',
          reservationNumber: 'RSV-C',
          metadata: { providerName: 'Dr', serviceLabel: 'Visite' },
        }),
      );
      await expect(bookingService.cancelBooking('booking-12345678')).resolves.toMatchObject({
        status: BOOKING_STATUSES.CANCELLED,
      });

      h.toArray.mockResolvedValueOnce([]);
      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.DRAFT }));
      h.booking.updateStatus.mockResolvedValueOnce(true);
      h.booking.findById.mockResolvedValueOnce(
        book({
          status: BOOKING_STATUSES.CANCELLED,
          reservationNumber: '',
          serviceId: '',
          providerId: PID,
          metadata: {},
        }),
      );
      await bookingService.cancelBooking('booking-12345678');

      h.toArray.mockRejectedValueOnce(new Error('csm'));
      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.PENDING }));
      h.booking.updateStatus.mockResolvedValueOnce(true);
      h.booking.findById.mockResolvedValueOnce(
        book({
          status: BOOKING_STATUSES.CANCELLED,
          appointmentDate: when,
          serviceId: 'svc-1',
        }),
      );
      await bookingService.cancelBooking('booking-12345678');

      h.sendNotification.mockRejectedValueOnce(new Error('notif'));
      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.PENDING }));
      h.booking.updateStatus.mockResolvedValueOnce(true);
      h.booking.findById.mockResolvedValueOnce(book({ status: BOOKING_STATUSES.CANCELLED }));
      await expect(bookingService.cancelBooking('booking-12345678')).resolves.toBeDefined();
      expect(h.capture).toHaveBeenCalled();
    });
  });

  describe('deleteBooking', () => {
    it('délègue au dépôt et propage l’erreur', async () => {
      h.booking.delete.mockResolvedValueOnce(true);
      await expect(bookingService.deleteBooking('booking-12345678')).resolves.toBe(true);
      h.booking.delete.mockResolvedValueOnce(false);
      await expect(bookingService.deleteBooking('booking-12345678')).resolves.toBe(false);
      h.booking.delete.mockRejectedValueOnce(new Error('delete'));
      await expect(bookingService.deleteBooking('booking-12345678')).rejects.toThrow('delete');
      expect(h.capture).toHaveBeenCalled();
    });
  });

  describe('deleteBookingCompletely', () => {
    const withPayment = () =>
      book({ metadata: { paymentIntentId: 'pi_123' } });

    it('supprime transaction, facture et paiement, ou s’arrête si la réservation manque', async () => {
      h.booking.findById.mockResolvedValueOnce(null);
      await expect(bookingService.deleteBookingCompletely('missing')).rejects.toBeInstanceOf(
        ExpectedDomainError,
      );

      h.booking.findById.mockResolvedValueOnce(book({ metadata: {} }));
      h.transactions.findOne.mockResolvedValueOnce({ id: 'tx-1' });
      h.invoices.findInvoicesWithFilters.mockResolvedValueOnce({
        data: [{ id: 'inv-1' }],
      });
      const full = await bookingService.deleteBookingCompletely('booking-12345678');
      expect(full.success).toBe(true);
      expect(full.deleted).toEqual({
        booking: true,
        transaction: true,
        invoice: true,
        stripePaymentIntent: true,
      });
      expect(h.transactions.delete).toHaveBeenCalledWith('tx-1');
      expect(h.invoices.delete).toHaveBeenCalledWith('inv-1');
      expect(h.getStripe).not.toHaveBeenCalled();

      h.booking.findById.mockResolvedValueOnce(withPayment());
      h.transactions.findOne.mockResolvedValueOnce(null);
      h.transactions.findByPaymentIntentId.mockResolvedValueOnce({ id: 'tx-pi' });
      h.stripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'succeeded' });
      const viaPi = await bookingService.deleteBookingCompletely('booking-12345678');
      expect(viaPi.deleted.transaction).toBe(true);
      expect(h.stripe.refunds.create).toHaveBeenCalled();

      h.booking.findById.mockResolvedValueOnce(withPayment());
      h.transactions.findOne.mockResolvedValueOnce(null);
      h.transactions.findByPaymentIntentId.mockResolvedValueOnce(null);
      h.invoices.findInvoicesWithFilters.mockResolvedValueOnce({ data: [undefined] });
      h.stripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'requires_capture' });
      const noTx = await bookingService.deleteBookingCompletely('booking-12345678');
      expect(noTx.deleted.transaction).toBe(false);
      expect(noTx.deleted.invoice).toBe(false);

      h.booking.findById.mockResolvedValueOnce(book());
      h.transactions.findOne.mockRejectedValueOnce(new Error('tx'));
      h.invoices.findInvoicesWithFilters.mockRejectedValueOnce(new Error('inv'));
      const swallowed = await bookingService.deleteBookingCompletely('booking-12345678');
      expect(swallowed.deleted.booking).toBe(true);
      expect(swallowed.deleted.transaction).toBe(false);
      expect(swallowed.deleted.invoice).toBe(false);
    });

    it('couvre les statuts Stripe, le remboursement raté, et l’échec de suppression', async () => {
      const cancellable = [
        'requires_payment_method',
        'requires_confirmation',
        'requires_action',
        'processing',
      ];
      for (const status of cancellable) {
        h.booking.findById.mockResolvedValueOnce(withPayment());
        h.stripe.paymentIntents.retrieve.mockResolvedValueOnce({ status });
        const result = await bookingService.deleteBookingCompletely('booking-12345678');
        expect(result.deleted.stripePaymentIntent).toBe(true);
      }
      expect(h.stripe.paymentIntents.cancel).toHaveBeenCalled();

      h.booking.findById.mockResolvedValueOnce(withPayment());
      h.stripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'canceled' });
      const already = await bookingService.deleteBookingCompletely('booking-12345678');
      expect(already.deleted.stripePaymentIntent).toBe(true);

      h.booking.findById.mockResolvedValueOnce(withPayment());
      h.stripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'unknown' });
      const ignored = await bookingService.deleteBookingCompletely('booking-12345678');
      expect(ignored.deleted.stripePaymentIntent).toBe(false);

      h.booking.findById.mockResolvedValueOnce(withPayment());
      h.stripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'succeeded' });
      h.stripe.refunds.create.mockRejectedValueOnce(new Error('refund'));
      h.stripe.paymentIntents.cancel.mockResolvedValueOnce({});
      const cancelled = await bookingService.deleteBookingCompletely('booking-12345678');
      expect(cancelled.deleted.stripePaymentIntent).toBe(true);

      h.booking.findById.mockResolvedValueOnce(withPayment());
      h.stripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'succeeded' });
      h.stripe.refunds.create.mockRejectedValueOnce(new Error('refund'));
      h.stripe.paymentIntents.cancel.mockRejectedValueOnce(new Error('cancel'));
      const neither = await bookingService.deleteBookingCompletely('booking-12345678');
      expect(neither.deleted.stripePaymentIntent).toBe(false);

      h.booking.findById.mockResolvedValueOnce(withPayment());
      h.stripe.paymentIntents.retrieve.mockRejectedValueOnce(new Error('stripe'));
      const stripeDown = await bookingService.deleteBookingCompletely('booking-12345678');
      expect(stripeDown.deleted.stripePaymentIntent).toBe(false);

      h.booking.findById.mockResolvedValueOnce(book());
      h.booking.delete.mockResolvedValueOnce(false);
      await expect(bookingService.deleteBookingCompletely('booking-12345678')).rejects.toThrow(
        'suppression de la réservation',
      );

      h.booking.findById.mockRejectedValueOnce(new Error('gone'));
      await expect(bookingService.deleteBookingCompletely('booking-12345678')).rejects.toThrow(
        'gone',
      );
      expect(h.capture).toHaveBeenCalled();
    });
  });

  describe('listes paginées', () => {
    it('applique les limites par défaut et propage les erreurs', async () => {
      const sample = pageOf([book()], 10, 20);
      h.booking.findByRequester.mockResolvedValue(sample);
      await expect(bookingService.getUserBookings('user-1')).resolves.toBe(sample);
      expect(h.booking.findByRequester).toHaveBeenLastCalledWith('user-1', {
        limit: 50,
        page: 1,
        offset: 0,
      });
      await bookingService.getUserBookings('user-1', { limit: 10, offset: 20 });
      expect(h.booking.findByRequester).toHaveBeenLastCalledWith('user-1', {
        limit: 10,
        page: 3,
        offset: 20,
      });
      await bookingService.getUserBookings('user-1', { limit: 0, offset: 0 });
      expect(h.booking.findByRequester).toHaveBeenLastCalledWith('user-1', {
        limit: 50,
        page: 1,
        offset: 0,
      });
      h.booking.findByRequester.mockRejectedValueOnce(new Error('user'));
      await expect(bookingService.getUserBookings('user-1')).rejects.toThrow('user');

      h.booking.findByProvider.mockResolvedValue(sample);
      await bookingService.getProviderBookings(PID);
      await bookingService.getProviderBookings(PID, { limit: 10, offset: 20 });
      await bookingService.getProviderBookings(PID, { limit: 0, offset: 0 });
      expect(h.booking.findByProvider).toHaveBeenLastCalledWith(PID, {
        limit: 50,
        page: 1,
        offset: 0,
      });
      h.booking.findByProvider.mockRejectedValueOnce(new Error('provider'));
      await expect(bookingService.getProviderBookings(PID)).rejects.toThrow('provider');

      h.booking.findUpcoming.mockResolvedValue(sample);
      await bookingService.getUpcomingBookings();
      await bookingService.getUpcomingBookings({ limit: 10, offset: 20 });
      await bookingService.getUpcomingBookings({ limit: 0, offset: 0 });
      expect(h.booking.findUpcoming).toHaveBeenLastCalledWith({
        limit: 50,
        page: 1,
        offset: 0,
      });
      h.booking.findUpcoming.mockRejectedValueOnce(new Error('upcoming'));
      await expect(bookingService.getUpcomingBookings()).rejects.toThrow('upcoming');
      expect(h.capture).toHaveBeenCalled();
    });
  });

  describe('validateStep', () => {
    const ready = (metadata: Record<string, unknown>, status = BOOKING_STATUSES.PENDING) =>
      book({ metadata, status });

    async function validate(metadata: Record<string, unknown>, step: number, by?: string) {
      h.booking.findById.mockResolvedValueOnce(ready(metadata));
      if (by === undefined) {
        return bookingService.validateStep('booking-12345678', step);
      }
      return bookingService.validateStep('booking-12345678', step, by);
    }

    it('refuse une étape incohérente et l’absence de réservation', async () => {
      h.booking.findById.mockResolvedValueOnce(null);
      await expect(bookingService.validateStep('missing', 1)).rejects.toBeInstanceOf(
        ExpectedDomainError,
      );

      await expect(
        validate({ progressHistory: [{ step: 4, completed: true }] }, 2),
      ).rejects.toThrow('déjà complétée');

      await expect(
        validate({ progressHistory: [{ step: 9, completed: true }] }, 8),
      ).rejects.toThrow('Étape 8');

      await expect(
        validate({ currentStep: 1, progressHistory: [{ step: 1, completed: true }] }, 1),
      ).rejects.toThrow('étape suivante');

      await expect(
        validate({ currentStep: 2, progressHistory: [{ step: 1, completed: true }] }, 1),
      ).rejects.toThrow('déjà complétée');

      await expect(validate({ currentStep: 3, progressHistory: [] }, 3)).rejects.toThrow(
        'Étapes manquantes',
      );

      await expect(
        validate({ currentStep: 4, progressHistory: [{ step: 1, completed: true }] }, 2),
      ).rejects.toThrow('déjà passée');

      await expect(
        validate(
          {
            currentStep: 1,
            progressHistory: [
              { step: 1, completed: true },
              { step: 2, completed: true },
            ],
          },
          3,
        ),
      ).rejects.toThrow('ne peut pas être validée directement');
    });

    it('valide les étapes 1, 2 et 4 et calcule le montant', async () => {
      const history = [
        null,
        1,
        'x',
        { step: 'non', completed: true },
        { completed: true },
        { step: 1, completed: false },
        { step: 2, completed: true },
      ];
      const advanced = await validate(
        {
          currentStep: 3,
          progressHistory: history,
          basePrice: 100,
          additionalOptions: [
            null,
            'x',
            { price: true },
            { price: 10 },
            { price: '2.5' },
            {},
          ],
          discountAmount: 5,
        },
        3,
      );
      expect(advanced).toBeDefined();

      const stepOne = await validate(
        {
          currentStep: 1,
          basePrice: '1234,50',
          optionsPrice: 2,
          discountAmount: '3,5',
        },
        1,
        'staff',
      );
      const meta = (stepOne as { metadata?: Record<string, unknown> }).metadata;
      expect(meta?.['lastValidatedBy']).toBe('staff');
      expect(meta?.['totalAmount']).toBeCloseTo(1233);

      await validate({ currentStep: 0, servicePrice: 20, optionsPrice: '8,5' }, 1);
      await validate({ currentStep: 1, servicePrice: '15,5', discountAmount: 1 }, 1);
      await validate({ currentStep: 1, basePrice: -10, optionsPrice: -3 }, 1);
      await validate({ currentStep: 1, additionalOptions: 'pas-json', optionsPrice: 4 }, 1);
      await validate({ currentStep: 1, additionalOptions: { price: 3 }, optionsPrice: '8,5' }, 1);
      await validate({ currentStep: 1, additionalOptions: [] }, 1);
      await validate({ currentStep: 1, progressHistory: 'nope' }, 1);
      await validate({}, 1);

      const previousDone = [
        { step: 1, completed: true },
        { step: 2, completed: true },
        { step: 3, completed: true },
      ];
      h.booking.findById.mockResolvedValueOnce(
        book({
          status: BOOKING_STATUSES.DRAFT,
          metadata: { currentStep: 3, progressHistory: previousDone },
        }),
      );
      await bookingService.validateStep('booking-12345678', 4);
      const draftPayload = h.booking.update.mock.calls.at(-1)?.[1] as {
        status?: string;
        metadata?: Record<string, unknown>;
      };
      expect(draftPayload.status).toBe(BOOKING_STATUSES.PENDING);
      expect(draftPayload.metadata?.['isDraft']).toBe(false);

      h.booking.findById.mockResolvedValueOnce(
        book({
          status: BOOKING_STATUSES.CONFIRMED,
          metadata: { currentStep: 4, progressHistory: previousDone },
        }),
      );
      await bookingService.validateStep('booking-12345678', 4);
      const keptPayload = h.booking.update.mock.calls.at(-1)?.[1] as {
        status?: string;
        metadata?: Record<string, unknown>;
      };
      expect(keptPayload.status).toBeUndefined();
      expect(keptPayload.metadata?.['isDraft']).toBe(false);

      await validate(
        {
          currentStep: 1,
          progressHistory: [{ step: 1, completed: true }],
        },
        2,
      );
    });

    it('génère ou réutilise le lien de paiement à l’étape 3', async () => {
      const past = [
        { step: 1, completed: true },
        { step: 2, completed: true },
      ];

      h.booking.findById.mockResolvedValueOnce(
        ready({
          currentStep: 3,
          progressHistory: past,
          paymentUrl: 'https://pay.example/old',
          checkoutSessionId: 'cs_old',
          paymentStatus: 'confirmed',
        }),
      );
      const reused = await bookingService.validateStep('booking-12345678', 3, 'ops');
      expect(h.createCheckoutSession).not.toHaveBeenCalled();
      expect(
        (reused as { metadata?: Record<string, unknown> }).metadata?.['paymentPending'],
      ).toBe(false);

      const names: Array<Record<string, unknown>> = [
        { clientFirstName: 'Awa', clientLastName: 'Diallo' },
        { clientFirstName: 'Awa' },
        { clientLastName: 'Diallo' },
        {},
      ];
      for (const name of names) {
        h.booking.findById.mockResolvedValueOnce(
          ready({
            currentStep: 2,
            progressHistory: past,
            clientEmail: 'a@b.c',
            totalAmount: name['clientFirstName'] ? 42 : '1 250,50 EUR',
            serviceLabel: 'Soin',
            ...name,
          }),
        );
        await bookingService.validateStep('booking-12345678', 3);
      }
      expect(h.createCheckoutSession).toHaveBeenCalled();
      expect(h.sendPaymentLinkEmail).toHaveBeenCalled();

      h.sendPaymentLinkEmail.mockResolvedValueOnce(false);
      h.booking.findById.mockResolvedValueOnce(
        ready({
          currentStep: 2,
          progressHistory: past,
          clientEmail: 'a@b.c',
          totalAmount: 10,
        }),
      );
      await bookingService.validateStep('booking-12345678', 3);

      h.booking.findById.mockResolvedValueOnce(
        ready({ currentStep: 2, progressHistory: past, totalAmount: 10 }),
      );
      await bookingService.validateStep('booking-12345678', 3);

      h.booking.findById.mockResolvedValueOnce(
        ready({
          currentStep: 2,
          progressHistory: past,
          clientEmail: 'a@b.c',
          totalAmount: { bad: true },
        }),
      );
      await bookingService.validateStep('booking-12345678', 3);

      h.booking.findById.mockResolvedValueOnce(
        ready({
          currentStep: 2,
          progressHistory: past,
          clientEmail: 'a@b.c',
          totalAmount: 0,
          currency: 'USD',
        }),
      );
      await bookingService.validateStep('booking-12345678', 3);

      for (const failure of [
        new Error('Stripe down'),
        new Error('missing STRIPE_SECRET_KEY'),
        'texte',
        { message: 'objet' },
      ]) {
        h.createCheckoutSession.mockRejectedValueOnce(failure);
        h.booking.findById.mockResolvedValueOnce(
          ready({
            currentStep: 2,
            progressHistory: past,
            clientEmail: 'a@b.c',
            totalAmount: 15,
          }),
        );
        await expect(bookingService.validateStep('booking-12345678', 3)).resolves.toBeDefined();
      }
    });

    it('relit ou réessaie si la mise à jour renvoie null, et classe les erreurs', async () => {
      h.booking.findById.mockResolvedValueOnce(ready({ currentStep: 1 }));
      h.booking.update.mockResolvedValueOnce(null);
      h.booking.findById.mockResolvedValueOnce(
        book({ metadata: { currentStep: 1 } }),
      );
      await expect(bookingService.validateStep('booking-12345678', 1)).resolves.toMatchObject({
        metadata: { currentStep: 1 },
      });

      h.booking.findById.mockResolvedValueOnce(ready({ currentStep: 1 }));
      h.booking.update.mockResolvedValueOnce(null);
      h.booking.findById.mockResolvedValueOnce(book({ metadata: { currentStep: 0 } }));
      h.booking.update.mockResolvedValueOnce(book({ metadata: { currentStep: 1 } }));
      await expect(bookingService.validateStep('booking-12345678', 1)).resolves.toBeDefined();

      h.booking.findById.mockResolvedValueOnce(ready({ currentStep: 1 }));
      h.booking.update.mockResolvedValueOnce(null);
      h.booking.findById.mockResolvedValueOnce(null);
      await expect(bookingService.validateStep('booking-12345678', 1)).rejects.toThrow(
        'mise à jour',
      );

      h.booking.findById.mockResolvedValueOnce(ready({ currentStep: 1 }));
      h.booking.update.mockResolvedValueOnce(null);
      h.booking.findById.mockResolvedValueOnce(book({ metadata: {} }));
      h.booking.update.mockResolvedValueOnce(null);
      await expect(bookingService.validateStep('booking-12345678', 1)).rejects.toThrow(
        'mise à jour',
      );

      const failures: unknown[] = [
        new Error('db'),
        'chaine',
        { message: 'obj', stack: 'st', name: 'Nm' },
        { error: 'only' },
        { message: '', error: '' },
        { foo: 1 },
        12,
        null,
      ];
      for (const failure of failures) {
        h.booking.findById.mockRejectedValueOnce(failure);
        await expect(bookingService.validateStep('booking-12345678', 1)).rejects.toBe(failure);
      }
      expect(h.capture).toHaveBeenCalled();
    });
  });
});
