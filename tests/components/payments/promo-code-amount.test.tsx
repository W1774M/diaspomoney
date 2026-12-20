/**
 * Montant réellement demandé à Stripe quand un code promotionnel est appliqué.
 * L'assistant ET StripeCheckout sont réels : seuls le SDK Stripe et le réseau sont simulés.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ confirmPayment: vi.fn() }));

vi.mock('@stripe/stripe-js', () => ({ loadStripe: () => Promise.resolve({}) }));
vi.mock('@stripe/react-stripe-js', () => {
  const stripe = { confirmPayment: h.confirmPayment, retrievePaymentIntent: vi.fn() };
  const elements = { getElement: () => ({}) };
  return {
    Elements: ({ children, options }: { children: ReactNode; options: { clientSecret: string } }) => (
      <div data-testid="elements" data-secret={options.clientSecret}>{children}</div>
    ),
    PaymentElement: ({ onReady }: { onReady: () => void }) => (
      <button type="button" onClick={onReady}>Formulaire prêt</button>
    ),
    useStripe: () => stripe,
    useElements: () => elements,
  };
});
const notify = vi.hoisted(() => ({ addSuccess: vi.fn(), addError: vi.fn(), addWarning: vi.fn(), addInfo: vi.fn() }));
vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/auth/useAuth', () => ({ useAuth: () => ({ user: null, isAuthenticated: false }) }));
vi.mock('@/hooks/services/useServices', () => ({
  useServices: () => ({
    services: [{ id: 'svc-a', category: 'EDUCATION', label: 'Frais de scolarité', description: 'École', price: 100 }],
    loading: false, error: null, refetch: vi.fn(),
  }),
}));
vi.mock('@/hooks/services/useServiceOptions', () => ({
  useServiceOptions: () => ({ options: [], loading: false, error: null, refetch: vi.fn() }),
}));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void; 'aria-label'?: string }) => (
    <input aria-label={rest['aria-label']} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

/** Montants (centimes) des PaymentIntents créés, dans l'ordre. cs_N désigne le N-ième. */
let intents: number[];
let intentCodes: (string | undefined)[];
let booked: any;

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  localStorage.clear();
  vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', 'pk_test_123');
  intents = [];
  intentCodes = [];
  booked = undefined;
  h.confirmPayment.mockResolvedValue({ paymentIntent: { id: 'pi_1', status: 'succeeded' } });
  vi.mocked(global.fetch).mockImplementation(async (input, init) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    let data: unknown = { success: true, bookingId: 'b1' };
    if (url === '/api/payments/create-intent') {
      intents.push(body.amount);
      intentCodes.push(body.metadata.promotionCode);
      data = { clientSecret: `cs_${intents.length}`, paymentIntentId: `pi_${intents.length}` };
    }
    if (url === '/api/promotion-codes/validate') {
      data = {
        success: true, valid: true,
        code: { _id: 'pc1', label: body.label, percentage: 10 },
        discount: { percentage: 10, amount: body.amount / 10 },
      };
    }
    if (url === '/api/services/book') booked = body;
    return { ok: true, status: 200, json: async () => data } as Response;
  });
});
afterEach(() => vi.unstubAllEnvs());

const click = (name: RegExp) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function toPayment() {
  const { ServiceBookingWizard } = await import('../../../components/services/ServiceBookingWizard');
  render(<ServiceBookingWizard initialServiceType="EDUCATION" />);
  type('Prénom du client', 'Awa');
  type('Nom du client', 'Diallo');
  type('Téléphone du client', '+33600000000');
  type('Email du client', 'awa@example.com');
  type('Prénom du bénéficiaire', 'Moussa');
  type('Nom du bénéficiaire', 'Diallo');
  type('Téléphone du bénéficiaire', '+237600000000');
  await click(/Suivant/);
  await click(/Frais de scolarité/);
  await click(/Suivant/);
  await screen.findByTestId('elements');
}

async function applyCode(code = 'ecole') {
  fireEvent.change(screen.getByPlaceholderText('Entrez votre code promotionnel'), { target: { value: code } });
  await click(/Appliquer/);
}

/** Montant du PaymentIntent que le formulaire affiché va confirmer. */
const chargedCents = () => intents[Number(screen.getByTestId('elements').dataset['secret']!.slice(3)) - 1];

it('code saisi à l’étape paiement → 90 € affichés et débités', async () => {
  await toPayment();
  await applyCode();
  fireEvent.click(screen.getByRole('button', { name: 'Formulaire prêt' }));
  const pay = await screen.findByRole('button', { name: /Payer 90€/ });
  expect(screen.getByText('90.00€')).toBeInTheDocument();

  expect(intents).toEqual([10000, 9000]);
  expect(intentCodes).toEqual([undefined, 'ECOLE']);
  expect(chargedCents()).toBe(9000);

  await act(async () => { fireEvent.click(pay); });
  expect(h.confirmPayment).toHaveBeenCalledTimes(1);
  expect(booked).toMatchObject({ selectedService: { price: 100 }, metadata: { promotionCode: 'ECOLE' } });
});

it('code appliqué puis Précédent/Suivant → 90 € affichés et débités', async () => {
  await toPayment();
  await applyCode();
  await click(/Précédent/);
  await click(/Suivant/);
  await screen.findByTestId('elements');
  expect(screen.getByText('90.00€')).toBeInTheDocument();
  expect(chargedCents()).toBe(9000);
});

it('bloque le paiement pendant la validation du code', async () => {
  await toPayment();
  fireEvent.click(screen.getByRole('button', { name: 'Formulaire prêt' }));
  expect(await screen.findByRole('button', { name: /Payer 100€/ })).toBeEnabled();

  const answer = vi.mocked(global.fetch).getMockImplementation()!;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  vi.mocked(global.fetch).mockImplementation(async (input, init) => {
    if (String(input) === '/api/promotion-codes/validate') await gate;
    return answer(input, init);
  });
  await applyCode();
  expect(screen.getByRole('button', { name: /Payer 100€/ })).toBeDisabled();
  await act(async () => { release(); });
  await screen.findByTestId('elements');
  expect(chargedCents()).toBe(9000);
});

it('verrouille le code pendant le débit', async () => {
  h.confirmPayment.mockReturnValue(new Promise(() => {}));
  await toPayment();
  fireEvent.click(screen.getByRole('button', { name: 'Formulaire prêt' }));
  const pay = await screen.findByRole('button', { name: /Payer 100€/ });
  await act(async () => { fireEvent.click(pay); });
  expect(screen.getByPlaceholderText('Entrez votre code promotionnel')).toBeDisabled();
});


it('recrée le paiement quand un autre code donne la même remise', async () => {
  await toPayment();
  await applyCode();
  await applyCode('autre');
  await screen.findByTestId('elements');
  expect(chargedCents()).toBe(9000);
  expect(intentCodes[Number(screen.getByTestId('elements').dataset['secret']!.slice(3)) - 1]).toBe('AUTRE');
});
