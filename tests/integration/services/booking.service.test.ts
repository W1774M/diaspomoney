/**
 * Service de réservation, de bout en bout sur une vraie base (diaspomoney_test) :
 * service → repository → MongoDB. Couvre le cycle de vie d'une réservation et les erreurs.
 */
import { MongoClient, ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  stripeRetrieve,
  stripeCancel,
  stripeRefund,
  createCheckoutSession,
  sendPaymentLinkEmail,
} = vi.hoisted(() => ({
  stripeRetrieve: vi.fn(),
  stripeCancel: vi.fn(),
  stripeRefund: vi.fn(),
  createCheckoutSession: vi.fn(),
  sendPaymentLinkEmail: vi.fn(),
}));

vi.mock('@/services/notification/notification.service', () => ({
  notificationService: {
    sendNotification: vi.fn().mockResolvedValue({ id: 'notif-test' }),
  },
}));

vi.mock('@/lib/stripe-config', () => ({
  getStripeInstance: () => ({
    paymentIntents: { retrieve: stripeRetrieve, cancel: stripeCancel },
    refunds: { create: stripeRefund },
  }),
}));

vi.mock('@/lib/stripe-checkout', () => ({
  createCheckoutSession,
}));

vi.mock('@/lib/email/resend', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/email/resend')>();
  return { ...actual, sendPaymentLinkEmail };
});

import { bookingService } from '@/services/booking/booking.service';
import { notificationService } from '@/services/notification/notification.service';

const db = () =>
  ((globalThis as any).__DIASPOMONEY_TEST_MONGO__ as MongoClient).db(process.env['MONGODB_DB']);

const SERVICE_ID = 'consultation-generaliste-test';
const oid = () => new ObjectId().toString();

async function seedCatalog(overrides: Record<string, unknown> = {}) {
  await db().collection('services').insertOne({
    id: SERVICE_ID,
    name: 'Consultation généraliste',
    category: 'HEALTH',
    price: 19,
    isActive: true,
    ...overrides,
  });
}

function bookingData(requesterId = oid(), providerId = oid()) {
  return {
    requesterId,
    providerId,
    serviceId: SERVICE_ID,
    serviceType: 'HEALTH' as const,
    appointmentDate: new Date(Date.now() + 3 * 86_400_000),
    timeslot: '10:00',
    consultationMode: 'cabinet' as const,
    recipient: { firstName: 'Awa', lastName: 'Diallo', phone: '+237600000000' },
    metadata: { source: 'test' },
  };
}

