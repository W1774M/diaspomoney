import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const notify = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  addWarning: vi.fn(),
  addInfo: vi.fn(),
}));
const state = vi.hoisted(() => ({
  user: null as null | { name?: string; email?: string; phone?: string },
  services: [] as unknown[],
  servicesLoading: false,
  servicesError: null as string | null,
  options: [] as unknown[],
  optionsLoading: false,
  optionsError: null as string | null,
  refetchServices: vi.fn(),
  refetchOptions: vi.fn(),
  push: vi.fn(),
}));

vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({ user: state.user, isAuthenticated: !!state.user }),
}));
vi.mock('@/hooks/services/useServices', () => ({
  useServices: () => ({
    services: state.services,
    loading: state.servicesLoading,
    error: state.servicesError,
    refetch: state.refetchServices,
  }),
}));
vi.mock('@/hooks/services/useServiceOptions', () => ({
  useServiceOptions: () => ({
    options: state.options,
    loading: state.optionsLoading,
    error: state.optionsError,
    refetch: state.refetchOptions,
  }),
}));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void; 'aria-label'?: string }) => (
    <input aria-label={rest['aria-label']} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/components/payments/StripeCheckout', () => ({
  StripeCheckout: ({
    amountInMinorUnit,
    onSuccess,
    onError,
  }: {
    amountInMinorUnit: number;
    onSuccess: (id: string) => void;
    onError: (e: string) => void;
  }) => (
    <div>
      <p>Montant Stripe : {amountInMinorUnit}</p>
      <button type="button" onClick={() => onSuccess('pi_123')}>Payer</button>
      <button type="button" onClick={() => onSuccess('')}>Payer à vide</button>
      <button type="button" onClick={() => onError('carte refusée')}>Échec carte</button>
    </div>
  ),
}));

import { ServiceBookingWizard } from '../../../components/services/ServiceBookingWizard';
import type { ServiceType } from '../../../lib/types/service-booking.types';

const STORAGE_KEY = 'serviceBookingData';

type Call = { url: string; method: string; body: any };
let calls: Call[];
let respond: (call: Call) => { ok?: boolean; status?: number; data?: unknown; badJson?: boolean } | undefined;

const clinic = {
  id: 'cl1',
  name: 'Clinique du Port',
  image: '/c.png',
  location: 'Douala',
  specialties: ['Cardiologie'],
  specialistPrice: '80',
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  state.user = null;
  state.servicesLoading = false;
  state.servicesError = null;
  state.optionsLoading = false;
  state.optionsError = null;
  state.services = [
    { id: 'svc-a', category: 'EDUCATION', label: 'Frais de scolarité', description: '', price: 100, important: false },
    { id: 'svc-b', category: 'EDUCATION', label: 'Cours particuliers', description: 'Soutien', price: 40, important: true },
    { id: 'svc-c', category: 'EDUCATION', label: 'Sur mesure', description: 'Devis', price: 0, important: false },
  ];
  state.options = [
    { id: 'opt-1', category: 'EDUCATION', label: 'Fournitures', description: 'Cahiers', price: 15, associatedServices: [] },
  ];
  calls = [];
  respond = () => undefined;
  vi.mocked(global.fetch).mockImplementation(async (input, init) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    const r = respond(call) ?? {};
    const data = r.data ?? (call.url.includes('track-progress') ? { bookingId: 'draft-1' } : { success: true, bookingId: 'bk-1' });
    return {
      ok: r.ok ?? true,
      status: r.status ?? 200,
      statusText: r.ok === false ? 'Bad Request' : 'OK',
      json: async () => {
        if (r.badJson) throw new Error('not json');
        return data;
      },
      text: async () => 'texte brut',
    } as Response;
  });
});

const next = () => act(async () => fireEvent.click(screen.getByRole('button', { name: /Suivant/ })));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

function fillPeople() {
  type('Prénom du client', 'Awa');
  type('Nom du client', 'Diallo');
  type('Téléphone du client', '+33600000000');
  type('Email du client', 'awa@example.com');
  type('Prénom du bénéficiaire', 'Moussa');
  type('Nom du bénéficiaire', 'Diallo');
  type('Téléphone du bénéficiaire', '+237600000000');
  type('Email du bénéficiaire', 'moussa@example.com');
  type('Localisation du bénéficiaire', 'Yaoundé');
}

async function toPayment(serviceLabel = 'Frais de scolarité', options: string[] = []) {
  fillPeople();
  await next();
  fireEvent.click(screen.getByRole('button', { name: new RegExp(serviceLabel) }));
  for (const o of options) fireEvent.click(screen.getByRole('button', { name: new RegExp(o) }));
  await next();
}

