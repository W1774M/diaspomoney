import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stripeState = vi.hoisted(() => ({
  stripe: null as null | { confirmPayment: ReturnType<typeof vi.fn>; retrievePaymentIntent: ReturnType<typeof vi.fn> },
  getElement: vi.fn(),
  elements: { getElement: vi.fn() } as null | { getElement: ReturnType<typeof vi.fn> },
}));

vi.mock('@stripe/stripe-js', () => ({ loadStripe: vi.fn(() => Promise.resolve({})) }));
vi.mock('@stripe/react-stripe-js', () => ({
  Elements: ({ children }: { children: ReactNode }) => <div data-testid="elements">{children}</div>,
  PaymentElement: ({ onReady }: { onReady: () => void }) => (
    <button type="button" onClick={onReady}>
      Formulaire carte prêt
    </button>
  ),
  useStripe: () => stripeState.stripe,
  useElements: () => stripeState.elements,
}));

type Props = import('../../../components/payments/StripeCheckout').StripeCheckoutProps;

async function load(key: string | null = 'pk_test_123') {
  vi.resetModules();
  if (key === null) vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', '');
  else vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', key);
  return (await import('../../../components/payments/StripeCheckout')).StripeCheckout;
}

let intentResponse: () => Promise<Partial<Response>> | Partial<Response>;

