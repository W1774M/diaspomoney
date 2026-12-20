/**
 * Assistant : validation refusée, options non-tableau, brouillon currentStep falsy.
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
  draft: null as null | Record<string, unknown>,
  saveDraft: vi.fn(),
  clearDraft: vi.fn(),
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
vi.mock('@/hooks/services/useServiceBookingDraft', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/services/useServiceBookingDraft')>(
    '@/hooks/services/useServiceBookingDraft',
  );
  return {
    ...actual,
    useServiceBookingDraft: () => ({
      loadDraft: () => state.draft,
      getInitialState: () =>
        (state.draft as never) ?? actual.createEmptyServiceBookingState('EDUCATION'),
      saveDraft: state.saveDraft,
      clearDraft: state.clearDraft,
      readDraftBookingId: () =>
        (state.draft?.['draftBookingId'] as string | null | undefined) ?? null,
    }),
  };
});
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

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  state.user = null;
  state.services = [];
  state.draft = null;
  vi.mocked(global.fetch).mockResolvedValue({
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => ({ bookingId: 'draft-3' }),
    text: async () => '',
  } as Response);
});

describe('Assistant de réservation — more3 branches', () => {
  it('n’avance pas si validateStep échoue malgré un clic forcé', async () => {
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    const next = screen.getByRole('button', { name: /Suivant/ });
    expect(next).toBeDisabled();
    next.removeAttribute('disabled');
    await act(async () => {
      fireEvent.click(next);
    });
    expect(state.saveDraft).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Prénom du client')).toBeInTheDocument();
  });

  it('normalise additionalOptions non-tableau au Suivant étape 2', async () => {
    // Objet non-tableau avec reduce pour ne pas casser le calcul du total
    const notArray = {
      reduce: (_fn: unknown, init: number) => init,
      map: () => [],
      length: 0,
    };
    state.draft = {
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
        options: [],
      },
      additionalOptions: notArray,
      paymentIntentId: null,
      paymentConfirmed: false,
      availability: { selectedDate: null, selectedTime: null },
      totalAmount: 40,
    };
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    expect(await screen.findByText('Frais')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Suivant/ }));
    });
    expect(state.saveDraft).toHaveBeenCalled();
    const saved = state.saveDraft.mock.calls.at(-1)?.[0] as { additionalOptions: unknown; currentStep: number };
    expect(Array.isArray(saved.additionalOptions)).toBe(true);
    expect(saved.currentStep).toBe(3);
  });

  it('ignore un brouillon chargé avec currentStep falsy', () => {
    state.draft = {
      serviceType: 'EDUCATION',
      paymentConfirmed: false,
      currentStep: 0,
      clientInfo: {},
      beneficiaryInfo: {},
      additionalOptions: [],
      availability: { selectedDate: null, selectedTime: null },
      totalAmount: 0,
    };
    render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
    expect(screen.getByLabelText('Prénom du client')).toBeInTheDocument();
    expect(state.clearDraft).not.toHaveBeenCalled();
  });
});
