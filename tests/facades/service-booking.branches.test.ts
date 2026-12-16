/**
 * Branches restantes de ServiceBookingFacade.
 * Fichier isolé : ses mocks ne touchent pas les autres tests de la façade.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookingFacadeData } from '@/lib/types/facades.types';
import type { ServiceBookingFacadeData } from '@/lib/types/service-booking.types';

const { mockPayment, dispatch, isConfigured, createCoss, parisLocalToIso, captureException } = vi.hoisted(() => ({
  mockPayment: {
    createPaymentIntent: vi.fn(),
    processPayment: vi.fn(),
    getTransactionStatus: vi.fn(),
    verifyPaymentProof: vi.fn(),
    cancelPaymentIntent: vi.fn(),
    refundPayment: vi.fn(),
  },
  dispatch: vi.fn(async () => true),
  isConfigured: vi.fn(() => false),
  createCoss: vi.fn(),
  parisLocalToIso: vi.fn(() => '2026-06-01T08:00:00.000Z'),
  captureException: vi.fn(),
}));

vi.mock('@/services/booking/booking.service');
vi.mock('@/services/payment/payment.service', () => ({
  PaymentService: { getInstance: () => mockPayment },
}));
vi.mock('@/services/transaction/transaction.service');
vi.mock('@/services/invoice/invoice.service');
vi.mock('@/services/notification/notification.service');
vi.mock('@/facades/payment.facade');
vi.mock('@/lib/mappers');
vi.mock('@/lib/logger');
vi.mock('@sentry/nextjs', () => ({ captureException }));
vi.mock('@/facades/_shared/dispatchNotification', () => ({
  dispatchFacadeNotification: dispatch,
}));
vi.mock('@/lib/coss/client', () => ({ isCossSchedulingConfigured: isConfigured }));
vi.mock('@/lib/coss/scheduling-health-poc', () => ({
  createHealthCossBooking: createCoss,
  parisLocalToIso,
}));

import { serviceBookingFacade } from '@/facades/service-booking.facade';
import { bookingService } from '@/services/booking/booking.service';
import { transactionService } from '@/services/transaction/transaction.service';
import { invoiceService } from '@/services/invoice/invoice.service';
import { paymentFacade } from '@/facades/payment.facade';
import { bookingMapper } from '@/lib/mappers';

const booking = {
  id: 'booking-1',
  _id: 'booking-1',
  reservationNumber: 'RES-1',
  requesterId: 'user-1',
  providerId: '',
  serviceId: 'svc-1',
  serviceType: 'HEALTH',
  status: 'PENDING',
  metadata: {},
};

function serviceData(overrides: Partial<ServiceBookingFacadeData> = {}): ServiceBookingFacadeData {
  return {
    serviceType: 'HEALTH',
    clientInfo: { firstName: 'John', lastName: 'Doe', phone: '+33123456789', email: 'john.doe@example.com' },
    beneficiaryInfo: {
      firstName: 'Jane',
      lastName: 'Doe',
      phone: '+33987654321',
      email: 'jane.doe@example.com',
      relationship: 'OTHER',
      location: { address: '1 rue', city: 'Paris', country: 'FR' },
    },
    selectedService: {
      serviceId: 'svc-1',
      category: 'Consultation',
      label: 'Consultation',
      description: 'Visite',
      price: 50,
      options: [],
    },
    additionalOptions: [],
    paymentIntentId: 'pi_test123',
    appointmentDate: '2026-06-01',
    appointmentTime: '10:00',
    ...overrides,
  };
}

function paymentData(overrides: Partial<BookingFacadeData> = {}): BookingFacadeData {
  return {
    requesterId: 'user-1',
    providerId: '',
    serviceId: 'svc-1',
    serviceType: 'HEALTH',
    appointmentDate: new Date('2026-06-01T00:00:00Z'),
    timeslot: '10:00',
    consultationMode: 'IN_PERSON',
    recipient: { firstName: 'Jane', lastName: 'Doe', phone: '+33999' },
    metadata: {
      clientEmail: 'john.doe@example.com',
      clientFirstName: 'John',
      clientLastName: 'Doe',
      beneficiaryFirstName: 'Jane',
      beneficiaryLastName: 'Doe',
      beneficiaryPhone: '+33999',
      serviceLabel: 'Consultation',
    },
    payment: { amount: 50, currency: 'EUR', paymentMethodId: 'pi_test123', createInvoice: true },
    ...overrides,
  };
}

function stripe(status: string | undefined, success: boolean, error?: string) {
  mockPayment.getTransactionStatus.mockResolvedValue({
    success,
    ...(error !== undefined ? { error } : {}),
    metadata: status !== undefined ? { status } : {},
    transactionId: 'tx-1',
    paymentIntentId: 'pi_test123',
  });
}

describe('ServiceBookingFacade — branches ouvertes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dispatch.mockResolvedValue(true);
    isConfigured.mockReturnValue(false);
    parisLocalToIso.mockReturnValue('2026-06-01T08:00:00.000Z');
    mockPayment.verifyPaymentProof.mockResolvedValue({ success: true, metadata: { status: 'succeeded' } });
    stripe('succeeded', true);
    vi.mocked(bookingService.createBooking).mockResolvedValue(booking as never);
    vi.mocked(bookingService.updateBooking).mockResolvedValue(booking as never);
    vi.mocked(bookingService.updateBookingStatus).mockResolvedValue(booking as never);
    vi.mocked(bookingMapper.map).mockImplementation((value) => value as never);
    vi.mocked(transactionService.createTransaction).mockResolvedValue({ id: 'tx-1' } as never);
    vi.mocked(invoiceService.createInvoice).mockResolvedValue({ id: 'inv-1' } as never);
    vi.mocked(paymentFacade.execute).mockResolvedValue({ success: true, transactionId: 'tx-1' } as never);
  });

  it('calcule le montant et mappe les types hors santé', () => {
    expect(serviceBookingFacade.calculateTotalAmount(10, [])).toBe(10);
    expect(serviceBookingFacade.calculateTotalAmount(10, [{ price: 2.5 }, { price: 1 }])).toBe(13.5);
  });

  it('refuse un paiement absent ou non confirmé', async () => {
    const missing = await serviceBookingFacade.createServiceBooking({
      ...serviceData(),
      paymentIntentId: '',
    });
    expect(missing).toEqual({ success: false, error: 'Identifiant de paiement (paymentIntentId) requis' });

    mockPayment.verifyPaymentProof.mockResolvedValueOnce({ success: false, error: 'Carte refusée' });
    expect((await serviceBookingFacade.createServiceBooking(serviceData())).error).toBe('Carte refusée');

    mockPayment.verifyPaymentProof.mockResolvedValueOnce({ success: false });
    expect((await serviceBookingFacade.createServiceBooking(serviceData())).error).toContain('Paiement non confirmé');
  });

  it('additionne les prix texte, ignore un tableau invalide et finalise un brouillon', async () => {
    const priced = await serviceBookingFacade.createServiceBooking({
      ...serviceData(),
      additionalOptions: [
        { id: 'a', label: 'Option', price: '12.5' },
        { id: 'b', label: 'Invalide', price: 'nope' },
      ] as unknown as ServiceBookingFacadeData['additionalOptions'],
      metadata: { userId: 'user-42', draftBookingId: 'draft-1' },
      beneficiaryInfo: { ...serviceData().beneficiaryInfo, email: '' },
    });
    expect(priced.success).toBe(true);
    expect(mockPayment.verifyPaymentProof).toHaveBeenCalledWith('pi_test123', expect.objectContaining({ expectedAmount: 62.5 }));
    expect(bookingService.createBooking).toHaveBeenCalledWith(expect.objectContaining({ requesterId: 'user-42' }));
    expect(bookingService.updateBooking).toHaveBeenCalledWith('draft-1', expect.anything());

    vi.mocked(bookingService.updateBooking).mockRejectedValueOnce(new Error('draft'));
    const still = await serviceBookingFacade.createServiceBooking({
      ...serviceData({ metadata: { draftBookingId: 'draft-2' } }),
    });
    expect(still.success).toBe(true);

    vi.mocked(bookingService.createBooking).mockResolvedValueOnce({ id: '', _id: '' } as never);
    const noId = await serviceBookingFacade.createServiceBooking(serviceData());
    expect(noId.success).toBe(false);

    vi.mocked(bookingMapper.map).mockReturnValueOnce(undefined as never);
    vi.mocked(bookingService.createBooking).mockResolvedValueOnce(booking as never);
    const unmapped = await serviceBookingFacade.createServiceBooking(serviceData());
    expect(unmapped.error).toBe('Échec de la création de la réservation');
  });

  it('couvre coss, e-mails et un type de service non réservable tel quel', async () => {
    isConfigured.mockReturnValue(true);
    createCoss.mockResolvedValue({ id: 'coss-1' });
    const linked = await serviceBookingFacade.createServiceBooking(serviceData({
      metadata: { cossSlotStart: '2026-06-01T09:00:00.000Z' },
    }));
    expect(linked.success).toBe(true);
    expect(parisLocalToIso).not.toHaveBeenCalled();
    expect(createCoss).toHaveBeenCalled();

    createCoss.mockResolvedValueOnce({});
    await serviceBookingFacade.createServiceBooking(serviceData());
    expect(parisLocalToIso).toHaveBeenCalledWith('2026-06-01', '10:00');

    createCoss.mockRejectedValueOnce(new Error('coss'));
    expect((await serviceBookingFacade.createServiceBooking(serviceData())).success).toBe(true);

    vi.mocked(bookingService.createBooking).mockResolvedValueOnce({ _id: { toString: () => 'oid-9' }, metadata: {} } as never);
    isConfigured.mockReturnValue(true);
    createCoss.mockResolvedValueOnce({ id: 'coss-2' });
    const fromOid = await serviceBookingFacade.createServiceBooking(serviceData());
    expect(fromOid.bookingId).toBe('oid-9');

    isConfigured.mockReturnValue(true);
    await serviceBookingFacade.createServiceBooking(serviceData({ serviceType: 'LEGAL', appointmentTime: '9' }));
    expect(bookingService.createBooking).toHaveBeenCalledWith(expect.objectContaining({ serviceType: 'HEALTH' }));

    createCoss.mockClear();
    const withoutSlot = serviceData({
      serviceType: 'EDUCATION',
      clientInfo: { ...serviceData().clientInfo, email: 'pas-un-email' },
      beneficiaryInfo: { ...serviceData().beneficiaryInfo, email: 'pas-un-email' },
    });
    delete withoutSlot.appointmentTime;
    await serviceBookingFacade.createServiceBooking(withoutSlot);
    expect(createCoss).not.toHaveBeenCalled();

    dispatch.mockResolvedValueOnce(false);
    const quiet = await serviceBookingFacade.createServiceBooking(serviceData({
      beneficiaryInfo: { ...serviceData().beneficiaryInfo, email: 'john.doe@example.com' },
    }));
    expect(quiet.success).toBe(true);

    dispatch.mockRejectedValueOnce(new Error('mail'));
    expect((await serviceBookingFacade.createServiceBooking(serviceData())).success).toBe(true);

    vi.mocked(bookingService.createBooking).mockRejectedValueOnce('panne');
    const blown = await serviceBookingFacade.createServiceBooking(serviceData());
    expect(blown.success).toBe(false);
    expect(blown.error).toContain('Erreur lors de la création de la réservation');
    expect(captureException).toHaveBeenCalled();

    const guest = await serviceBookingFacade.createServiceBooking(serviceData({
      clientInfo: { ...serviceData().clientInfo, email: '@orphelin.fr' },
    }));
    expect(guest.success).toBe(true);
    expect(bookingService.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({ requesterId: expect.stringMatching(/^guest--/) }),
    );
  });

  it('traite chaque statut Stripe et les paiements par méthode', async () => {
    stripe('succeeded', true);
    expect((await serviceBookingFacade.createBookingWithPayment(paymentData())).success).toBe(true);

    stripe('processing', false, 'en cours');
    expect((await serviceBookingFacade.createBookingWithPayment(paymentData())).success).toBe(true);

    for (const status of ['requires_action', 'requires_confirmation', 'requires_payment_method', 'canceled', 'other'] as const) {
      stripe(status, false, status === 'canceled' ? '' : 'refus');
      const failed = await serviceBookingFacade.createBookingWithPayment(paymentData());
      expect(failed.success).toBe(false);
      expect(bookingService.updateBookingStatus).toHaveBeenCalledWith('booking-1', 'CANCELLED');
    }

    stripe(undefined, false);
    const unknown = await serviceBookingFacade.createBookingWithPayment(paymentData());
    expect(unknown.success).toBe(false);

    stripe('processing', true);
    expect((await serviceBookingFacade.createBookingWithPayment(paymentData())).success).toBe(true);
    stripe(undefined, true);
    expect((await serviceBookingFacade.createBookingWithPayment(paymentData())).success).toBe(true);

    vi.mocked(transactionService.createTransaction).mockRejectedValueOnce(new Error('tx'));
    expect((await serviceBookingFacade.createBookingWithPayment(paymentData())).success).toBe(true);
    vi.mocked(invoiceService.createInvoice).mockRejectedValueOnce(new Error('inv'));
    expect((await serviceBookingFacade.createBookingWithPayment(paymentData())).success).toBe(true);

    const noInvoice = await serviceBookingFacade.createBookingWithPayment(paymentData({
      payment: { amount: 20, currency: 'EUR', paymentMethodId: 'pi_test123', createInvoice: false },
    }));
    expect(noInvoice.success).toBe(true);

    vi.mocked(paymentFacade.execute).mockResolvedValueOnce({ success: true, transactionId: 'pm-tx', requiresAction: true } as never);
    const action = await serviceBookingFacade.createBookingWithPayment(paymentData({
      payment: { amount: 20, currency: 'EUR', paymentMethodId: 'pm_card' },
    }));
    expect(action.success).toBe(true);
    expect(bookingService.updateBookingStatus).toHaveBeenCalledWith('booking-1', 'PENDING');

    vi.mocked(paymentFacade.execute).mockResolvedValueOnce({ success: false, error: '' } as never);
    const emptyError = await serviceBookingFacade.createBookingWithPayment(paymentData({
      consultationMode: 'TELEMEDICINE',
      payment: { amount: 20, currency: 'EUR', paymentMethodId: 'pm_card' },
    }));
    expect(emptyError.error).toBe('Payment failed');

    vi.mocked(paymentFacade.execute).mockResolvedValueOnce({ success: false, error: 'declined' } as never);
    expect((await serviceBookingFacade.createBookingWithPayment(paymentData({
      consultationMode: 'HYBRID',
      recipient: 'juste-un-nom',
      payment: { amount: 20, currency: 'EUR', paymentMethodId: 'pm_card' },
    }))).error).toBe('declined');

    vi.mocked(paymentFacade.execute).mockRejectedValueOnce(new Error('stripe down'));
    expect((await serviceBookingFacade.createBookingWithPayment(paymentData({
      payment: { amount: 20, currency: 'EUR', paymentMethodId: 'pm_card' },
    }))).success).toBe(true);

    mockPayment.getTransactionStatus.mockRejectedValueOnce(new Error('status'));
    expect((await serviceBookingFacade.createBookingWithPayment(paymentData())).success).toBe(true);
  });

  it('notifie selon l’e-mail, les noms et l’absence de paiement', async () => {
    vi.stubEnv('EMAIL_CONTACT', 'desk@test.fr');
    const ok = await serviceBookingFacade.createBookingWithPayment(paymentData());
    expect(ok.success).toBe(true);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ recipient: 'john.doe@example.com', type: 'BOOKING_CONFIRMED' }));
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ recipient: 'desk@test.fr', type: 'BOOKING_RECEIVED' }));

    vi.unstubAllEnvs();
    dispatch.mockClear();
    await serviceBookingFacade.createBookingWithPayment(paymentData({
      metadata: { clientEmail: 'mauvais', clientFirstName: 'John', beneficiaryFirstName: 'Jane' },
    }));
    const admin = dispatch.mock.calls.find(
      (call) => (call as unknown as [{ type?: string }])[0]?.type === 'BOOKING_RECEIVED',
    ) as unknown as [{ payload: { booking: Record<string, unknown> } }] | undefined;
    const payload = admin?.[0].payload.booking;
    if (!payload) throw new Error('notification admin absente');
    expect(payload['clientName']).toBeUndefined();
    expect(payload['beneficiaryName']).toBeUndefined();

    vi.stubEnv('EMAIL_CONTACT', '');
    await serviceBookingFacade.createBookingWithPayment(paymentData({
      timeslot: undefined,
      consultationMode: undefined,
      recipient: undefined,
      metadata: undefined,
      payment: undefined,
    }));
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ recipient: 'contact@diaspomoney.fr' }));

    dispatch.mockRejectedValueOnce(new Error('notif'));
    expect((await serviceBookingFacade.createBookingWithPayment(paymentData())).success).toBe(true);

    vi.mocked(bookingService.createBooking).mockRejectedValueOnce(new Error(''));
    const blank = await serviceBookingFacade.createBookingWithPayment(paymentData());
    expect(blank.error).toBe('Erreur lors de la création de la réservation');

    vi.mocked(bookingService.createBooking).mockResolvedValueOnce({ id: '', _id: '' } as never);
    const missing = await serviceBookingFacade.createBookingWithPayment(paymentData({ payment: undefined }));
    expect(missing.success).toBe(false);
    vi.unstubAllEnvs();
  });
});
