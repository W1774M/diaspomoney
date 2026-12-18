/**
 * Éléments de réservation visibles selon le rôle et les métadonnées.
 */
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  user: undefined as { id: string; roles?: string[] } | undefined,
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: auth.user }),
}));

import { useBookingSharedElements } from '@/hooks/bookings/useBookingSharedElements';

const booking = {
  providerId: 'prov-1',
  metadata: {},
} as never;

describe('useBookingSharedElements', () => {
  beforeEach(() => {
    auth.user = undefined;
  });

  it('autorise tout sans réservation ou sans compte', () => {
    const sansBooking = renderHook(() => useBookingSharedElements(null));
    expect(sansBooking.result.current.sharedElements).toBeNull();
    expect(sansBooking.result.current.isElementAllowed('paymentInfo')).toBe(true);

    auth.user = { id: 'u1', roles: ['CUSTOMER'] };
    const sansUser = renderHook(() => useBookingSharedElements(undefined));
    expect(sansUser.result.current.sharedElements).toBeNull();
  });

  it('montre tout à un admin, un super-admin, un client ou un autre prestataire', () => {
    for (const roles of [['ADMIN'], ['SUPERADMIN'], ['CUSTOMER'], []]) {
      auth.user = { id: 'prov-1', roles };
      const { result } = renderHook(() => useBookingSharedElements(booking));
      expect(result.current.sharedElements?.paymentInfo).toBe(true);
    }

    auth.user = { id: 'autre' };
    const autre = renderHook(() => useBookingSharedElements(booking));
    expect(autre.result.current.sharedElements?.clientInfo).toBe(true);
  });

  it('applique le partage du prestataire assigné, nouveau format puis ancien', () => {
    auth.user = { id: 'prov-1', roles: ['PROVIDER'] };
    const nouveau = renderHook(() =>
      useBookingSharedElements({
        providerId: 'prov-1',
        metadata: { sharedElementsWithProvider: { paymentInfo: false, clientInfo: true } },
      } as never),
    );
    expect(nouveau.result.current.isElementAllowed('paymentInfo')).toBe(false);
    expect(nouveau.result.current.isElementAllowed('serviceDetails')).toBe(true);

    const ancien = renderHook(() =>
      useBookingSharedElements({
        providerId: 'prov-1',
        metadata: { sharedElements: { appointmentInfo: false } },
      } as never),
    );
    expect(ancien.result.current.isElementAllowed('appointmentInfo')).toBe(false);

    const defaut = renderHook(() => useBookingSharedElements(booking));
    expect(defaut.result.current.sharedElements?.paymentInfo).toBe(false);
    expect(defaut.result.current.sharedElements?.clientInfo).toBe(true);
  });
});
