/**
 * Contacts prestataires : chargement, vide, statuts et actions.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  providers: [] as Array<Record<string, unknown>>,
  loading: false,
}));

vi.mock('@/hooks', () => ({
  useProviders: () => ({ providers: api.providers, loading: api.loading }),
}));

vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

import ProviderContactsPage from '@/app/dashboard/providers/contacts/page';

function contact(partiel: Record<string, unknown>) {
  return {
    id: 'pr-1',
    firstName: 'Awa',
    lastName: 'Diallo',
    email: 'awa@example.com',
    phone: '+221770000000',
    status: 'ACTIVE',
    specialties: ['Cardiologie', 'Urgences'],
    createdAt: new Date(2026, 0, 15),
    ...partiel,
  };
}

describe('Page des contacts prestataires', () => {
  beforeEach(() => {
    api.providers = [];
    api.loading = false;
    window.open = vi.fn();
  });

  it('affiche le chargement', () => {
    api.loading = true;
    api.providers = [contact({})];
    render(<ProviderContactsPage />);
    expect(screen.getByText('Chargement des contacts...')).toBeInTheDocument();
  });

  it('affiche l état vide puis une recherche sans résultat', () => {
    const vue = render(<ProviderContactsPage />);
    expect(screen.getByText('Aucun prestataire pour le moment')).toBeInTheDocument();
    vue.unmount();

    api.providers = [contact({})];
    render(<ProviderContactsPage />);
    fireEvent.change(screen.getByPlaceholderText('Rechercher un prestataire...'), { target: { value: 'zzzz' } });
    expect(screen.getByText('Aucun prestataire trouvé avec ces critères')).toBeInTheDocument();
  });

  it('affiche les statuts et déclenche le courriel ou l appel', () => {
    api.providers = [
      contact({ id: 'pr-1', status: 'ACTIVE' }),
      contact({
        id: 'pr-2',
        firstName: 'Bo',
        lastName: 'Ndiaye',
        email: 'bo@example.com',
        phone: '',
        status: 'INACTIVE',
        specialties: [],
      }),
      contact({ id: 'pr-3', firstName: 'Chloé', lastName: 'Sow', email: 'chloe@example.com', status: 'PENDING', specialties: undefined }),
      contact({ id: 'pr-4', firstName: 'Demba', lastName: 'Ba', email: 'demba@example.com', status: 'SUSPENDED', specialties: ['Dermatologie'] }),
      contact({ id: 'pr-5', firstName: 'Éva', lastName: 'Fall', email: 'eva@example.com', status: 'ARCHIVE', specialties: ['Pédiatrie'] }),
    ];
    render(<ProviderContactsPage />);

    expect(screen.getByText(/5 prestataires trouvés/)).toBeInTheDocument();
    expect(screen.getByText('ACTIVE')).toBeInTheDocument();
    expect(screen.getByText('INACTIVE')).toBeInTheDocument();
    expect(screen.getByText('PENDING')).toBeInTheDocument();
    expect(screen.getByText('SUSPENDED')).toBeInTheDocument();
    expect(screen.getByText('ARCHIVE')).toBeInTheDocument();
    expect(screen.getAllByText('15/01/2026').length).toBe(5);
    expect(screen.getAllByRole('link', { name: 'Voir le profil complet' })[0]).toHaveAttribute('href', '/dashboard/users/pr-1');

    fireEvent.click(screen.getAllByTitle('Envoyer un email')[0]!);
    fireEvent.click(screen.getAllByTitle('Appeler')[0]!);
    expect(window.open).toHaveBeenCalledWith('mailto:awa@example.com');
    expect(window.open).toHaveBeenCalledWith('tel:+221770000000');

    fireEvent.change(screen.getByPlaceholderText('Rechercher un prestataire...'), { target: { value: 'cardio' } });
    expect(screen.getByText('Awa Diallo')).toBeInTheDocument();
    expect(screen.queryByText('Bo Ndiaye')).not.toBeInTheDocument();
    expect(screen.getByText(/1 prestataire trouvé/)).toBeInTheDocument();
  });
});
