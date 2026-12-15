/**
 * Facturation (Paramètres) : méthode de paiement, adresse, TVA, sauvegarde.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import BillingSettings from '@/components/settings/BillingSettings';

const base = {
  paymentMethod: '',
  billingAddress: '',
  taxId: '',
};

describe('BillingSettings', () => {
  it('affiche le formulaire et l’historique vide', () => {
    render(
      <BillingSettings data={base} setData={vi.fn()} onSave={vi.fn()} saving={false} />,
    );
    expect(
      screen.getByRole('heading', { name: /Informations de facturation/ }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Méthode de paiement/)).toHaveValue('');
    expect(screen.getByText(/Aucun paiement enregistré/)).toBeInTheDocument();
  });

  it('met à jour les champs et appelle onSave à la soumission', () => {
    const setData = vi.fn();
    const onSave = vi.fn();
    render(
      <BillingSettings data={base} setData={setData} onSave={onSave} saving={false} />,
    );

    fireEvent.change(screen.getByLabelText(/Méthode de paiement/), {
      target: { value: 'paypal' },
    });
    expect(setData).toHaveBeenCalledWith(
      expect.objectContaining({ paymentMethod: 'paypal' }),
    );

    fireEvent.change(screen.getByLabelText(/Adresse de facturation/), {
      target: { value: '12 rue Test, Paris' },
    });
    expect(setData).toHaveBeenCalledWith(
      expect.objectContaining({ billingAddress: '12 rue Test, Paris' }),
    );

    fireEvent.change(screen.getByLabelText(/Numéro de TVA/), {
      target: { value: 'FR12345678901' },
    });
    expect(setData).toHaveBeenCalledWith(
      expect.objectContaining({ taxId: 'FR12345678901' }),
    );

    fireEvent.click(screen.getByRole('button', { name: /Sauvegarder/ }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('indique la sauvegarde en cours', () => {
    render(<BillingSettings data={base} setData={vi.fn()} onSave={vi.fn()} saving />);
    expect(screen.getByRole('button', { name: /Sauvegarde/ })).toBeDisabled();
  });
});
