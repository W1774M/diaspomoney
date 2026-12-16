/**
 * Liste des prestataires : chargement, erreur, vide, filtres et pagination.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const gate = vi.hoisted(() => ({ roles: undefined as string[] | undefined }));
const api = vi.hoisted(() => ({
  providers: [] as Array<Record<string, unknown>>,
  loading: false,
  error: null as string | null,
  total: 0,
  refetch: vi.fn(),
}));

vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children, roles }: { children: ReactNode; roles?: string[] }) => {
    gate.roles = roles;
    return <>{children}</>;
  },
  AuthorizedContent: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/hooks/useProviders', () => ({
  useProviders: () => ({
    providers: api.providers,
    loading: api.loading,
    error: api.error,
    total: api.total,
    refetch: api.refetch,
  }),
}));

import ProvidersPage from '../../../app/dashboard/providers/page';

const directory = [
  {
    id: 'p1',
    firstName: 'Awa',
    lastName: 'Diop',
    email: 'awa@example.com',
    phone: '+22177000',
    company: 'Clinique Nord',
    status: 'ACTIVE',
    providerInfo: { type: 'INDIVIDUAL', category: 'HEALTH', isVerified: true },
  },
  {
    _id: 'p2',
    name: 'Btp Sahel',
    email: 'btp@example.com',
    status: 'PENDING',
    providerInfo: { type: 'INSTITUTION', category: 'BTP' },
  },
  {
    id: 'p3',
    email: 'edu@example.com',
    status: 'SUSPENDED',
    providerInfo: { category: 'EDUCATION' },
  },
  {
    id: 'p4',
    status: 'WEIRD',
    providerInfo: { category: 'OTHER' },
  },
  {
    id: 'p5',
    firstName: 'Inactif',
    lastName: 'User',
    email: 'off@example.com',
    status: 'INACTIVE',
    providerInfo: {},
  },
  {
    id: 'p6',
    status: '',
    email: 'vide@example.com',
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  api.providers = [];
  api.loading = false;
  api.error = null;
  api.total = 0;
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

describe('Gestion des prestataires', () => {
  it('protège la page et affiche le chargement', () => {
    api.loading = true;
    render(<ProvidersPage />);
    expect(gate.roles).toEqual(['ADMIN', 'CSM']);
    expect(screen.getByText('Chargement des prestataires...')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Nouveau prestataire/ })).toHaveAttribute(
      'href',
      '/dashboard/providers/new',
    );
  });

  it("affiche l'erreur et relance le chargement", () => {
    api.error = 'Impossible de charger';
    render(<ProvidersPage />);
    expect(screen.getByText('Impossible de charger')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(api.refetch).toHaveBeenCalledTimes(1);
  });

  it("affiche le vide avec et sans critères, et le singulier", () => {
    api.total = 0;
    const view = render(<ProvidersPage />);
    expect(screen.getByText('0 prestataires au total')).toBeInTheDocument();
    expect(screen.getByText('Aucun résultat ne correspond à vos critères de recherche.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ajouter un prestataire/ })).toHaveAttribute(
      'href',
      '/dashboard/providers/new',
    );
    fireEvent.change(screen.getByTitle('Filtre statut'), { target: { value: '' } });
    expect(screen.getByText("Aucun prestataire n'a été enregistré pour le moment.")).toBeInTheDocument();
    view.unmount();

    api.total = 1;
    api.providers = [directory[0]!];
    render(<ProvidersPage />);
    expect(screen.getByText('1 prestataire au total')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Suivant' })).not.toBeInTheDocument();
  });

  it('affiche la liste, pagine, filtre et recherche', () => {
    api.providers = directory;
    api.total = 21;
    render(<ProvidersPage />);

    expect(screen.getByText('21 prestataires au total')).toBeInTheDocument();
    expect(screen.getByText('Awa Diop')).toBeInTheDocument();
    expect(screen.getByText('Vérifié')).toBeInTheDocument();
    expect(screen.getByText('+22177000')).toBeInTheDocument();
    expect(screen.getAllByText('Individuel').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Institution').length).toBeGreaterThan(0);
    expect(screen.getByText('HEALTH')).toBeInTheDocument();
    expect(screen.getAllByText('BTP').length).toBeGreaterThan(0);
    expect(screen.getByText('EDUCATION')).toBeInTheDocument();
    expect(screen.getAllByText('Non spécifié').length).toBeGreaterThan(0);
    expect(screen.getByText('WEIRD')).toBeInTheDocument();
    expect(screen.getAllByText('PENDING').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Prestataire').length).toBeGreaterThan(1);
    const links = screen.getAllByRole('link', { name: 'Voir' });
    expect(links[0]).toHaveAttribute('href', '/dashboard/providers/p1');
    expect(links[1]).toHaveAttribute('href', '/dashboard/providers/p2');

    expect(screen.getByText('Page 1 sur 2 (21 résultats)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Précédent' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(screen.getByText('Page 2 sur 2 (21 résultats)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suivant' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Précédent' }));
    expect(screen.getByText('Page 1 sur 2 (21 résultats)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    fireEvent.change(screen.getByTitle('Filtre statut'), { target: { value: 'PENDING' } });
    fireEvent.change(screen.getByTitle('Filtre catégorie'), { target: { value: 'HEALTH' } });
    fireEvent.change(screen.getByTitle('Filtre type'), { target: { value: 'INDIVIDUAL' } });
    expect(screen.getByText('Page 1 sur 2 (21 résultats)')).toBeInTheDocument();

    const search = screen.getByPlaceholderText('Rechercher...');
    fireEvent.change(search, { target: { value: 'Awa' } });
    expect(screen.getByText('Awa Diop')).toBeInTheDocument();
    expect(screen.queryByText('Btp Sahel')).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'btp@' } });
    expect(screen.getByText('Btp Sahel')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: '+221' } });
    expect(screen.getByText('Awa Diop')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'Nord' } });
    expect(screen.getByText('Awa Diop')).toBeInTheDocument();
    expect(screen.queryByText('Btp Sahel')).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'sahel' } });
    expect(screen.getByText('Btp Sahel')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'edu@' } });
    expect(screen.getAllByText('edu@example.com').length).toBeGreaterThan(0);

    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByText('Aucun résultat ne correspond à vos critères de recherche.')).toBeInTheDocument();
  });
});
