/**
 * Carte bénéficiaire : contacts optionnels, badge nouveau, et suppression.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import BeneficiaryCard from '@/components/beneficiaries/BeneficiaryCard';
import type { Beneficiary } from '@/lib/types';

function beneficiary(partial: Partial<Beneficiary> = {}): Beneficiary {
  return {
    id: 'b1',
    _id: 'b1',
    payerId: 'p1',
    firstName: 'Awa',
    lastName: 'Diop',
    relationship: 'PARENT',
    isActive: true,
    location: { address: '1 rue', city: 'Dakar', country: 'SN' },
    createdAt: new Date(),
    updatedAt: new Date(),
    hasAccount: true,
    ...partial,
  };
}

describe('BeneficiaryCard', () => {
  it('affiche email, téléphone et le badge Nouveau quand récent', () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(
      <BeneficiaryCard
        beneficiary={beneficiary({
          email: 'awa@ex.fr',
          phone: '+221770000000',
          createdAt: new Date(),
        })}
        onEdit={onEdit}
        onDelete={onDelete}
      />,
    );

    expect(screen.getByText('Awa Diop')).toBeInTheDocument();
    expect(screen.getByText('awa@ex.fr')).toBeInTheDocument();
    expect(screen.getByText('+221770000000')).toBeInTheDocument();
    expect(screen.getByText('Nouveau')).toBeInTheDocument();
    expect(screen.getByText('Compte actif')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Modifier/ }));
    expect(onEdit).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Supprimer/ }));
    expect(onDelete).toHaveBeenCalledWith('b1');
  });

  it('masque contacts et badge, et utilise id si _id absent', () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    const old = new Date();
    old.setFullYear(old.getFullYear() - 1);
    const sparse = beneficiary({
      id: 'legacy-id',
      hasAccount: false,
      createdAt: old,
    });
    Reflect.deleteProperty(sparse, '_id');
    Reflect.deleteProperty(sparse, 'email');
    Reflect.deleteProperty(sparse, 'phone');
    render(
      <BeneficiaryCard
        beneficiary={sparse}
        onEdit={vi.fn()}
        onDelete={onDelete}
      />,
    );

    expect(screen.queryByText('Nouveau')).not.toBeInTheDocument();
    expect(screen.getByText('Sans compte')).toBeInTheDocument();
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Supprimer/ }));
    expect(onDelete).toHaveBeenCalledWith('legacy-id');
  });

  it('n’appelle pas onDelete sans identifiant', () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(
      <BeneficiaryCard
        beneficiary={beneficiary({
          _id: undefined as unknown as string,
          id: undefined as unknown as string,
        })}
        onEdit={vi.fn()}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Supprimer/ }));
    expect(onDelete).not.toHaveBeenCalled();
  });
});
