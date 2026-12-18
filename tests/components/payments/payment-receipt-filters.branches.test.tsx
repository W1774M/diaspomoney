/**
 * Filtres reçus : recherche, statut, tri et ordre asc/desc.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PaymentReceiptFilters } from '@/components/payments/PaymentReceiptFilters';

describe('PaymentReceiptFilters', () => {
  it('propage recherche, statut, tri et bascule l’ordre', () => {
    const onSearchChange = vi.fn();
    const onStatusFilterChange = vi.fn();
    const onSortByChange = vi.fn();
    const onSortOrderChange = vi.fn();

    const { rerender } = render(
      <PaymentReceiptFilters
        searchTerm=""
        onSearchChange={onSearchChange}
        statusFilter="all"
        onStatusFilterChange={onStatusFilterChange}
        sortBy="date"
        onSortByChange={onSortByChange}
        sortOrder="asc"
        onSortOrderChange={onSortOrderChange}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText('Rechercher...'), {
      target: { value: 'facture' },
    });
    fireEvent.change(screen.getByLabelText('Filtrer par statut'), {
      target: { value: 'paid' },
    });
    fireEvent.change(screen.getByLabelText('Trier par'), {
      target: { value: 'amount' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Croissant/ }));

    expect(onSearchChange).toHaveBeenCalledWith('facture');
    expect(onStatusFilterChange).toHaveBeenCalledWith('paid');
    expect(onSortByChange).toHaveBeenCalledWith('amount');
    expect(onSortOrderChange).toHaveBeenCalledWith('desc');

    rerender(
      <PaymentReceiptFilters
        searchTerm="x"
        onSearchChange={onSearchChange}
        statusFilter="failed"
        onStatusFilterChange={onStatusFilterChange}
        sortBy="service"
        onSortByChange={onSortByChange}
        sortOrder="desc"
        onSortOrderChange={onSortOrderChange}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Décroissant/ }));
    expect(onSortOrderChange).toHaveBeenCalledWith('asc');
  });
});
