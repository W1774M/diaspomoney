/**
 * Détail public d'un service : type, clinique, packs et assistant de réservation.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const log = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));
const nav = vi.hoisted(() => {
  const params: { id?: string | string[] } = { id: 'health' };
  const query = { clinic: null as string | null };
  const searchParams = { get: (key: string) => (key === 'clinic' ? query.clinic : null) };
  const clinics: Record<string, { name: string; location: string }> = {
    'clinique-a': { name: 'Clinique A', location: 'Dakar' },
  };
  return { params, query, searchParams, clinics };
});

vi.mock('next/navigation', () => ({
  useParams: () => nav.params,
  useSearchParams: () => nav.searchParams,
  usePathname: () => '/services/health',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));
vi.mock('@/lib/logger', () => ({ logger: log }));
vi.mock('@/hooks/clinics/useHealthClinics', () => ({
  useHealthClinic: (id: string | null | undefined) => (id ? nav.clinics[id] ?? null : null),
}));
vi.mock('@/components/common/ServiceDescription', () => ({
  ServiceDescription: ({ content }: { content: string }) => <p>{content}</p>,
}));
vi.mock('@/components/services/ServiceBookingWizard', () => ({
  ServiceBookingWizard: ({
    onComplete,
    onCancel,
    initialServiceType,
    initialClinic,
  }: {
    onComplete: (id: string) => void;
    onCancel: () => void;
    initialServiceType: string;
    initialClinic?: { name?: string } | null;
  }) => (
    <div>
      <p>assistant {initialServiceType}</p>
      <p>{initialClinic?.name}</p>
      <button type="button" onClick={() => onComplete('booking-9')}>
        Terminer la réservation
      </button>
      <button type="button" onClick={onCancel}>
        Annuler l'assistant
      </button>
    </div>
  ),
}));

import ServiceDetailPage from '../../../app/services/[id]/page';

function packsResponse(body: unknown, ok = true) {
  return { ok, json: async () => body } as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
  nav.params.id = 'health';
  nav.query.clinic = null;
  vi.mocked(fetch).mockReset();
  vi.mocked(fetch).mockResolvedValue(packsResponse({ success: true, data: [] }));
});

describe("Détail d'un service", () => {
  it('refuse un type inconnu, vide ou mal formé', async () => {
    nav.params.id = 'inconnu';
    const invalid = render(<ServiceDetailPage />);
    expect(screen.getByRole('heading', { name: 'Type de service invalide' })).toBeInTheDocument();
    expect(screen.getByText(/Le type de service "inconnu"/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour aux services' })).toHaveAttribute('href', '/#services');
    expect(fetch).not.toHaveBeenCalled();
    invalid.unmount();

    delete nav.params.id;
    render(<ServiceDetailPage />);
    expect(screen.getByText('Type de service invalide')).toBeInTheDocument();
  });

  it('reconnaît les alias de santé, éducation et immobilier', async () => {
    const cases: Array<[string | string[], string, string]> = [
      ['health', 'Services Santé', 'Accès à un réseau'],
      ['sante', 'Services Santé', 'Accès à un réseau'],
      ['HEALTH', 'Services Santé', 'Accès à un réseau'],
      [['edu'], 'Services Éducation', 'Paiement direct'],
      ['education', 'Services Éducation', 'Paiement direct'],
      ['EDUCATION', 'Services Éducation', 'Paiement direct'],
      ['immo', 'Services Immobilier & BTP', 'Accompagnement dans la recherche'],
      ['btp', 'Services Immobilier & BTP', 'Accompagnement dans la recherche'],
      ['housing', 'Services Immobilier & BTP', 'Accompagnement dans la recherche'],
      ['BTP', 'Services Immobilier & BTP', 'Accompagnement dans la recherche'],
    ];

    for (const [id, heading, blurb] of cases) {
      nav.params.id = id;
      const view = render(<ServiceDetailPage />);
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
      expect(screen.getByText(new RegExp(blurb))).toBeInTheDocument();
      await act(async () => {
        await Promise.resolve();
      });
      view.unmount();
    }
  });

  it('affiche la clinique, les packs et ouvre puis ferme l’assistant', async () => {
    nav.query.clinic = 'clinique-a';
    let release: (value: Response) => void = () => {};
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    render(<ServiceDetailPage />);
    expect(screen.getByText('Clinique sélectionnée')).toBeInTheDocument();
    expect(screen.getByText('Clinique A')).toBeInTheDocument();
    expect(screen.getByText('Dakar')).toBeInTheDocument();
    expect(screen.queryByText('Nos packs santé')).not.toBeInTheDocument();

    await act(async () => {
      release(
        packsResponse({
          success: true,
          data: [
            {
              id: 'pack-1',
              label: 'Pack complet',
              description: 'Tout inclus',
              category: 'HEALTH',
              serviceIds: ['a', 'b'],
            },
            {
              _id: 'pack-2',
              label: 'Pack simple',
              category: 'HEALTH',
              serviceIds: ['a'],
            },
            {
              id: 'pack-3',
              label: 'Pack libre',
              category: 'HEALTH',
            },
          ],
        }),
      );
    });

    expect(await screen.findByText('Nos packs santé')).toBeInTheDocument();
    expect(screen.getByText('3 packs')).toBeInTheDocument();
    expect(screen.getByText('Pack complet')).toBeInTheDocument();
    expect(screen.getByText('Tout inclus')).toBeInTheDocument();
    expect(screen.getByText('2 services')).toBeInTheDocument();
    expect(screen.getByText('1 service')).toBeInTheDocument();
    expect(screen.getByText('0 service')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Commencer la réservation' }));
    expect(screen.getByText('assistant HEALTH')).toBeInTheDocument();
    expect(screen.getByText('Clinique A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retour aux détails' }));
    expect(screen.getByRole('heading', { name: 'Services Santé' })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Commencer la réservation/ })[1]!);
    fireEvent.click(screen.getByRole('button', { name: 'Terminer la réservation' }));
    expect(log.info).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: "Annuler l'assistant" }));
    expect(screen.getByText('Questions fréquentes')).toBeInTheDocument();
    expect(screen.getByText('Garantie DiaspoMoney')).toBeInTheDocument();
  });

  it('affiche un seul pack au singulier', async () => {
    vi.mocked(fetch).mockResolvedValue(
      packsResponse({
        success: true,
        data: [{ id: 'pack-1', label: 'Solo', category: 'HEALTH', serviceIds: ['a'] }],
      }),
    );
    render(<ServiceDetailPage />);
    expect(await screen.findByText('1 pack')).toBeInTheDocument();
    expect(screen.getByText('Solo')).toBeInTheDocument();
  });

  it('vide les packs en cas d’échec et ignore une réponse tardive', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(packsResponse({ error: 'panne packs' }, false));
    const failed = render(<ServiceDetailPage />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(log.warn).toHaveBeenCalled();
    expect(screen.queryByText('Nos packs santé')).not.toBeInTheDocument();
    failed.unmount();

    vi.mocked(fetch).mockResolvedValueOnce(packsResponse({ success: false, error: 'non' }));
    const denied = render(<ServiceDetailPage />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText('Nos packs santé')).not.toBeInTheDocument();
    denied.unmount();

    vi.mocked(fetch).mockResolvedValueOnce(packsResponse({ success: true, data: { nope: true } }));
    const shaped = render(<ServiceDetailPage />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText('Nos packs santé')).not.toBeInTheDocument();
    shaped.unmount();

    vi.mocked(fetch).mockRejectedValueOnce('réseau');
    const rejected = render(<ServiceDetailPage />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(log.warn).toHaveBeenCalled();
    rejected.unmount();

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => {
        throw new Error('illisible');
      },
    } as unknown as Response);
    const broken = render(<ServiceDetailPage />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole('heading', { name: 'Services Santé' })).toBeInTheDocument();
    broken.unmount();

    let release: (value: Response) => void = () => {};
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const pending = render(<ServiceDetailPage />);
    pending.unmount();
    await act(async () => {
      release(
        packsResponse({
          success: true,
          data: [{ id: 'tard', label: 'Tardif', category: 'HEALTH', serviceIds: [] }],
        }),
      );
    });
    expect(screen.queryByText('Tardif')).not.toBeInTheDocument();
  });
});
