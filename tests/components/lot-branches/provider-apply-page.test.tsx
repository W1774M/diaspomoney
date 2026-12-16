/**
 * Candidature prestataire : accès, pièces et envoi.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
  customer: true,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/dashboard/providers/apply',
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({ isCustomer: () => nav.customer }),
}));

import ProviderApplyPage from '@/app/dashboard/providers/apply/page';

const fetchMock = vi.mocked(global.fetch);

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response;
}

describe('Page de candidature prestataire', () => {
  beforeEach(() => {
    nav.customer = true;
    nav.router.back.mockReset();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(jsonResponse({}));
  });

  it('refuse l’accès aux comptes qui ne sont pas clients', async () => {
    nav.customer = false;
    render(<ProviderApplyPage />);
    expect(screen.getByRole('heading', { name: 'Accès non autorisé' })).toBeInTheDocument();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });

  it('affiche une candidature déjà envoyée et revient en arrière', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({
      application: {
        documents: [
          { kind: 'identity', fileId: 'f1', fileName: 'cni.pdf' },
          { kind: 'inconnu', fileId: 'f2', fileName: 'autre.bin' },
        ],
      },
    }));
    render(<ProviderApplyPage />);
    expect(await screen.findByText('Candidature envoyée')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: "Pièce d'identité" })).toHaveAttribute(
      'href',
      '/api/provider-applications/files/f1',
    );
    expect(screen.getByRole('link', { name: 'autre.bin' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Soumettre/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(nav.router.back).toHaveBeenCalled();
  });

  it('ignore une lecture vide, en échec ou annulée', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ application: { documents: [] } }));
    const first = render(<ProviderApplyPage />);
    expect(await screen.findByText('En attente de candidature')).toBeInTheDocument();
    first.unmount();

    fetchMock.mockResolvedValueOnce(jsonResponse({}, false));
    const second = render(<ProviderApplyPage />);
    expect(await screen.findByRole('button', { name: /Soumettre ma candidature/ })).toBeInTheDocument();
    second.unmount();

    fetchMock.mockRejectedValueOnce(new Error('réseau'));
    const third = render(<ProviderApplyPage />);
    expect(await screen.findByText('Non candidaté')).toBeInTheDocument();
    third.unmount();

    let resolveFetch: (value: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise((resolve) => {
      resolveFetch = resolve as (value: Response) => void;
    }));
    const pending = render(<ProviderApplyPage />);
    pending.unmount();
    await resolveFetch(jsonResponse({ application: { documents: [{ kind: 'identity', fileId: 'x', fileName: 'a.pdf' }] } }));
  });

  it('exige la pièce d’identité puis envoie les fichiers', async () => {
    render(<ProviderApplyPage />);
    expect(await screen.findByText('En attente de candidature')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Soumettre ma candidature/ }));
    expect(screen.getByText("Ajoutez votre pièce d'identité pour soumettre la candidature.")).toBeInTheDocument();

    const identity = new File(['cni'], 'cni.pdf', { type: 'application/pdf' });
    const address = new File(['adr'], 'adr.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText("Pièce d'identité"), { target: { files: [] } });
    fireEvent.change(screen.getByLabelText("Pièce d'identité"), { target: { files: [identity] } });
    expect(screen.queryByText("Ajoutez votre pièce d'identité pour soumettre la candidature.")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Justificatif de domicile'), { target: { files: [address] } });

    let resolvePost: (value: Response) => void = () => {};
    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method === 'POST') {
        return new Promise((resolve) => {
          resolvePost = resolve as (value: Response) => void;
        });
      }
      return jsonResponse({});
    });
    fireEvent.click(screen.getByRole('button', { name: /Soumettre ma candidature/ }));
    expect(await screen.findByText('Soumission en cours...')).toBeInTheDocument();
    const postCall = fetchMock.mock.calls.find((call) => (call[1] as RequestInit | undefined)?.method === 'POST');
    const body = (postCall?.[1] as RequestInit | undefined)?.body as FormData | undefined;
    if (!body) throw new Error('POST attendu');
    expect(body.get('identity')).toBe(identity);
    expect(body.get('address')).toBe(address);
    expect(body.get('skills')).toBeNull();

    await act(async () => {
      resolvePost(jsonResponse({ documents: [{ kind: 'identity', fileId: 'f9', fileName: 'cni.pdf' }] }));
    });
    expect(await screen.findByText('Candidature envoyée')).toBeInTheDocument();
  });

  it('affiche les échecs d’envoi', async () => {
    render(<ProviderApplyPage />);
    const identity = new File(['cni'], 'cni.pdf', { type: 'application/pdf' });
    await screen.findByLabelText("Pièce d'identité");
    fireEvent.change(screen.getByLabelText("Pièce d'identité"), { target: { files: [identity] } });

    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method !== 'POST') return jsonResponse({});
      return jsonResponse({ error: 'Fichier trop lourd' }, false);
    });
    fireEvent.click(screen.getByRole('button', { name: /Soumettre ma candidature/ }));
    expect(await screen.findByText('Fichier trop lourd')).toBeInTheDocument();

    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method !== 'POST') return jsonResponse({});
      return jsonResponse({ error: 12 }, false);
    });
    fireEvent.click(screen.getByRole('button', { name: /Soumettre ma candidature/ }));
    expect(await screen.findByText("La candidature n'a pas pu être envoyée")).toBeInTheDocument();

    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method !== 'POST') return jsonResponse({});
      return { ok: false, json: async () => { throw new Error('json'); } } as unknown as Response;
    });
    fireEvent.click(screen.getByRole('button', { name: /Soumettre ma candidature/ }));
    expect(await screen.findByText("La candidature n'a pas pu être envoyée")).toBeInTheDocument();

    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method !== 'POST') return jsonResponse({});
      throw new Error('coupure');
    });
    fireEvent.click(screen.getByRole('button', { name: /Soumettre ma candidature/ }));
    expect(await screen.findByText('coupure')).toBeInTheDocument();

    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method !== 'POST') return jsonResponse({});
      throw 'panne';
    });
    fireEvent.click(screen.getByRole('button', { name: /Soumettre ma candidature/ }));
    expect(await screen.findByText("La candidature n'a pas pu être envoyée")).toBeInTheDocument();

    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method !== 'POST') return jsonResponse({});
      return jsonResponse({ documents: null });
    });
    fireEvent.click(screen.getByRole('button', { name: /Soumettre ma candidature/ }));
    expect(await screen.findByText('Envoyée')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Soumettre/ })).not.toBeInTheDocument();
  });
});
