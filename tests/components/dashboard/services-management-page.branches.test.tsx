/**
 * Branches encore ouvertes de la page de gestion des services.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Service, ServiceOption } from '@/hooks/services';

const notify = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  addWarning: vi.fn(),
  addInfo: vi.fn(),
}));
const state = vi.hoisted(() => ({
  roles: ['ADMIN'] as string[],
  omitId: false,
  services: [] as unknown[],
  options: [] as unknown[],
  loading: false,
  error: null as string | null,
  confirm: true,
  refetchServices: vi.fn(async () => {}),
  refetchOptions: vi.fn(async () => {}),
}));
const modal = vi.hoisted(() => ({
  service: {
    id: 'nouveau',
    category: 'HEALTH',
    label: 'Nouveau',
    description: 'Texte',
    price: 10,
    isActive: true,
    important: false,
    metadata: {} as Record<string, unknown>,
    associatedOptions: [] as string[],
  },
  option: {
    label: 'Urgence',
    description: 'Rapide',
    price: 5,
    optional: true,
    isActive: true,
  },
  pack: {
    label: 'Pack neuf',
    description: 'Ensemble',
    category: 'HEALTH',
    serviceIds: ['h'] as string[],
    isActive: true,
  },
}));

vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('@/components/ui/ConfirmProvider', () => ({ useConfirm: () => async () => state.confirm }));
vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({
    user: state.omitId ? { roles: state.roles } : { id: 'u1', roles: state.roles },
  }),
}));
vi.mock('@/hooks/services', () => ({
  useServices: () => ({
    services: state.services,
    loading: state.loading,
    error: state.error,
    refetch: state.refetchServices,
  }),
  useServiceOptions: () => ({
    options: state.options,
    loading: false,
    error: null,
    refetch: state.refetchOptions,
  }),
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));
vi.mock('../../../app/dashboard/services/_components/modals/ServiceFormModal', () => ({
  default: ({ onSave, onCancel }: { onSave: (data: typeof modal.service) => void; onCancel: () => void }) => (
    <div>
      <button type="button" onClick={() => onSave(modal.service)}>Sauver le service</button>
      <button type="button" onClick={onCancel}>Annuler le service</button>
    </div>
  ),
}));
vi.mock('../../../app/dashboard/services/_components/modals/OptionFormModal', () => ({
  default: ({ onSave, onCancel }: { onSave: (data: typeof modal.option) => void; onCancel: () => void }) => (
    <div>
      <button type="button" onClick={() => onSave(modal.option)}>Sauver l’option</button>
      <button type="button" onClick={onCancel}>Annuler l’option</button>
    </div>
  ),
}));
vi.mock('../../../app/dashboard/services/_components/modals/PackFormModal', () => ({
  default: ({ onSave, onCancel }: { onSave: (data: typeof modal.pack) => void; onCancel: () => void }) => (
    <div>
      <button type="button" onClick={() => onSave(modal.pack)}>Sauver le pack</button>
      <button type="button" onClick={onCancel}>Annuler le pack</button>
    </div>
  ),
}));

import ServicesManagementPage from '../../../app/dashboard/services/page';

type Call = { url: string; method: string; body: unknown };
type Reply = {
  ok?: boolean;
  status?: number;
  statusText?: string;
  data?: unknown;
  text?: string;
  textThrows?: unknown;
  jsonThrows?: unknown;
  networkThrows?: unknown;
};

let calls: Call[];
let respond: (call: Call) => Reply | undefined;

function svc(id: string, extra: Partial<Service> = {}): Service {
  return {
    id,
    category: 'HEALTH',
    label: `Service ${id}`,
    description: `Description ${id}`,
    price: 50,
    isActive: true,
    important: false,
    optional: false,
    ...extra,
  };
}

function opt(id: string, extra: Partial<ServiceOption> = {}): ServiceOption {
  return {
    id,
    category: 'HEALTH',
    label: `Option ${id}`,
    description: `Détail ${id}`,
    price: 10,
    optional: true,
    isActive: true,
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.roles = ['ADMIN'];
  state.omitId = false;
  state.loading = false;
  state.error = null;
  state.confirm = true;
  state.services = [
    svc('h', { associatedOptions: ['multi'] }),
    svc('e', { category: 'EDUCATION', associatedOptions: ['multi'] }),
    svc('b', { category: 'BTP' }),
    svc('legal', { category: 'LEGAL', label: 'Conseil juridique' }),
    svc('vide', { category: '', label: 'Sans catégorie' }),
    svc('bare'),
    svc('dernier', { label: 'Service dernier', description: 'Page suivante' }),
  ];
  state.options = [
    opt('multi', { category: '', associatedServices: ['h', 'e'] }),
    opt('seul', { category: '', associatedServices: [] }),
  ];
  calls = [];
  respond = () => undefined;
  Object.defineProperty(window, 'scrollTo', { configurable: true, value: vi.fn() });
  vi.mocked(global.fetch).mockImplementation(async (input, init) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    const reply = respond(call) ?? {};
    if (reply.networkThrows !== undefined) throw reply.networkThrows;
    const data = reply.data ?? { success: true, codes: [], data: [] };
    return {
      ok: reply.ok ?? true,
      status: reply.status ?? (reply.ok === false ? 400 : 200),
      statusText: reply.statusText ?? '',
      json: async () => {
        if ('jsonThrows' in reply) throw reply.jsonThrows;
        return data;
      },
      text: async () => {
        if ('textThrows' in reply) throw reply.textThrows;
        return reply.text ?? JSON.stringify(data);
      },
    } as Response;
  });
});

const renderPage = () => render(<ServicesManagementPage />);
const tab = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('Gestion des services — branches restantes', () => {
  it('affiche les catégories vides, santé, éducation, BTP et inconnues, puis pagine et recherche', () => {
    renderPage();
    expect(screen.getAllByText('Santé').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Éducation').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Immobilier & BTP').length).toBeGreaterThan(0);
    expect(screen.getByText('Conseil juridique')).toBeInTheDocument();
    expect(screen.getAllByText('LEGAL').length).toBeGreaterThan(0);
    expect(screen.getByText('Sans catégorie')).toBeInTheDocument();
    expect(screen.getAllByText('Multi-catégories').length).toBeGreaterThan(0);

    const navs = screen.getAllByRole('navigation', { name: 'Pagination' });
    expect(screen.queryByText('Service dernier')).not.toBeInTheDocument();
    fireEvent.click(within(navs[0]!).getByRole('button', { name: '2' }));
    expect(screen.getByText('Service dernier')).toBeInTheDocument();
    expect(window.scrollTo).toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText('Rechercher un service...'), { target: { value: 'introuvable' } });
    expect(screen.getByText('Aucun service trouvé')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Rechercher un service...'), { target: { value: 'page suivante' } });
    expect(screen.getByText('Service dernier')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Rechercher un service...'), { target: { value: '' } });
    fireEvent.change(screen.getByTitle('Filtrer par catégorie'), { target: { value: 'HEALTH' } });
    expect(screen.getByText('Service h')).toBeInTheDocument();
    expect(screen.queryByText('Conseil juridique')).not.toBeInTheDocument();
  });

  it('signale une option rattachée à plusieurs catégories', () => {
    renderPage();
    tab(/Options/);
    expect(screen.getByText(/\(\+1\)/)).toBeInTheDocument();
    expect(screen.getByText('Multi-catégories')).toBeInTheDocument();
  });

  it('refuse la création d’option à un compte qui n’est pas administrateur', async () => {
    state.roles = ['CSM'];
    state.omitId = true;
    renderPage();
    tab(/Options/);
    fireEvent.click(screen.getByRole('button', { name: /Nouvelle option/ }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sauver l’option' })));
    expect(notify.addError).toHaveBeenCalledWith('Vous devez être administrateur pour effectuer cette action');
  });

  it('lit les erreurs HTTP d’un service, y compris une réponse illisible et un identifiant métier', async () => {
    state.omitId = true;
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Nouveau service/ }));

    respond = () => ({ ok: false, status: 422, statusText: '', textThrows: new Error('coupé') });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sauver le service' })));
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la lecture de la réponse'),
    );

    respond = () => ({ ok: false, status: 422, textThrows: 'plouf' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sauver le service' })));
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la lecture de la réponse'),
    );

    respond = () => ({ ok: false, status: 422, text: '' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sauver le service' })));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Réponse vide'));

    respond = () => ({ ok: false, status: 422, data: { message: 'libellé pris' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sauver le service' })));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('libellé pris'));

    respond = () => ({ ok: false, status: 418, data: {} });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sauver le service' })));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur HTTP: 418'));

    fireEvent.click(screen.getByRole('button', { name: 'Annuler le service' }));
    fireEvent.click(screen.getAllByTitle('Modifier')[5]!);
    respond = () => ({ networkThrows: 'panne' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sauver le service' })));
    await waitFor(() =>
      expect(calls.some((call) => call.method === 'PUT' && call.url === '/api/services/bare')).toBe(true),
    );
    expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'opération");
  });

  it('détaille les échecs de suppression, d’association et de dissociation', async () => {
    renderPage();
    respond = () => ({ ok: false, data: { message: 'interdit' } });
    await act(async () => fireEvent.click(screen.getAllByTitle('Supprimer')[5]!));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('interdit'));
    expect(calls.some((call) => call.url === '/api/services/bare')).toBe(true);

    respond = () => ({ ok: false, data: {} });
    await act(async () => fireEvent.click(screen.getAllByTitle('Supprimer')[5]!));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la suppression'));

    respond = () => ({ jsonThrows: 'plouf' });
    await act(async () => fireEvent.click(screen.getAllByTitle('Supprimer')[5]!));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la suppression'));

    tab(/Associations/);
    fireEvent.change(screen.getByTitle('Sélectionner un service'), { target: { value: 'b' } });
    fireEvent.change(screen.getByTitle('Sélectionner une option'), { target: { value: 'seul' } });
    respond = () => ({ ok: false, data: {} });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Associer' })));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'association"));

    respond = () => ({ jsonThrows: 'plouf' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Associer' })));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'association"));

    fireEvent.change(screen.getByTitle('Sélectionner un service'), { target: { value: 'h' } });
    fireEvent.change(screen.getByTitle('Sélectionner une option'), { target: { value: 'multi' } });
    respond = () => ({ ok: false, data: {} });
    await act(async () => fireEvent.click(screen.getAllByRole('button', { name: 'Dissocier' })[0]!));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la dissociation'));

    respond = () => ({ networkThrows: 'plouf' });
    await act(async () => fireEvent.click(screen.getAllByRole('button', { name: 'Dissocier' })[0]!));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la dissociation'));
  });

  it('détaille les échecs de création et de suppression d’option', async () => {
    renderPage();
    tab(/Options/);
    fireEvent.click(screen.getByRole('button', { name: /Nouvelle option/ }));
    respond = () => ({ ok: false, data: {} });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sauver l’option' })));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur HTTP: 400'));

    respond = () => ({ ok: false, data: { message: 'doublon' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sauver l’option' })));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('doublon'));

    respond = () => ({ networkThrows: 'plouf' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sauver l’option' })));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'opération"));

    fireEvent.click(screen.getByRole('button', { name: 'Annuler l’option' }));
    respond = () => ({ ok: false, data: { message: 'refus' } });
    await act(async () => fireEvent.click(screen.getAllByTitle('Supprimer')[0]!));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('refus'));

    respond = () => ({ ok: false, data: {} });
    await act(async () => fireEvent.click(screen.getAllByTitle('Supprimer')[0]!));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la suppression'));

    respond = () => ({ jsonThrows: 'plouf' });
    await act(async () => fireEvent.click(screen.getAllByTitle('Supprimer')[0]!));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la suppression'));
  });

  it('couvre les statuts des codes, les replis du formulaire, et les suppressions carte ou tableau', async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const past = new Date(Date.now() - 86_400_000).toISOString();
    const codes = [
      { _id: 'full', label: 'PLEIN', percentage: 20, validFrom: past, validUntil: future, maxUsage: 5, usageCount: 1, status: 'valid', calculatedStatus: 'valid' },
      { _id: 'sparse', status: 'valid', usageCount: 0 },
      { _id: 'open', label: 'OUVERT', percentage: 10, status: 'valid', validUntil: future, usageCount: 3 },
      { _id: 'capped', label: 'CAP', percentage: 5, status: 'valid', validUntil: future, maxUsage: 1, usageCount: 1 },
      { _id: 'old', label: 'OLD', percentage: 5, status: 'valid', validUntil: past, usageCount: 0 },
      { _id: 'dead', label: 'DEAD', percentage: 5, calculatedStatus: 'expired', validUntil: future, usageCount: 0 },
    ];
    respond = (call) => (
      call.url.includes('/api/promotion-codes') ? { data: { success: true, codes } } : undefined
    );
    renderPage();
    tab(/Codes promotionnels/);
    expect((await screen.findAllByText('PLEIN')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Valide').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Invalide').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Expiré').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/N\/A/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/illimité/).length).toBeGreaterThan(0);

    const cards = () => document.querySelector('.md\\:hidden') as HTMLElement;
    fireEvent.click(within(cards()).getAllByRole('button', { name: /^Modifier$/ })[1]!);
    expect(screen.getByLabelText(/Pourcentage de réduction/)).toHaveValue(10);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));

    const table = () => screen.getByRole('table', { name: 'Codes promotionnels' });
    fireEvent.click(within(table()).getAllByTitle('Modifier')[1]!);
    expect(screen.getByLabelText(/Pourcentage de réduction/)).toHaveValue(10);
    fireEvent.change(screen.getByLabelText(/Usage maximum/), { target: { value: '4' } });
    respond = (call) => {
      if (call.method === 'PATCH') return { networkThrows: 'plouf' };
      return { data: { success: true, codes } };
    };
    fireEvent.change(screen.getByLabelText('Statut'), { target: { value: 'expired' } });
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la mise à jour'));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));

    respond = (call) => {
      if (call.method === 'DELETE') return { data: { success: true } };
      return { data: { success: true, codes } };
    };
    await act(async () => {
      fireEvent.click(within(cards()).getAllByRole('button', { name: /^Supprimer$/ })[0]!);
    });
    await waitFor(() => expect(notify.addSuccess).toHaveBeenCalledWith('Code promotionnel supprimé'));

    respond = (call) => {
      if (call.method === 'DELETE') return { ok: false, data: { message: 'refusé' } };
      return { data: { success: true, codes } };
    };
    await act(async () => {
      fireEvent.click(within(table()).getAllByTitle('Supprimer')[0]!);
    });
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('refusé'));

    respond = (call) => {
      if (call.method === 'DELETE') return { data: { success: false } };
      return { data: { success: true, codes } };
    };
    await act(async () => {
      fireEvent.click(within(table()).getAllByTitle('Supprimer')[0]!);
    });
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la suppression'));

    respond = (call) => {
      if (call.method === 'DELETE') return { jsonThrows: 'plouf' };
      return { data: { success: true, codes } };
    };
    await act(async () => {
      fireEvent.click(within(cards()).getAllByRole('button', { name: /^Supprimer$/ })[0]!);
    });
    await act(async () => {
      fireEvent.click(within(table()).getAllByTitle('Supprimer')[0]!);
    });
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la suppression'));

    state.confirm = false;
    await act(async () => {
      fireEvent.click(within(cards()).getAllByRole('button', { name: /^Supprimer$/ })[1]!);
    });
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(5);
  });

  it('signale un catalogue de codes vide, en échec, ou illisible', async () => {
    respond = () => ({ data: { success: true } });
    renderPage();
    tab(/Codes promotionnels/);
    expect(await screen.findByText('Aucun code promotionnel')).toBeInTheDocument();

    respond = () => ({ data: { success: false } });
    tab(/Services/);
    tab(/Codes promotionnels/);
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors du chargement des codes promotionnels'),
    );

    respond = () => ({ networkThrows: 'plouf' });
    tab(/Services/);
    tab(/Codes promotionnels/);
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors du chargement des codes promotionnels'),
    );
  });

  it('refuse une sauvegarde de code sans message, puis enregistre les champs optionnels', async () => {
    renderPage();
    tab(/Codes promotionnels/);
    await screen.findByText('Aucun code promotionnel');
    fireEvent.click(screen.getByRole('button', { name: /Nouveau code/ }));
    fireEvent.change(screen.getByLabelText(/Date de fin/), { target: { value: '2026-12-31' } });
    fireEvent.change(screen.getByLabelText(/Date de début/), { target: { value: '' } });
    respond = () => ({ data: { success: false } });
    fireEvent.submit(screen.getByRole('button', { name: 'Créer' }).closest('form')!);
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la sauvegarde'));

    fireEvent.change(screen.getByLabelText(/Label/), { target: { value: 'PROMO' } });
    fireEvent.change(screen.getByLabelText(/Date de début/), { target: { value: '2026-01-01' } });
    fireEvent.change(screen.getByLabelText(/Usage maximum/), { target: { value: '3' } });
    respond = () => ({ data: { success: true, codes: [] } });
    fireEvent.submit(screen.getByRole('button', { name: 'Créer' }).closest('form')!);
    await waitFor(() =>
      expect(notify.addSuccess).toHaveBeenCalledWith('Code promotionnel créé avec succès'),
    );
    const created = calls.filter((call) => call.method === 'POST' && call.url === '/api/promotion-codes').at(-1);
    expect(created?.body).toMatchObject({ label: 'PROMO', maxUsage: 3 });
  });

  it('filtre les packs incomplets, et détaille leurs erreurs de lecture, d’enregistrement et de suppression', async () => {
    const packs = [
      { _id: 'mongo-pack', category: '', isActive: false, serviceIds: 'nope' },
      { id: 'pack-edu', _id: 'mongo-edu', label: 'Pack école', description: 'Fournitures scolaires', category: 'EDUCATION', serviceIds: ['e'], isActive: true },
      { id: 'pack-legal', label: 'Pack droit', category: 'LEGAL', serviceIds: [], isActive: true },
    ];
    respond = () => ({ data: { success: true, data: packs } });
    renderPage();
    tab(/Packs/);
    expect(await screen.findByText('Pack école')).toBeInTheDocument();
    expect(screen.getAllByText('Multi-catégories').length).toBeGreaterThan(0);
    expect(screen.getAllByText('LEGAL').length).toBeGreaterThan(0);
    expect(screen.getByText('Inactif')).toBeInTheDocument();
    expect(screen.getAllByText('0').length).toBeGreaterThan(0);

    fireEvent.change(screen.getByPlaceholderText('Rechercher un pack...'), { target: { value: 'fournitures' } });
    expect(screen.getByText('Pack école')).toBeInTheDocument();
    expect(screen.queryByText('Pack droit')).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Rechercher un pack...'), { target: { value: '' } });

    const table = screen.getByRole('table', { name: 'Liste des packs' });
    fireEvent.click(within(table).getAllByTitle('Modifier')[0]!);
    respond = (call) => (
      call.method === 'PATCH' ? { networkThrows: 'plouf' } : { data: { success: true, data: packs } }
    );
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sauver le pack' })));
    await waitFor(() =>
      expect(calls.some((call) => call.method === 'PATCH' && call.url === '/api/packs/mongo-pack')).toBe(true),
    );
    expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'opération");

    respond = (call) => (
      call.method === 'DELETE' ? { data: { success: false } } : { data: { success: true, data: packs } }
    );
    await act(async () => fireEvent.click(within(table).getAllByTitle('Supprimer')[0]!));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la suppression'));
    expect(calls.some((call) => call.url === '/api/packs/mongo-pack' && call.method === 'DELETE')).toBe(true);

    respond = (call) => (
      call.method === 'DELETE' ? { jsonThrows: 'plouf' } : { data: { success: true, data: packs } }
    );
    await act(async () => fireEvent.click(within(table).getAllByTitle('Supprimer')[0]!));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la suppression'));

    respond = () => ({ data: { success: true, data: { pas: 'un tableau' } } });
    tab(/Services/);
    tab(/Packs/);
    await waitFor(() => expect(screen.getByText('Aucun pack')).toBeInTheDocument());

    respond = () => ({ data: { success: false } });
    tab(/Services/);
    tab(/Packs/);
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors du chargement des packs'),
    );

    respond = () => ({ networkThrows: 'plouf' });
    tab(/Services/);
    tab(/Packs/);
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors du chargement des packs'),
    );
  });
});
