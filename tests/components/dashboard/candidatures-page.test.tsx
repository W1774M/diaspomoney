/**
 * Candidatures prestataires : liste, filtres, notes, statuts et export.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const notify = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  addWarning: vi.fn(),
  addInfo: vi.fn(),
}));
const gate = vi.hoisted(() => ({ roles: undefined as string[] | undefined }));
const searchParams = vi.hoisted(() => ({ get: (_key: string) => null as string | null }));

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/admin/candidatures',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  useParams: () => ({ id: 'stable' }),
  useSearchParams: () => searchParams,
}));
vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children, roles }: { children: ReactNode; roles?: string[] }) => {
    gate.roles = roles;
    return <>{children}</>;
  },
}));

import CandidaturesPage from '../../../app/dashboard/admin/candidatures/page';
import type { ProviderApplication } from '@/lib/provider-applications';

const applications: ProviderApplication[] = [
  {
    id: '1',
    name: 'Awa Diop',
    email: 'awa@example.com',
    phone: '+221 77 000 00 00',
    status: 'new',
    note: 'Urgent',
    documents: [{ kind: 'identity', fileId: 'f1', fileName: 'id.pdf', contentType: 'application/pdf' }],
    submittedAt: '2024-03-01T10:30:00.000Z',
    updatedAt: '2024-03-02T10:30:00.000Z',
    source: 'csm',
    proposedBy: 'Moussa',
    providerUserId: 'user-9',
  },
  {
    id: '2',
    name: '',
    email: '',
    phone: '',
    status: 'accepted',
    note: '',
    documents: [],
    submittedAt: null,
    updatedAt: null,
    source: 'roadmap',
  },
  {
    id: '3',
    name: 'Clinique "Soleil"',
    email: 'c@example.com',
    phone: '123',
    status: 'contacted',
    note: 'note "a"',
    documents: [{ kind: 'unknown' as 'identity', fileId: 'f2', fileName: 'x.bin', contentType: 'application/octet-stream' }],
    submittedAt: '2024-04-01T08:00:00.000Z',
    updatedAt: null,
    source: 'csm',
  },
  {
    id: '4',
    name: 'Refus',
    email: 'r@example.com',
    phone: '9',
    status: 'rejected',
    note: 'non',
    documents: [],
    submittedAt: '2024-01-01T00:00:00.000Z',
    updatedAt: null,
    source: 'roadmap',
  },
];

function ok(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetch).mockReset();
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:candidatures');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.mocked(fetch).mockResolvedValue(ok({ applications }));
});

describe('Candidatures prestataires', () => {
  it('protège la page et affiche le chargement', async () => {
    let release: (value: Response) => void = () => {};
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    render(<CandidaturesPage />);
    expect(gate.roles).toEqual(['ADMIN', 'SUPERADMIN']);
    expect(screen.getByText('Chargement…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rafraîchir/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeDisabled();
    await act(async () => {
      release(ok({ applications: [] }));
    });
    expect(await screen.findByText('Aucune candidature pour le moment.')).toBeInTheDocument();
  });

  it('signale les différentes erreurs de chargement', async () => {
    const cases: Array<[unknown, string]> = [
      [{ error: { message: 'Session expirée' } }, 'Session expirée'],
      [{ error: 'Interdit' }, 'Interdit'],
      [{ error: { code: 1 } }, '[object Object]'],
      [{ message: 'Maintenance' }, 'Maintenance'],
      [{}, 'Erreur inattendue'],
    ];
    for (const [body, message] of cases) {
      notify.addError.mockClear();
      vi.mocked(fetch).mockResolvedValueOnce(ok(body, 500));
      const view = render(<CandidaturesPage />);
      await waitFor(() =>
        expect(notify.addError).toHaveBeenCalledWith(`Chargement impossible : ${message}`),
      );
      view.unmount();
    }

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('mauvais json');
      },
    } as unknown as Response);
    render(<CandidaturesPage />);
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Chargement impossible : Erreur inattendue'),
    );
  });

  it('affiche les candidatures, filtre, note, change le statut et exporte', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    vi.mocked(fetch).mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || 'GET';
      if (init?.body) {
        calls.push({ url, method, body: String(init.body) });
      } else {
        calls.push({ url, method });
      }
      if (method === 'PATCH') {
        const patch = JSON.parse(String(init?.body));
        const current = applications.find((item) => url.endsWith(item.id));
        return ok({ application: { ...current, ...patch } });
      }
      return ok({ applications });
    });

    render(<CandidaturesPage />);
    expect(await screen.findByText('Awa Diop')).toBeInTheDocument();
    expect(screen.getByText('Proposée par Moussa')).toBeInTheDocument();
    expect(screen.getByText('Proposée par un CSM')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fiche du compte en attente' })).toHaveAttribute(
      'href',
      '/dashboard/users/user-9',
    );
    expect(screen.getByRole('link', { name: "Pièce d'identité" })).toHaveAttribute(
      'href',
      '/api/provider-applications/files/f1',
    );
    expect(screen.getByRole('link', { name: 'Pièce jointe' })).toHaveAttribute(
      'href',
      '/api/provider-applications/files/f2',
    );
    expect(screen.getByRole('link', { name: 'awa@example.com' })).toHaveAttribute('href', 'mailto:awa@example.com');
    expect(screen.getByRole('link', { name: '+221 77 000 00 00' })).toHaveAttribute('href', 'tel:+221770000000');
    expect(screen.getByText('E-mail à obtenir')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(
      screen.getByText(
        new Date('2024-03-01T10:30:00.000Z').toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }),
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Toutes (4)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Nouvelle (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Contactée (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Acceptée (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refusée (1)' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Contactée (1)' }));
    expect(screen.getByText('Clinique "Soleil"')).toBeInTheDocument();
    expect(screen.queryByText('Awa Diop')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Toutes (4)' }));

    fireEvent.change(screen.getByLabelText('Rechercher une candidature'), { target: { value: '  soleil  ' } });
    expect(screen.getByText('Clinique "Soleil"')).toBeInTheDocument();
    expect(screen.queryByText('Awa Diop')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Rechercher une candidature'), { target: { value: '221' } });
    expect(screen.getByText('Awa Diop')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Rechercher une candidature'), { target: { value: 'aucun-resultat' } });
    expect(screen.getByText('Aucune candidature ne correspond aux filtres.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Rechercher une candidature'), { target: { value: '' } });

    fireEvent.click(screen.getByRole('button', { name: /Export CSV/ }));
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:candidatures');

    fireEvent.change(screen.getByLabelText('Statut de la candidature de Awa Diop'), {
      target: { value: 'contacted' },
    });
    await waitFor(() =>
      expect(notify.addSuccess).toHaveBeenCalledWith('Awa Diop : contactée'),
    );
    const statusCall = calls.find((call) => call.method === 'PATCH' && call.body?.includes('contacted'));
    expect(statusCall?.url).toContain('/api/admin/provider-applications/1');

    const note = screen.getByLabelText('Note sur la candidature de Awa Diop');
    fireEvent.change(note, { target: { value: '  à rappeler  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(notify.addSuccess).toHaveBeenCalledWith('Note enregistrée'));
    const noteCall = calls.find((call) => call.method === 'PATCH' && call.body?.includes('à rappeler'));
    expect(JSON.parse(noteCall?.body || '{}')).toEqual({ note: 'à rappeler' });

    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    await waitFor(() => expect(calls.filter((call) => call.method === 'GET').length).toBeGreaterThan(1));
  });

  it("conserve la liste si le rafraîchissement ou l'enregistrement échoue", async () => {
    let phase: 'list' | 'fail' = 'list';
    vi.mocked(fetch).mockImplementation(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PATCH' || phase === 'fail') return ok({ error: 'Interdit' }, 500);
      return ok({ applications });
    });
    render(<CandidaturesPage />);
    expect(await screen.findByText('Awa Diop')).toBeInTheDocument();

    phase = 'fail';
    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Chargement impossible : Interdit'));
    expect(screen.getByText('Awa Diop')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Statut de la candidature de Awa Diop'), {
      target: { value: 'rejected' },
    });
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Interdit'));
  });
});
