/**
 * Fiche prestataire : erreurs réseau, catégories, services.
 */
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'pro-1' }),
}));
vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AuthorizedContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import ProviderDetailPage from '@/app/dashboard/providers/[id]/page';

function jsonResponse(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body } as Response;
}

const base = {
  id: 'pro-1',
  firstName: 'Awa',
  lastName: 'Diop',
  email: 'awa@example.com',
  phone: '+221',
  address: 'Plateau',
  city: 'Dakar',
  country: 'SN',
  company: 'Clinique',
  status: 'ACTIVE',
  isEmailVerified: true,
  kycStatus: 'VERIFIED',
  createdAt: '2026-01-15T00:00:00.000Z',
  updatedAt: '2026-02-01T00:00:00.000Z',
  providerInfo: {
    type: 'INDIVIDUAL',
    category: 'HEALTH',
    isVerified: true,
    rating: 4.5,
    reviewCount: 3,
    specialties: ['Cardio'],
    services: [{ name: 'Consultation' }],
    description: 'Cabinet de ville',
  },
};

describe('ProviderDetailPage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('signale un prestataire introuvable, une erreur serveur et une charge illisible', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({}, false, 404));
    const { unmount } = render(<ProviderDetailPage />);
    expect(await screen.findByText('Prestataire non trouvé')).toBeInTheDocument();
    unmount();

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({}, false, 500));
    const second = render(<ProviderDetailPage />);
    expect(await screen.findByText(/Erreur lors de la récupération/)).toBeInTheDocument();
    second.unmount();

    vi.mocked(fetch).mockRejectedValueOnce('panne');
    render(<ProviderDetailPage />);
    expect(await screen.findByText('Erreur inconnue')).toBeInTheDocument();
  });

  it('affiche un individu de santé et un prestataire sans fiche', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ data: base }));
    const { unmount } = render(<ProviderDetailPage />);
    expect(await screen.findByRole('heading', { name: 'Awa Diop' })).toBeInTheDocument();
    expect(screen.getAllByText('Actif').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Vérifié').length).toBeGreaterThan(0);
    expect(screen.getByText('Individuel')).toBeInTheDocument();
    expect(screen.getByText('HEALTH')).toBeInTheDocument();
    expect(screen.getByText(/4\.5/)).toBeInTheDocument();
    expect(screen.getByText('Cardio')).toBeInTheDocument();
    expect(screen.getByText('Consultation')).toBeInTheDocument();
    expect(screen.getByText('Dakar, SN')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modifier' })).toBeInTheDocument();
    unmount();

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ provider: null }));
    render(<ProviderDetailPage />);
    expect(await screen.findByText(/n'existe pas ou a été supprimé/)).toBeInTheDocument();
  });

  it('couvre les autres statuts, catégories et la liste de services texte', async () => {
    const cases = [
      { status: 'PENDING', category: 'BTP', type: 'INSTITUTION', label: 'En attente' },
      { status: 'INACTIVE', category: 'EDUCATION', type: 'INSTITUTION', label: 'Inactif' },
      { status: 'SUSPENDED', category: 'AUTRE', type: 'INSTITUTION', label: 'Suspendu' },
      { status: 'INVITED', category: undefined, type: undefined, label: 'INVITED' },
    ];
    for (const item of cases) {
      vi.mocked(fetch).mockResolvedValueOnce(
        jsonResponse({
          data: {
            name: item.label,
            email: 'x@example.com',
            status: item.status,
            selectedServices: 'Suivi, Bilan',
            providerInfo: { type: item.type, category: item.category, rating: 0 },
          },
        }),
      );
      const view = render(<ProviderDetailPage />);
      expect((await screen.findAllByText(item.label)).length).toBeGreaterThan(0);
      expect(screen.getByText('Suivi')).toBeInTheDocument();
      view.unmount();
    }

    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse({
        data: { email: 'seul@example.com', status: 'ACTIVE', selectedServices: ['Radio', 'Echo'] },
      }),
    );
    render(<ProviderDetailPage />);
    expect(await screen.findByText('Radio')).toBeInTheDocument();
    expect(screen.getByText('Institution')).toBeInTheDocument();
    expect(screen.getByText('Non spécifié')).toBeInTheDocument();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
  });
});