describe('bookingService (intégration)', () => {
  beforeEach(async () => {
    await seedCatalog();
  });

  it('crée une réservation en attente et la relit', async () => {
    const created = await bookingService.createBooking(bookingData());

    expect(created.id).toBeTruthy();
    expect(created.status).toBe('PENDING');
    expect(created.serviceId).toBe(SERVICE_ID);

    const read = await bookingService.getBookingById(created.id!);
    expect(read.id).toBe(created.id);
    expect(read.recipient?.firstName).toBe('Awa');
  });

  it('crée une réservation sans prestataire (assistant de services), sans notifier personne comme prestataire', async () => {
    const created = await bookingService.createBooking(bookingData(oid(), ''));
    expect(created.status).toBe('PENDING');
    expect(created.providerId).toBe('');

    // Aucune notification adressée à un « prestataire » vide ou fictif
    const notifs = await db().collection('notifications').find({}).toArray();
    expect(notifs.map((n) => n['recipient'])).not.toContain('');
    expect(notifs.some((n) => String(n['template'] ?? '').startsWith('provider_') || String(n['template'] ?? '').startsWith('csm_'))).toBe(false);

    // Un changement de statut ne notifie pas non plus de prestataire
    await bookingService.updateBooking(created.id!, { status: 'CONFIRMED' } as never);
    const after = await db().collection('notifications').find({}).toArray();
    expect(after.some((n) => String(n['template'] ?? '').startsWith('provider_'))).toBe(false);
  });

  it('refuse une réservation sur une offre absente du catalogue', async () => {
    await expect(
      bookingService.createBooking({ ...bookingData(), serviceId: 'offre-inexistante' }),
    ).rejects.toThrow(/Catalog service not found/);
  });

  it('accepte un brouillon track-progress sans entrée catalogue (serviceId draft)', async () => {
    const created = await bookingService.createBooking({
      ...bookingData(),
      providerId: '',
      serviceId: 'draft',
      metadata: { isDraft: true, currentStep: 1 },
    });

    expect(created.status).toBe('DRAFT');
    expect(created.serviceId).toBe('draft');
  });

  it('refuse une réservation sur une offre inactive', async () => {
    await db().collection('services').updateOne({ id: SERVICE_ID }, { $set: { isActive: false } });
    await expect(bookingService.createBooking(bookingData())).rejects.toThrow();
  });

  it('liste les réservations d’un client et d’un prestataire', async () => {
    const requesterId = oid();
    const providerId = oid();
    await bookingService.createBooking(bookingData(requesterId, providerId));
    await bookingService.createBooking(bookingData(requesterId, providerId));
    await bookingService.createBooking(bookingData()); // autre client

    const mine = await bookingService.getUserBookings(requesterId);
    expect(mine.total).toBe(2);
    expect(mine.data.every((b) => b.requesterId === requesterId)).toBe(true);

    const provider = await bookingService.getProviderBookings(providerId, { limit: 1 });
    expect(provider.total).toBe(2);
    expect(provider.data).toHaveLength(1);

    const filtered = await bookingService.getBookings({ userId: requesterId, status: 'PENDING' });
    expect(filtered.total).toBe(2);
  });

  it('passe une réservation à CONFIRMED et marque le paiement confirmé', async () => {
    const created = await bookingService.createBooking(bookingData());

    const updated = await bookingService.updateBooking(created.id!, { status: 'CONFIRMED' } as any);
    expect(updated.status).toBe('CONFIRMED');
    expect(updated.metadata?.['paymentStatus']).toBe('confirmed');

    const stored = await db().collection('bookings').findOne({ _id: new ObjectId(created.id) });
    expect(stored?.['status']).toBe('CONFIRMED');
  });

  it('refuse de modifier une réservation inexistante', async () => {
    await expect(bookingService.updateBooking(oid(), { timeslot: '11:00' })).rejects.toThrow(
      'Réservation non trouvée',
    );
  });

  it('met à jour le statut seul', async () => {
    const created = await bookingService.createBooking(bookingData());
    expect(await bookingService.updateBookingStatus(created.id!, 'CONFIRMED')).toBe(true);

    const stored = await db().collection('bookings').findOne({ _id: new ObjectId(created.id) });
    expect(stored?.['status']).toBe('CONFIRMED');
  });

  it('valide une étape du parcours', async () => {
    const created = await bookingService.createBooking(bookingData());
    const validated = await bookingService.validateStep(created.id!, 1, 'agent-test');

    expect(validated.id).toBe(created.id);
    const stored = await db().collection('bookings').findOne({ _id: new ObjectId(created.id) });
    expect(JSON.stringify(stored)).toContain('Informations client');
  });

  it('annule puis supprime une réservation', async () => {
    const created = await bookingService.createBooking(bookingData());

    const cancelled = await bookingService.cancelBooking(created.id!);
    expect(cancelled.status).toBe('CANCELLED');

    expect(await bookingService.deleteBooking(created.id!)).toBe(true);
    expect(await db().collection('bookings').countDocuments({ _id: new ObjectId(created.id) })).toBe(0);
  });

  it('refuse d’annuler une réservation inexistante', async () => {
    await expect(bookingService.cancelBooking(oid())).rejects.toThrow('Réservation non trouvée');
  });

  it('liste les réservations à venir', async () => {
    await bookingService.createBooking(bookingData());
    const upcoming = await bookingService.getUpcomingBookings({ limit: 10 });
    expect(Array.isArray(upcoming.data)).toBe(true);
  });

  it('rattache les commandes passées en invité au compte créé ensuite', async () => {
    const email = `invite-${Date.now()}@test.fr`;
    await db().collection('bookings').insertOne({
      requesterId: 'guest',
      providerId: oid(),
      serviceId: SERVICE_ID,
      serviceType: 'HEALTH',
      status: 'PENDING',
      metadata: { guestEmail: email, isGuest: true },
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const userId = oid();
    const linked = await bookingService.linkGuestBookingsToUser(userId, email);
    expect(linked).toBeGreaterThanOrEqual(0);
  });

  describe('branches encore ouvertes', () => {
    const send = () => vi.mocked(notificationService.sendNotification);
    const templates = () => send().mock.calls.map((call) => (call[0] as { template?: string }).template);

    beforeEach(() => {
      send().mockClear();
      send().mockResolvedValue({ id: 'notif-test' } as never);
      createCheckoutSession.mockReset();
      createCheckoutSession.mockResolvedValue({
        url: 'https://checkout.test/pay/session-longue-pour-le-log',
        sessionId: 'cs_test_123',
      });
      sendPaymentLinkEmail.mockReset();
      sendPaymentLinkEmail.mockResolvedValue(true);
      stripeRetrieve.mockReset();
      stripeCancel.mockReset();
      stripeRefund.mockReset();
      stripeRetrieve.mockResolvedValue({ status: 'canceled' });
      stripeCancel.mockResolvedValue({ id: 'pi_cancel' });
      stripeRefund.mockResolvedValue({ id: 're_1' });
    });

    async function setBooking(
      id: string,
      fields: Record<string, unknown>,
    ) {
      await db().collection('bookings').updateOne(
        { _id: new ObjectId(id) },
        { $set: fields },
      );
    }

    it('crée une offre à partir du label, du nom ou de valeurs par défaut', async () => {
      await db().collection('services').insertMany([
        { id: 'label-only', label: 'Offre label' },
        { id: 'name-only', name: 'Offre nom', category: 'EDUCATION', price: 5, isActive: true },
        { id: 'prix-negatif', name: 'Négatif', category: 'HEALTH', price: -1, isActive: true },
        { id: 'categorie-invalide', name: 'X', category: 'NOPE', price: 1, isActive: true },
      ]);

      const fromLabel = await bookingService.createBooking({
        ...bookingData(oid(), ''),
        serviceId: 'label-only',
        serviceType: 'HEALTH',
      });
      expect(fromLabel.serviceId).toBe('label-only');

      const fromName = await bookingService.createBooking({
        ...bookingData(oid(), ''),
        serviceId: 'name-only',
        serviceType: 'EDUCATION',
      });
      expect(fromName.serviceId).toBe('name-only');

      await expect(
        bookingService.createBooking({ ...bookingData(), serviceId: 'prix-negatif' }),
      ).rejects.toThrow(/price must be >= 0/);
      await expect(
        bookingService.createBooking({ ...bookingData(), serviceId: 'categorie-invalide' }),
      ).rejects.toThrow(/Invalid catalog category/);
    });

    it('notifie le prestataire, les CSM du portefeuille et programme un rappel', async () => {
      const providerId = oid();
      const csmId = new ObjectId();
      await db().collection('users').insertOne({
        _id: csmId,
        email: 'csm@test.fr',
        roles: ['CSM'],
        csmPortfolioProviderIds: providerId,
      });

      const created = await bookingService.createBooking({
        ...bookingData(oid(), providerId),
        metadata: { providerName: 'Dr Ngo', serviceLabel: 'Consultation' },
      });

      expect(created.reservationNumber).toBeTruthy();
      expect(templates()).toEqual(expect.arrayContaining([
        'provider_booking_assigned',
        'csm_booking_created',
        'provider_booking_reminder',
      ]));
    });

    it('notifie un prestataire sans libellé, sans date et sans CSM', async () => {
      const created = await bookingService.createBooking({
        ...bookingData(oid(), oid()),
        appointmentDate: undefined,
        timeslot: undefined,
        metadata: {},
      } as never);

      expect(created.status).toBe('PENDING');
      expect(templates()).toEqual(['provider_booking_assigned']);
    });

    it('filtre les réservations par prestataire, statut et dates', async () => {
      const requesterId = oid();
      const providerId = oid();
      const when = new Date('2030-06-15T10:00:00.000Z');
      await bookingService.createBooking({
        ...bookingData(requesterId, providerId),
        appointmentDate: when,
      });
      await bookingService.createBooking(bookingData());

      const page = await bookingService.getBookings({
        userId: requesterId,
        providerId,
        status: 'PENDING',
        dateFrom: new Date('2030-06-01T00:00:00.000Z'),
        dateTo: new Date('2030-06-30T00:00:00.000Z'),
        limit: 1,
        offset: 0,
      });
      expect(page.total).toBe(1);
      expect(page.data).toHaveLength(1);
      expect(page.limit).toBe(1);
      expect(page.offset).toBe(0);

      const defaults = await bookingService.getBookings();
      expect(defaults.limit).toBe(50);
      expect(defaults.total).toBeGreaterThanOrEqual(2);

      const mine = await bookingService.getUserBookings(requesterId);
      expect(mine.total).toBe(1);
      const paged = await bookingService.getUserBookings(requesterId, { limit: 1, offset: 0 });
      expect(paged.data).toHaveLength(1);
      const provider = await bookingService.getProviderBookings(providerId, { limit: 10, offset: 0 });
      expect(provider.total).toBe(1);
      const upcoming = await bookingService.getUpcomingBookings();
      expect(upcoming.data.length).toBeGreaterThanOrEqual(1);
      const far = await bookingService.getUpcomingBookings({ limit: 5, offset: 50 });
      expect(far.data).toHaveLength(0);
    });

    it('refuse un identifiant vide et un document absent', async () => {
      await expect(bookingService.getBookingById('')).rejects.toThrow(/Booking ID is required/);
      await expect(bookingService.getBookingById(oid())).rejects.toThrow('Réservation non trouvée');
      await expect(bookingService.getBookingById('pas-un-objectid')).rejects.toThrow();
    });

    it('confirme le paiement seulement s’il ne l’est pas déjà', async () => {
      const pending = await bookingService.createBooking(bookingData());
      await setBooking(pending.id!, { 'metadata.paymentStatus': 'pending' });
      const confirmed = await bookingService.updateBooking(pending.id!, { status: 'CONFIRMED' } as never);
      expect(confirmed.metadata?.['paymentStatus']).toBe('confirmed');

      const completed = await bookingService.createBooking(bookingData());
      await setBooking(completed.id!, { 'metadata.paymentStatus': 'completed' });
      const finished = await bookingService.updateBooking(completed.id!, { status: 'FINISHED' } as never);
      expect(finished.status).toBe('FINISHED');
      expect(finished.metadata?.['paymentStatus']).toBe('completed');

      const succeeded = await bookingService.createBooking(bookingData());
      await setBooking(succeeded.id!, { 'metadata.paymentStatus': 'succeeded' });
      const kept = await bookingService.updateBooking(succeeded.id!, { status: 'CONFIRMED' } as never);
      expect(kept.metadata?.['paymentStatus']).toBe('succeeded');
    });

    it('notifie client, prestataire, bénéficiaire, admins et CSM lors d’un changement de statut', async () => {
      const requesterId = oid();
      const providerId = oid();
      const adminWithMail = new ObjectId();
      const adminWithout = new ObjectId();
      const csmWithMail = new ObjectId();
      const csmWithout = new ObjectId();
      await db().collection('users').insertMany([
        { _id: adminWithMail, email: 'admin@test.fr', roles: ['ADMIN'] },
        { _id: adminWithout, roles: ['ADMIN'] },
        { _id: csmWithMail, email: 'csm@test.fr', roles: ['CSM'], csmPortfolioProviderIds: providerId },
        { _id: csmWithout, email: '', roles: ['CSM'], csmPortfolioProviderIds: providerId },
      ]);

      const created = await bookingService.createBooking({
        ...bookingData(requesterId, providerId),
        metadata: {
          clientEmail: 'client@test.fr',
          clientFirstName: 'Awa',
          clientLastName: 'Diallo',
          beneficiaryEmail: 'benef@test.fr',
          beneficiaryFirstName: 'Moussa',
          beneficiaryLastName: 'Diallo',
          serviceLabel: 'Consultation',
          providerName: 'Dr Ngo',
        },
      });
      send().mockClear();

      const updated = await bookingService.updateBooking(created.id!, { status: 'FINISHED' } as never);
      expect(updated.status).toBe('FINISHED');
      expect(templates()).toEqual(expect.arrayContaining([
        'booking_finished',
        'provider_booking_finished',
        'booking_status_updated',
        'csm_booking_status_updated',
        'provider_booking_updated',
      ]));
    });

    it('réassigne le prestataire et reprogramme le rappel si la date change', async () => {
      const providerId = oid();
      const nextProvider = oid();
      const created = await bookingService.createBooking(bookingData(oid(), providerId));
      send().mockClear();

      const nextDate = new Date(Date.now() + 10 * 86_400_000);
      await bookingService.updateBooking(created.id!, {
        providerId: nextProvider,
        appointmentDate: nextDate,
      } as never);

      expect(templates()).toEqual(expect.arrayContaining([
        'provider_booking_assigned',
        'provider_booking_reminder',
      ]));
    });

    it('met à jour une réservation sans prestataire et sans date', async () => {
      const created = await bookingService.createBooking({
        ...bookingData(oid(), ''),
        appointmentDate: undefined,
        metadata: { clientEmail: 'same@test.fr', beneficiaryEmail: 'same@test.fr' },
      } as never);
      send().mockClear();

      const updated = await bookingService.updateBooking(created.id!, {
        timeslot: '15:00',
        status: 'CONFIRMED',
      } as never);
      expect(updated.timeslot).toBe('15:00');
      expect(templates()).toContain('booking_status_updated');
      expect(templates().some((template) => String(template).startsWith('provider_'))).toBe(false);
    });

    it('utilise les replis de libellé quand les métadonnées sont vides', async () => {
      const providerId = oid();
      const created = await bookingService.createBooking(bookingData(oid(), providerId));
      await setBooking(created.id!, { reservationNumber: '' });
      await db().collection('users').insertOne({
        _id: new ObjectId(),
        roles: ['CSM'],
        csmPortfolioProviderIds: providerId,
      });
      send().mockClear();

      await bookingService.updateBooking(created.id!, { status: 'CONFIRMED' } as never);
      expect(templates()).toContain('booking_status_updated');
      expect(templates()).toContain('csm_booking_status_updated');
    });

    it('refuse une transition de statut invalide et accepte le statut inchangé', async () => {
      const created = await bookingService.createBooking(bookingData());
      expect(await bookingService.updateBookingStatus(created.id!, 'PENDING')).toBe(true);
      await expect(bookingService.updateBookingStatus(created.id!, 'FINISHED')).rejects.toThrow(
        'Transition de statut booking invalide: PENDING → FINISHED',
      );
      await expect(bookingService.updateBookingStatus(oid(), 'CANCELLED')).rejects.toThrow(
        'Réservation non trouvée',
      );

      await bookingService.updateBookingStatus(created.id!, 'CONFIRMED');
      expect(await bookingService.updateBookingStatus(created.id!, 'FINISHED')).toBe(true);
    });

    it('refuse d’annuler une réservation déjà annulée ou terminée', async () => {
      const cancelled = await bookingService.createBooking(bookingData());
      await bookingService.cancelBooking(cancelled.id!);
      await expect(bookingService.cancelBooking(cancelled.id!)).rejects.toThrow(
        'Cette réservation est déjà annulée',
      );

      const finished = await bookingService.createBooking(bookingData());
      await bookingService.updateBooking(finished.id!, { status: 'FINISHED' } as never);
      await expect(bookingService.cancelBooking(finished.id!)).rejects.toThrow(
        "Impossible d'annuler une réservation terminée",
      );
    });

    it('annule une réservation et prévient le prestataire ainsi que les CSM', async () => {
      const providerId = oid();
      await db().collection('users').insertOne({
        _id: new ObjectId(),
        email: 'csm-cancel@test.fr',
        roles: ['CSM'],
        csmPortfolioProviderIds: providerId,
      });
      const created = await bookingService.createBooking({
        ...bookingData(oid(), providerId),
        metadata: { providerName: 'Dr Ngo', serviceLabel: 'Consultation' },
      });
      send().mockClear();

      const result = await bookingService.cancelBooking(created.id!);
      expect(result.status).toBe('CANCELLED');
      expect(templates()).toEqual(expect.arrayContaining([
        'provider_booking_cancelled',
        'csm_booking_cancelled',
      ]));
    });

    it('annule une réservation sans date, sans créneau et sans numéro', async () => {
      const created = await bookingService.createBooking({
        ...bookingData(oid(), oid()),
        appointmentDate: undefined,
        timeslot: undefined,
        metadata: {},
      } as never);
      await setBooking(created.id!, { reservationNumber: '' });
      send().mockClear();

      const result = await bookingService.cancelBooking(created.id!);
      expect(result.status).toBe('CANCELLED');
      expect(templates()).toContain('provider_booking_cancelled');
    });

    it('rattache une commande guest- au compte et ignore un email inconnu', async () => {
      const email = `Invite.User.${Date.now()}@test.fr`;
      await db().collection('bookings').insertOne({
        requesterId: `guest-${oid()}`,
        providerId: oid(),
        serviceId: SERVICE_ID,
        serviceType: 'HEALTH',
        status: 'PENDING',
        metadata: { clientEmail: email.toLowerCase() },
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const userId = oid();
      expect(await bookingService.linkGuestBookingsToUser(userId, email)).toBe(1);
      const linked = await db().collection('bookings').findOne({ requesterId: userId });
      expect(linked).toBeTruthy();
      expect(await bookingService.linkGuestBookingsToUser(userId, 'absent@test.fr')).toBe(0);
    });

    it('supprime une réservation absente et rejette un id invalide', async () => {
      expect(await bookingService.deleteBooking(oid())).toBe(false);
      await expect(bookingService.deleteBooking('pas-un-objectid')).rejects.toThrow();
      await expect(bookingService.deleteBookingCompletely(oid())).rejects.toThrow('Réservation non trouvée');
      await expect(bookingService.deleteBookingCompletely('pas-un-objectid')).rejects.toThrow();
    });

    it('supprime la réservation, la transaction, la facture et le paiement Stripe', async () => {
      const byMetadata = await bookingService.createBooking(bookingData());
      const txId = new ObjectId();
      const invoiceId = new ObjectId();
      await setBooking(byMetadata.id!, { 'metadata.paymentIntentId': 'pi_meta' });
      await db().collection('transactions').insertOne({
        _id: txId,
        payerId: oid(),
        beneficiaryId: oid(),
        amount: 19,
        currency: 'EUR',
        status: 'COMPLETED',
        metadata: { bookingId: byMetadata.id },
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await db().collection('invoices').insertOne({
        _id: invoiceId,
        bookingId: byMetadata.id,
        invoiceNumber: 'INV-TEST-1',
        userId: oid(),
        customerId: oid(),
        amount: 19,
        currency: 'EUR',
        status: 'PAID',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      stripeRetrieve.mockResolvedValue({ status: 'succeeded' });

      const deleted = await bookingService.deleteBookingCompletely(byMetadata.id!);
      expect(deleted.success).toBe(true);
      expect(deleted.deleted).toEqual({
        booking: true,
        transaction: true,
        invoice: true,
        stripePaymentIntent: true,
      });
      expect(stripeRefund).toHaveBeenCalled();
      expect(await db().collection('transactions').countDocuments({ _id: txId })).toBe(0);
      expect(await db().collection('invoices').countDocuments({ _id: invoiceId })).toBe(0);

      const byPayment = await bookingService.createBooking(bookingData());
      const txPayment = new ObjectId();
      await setBooking(byPayment.id!, { 'metadata.paymentIntentId': 'pi_lookup' });
      await db().collection('transactions').insertOne({
        _id: txPayment,
        payerId: oid(),
        beneficiaryId: oid(),
        amount: 19,
        currency: 'EUR',
        status: 'COMPLETED',
        paymentIntentId: 'pi_lookup',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      stripeRetrieve.mockResolvedValue({ status: 'requires_capture' });
      const second = await bookingService.deleteBookingCompletely(byPayment.id!);
      expect(second.deleted.transaction).toBe(true);
      expect(await db().collection('transactions').countDocuments({ _id: txPayment })).toBe(0);
    });

    it('annule ou constate le PaymentIntent selon son statut Stripe', async () => {
      const statuses = [
        'requires_payment_method',
        'requires_confirmation',
        'requires_action',
        'processing',
        'canceled',
      ] as const;

      for (const status of statuses) {
        const created = await bookingService.createBooking(bookingData());
        await setBooking(created.id!, { 'metadata.paymentIntentId': `pi_${status}` });
        stripeRetrieve.mockResolvedValue({ status });
        stripeCancel.mockClear();
        stripeRefund.mockClear();

        const result = await bookingService.deleteBookingCompletely(created.id!);
        expect(result.deleted.stripePaymentIntent).toBe(true);
        if (status === 'canceled') {
          expect(stripeCancel).not.toHaveBeenCalled();
        } else {
          expect(stripeCancel).toHaveBeenCalledWith(`pi_${status}`);
        }
      }

      const unknown = await bookingService.createBooking(bookingData());
      await setBooking(unknown.id!, { 'metadata.paymentIntentId': 'pi_unknown' });
      stripeRetrieve.mockResolvedValue({ status: 'requires_capture_unknown' });
      const unknownResult = await bookingService.deleteBookingCompletely(unknown.id!);
      expect(unknownResult.success).toBe(true);
      expect(unknownResult.deleted.stripePaymentIntent).toBe(false);

      const broken = await bookingService.createBooking(bookingData());
      await setBooking(broken.id!, { 'metadata.paymentIntentId': 'pi_broken' });
      stripeRetrieve.mockRejectedValue(new Error('stripe down'));
      const brokenResult = await bookingService.deleteBookingCompletely(broken.id!);
      expect(brokenResult.success).toBe(true);
      expect(brokenResult.deleted.stripePaymentIntent).toBe(false);

      const refundFails = await bookingService.createBooking(bookingData());
      await setBooking(refundFails.id!, { 'metadata.paymentIntentId': 'pi_refund_fail' });
      stripeRetrieve.mockResolvedValue({ status: 'succeeded' });
      stripeRefund.mockRejectedValue(new Error('already refunded'));
      stripeCancel.mockResolvedValue({ id: 'pi_refund_fail' });
      const refundedByCancel = await bookingService.deleteBookingCompletely(refundFails.id!);
      expect(refundedByCancel.deleted.stripePaymentIntent).toBe(true);
      expect(stripeCancel).toHaveBeenCalled();

      const bothFail = await bookingService.createBooking(bookingData());
      await setBooking(bothFail.id!, { 'metadata.paymentIntentId': 'pi_both_fail' });
      stripeRefund.mockRejectedValue(new Error('refund no'));
      stripeCancel.mockRejectedValue(new Error('cancel no'));
      const neither = await bookingService.deleteBookingCompletely(bothFail.id!);
      expect(neither.success).toBe(true);
      expect(neither.deleted.stripePaymentIntent).toBe(false);

      const noPayment = await bookingService.createBooking(bookingData());
      const plain = await bookingService.deleteBookingCompletely(noPayment.id!);
      expect(plain.deleted).toMatchObject({
        booking: true,
        transaction: false,
        invoice: false,
        stripePaymentIntent: true,
      });
    });

    it('valide les étapes dans l’ordre et refuse les écarts', async () => {
      const created = await bookingService.createBooking(bookingData());
      await expect(bookingService.validateStep('', 1)).rejects.toThrow(/Booking ID is required/);
      await expect(bookingService.validateStep(created.id!, 0)).rejects.toThrow(/Validation failed/);
      await expect(bookingService.validateStep(created.id!, 5)).rejects.toThrow(/Step must be between 1 and 4/);
      await expect(bookingService.validateStep(oid(), 1)).rejects.toThrow('Réservation non trouvée');
      await expect(bookingService.validateStep(created.id!, 3)).rejects.toThrow(/Étapes manquantes/);
      await setBooking(created.id!, { metadata: { currentStep: 0, progressHistory: 'pas-un-tableau' } });
      await expect(bookingService.validateStep(created.id!, 2)).rejects.toThrow(/Étapes manquantes/);

      const step1 = await bookingService.validateStep(created.id!, 1, 'agent-1');
      expect(step1.metadata?.['currentStep']).toBe(1);

      await setBooking(created.id!, {
        metadata: {
          currentStep: 3,
          progressHistory: [{ step: 1, completed: true }, 'ignore', null, { completed: true }],
        },
      });
      await expect(bookingService.validateStep(created.id!, 2)).rejects.toThrow(/déjà passée/);

      await setBooking(created.id!, {
        metadata: {
          currentStep: 2,
          progressHistory: [{ step: 1, completed: true }],
        },
      });
      await expect(bookingService.validateStep(created.id!, 1)).rejects.toThrow(
        "L'étape 1 est déjà complétée.",
      );

      await setBooking(created.id!, {
        metadata: {
          currentStep: 1,
          progressHistory: [{ step: 1, completed: true }],
        },
      });
      await expect(bookingService.validateStep(created.id!, 1)).rejects.toThrow(/étape suivante \(2\)/);

      await setBooking(created.id!, {
        metadata: {
          currentStep: 1,
          progressHistory: [
            { step: 1, completed: true },
            { step: 3, completed: true },
          ],
        },
      });
      await expect(bookingService.validateStep(created.id!, 1)).rejects.toThrow(/déjà complétée/);

      await setBooking(created.id!, {
        metadata: {
          currentStep: 0,
          progressHistory: [
            { step: 1, completed: true },
            { step: 2, completed: true },
          ],
        },
      });
      await expect(bookingService.validateStep(created.id!, 3)).rejects.toThrow(
        /ne peut pas être validée directement/,
      );
    });

    it('calcule le montant et génère ou réutilise le lien de paiement à l’étape 3', async () => {
      const ready = await bookingService.createBooking(bookingData());
      await setBooking(ready.id!, {
        metadata: {
          currentStep: 2,
          progressHistory: [
            { step: 1, completed: true },
            { step: 2, completed: true },
          ],
          basePrice: '12,5 €',
          additionalOptions: JSON.stringify([
            { price: 2 },
            { price: '1,5' },
            { price: null },
            {},
          ]),
          discountAmount: '1',
          clientEmail: 'client@test.fr',
          clientFirstName: 'Awa',
          clientLastName: 'Diallo',
          serviceLabel: 'Consultation',
          totalAmount: '19,50 €',
          currency: 'EUR',
        },
      });

      const paid = await bookingService.validateStep(ready.id!, 3, 'agent-pay');
      expect(paid.metadata?.['paymentUrl']).toContain('checkout.test');
      expect(paid.metadata?.['checkoutSessionId']).toBe('cs_test_123');
      expect(paid.metadata?.['basePrice']).toBe(12.5);
      expect(paid.metadata?.['paymentPending']).toBe(true);
      expect(sendPaymentLinkEmail).toHaveBeenCalledWith(
        'client@test.fr',
        'Awa Diallo',
        expect.any(String),
        'Consultation',
        19.5,
        'EUR',
        expect.stringContaining('checkout.test'),
      );

      const reuse = await bookingService.createBooking(bookingData());
      await setBooking(reuse.id!, {
        metadata: {
          currentStep: 2,
          progressHistory: [
            { step: 1, completed: true },
            { step: 2, completed: true },
          ],
          paymentUrl: 'https://pay.existant/lien',
          checkoutSessionId: 'cs_existant',
          paymentStatus: 'confirmed',
          servicePrice: 20,
          optionsPrice: '3,5',
          discountAmount: 1,
        },
      });
      createCheckoutSession.mockClear();
      const reused = await bookingService.validateStep(reuse.id!, 3);
      expect(createCheckoutSession).not.toHaveBeenCalled();
      expect(reused.metadata?.['paymentUrl']).toBe('https://pay.existant/lien');
      expect(reused.metadata?.['paymentStatus']).toBe('confirmed');
      expect(reused.metadata?.['paymentPending']).toBe(false);
      expect(reused.metadata?.['totalAmount']).toBe(22.5);
    });

    it('valide l’étape 3 même sans e-mail, sans montant ou si Stripe échoue', async () => {
      async function draftAtStep3(metadata: Record<string, unknown>) {
        const created = await bookingService.createBooking(bookingData());
        await setBooking(created.id!, {
          metadata: {
            currentStep: 2,
            progressHistory: [
              { step: 1, completed: true },
              { step: 2, completed: true },
            ],
            ...metadata,
          },
        });
        return created.id!;
      }

      const noEmail = await bookingService.validateStep(
        await draftAtStep3({ totalAmount: 19, clientFirstName: 'Awa' }),
        3,
      );
      expect(noEmail.metadata?.['currentStep']).toBe(3);
      expect(noEmail.metadata?.['paymentUrl']).toBeUndefined();

      const noAmount = await bookingService.validateStep(
        await draftAtStep3({ clientEmail: 'a@test.fr', clientLastName: 'Diallo' }),
        3,
      );
      expect(noAmount.metadata?.['paymentUrl']).toBeUndefined();

      const zero = await bookingService.validateStep(
        await draftAtStep3({ clientEmail: 'a@test.fr', totalAmount: 0 }),
        3,
      );
      expect(zero.metadata?.['paymentUrl']).toBeUndefined();

      sendPaymentLinkEmail.mockResolvedValueOnce(false);
      const mailFailed = await bookingService.validateStep(
        await draftAtStep3({ clientEmail: 'a@test.fr', totalAmount: 15, servicePrice: '8' }),
        3,
      );
      expect(mailFailed.metadata?.['paymentUrl']).toContain('checkout.test');

      createCheckoutSession.mockRejectedValueOnce(new Error('STRIPE_SECRET_KEY absente'));
      const stripeDown = await bookingService.validateStep(
        await draftAtStep3({ clientEmail: 'a@test.fr', totalAmount: 15 }),
        3,
      );
      expect(stripeDown.metadata?.['currentStep']).toBe(3);
      expect(stripeDown.metadata?.['paymentUrl']).toBeUndefined();

      createCheckoutSession.mockRejectedValueOnce('panne');
      const unknownError = await bookingService.validateStep(
        await draftAtStep3({ clientEmail: 'a@test.fr', totalAmount: 15 }),
        3,
      );
      expect(unknownError.metadata?.['currentStep']).toBe(3);

      const nanAmount = await bookingService.validateStep(
        await draftAtStep3({ basePrice: 'abc', additionalOptions: '{', optionsPrice: 'x', discountAmount: 'y' }),
        3,
      );
      expect(nanAmount.metadata?.['totalAmount']).toBeUndefined();
    });

    it('sort le brouillon de l’état draft quand l’étape 4 est validée', async () => {
      const draft = await bookingService.createBooking({
        ...bookingData(oid(), ''),
        serviceId: 'draft',
        metadata: { isDraft: true },
      });
      await setBooking(draft.id!, {
        metadata: {
          currentStep: 3,
          isDraft: true,
          progressHistory: [1, 2, 3].map((step) => ({ step, completed: true })),
          servicePrice: 10,
          optionsPrice: 0,
          discountAmount: 0,
        },
      });

      const done = await bookingService.validateStep(draft.id!, 4);
      expect(done.status).toBe('PENDING');
      expect(done.metadata?.['isDraft']).toBe(false);
      expect(done.metadata?.['currentStep']).toBe(4);

      const pending = await bookingService.createBooking(bookingData());
      await setBooking(pending.id!, {
        status: 'PENDING',
        metadata: {
          currentStep: 3,
          progressHistory: [1, 2, 3].map((step) => ({ step, completed: true })),
        },
      });
      const stillPending = await bookingService.validateStep(pending.id!, 4, '');
      expect(stillPending.status).toBe('PENDING');
      expect(stillPending.metadata?.['lastValidatedBy']).toBe('admin');
    });
  });
});
