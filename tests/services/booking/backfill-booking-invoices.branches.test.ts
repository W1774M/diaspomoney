/**
 * Branches restantes du rattrapage des factures de réservation.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  toArray: vi.fn(),
  limit: vi.fn(),
  sort: vi.fn(),
  find: vi.fn(),
  updateOne: vi.fn(async () => ({ modifiedCount: 1 })),
  issue: vi.fn(),
  invalidate: vi.fn(async (_prefix?: string) => undefined),
  captureException: vi.fn((_error?: unknown, _extra?: unknown) => undefined),
}));

h.find.mockReturnValue({ sort: h.sort });
h.sort.mockReturnValue({ limit: h.limit });
h.limit.mockReturnValue({ toArray: h.toArray });

vi.mock('@/lib/mongodb', () => ({
  getMongoClient: async () => ({
    db: () => ({
      collection: () => ({ find: h.find, updateOne: h.updateOne }),
    }),
  }),
}));
vi.mock('@/services/booking/booking-invoice', () => ({
  issueInvoiceForPaidBooking: (input: unknown) => h.issue(input),
}));
vi.mock('@/lib/cache/redis', () => ({ invalidateAppCache: (prefix: string) => h.invalidate(prefix) }));
vi.mock('@sentry/nextjs', () => ({
  captureException: (error: unknown, extra: unknown) => h.captureException(error, extra),
}));

import { backfillBookingInvoices } from '@/services/booking/backfill-booking-invoices';

function doc(id: string, extra: Record<string, unknown> = {}) {
  const metadata = {
    paymentStatus: 'confirmed',
    ...((extra['metadata'] as Record<string, unknown> | undefined) ?? {}),
  };
  const rest = { ...extra };
  delete rest['metadata'];
  return { _id: id, metadata, ...rest };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.find.mockReturnValue({ sort: h.sort });
  h.sort.mockReturnValue({ limit: h.limit });
  h.limit.mockReturnValue({ toArray: h.toArray });
  h.toArray.mockResolvedValue([]);
});

describe('backfillBookingInvoices — branches', () => {
  it('borne la limite et classe les réservations incomplètes sans écrire', async () => {
    h.toArray.mockResolvedValueOnce([
      doc('with-number', {
        reservationNumber: 'RES-1',
        userId: 'user-1',
        status: 'confirmed',
        updatedAt: new Date('2024-02-02T00:00:00.000Z'),
        metadata: { totalAmount: 40, paymentIntentId: 'pi_1', paymentConfirmedAt: 'pas-une-date' },
      }),
      doc('by-session', {
        requesterId: 'req-1',
        createdAt: '2024-03-03T00:00:00.000Z',
        metadata: { totalAmount: '12.5', checkoutSessionId: 'cs_1' },
      }),
      doc('by-key', {
        userId: 'user-2',
        metadata: { totalAmount: 0, paymentConfirmationKey: 'key-1', paymentConfirmedAt: new Date('2024-04-04T00:00:00.000Z') },
      }),
      doc('no-key', { userId: 'user-3', metadata: { totalAmount: 10 } }),
      doc('no-amount', { userId: 'user-4', metadata: { paymentIntentId: 'pi_2', totalAmount: 'abc' } }),
      doc('no-client', { metadata: { paymentIntentId: 'pi_3', totalAmount: 8 } }),
      doc('no-meta', { userId: 'user-5', metadata: {} }),
    ]);

    const report = await backfillBookingInvoices({ limit: 0 });
    expect(h.limit).toHaveBeenCalledWith(1);
    expect(report.dryRun).toBe(true);
    expect(report.candidates.map((item) => item.bookingId)).toEqual(['with-number', 'by-session', 'by-key']);
    expect(report.candidates[0]?.reservationNumber).toBe('RES-1');
    expect(report.candidates[2]?.amount).toBe(0);
    expect(report.skipped.map((item) => item.reason)).toEqual([
      'missing_payment_key',
      'missing_amount',
      'missing_client',
      'missing_payment_key',
    ]);
    expect(h.issue).not.toHaveBeenCalled();
    expect(h.invalidate).not.toHaveBeenCalled();

    h.toArray.mockResolvedValueOnce([]);
    await backfillBookingInvoices({ limit: 9000 });
    expect(h.limit).toHaveBeenCalledWith(5000);
    await backfillBookingInvoices();
    expect(h.limit).toHaveBeenCalledWith(500);
  });

  it('crée, rattache, ignore ou isole selon le résultat de facturation', async () => {
    h.toArray.mockResolvedValueOnce([
      doc('created', { userId: 'u', metadata: { totalAmount: 10, paymentIntentId: 'pi_c' } }),
      doc('linked', { userId: 'u', metadata: { totalAmount: 11, paymentIntentId: 'pi_l' } }),
      doc('skipped', { userId: 'u', metadata: { totalAmount: 12, paymentIntentId: 'pi_s' } }),
      doc('failed', { userId: 'u', metadata: { totalAmount: 13, paymentIntentId: 'pi_f' } }),
      doc('text', { userId: 'u', metadata: { totalAmount: 14, paymentIntentId: 'pi_t' } }),
    ]);
    h.issue
      .mockResolvedValueOnce({ status: 'issued', invoiceId: 'i1', invoiceNumber: 'F-1', created: true })
      .mockResolvedValueOnce({ status: 'issued', invoiceId: 'i2', invoiceNumber: 'F-2', created: false })
      .mockResolvedValueOnce({ status: 'skipped', reason: 'missing_amount' })
      .mockRejectedValueOnce(new Error('db'))
      .mockRejectedValueOnce('panne');

    const report = await backfillBookingInvoices({ apply: true, limit: 10 });
    expect(report.dryRun).toBe(false);
    expect(report.created).toBe(1);
    expect(report.linked).toBe(1);
    expect(report.skipped).toEqual([{ bookingId: 'skipped', reason: 'missing_amount' }]);
    expect(report.failed).toEqual([
      { bookingId: 'failed', error: 'db' },
      { bookingId: 'text', error: 'panne' },
    ]);
    expect(h.updateOne).toHaveBeenCalledTimes(2);
    expect(h.invalidate).toHaveBeenCalledWith('BookingService:*');
    expect(h.captureException).toHaveBeenCalledTimes(2);
  });

  it('n’invalide pas le cache si aucune facture n’est écrite', async () => {
    h.toArray.mockResolvedValueOnce([
      doc('only', { userId: 'u', metadata: { totalAmount: 10, paymentIntentId: 'pi_x' } }),
    ]);
    h.issue.mockRejectedValueOnce(new Error('db'));
    const report = await backfillBookingInvoices({ apply: true });
    expect(report.created + report.linked).toBe(0);
    expect(h.invalidate).not.toHaveBeenCalled();
  });
});
