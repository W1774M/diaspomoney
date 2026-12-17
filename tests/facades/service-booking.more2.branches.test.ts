/**
 * Branches encore ouvertes de ServiceBookingFacade, après .branches et .more.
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
  metadata: { keep: true },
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
    metadata: { clientEmail: 'john.doe@example.com', clientFirstName: 'John', clientLastName: 'Doe' },
    payment: { amount: 50, currency: 'EUR', paymentMethodId: 'pi_test123', createInvoice: true },
    ...overrides,
  };
}

describe('ServiceBookingFacade — branches complémentaires 2', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dispatch.mockResolvedValue(true);
    isConfigured.mockReturnValue(false);
    mockPayment.verifyPaymentProof.mockResolvedValue({ success: true, metadata: { status: 'succeeded' } });
    mockPayment.getTransactionStatus.mockResolvedValue({
      success: true,
      metadata: { status: 'succeeded' },
      transactionId: 'tx-1',
      paymentIntentId: 'pi_test123',
    });
    vi.mocked(bookingService.createBooking).mockResolvedValue(booking as never);
    vi.mocked(bookingService.updateBooking).mockResolvedValue(booking as never);
    vi.mocked(bookingService.updateBookingStatus).mockResolvedValue(booking as never);
    vi.mocked(bookingMapper.map).mockImplementation((value) => value as never);
    vi.mocked(paymentFacade.execute).mockResolvedValue({ success: true, transactionId: 'pm-1' } as never);
  });

  it('retombe sur un tableau vide quand les options sont nulles', async () => {
    const data = serviceData();
    (data as { additionalOptions: unknown }).additionalOptions = null;
    const result = await serviceBookingFacade.createServiceBooking(data);
    expect(result.success).toBe(true);
    expect(bookingService.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ additionalOptions: '[]' }),
      }),
    );
  });

  it('relie coss et le brouillon quand la réservation mappée n’a ni id ni métadonnées', async () => {
    isConfigured.mockReturnValue(true);
    createCoss.mockResolvedValue({ id: 'coss-9' });
    vi.mocked(bookingMapper.map).mockImplementation((value) => {
      const source = { ...(value as Record<string, unknown>) };
      delete source['metadata'];
      delete source['id'];
      delete source['_id'];
      delete source['reservationNumber'];
      return source as never;
    });

    const result = await serviceBookingFacade.createServiceBooking(
      serviceData({ metadata: { draftBookingId: 'draft-9', userId: 'user-7' } }),
    );

    expect(result.success).toBe(true);
    expect(result.bookingId).toBe('');
    expect(result.reservationNumber).toBe('');
    expect(bookingService.updateBooking).toHaveBeenCalledWith(
      'draft-9',
      expect.objectContaining({ metadata: expect.objectContaining({ finalBookingId: undefined }) }),
    );
    expect(bookingService.updateBooking).toHaveBeenCalledWith(
      '',
      expect.objectContaining({ metadata: expect.objectContaining({ cossBookingId: 'coss-9' }) }),
    );
  });

  it('prend l’identifiant via String quand toString renvoie une chaîne vide', async () => {
    let calls = 0;
    vi.mocked(bookingService.createBooking).mockResolvedValueOnce({
      id: '',
      _id: { toString: () => (calls++ === 0 ? '' : 'from-string') },
      metadata: {},
      status: 'PENDING',
    } as never);

    const result = await serviceBookingFacade.createBookingWithPayment(paymentData());
    expect(result.success).toBe(true);
    expect(bookingService.updateBooking).toHaveBeenCalledWith('from-string', expect.anything());
  });

  it('traite un paiement sans identifiant de méthode et sans libellé de service', async () => {
    const labeled = await serviceBookingFacade.createBookingWithPayment(
      paymentData({ metadata: { clientEmail: 'john.doe@example.com' } }),
    );
    expect(labeled.success).toBe(true);
    expect(transactionService.createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ serviceLabel: '' }) }),
    );

    const payment = { amount: 50, currency: 'EUR', createInvoice: true };
    const result = await serviceBookingFacade.createBookingWithPayment({
      ...paymentData(),
      payment: payment as BookingFacadeData['payment'],
    });
    expect(result.success).toBe(true);
    expect(paymentFacade.execute).toHaveBeenCalled();
    expect(mockPayment.getTransactionStatus).toHaveBeenCalledTimes(1);
  });

  it('échoue la vérification quand Stripe ne renvoie ni statut ni message', async () => {
    mockPayment.getTransactionStatus.mockResolvedValueOnce({ success: false });
    const failed = await serviceBookingFacade.createBookingWithPayment(paymentData());
    expect(failed.success).toBe(false);
    expect(failed.error).toBe('Payment verification failed');
    expect(bookingService.updateBooking).toHaveBeenCalledWith(
      'booking-1',
      expect.objectContaining({
        metadata: expect.objectContaining({ stripeStatus: 'unknown', paymentError: 'Payment verification failed' }),
      }),
    );
  });
});
