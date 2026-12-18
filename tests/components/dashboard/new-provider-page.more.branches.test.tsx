/**
 * Création d'un prestataire : gardes d'accès et saisie du formulaire.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  isAuthenticated: true as boolean,
  isLoading: false as boolean,
  isCSM: (() => true) as () => boolean,
}));

vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => auth,
}));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Téléphone" value={value} onChange={e => onChange(e.target.value)} />
  ),
}));

import NewProviderPage from '@/app/dashboard/providers/new/page';

describe('Nouveau prestataire', () => {
  beforeEach(() => {
    auth.isAuthenticated = true;
    auth.isLoading = false;
    auth.isCSM = () => true;
  });

  it('refuse un visiteur anonyme, puis un compte qui n’est pas CSM', () => {
    auth.isAuthenticated = false;
    const { rerender } = render(<NewProviderPage />);
    expect(screen.getByText(/Vous devez être connecté/)).toBeInTheDocument();

    auth.isAuthenticated = true;
    auth.isCSM = () => false;
    rerender(<NewProviderPage />);
    expect(screen.getByText(/Seuls les CSM peuvent ajouter/)).toBeInTheDocument();
  });

  it('laisse saisir le formulaire pendant le chargement et une fois CSM', () => {
    auth.isLoading = true;
    auth.isCSM = () => false;
    const { rerender } = render(<NewProviderPage />);
    expect(screen.getByRole('heading', { name: 'Ajouter un nouveau prestataire' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ajouter le prestataire/ })).toBeEnabled();

    auth.isLoading = false;
    auth.isCSM = () => true;
    rerender(<NewProviderPage />);

    fireEvent.change(screen.getByLabelText(/Nom complet/), { target: { value: 'Awa' } });
    fireEvent.change(screen.getAllByPlaceholderText('Nom et prénom')[1]!, { target: { value: 'Diallo' } });
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'awa@example.com' } });
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '+33600000000' } });
    fireEvent.change(screen.getByLabelText('Entreprise'), { target: { value: 'Atelier' } });
    fireEvent.change(screen.getByLabelText('Adresse complète'), { target: { value: 'Dakar' } });
    fireEvent.change(screen.getByLabelText(/Spécialité/), { target: { value: 'Santé' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Prestataire recommandé' }));

    expect(screen.getByLabelText(/Nom complet/)).toHaveValue('Awa');
    expect(screen.getAllByPlaceholderText('Nom et prénom')[1]).toHaveValue('Diallo');
    expect(screen.getByLabelText(/Email/)).toHaveValue('awa@example.com');
    expect(screen.getByLabelText('Téléphone')).toHaveValue('+33600000000');
    expect(screen.getByLabelText('Entreprise')).toHaveValue('Atelier');
    expect(screen.getByLabelText('Adresse complète')).toHaveValue('Dakar');
    expect(screen.getByLabelText(/Spécialité/)).toHaveValue('Santé');
    expect(screen.getByRole('checkbox', { name: 'Prestataire recommandé' })).toBeChecked();
  });
});
