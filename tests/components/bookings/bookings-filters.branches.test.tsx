/**
 * Filtres réservations : statut, paiement, plage de dates.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import BookingsFilters from '@/components/bookings/BookingsFilters';

describe('BookingsFilters', () => {
  it('propage chaque filtre et les bornes de date', () => {
    const onFilterChange = vi.fn();
    render(
      <BookingsFilters
        filters={{
          searchTerm: '',
          status: 'ALL',
          paymentStatus: 'ALL',
          dateRange: { start: '', end: '' },
        }}
        onFilterChange={onFilterChange}
        availableStatuses={['PENDING', 'CONFIRMED']}
        availablePaymentStatuses={['PAID', 'UNPAID']}
      />,
    );

    fireEvent.change(screen.getByTitle('Statut'), { target: { value: 'PENDING' } });
    fireEvent.change(screen.getByTitle('Statut du paiement'), { target: { value: 'PAID' } });
    const dates = screen.getAllByDisplayValue('');
    fireEvent.change(dates[0]!, { target: { value: '2026-01-01' } });
    fireEvent.change(dates[1]!, { target: { value: '2026-01-31' } });

    expect(onFilterChange).toHaveBeenCalledWith('status', 'PENDING');
    expect(onFilterChange).toHaveBeenCalledWith('paymentStatus', 'PAID');
    expect(onFilterChange).toHaveBeenCalledWith('dateRange', { start: '2026-01-01', end: '' });
    expect(onFilterChange).toHaveBeenCalledWith('dateRange', { start: '', end: '2026-01-31' });
  });
});
