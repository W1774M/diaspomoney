/**
 * Détail d'un prestataire : chargement, erreurs, fiche riche et actions.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const gate = vi.hoisted(() => ({ roles: undefined as string[] | undefined }));
const nav = vi.hoisted(() => {
  const params = { id: 'prov-1' };
  const search = { get: (_key: string) => null as string | null };
  return { params, missing: false, search };
});

vi.mock('next/navigation', () => ({
  useParams: () => (nav.missing ? null : nav.params),
  usePathname: () => '/dashboard/providers/prov-1',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  useSearchParams: () => nav.search,
}));

vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children, roles }: { children: ReactNode; roles?: string[] }) => {
    gate.roles = roles;
    return <>{children}</>;
  },
  AuthorizedContent: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

import ProviderDetailPage from '../../../app/dashboard/providers/[id]/page';

function jsonResponse(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body } as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
  nav.missing = false;
  nav.params.id = 'prov-1';
  vi.mocked(fetch).mockReset();
});

const rich = {
  id: 'prov-1',
  _id: 'mongo-1',
  firstName: 'Jean',
  lastName: 'Dupont',
  email: 'jean.dupont@example.com',
  isEmailVerified: true,
  phone: '+33601020304',
  address: '12 rue des Lilas',
  city: 'Lyon',
  country: 'France',
  company: 'Clinique Lumière',
  status: 'ACTIVE',
  kycStatus: 'VERIFIED',
  createdAt: '2023-01-15T00:00:00.000Z',
  updatedAt: '2024-02-02T00:00:00.000Z',
  providerInfo: {
    type: 'INDIVIDUAL',
    category: 'HEALTH',
    isVerified: true,
    rating: 4.5,
    reviewCount: 12,
    specialties: ['Cardiologie', 'Pédiatrie'],
    services: [{ name: 'Consultation' }, { name: 'Suivi' }],
    description: 'Médecin de famille',
  },
};

describe("Détail d'un prestataire", () => {
  it('protège la page pour les rôles admin et CSM', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ data: rich }));
    render(<ProviderDetailPage />);
    expect(gate.roles).toEqual(['ADMIN', 'CSM']);
    expect(await screen.findByRole('heading', { name: 'Jean Dupont' })).toBeInTheDocument();
  });

  it('affiche le chargement et ignore un identifiant absent', () => {
    vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));
    const pending = render(<ProviderDetailPage />);
    expect(pending.container.querySelector('.animate-spin')).toBeTruthy();
    pending.unmount();
    vi.mocked(fetch).mockClear();

    nav.missing = true;
    const missing = render(<ProviderDetailPage />);
    expect(missing.container.querySelector('.animate-spin')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('affiche les erreurs réseau, 404, 500 et JSON', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({}, false, 404));
    const notFound = render(<ProviderDetailPage />);
    expect(await screen.findByRole('heading', { name: 'Erreur' })).toBeInTheDocument();
    expect(screen.getByText('Prestataire non trouvé')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à la liste' })).toHaveAttribute('href', '/dashboard/providers');
    notFound.unmount();

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({}, false, 500));
    const failed = render(<ProviderDetailPage />);
    expect(await screen.findByText('Erreur lors de la récupération du prestataire')).toBeInTheDocument();
    failed.unmount();

    vi.mocked(fetch).mockRejectedValueOnce(new Error('réseau coupé'));
    const rejected = render(<ProviderDetailPage />);
    expect(await screen.findByText('réseau coupé')).toBeInTheDocument();
    rejected.unmount();

    vi.mocked(fetch).mockRejectedValueOnce('panne');
    const unknown = render(<ProviderDetailPage />);
    expect(await screen.findByText('Erreur inconnue')).toBeInTheDocument();
    unknown.unmount();

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error('json cassé');
      },
    } as unknown as Response);
    const broken = render(<ProviderDetailPage />);
    expect(await screen.findByText('json cassé')).toBeInTheDocument();
    broken.unmount();

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => {
        throw 'cassé';
      },
    } as unknown as Response);
    render(<ProviderDetailPage />);
    expect(await screen.findByText('Erreur inconnue')).toBeInTheDocument();
  });

  it("affiche l'état vide quand l'API ne renvoie personne", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ data: null, provider: null }));
    const empty = render(<ProviderDetailPage />);
    expect(await screen.findByRole('heading', { name: 'Prestataire non trouvé' })).toBeInTheDocument();
    expect(screen.getByText(/a été supprimé/)).toBeInTheDocument();
    empty.unmount();

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ provider: { ...rich, firstName: 'Awa', lastName: 'Diop' } }));
    render(<ProviderDetailPage />);
    expect(await screen.findByRole('heading', { name: 'Awa Diop' })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/providers/prov-1');
  });

  it('affiche la fiche complète et clique sur Modifier', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ data: rich }));
    render(<ProviderDetailPage />);
    expect(await screen.findByRole('heading', { name: 'Jean Dupont' })).toBeInTheDocument();
    expect(screen.getByText('JD')).toBeInTheDocument();
    expect(screen.getAllByText('Actif').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Vérifié').length).toBeGreaterThan(0);
    expect(screen.getByText('jean.dupont@example.com')).toBeInTheDocument();
    expect(screen.getByText('+33601020304')).toBeInTheDocument();
    expect(screen.getByText('12 rue des Lilas')).toBeInTheDocument();
    expect(screen.getByText('Lyon, France')).toBeInTheDocument();
    expect(screen.getByText('Clinique Lumière')).toBeInTheDocument();
    expect(screen.getByText('Individuel')).toBeInTheDocument();
    expect(screen.getByText('HEALTH')).toBeInTheDocument();
    expect(screen.getByText(/4\.5 \/ 5/)).toBeInTheDocument();
    expect(screen.getByText(/12 avis/)).toBeInTheDocument();
    expect(screen.getByText('VERIFIED')).toBeInTheDocument();
    expect(screen.getByText('Cardiologie')).toBeInTheDocument();
    expect(screen.getByText('Consultation')).toBeInTheDocument();
    expect(screen.getByText('Médecin de famille')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir les réservations' })).toHaveAttribute(
      'href',
      '/dashboard/bookings?providerId=prov-1',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    expect(screen.getByRole('link', { name: /Retour à la liste des prestataires/ })).toHaveAttribute(
      'href',
      '/dashboard/providers',
    );
  });

  it('couvre les statuts, catégories, noms, adresses et services', async () => {
    const cases: Array<Record<string, unknown>> = [
      { status: 'PENDING', providerInfo: { type: 'INSTITUTION', category: 'BTP', rating: 3 } },
      { status: 'INACTIVE', providerInfo: { category: 'EDUCATION', rating: 2, reviewCount: 0 } },
      { status: 'SUSPENDED', providerInfo: { category: 'LEGAL' } },
      { status: 'ARCHIVE', providerInfo: {} },
      { status: 'ACTIVE', name: 'Jean  Dupont', email: 'x@y.z', providerInfo: { category: 'HEALTH' } },
      { status: 'ACTIVE', name: 'Clinique Sahel', providerInfo: { category: 'BTP' } },
      { status: 'ACTIVE', email: 'seul@example.com' },
      { status: 'ACTIVE' },
      {
        status: 'ACTIVE',
        firstName: 'Lina',
        lastName: 'Sow',
        address: '1 rue',
        city: 'Dakar',
        providerInfo: { specialties: ['Dentaire'] },
      },
      {
        status: 'ACTIVE',
        firstName: 'Nora',
        lastName: 'Fall',
        address: '2 rue',
        country: 'Sénégal',
        selectedServices: 'Echo, Radio',
      },
      {
        status: 'ACTIVE',
        firstName: 'Omar',
        lastName: 'Ba',
        phone: '771112233',
        company: 'BTP Plus',
        selectedServices: ['Scan', 12],
        providerInfo: { services: [] },
      },
      {
        _id: 'uniquement-mongo',
        status: 'ACTIVE',
        firstName: 'Sue',
        lastName: 'Kim',
        providerInfo: { description: 'Texte', services: [{ name: 'Toiture' }] },
      },
    ];

    for (const partial of cases) {
      vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ data: { ...partial } }));
      const view = render(<ProviderDetailPage />);
      await screen.findByRole('heading', { level: 1 });
      view.unmount();
    }

    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });
});
