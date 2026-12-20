/**
 * Filtres factures : recherche, statut et date.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import InvoicesFilters from '@/components/invoices/InvoicesFilters';

describe('InvoicesFilters', () => {
  it('propage recherche, statut et date', () => {
    const setSearchTerm = vi.fn();
    const setStatusFilter = vi.fn();
    const setDateFilter = vi.fn();
    render(
      <InvoicesFilters
        searchTerm=""
        setSearchTerm={setSearchTerm}
        statusFilter="ALL"
        setStatusFilter={setStatusFilter}
        dateFilter=""
        setDateFilter={setDateFilter}
      />,
    );

    fireEvent.change(screen.getByLabelText('Rechercher'), { target: { value: 'INV-1' } });
    fireEvent.change(screen.getByLabelText('Statut'), { target: { value: 'PAID' } });
    fireEvent.change(screen.getByLabelText("Date d'émission"), {
      target: { value: '2026-01-15' },
    });

    expect(setSearchTerm).toHaveBeenCalledWith('INV-1');
    expect(setStatusFilter).toHaveBeenCalledWith('PAID');
    expect(setDateFilter).toHaveBeenCalledWith('2026-01-15');
  });

  it('affiche les valeurs contrôlées', () => {
    render(
      <InvoicesFilters
        searchTerm="fac"
        setSearchTerm={vi.fn()}
        statusFilter="OVERDUE"
        setStatusFilter={vi.fn()}
        dateFilter="2026-03-01"
        setDateFilter={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Rechercher')).toHaveValue('fac');
    expect(screen.getByLabelText('Statut')).toHaveValue('OVERDUE');
    expect(screen.getByLabelText("Date d'émission")).toHaveValue('2026-03-01');
  });
});
