/**
 * Portefeuille CSM : un ADMIN / SUPERADMIN passe AuthorizedRoute (accès à
 * tout) mais n'a pas de portefeuille ; l'API exige le rôle CSM et répondait
 * 403. La page doit l'expliquer sans appeler l'API.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockUseAuth, addError, addSuccess, notifications } = vi.hoisted(() => {
  const addError = vi.fn();
  const addSuccess = vi.fn();
  return {
    mockUseAuth: vi.fn(),
    addError,
    addSuccess,
    notifications: { addError, addSuccess },
  };
});

vi.mock('@/hooks/auth/useAuth', () => ({ useAuth: () => mockUseAuth() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => notifications,
}));
vi.mock('@/components/dashboard/DashboardHeader', () => ({
  default: ({ userName, subtitle }: { userName?: string; subtitle?: string }) => (
    <div>
      En-tête portefeuille
      <span>{userName}</span>
      <span>{subtitle}</span>
    </div>
  ),
}));

import CSMPorfolioPage from '@/app/dashboard/csm/portfolio/page';
import { hasExplicitRole } from '@/lib/auth/explicit-role';

const fetchMock = vi.fn();

function sessionWith(roles: string[], name?: string) {
  mockUseAuth.mockReturnValue({
    user: { id: 'u1', ...(name !== undefined ? { name } : { name: 'Test' }), roles, status: 'ACTIVE' },
    isAuthenticated: true,
    isLoading: false,
  });
}

function jsonBody(body: unknown, ok = true) {
  return { ok, json: async () => body };
}

function mockPortfolio(ids: unknown, providersBody: unknown, ok = { ids: true, providers: true }) {
  fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith('/api/csm/portfolio/providers')) return jsonBody(ids, ok.ids);
    return jsonBody(providersBody, ok.providers);
  });
}

function submitForm() {
  const form = screen.getByRole('button', { name: /Ajouter au portefeuille/ }).closest('form');
  fireEvent.submit(form!);
}

function fillIndividual(lastName = 'Diallo', email = 'a@b.c') {
  fireEvent.change(screen.getByRole('textbox', { name: /^Nom/ }), { target: { value: lastName } });
  fireEvent.change(screen.getByRole('textbox', { name: 'E-mail' }), { target: { value: email } });
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockImplementation(async (url: string) => ({
    ok: true,
    json: async () =>
      url.startsWith('/api/csm/portfolio/providers')
        ? { success: true, providerIds: [] }
        : { data: [] },
  }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Page portefeuille CSM', () => {
  it.each([['ADMIN'], ['SUPERADMIN']])(
    'explique la page à un %s sans appeler l’API du portefeuille',
    async (role) => {
      sessionWith([role]);
      render(<CSMPorfolioPage />);

      expect(await screen.findByText('Portefeuille CSM')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Candidatures prestataires' })).toHaveAttribute(
        'href',
        '/dashboard/admin/candidatures',
      );
      expect(screen.getByRole('link', { name: 'Prestataires' })).toHaveAttribute('href', '/dashboard/providers');
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('charge le portefeuille pour un CSM', async () => {
    sessionWith(['CSM']);
    render(<CSMPorfolioPage />);

    expect(await screen.findByText('Ajouter un prestataire')).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/csm/portfolio/providers'),
    );
    expect(await screen.findByText('Aucun prestataire dans votre portefeuille pour le moment.')).toBeInTheDocument();
  });

  it('demande le SIRET et le nom du gérant pour un établissement', async () => {
    sessionWith(['CSM']);
    render(<CSMPorfolioPage />);

    expect(await screen.findByRole('heading', { name: 'Ajouter un prestataire' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /SIRET \/ registre de commerce/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Établissement / entreprise' }));

    const siret = screen.getByRole('textbox', { name: /SIRET \/ registre de commerce/ });
    const manager = screen.getByRole('textbox', { name: /Nom du gérant/ });
    expect(siret).toBeRequired();
    expect(manager).toBeRequired();

    fireEvent.change(screen.getByRole('textbox', { name: /Nom de l'établissement/ }), {
      target: { value: 'Clinique du Port' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'E-mail' }), {
      target: { value: 'contact@clinique.sn' },
    });
    submitForm();

    expect(addError).toHaveBeenCalledWith('Indiquez le SIRET ou le registre de commerce');
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/api/csm/portfolio/providers',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('charge aussi le portefeuille pour un CSM qui est également admin', async () => {
    sessionWith(['ADMIN', 'CSM']);
    render(<CSMPorfolioPage />);

    expect(await screen.findByText('Ajouter un prestataire')).toBeInTheDocument();
  });
});

describe('Page portefeuille CSM — branches', () => {
  it('signale les erreurs de chargement et un nom CSM par défaut', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'u1', roles: ['CSM'], status: 'ACTIVE' },
      isAuthenticated: true,
      isLoading: false,
    });
    mockPortfolio({}, {}, { ids: false, providers: true });
    render(<CSMPorfolioPage />);
    expect(await screen.findByText('CSM')).toBeInTheDocument();
    await waitFor(() => expect(addError).toHaveBeenCalledWith('Impossible de récupérer le portefeuille'));

    addError.mockClear();
    mockPortfolio({ providerIds: [] }, {}, { ids: true, providers: false });
    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    await waitFor(() => expect(addError).toHaveBeenCalledWith('Impossible de récupérer les prestataires'));

    fetchMock.mockRejectedValue('panne');
    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    await waitFor(() => expect(addError).toHaveBeenCalledWith('Erreur lors du rafraîchissement'));
  });

  it('affiche statuts, coordonnées et repli de nom', async () => {
    mockPortfolio({ providerIds: ['p1', 'p2'] }, { providers: [{ id: 'p1', name: 'Awa' }] });
    sessionWith(['CSM'], 'Fatou');
    render(<CSMPorfolioPage />);
    expect(await screen.findByText('Awa')).toBeInTheDocument();
    expect(screen.getByText('Fatou')).toBeInTheDocument();
    expect(screen.getByText(/Dans le portefeuille/).parentElement).toHaveTextContent('2');

    mockPortfolio({}, {
      items: [{ _id: 'p2', firstName: 'Moussa', lastName: 'Bah', status: 'PENDING', category: 'HEALTH', phone: '+221' }],
    });
    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    expect(await screen.findByText('Moussa Bah')).toBeInTheDocument();
    expect(screen.getByText('En attente de validation')).toBeInTheDocument();
    expect(screen.getByText('HEALTH')).toBeInTheDocument();
    expect(screen.getByText('+221')).toBeInTheDocument();

    mockPortfolio({}, [{ email: 'seul@test.fr', status: 'ACTIVE' }]);
    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    expect(await screen.findAllByText('seul@test.fr')).not.toHaveLength(0);
    expect(screen.getByText('Actif')).toBeInTheDocument();
    expect(screen.getByText(/E-mail :/)).toBeInTheDocument();

    mockPortfolio({}, {
      data: [
        { status: 'INACTIVE' },
        { name: 'Sans mail', status: 'SUSPENDED', email: 'prestataire-x@a-completer.invalid', phone: '77000' },
        { status: 'ARCHIVED', firstName: '   ', lastName: '   ' },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    expect(await screen.findByText('Inactif')).toBeInTheDocument();
    expect(screen.getByText('Suspendu')).toBeInTheDocument();
    expect(screen.getByText('ARCHIVED')).toBeInTheDocument();
    expect(screen.getByText('Sans mail')).toBeInTheDocument();
    expect(screen.queryByText('prestataire-x@a-completer.invalid')).not.toBeInTheDocument();
    expect(screen.getByText('77000')).toBeInTheDocument();
    expect(screen.getAllByText('Prestataire').length).toBeGreaterThan(0);
  });

  it('ignore une charge utile qui n’est pas une liste', async () => {
    mockPortfolio({ providerIds: [] }, { data: { unexpected: true } });
    sessionWith(['CSM']);
    render(<CSMPorfolioPage />);
    expect(await screen.findByText('Aucun prestataire dans votre portefeuille pour le moment.')).toBeInTheDocument();
  });

  it('bloque un ajout incomplet', async () => {
    sessionWith(['CSM']);
    render(<CSMPorfolioPage />);
    await screen.findByRole('heading', { name: 'Ajouter un prestataire' });

    submitForm();
    expect(addError).toHaveBeenCalledWith('Indiquez le nom du prestataire');
    fireEvent.change(screen.getByRole('textbox', { name: /^Nom/ }), { target: { value: 'Diallo' } });
    submitForm();
    expect(addError).toHaveBeenCalledWith('Indiquez au moins un e-mail ou un téléphone');

    fireEvent.click(screen.getByRole('radio', { name: 'Établissement / entreprise' }));
    expect(screen.getByText(/Pour un établissement/)).toBeInTheDocument();
    submitForm();
    expect(addError).toHaveBeenCalledWith("Indiquez le nom de l'établissement");
    fireEvent.change(screen.getByRole('textbox', { name: /Nom de l'établissement/ }), { target: { value: 'Clinique' } });
    fireEvent.change(screen.getByRole('textbox', { name: /SIRET/ }), { target: { value: '123' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Nom du gérant/ }), { target: { value: 'A' } });
    submitForm();
    expect(addError).toHaveBeenCalledWith('Indiquez le nom du gérant');

    fireEvent.click(screen.getByRole('radio', { name: 'Indépendant' }));
    expect(screen.queryByRole('textbox', { name: /SIRET/ })).not.toBeInTheDocument();
    expect(screen.getByText(/ainsi qu'un e-mail ou un téléphone/)).toBeInTheDocument();
  });

  it('ajoute un indépendant puis un établissement créé', async () => {
    sessionWith(['CSM']);
    render(<CSMPorfolioPage />);
    await screen.findByRole('heading', { name: 'Ajouter un prestataire' });
    fireEvent.change(screen.getByRole('textbox', { name: /Prénom/ }), { target: { value: 'Awa' } });
    fillIndividual();
    fireEvent.change(screen.getByRole('textbox', { name: 'Téléphone' }), { target: { value: '   ' } });
    fireEvent.change(screen.getByRole('combobox', { name: /Catégorie/ }), { target: { value: 'BTP' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Ville' }), { target: { value: 'Dakar' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Note pour l'admin/ }), { target: { value: 'Connu' } });

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') return jsonBody({ data: { status: 'linked', providerName: 'Awa Diallo' } });
      void input;
      return jsonBody({ providerIds: ['p1'], data: [] });
    });
    submitForm();
    await waitFor(() => expect(addSuccess).toHaveBeenCalledWith('Awa Diallo retrouvé et ajouté à votre portefeuille'));
    const post = fetchMock.mock.calls.find((call) => (call[1] as RequestInit | undefined)?.method === 'POST');
    const sent = JSON.parse(String((post?.[1] as RequestInit).body)) as { provider: Record<string, string> };
    expect(sent.provider).toMatchObject({
      type: 'INDIVIDUAL',
      firstName: 'Awa',
      lastName: 'Diallo',
      email: 'a@b.c',
      category: 'BTP',
      city: 'Dakar',
      notes: 'Connu',
    });
    expect(sent.provider['phone']).toBeUndefined();

    fireEvent.click(screen.getByRole('radio', { name: 'Établissement / entreprise' }));
    fireEvent.change(screen.getByRole('textbox', { name: /Nom de l'établissement/ }), { target: { value: 'Clinique du Port' } });
    fireEvent.change(screen.getByRole('textbox', { name: /SIRET/ }), { target: { value: 'SN-1' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Nom du gérant/ }), { target: { value: 'Fatou Ndiaye' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Téléphone' }), { target: { value: '+22177000' } });
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      if (init?.method === 'POST') {
        return jsonBody({ status: 'created', providerName: 'Clinique du Port', missingInfo: ['e-mail'] });
      }
      return jsonBody({ providerIds: [], data: [] });
    });
    submitForm();
    await waitFor(() =>
      expect(addSuccess).toHaveBeenCalledWith(expect.stringContaining('Informations manquantes : e-mail'), 8000),
    );
  });

  it('couvre les échecs d’ajout et un compte créé sans liste manquante', async () => {
    sessionWith(['CSM']);
    render(<CSMPorfolioPage />);
    await screen.findByRole('heading', { name: 'Ajouter un prestataire' });
    fillIndividual();

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      if (init?.method === 'POST') return jsonBody({ error: 'Refus' }, false);
      return jsonBody({ data: [] });
    });
    submitForm();
    await waitFor(() => expect(addError).toHaveBeenCalledWith('Refus'));

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      if (init?.method === 'POST') return jsonBody({ message: 'Déjà présent' }, false);
      return jsonBody({ data: [] });
    });
    submitForm();
    await waitFor(() => expect(addError).toHaveBeenCalledWith('Déjà présent'));

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      if (init?.method === 'POST') return jsonBody({}, false);
      return jsonBody({ data: [] });
    });
    submitForm();
    await waitFor(() => expect(addError).toHaveBeenCalledWith("Impossible d'ajouter ce prestataire"));

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      if (init?.method === 'POST') return { ok: true, json: async () => { throw new Error('json'); } };
      return jsonBody({ data: [] });
    });
    submitForm();
    await waitFor(() => expect(addSuccess).toHaveBeenCalledWith('Prestataire retrouvé et ajouté à votre portefeuille'));

    fillIndividual('Solo', 'solo@test.fr');
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      if (init?.method === 'POST') return jsonBody({ data: { status: 'created', providerName: 'Solo' } });
      return jsonBody({ data: [] });
    });
    submitForm();
    await waitFor(() =>
      expect(addSuccess).toHaveBeenCalledWith(expect.stringContaining("Solo n'avait pas de compte"), 8000),
    );

    fillIndividual();
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      if (init?.method === 'POST') throw 'ajout';
      return jsonBody({ data: [] });
    });
    submitForm();
    await waitFor(() => expect(addError).toHaveBeenCalledWith('Erreur lors de l’ajout'));
  });

  it('retire un prestataire ou ignore un identifiant vide', async () => {
    mockPortfolio({ providerIds: ['p1'] }, { data: [{ id: 'p1', name: 'Awa', status: 'ACTIVE' }] });
    sessionWith(['CSM']);
    render(<CSMPorfolioPage />);
    expect(await screen.findByText('Awa')).toBeInTheDocument();

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      if (init?.method === 'DELETE') return jsonBody({}, false);
      return jsonBody({ providerIds: ['p1'], data: [{ id: 'p1', name: 'Awa' }] });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    await waitFor(() => expect(addError).toHaveBeenCalledWith('Impossible de retirer ce prestataire'));

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      if (init?.method === 'DELETE') return jsonBody({});
      return jsonBody({ providerIds: [], data: [] });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    await waitFor(() => expect(addSuccess).toHaveBeenCalledWith('Prestataire retiré du portefeuille'));

    mockPortfolio({ providerIds: ['p1'] }, { data: [{ id: 'p1', name: 'Awa' }] });
    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    expect(await screen.findByText('Awa')).toBeInTheDocument();
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      if (init?.method === 'DELETE') throw 'suppr';
      return jsonBody({ data: [{ id: 'p1', name: 'Awa' }] });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    await waitFor(() => expect(addError).toHaveBeenCalledWith('Erreur lors de la suppression'));

    mockPortfolio({}, { data: [{}] });
    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    expect(await screen.findByText('Prestataire')).toBeInTheDocument();
    const before = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it('montre le chargement puis revient à un indépendant', async () => {
    let release: (value: unknown) => void = () => undefined;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    fetchMock.mockImplementation(() => gate.then(() => jsonBody({ providerIds: [], data: [] })));
    sessionWith(['CSM']);
    render(<CSMPorfolioPage />);
    expect(await screen.findByText('Chargement…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rafraîchir/ })).toBeDisabled();
    await act(async () => {
      release(undefined);
    });
    expect(await screen.findByRole('heading', { name: 'Ajouter un prestataire' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Chargement…')).not.toBeInTheDocument());
  });
});

describe('hasExplicitRole', () => {
  it('exige le rôle porté par le compte (sans équivalence admin)', () => {
    expect(hasExplicitRole({ roles: ['CSM'] }, 'CSM')).toBe(true);
    expect(hasExplicitRole({ roles: ['csm'] }, 'CSM')).toBe(true);
    expect(hasExplicitRole({ roles: ['ADMIN'] }, 'CSM')).toBe(false);
    expect(hasExplicitRole({ roles: ['SUPERADMIN'] }, 'CSM')).toBe(false);
    expect(hasExplicitRole(null, 'CSM')).toBe(false);
    expect(hasExplicitRole({}, 'CSM')).toBe(false);
  });
});
