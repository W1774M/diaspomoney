/**
 * Branches restantes useBookingFilters : dates partielles, recipient absent, UNKNOWN.
 */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useBookingFilters } from '@/hooks/bookings/useBookingFilters';

const base = [
  {
    id: 'b1',
    _id: 'b1',
    reservationNumber: 'RES-001',
    requesterId: 'u1',
    providerId: 'p1',
    serviceId: 'svc-alpha',
    serviceType: 'HEALTH' as const,
    status: 'CONFIRMED',
    recipient: { firstName: 'John', lastName: 'Doe' },
    appointmentDate: '2024-01-15T10:00:00.000Z',
    createdAt: '2024-01-10T00:00:00.000Z',
    updatedAt: '2024-01-10T00:00:00.000Z',
    metadata: { paymentStatus: 'PAID' },
  },
  {
    id: 'b2',
    _id: 'b2',
    reservationNumber: 'RES-002',
    requesterId: 'u2',
    providerId: 'p2',
    serviceId: 'svc-beta',
    serviceType: 'HEALTH' as const,
    status: 'PENDING',
    // pas de recipient
    // pas d’appointmentDate → createdAt
    createdAt: '2024-03-01T00:00:00.000Z',
    updatedAt: '2024-03-01T00:00:00.000Z',
    // pas de paymentStatus → UNKNOWN
    metadata: {},
  },
  {
    id: 'b3',
    _id: 'b3',
    reservationNumber: undefined,
    requesterId: 'u3',
    providerId: 'p3',
    serviceId: undefined,
    serviceType: 'HEALTH' as const,
    status: 'CONFIRMED',
    recipient: { firstName: '', lastName: '' },
    appointmentDate: '2024-02-10T00:00:00.000Z',
    createdAt: '2024-02-01T00:00:00.000Z',
    updatedAt: '2024-02-01T00:00:00.000Z',
    metadata: { paymentStatus: 'PENDING' },
  },
] as any;

describe('useBookingFilters — branches', () => {
  it('extrait UNKNOWN et filtre le paiement', () => {
    const { result } = renderHook(() => useBookingFilters(base));
    expect(result.current.availablePaymentStatuses).toContain('UNKNOWN');

    act(() => {
      result.current.updateFilter('paymentStatus', 'UNKNOWN');
    });
    expect(result.current.filteredBookings).toHaveLength(1);
    expect(result.current.filteredBookings[0]?.id).toBe('b2');
    expect(result.current.hasActiveFilters).toBe(true);
  });

  it('filtre par plage début seule, fin seule, et hors plage', () => {
    const { result } = renderHook(() => useBookingFilters(base));

    act(() => {
      result.current.updateFilter('dateRange', { start: '2024-02-01', end: '' });
    });
    expect(result.current.filteredBookings.every((b) => b.id !== 'b1')).toBe(true);
    expect(result.current.hasActiveFilters).toBe(true);

    act(() => {
      result.current.updateFilter('dateRange', { start: '', end: '2024-01-20' });
    });
    expect(result.current.filteredBookings.map((b) => b.id)).toContain('b1');
    expect(result.current.filteredBookings.map((b) => b.id)).not.toContain('b2');

    act(() => {
      result.current.updateFilter('dateRange', {
        start: '2024-06-01',
        end: '2024-06-30',
      });
    });
    expect(result.current.filteredBookings).toHaveLength(0);
  });

  it('recherche sans correspondance et recipient partiel', () => {
    const { result } = renderHook(() => useBookingFilters(base));

    act(() => {
      result.current.updateFilter('searchTerm', 'introuvable-xyz');
    });
    expect(result.current.filteredBookings).toHaveLength(0);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('searchTerm', 'svc-beta');
    });
    expect(result.current.filteredBookings).toHaveLength(1);

    act(() => {
      result.current.updateFilter('status', 'CANCELLED');
    });
    expect(result.current.filteredBookings).toHaveLength(0);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('paymentStatus', 'PAID');
    });
    // b2 UNKNOWN ≠ PAID
    expect(result.current.filteredBookings.every((b) => b.metadata?.['paymentStatus'] === 'PAID')).toBe(
      true,
    );
  });

  it('active hasActiveFilters sur dateRange.end seul', () => {
    const { result } = renderHook(() => useBookingFilters(base));
    act(() => {
      result.current.updateFilter('dateRange', { start: '', end: '2024-12-31' });
    });
    expect(result.current.hasActiveFilters).toBe(true);
  });
});
