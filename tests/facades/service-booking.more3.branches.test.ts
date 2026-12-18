/**
 * Branches encore ouvertes de ServiceBookingFacade (après .more2).
 * Inatteignables sans changement produit : les 5 gardes `if (!bookingId)` après L635,
 * et `data.metadata || {}` quand draftBookingId est déjà lu depuis metadata.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

import { ServiceBookingFacade, serviceBookingFacade } from '@/facades/service-booking.facade';
import { bookingService } from '@/services/booking/booking.service';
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

describe('ServiceBookingFacade — branches complémentaires 3', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dispatch.mockResolvedValue(true);
    isConfigured.mockReturnValue(false);
    mockPayment.verifyPaymentProof.mockResolvedValue({ success: true, metadata: { status: 'succeeded' } });
    vi.mocked(bookingService.createBooking).mockResolvedValue(booking as never);
    vi.mocked(bookingService.updateBooking).mockResolvedValue(booking as never);
    vi.mocked(bookingMapper.map).mockImplementation((value) => value as never);
  });

  it('réutilise le singleton', () => {
    expect(ServiceBookingFacade.getInstance()).toBe(serviceBookingFacade);
    expect(ServiceBookingFacade.getInstance()).toBe(ServiceBookingFacade.getInstance());
  });

  it('retombe sur le message générique quand l’erreur n’a pas de message', async () => {
    mockPayment.verifyPaymentProof.mockRejectedValueOnce({});
    const result = await serviceBookingFacade.createServiceBooking(serviceData());
    expect(result.success).toBe(false);
    expect(result.error).toBe(
      'Une erreur est survenue lors de la création de la réservation',
    );
    expect(captureException).toHaveBeenCalled();
  });
});
