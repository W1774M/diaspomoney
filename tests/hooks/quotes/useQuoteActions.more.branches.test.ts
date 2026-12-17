/**
 * Branches restantes de useQuoteActions.
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
}));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addSuccess: h.addSuccess, addError: h.addError }),
}));

import { useQuoteActions } from '@/hooks/quotes/useQuoteActions';

function jsonResponse(body: unknown, ok = true, status = 200, headers?: Headers) {
  return {
    ok,
    status,
    json: async () => body,
    blob: async () => new Blob(['pdf']),
    headers: headers ?? new Headers(),
  } as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn());
  window.confirm = vi.fn(() => true);
});

describe('useQuoteActions — branches', () => {
  it('appelle le succès et retombe sur le message par défaut si le JSON est vide ou illisible', async () => {
    const onSuccess = vi.fn(async () => undefined);
    const { result } = renderHook(() => useQuoteActions(onSuccess));

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({}));
    await act(async () => {
      expect(await result.current.deleteQuote('q1')).toBe(true);
    });
    expect(onSuccess).toHaveBeenCalled();

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('json');
      },
    } as unknown as Response);
    await act(async () => {
      expect(await result.current.approveQuote('q1')).toBe(false);
    });
    expect(h.addError).toHaveBeenCalledWith("Erreur lors de l'approbation du devis");

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({}, false));
    await act(async () => {
      expect(await result.current.rejectQuote('q1')).toBe(false);
    });
    expect(h.addError).toHaveBeenCalledWith('Erreur lors du rejet du devis');

    vi.mocked(window.confirm).mockReturnValueOnce(false);
    await act(async () => {
      expect(await result.current.approveQuote('q1')).toBe(false);
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('traduit une erreur qui n’est pas une Error', async () => {
    const { result } = renderHook(() => useQuoteActions());
    vi.mocked(fetch).mockRejectedValueOnce('panne');
    await act(async () => {
      expect(await result.current.deleteQuote('q1')).toBe(false);
    });
    expect(h.addError).toHaveBeenCalledWith('Erreur lors de la suppression du devis');

    vi.mocked(fetch).mockRejectedValueOnce('panne');
    await act(async () => {
      expect(await result.current.approveQuote('q1')).toBe(false);
    });
    vi.mocked(fetch).mockRejectedValueOnce('panne');
    await act(async () => {
      expect(await result.current.rejectQuote('q1')).toBe(false);
    });
  });

  it('nomme le fichier depuis l’en-tête, ou à défaut, et isole un échec de lecture', async () => {
    const links: HTMLAnchorElement[] = [];
    const original = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const element = original(tag);
      if (tag === 'a') {
        links.push(element as HTMLAnchorElement);
        vi.spyOn(element as HTMLAnchorElement, 'click').mockImplementation(() => undefined);
      }
      return element;
    });
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:devis'),
      revokeObjectURL: vi.fn(),
    });

    const { result } = renderHook(() => useQuoteActions());
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse({}, true, 200, new Headers({ 'content-disposition': 'attachment; filename=devis.pdf' })),
    );
    await act(async () => {
      await result.current.downloadQuote('q9');
    });
    expect(links[0]?.download).toBe('devis.pdf');

    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse({}, true, 200, new Headers({ 'content-disposition': 'attachment' })),
    );
    await act(async () => {
      await result.current.downloadQuote('q9');
    });
    expect(links[1]?.download).toBe('devis-q9.pdf');

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('json');
      },
      headers: new Headers(),
    } as unknown as Response);
    await act(async () => {
      await result.current.downloadQuote('q9');
    });
    expect(h.addError).toHaveBeenCalledWith('Erreur lors du téléchargement du devis');

    vi.mocked(fetch).mockRejectedValueOnce('coupure');
    await act(async () => {
      await result.current.downloadQuote('q9');
    });
    expect(h.addError).toHaveBeenCalledWith('Erreur lors du téléchargement du devis');
  });
});
