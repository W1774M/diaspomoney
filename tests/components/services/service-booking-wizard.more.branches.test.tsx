/**
 * Branches encore ouvertes de l'assistant de réservation.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const notify = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  addWarning: vi.fn(),
  addInfo: vi.fn(),
}));
const state = vi.hoisted(() => ({
  user: null as null | { name?: string; email?: string; phone?: string },
  services: [] as Array<Record<string, unknown>>,
  push: vi.fn(),
}));

vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: state.push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/services',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({ user: state.user, isAuthenticated: !!state.user }),
}));
vi.mock('@/hooks/services/useServices', () => ({
  useServices: () => ({
    services: state.services,
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));
vi.mock('@/hooks/services/useServiceOptions', () => ({
  useServiceOptions: () => ({
    options: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({
    value,
    onChange,
    ...rest
  }: {
    value: string;
    onChange: (v: string) => void;
    'aria-label'?: string;
  }) => <input aria-label={rest['aria-label']} value={value} onChange={e => onChange(e.target.value)} />,
}));
vi.mock('@/components/payments/StripeCheckout', () => ({
  StripeCheckout: ({ onSuccess }: { onSuccess: (id: string) => void }) => (
    <button type="button" onClick={() => onSuccess('pi_123')}>
      Payer
    </button>
  ),
}));

import { ServiceBookingWizard } from '@/components/services/ServiceBookingWizard';

const STORAGE_KEY = 'serviceBookingData';

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  state.user = null;
  state.services = [
    { id: 'prio', category: 'EDUCATION', label: 'Prioritaire', description: 'p', price: 12, important: true },
    { id: 'ordinaire', category: 'EDUCATION', label: 'Ordinaire', description: 'o', price: 10, important: false },
  ];
  vi.mocked(global.fetch).mockImplementation(async (input) => {
    const url = String(input);
    if (url === '/api/services/book') {
      return {
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        json: async () => ({ error: 'refus explicite' }),
        text: async () => '',
      } as Response;
    }
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({ bookingId: 'draft-1' }),
      text: async () => '',
    } as Response;
  });
});

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function fillPeople() {
  type('Prénom du client', 'Awa');
  type('Nom du client', 'Diallo');
  type('Téléphone du client', '+33600000000');
  type('Email du client', 'awa@example.com');
  type('Prénom du bénéficiaire', 'Moussa');
  type('Nom du bénéficiaire', 'Diallo');
  type('Téléphone du bénéficiaire', '+237600000000');
}

describe('Assistant de réservation — branches supplémentaires', () => {
  it('laisse le brouillon déjà identifié et place le service important en tête', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        serviceType: 'EDUCATION',
        clientInfo: { firstName: 'Deja', lastName: 'Ndiaye', phone: '1', email: 'deja@example.com' },
        beneficiaryInfo: {},
        additionalOptions: [],
        paymentConfirmed: false,
        availability: { selectedDate: null, selectedTime: null },
        totalAmount: 0,
      }),
    );
    state.user = { name: 'Awa Diallo', email: 'autre@example.com', phone: '+336' };
    const view = render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    expect(screen.getByLabelText('Email du client')).toHaveValue('deja@example.com');
    view.unmount();

    localStorage.clear();
    state.user = { name: 'Awa Diallo' };
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    expect(screen.getByLabelText('Email du client')).toHaveValue('');

    fillPeople();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Suivant/ })));
    const cards = screen.getAllByRole('button').filter(button => button.querySelector('h3'));
    expect(cards[0]).toHaveTextContent('Prioritaire');
  });

  it('ignore un code vide au survol et envoie un service sans options', async () => {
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
      }),
    );
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    await screen.findByRole('button', { name: 'Payer' });
    const promo = screen.getByPlaceholderText('Entrez votre code promotionnel');
    fireEvent.change(promo, { target: { value: '   ' } });
    fireEvent.blur(promo);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Payer' })));
    await vi.waitFor(() => expect(notify.addWarning).toHaveBeenCalled());
    const book = vi.mocked(global.fetch).mock.calls.find(call => String(call[0]) === '/api/services/book');
    const body = JSON.parse(String(book?.[1]?.body));
    expect(body.selectedService.options).toEqual([]);
  });
});
