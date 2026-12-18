/**
 * Filtres de réclamations : libellés et changements de chaque liste.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import ComplaintsFilters from '@/components/complaints/ComplaintsFilters';

describe('ComplaintsFilters', () => {
  it('traduit chaque statut, type et priorité, y compris le repli', () => {
    const onFilterChange = vi.fn();
    render(
      <ComplaintsFilters
        filters={{ searchTerm: '', status: 'all', type: 'all', priority: 'all' }}
        onFilterChange={onFilterChange}
        availableStatuses={['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']}
        availableTypes={['QUALITY', 'DELAY', 'BILLING', 'OTHER']}
        availablePriorities={['HIGH', 'MEDIUM', 'LOW']}
      />,
    );

    expect(screen.getByRole('option', { name: 'Ouverte' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'En cours' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Résolue' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Fermée' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Qualité' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Retard' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Facturation' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Communication' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Élevée' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Moyenne' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Faible' })).toBeInTheDocument();

    fireEvent.change(screen.getByTitle('Statut'), { target: { value: 'RESOLVED' } });
    fireEvent.change(screen.getByTitle('Type'), { target: { value: 'BILLING' } });
    fireEvent.change(screen.getByTitle('Priorité'), { target: { value: 'LOW' } });

    expect(onFilterChange).toHaveBeenCalledWith('status', 'RESOLVED');
    expect(onFilterChange).toHaveBeenCalledWith('type', 'BILLING');
    expect(onFilterChange).toHaveBeenCalledWith('priority', 'LOW');
  });
});