function putDraft(partial: Record<string, unknown>) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      currentStep: 3,
      serviceType: 'EDUCATION',
      clientInfo: { firstName: 'Awa', lastName: 'Diallo', phone: '1', email: 'a@x.fr' },
      beneficiaryInfo: { firstName: 'Moussa', lastName: 'Diallo', phone: '2' },
      selectedService: {
        serviceId: 'svc-a',
        category: 'EDUCATION',
        label: 'Frais',
        description: 'd',
        price: 40,
      },
      additionalOptions: [],
      paymentIntentId: null,
      paymentConfirmed: false,
      availability: { selectedDate: null, selectedTime: null },
      totalAmount: 40,
      ...partial,
    }),
  );
}

async function renderDraft(partial: Record<string, unknown>, typeName?: ServiceType) {
  putDraft(partial);
  const view = render(
    typeName ? <ServiceBookingWizard initialServiceType={typeName} /> : <ServiceBookingWizard />,
  );
  await screen.findByRole('button', { name: 'Payer' });
  return view;
}

describe('Assistant de réservation — branches restantes', () => {
  it('ignore une clinique déjà choisie et un type hors santé, école ou immobilier', async () => {
    const first = { ...clinic, name: 'Clinique A' };
    const { rerender, unmount } = render(<ServiceBookingWizard initialServiceType="EDUCATION" initialClinic={first} />);
    await act(async () => {});
    rerender(<ServiceBookingWizard initialServiceType="EDUCATION" initialClinic={{ ...first, name: 'Clinique B' }} />);
    await toPayment();
    expect(screen.getByText('Clinique A')).toBeInTheDocument();
    expect(screen.queryByText('Clinique B')).not.toBeInTheDocument();
    unmount();

    render(<ServiceBookingWizard initialServiceType="LEGAL" />);
    expect(screen.queryByRole('heading', { name: /Réservation - Service/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Informations' })).toBeInTheDocument();
  });

  it('pré-remplit un client sans nom ni téléphone quand le brouillon n’a pas d’e-mail', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        currentStep: 1,
        serviceType: 'EDUCATION',
        clientInfo: {},
        beneficiaryInfo: {},
        additionalOptions: [],
        paymentConfirmed: false,
        availability: { selectedDate: null, selectedTime: null },
        totalAmount: 0,
      }),
    );
    state.user = { email: 'awa@example.com' };
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    expect(screen.getByLabelText('Prénom du client')).toHaveValue('');
    expect(screen.getByLabelText('Email du client')).toHaveValue('awa@example.com');
    expect(screen.getByLabelText('Téléphone du client')).toHaveValue('');
  });

  it('réinitialise un brouillon déjà payé même sans type initial', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        currentStep: 3,
        serviceType: 'EDUCATION',
        clientInfo: { firstName: 'Ancien' },
        beneficiaryInfo: {},
        additionalOptions: [],
        paymentIntentId: 'pi_old',
        paymentConfirmed: true,
        availability: { selectedDate: null, selectedTime: null },
        totalAmount: 10,
      }),
    );
    render(<ServiceBookingWizard />);
    expect(screen.getByLabelText('Prénom du client')).toHaveValue('');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('place un service important devant un service ordinaire', async () => {
    state.services = [
      { id: 'ordinaire', category: 'EDUCATION', label: 'Ordinaire', description: 'o', price: 10, important: false },
      { id: 'prio', category: 'EDUCATION', label: 'Prioritaire', description: 'p', price: 12, important: true },
    ];
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    fillPeople();
    await next();
    const cards = screen.getAllByRole('button').filter((b) => b.querySelector('h3'));
    expect(cards[0]).toHaveTextContent('Prioritaire');
  });

  it('ignore un créneau dont la réponse arrive après un changement de date', async () => {
    const pending: Array<{ resolve: (v: Response) => void; reject: (e: unknown) => void }> = [];
    vi.mocked(global.fetch).mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/api/scheduling/slots')) {
        return new Promise((resolve, reject) => {
          pending.push({ resolve: resolve as (v: Response) => void, reject });
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ bookingId: 'd' }),
        text: async () => '',
      } as Response);
    });
    render(<ServiceBookingWizard initialServiceType="HEALTH" />);
    type('Date de disponibilité', '2026-12-02');
    await waitFor(() => expect(pending).toHaveLength(1));
    type('Date de disponibilité', '2026-12-03');
    await waitFor(() => expect(pending).toHaveLength(2));
    await act(async () => {
      pending[0]!.resolve({
        ok: true,
        json: async () => ({ success: true, slots: [{ start: 'old', end: 'e', time: '08:00' }] }),
      } as Response);
    });
    await act(async () => {
      pending[1]!.resolve({
        ok: true,
        json: async () => ({ success: true, slots: [{ start: 'new', end: 'e', time: '11:00' }] }),
      } as Response);
    });
    expect(screen.getByRole('option', { name: '11:00' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '08:00' })).not.toBeInTheDocument();
  });

  it('ignore l’échec d’un créneau annulé et signale un agenda sans message', async () => {
    const pending: Array<{ reject: (e: unknown) => void }> = [];
    vi.mocked(global.fetch).mockImplementation((input) => {
      if (String(input).includes('/api/scheduling/slots')) {
        return new Promise((_resolve, reject) => {
          pending.push({ reject });
        });
      }
      return Promise.resolve({ ok: true, json: async () => ({}), text: async () => '' } as Response);
    });
    const first = render(<ServiceBookingWizard initialServiceType="HEALTH" />);
    type('Date de disponibilité', '2026-12-02');
    await waitFor(() => expect(pending).toHaveLength(1));
    type('Date de disponibilité', '2026-12-04');
    await act(async () => {
      pending[0]!.reject(new Error('trop tard'));
    });
    expect(screen.queryByText('trop tard')).not.toBeInTheDocument();
    first.unmount();

    vi.mocked(global.fetch).mockImplementation(async (input) => {
      if (String(input).includes('/api/scheduling/slots')) {
        return { ok: true, json: async () => ({ success: false }), text: async () => '' } as Response;
      }
      return { ok: true, json: async () => ({}), text: async () => '' } as Response;
    });
    render(<ServiceBookingWizard initialServiceType="HEALTH" />);
    type('Date de disponibilité', '2026-12-05');
    expect(await screen.findByText('Impossible de charger les créneaux')).toBeInTheDocument();
  });

  it('retire le créneau choisi et retombe sur une heure vide', async () => {
    respond = ({ url }) =>
      url.startsWith('/api/scheduling/slots')
        ? { data: { success: true, slots: [{ start: '2026-12-02T09:00', end: '2026-12-02T09:30', time: '09:00' }] } }
        : undefined;
    render(<ServiceBookingWizard initialServiceType="HEALTH" />);
    type('Date de disponibilité', '2026-12-02');
    const select = await screen.findByLabelText('Créneau de disponibilité');
    await waitFor(() => expect(select).toBeEnabled());
    type('Créneau de disponibilité', '2026-12-02T09:00');
    type('Créneau de disponibilité', '');
    expect(select).toHaveValue('');
  });

  it('calcule une réduction sur un devis complété d’une option, puis l’envoie', async () => {
    respond = ({ url }) => {
      if (url === '/api/promotion-codes/validate') {
        return {
          data: {
            success: true,
            valid: true,
            code: { id: 'pc-id', label: 'ECOLE', percentage: 10 },
            discount: { amount: 1.5, percentage: 10 },
          },
        };
      }
      if (url === '/api/services/book') {
        return { data: { success: true, booking: { id: 'from-id', reservationNumber: 'RN-9' } } };
      }
      return undefined;
    };
    render(<ServiceBookingWizard initialServiceType="EDUCATION" initialClinic={clinic} />);
    await toPayment('Sur mesure', ['Fournitures']);
    fireEvent.change(screen.getByPlaceholderText('Entrez votre code promotionnel'), { target: { value: 'ecole' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Appliquer' })));
    expect(screen.getByText(/Code appliqué/)).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    const book = calls.find((c) => c.url === '/api/services/book')!;
    expect(book.body.metadata).toMatchObject({
      promotionCode: 'ECOLE',
      promotionCodeId: 'pc-id',
      clinicSpecialistPrice: '80',
      clinicGeneralistPrice: '',
    });
    expect(book.body.metadata.clinicProviderId).toBeUndefined();
    expect(screen.getByText('RN-9')).toBeInTheDocument();
  });

  it('refuse de confirmer un paiement incomplet selon le champ manquant', async () => {
    await renderDraft({ serviceType: null, clientInfo: { firstName: 'Awa', lastName: 'D', phone: '1', email: 'a@x.fr' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    expect(notify.addWarning).toHaveBeenCalledWith('Veuillez sélectionner un type de service');

    cleanup();
    await renderDraft({ clientInfo: {} }, 'EDUCATION');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    expect(notify.addWarning).toHaveBeenCalledWith(
      'Veuillez remplir toutes les informations client (prénom, nom, téléphone, email)',
    );

    cleanup();
    await renderDraft({ beneficiaryInfo: {} }, 'EDUCATION');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    expect(notify.addWarning).toHaveBeenCalledWith(
      'Veuillez remplir toutes les informations bénéficiaire (prénom, nom, téléphone)',
    );

    cleanup();
    await renderDraft(
      {
        selectedService: null,
        additionalOptions: [{ id: 'opt-1', category: 'EDUCATION', label: 'Fournitures', description: '', price: 15 }],
      },
      'EDUCATION',
    );
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    expect(notify.addWarning).toHaveBeenCalledWith('Veuillez sélectionner un service');

    cleanup();
    await renderDraft({}, 'EDUCATION');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer à vide' })));
    expect(notify.addWarning).toHaveBeenCalledWith(
      "Le paiement n'a pas été validé. Veuillez compléter le paiement avant de confirmer.",
    );

    cleanup();
    await renderDraft({ serviceType: 'HEALTH' }, 'HEALTH');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    expect(notify.addWarning).toHaveBeenCalledWith('Veuillez sélectionner une date et un créneau de disponibilité');
  });

  it('affiche le formulaire Stripe même sans e-mail, type, ni identifiant de service', async () => {
    await renderDraft({
      serviceType: null,
      clientInfo: { firstName: 'Awa', lastName: 'D', phone: '1', email: '' },
      selectedService: { serviceId: '', category: 'EDUCATION', label: '', description: '', price: 40 },
    });
    expect(screen.getByText('Montant Stripe : 4000')).toBeInTheDocument();
  });

  it('ignore un second envoi tant que le premier n’est pas terminé', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.mocked(global.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      const call: Call = {
        url,
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      if (url === '/api/services/book') await gate;
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => (url.includes('track-progress') ? { bookingId: 'draft-1' } : { success: true, bookingId: 'bk-2' }),
        text: async () => '',
      } as Response;
    });
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    await toPayment();
    fireEvent.click(screen.getByRole('button', { name: 'Payer' }));
    await waitFor(() => expect(calls.some((c) => c.url === '/api/services/book')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Payer' }));
    await act(async () => {
      release();
    });
    await waitFor(() => expect(notify.addSuccess).toHaveBeenCalled());
    expect(calls.filter((c) => c.url === '/api/services/book')).toHaveLength(1);
  });


  it('passe à la confirmation si la notification d’erreur lève elle-même une exception', async () => {
    notify.addError.mockImplementationOnce(() => {
      throw new Error('toast cassé');
    });
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      if (String(input) === '/api/services/book') throw new Error('offline');
      return { ok: true, status: 200, json: async () => ({ bookingId: 'd' }), text: async () => '' } as Response;
    });
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    await toPayment();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    expect(notify.addWarning).toHaveBeenCalledWith(
      'Paiement confirmé, mais erreur lors de l\'enregistrement. Notre équipe va traiter votre réservation.',
    );
  });

  it('détaille une erreur objet, une validation sans chemin, et une panne qui n’est pas une Error', async () => {
    respond = ({ url }) =>
      url === '/api/services/book'
        ? { ok: false, status: 400, data: { error: { detail: 'rejet' } } }
        : undefined;
    const first = render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    await toPayment();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    expect(notify.addWarning).toHaveBeenCalled();
    first.unmount();

    respond = ({ url }) =>
      url === '/api/services/book'
        ? { ok: false, status: 422, data: { errors: [{ message: 'requis' }] } }
        : undefined;
    const second = render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    await toPayment();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    expect(notify.addWarning).toHaveBeenCalled();
    second.unmount();

    vi.mocked(global.fetch).mockImplementation(async (input) => {
      if (String(input) === '/api/services/book') throw 'panne';
      return { ok: true, json: async () => ({ bookingId: 'd' }), text: async () => '' } as Response;
    });
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    await toPayment();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    expect(notify.addError).toHaveBeenCalledWith(
      'Une erreur est survenue lors de la soumission: Erreur inconnue. Veuillez réessayer.',
    );
  });

  it('lit l’identifiant dans booking._id, une chaîne vide, ou un succès sans message', async () => {
    respond = ({ url }) =>
      url === '/api/services/book' ? { data: { success: true, booking: { _id: 'mongo-9' } } } : undefined;
    const first = render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    await toPayment();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    expect(notify.addSuccess).toHaveBeenCalledWith('Réservation confirmée ! Numéro: mongo-9');
    first.unmount();

    respond = ({ url }) => (url === '/api/services/book' ? { data: { success: true, bookingId: '' } } : undefined);
    const second = render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    await toPayment();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    expect(notify.addSuccess).toHaveBeenCalledWith('Réservation confirmée !');
    second.unmount();

    respond = ({ url }) => (url === '/api/services/book' ? { data: { success: false } } : undefined);
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    await toPayment();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    expect(notify.addWarning).toHaveBeenCalledWith(
      'Paiement confirmé, mais erreur lors de l\'enregistrement. Notre équipe va traiter votre réservation.',
    );
  });
});
