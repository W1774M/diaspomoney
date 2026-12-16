/**
 * Branches de formatage des commandes actives.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BOOKING_STATUSES } from '@/lib/constants';
import { UserRole } from '@/lib/types';

const h = vi.hoisted(() => {
  const log = {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  };
  return {
    log,
    childLogger: vi.fn((..._args: unknown[]) => log),
    bookings: { findBookingsWithFilters: vi.fn() },
    users: { findById: vi.fn() },
    conversations: { findByParticipants: vi.fn() },
  };
});

vi.mock('@/lib/logger', () => ({
  childLogger: (...args: unknown[]) => h.childLogger(...args),
  logger: h.log,
}));
vi.mock('@/repositories', () => ({
  getBookingRepository: () => h.bookings,
  getUserRepository: () => h.users,
  getConversationRepository: () => h.conversations,
}));

import { getActiveOrdersUseCase } from '@/services/orders/get-active-orders.use-case';

const created = new Date('2026-03-01T10:00:00.000Z');

describe('getActiveOrdersUseCase', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    h.childLogger.mockReturnValue(h.log);
    h.users.findById.mockImplementation(async (...args: unknown[]) => {
      const id = String(args[0] ?? '');
      if (id === 'prov-throw') {
        throw new Error('user down');
      }
      const directory: Record<string, Record<string, unknown>> = {
        'prov-full': {
          roles: [UserRole.PROVIDER],
          name: 'Dr House',
          firstName: 'Greg',
          lastName: 'House',
          avatar: 'https://cdn.example/a.png',
        },
        'prov-name': {
          roles: [UserRole.PROVIDER],
          name: 'Clinique',
        },
        'prov-names': {
          roles: [UserRole.PROVIDER],
          name: '',
          firstName: 'Ada',
          lastName: 'Lovelace',
        },
        'prov-first': {
          roles: [UserRole.PROVIDER],
          name: '',
          firstName: 'Ada',
        },
        'prov-last': {
          roles: [UserRole.PROVIDER],
          name: '',
          lastName: 'Lovelace',
        },
        'prov-blank': {
          roles: [UserRole.PROVIDER],
          name: '',
          avatar: 12,
        },
        'prov-customer': {
          roles: [UserRole.CUSTOMER],
          name: 'Client',
        },
      };
      return directory[id] ?? null;
    });
    h.conversations.findByParticipants.mockImplementation(async (...args: unknown[]) => {
      const ids = (args[0] ?? []) as string[];
      const providerId = ids[1];
      if (providerId === 'prov-conv-throw') {
        throw new Error('conversation');
      }
      if (providerId === 'prov-conv-noid') {
        return { title: 'sans id' };
      }
      if (providerId === 'prov-conv-null') {
        return null;
      }
      if (providerId === 'prov-full') {
        return { _id: { toString: () => 'conv-1' } };
      }
      return null;
    });
  });

  it('ne garde que les statuts actifs et retourne une liste vide', async () => {
    h.bookings.findBookingsWithFilters.mockResolvedValue({
      data: [
        { id: 'd1', _id: 'd1', status: BOOKING_STATUSES.DRAFT, providerId: 'prov-full', createdAt: created, updatedAt: created },
        { id: 'f1', _id: 'f1', status: BOOKING_STATUSES.FINISHED, providerId: 'prov-full', createdAt: created, updatedAt: created },
        { id: 'c1', _id: 'c1', status: BOOKING_STATUSES.CANCELLED, providerId: 'prov-full', createdAt: created, updatedAt: created },
      ],
      total: 3,
      pagination: { limit: 100, page: 1, offset: 0 },
    } as never);

    await expect(getActiveOrdersUseCase('user-1')).resolves.toEqual([]);
    expect(h.users.findById).not.toHaveBeenCalled();
    expect(h.log.info).toHaveBeenCalledWith(
      { userId: 'user-1', orderCount: 0 },
      'Active orders retrieved successfully',
    );
  });

  it('formate prestataire, bénéficiaire, conversation et dates', async () => {
    const bookings = [
      {
        id: 'bk-confirmed-001',
        _id: 'bk-confirmed-001',
        status: BOOKING_STATUSES.CONFIRMED,
        providerId: 'prov-full',
        reservationNumber: 'RSV-9',
        createdAt: created,
        updatedAt: created,
        selectedService: {
          name: 'Consultation',
          description: 'Visite',
          price: 80,
          type: 'health',
        },
        beneficiary: { firstName: 'Awa', lastName: 'Diallo', phone: '+221' },
        metadata: { paymentStatus: 'paid' },
      },
      {
        id: 'bk-pending-0002',
        _id: 'bk-pending-0002',
        status: BOOKING_STATUSES.PENDING,
        providerId: 'prov-name',
        createdAt: '2026-04-02T08:00:00.000Z',
        updatedAt: '2026-04-02T08:00:00.000Z',
        selectedService: { name: 'Soin', description: '', price: 0, type: 'health' },
        recipient: { firstName: 'Moussa', lastName: 'Ba', phone: '' },
      },
      {
        id: 'bk-pending-0003',
        _id: 'bk-pending-0003',
        status: BOOKING_STATUSES.PENDING,
        providerId: 'prov-names',
        createdAt: created,
        updatedAt: created,
        selectedService: { name: 'Analyse', type: 'health' },
        beneficiary: { firstName: 'Fatou', lastName: '', phone: '' },
      },
      {
        id: 'bk-pending-0004',
        _id: 'bk-pending-0004',
        status: BOOKING_STATUSES.PENDING,
        providerId: 'prov-last',
        createdAt: created,
        updatedAt: created,
        beneficiary: { firstName: '', lastName: 'Ndiaye', phone: '77' },
      },
      {
        id: 'bk-pending-0005',
        _id: 'bk-pending-0005',
        status: BOOKING_STATUSES.PENDING,
        providerId: 'prov-first',
        createdAt: created,
        updatedAt: created,
      },
      {
        id: 'bk-blank',
        _id: 'bk-blank',
        status: BOOKING_STATUSES.CONFIRMED,
        providerId: 'prov-blank',
        createdAt: created,
        updatedAt: created,
        beneficiary: { firstName: '', lastName: '', phone: '1' },
        recipient: { firstName: 'Ignore', lastName: 'Moi', phone: '2' },
        metadata: { paymentStatus: '' },
      },
      {
        id: 'bk-missing',
        _id: 'bk-missing',
        status: BOOKING_STATUSES.PENDING,
        providerId: 'prov-missing',
        createdAt: created,
        updatedAt: created,
      },
      {
        id: 'bk-customer',
        _id: 'bk-customer',
        status: BOOKING_STATUSES.PENDING,
        providerId: 'prov-customer',
        createdAt: created,
        updatedAt: created,
      },
      {
        id: 'bk-throw',
        _id: 'bk-throw',
        status: BOOKING_STATUSES.PENDING,
        providerId: 'prov-throw',
        createdAt: created,
        updatedAt: created,
      },
      {
        id: '',
        _id: 'only-mongo-id',
        status: BOOKING_STATUSES.PENDING,
        providerId: 'prov-conv-throw',
        createdAt: created,
        updatedAt: created,
      },
      {
        id: 'bk-noid',
        _id: 'bk-noid',
        status: BOOKING_STATUSES.PENDING,
        providerId: 'prov-conv-noid',
        createdAt: created,
        updatedAt: created,
        selectedService: { name: '', type: 'health' },
      },
      {
        id: 'bk-null-conv',
        _id: 'bk-null-conv',
        status: BOOKING_STATUSES.CONFIRMED,
        providerId: 'prov-conv-null',
        createdAt: created,
        updatedAt: created,
      },
      {
        id: '',
        _id: '',
        status: BOOKING_STATUSES.PENDING,
        providerId: 'prov-full',
        createdAt: undefined,
        updatedAt: undefined,
      },
      {
        id: 'bk-dup',
        _id: 'bk-dup',
        status: BOOKING_STATUSES.PENDING,
        providerId: 'prov-full',
        reservationNumber: '',
        createdAt: created,
        updatedAt: created,
      },
      {
        id: 'bk-empty-provider',
        _id: 'bk-empty-provider',
        status: BOOKING_STATUSES.PENDING,
        providerId: '',
        createdAt: created,
        updatedAt: created,
      },
    ];

    h.bookings.findBookingsWithFilters.mockResolvedValue({
      data: bookings,
      total: bookings.length,
      pagination: { limit: 100, page: 1, offset: 0 },
    } as never);

    const orders = await getActiveOrdersUseCase('user-1');
    const byId = new Map(orders.map((order) => [order._id, order]));

    const confirmed = byId.get('bk-confirmed-001');
    expect(confirmed).toMatchObject({
      orderNumber: 'RSV-9',
      serviceName: 'Consultation',
      serviceDescription: 'Visite',
      providerName: 'Dr House',
      providerAvatar: 'https://cdn.example/a.png',
      status: 'confirmed',
      amount: 80,
      paymentStatus: 'paid',
      conversationId: 'conv-1',
      beneficiary: { firstName: 'Awa', lastName: 'Diallo', phone: '+221' },
      createdAt: created.toISOString(),
    });
    expect(confirmed?.progress.steps[0]?.status).toBe('completed');
    expect(confirmed?.progress.steps[0]?.completedAt).toEqual(created);
    expect(confirmed?.progress.percentage).toBe(25);
    expect(confirmed?.assignedProviders[0]?.avatar).toBe('https://cdn.example/a.png');

    const pending = byId.get('bk-pending-0002');
    expect(pending).toMatchObject({
      providerName: 'Clinique',
      status: 'pending',
      amount: 0,
      paymentStatus: 'pending',
      createdAt: '2026-04-02T08:00:00.000Z',
      beneficiary: { firstName: 'Moussa', lastName: 'Ba', phone: '' },
    });
    expect(pending?.serviceDescription).toBeUndefined();
    expect(pending?.providerAvatar).toBeUndefined();
    expect(pending?.conversationId).toBeUndefined();
    expect(pending?.progress.steps[0]?.status).toBe('pending');
    expect(pending?.progress.steps[0]?.completedAt).toBeUndefined();

    expect(byId.get('bk-pending-0003')).toMatchObject({
      providerName: 'Ada Lovelace',
      serviceName: 'Analyse',
      beneficiary: { firstName: 'Fatou', lastName: '', phone: '' },
      amount: 0,
    });
    expect(byId.get('bk-pending-0004')?.providerName).toBe('Lovelace');
    expect(byId.get('bk-pending-0004')?.beneficiary).toEqual({
      firstName: '',
      lastName: 'Ndiaye',
      phone: '77',
    });
    expect(byId.get('bk-pending-0005')?.providerName).toBe('Ada');
    expect(byId.get('bk-blank')?.providerName).toBe('Prestataire');
    expect(byId.get('bk-blank')?.beneficiary).toBeUndefined();
    expect(byId.get('bk-blank')?.providerAvatar).toBeUndefined();
    expect(byId.get('bk-blank')?.paymentStatus).toBe('pending');
    expect(byId.get('bk-missing')?.providerName).toBe('Prestataire');
    expect(byId.get('bk-customer')?.providerName).toBe('Prestataire');
    expect(byId.get('bk-throw')?.providerName).toBe('Prestataire');
    expect(byId.get('only-mongo-id')?.orderNumber).toBe('CMD-ngo-id');
    expect(byId.get('only-mongo-id')?.conversationId).toBeUndefined();
    expect(byId.get('bk-noid')).toMatchObject({
      serviceName: 'Service de santé',
      providerName: 'Prestataire',
    });
    expect(byId.get('bk-noid')?.conversationId).toBeUndefined();
    expect(byId.get('bk-null-conv')?.status).toBe('confirmed');
    expect(byId.get('bk-null-conv')?.conversationId).toBeUndefined();

    const anonymous = orders.find((order) => order._id === '');
    expect(anonymous?.orderNumber).toBe('CMD-');
    expect(anonymous?.conversationId).toBeUndefined();
    expect(anonymous?.providerName).toBe('Dr House');
    expect(anonymous?.createdAt).toEqual(expect.any(String));

    const duplicate = byId.get('bk-dup');
    expect(duplicate?.orderNumber).toBe('CMD-bk-dup');
    expect(duplicate?.conversationId).toBe('conv-1');
    expect(duplicate?.providerName).toBe('Dr House');

    expect(byId.get('bk-empty-provider')).toMatchObject({
      providerId: '',
      providerName: 'Prestataire',
    });
    expect(h.users.findById).not.toHaveBeenCalledWith('');
  });
});
