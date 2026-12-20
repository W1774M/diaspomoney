/**
 * Branches restantes de getBookingDetailsUseCase (rôles, CSM, validation).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';

const { getBookingById, getUserProfile, findOne, getMongoClient } = vi.hoisted(() => {
  const findOne = vi.fn();
  return {
    getBookingById: vi.fn(),
    getUserProfile: vi.fn(),
    findOne,
    getMongoClient: vi.fn(async () => ({
      db: () => ({
        collection: () => ({ findOne }),
      }),
    })),
  };
});

vi.mock('@/services/booking/booking.service', () => ({
  bookingService: { getBookingById },
}));
vi.mock('@/services/user/user.service', () => ({
  userService: { getUserProfile },
}));
vi.mock('@/lib/mappers', () => ({
  bookingMapper: { map: (booking: unknown) => booking },
}));
vi.mock('@/lib/database/mongodb', () => ({ getMongoClient }));

import { getBookingDetailsUseCase } from '@/services/booking/get-booking-details.use-case';
import { ROLES } from '@/lib/constants';

const bookingId = '507f1f77bcf86cd799439011';

describe('getBookingDetailsUseCase — branches complémentaires', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getBookingById.mockResolvedValue({
      id: bookingId,
      requesterId: 'client-1',
      providerId: 'pro-1',
      metadata: {},
    });
    findOne.mockResolvedValue(null);
  });

  it('refuse un id invalide et une réservation absente', async () => {
    await expect(
      getBookingDetailsUseCase({ bookingId: 'bad', userId: 'u', roles: [ROLES.ADMIN] }),
    ).rejects.toMatchObject({ statusCode: 400 });

    getBookingById.mockResolvedValueOnce(null);
    await expect(
      getBookingDetailsUseCase({ bookingId, userId: 'u', roles: [ROLES.ADMIN] }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('autorise admin, prestataire et client', async () => {
    await expect(
      getBookingDetailsUseCase({ bookingId, userId: 'any', roles: [ROLES.ADMIN] }),
    ).resolves.toMatchObject({ id: bookingId });

    await expect(
      getBookingDetailsUseCase({ bookingId, userId: 'pro-1', roles: [ROLES.PROVIDER] }),
    ).resolves.toMatchObject({ providerId: 'pro-1' });

    await expect(
      getBookingDetailsUseCase({ bookingId, userId: 'client-1', roles: [ROLES.CUSTOMER] }),
    ).resolves.toMatchObject({ requesterId: 'client-1' });
  });

  it('autorise un CSM dont le prestataire est dans le portefeuille', async () => {
    const csmId = new ObjectId().toString();
    findOne.mockResolvedValueOnce({ csmPortfolioProviderIds: ['pro-1', 'pro-2'] });
    await expect(
      getBookingDetailsUseCase({ bookingId, userId: csmId, roles: [ROLES.CSM] }),
    ).resolves.toMatchObject({ id: bookingId });
    expect(getMongoClient).toHaveBeenCalled();

    findOne.mockResolvedValueOnce({ csmPortfolioProviderIds: ['autre'] });
    await expect(
      getBookingDetailsUseCase({ bookingId, userId: csmId, roles: [ROLES.CSM] }),
    ).rejects.toMatchObject({ statusCode: 403 });

    getBookingById.mockResolvedValueOnce({
      id: bookingId,
      requesterId: 'client-1',
      metadata: {},
    });
    await expect(
      getBookingDetailsUseCase({ bookingId, userId: csmId, roles: [ROLES.CSM] }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('complète le nom de prise en charge ou le laisse absent', async () => {
    getBookingById.mockResolvedValueOnce({
      id: bookingId,
      requesterId: 'client-1',
      metadata: { takenChargeBy: 'agent-1', takenChargeByName: 'Déjà là' },
    });
    const cached = await getBookingDetailsUseCase({
      bookingId,
      userId: 'client-1',
      roles: [ROLES.CUSTOMER],
    });
    expect(cached.metadata).toEqual({ takenChargeBy: 'agent-1', takenChargeByName: 'Déjà là' });
    expect(getUserProfile).not.toHaveBeenCalled();

    getBookingById.mockResolvedValueOnce({
      id: bookingId,
      requesterId: 'client-1',
      metadata: { takenChargeBy: 'agent-2' },
    });
    getUserProfile.mockResolvedValueOnce({ firstName: '', lastName: '' });
    const emptyName = await getBookingDetailsUseCase({
      bookingId,
      userId: 'client-1',
      roles: [ROLES.CUSTOMER],
    });
    expect(emptyName.metadata).toEqual({ takenChargeBy: 'agent-2' });

    getBookingById.mockResolvedValueOnce({
      id: bookingId,
      requesterId: 'client-1',
      metadata: { takenChargeBy: 12 },
    });
    const nonString = await getBookingDetailsUseCase({
      bookingId,
      userId: 'client-1',
      roles: [ROLES.CUSTOMER],
    });
    expect(nonString.metadata).toEqual({ takenChargeBy: 12 });
  });
});
