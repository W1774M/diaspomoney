/**
 * Filtres bénéficiaires : relation vide, compte présent, absent ou indifférent.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import BeneficiariesFilters from '@/components/beneficiaries/BeneficiariesFilters';
import type { BeneficiaryFilters } from '@/lib/types';

describe('BeneficiariesFilters', () => {
  it('propage une relation, puis son effacement', () => {
    const onFilterChange = vi.fn();
    const { rerender } = render(
      <BeneficiariesFilters
        filters={{}}
        onFilterChange={onFilterChange}
        availableRelationships={['PARENT', 'CHILD']}
      />,
    );
    expect(screen.getByLabelText('Relation')).toHaveValue('');
    expect(screen.getByRole('option', { name: 'PARENT' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Relation'), { target: { value: 'CHILD' } });
    fireEvent.change(screen.getByLabelText('Relation'), { target: { value: '' } });
    expect(onFilterChange).toHaveBeenNthCalledWith(1, 'relationship', 'CHILD');
    expect(onFilterChange).toHaveBeenNthCalledWith(2, 'relationship', undefined);

    const filters: BeneficiaryFilters = { relationship: 'PARENT', hasAccount: true };
    rerender(
      <BeneficiariesFilters
        filters={filters}
        onFilterChange={onFilterChange}
        availableRelationships={['PARENT']}
      />,
    );
    expect(screen.getByLabelText('Relation')).toHaveValue('PARENT');
  });

  it('traduit le statut de compte vrai, faux, puis tous', () => {
    const onFilterChange = vi.fn();
    const { rerender } = render(
      <BeneficiariesFilters
        filters={{ hasAccount: false }}
        onFilterChange={onFilterChange}
        availableRelationships={[]}
      />,
    );
    const status = screen.getByLabelText('Statut du compte') as HTMLSelectElement;
    for (const value of ['true', 'false']) {
      const option = document.createElement('option');
      option.value = value;
      status.appendChild(option);
    }
    fireEvent.change(status, { target: { value: 'true' } });
    fireEvent.change(status, { target: { value: 'false' } });
    fireEvent.change(status, { target: { value: '' } });
    expect(onFilterChange).toHaveBeenNthCalledWith(1, 'hasAccount', true);
    expect(onFilterChange).toHaveBeenNthCalledWith(2, 'hasAccount', false);
    expect(onFilterChange).toHaveBeenNthCalledWith(3, 'hasAccount', undefined);

    rerender(
      <BeneficiariesFilters
        filters={{ hasAccount: true }}
        onFilterChange={onFilterChange}
        availableRelationships={[]}
      />,
    );
    expect(screen.getByLabelText('Statut du compte')).toBeInTheDocument();
  });
});
