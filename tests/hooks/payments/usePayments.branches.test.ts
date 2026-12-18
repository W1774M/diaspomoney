/**
 * Branches restantes de usePayments (succès partiel, messages vides, erreurs non-Error).
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FetchJsonError } from '@/lib/api/fetchJson';
import { CURRENCIES } from '@/lib/constants';
import { usePayments } from '@/hooks/payments/usePayments';

const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();

function http(body: unknown, ok = true): Response {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok,
    status: ok ? 200 : 500,
    text: async () => text,
  } as unknown as Response;
}

describe('usePayments — branches restantes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('couvre fetchPaymentMethods', async () => {
    const { result } = renderHook(() => usePayments());

    fetchMock.mockResolvedValueOnce(http({ success: false, error: 'echec' }));
    await act(async () => {
      await result.current.fetchPaymentMethods();
    });
    expect(result.current.error).toBe('echec');

    fetchMock.mockResolvedValueOnce(http({ success: false, error: '' }));
    await act(async () => {
      await result.current.fetchPaymentMethods();
    });
    expect(result.current.error).toBe('Erreur inconnue');

    fetchMock.mockResolvedValueOnce(http({ success: true }));
    await act(async () => {
      await result.current.fetchPaymentMethods();
    });
    expect(result.current.paymentMethods).toEqual([]);

    fetchMock.mockResolvedValueOnce(
      http({ success: true, methods: [{ id: 'm1', type: 'card', isDefault: false }] }),
    );
    await act(async () => {
      await result.current.fetchPaymentMethods();
    });
    expect(result.current.paymentMethods).toHaveLength(1);

    fetchMock.mockRejectedValueOnce(new Error('reseau'));
    await act(async () => {
      await result.current.fetchPaymentMethods();
    });
    expect(result.current.error).toBe('reseau');

    fetchMock.mockRejectedValueOnce(new Error(''));
    await act(async () => {
      await result.current.fetchPaymentMethods();
    });
    expect(result.current.error).toBe('');

    fetchMock.mockRejectedValueOnce('down');
    await act(async () => {
      await result.current.fetchPaymentMethods();
    });
    expect(result.current.error).toBe('Erreur inconnue');
    expect(result.current.isLoading).toBe(false);
  });

  it('couvre fetchBillingAddresses', async () => {
    const { result } = renderHook(() => usePayments());

    fetchMock.mockResolvedValueOnce(http({ success: false, error: 'adresse' }));
    await act(async () => {
      await result.current.fetchBillingAddresses();
    });
    expect(result.current.error).toBe('adresse');

    fetchMock.mockResolvedValueOnce(http({ success: false }));
    await act(async () => {
      await result.current.fetchBillingAddresses();
    });
    expect(result.current.error).toBe('Erreur inconnue');

    fetchMock.mockResolvedValueOnce(http({ success: true }));
    await act(async () => {
      await result.current.fetchBillingAddresses();
    });
    expect(result.current.billingAddresses).toEqual([]);

    fetchMock.mockRejectedValueOnce(new Error(''));
    await act(async () => {
      await result.current.fetchBillingAddresses();
    });
    expect(result.current.error).toBe('');

    fetchMock.mockRejectedValueOnce('down');
    await act(async () => {
      await result.current.fetchBillingAddresses();
    });
    expect(result.current.error).toBe('Erreur inconnue');
  });

  it('couvre fetchBalance', async () => {
    const { result } = renderHook(() => usePayments());

    fetchMock.mockResolvedValueOnce(http({ success: false, error: 'solde' }));
    await act(async () => {
      await result.current.fetchBalance();
    });
    expect(result.current.error).toBe('solde');

    fetchMock.mockResolvedValueOnce(http({ success: false }));
    await act(async () => {
      await result.current.fetchBalance();
    });
    expect(result.current.error).toBe('Erreur inconnue');

    fetchMock.mockResolvedValueOnce(http({ success: true }));
    await act(async () => {
      await result.current.fetchBalance();
    });
    expect(result.current.balance).toMatchObject({
      available: 0,
      currency: CURRENCIES.EUR.code,
    });

    fetchMock.mockResolvedValueOnce(
      http({ success: true, balance: { available: 0, currency: '', lastUpdated: 0 } }),
    );
    await act(async () => {
      await result.current.fetchBalance();
    });
    expect(result.current.balance?.available).toBe(0);
    expect(result.current.balance?.currency).toBe(CURRENCIES.EUR.code);

    fetchMock.mockResolvedValueOnce(
      http({
        success: true,
        balance: { available: 12, currency: 'XOF', lastUpdated: '2026-01-01T00:00:00.000Z' },
      }),
    );
    await act(async () => {
      await result.current.fetchBalance();
    });
    expect(result.current.balance).toMatchObject({ available: 12, currency: 'XOF' });
    expect(result.current.balance?.lastUpdated).toBeInstanceOf(Date);

    fetchMock.mockRejectedValueOnce(new Error(''));
    await act(async () => {
      await result.current.fetchBalance();
    });
    expect(result.current.error).toBe('');

    fetchMock.mockRejectedValueOnce('down');
    await act(async () => {
      await result.current.fetchBalance();
    });
    expect(result.current.error).toBe('Erreur inconnue');
  });

  it('couvre le choix par défaut et les suppressions', async () => {
    const { result } = renderHook(() => usePayments());

    fetchMock.mockResolvedValueOnce(
      http({
        success: true,
        methods: [
          { id: 'm1', type: 'card', isDefault: false },
          { id: 'm1', type: 'paypal', isDefault: true },
        ],
      }),
    );
    await act(async () => {
      await result.current.fetchPaymentMethods();
    });

    fetchMock.mockResolvedValueOnce(http({ success: true }));
    await act(async () => {
      await result.current.setDefaultPaymentMethod('card', 'm1');
    });
    expect(result.current.paymentMethods?.[0]?.isDefault).toBe(true);
    expect(result.current.paymentMethods?.[1]?.isDefault).toBe(false);

    fetchMock.mockRejectedValueOnce(new Error('defaut'));
    await act(async () => {
      await result.current.setDefaultPaymentMethod('card', 'm1');
    });
    expect(result.current.error).toBe('defaut');

    fetchMock.mockRejectedValueOnce('down');
    await act(async () => {
      await result.current.setDefaultPaymentMethod('paypal', 'm1');
    });
    expect(result.current.error).toBe('Erreur inconnue');

    fetchMock.mockResolvedValueOnce(
      http({
        success: true,
        addresses: [
          { id: 'a1', isDefault: false },
          { id: 'a2', isDefault: true },
        ],
      }),
    );
    await act(async () => {
      await result.current.fetchBillingAddresses();
    });

    fetchMock.mockResolvedValueOnce(http({ success: true }));
    await act(async () => {
      await result.current.setDefaultAddress('a1');
    });
    expect(result.current.billingAddresses?.[0]?.isDefault).toBe(true);
    expect(result.current.billingAddresses?.[1]?.isDefault).toBe(false);

    fetchMock.mockRejectedValueOnce(new Error(''));
    await act(async () => {
      await result.current.setDefaultAddress('a1');
    });
    expect(result.current.error).toBe('');

    fetchMock.mockRejectedValueOnce('down');
    await act(async () => {
      await result.current.setDefaultAddress('a2');
    });
    expect(result.current.error).toBe('Erreur inconnue');

    fetchMock.mockResolvedValueOnce(http({ error: 'bloqué' }, false));
    let caught: unknown;
    await act(async () => {
      try {
        await result.current.deletePaymentMethod('card', 'm1');
      } catch (error) {
        caught = error;
      }
    });
    expect(caught).toBeInstanceOf(FetchJsonError);
    expect(result.current.error).toBe('bloqué');
    expect(result.current.paymentMethods).toHaveLength(2);

    fetchMock.mockResolvedValueOnce(http({ message: 'via message' }, false));
    await act(async () => {
      try {
        await result.current.deletePaymentMethod('paypal', 'm1');
      } catch {
        caught = true;
      }
    });
    expect(result.current.error).toBe('via message');

    fetchMock.mockResolvedValueOnce(http({ error: '' }, false));
    await act(async () => {
      try {
        await result.current.deletePaymentMethod('card', 'm1');
      } catch {
        caught = true;
      }
    });
    expect(result.current.error).toBe('Erreur lors de la suppression');

    fetchMock.mockResolvedValueOnce(http({ error: 5 }, false));
    await act(async () => {
      try {
        await result.current.deletePaymentMethod('card', 'm1');
      } catch {
        caught = true;
      }
    });
    expect(result.current.error).toBe('Erreur lors de la suppression');

    fetchMock.mockRejectedValueOnce(new Error('reseau'));
    await act(async () => {
      try {
        await result.current.deletePaymentMethod('card', 'm1');
      } catch {
        caught = true;
      }
    });
    expect(result.current.error).toBe('reseau');

    fetchMock.mockRejectedValueOnce(new Error(''));
    await act(async () => {
      try {
        await result.current.deletePaymentMethod('card', 'm1');
      } catch {
        caught = true;
      }
    });
    expect(result.current.error).toBe('Erreur lors de la suppression');

    fetchMock.mockRejectedValueOnce('down');
    await act(async () => {
      try {
        await result.current.deletePaymentMethod('card', 'm1');
      } catch {
        caught = true;
      }
    });
    expect(result.current.error).toBe('Erreur lors de la suppression');

    fetchMock.mockResolvedValueOnce(http({ success: true }));
    await act(async () => {
      await result.current.deletePaymentMethod('card', 'm1');
    });
    expect(result.current.paymentMethods).toHaveLength(1);
    expect(result.current.paymentMethods?.[0]?.type).toBe('paypal');

    fetchMock.mockResolvedValueOnce(http({ error: 'adresse' }, false));
    await act(async () => {
      try {
        await result.current.deleteAddress('a1');
      } catch (error) {
        caught = error;
      }
    });
    expect(caught).toBeInstanceOf(FetchJsonError);
    expect(result.current.error).toBe('adresse');

    fetchMock.mockRejectedValueOnce('down');
    await act(async () => {
      try {
        await result.current.deleteAddress('a2');
      } catch {
        caught = true;
      }
    });
    expect(result.current.error).toBe('Erreur lors de la suppression');

    fetchMock.mockResolvedValueOnce(http({ success: true }));
    await act(async () => {
      await result.current.deleteAddress('a1');
    });
    expect(result.current.billingAddresses).toHaveLength(1);
    expect(result.current.billingAddresses?.[0]?.id).toBe('a2');
  });
});
