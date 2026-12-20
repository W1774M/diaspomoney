/**
 * Catalogue public : chargement, vide, erreur, filtres et pagination.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const catalogue = vi.hoisted(() => ({
  providers: [] as Array<Record<string, unknown>>,
  loading: false,
  error: null as string | null,
  refetch: vi.fn(),
}));

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() },
  params: { id: 'services' },
  searchParams: new URLSearchParams(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/services',
  useSearchParams: () => nav.searchParams,
  useParams: () => nav.params,
}));

vi.mock('@/hooks/api/useProvidersOptimized', () => ({
  useProvidersOptimized: () => ({
    providers: catalogue.providers,
    loading: catalogue.loading,
    error: catalogue.error,
    total: catalogue.providers?.length ?? 0,
    hasResults: (catalogue.providers?.length ?? 0) > 0,
    refetch: catalogue.refetch,
  }),
}));

vi.mock('@/components/services/ServicesStats', () => ({
  default: ({ stats }: { stats: { totalProviders: number; activeProviders: number; averageRating: number; services: string[]; specialties: string[] } }) => (
    <p>
      stats {stats.totalProviders}/{stats.activeProviders}/{stats.averageRating}/{stats.services.join('+')}/{stats.specialties.join('+')}
    </p>
  ),
}));

vi.mock('@/components/services/ServicesSearchBar', () => ({
  default: ({
    selectedService,
    setSelectedService,
    selectedCity,
    setSelectedCity,
  }: {
    selectedService: string;
    setSelectedService: (valeur: string) => void;
    selectedCity: string;
    setSelectedCity: (valeur: string) => void;
  }) => (
    <div>
      <input aria-label="Service" value={selectedService} onChange={event => setSelectedService(event.target.value)} />
      <input aria-label="Ville" value={selectedCity} onChange={event => setSelectedCity(event.target.value)} />
    </div>
  ),
}));

vi.mock('@/components/services/ServicesFilters', () => ({
  default: ({
    selectedSpecialty,
    setSelectedSpecialty,
    minRating,
    setMinRating,
  }: {
    selectedSpecialty: string;
    setSelectedSpecialty: (valeur: string) => void;
    minRating: number;
    setMinRating: (valeur: number) => void;
  }) => (
    <div>
      <input aria-label="Spécialité" value={selectedSpecialty} onChange={event => setSelectedSpecialty(event.target.value)} />
      <input aria-label="Note minimale" type="number" value={minRating} onChange={event => setMinRating(Number(event.target.value))} />
    </div>
  ),
}));

vi.mock('@/components/services/ServicesProviderList', () => ({
  default: ({
    providers,
    loading,
    error,
    onProviderSelect,
  }: {
    providers: Array<{ _id: string; firstName: string }>;
    loading: boolean;
    error: string | null;
    onProviderSelect: (prestataire: { _id: string }) => void;
  }) => (
    <div>
      {loading ? <p>Liste en chargement</p> : null}
      {error ? <p>{error}</p> : null}
      {providers.map(prestataire => (
        <button key={prestataire._id} type="button" onClick={() => onProviderSelect(prestataire)}>
          {prestataire.firstName}
        </button>
      ))}
    </div>
  ),
}));

import ServicesPage from '@/components/services/ServicesPage';

function prestataire(index: number) {
  return {
    _id: `p-${index}`,
    firstName: `P${index}`,
    lastName: 'Test',
    email: `p${index}@example.com`,
    status: index % 2 === 0 ? 'ACTIVE' : 'PAUSED',
    rating: index === 0 ? undefined : index % 5,
    services: index % 2 === 0 ? ['Bilan', 'Suivi'] : undefined,
    specialties: index % 2 === 0 ? ['Dermato', 'Cardio'] : undefined,
  };
}

describe('ServicesPage', () => {
  beforeEach(() => {
    catalogue.providers = [];
    catalogue.loading = false;
    catalogue.error = null;
    catalogue.refetch.mockReset();
    nav.router.push.mockReset();
    [...nav.searchParams.keys()].forEach(cle => nav.searchParams.delete(cle));
    window.scrollTo = vi.fn();
  });

  it('affiche le chargement', async () => {
    catalogue.loading = true;
    catalogue.error = 'Réseau indisponible';
    render(<ServicesPage />);
    expect(await screen.findByText('Liste en chargement')).toBeInTheDocument();
    expect(screen.getByText('Réseau indisponible')).toBeInTheDocument();
    expect(screen.queryByText('Aucun prestataire trouvé')).not.toBeInTheDocument();
    expect(screen.getByText('stats 0/0/0//')).toBeInTheDocument();
  });

  it('affiche la liste vide puis revient à tous les services', async () => {
    nav.searchParams.set('t', 'health');
    render(<ServicesPage />);
    expect(await screen.findByText(/Aucun prestataire trouvé dans la catégorie/)).toBeInTheDocument();
    expect(screen.getByText('Santé')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voir tous les services' }));
    expect(await screen.findByText('Aucun prestataire trouvé')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Voir tous les services' })).not.toBeInTheDocument();
  });

  it('ignore une catégorie d url inconnue', async () => {
    nav.searchParams.set('t', 'autre');
    render(<ServicesPage />);
    expect(await screen.findByText('Aucun prestataire trouvé')).toBeInTheDocument();
    expect(screen.queryByText(/catégorie/)).not.toBeInTheDocument();
  });

  it('filtre, pagine et ouvre un prestataire', async () => {
    catalogue.providers = Array.from({ length: 50 }, (_, index) => prestataire(index));
    nav.searchParams.set('t', 'edu');
    render(<ServicesPage />);

    expect(await screen.findByText(/50 prestataires trouvés/)).toBeInTheDocument();
    expect(screen.getByText(/dans la catégorie/)).toBeInTheDocument();
    expect(screen.getByText('Éducation')).toBeInTheDocument();
    expect(screen.getByText('stats 50/25/2/Bilan+Suivi/Cardio+Dermato')).toBeInTheDocument();
    expect(screen.getByText('...')).toBeInTheDocument();
    expect(catalogue.refetch).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '🏥 Santé' }));
    expect(await screen.findByText('Santé')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '🏠 Immobilier' }));
    expect(screen.getByText('Immobilier')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tous les services' }));

    fireEvent.change(screen.getByLabelText('Service'), { target: { value: 'Bilan' } });
    fireEvent.change(screen.getByLabelText('Ville'), { target: { value: 'Dakar' } });
    fireEvent.click(screen.getByRole('button', { name: /Filtres avancés/ }));
    fireEvent.change(screen.getByLabelText('Spécialité'), { target: { value: 'Cardio' } });
    fireEvent.change(screen.getByLabelText('Note minimale'), { target: { value: '4' } });
    expect(screen.getByText('Actifs')).toBeInTheDocument();
    expect(screen.getByText('Filtres appliqués')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Effacer tous les filtres' }));
    expect(screen.getByLabelText('Service')).toHaveValue('');

    fireEvent.click(screen.getByRole('button', { name: 'P0' }));
    expect(nav.router.push).toHaveBeenCalledWith('/services/p-0');
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(window.scrollTo).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Précédent' }));
  });

  it('accorde le singulier à un seul résultat', async () => {
    catalogue.providers = [prestataire(0)];
    render(<ServicesPage />);
    expect(await screen.findByText(/1 prestataire trouvé/)).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('nomme EDU et IMMO dans l’état vide', async () => {
    nav.searchParams.set('t', 'edu');
    const { unmount } = render(<ServicesPage />);
    expect(await screen.findByText(/Aucun prestataire trouvé dans la catégorie/)).toBeInTheDocument();
    expect(screen.getByText('Éducation')).toBeInTheDocument();
    unmount();

    nav.searchParams.set('t', 'immo');
    render(<ServicesPage />);
    expect(await screen.findByText(/Aucun prestataire trouvé dans la catégorie/)).toBeInTheDocument();
    expect(screen.getByText('Immobilier')).toBeInTheDocument();
  });

  it('protège les agrégats si providers est null (puis plante au rendu)', () => {
    catalogue.providers = null as unknown as typeof catalogue.providers;
    expect(() => render(<ServicesPage />)).toThrow(/length/);
  });
});
