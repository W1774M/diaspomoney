/**
 * Détail d'une réservation : nom de la personne qui l'a prise en charge.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getBookingById, getUserProfile } = vi.hoisted(() => ({
  getBookingById: vi.fn(),
  getUserProfile: vi.fn(),
}));

vi.mock('@/services/booking/booking.service', () => ({ bookingService: { getBookingById } }));
vi.mock('@/services/user/user.service', () => ({ userService: { getUserProfile } }));
vi.mock('@/lib/mappers', () => ({ bookingMapper: { map: (booking: unknown) => booking } }));

import { getBookingDetailsUseCase } from '@/services/booking/get-booking-details.use-case';

const bookingId = '507f1f77bcf86cd799439011';
const read = (userId = 'client-1') =>
  getBookingDetailsUseCase({ bookingId, userId, roles: ['CUSTOMER'] });

describe('getBookingDetailsUseCase — prise en charge', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getBookingById.mockResolvedValue({
      id: bookingId,
      requesterId: 'client-1',
      metadata: { takenChargeBy: 'agent-1' },
    });
  });

  it('n’expose que le nom de l’agent', async () => {
    getUserProfile.mockResolvedValue({ firstName: 'Awa', lastName: 'Diop', email: 'awa@test.fr', phone: '06' });
    const booking = await read();
    expect(booking.metadata).toEqual({ takenChargeBy: 'agent-1', takenChargeByName: 'Awa Diop' });
  });

  it('reste lisible si le compte de l’agent n’existe plus', async () => {
    getUserProfile.mockRejectedValue(new Error('Utilisateur non trouvé'));
    const booking = await read();
    expect(booking.metadata).toEqual({ takenChargeBy: 'agent-1' });
  });

  it('refuse un autre client sans lire le profil de l’agent', async () => {
    await expect(read('client-2')).rejects.toMatchObject({ statusCode: 403 });
    expect(getUserProfile).not.toHaveBeenCalled();
  });
});
