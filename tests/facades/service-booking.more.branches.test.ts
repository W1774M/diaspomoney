// @vitest-environment node
/**
 * Branches encore ouvertes de ServiceBookingFacade.
 * Ne rejoue pas les statuts Stripe, le brouillon, ni les e-mails déjà couverts.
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
import { bookingMapper } from '@/lib/mappers';
import { logger } from '@/lib/logger';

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

describe('ServiceBookingFacade — branches complémentaires', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dispatch.mockResolvedValue(true);
    isConfigured.mockReturnValue(false);
    parisLocalToIso.mockReturnValue('2026-06-01T08:00:00.000Z');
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
  });

  it('exécute un BTP sans date, avec des prix numériques et une heure à zéro', async () => {
    const data = serviceData({
      serviceType: 'BTP',
      appointmentTime: '0:30',
      additionalOptions: [
        { id: 'opt', category: 'BTP', label: 'Materiau', description: '', price: 7, optional: true },
        { id: 'opt2', category: 'BTP', label: 'Deplacement', description: '', price: 3, optional: false },
      ],
    });
    delete data.appointmentDate;

    const info = vi.spyOn(logger, 'info');
    const result = await serviceBookingFacade.execute(data);
    expect(result.success).toBe(true);
    expect(mockPayment.verifyPaymentProof).toHaveBeenCalledWith(
      'pi_test123',
      expect.objectContaining({ expectedAmount: 60 }),
    );

    const created = vi.mocked(bookingService.createBooking).mock.calls.at(-1)?.[0] as {
      serviceType: string;
      timeslot?: string;
      appointmentDate: Date;
    };
    expect(created.serviceType).toBe('BTP');
    expect(created.timeslot).toBe('0:30');
    expect(created.appointmentDate).toBeInstanceOf(Date);
    expect(created.appointmentDate.toISOString().slice(0, 10)).not.toBe('2026-06-01');

    const calendar = info.mock.calls.find((call) => {
      const meta = call[0] as { calendarData?: { endTime?: string } } | undefined;
      return typeof meta?.calendarData?.endTime === 'string';
    });
    const meta = calendar?.[0] as { calendarData: { endTime: string; startTime: string } };
    expect(meta.calendarData.startTime).toBe('0:30');
    expect(meta.calendarData.endTime).toBe('01:00');
  });

  it('ignore des options qui ne sont pas un tableau et un téléphone ou un e-mail vides', async () => {
    const result = await serviceBookingFacade.createServiceBooking({
      ...serviceData(),
      additionalOptions: { length: 0 } as never,
      clientInfo: { ...serviceData().clientInfo, email: '' },
      beneficiaryInfo: { ...serviceData().beneficiaryInfo, phone: '' },
    });
    expect(result.success).toBe(true);
    expect(mockPayment.verifyPaymentProof).toHaveBeenCalledWith(
      'pi_test123',
      expect.objectContaining({ expectedAmount: 50 }),
    );

    const created = vi.mocked(bookingService.createBooking).mock.calls.at(-1)?.[0] as {
      recipient?: { phone?: string };
      metadata?: Record<string, unknown>;
    };
    expect(created.recipient?.phone).toBe('');
    expect(created.metadata?.['beneficiaryPhone']).toBe('');
    expect(created.metadata?.['clientEmail']).toBe('');

    const recipients = dispatch.mock.calls.map(
      (call) => (call as unknown as [{ recipient?: string }])[0]?.recipient,
    );
    expect(recipients).not.toContain('');
    expect(recipients).toContain('jane.doe@example.com');
  });

  it('remonte l’erreur de paiement interne et le numéro de réservation manquant', async () => {
    mockPayment.getTransactionStatus.mockResolvedValueOnce({
      success: false,
      error: 'fonds insuffisants',
      metadata: { status: 'canceled' },
    });
    const failed = await serviceBookingFacade.createServiceBooking(serviceData());
    expect(failed).toEqual({ success: false, error: 'fonds insuffisants' });
    expect(bookingService.updateBookingStatus).toHaveBeenCalledWith('booking-1', 'CANCELLED');

    vi.mocked(bookingService.createBooking).mockResolvedValueOnce({
      id: 'booking-9',
      _id: 'booking-9',
      requesterId: 'user-1',
      providerId: '',
      serviceId: 'svc-1',
      serviceType: 'HEALTH',
      status: 'PENDING',
      metadata: {},
    } as never);
    const named = await serviceBookingFacade.createServiceBooking(serviceData());
    expect(named.success).toBe(true);
    expect(named.bookingId).toBe('booking-9');
    expect(named.reservationNumber).toBe('booking-9');
  });

  it('reprend l’identifiant de paiement et un échec sans message', async () => {
    mockPayment.getTransactionStatus.mockResolvedValueOnce({
      success: true,
      metadata: { status: 'succeeded' },
    });
    const paid = await serviceBookingFacade.createBookingWithPayment(paymentData());
    expect(paid.success).toBe(true);
    expect(bookingService.updateBooking).toHaveBeenCalledWith(
      'booking-1',
      expect.objectContaining({
        metadata: expect.objectContaining({ transactionId: 'pi_test123', stripeStatus: 'succeeded' }),
      }),
    );

    vi.mocked(bookingService.updateBooking).mockClear();
    mockPayment.getTransactionStatus.mockRejectedValueOnce('panne');
    const recovered = await serviceBookingFacade.createBookingWithPayment(paymentData());
    expect(recovered.success).toBe(true);
    expect(bookingService.updateBooking).toHaveBeenCalledWith(
      'booking-1',
      expect.objectContaining({
        metadata: expect.objectContaining({ paymentError: 'Payment processing failed', paymentStatus: 'failed' }),
      }),
    );
    expect(captureException).not.toHaveBeenCalled();
  });
});
