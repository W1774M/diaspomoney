/**
 * Tableau bénéficiaires : chargement, erreur, vide et cartes.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/beneficiaries/BeneficiaryCard', () => ({
  default: ({
    beneficiary,
    onEdit,
    onDelete,
  }: {
    beneficiary: { _id: string; firstName?: string };
    onEdit: (b: unknown) => void;
    onDelete: (id: string) => Promise<void>;
  }) => (
    <div>
      <span>{beneficiary.firstName || beneficiary._id}</span>
      <button type="button" onClick={() => onEdit(beneficiary)}>
        Edit
      </button>
      <button type="button" onClick={() => void onDelete(beneficiary._id)}>
        Delete
      </button>
    </div>
  ),
}));

import BeneficiariesTable from '@/components/beneficiaries/BeneficiariesTable';

describe('BeneficiariesTable', () => {
  it('affiche chargement, erreur avec rechargement, puis l’état vide', () => {
    const reload = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload },
    });

    const { rerender } = render(
      <BeneficiariesTable
        beneficiaries={[]}
        loading
        error={null}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText(/Chargement des bénéficiaires/)).toBeInTheDocument();

    rerender(
      <BeneficiariesTable
        beneficiaries={[]}
        loading={false}
        error="Erreur API"
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText('Erreur API')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(reload).toHaveBeenCalled();

    rerender(
      <BeneficiariesTable
        beneficiaries={[]}
        loading={false}
        error={null}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText('Aucun bénéficiaire')).toBeInTheDocument();
  });

  it('rend les cartes et propage édition / suppression', () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(
      <BeneficiariesTable
        beneficiaries={
          [
            { _id: 'b1', firstName: 'Awa' },
            { _id: 'b2', firstName: 'Sam' },
          ] as never[]
        }
        loading={false}
        error={null}
        onEdit={onEdit}
        onDelete={onDelete}
      />,
    );
    expect(screen.getByText('Awa')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!);
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[1]!);
    expect(onEdit).toHaveBeenCalled();
    expect(onDelete).toHaveBeenCalledWith('b2');
  });
});
