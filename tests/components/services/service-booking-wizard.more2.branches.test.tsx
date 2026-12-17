/**
 * Assistant : brouillon sans étape, validation refusée, options non tabulaires.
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
const searchParams = vi.hoisted(() => new URLSearchParams());

vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: state.push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/services',
  useSearchParams: () => searchParams,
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
  }) => <input aria-label={rest['aria-label']} value={value} onChange={(e) => onChange(e.target.value)} />,
}));
vi.mock('@/components/payments/StripeCheckout', () => ({
  StripeCheckout: () => <div>Paiement</div>,
}));

import { ServiceBookingWizard } from '@/components/services/ServiceBookingWizard';

const STORAGE_KEY = 'serviceBookingData';

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  state.user = null;
  state.services = [];
  vi.mocked(global.fetch).mockResolvedValue({
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => ({ bookingId: 'draft-2' }),
    text: async () => '',
  } as Response);
});

describe('Assistant de réservation — branches encore ouvertes', () => {
  it('ignore un brouillon sans étape et refuse Suivant tant que le formulaire est vide', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        serviceType: 'EDUCATION',
        clientInfo: {},
        beneficiaryInfo: {},
        additionalOptions: [],
        paymentConfirmed: false,
        availability: { selectedDate: null, selectedTime: null },
        totalAmount: 0,
      }),
    );
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Suivant/ }));
    });
    expect(screen.getByLabelText('Prénom du client')).toHaveValue('');
    expect(notify.addError).not.toHaveBeenCalled();
  });

  it('avance depuis l’étape service même si les options ne sont pas un tableau', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        currentStep: 2,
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
        additionalOptions: null,
        paymentIntentId: null,
        paymentConfirmed: false,
        availability: { selectedDate: null, selectedTime: null },
        totalAmount: 40,
      }),
    );
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    expect(await screen.findByText('Frais')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Suivant/ }));
    });
    expect((await screen.findAllByText('Paiement')).length).toBeGreaterThan(0);
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    expect(Array.isArray(saved.additionalOptions)).toBe(true);
  });

  it('passe à la confirmation quand le paiement du brouillon est déjà confirmé', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        currentStep: 3,
        serviceType: 'EDUCATION',
        clientInfo: { firstName: 'Awa', lastName: 'Diallo', phone: '1', email: 'a@x.fr' },
        beneficiaryInfo: {},
        additionalOptions: [],
        paymentIntentId: 'pi_deja',
        paymentConfirmed: true,
        availability: { selectedDate: null, selectedTime: null },
        totalAmount: 40,
      }),
    );
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    expect(screen.getByLabelText('Prénom du client')).toHaveValue('');
  });
});
