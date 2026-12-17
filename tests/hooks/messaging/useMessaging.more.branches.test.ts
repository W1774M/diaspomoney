/**
 * Branches restantes de useMessaging : erreurs sans message, totaux, un seul participant.
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const notify = vi.hoisted(() => ({ addError: vi.fn(), addSuccess: vi.fn() }));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => notify,
}));

import { useMessaging } from '@/hooks/messaging/useMessaging';

function jsonResponse(body: unknown, ok = true) {
  return { ok, json: async () => body } as Response;
}

describe('useMessaging — branches restantes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('signale une erreur inconnue si la réponse n’en donne pas', async () => {
    const { result } = renderHook(() => useMessaging());

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ success: true }));
    await act(async () => {
      await result.current.fetchConversations('user-1');
    });
    expect(result.current.error).toBe('Erreur inconnue');

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ success: false, error: '' }));
    await act(async () => {
      await result.current.fetchConversations('user-1');
    });
    expect(result.current.error).toBe('Erreur inconnue');

    vi.mocked(fetch).mockRejectedValueOnce('panne');
    await act(async () => {
      await result.current.fetchConversations('user-1');
    });
    expect(result.current.error).toBe('Erreur inconnue');
  });

  it('crée avec un seul participant et propage les échecs de création', async () => {
    const { result } = renderHook(() => useMessaging());

    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ success: true, conversation: { id: 'c1' } }))
      .mockResolvedValueOnce(jsonResponse({ success: true, conversations: [] }));
    await act(async () => {
      await result.current.createConversation(['seul']);
    });
    expect(fetch).toHaveBeenCalledWith(
      '/api/messaging/conversations',
      expect.objectContaining({ body: JSON.stringify({ participantId: 'seul' }) }),
    );
    expect(notify.addSuccess).toHaveBeenCalled();

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ success: false }));
    await act(async () => {
      await expect(result.current.createConversation(['a', 'b'])).rejects.toThrow('Erreur inconnue');
    });

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ ok: false }, false));
    await act(async () => {
      await expect(result.current.createConversation(['a', 'b'])).rejects.toThrow('création');
    });

    vi.mocked(fetch).mockRejectedValueOnce('panne');
    await act(async () => {
      await expect(result.current.createConversation(['a', 'b'])).rejects.toBe('panne');
    });
    expect(result.current.error).toBe('Erreur inconnue');
  });

  it('compte les messages sans pagination et envoie sans pièces jointes renvoyées', async () => {
    const { result } = renderHook(() => useMessaging());
    const messages = [{ id: 'm1', text: 'Bonjour' }];

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ success: true, messages }));
    await act(async () => {
      const page = await result.current.fetchMessages('c1', 'user-1');
      expect(page.total).toBe(1);
    });

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ success: false }));
    await act(async () => {
      await expect(result.current.fetchMessages('c1', 'user-1')).rejects.toThrow('Erreur inconnue');
    });

    vi.mocked(fetch).mockRejectedValueOnce('panne');
    await act(async () => {
      await expect(result.current.fetchMessages('c1', 'user-1')).rejects.toBe('panne');
    });

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({
      success: true,
      message: { id: 'm2', text: 'ok', senderId: 'user-1', timestamp: '2026-01-01T00:00:00.000Z' },
    }));
    await act(async () => {
      const sent = await result.current.sendMessage('c1', 'ok', 'user-1');
      expect(sent.attachments).toEqual([]);
    });
    const body = JSON.parse((vi.mocked(fetch).mock.calls.at(-1)?.[1] as RequestInit).body as string);
    expect(body.attachments).toEqual([]);

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ success: false, error: '' }));
    await act(async () => {
      await expect(result.current.sendMessage('c1', 'ok', 'user-1')).rejects.toThrow('Erreur inconnue');
    });

    vi.mocked(fetch).mockRejectedValueOnce('panne');
    await act(async () => {
      await expect(result.current.sendMessage('c1', 'x', 'user-1')).rejects.toBe('panne');
    });
    expect(result.current.error).toBe('Erreur inconnue');
  });
});
