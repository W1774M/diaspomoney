// @vitest-environment node
/**
 * Branches de MongoBookingRepository avec une collection mockée.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  findOne,
  find,
  insertOne,
  findOneAndUpdate,
  deleteOne,
  countDocuments,
  aggregate,
  toArray,
  captureException,
} = vi.hoisted(() => ({
  findOne: vi.fn(),
  find: vi.fn(),
  insertOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
  deleteOne: vi.fn(),
  countDocuments: vi.fn(),
  aggregate: vi.fn(),
  toArray: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock('@/lib/mongodb', () => ({
  mongoClient: Promise.resolve({
    db: () => ({
      collection: () => ({
        findOne,
        find,
        insertOne,
        findOneAndUpdate,
        deleteOne,
        countDocuments,
        aggregate,
      }),
    }),
  }),
  default: vi.fn(),
}));
vi.mock('@sentry/nextjs', () => ({ captureException }));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/decorators/log.decorator', () => ({
  Log: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
}));
vi.mock('@/lib/decorators/cache.decorator', () => ({
  Cacheable: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
  InvalidateCache: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
}));

import { MongoBookingRepository } from '@/repositories/implementations/MongoBookingRepository';
import type { BookingFilters } from '@/repositories/interfaces/IBookingRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');
const year = new Date().getFullYear();

let reservation: Record<string, unknown> | null = null;
let readDoc: Record<string, unknown> | null = null;
const aggregates: unknown[][] = [];

function bookingDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    reservationNumber: `RES-${year}-0001`,
    requesterId: 'req-1',
    providerId: 'pro-1',
    serviceId: 'svc-1',
    serviceType: 'HEALTH',
    status: 'PENDING',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-02T00:00:00Z'),
    ...extra,
  };
}

function chain() {
  const query: {
    sort: (value: unknown) => typeof query;
    skip: (value: unknown) => typeof query;
    limit: (value: unknown) => typeof query;
    toArray: typeof toArray;
  } = {
    sort: () => query,
    skip: () => query,
    limit: () => query,
    toArray,
  };
  return query;
}

describe('MongoBookingRepository — branches', () => {
  const repo = new MongoBookingRepository();

  beforeEach(() => {
    vi.clearAllMocks();
    reservation = null;
    readDoc = null;
    aggregates.length = 0;
    findOne.mockImplementation(async (filter?: Record<string, unknown>) => {
      if (filter && Object.prototype.hasOwnProperty.call(filter, 'reservationNumber')) return reservation;
      return readDoc;
    });
    find.mockImplementation(() => chain());
    toArray.mockResolvedValue([]);
    countDocuments.mockResolvedValue(0);
    insertOne.mockResolvedValue({ insertedId: new ObjectId(OID) });
    findOneAndUpdate.mockResolvedValue(null);
    deleteOne.mockResolvedValue({ deletedCount: 0 });
    aggregate.mockImplementation(() => ({
      toArray: async () => aggregates.shift() ?? [],
    }));
  });

  it('lit, liste, compte et existe', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ status: 'PENDING' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    expect(await repo.exists(OID)).toBe(false);

    readDoc = bookingDoc({
      timeslot: '10:00',
      consultationMode: 'video',
      appointmentDate: new Date('2026-06-01T00:00:00Z'),
      recipient: { firstName: 'A', lastName: 'B', phone: '1', email: 'a@b.c' },
      beneficiary: { firstName: 'C', lastName: 'D', phone: '2' },
      metadata: { totalAmount: '10' },
      selectedService: { name: 'Consult', type: 'health' },
    });
    toArray.mockResolvedValue([readDoc, bookingDoc()]);
    countDocuments.mockResolvedValue(1);
    const found = await repo.findById(OID);
    expect(found?.timeslot).toBe('10:00');
    expect(found?.recipient?.firstName).toBe('A');
    expect(found?.beneficiary?.phone).toBe('2');
    expect(found?.selectedService?.name).toBe('Consult');
    expect(found?.appointmentDate).toBeInstanceOf(Date);
    expect(await repo.findAll({ status: 'PENDING' })).toHaveLength(2);
    expect(await repo.findOne({ requesterId: 'req-1' })).toMatchObject({ serviceType: 'HEALTH' });
    expect(await repo.count({ status: 'PENDING' })).toBe(1);
    expect(await repo.exists(OID)).toBe(true);
    expect(await repo.delete(OID)).toBe(false);
    deleteOne.mockResolvedValue({ deletedCount: 2 });
    expect(await repo.delete(OID)).toBe(true);
  });

  it('crée un numéro de réservation ou réutilise celui fourni', async () => {
    readDoc = bookingDoc();
    const created = await repo.create({ requesterId: 'req-1', serviceType: 'HEALTH' });
    expect(created.reservationNumber).toBe(`RES-${year}-0001`);

    reservation = { reservationNumber: `RES-${year}-0007` };
    await repo.create({ requesterId: 'req-1' });
    expect(insertOne).toHaveBeenCalledWith(expect.objectContaining({ reservationNumber: `RES-${year}-0008` }));

    reservation = { reservationNumber: `RES-${year}-abcd` };
    await repo.create({ requesterId: 'req-1' });
    const resetNumber = insertOne.mock.calls.at(-1)?.[0] as { reservationNumber?: string };
    expect(resetNumber.reservationNumber).toBe(`RES-${year}-0001`);

    reservation = {};
    await repo.create({ requesterId: 'req-1' });
    await repo.create({ requesterId: 'req-1', reservationNumber: 'RES-CUSTOM', id: OID });
    expect(insertOne).toHaveBeenCalledWith(expect.objectContaining({ reservationNumber: 'RES-CUSTOM' }));

    readDoc = null;
    await expect(repo.create({ requesterId: 'req-1', reservationNumber: 'RES-X' })).rejects.toThrow('Failed to create booking');
    findOne.mockRejectedValue(dbError);
    await expect(repo.create({ requesterId: 'req-1' })).rejects.toBe(dbError);
    expect(captureException).toHaveBeenCalled();
  });

  it('met à jour, mappe ou signale un document absent', async () => {
    expect(await repo.update(OID, { status: 'CONFIRMED' })).toBeNull();
    const doc = bookingDoc({ status: 'CONFIRMED' });
    findOneAndUpdate.mockResolvedValue(doc);
    expect((await repo.update(OID, { status: 'CONFIRMED' }))?.status).toBe('CONFIRMED');
    findOneAndUpdate.mockResolvedValueOnce({ value: doc, ok: 1, lastErrorObject: { n: 1 } });
    expect((await repo.update(OID, { status: 'CONFIRMED' }))?.id).toBe(OID);

    findOneAndUpdate.mockResolvedValueOnce({ status: 12, _id: new ObjectId(OID) });
    expect(await repo.update(OID, { status: 'CONFIRMED' })).toBeNull();

    findOneAndUpdate.mockResolvedValue(null);
    expect(await repo.updateStatus(OID, 'FINISHED')).toBe(false);
    findOneAndUpdate.mockResolvedValue(doc);
    expect(await repo.updateStatus(OID, 'FINISHED')).toBe(true);
    findOneAndUpdate.mockRejectedValue(dbError);
    await expect(repo.update(OID, {})).rejects.toBe(dbError);
    await expect(repo.updateStatus(OID, 'CANCELLED')).rejects.toBe(dbError);
  });

  it('pagine en tri normal, par montant et par progression', async () => {
    toArray.mockResolvedValue([bookingDoc()]);
    countDocuments.mockResolvedValue(3);
    const normal = await repo.findWithPagination({ status: 'PENDING' }, { limit: 1, page: 1, sort: { createdAt: 1 } });
    expect(normal.pagination).toMatchObject({ hasNext: true, hasPrev: false, pages: 3 });
    const mid = await repo.findWithPagination({}, { limit: 1, page: 1, offset: 2 });
    expect(mid.pagination.hasPrev).toBe(true);
    const defaults = await repo.findWithPagination();
    expect(defaults.pagination.limit).toBe(50);

    aggregates.push([{ total: 4 }], [bookingDoc()], [{ total: 0 }], [bookingDoc()]);
    const asc = await repo.findWithPagination({}, { limit: 2, page: 1, sort: { 'metadata.totalAmount': 1 } });
    expect(asc.total).toBe(4);
    const desc = await repo.findWithPagination({}, { limit: 2, page: 1, sort: { 'metadata.totalAmount': -1 } });
    expect(desc.total).toBe(0);

    aggregates.push([{}], [bookingDoc()], [], [bookingDoc()]);
    const stepAsc = await repo.findWithPagination({}, { limit: 2, page: 1, sort: { 'metadata.currentStep': 1 } });
    expect(stepAsc.data).toHaveLength(1);
    const stepDesc = await repo.findWithPagination({}, { limit: 2, page: 1, sort: { 'metadata.currentStep': -1 } });
    expect(stepDesc.total).toBe(0);

    countDocuments.mockRejectedValue(dbError);
    await expect(repo.findWithPagination()).rejects.toBe(dbError);
    expect(captureException).toHaveBeenCalled();
  });

  it('filtre les réservations et les rendez-vous à venir', async () => {
    toArray.mockResolvedValue([bookingDoc()]);
    countDocuments.mockResolvedValue(1);
    const from = new Date('2026-01-01T00:00:00Z');
    const to = new Date('2026-02-01T00:00:00Z');
    const filters: BookingFilters = {
      requesterId: 'req',
      providerId: 'pro',
      serviceId: 'svc',
      serviceType: 'HEALTH',
      status: 'PENDING',
      dateFrom: from,
      dateTo: to,
      paymentStatus: 'paid',
      'metadata.note': 'vip',
    };
    expect((await repo.findBookingsWithFilters(filters, { limit: 10, page: 2, sort: { createdAt: 1 } })).total).toBe(1);
    await repo.findBookingsWithFilters({ dateFrom: from }, { limit: 10, page: 2, offset: 5, sort: { createdAt: -1 } });
    await repo.findBookingsWithFilters({ dateTo: to }, { limit: 10, page: 1 });
    await repo.findBookingsWithFilters({ requesterId: 'req', ghost: undefined });
    expect((await repo.findByRequester('req', { limit: 5, page: 1 })).data).toHaveLength(1);
    expect((await repo.findByProvider('pro')).total).toBe(1);
    expect((await repo.findByStatus('PENDING')).pagination.page).toBe(1);
    expect((await repo.findUpcoming({ limit: 5, page: 1 })).total).toBe(1);

    countDocuments.mockRejectedValue(dbError);
    await expect(repo.findBookingsWithFilters({})).rejects.toBe(dbError);
    await expect(repo.findUpcoming()).rejects.toBe(dbError);
  });

  it('rattache les réservations invité ou ignore celles sans identifiant', async () => {
    const first = new ObjectId();
    const second = new ObjectId();
    toArray.mockResolvedValueOnce([
      { _id: first },
      { requesterId: 'guest-x' },
      { _id: second },
    ]);
    findOneAndUpdate.mockResolvedValueOnce(bookingDoc()).mockResolvedValueOnce(null);
    const linked = await repo.linkGuestBookingsToUser('user-1', 'Ada@Test.fr');
    expect(linked).toBe(1);
    expect(find).toHaveBeenCalledWith({
      requesterId: { $regex: /^guest-/ },
      'metadata.clientEmail': 'ada@test.fr',
    });

    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.linkGuestBookingsToUser('user-1', 'a@b.c')).rejects.toBe(dbError);
    expect(captureException).toHaveBeenCalled();
  });

  it('propage les erreurs de lecture et d’écriture', async () => {
    findOne.mockRejectedValue(dbError);
    find.mockImplementation(() => { throw dbError; });
    countDocuments.mockRejectedValue(dbError);
    deleteOne.mockRejectedValue(dbError);
    await expect(repo.findById(OID)).rejects.toBe(dbError);
    await expect(repo.findAll()).rejects.toBe(dbError);
    await expect(repo.findOne({})).rejects.toBe(dbError);
    await expect(repo.count()).rejects.toBe(dbError);
    await expect(repo.exists(OID)).rejects.toBe(dbError);
    await expect(repo.delete(OID)).rejects.toBe(dbError);
    await expect(repo.findByRequester('req')).rejects.toBe(dbError);
    expect(captureException).toHaveBeenCalled();
  });

  it('couvre agrégats vides, destinataires partiels et filtres déjà présents', async () => {
    aggregates.push([], [bookingDoc()]);
    const emptyCount = await repo.findWithPagination({}, { limit: 2, page: 1, sort: { 'metadata.totalAmount': 1 } });
    expect(emptyCount.total).toBe(0);

    aggregates.push([{ total: null }], [bookingDoc()]);
    const nullTotal = await repo.findWithPagination({}, { limit: 2, page: 1, sort: { 'metadata.totalAmount': -1 } });
    expect(nullTotal.total).toBe(0);

    readDoc = bookingDoc({
      recipient: { firstName: null, lastName: undefined, phone: null },
      beneficiary: { firstName: null, lastName: null, phone: undefined },
    });
    const mapped = await repo.findById(OID);
    expect(mapped?.recipient).toEqual({ firstName: '', lastName: '', phone: '' });
    expect(mapped?.beneficiary).toEqual({ firstName: '', lastName: '', phone: '' });
    expect(mapped?.beneficiary).not.toHaveProperty('email');

    toArray.mockResolvedValue([bookingDoc()]);
    countDocuments.mockResolvedValue(1);
    await repo.findBookingsWithFilters(
      { status: 'PENDING', 'metadata.note': 'vip', ghost: undefined } as BookingFilters,
      { limit: 0, page: 1 },
    );
    await repo.findBookingsWithFilters({ dateTo: new Date('2026-02-01T00:00:00Z') });
  });

  it('tri vide, filtre paiement déjà présent et email bénéficiaire', async () => {
    toArray.mockResolvedValue([bookingDoc()]);
    countDocuments.mockResolvedValue(1);

    // sort: {} → Object.keys vide → repli createdAt:-1
    await repo.findBookingsWithFilters({}, { limit: 5, page: 1, sort: {} });
    expect(find).toHaveBeenCalled();

    // byPaymentStatus pose metadata.paymentStatus ; la clé dupliquée saute le where
    await repo.findBookingsWithFilters({
      paymentStatus: 'paid',
      'metadata.paymentStatus': 'paid',
    } as BookingFilters);

    readDoc = bookingDoc({
      recipient: { firstName: 'Ada', lastName: 'Lovelace', phone: '01' },
      beneficiary: {
        firstName: 'Charles',
        lastName: 'Babbage',
        phone: '02',
        email: 'charles@engine.test',
      },
    });
    const withEmail = await repo.findById(OID);
    expect(withEmail?.recipient).toMatchObject({ firstName: 'Ada', lastName: 'Lovelace', phone: '01' });
    expect(withEmail?.beneficiary).toMatchObject({
      firstName: 'Charles',
      email: 'charles@engine.test',
    });
  });
});