beforeEach(() => {
  vi.clearAllMocks();
  stripeState.stripe = { confirmPayment: vi.fn(), retrievePaymentIntent: vi.fn() };
  stripeState.getElement.mockReset();
  stripeState.getElement.mockReturnValue({});
  stripeState.elements = { getElement: stripeState.getElement };
  intentResponse = async () => ({ ok: true, json: async () => ({ clientSecret: 'cs_1', paymentIntentId: 'pi_1' }) });
  vi.mocked(global.fetch).mockImplementation(async () => (await intentResponse()) as Response);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const metadata = { serviceId: 's1' };

async function renderReady(extra: Partial<Props> = {}) {
  const StripeCheckout = await load();
  const onSuccess = vi.fn();
  const onError = vi.fn();
  render(
    <StripeCheckout
      amountInMinorUnit={4250}
      customerEmail="awa@example.com"
      metadata={metadata}
      onSuccess={onSuccess}
      onError={onError}
      {...extra}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Formulaire carte prêt' }));
  await screen.findByRole('button', { name: /Payer 42.5€/ });
  return { onSuccess, onError };
}

const pay = () => act(async () => fireEvent.click(screen.getByRole('button', { name: /Payer 42.5€/ })));

function invokeOnClick(element: HTMLElement) {
  const key = Object.keys(element).find((name) => name.startsWith('__reactProps'));
  const bag = element as unknown as Record<string, { onClick?: () => void } | undefined>;
  const handler = key ? bag[key]?.onClick : undefined;
  if (!handler) throw new Error('Gestionnaire de clic introuvable');
  handler();
}

describe('StripeCheckout — branches restantes', () => {
  it('signale une clé encore entre guillemets, puis une clé vidée par le nettoyage', async () => {
    const Quoted = await load('pk_test_"abc');
    render(<Quoted amountInMinorUnit={1000} onSuccess={vi.fn()} />);
    expect(screen.getByText('Initialisation du paiement sécurisé…')).toBeInTheDocument();

    const Empty = await load("''");
    render(<Empty amountInMinorUnit={1000} onSuccess={vi.fn()} />);
    expect(screen.getByText('Clé publique Stripe manquante')).toBeInTheDocument();
  });

  it.each([
    ['un message sans champ error', async () => ({ ok: false, status: 422, json: async () => ({ message: 'Trop petit' }) }), 'Trop petit'],
    ['une erreur HTTP sans détail', async () => ({ ok: false, status: 422, json: async () => ({}) }), 'Erreur HTTP 422'],
    ['un blocage ERR_BLOCKED_BY_CLIENT', async () => { throw new Error('ERR_BLOCKED_BY_CLIENT'); }, 'bloqué par votre navigateur'],
    ['une NetworkError', async () => { throw new Error('NetworkError when attempting to fetch resource'); }, 'bloqué par votre navigateur'],
    ['une requête réseau échouée', async () => { throw new Error('Network request failed'); }, 'bloqué par votre navigateur'],
    ['une erreur sans message', async () => { throw new Error(''); }, "Erreur lors de l'initialisation du paiement"],
  ])('détaille l’échec d’intention : %s', async (_label, response, message) => {
    intentResponse = response as () => Promise<Partial<Response>>;
    const StripeCheckout = await load();
    render(<StripeCheckout amountInMinorUnit={4250} metadata={metadata} onSuccess={vi.fn()} onError={vi.fn()} />);
    expect(await screen.findByText(new RegExp(message.replace(/[()]/g, '\\$&')))).toBeInTheDocument();
  });

  it('abandonne la création d’intention quand le composant disparaît', async () => {
    vi.mocked(global.fetch).mockImplementation((_input, init) => new Promise((_resolve, reject) => {
      const fail = () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        reject(error);
      };
      if (init?.signal?.aborted) fail();
      else init?.signal?.addEventListener('abort', fail);
    }));
    const StripeCheckout = await load();
    const { unmount } = render(<StripeCheckout amountInMinorUnit={4250} metadata={metadata} onSuccess={vi.fn()} />);
    expect(screen.getByText('Initialisation du paiement sécurisé…')).toBeInTheDocument();
    unmount();
    await act(async () => {});
  });

  it('coupe l’initialisation au bout de trente secondes', async () => {
    vi.useFakeTimers();
    vi.mocked(global.fetch).mockImplementation(() => new Promise(() => {}));
    const StripeCheckout = await load();
    render(<StripeCheckout amountInMinorUnit={4250} metadata={metadata} onSuccess={vi.fn()} onError={vi.fn()} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(screen.getByText(/prend trop de temps à s'initialiser/)).toBeInTheDocument();
  });

  it('signale un formulaire qui ne devient jamais prêt', async () => {
    vi.useFakeTimers();
    const StripeCheckout = await load();
    render(<StripeCheckout amountInMinorUnit={4250} metadata={metadata} onSuccess={vi.fn()} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.getByRole('button', { name: /Chargement du formulaire/ })).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(screen.getByText("Erreur d'initialisation")).toBeInTheDocument();
  });

  it('réinitialise le formulaire quand Stripe Elements est absent', async () => {
    stripeState.elements = null;
    const StripeCheckout = await load();
    render(<StripeCheckout amountInMinorUnit={4250} metadata={metadata} onSuccess={vi.fn()} />);
    await screen.findByRole('button', { name: 'Formulaire carte prêt' });
    expect(screen.getByRole('button', { name: /Chargement du formulaire/ })).toBeDisabled();
  });

  it('ignore un clic tant que Stripe ou le formulaire n’est pas prêt', async () => {
    stripeState.elements = null;
    const StripeCheckout = await load();
    const { unmount } = render(<StripeCheckout amountInMinorUnit={4250} metadata={metadata} onSuccess={vi.fn()} />);
    const blocked = await screen.findByRole('button', { name: /Chargement du formulaire/ });
    await act(async () => {
      invokeOnClick(blocked);
    });
    expect(stripeState.stripe!.confirmPayment).not.toHaveBeenCalled();
    unmount();

    stripeState.elements = { getElement: stripeState.getElement };
    const Fresh = await load();
    const onError = vi.fn();
    render(<Fresh amountInMinorUnit={4250} metadata={metadata} onSuccess={vi.fn()} onError={onError} />);
    const loading = await screen.findByRole('button', { name: /Chargement du formulaire/ });
    await act(async () => {
      invokeOnClick(loading);
    });
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("n'est pas encore prêt"));
    expect(stripeState.stripe!.confirmPayment).not.toHaveBeenCalled();
  });

  it('retrouve le formulaire après un court délai, puis confirme', async () => {
    stripeState.getElement
      .mockReturnValueOnce({})
      .mockReturnValueOnce({})
      .mockReturnValueOnce(null)
      .mockReturnValue({});
    const { onSuccess } = await renderReady();
    stripeState.stripe!.confirmPayment.mockResolvedValue({ paymentIntent: { id: 'pi_retry', status: 'succeeded' } });
    await pay();
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('pi_retry'));
  });

  it('considère comme payé un intent déjà en traitement', async () => {
    const { onSuccess, onError } = await renderReady();
    stripeState.stripe!.confirmPayment.mockResolvedValue({
      error: {
        type: 'invalid_request_error',
        code: 'payment_intent_unexpected_state',
        payment_intent: { id: 'pi_proc' },
      },
    });
    stripeState.stripe!.retrievePaymentIntent.mockResolvedValue({ paymentIntent: { status: 'processing' } });
    await pay();
    expect(onSuccess).toHaveBeenCalledWith('pi_proc');
    expect(onError).not.toHaveBeenCalled();
  });

  it('remonte une erreur Stripe minimale et une panne qui n’est pas une Error', async () => {
    const { onError } = await renderReady();
    stripeState.stripe!.confirmPayment.mockResolvedValue({ error: { type: 'card_error' } });
    await pay();
    expect(onError).toHaveBeenCalledWith('Le paiement a échoué');

    stripeState.stripe!.confirmPayment.mockRejectedValue({});
    await pay();
    expect(onError).toHaveBeenCalledWith('Erreur lors du paiement');
  });

  it('affiche le traitement puis la confirmation à côté des actions fournies', async () => {
    let release: (value: unknown) => void = () => {};
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const { onSuccess } = await renderReady({
      renderActions: () => <span>Actions perso</span>,
    });
    stripeState.stripe!.confirmPayment.mockReturnValue(gate);
    fireEvent.click(screen.getByRole('button', { name: /Payer 42.5€/ }));
    const busy = await screen.findByRole('button', { name: /Traitement du paiement/ });
    await act(async () => {
      invokeOnClick(busy);
    });
    expect(stripeState.stripe!.confirmPayment).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Traitement du paiement…')).toBeInTheDocument();
    await act(async () => {
      release({ paymentIntent: { id: 'pi_ok', status: 'succeeded' } });
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('pi_ok'));
    expect(screen.getByText('Paiement confirmé')).toBeInTheDocument();
  });

  it('ignore un intent déjà confirmé dans un autre état et affiche une erreur post-secret', async () => {
    const { onSuccess, onError } = await renderReady();
    stripeState.stripe!.confirmPayment.mockResolvedValue({
      error: {
        type: 'invalid_request_error',
        code: 'payment_intent_unexpected_state',
        message: '',
        payment_intent: 'pi_str',
      },
    });
    stripeState.stripe!.retrievePaymentIntent.mockResolvedValue({
      paymentIntent: { status: 'requires_payment_method' },
    });
    await pay();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith('Le paiement a échoué');
  });

  it('n’affiche pas le bandeau d’erreur tant que le secret existe sans erreur locale', async () => {
    const StripeCheckout = await load();
    render(
      <StripeCheckout amountInMinorUnit={4250} metadata={metadata} onSuccess={vi.fn()} />,
    );
    await screen.findByRole('button', { name: 'Formulaire carte prêt' });
    expect(screen.queryByText('Erreur de paiement')).not.toBeInTheDocument();
  });
});
