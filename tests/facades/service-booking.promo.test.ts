/**
 * Réservation avec code promotionnel : PaymentService et PaymentProof sont réels,
 * seul le SDK Stripe est simulé.
 */
import { beforeEach, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ retrieve: vi.fn() }));
vi.mock('@/lib/stripe-server', () => ({ getStripe: () => ({ paymentIntents: { retrieve: h.retrieve } }) }));
vi.mock('@/services/booking/booking.service');
vi.mock('@/services/transaction/transaction.service');
vi.mock('@/services/invoice/invoice.service');
vi.mock('@/services/notification/notification.service');
vi.mock('@/facades/payment.facade');
vi.mock('@/lib/mappers');
vi.mock('@/lib/logger');
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { serviceBookingFacade } from '@/facades/service-booking.facade';
import { bookingMapper } from '@/lib/mappers';
import { bookingService } from '@/services/booking/booking.service';
import { invoiceService } from '@/services/invoice/invoice.service';
import { paymentService } from '@/services/payment/payment.service';

const booking = { id: 'b1', _id: 'b1', reservationNumber: 'RES-1', metadata: {} };

const data = {
  serviceType: 'EDUCATION' as const,
  clientInfo: { firstName: 'Awa', lastName: 'Diallo', phone: '+33600000000', email: 'awa@example.com' },
  beneficiaryInfo: { firstName: 'Moussa', lastName: 'Diallo', phone: '+237600000000' },
  selectedService: { serviceId: 's1', category: 'EDUCATION', label: 'Scolarité', description: '', price: 100, options: [] },
  additionalOptions: [],
  paymentIntentId: 'pi_1',
  metadata: { promotionCode: 'ECOLE', promotionCodeId: 'pc1', discountAmount: 10, discountPercentage: 10 },
};

const paid = (amount: number) =>
  h.retrieve.mockResolvedValue({ id: 'pi_1', status: 'succeeded', amount, currency: 'eur' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(bookingService.createBooking).mockResolvedValue(booking as never);
  vi.mocked(bookingMapper.map).mockReturnValue(booking as never);
  vi.spyOn(paymentService, 'getTransactionStatus').mockResolvedValue({
    success: true, paymentIntentId: 'pi_1', metadata: { status: 'succeeded' },
  });
});

it('ACTUEL : 100 € débités malgré le code → réservé et facturé 100 €', async () => {
  paid(10000);
  const result = await serviceBookingFacade.execute(data as never);
  expect(result.success).toBe(true);
  expect(vi.mocked(bookingService.createBooking).mock.calls[0]![0].metadata).toMatchObject({
    totalAmount: '100', discountAmount: 10,
  });
  expect(vi.mocked(invoiceService.createInvoice).mock.calls[0]![0]).toMatchObject({ amount: 100 });
});

it('ACTUEL : 90 € débités avec le code → réservation refusée après paiement', async () => {
  paid(9000);
  const result = await serviceBookingFacade.execute(data as never);
  expect(result).toMatchObject({
    success: false, error: 'Le montant payé ne correspond pas au montant attendu',
  });
  expect(bookingService.createBooking).not.toHaveBeenCalled();
  expect(invoiceService.createInvoice).not.toHaveBeenCalled();
});
