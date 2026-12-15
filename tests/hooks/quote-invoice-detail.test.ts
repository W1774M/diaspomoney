/**
 * useQuote et useInvoice : chargement d'une ressource par identifiant et messages d'erreur.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useInvoice } from '@/hooks/invoices/useInvoice';
import { useQuote } from '@/hooks/quotes/useQuote';

const fetchMock = vi.fn();
const respond = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useQuote', () => {
  it('ne charge rien sans identifiant', () => {
    const { result } = renderHook(() => useQuote(undefined));
    expect(result.current).toMatchObject({ quote: null, loading: false, error: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('charge le devis au format data ou quote', async () => {
    fetchMock.mockResolvedValueOnce(respond({ success: true, data: { _id: 'q1' } }));
    const { result } = renderHook(() => useQuote('q1'));
    await waitFor(() => expect(result.current.quote).toEqual({ _id: 'q1' }));
    expect(fetchMock).toHaveBeenCalledWith('/api/quotes/q1');

    fetchMock.mockResolvedValueOnce(respond({ success: true, quote: { _id: 'q2' } }));
    await result.current.refetch();
    await waitFor(() => expect(result.current.quote).toEqual({ _id: 'q2' }));

    fetchMock.mockResolvedValueOnce(respond({ success: true }));
    await result.current.refetch();
    await waitFor(() => expect(result.current.quote).toBeNull());
    expect(result.current.loading).toBe(false);
  });

  it.each([
    [respond({}, 404), 'Devis non trouvé'],
    [respond({}, 500), 'Erreur lors de la récupération du devis'],
    [respond({ success: false, error: 'Devis expiré' }), 'Devis expiré'],
    [respond({ success: false }), 'Erreur lors de la récupération du devis'],
  ])('affiche l’erreur %#', async (response, message) => {
    fetchMock.mockResolvedValueOnce(response);
    const { result } = renderHook(() => useQuote('q1'));
    await waitFor(() => expect(result.current.error).toBe(message));
    expect(result.current.quote).toBeNull();
  });

  it('affiche une erreur inconnue si le rejet n’est pas une Error', async () => {
    fetchMock.mockRejectedValueOnce('coupure');
    const { result } = renderHook(() => useQuote('q1'));
    await waitFor(() => expect(result.current.error).toBe('Erreur inconnue'));
  });
});

describe('useInvoice', () => {
  it('signale un identifiant manquant', async () => {
    const { result } = renderHook(() => useInvoice(null));
    await waitFor(() => expect(result.current.error).toBe('ID de facture manquant'));
    expect(result.current.loading).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('convertit les dates de la facture', async () => {
    fetchMock.mockResolvedValueOnce(
      respond({
        success: true,
        invoice: {
          _id: 'i1',
          issueDate: '2026-12-01',
          dueDate: '2026-12-31',
          paidDate: '2026-12-10',
          paymentDate: '2026-12-10',
          createdAt: '2026-12-01',
          updatedAt: '2026-12-02',
        },
      }),
    );
    const { result } = renderHook(() => useInvoice('i1'));
    await waitFor(() => expect(result.current.invoice).not.toBeNull());
    expect(fetchMock).toHaveBeenCalledWith('/api/invoices/i1');
    expect(result.current.invoice).toMatchObject({
      _id: 'i1',
      issueDate: new Date('2026-12-01'),
      dueDate: new Date('2026-12-31'),
      paidDate: new Date('2026-12-10'),
      paymentDate: new Date('2026-12-10'),
      updatedAt: new Date('2026-12-02'),
    });
  });

  it('remplace les dates absentes', async () => {
    fetchMock.mockResolvedValueOnce(respond({ success: true, invoice: { _id: 'i2' } }));
    const { result } = renderHook(() => useInvoice('i2'));
    await waitFor(() => expect(result.current.invoice).not.toBeNull());
    expect(result.current.invoice?.issueDate).toBeInstanceOf(Date);
    expect(result.current.invoice?.createdAt).toBeInstanceOf(Date);
    expect(result.current.invoice?.paidDate).toBeUndefined();
    expect(result.current.invoice?.paymentDate).toBeUndefined();
  });

  it.each([
    [respond({}, 404), 'Facture non trouvée'],
    [respond({}, 403), 'Accès non autorisé'],
    [respond({}, 500), 'Erreur lors du chargement de la facture'],
    [respond({ success: true }), 'Format de réponse invalide'],
  ])('affiche l’erreur %#', async (response, message) => {
    fetchMock.mockResolvedValueOnce(response);
    const { result } = renderHook(() => useInvoice('i1'));
    await waitFor(() => expect(result.current.error).toBe(message));
    expect(result.current.loading).toBe(false);
  });

  it('affiche une erreur de chargement si la requête échoue', async () => {
    fetchMock.mockRejectedValueOnce(new Error('réseau'));
    const { result } = renderHook(() => useInvoice('i1'));
    await waitFor(() => expect(result.current.error).toBe('Erreur lors du chargement de la facture'));
  });
});
