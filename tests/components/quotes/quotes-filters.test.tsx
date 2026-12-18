/**
 * Filtres devis : recherche, statut et date.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import QuotesFilters from '@/components/quotes/QuotesFilters';

describe('QuotesFilters', () => {
  it('propage recherche, statut et date', () => {
    const setSearchTerm = vi.fn();
    const setStatusFilter = vi.fn();
    const setDateFilter = vi.fn();
    render(
      <QuotesFilters
        searchTerm=""
        setSearchTerm={setSearchTerm}
        statusFilter="ALL"
        setStatusFilter={setStatusFilter}
        dateFilter=""
        setDateFilter={setDateFilter}
      />,
    );

    fireEvent.change(screen.getByLabelText('Rechercher'), { target: { value: 'Q-9' } });
    fireEvent.change(screen.getByLabelText('Statut'), { target: { value: 'APPROVED' } });
    fireEvent.change(screen.getByLabelText('Date de création'), {
      target: { value: '2026-02-10' },
    });

    expect(setSearchTerm).toHaveBeenCalledWith('Q-9');
    expect(setStatusFilter).toHaveBeenCalledWith('APPROVED');
    expect(setDateFilter).toHaveBeenCalledWith('2026-02-10');
  });

  it('affiche les valeurs contrôlées', () => {
    render(
      <QuotesFilters
        searchTerm="devis"
        setSearchTerm={vi.fn()}
        statusFilter="REJECTED"
        setStatusFilter={vi.fn()}
        dateFilter="2026-04-01"
        setDateFilter={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Rechercher')).toHaveValue('devis');
    expect(screen.getByLabelText('Statut')).toHaveValue('REJECTED');
    expect(screen.getByLabelText('Date de création')).toHaveValue('2026-04-01');
  });
});
