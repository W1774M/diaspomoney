import { ApiError, ApiErrors } from '@/lib/api/error-handler';
import { DATABASE, ROLES } from '@/lib/constants';
import { getMongoClient } from '@/lib/database/mongodb';
import { bookingMapper } from '@/lib/mappers';
import { bookingService } from '@/services/booking/booking.service';
import { userService } from '@/services/user/user.service';
import mongoose from 'mongoose';
import { ObjectId } from 'mongodb';

interface GetBookingDetailsInput {
  bookingId: string;
  userId: string;
  roles: string[];
}

function canAccessBookingDirectly({
  roles,
  userId,
  providerId,
  requesterId,
}: {
  roles: string[];
  userId: string;
  providerId: string | undefined;
  requesterId: string | undefined;
}): boolean {
  const isAdmin = roles.includes(ROLES.ADMIN) || roles.includes(ROLES.SUPERADMIN);
  const isProvider = roles.includes(ROLES.PROVIDER);
  const isCustomer = roles.includes(ROLES.CUSTOMER);

  return (
    isAdmin ||
    (isProvider && providerId === userId) ||
    (isCustomer && requesterId === userId)
  );
}

async function isProviderInCsmPortfolio(userId: string, providerId?: string): Promise<boolean> {
  if (!providerId) {
    return false;
  }

  const client = await getMongoClient();
  const db = client.db();
  const users = db.collection(DATABASE.COLLECTIONS.USERS);
  const csm = await users.findOne(
    { _id: new ObjectId(userId) },
    { projection: { csmPortfolioProviderIds: 1 } },
  );
  const ids = (csm?.['csmPortfolioProviderIds'] as string[] | undefined) || [];

  return ids.includes(providerId);
}

/**
 * Nom de la personne qui a pris en charge la réservation (absent des anciennes réservations).
 * Seul le nom est exposé : le client ne peut pas lire le profil d'un membre de l'équipe.
 */
async function withTakenChargeByName<T extends { metadata?: unknown }>(booking: T): Promise<T> {
  const metadata = (booking.metadata ?? {}) as Record<string, unknown>;
  const takenChargeBy = metadata['takenChargeBy'];
  if (typeof takenChargeBy !== 'string' || !takenChargeBy || metadata['takenChargeByName']) {
    return booking;
  }

  try {
    const { firstName, lastName } = await userService.getUserProfile(takenChargeBy);
    const takenChargeByName = `${firstName || ''} ${lastName || ''}`.trim();
    return takenChargeByName
      ? { ...booking, metadata: { ...metadata, takenChargeByName } }
      : booking;
  } catch {
    // Compte supprimé : la réservation reste consultable, sans le nom.
    return booking;
  }
}

export async function getBookingDetailsUseCase({
  bookingId,
  userId,
  roles,
}: GetBookingDetailsInput) {
  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    throw new ApiError(400, 'ID de réservation invalide', 'VALIDATION_ERROR', { bookingId: bookingId });
  }

  const booking = await bookingService.getBookingById(bookingId);

  if (!booking) {
    throw new ApiError(404, 'Réservation non trouvée', 'NOT_FOUND');
  }

  const mappedBooking = bookingMapper.map(booking as any);
  const providerId = (mappedBooking as any).providerId as string | undefined;
  const requesterId = (mappedBooking as any).requesterId as string | undefined;

  if (
    canAccessBookingDirectly({ roles, userId, providerId, requesterId }) ||
    (roles.includes(ROLES.CSM) && await isProviderInCsmPortfolio(userId, providerId))
  ) {
    return withTakenChargeByName(mappedBooking);
  }

  throw ApiErrors.FORBIDDEN;
}
