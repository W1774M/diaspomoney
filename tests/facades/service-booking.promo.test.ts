/**
 * Réservation avec code promotionnel : PaymentService et PaymentProof sont réels,
 * seul le SDK Stripe est simulé.
 */
import { beforeEach, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ retrieve: vi.fn(), findOne: vi.fn(), updateOne: vi.fn() }));
vi.mock('@/lib/stripe-server', () => ({ getStripe: () => ({ paymentIntents: { retrieve: h.retrieve } }) }));
vi.mock('@/lib/mongodb', async original => ({ ...(await original<object>()), default: vi.fn() }));
vi.mock('@/models/PromotionCode', () => ({ default: { findOne: h.findOne, updateOne: h.updateOne } }));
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

const PAID_AT = new Date('2026-06-15T12:00:00Z');
const paid = (amount: number, acceptedCode?: string) =>
  h.retrieve.mockResolvedValue({
    id: 'pi_1', status: 'succeeded', amount, currency: 'eur', created: PAID_AT.getTime() / 1000,
    metadata: acceptedCode ? { promotionCode: acceptedCode } : {},
  });
const code = (over = {}) =>
  h.findOne.mockResolvedValue({
    _id: 'pc1', label: 'ECOLE', percentage: 10, status: 'valid', usageCount: 0, maxUsage: null,
    validFrom: new Date('2026-06-01'), validUntil: new Date('2026-06-30'), ...over,
  });
const run = (over = {}) => serviceBookingFacade.execute({ ...data, ...over } as never);
const savedMetadata = () => vi.mocked(bookingService.createBooking).mock.calls[0]![0].metadata!;
const MISMATCH = 'Le montant payé ne correspond pas au montant attendu';

beforeEach(() => {
  vi.clearAllMocks();
  code();
  vi.mocked(bookingService.createBooking).mockResolvedValue(booking as never);
  vi.mocked(bookingMapper.map).mockReturnValue(booking as never);
  vi.spyOn(paymentService, 'getTransactionStatus').mockResolvedValue({
    success: true, paymentIntentId: 'pi_1', metadata: { status: 'succeeded' },
  });
});

it('paye, enregistre et facture le même montant remisé', async () => {
  paid(9000);
  expect((await run()).success).toBe(true);
  expect(savedMetadata()).toMatchObject({
    totalAmount: '90', discountAmount: 10, discountPercentage: 10, promotionCode: 'ECOLE', promotionCodeId: 'pc1',
  });
  expect(vi.mocked(invoiceService.createInvoice).mock.calls[0]![0]).toMatchObject({ amount: 90 });
});

it('arrondit au centime comme l’assistant', async () => {
  code({ percentage: 15 });
  paid(2833); // 33,33 € - 15 % (5,00 €)
  expect((await run({ selectedService: { ...data.selectedService, price: 33.33 } })).success).toBe(true);
  expect(savedMetadata()).toMatchObject({ totalAmount: '28.33', discountAmount: 5 });
});

it('ignore une remise falsifiée par le navigateur', async () => {
  paid(100);
  const metadata = { ...data.metadata, discountAmount: 99, discountPercentage: 99 };
  expect(await run({ metadata })).toMatchObject({ success: false, error: MISMATCH });
  expect(bookingService.createBooking).not.toHaveBeenCalled();
});

it.each([
  ['inconnu', () => h.findOne.mockResolvedValue(null)],
  ['désactivé', () => code({ status: 'invalid' })],
  ['épuisé', () => code({ usageCount: 3, maxUsage: 3 })],
])('code %s : aucune remise accordée ni enregistrée', async (_label, setup) => {
  setup();
  paid(9000);
  expect(await run()).toMatchObject({ success: false, error: MISMATCH });
  paid(10000);
  expect((await run()).success).toBe(true);
  expect(savedMetadata()).toMatchObject({ totalAmount: '100' });
  expect(savedMetadata()).not.toHaveProperty('discountAmount');
  expect(savedMetadata()).not.toHaveProperty('promotionCode');
  expect(h.updateOne).not.toHaveBeenCalled();
});

it('honore et compte un code épuisé depuis le paiement', async () => {
  code({ usageCount: 3, maxUsage: 3 });
  paid(9000, 'ECOLE');
  expect((await run()).success).toBe(true);
  expect(savedMetadata()).toMatchObject({ totalAmount: '90', promotionCode: 'ECOLE' });
  expect(h.updateOne).toHaveBeenCalledTimes(1);
});

it('n’honore pas un code épuisé si le paiement a été accepté avec un autre code', async () => {
  code({ usageCount: 3, maxUsage: 3 });
  paid(9000, 'AUTRE');
  expect(await run()).toMatchObject({ success: false, error: MISMATCH });
});

it('ne compte rien si la réservation échoue', async () => {
  vi.mocked(bookingService.createBooking).mockRejectedValue(new Error('base indisponible'));
  paid(9000);
  expect((await run()).success).toBe(false);
  expect(h.updateOne).not.toHaveBeenCalled();
});

it('garde la réservation payée si le compteur échoue', async () => {
  h.updateOne.mockRejectedValueOnce(new Error('base indisponible'));
  paid(9000);
  expect((await run()).success).toBe(true);
});

it('honore un code expiré depuis le paiement', async () => {
  code({ status: 'expired', validUntil: new Date(PAID_AT.getTime() + 1000) });
  paid(9000);
  expect((await run()).success).toBe(true);
});

it('refuse un code déjà expiré au moment du paiement', async () => {
  code({ validUntil: new Date(PAID_AT.getTime() - 1000) });
  paid(9000);
  expect(await run()).toMatchObject({
    success: false, error: 'Le code promotionnel n\'était pas valide au moment du paiement',
  });
  expect(bookingService.createBooking).not.toHaveBeenCalled();
});
